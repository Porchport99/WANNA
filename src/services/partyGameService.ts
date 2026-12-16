import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  onSnapshot,
  orderBy,
  query,
  runTransaction,
  setDoc,
  where,
  type DocumentData,
  type DocumentSnapshot,
  type Unsubscribe,
} from 'firebase/firestore';
import { auth, db } from '../lib/firebase';

export const PARTY_MAX_PLAYERS = 5;
export const PARTY_MIN_PLAYERS = 2;
export const PARTY_COUNTDOWN_MS = 3_000;
export const PARTY_GAME_DURATION_MS = 120_000;
export const PARTY_POSE_DURATION_MS = 15_000;
export const PARTY_POSE_HOLD_MS = 2_000;
export const PARTY_EFFECT_DURATION_MS = 5_000;

const PARTY_CODE_LENGTH = 6;
const PARTY_CODE_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
const PARTY_CREATE_ATTEMPTS = 36;
const PARTY_SIGNAL_LIFETIME_MS = 120_000;
const PARTY_CODE_PATTERN = /^[A-Z0-9]{6}$/;
const PARTY_POSE_ID_PATTERN = /^(upper-wong|middle-wong|lower-wong|up-jib|down-jib|face-jib|behind-jib|side-jib)$/;

export type PartyRoomStatus = 'lobby' | 'playing' | 'finished' | 'closed';
export type PartyPlayerConnectionState = 'joining' | 'ready' | 'playing' | 'finished';
export type PartyEffectItem = 'krathong' | 'lantern' | 'watergun' | 'bowl';
export type PartyPoseId =
  | 'upper-wong'
  | 'middle-wong'
  | 'lower-wong'
  | 'up-jib'
  | 'down-jib'
  | 'face-jib'
  | 'behind-jib'
  | 'side-jib';

export interface PartyRoom {
  code: string;
  hostUid: string;
  hostDisplayName: string;
  status: PartyRoomStatus;
  playerCount: number;
  gameSeed: number;
  startedAtMs: number | null;
  endsAtMs: number | null;
  winnerUid: string | null;
  createdAtMs: number;
  updatedAtMs: number;
}

export interface PartyPlayer {
  uid: string;
  displayName: string;
  isHost: boolean;
  score: number;
  /** UI-facing name; mirrors correctPoseCount for compatibility with pose logic. */
  correctCount: number;
  correctPoseCount: number;
  poseStreak: number;
  currentPoseId: string | null;
  poseStartedAtMs: number | null;
  effectCharge: number;
  connectionState: PartyPlayerConnectionState;
  joinedAtMs: number;
  updatedAtMs: number;
}

export interface PartyEffectEvent {
  id: string;
  roomCode: string;
  fromUid: string;
  item: PartyEffectItem;
  createdAtMs: number;
  expiresAtMs: number;
}

interface PartySignalBase {
  id: string;
  roomCode: string;
  fromUid: string;
  toUid: string;
  createdAtMs: number;
  expiresAtMs: number;
}

export type PartySignal =
  | (PartySignalBase & {
      type: 'offer' | 'answer';
      payload: RTCSessionDescriptionInit;
    })
  | (PartySignalBase & {
      type: 'ice-candidate';
      payload: RTCIceCandidateInit;
    })
  | (PartySignalBase & {
      type: 'peer-left';
      payload: null;
    });

export type PartySignalType = PartySignal['type'];
export type PartySignalPayload = RTCSessionDescriptionInit | RTCIceCandidateInit | null;

export interface PartyPlayerProgressUpdate {
  score?: number;
  scoreDelta?: number;
  correctPoseCount?: number;
  correctPoseDelta?: number;
  poseStreak?: number;
  currentPoseId?: string | null;
  poseStartedAtMs?: number | null;
  effectCharge?: number;
  connectionState?: PartyPlayerConnectionState;
}

type SubscriptionErrorHandler = (error: Error) => void;

class PartyRoomCollisionError extends Error {
  constructor() {
    super('party-room-code-collision');
    this.name = 'PartyRoomCollisionError';
  }
}

function requireCurrentUser() {
  const user = auth.currentUser;
  if (!user?.uid) throw new Error('กรุณาเข้าสู่ระบบก่อนใช้โหมดปาร์ตี้');
  return user;
}

function assertAuthenticatedUid(expectedUid: string | undefined): void {
  if (expectedUid === undefined) return;
  const user = requireCurrentUser();
  if (expectedUid !== user.uid) throw new Error('บัญชีผู้เล่นไม่ตรงกับผู้ใช้ที่เข้าสู่ระบบ');
}

function normalizePartyCode(code: string): string {
  const normalized = code.trim().toUpperCase();
  if (!PARTY_CODE_PATTERN.test(normalized)) {
    throw new Error('รหัสห้องปาร์ตี้ต้องมี 6 ตัวอักษรหรือตัวเลข');
  }
  return normalized;
}

function normalizeDisplayName(value: string): string {
  const normalized = value.trim().replace(/\s+/g, ' ');
  if (!normalized) throw new Error('กรุณากรอกชื่อผู้เล่น');
  if (normalized.length > 40) throw new Error('ชื่อผู้เล่นต้องไม่เกิน 40 ตัวอักษร');
  return normalized;
}

function randomPartyCode(): string {
  const values = new Uint32Array(PARTY_CODE_LENGTH);
  if (globalThis.crypto?.getRandomValues) {
    globalThis.crypto.getRandomValues(values);
  } else {
    for (let index = 0; index < values.length; index += 1) {
      values[index] = Math.floor(Math.random() * 0xFFFFFFFF);
    }
  }
  return Array.from(values, value => PARTY_CODE_ALPHABET[value % PARTY_CODE_ALPHABET.length]).join('');
}

function randomGameSeed(): number {
  if (globalThis.crypto?.getRandomValues) {
    return globalThis.crypto.getRandomValues(new Uint32Array(1))[0] & 0x7FFFFFFF;
  }
  return Math.floor(Math.random() * 0x7FFFFFFF);
}

function isFiniteInteger(value: unknown): value is number {
  return typeof value === 'number' && Number.isFinite(value) && Number.isInteger(value);
}

function readInteger(value: unknown, fallback = 0): number {
  return isFiniteInteger(value) ? value : fallback;
}

function readNullableInteger(value: unknown): number | null {
  return value === null || value === undefined ? null : readInteger(value, 0);
}

function mapPartyRoom(snapshot: DocumentSnapshot<DocumentData>): PartyRoom | null {
  if (!snapshot.exists()) return null;
  const data = snapshot.data();
  const status: PartyRoomStatus = data.status === 'playing'
    ? 'playing'
    : data.status === 'finished'
      ? 'finished'
      : data.status === 'closed'
        ? 'closed'
        : 'lobby';
  return {
    code: snapshot.id,
    hostUid: typeof data.hostUid === 'string' ? data.hostUid : '',
    hostDisplayName: typeof data.hostDisplayName === 'string' ? data.hostDisplayName : '',
    status,
    playerCount: readInteger(data.playerCount),
    gameSeed: readInteger(data.gameSeed),
    startedAtMs: readNullableInteger(data.startedAtMs),
    endsAtMs: readNullableInteger(data.endsAtMs),
    winnerUid: typeof data.winnerUid === 'string' ? data.winnerUid : null,
    createdAtMs: readInteger(data.createdAtMs),
    updatedAtMs: readInteger(data.updatedAtMs),
  };
}

function mapPartyPlayer(snapshot: DocumentSnapshot<DocumentData>): PartyPlayer | null {
  if (!snapshot.exists()) return null;
  const data = snapshot.data();
  const currentPoseId = typeof data.currentPoseId === 'string' && PARTY_POSE_ID_PATTERN.test(data.currentPoseId)
    ? data.currentPoseId
    : null;
  const connectionState: PartyPlayerConnectionState = data.connectionState === 'ready'
    || data.connectionState === 'playing'
    || data.connectionState === 'finished'
    ? data.connectionState
    : 'joining';
  return {
    uid: snapshot.id,
    displayName: typeof data.displayName === 'string' ? data.displayName : '',
    isHost: data.isHost === true,
    score: readInteger(data.score),
    correctCount: readInteger(data.correctPoseCount),
    correctPoseCount: readInteger(data.correctPoseCount),
    poseStreak: readInteger(data.poseStreak),
    currentPoseId,
    poseStartedAtMs: readNullableInteger(data.poseStartedAtMs),
    effectCharge: readInteger(data.effectCharge),
    connectionState,
    joinedAtMs: readInteger(data.joinedAtMs),
    updatedAtMs: readInteger(data.updatedAtMs),
  };
}

function mapPartyEffect(snapshot: DocumentSnapshot<DocumentData>, roomCode: string): PartyEffectEvent | null {
  if (!snapshot.exists()) return null;
  const data = snapshot.data();
  if (data.item !== 'krathong' && data.item !== 'lantern' && data.item !== 'watergun' && data.item !== 'bowl') {
    return null;
  }
  if (typeof data.fromUid !== 'string') return null;
  return {
    id: snapshot.id,
    roomCode,
    fromUid: data.fromUid,
    item: data.item,
    createdAtMs: readInteger(data.createdAtMs),
    expiresAtMs: readInteger(data.expiresAtMs),
  };
}

function mapPartySignal(snapshot: DocumentSnapshot<DocumentData>, roomCode: string): PartySignal | null {
  if (!snapshot.exists()) return null;
  const data = snapshot.data();
  if (typeof data.fromUid !== 'string' || typeof data.toUid !== 'string') return null;
  const base: PartySignalBase = {
    id: snapshot.id,
    roomCode,
    fromUid: data.fromUid,
    toUid: data.toUid,
    createdAtMs: readInteger(data.createdAtMs),
    expiresAtMs: readInteger(data.expiresAtMs),
  };

  if (data.type === 'offer' || data.type === 'answer') {
    const payload = data.payload as { type?: unknown; sdp?: unknown } | null;
    if (!payload || payload.type !== data.type || typeof payload.sdp !== 'string') return null;
    return { ...base, type: data.type, payload: { type: data.type, sdp: payload.sdp } };
  }
  if (data.type === 'ice-candidate') {
    const payload = data.payload as {
      candidate?: unknown;
      sdpMid?: unknown;
      sdpMLineIndex?: unknown;
      usernameFragment?: unknown;
    } | null;
    if (!payload || typeof payload.candidate !== 'string') return null;
    return {
      ...base,
      type: 'ice-candidate',
      payload: {
        candidate: payload.candidate,
        sdpMid: typeof payload.sdpMid === 'string' ? payload.sdpMid : null,
        sdpMLineIndex: isFiniteInteger(payload.sdpMLineIndex) ? payload.sdpMLineIndex : null,
        usernameFragment: typeof payload.usernameFragment === 'string' ? payload.usernameFragment : null,
      },
    };
  }
  if (data.type === 'peer-left' && data.payload === null) {
    return { ...base, type: 'peer-left', payload: null };
  }
  return null;
}

function createInitialPlayer(uid: string, displayName: string, isHost: boolean, now: number) {
  return {
    uid,
    displayName,
    isHost,
    score: 0,
    correctPoseCount: 0,
    poseStreak: 0,
    currentPoseId: null,
    poseStartedAtMs: null,
    effectCharge: 0,
    connectionState: 'joining' as const,
    joinedAtMs: now,
    updatedAtMs: now,
  };
}

function forwardSubscriptionError(onError?: SubscriptionErrorHandler) {
  return (error: Error) => onError?.(error);
}

export function createPartyRoom(displayName: string): Promise<PartyRoom>;
export function createPartyRoom(hostUid: string, displayName: string): Promise<PartyRoom>;
export async function createPartyRoom(first: string, second?: string): Promise<PartyRoom> {
  const user = requireCurrentUser();
  assertAuthenticatedUid(second === undefined ? undefined : first);
  const cleanName = normalizeDisplayName(second ?? first);

  for (let attempt = 0; attempt < PARTY_CREATE_ATTEMPTS; attempt += 1) {
    const code = randomPartyCode();
    const roomRef = doc(db, 'partyRooms', code);
    const hostPlayerRef = doc(roomRef, 'players', user.uid);
    const now = Date.now();
    try {
      await runTransaction(db, async transaction => {
        const existingRoom = await transaction.get(roomRef);
        if (existingRoom.exists()) throw new PartyRoomCollisionError();
        transaction.set(roomRef, {
          code,
          hostUid: user.uid,
          hostDisplayName: cleanName,
          status: 'lobby',
          playerCount: 1,
          gameSeed: 0,
          startedAtMs: null,
          endsAtMs: null,
          winnerUid: null,
          createdAtMs: now,
          updatedAtMs: now,
        });
        transaction.set(hostPlayerRef, createInitialPlayer(user.uid, cleanName, true, now));
      });
      const room = mapPartyRoom(await getDoc(roomRef));
      if (room) return room;
    } catch (error) {
      if (error instanceof PartyRoomCollisionError) continue;
      throw error;
    }
  }
  throw new Error('ยังสร้างรหัสห้องปาร์ตี้ไม่ได้ กรุณาลองอีกครั้ง');
}

export function joinPartyRoom(roomCode: string, displayName: string): Promise<PartyPlayer>;
export function joinPartyRoom(roomCode: string, uid: string, displayName: string): Promise<PartyRoom>;
export async function joinPartyRoom(
  roomCode: string,
  second: string,
  third?: string,
): Promise<PartyPlayer | PartyRoom> {
  const user = requireCurrentUser();
  assertAuthenticatedUid(third === undefined ? undefined : second);
  const code = normalizePartyCode(roomCode);
  const cleanName = normalizeDisplayName(third ?? second);
  const roomRef = doc(db, 'partyRooms', code);
  const playerRef = doc(roomRef, 'players', user.uid);

  // Older deployed rules only allow a player document to be read after that
  // player is already a room member. Treat that first permission denial as a
  // missing membership and let the atomic create below perform the join.
  // Existing members can still re-enter without incrementing playerCount.
  let existingPlayer: PartyPlayer | null = null;
  try {
    existingPlayer = mapPartyPlayer(await getDoc(playerRef));
  } catch (error) {
    const errorCode = typeof error === 'object' && error !== null && 'code' in error
      ? (error as { code?: unknown }).code
      : null;
    if (errorCode !== 'permission-denied') throw error;
  }

  if (existingPlayer) {
    if (third === undefined) return existingPlayer;
    const existingRoom = mapPartyRoom(await getDoc(roomRef));
    if (!existingRoom) throw new Error('โหลดห้องปาร์ตี้ไม่สำเร็จ กรุณาลองอีกครั้ง');
    return existingRoom;
  }

  await runTransaction(db, async transaction => {
    const roomSnapshot = await transaction.get(roomRef);
    const room = mapPartyRoom(roomSnapshot);
    if (!room) throw new Error('ไม่พบห้องปาร์ตี้นี้');
    if (room.status !== 'lobby') throw new Error('ห้องนี้เริ่มเกมหรือจบเกมแล้ว');
    if (room.playerCount >= PARTY_MAX_PLAYERS) throw new Error('ห้องนี้มีผู้เล่นครบ 5 คนแล้ว');

    const now = Date.now();
    transaction.set(playerRef, createInitialPlayer(user.uid, cleanName, false, now));
    transaction.update(roomRef, {
      playerCount: room.playerCount + 1,
      updatedAtMs: now,
    });
  });

  const player = mapPartyPlayer(await getDoc(playerRef));
  if (!player) throw new Error('เข้าร่วมห้องปาร์ตี้ไม่สำเร็จ กรุณาลองอีกครั้ง');
  if (third === undefined) return player;
  const room = mapPartyRoom(await getDoc(roomRef));
  if (!room) throw new Error('โหลดห้องปาร์ตี้ไม่สำเร็จ กรุณาลองอีกครั้ง');
  return room;
}

export async function leavePartyRoom(roomCode: string, uid?: string): Promise<void> {
  const user = requireCurrentUser();
  assertAuthenticatedUid(uid);
  const code = normalizePartyCode(roomCode);
  const roomRef = doc(db, 'partyRooms', code);
  const playerRef = doc(roomRef, 'players', user.uid);

  try {
    const peers = await getDocs(query(collection(roomRef, 'players'), orderBy('joinedAtMs', 'asc')));
    await Promise.all(peers.docs
      .filter(peer => peer.id !== user.uid)
      .map(peer => sendPartySignal(code, peer.id, 'peer-left', null).catch(() => '')));
  } catch {
    // Leaving the room must not be blocked by best-effort peer notifications.
  }

  await runTransaction(db, async transaction => {
    const [roomSnapshot, playerSnapshot] = await Promise.all([
      transaction.get(roomRef),
      transaction.get(playerRef),
    ]);
    const room = mapPartyRoom(roomSnapshot);
    const player = mapPartyPlayer(playerSnapshot);
    if (!room || !player) return;

    const now = Date.now();
    const nextPlayerCount = Math.max(0, room.playerCount - 1);
    transaction.delete(playerRef);
    if (player.isHost && room.status === 'lobby') {
      transaction.update(roomRef, {
        status: 'closed',
        playerCount: nextPlayerCount,
        winnerUid: null,
        updatedAtMs: now,
      });
    } else if (player.isHost) {
      transaction.update(roomRef, {
        status: 'finished',
        playerCount: nextPlayerCount,
        startedAtMs: room.startedAtMs ?? now,
        endsAtMs: room.endsAtMs ?? now,
        winnerUid: null,
        updatedAtMs: now,
      });
    } else {
      transaction.update(roomRef, {
        playerCount: nextPlayerCount,
        updatedAtMs: now,
      });
    }
  });
}

export function subscribePartyRoom(
  roomCode: string,
  onValue: (room: PartyRoom | null) => void,
  onError?: SubscriptionErrorHandler,
): Unsubscribe {
  let code: string;
  try {
    code = normalizePartyCode(roomCode);
  } catch (error) {
    onError?.(error instanceof Error ? error : new Error('รหัสห้องปาร์ตี้ไม่ถูกต้อง'));
    return () => {};
  }
  return onSnapshot(
    doc(db, 'partyRooms', code),
    snapshot => onValue(mapPartyRoom(snapshot)),
    forwardSubscriptionError(onError),
  );
}

export function subscribePartyPlayers(
  roomCode: string,
  onValue: (players: PartyPlayer[]) => void,
  onError?: SubscriptionErrorHandler,
): Unsubscribe {
  const code = normalizePartyCode(roomCode);
  const playersQuery = query(
    collection(db, 'partyRooms', code, 'players'),
    orderBy('joinedAtMs', 'asc'),
  );
  return onSnapshot(
    playersQuery,
    snapshot => onValue(snapshot.docs
      .map(mapPartyPlayer)
      .filter((player): player is PartyPlayer => Boolean(player))),
    forwardSubscriptionError(onError),
  );
}

export function startPartyGame(roomCode: string): Promise<PartyRoom>;
export function startPartyGame(roomCode: string, hostUid: string): Promise<void>;
export async function startPartyGame(roomCode: string, hostUid?: string): Promise<PartyRoom | void> {
  const user = requireCurrentUser();
  assertAuthenticatedUid(hostUid);
  const code = normalizePartyCode(roomCode);
  const roomRef = doc(db, 'partyRooms', code);

  await runTransaction(db, async transaction => {
    const room = mapPartyRoom(await transaction.get(roomRef));
    if (!room) throw new Error('ไม่พบห้องปาร์ตี้นี้');
    if (room.hostUid !== user.uid) throw new Error('เฉพาะโฮสต์เท่านั้นที่เริ่มเกมได้');
    if (room.status !== 'lobby') throw new Error('เกมนี้เริ่มไปแล้ว');
    if (room.playerCount < PARTY_MIN_PLAYERS) throw new Error('ต้องมีผู้เล่นอย่างน้อย 2 คนจึงจะเริ่มเกมได้');
    if (room.playerCount > PARTY_MAX_PLAYERS) throw new Error('จำนวนผู้เล่นในห้องไม่ถูกต้อง');

    const startedAtMs = Date.now() + PARTY_COUNTDOWN_MS;
    transaction.update(roomRef, {
      status: 'playing',
      gameSeed: randomGameSeed(),
      startedAtMs,
      endsAtMs: startedAtMs + PARTY_GAME_DURATION_MS,
      winnerUid: null,
      updatedAtMs: Date.now(),
    });
  });

  const room = mapPartyRoom(await getDoc(roomRef));
  if (!room) throw new Error('เริ่มเกมไม่สำเร็จ กรุณาลองอีกครั้ง');
  return hostUid === undefined ? room : undefined;
}

export function finishPartyGame(roomCode: string): Promise<PartyRoom>;
export function finishPartyGame(roomCode: string, hostUid: string): Promise<void>;
export async function finishPartyGame(roomCode: string, hostUid?: string): Promise<PartyRoom | void> {
  const user = requireCurrentUser();
  assertAuthenticatedUid(hostUid);
  const code = normalizePartyCode(roomCode);
  const roomRef = doc(db, 'partyRooms', code);

  const playerRefs = (await getDocs(query(collection(roomRef, 'players'), orderBy('joinedAtMs', 'asc'))))
    .docs.map(snapshot => snapshot.ref);

  await runTransaction(db, async transaction => {
    const [roomSnapshot, ...playerSnapshots] = await Promise.all([
      transaction.get(roomRef),
      ...playerRefs.map(playerRef => transaction.get(playerRef)),
    ]);
    const room = mapPartyRoom(roomSnapshot);
    if (!room) throw new Error('ไม่พบห้องปาร์ตี้นี้');
    if (room.hostUid !== user.uid) throw new Error('เฉพาะโฮสต์เท่านั้นที่จบเกมได้');
    if (room.status === 'finished') return;
    if (room.status !== 'playing') throw new Error('เกมยังไม่ได้เริ่ม');
    const players = playerSnapshots
      .map(mapPartyPlayer)
      .filter((player): player is PartyPlayer => Boolean(player));
    const resolvedWinnerUid = [...players]
      .sort((first, second) => (
        second.score - first.score
        || second.correctPoseCount - first.correctPoseCount
        || first.joinedAtMs - second.joinedAtMs
      ))[0]?.uid ?? null;
    if (resolvedWinnerUid) {
      const winner = playerSnapshots.find(snapshot => snapshot.id === resolvedWinnerUid);
      if (!winner?.exists()) throw new Error('ไม่พบผู้ชนะในห้องนี้');
    }
    transaction.update(roomRef, {
      status: 'finished',
      winnerUid: resolvedWinnerUid ?? null,
      updatedAtMs: Date.now(),
    });
  });

  const room = mapPartyRoom(await getDoc(roomRef));
  if (!room) throw new Error('บันทึกผลเกมไม่สำเร็จ กรุณาลองอีกครั้ง');
  return hostUid === undefined ? room : undefined;
}

function validateProgressUpdate(update: PartyPlayerProgressUpdate): void {
  if (update.score !== undefined && update.scoreDelta !== undefined) {
    throw new Error('กำหนด score หรือ scoreDelta อย่างใดอย่างหนึ่งเท่านั้น');
  }
  if (update.correctPoseCount !== undefined && update.correctPoseDelta !== undefined) {
    throw new Error('กำหนด correctPoseCount หรือ correctPoseDelta อย่างใดอย่างหนึ่งเท่านั้น');
  }
  if (update.score !== undefined && (!isFiniteInteger(update.score) || update.score < 0)) {
    throw new Error('คะแนนไม่ถูกต้อง');
  }
  if (update.scoreDelta !== undefined && (!isFiniteInteger(update.scoreDelta) || update.scoreDelta < 0 || update.scoreDelta > 1_000)) {
    throw new Error('คะแนนที่เพิ่มต่อครั้งต้องอยู่ระหว่าง 0–1,000');
  }
  if (update.correctPoseCount !== undefined && (!isFiniteInteger(update.correctPoseCount) || update.correctPoseCount < 0)) {
    throw new Error('จำนวนท่าที่ทำถูกไม่ถูกต้อง');
  }
  if (update.correctPoseDelta !== undefined && (!isFiniteInteger(update.correctPoseDelta) || update.correctPoseDelta < 0 || update.correctPoseDelta > 1)) {
    throw new Error('เพิ่มจำนวนท่าที่ทำถูกได้ครั้งละไม่เกิน 1 ท่า');
  }
  if (update.poseStreak !== undefined && (!isFiniteInteger(update.poseStreak) || update.poseStreak < 0 || update.poseStreak > 2)) {
    throw new Error('สตรีกท่ารำต้องอยู่ระหว่าง 0–2');
  }
  if (update.effectCharge !== undefined && (!isFiniteInteger(update.effectCharge) || update.effectCharge < 0 || update.effectCharge > 2)) {
    throw new Error('พลังไอเทมต้องอยู่ระหว่าง 0–2');
  }
  if (update.poseStartedAtMs !== undefined && update.poseStartedAtMs !== null && !isFiniteInteger(update.poseStartedAtMs)) {
    throw new Error('เวลาเริ่มท่ารำไม่ถูกต้อง');
  }
  if (
    update.currentPoseId !== undefined
    && update.currentPoseId !== null
    && !PARTY_POSE_ID_PATTERN.test(update.currentPoseId)
  ) {
    throw new Error('รหัสท่ารำไม่ถูกต้อง');
  }
}

export function updatePartyPlayerProgress(
  roomCode: string,
  update: PartyPlayerProgressUpdate,
): Promise<PartyPlayer>;
export function updatePartyPlayerProgress(
  roomCode: string,
  uid: string,
  score: number,
  correctCount: number,
  currentPoseId: string | null,
): Promise<void>;
export async function updatePartyPlayerProgress(
  roomCode: string,
  second: PartyPlayerProgressUpdate | string,
  score?: number,
  correctCount?: number,
  currentPoseId?: string | null,
): Promise<PartyPlayer | void> {
  const user = requireCurrentUser();
  const usesPositionalSignature = typeof second === 'string';
  assertAuthenticatedUid(usesPositionalSignature ? second : undefined);
  const update: PartyPlayerProgressUpdate = usesPositionalSignature
    ? {
        score,
        correctPoseCount: correctCount,
        currentPoseId: currentPoseId ?? null,
      }
    : second;
  const code = normalizePartyCode(roomCode);
  validateProgressUpdate(update);
  const roomRef = doc(db, 'partyRooms', code);
  const playerRef = doc(roomRef, 'players', user.uid);

  await runTransaction(db, async transaction => {
    const [roomSnapshot, playerSnapshot] = await Promise.all([
      transaction.get(roomRef),
      transaction.get(playerRef),
    ]);
    const room = mapPartyRoom(roomSnapshot);
    const player = mapPartyPlayer(playerSnapshot);
    if (!room || !player) throw new Error('คุณไม่ได้อยู่ในห้องปาร์ตี้นี้');

    const changesGameProgress = update.score !== undefined
      || update.scoreDelta !== undefined
      || update.correctPoseCount !== undefined
      || update.correctPoseDelta !== undefined
      || update.poseStreak !== undefined
      || update.currentPoseId !== undefined
      || update.poseStartedAtMs !== undefined
      || update.effectCharge !== undefined;
    if (changesGameProgress && room.status !== 'playing') {
      throw new Error('อัปเดตคะแนนได้เฉพาะระหว่างเกม');
    }

    const nextScore = update.score ?? player.score + (update.scoreDelta ?? 0);
    const nextCorrectPoseCount = update.correctPoseCount
      ?? player.correctPoseCount + (update.correctPoseDelta ?? 0);
    if (nextScore < player.score || nextScore - player.score > 1_000) {
      throw new Error('คะแนนใหม่ต้องไม่น้อยกว่าคะแนนเดิมและเพิ่มได้ไม่เกิน 1,000 ต่อครั้ง');
    }
    if (nextCorrectPoseCount < player.correctPoseCount || nextCorrectPoseCount - player.correctPoseCount > 1) {
      throw new Error('จำนวนท่าที่ทำถูกเพิ่มได้ครั้งละไม่เกิน 1 ท่า');
    }
    const correctPoseIncrease = nextCorrectPoseCount - player.correctPoseCount;
    const nextEffectCharge = update.effectCharge
      ?? Math.min(2, player.effectCharge + correctPoseIncrease);

    transaction.update(playerRef, {
      score: nextScore,
      correctPoseCount: nextCorrectPoseCount,
      poseStreak: update.poseStreak ?? player.poseStreak,
      currentPoseId: update.currentPoseId === undefined ? player.currentPoseId : update.currentPoseId,
      poseStartedAtMs: update.poseStartedAtMs === undefined ? player.poseStartedAtMs : update.poseStartedAtMs,
      effectCharge: nextEffectCharge,
      connectionState: update.connectionState ?? player.connectionState,
      updatedAtMs: Date.now(),
    });
  });

  const player = mapPartyPlayer(await getDoc(playerRef));
  if (!player) throw new Error('อัปเดตข้อมูลผู้เล่นไม่สำเร็จ');
  return usesPositionalSignature ? undefined : player;
}

export function triggerPartyEffect(roomCode: string, item: PartyEffectItem): Promise<PartyEffectEvent>;
export function triggerPartyEffect(roomCode: string, fromUid: string, item: PartyEffectItem): Promise<void>;
export async function triggerPartyEffect(
  roomCode: string,
  second: PartyEffectItem | string,
  third?: PartyEffectItem,
): Promise<PartyEffectEvent | void> {
  const user = requireCurrentUser();
  const usesExplicitUid = third !== undefined;
  assertAuthenticatedUid(usesExplicitUid ? second : undefined);
  const item = third ?? second as PartyEffectItem;
  if (item !== 'krathong' && item !== 'lantern' && item !== 'watergun' && item !== 'bowl') {
    throw new Error('ไอเทมปาร์ตี้ไม่ถูกต้อง');
  }
  const code = normalizePartyCode(roomCode);
  const roomRef = doc(db, 'partyRooms', code);
  const playerRef = doc(roomRef, 'players', user.uid);
  const eventRef = doc(collection(roomRef, 'events'));
  let committedEvent: PartyEffectEvent | null = null;

  await runTransaction(db, async transaction => {
    const [roomSnapshot, playerSnapshot] = await Promise.all([
      transaction.get(roomRef),
      transaction.get(playerRef),
    ]);
    const room = mapPartyRoom(roomSnapshot);
    const player = mapPartyPlayer(playerSnapshot);
    if (!room || !player) throw new Error('คุณไม่ได้อยู่ในห้องปาร์ตี้นี้');
    if (room.status !== 'playing') throw new Error('ใช้ไอเทมได้เฉพาะระหว่างเกม');
    if (player.effectCharge < 2) throw new Error('ต้องทำท่าถูกครบ 2 ท่าก่อนใช้ไอเทม');

    // Set the five-second lifetime on the final transaction attempt. Creating
    // this timestamp before Firestore retries could make an effect expire before
    // the other players ever receive it on a slow connection.
    const now = Date.now();
    const event: PartyEffectEvent = {
      id: eventRef.id,
      roomCode: code,
      fromUid: user.uid,
      item,
      createdAtMs: now,
      expiresAtMs: now + PARTY_EFFECT_DURATION_MS,
    };
    committedEvent = event;

    transaction.update(playerRef, {
      effectCharge: player.effectCharge - 2,
      poseStreak: 0,
      updatedAtMs: now,
    });
    transaction.set(eventRef, {
      id: event.id,
      fromUid: event.fromUid,
      item: event.item,
      createdAtMs: event.createdAtMs,
      expiresAtMs: event.expiresAtMs,
    });
  });
  if (!committedEvent) throw new Error('ส่งไอเท็มไม่สำเร็จ กรุณาลองอีกครั้ง');
  return usesExplicitUid ? undefined : committedEvent;
}

export function subscribePartyEffects(
  roomCode: string,
  onEffect: (event: PartyEffectEvent) => void,
  onError?: SubscriptionErrorHandler,
): Unsubscribe {
  const user = requireCurrentUser();
  const code = normalizePartyCode(roomCode);
  const seen = new Set<string>();
  return onSnapshot(
    collection(db, 'partyRooms', code, 'events'),
    snapshot => {
      snapshot.docChanges().forEach(change => {
        if (change.type !== 'added' || seen.has(change.doc.id)) return;
        seen.add(change.doc.id);
        const event = mapPartyEffect(change.doc, code);
        // The arena starts its own local five-second display window. Do not use
        // the sender's wall clock here because phone clocks can differ enough to
        // incorrectly discard a newly delivered attack.
        if (!event || event.fromUid === user.uid) return;
        onEffect(event);
      });
    },
    forwardSubscriptionError(onError),
  );
}

function normalizeSignalPayload(
  type: PartySignalType,
  payload: PartySignalPayload,
): Record<string, string | number | null> | null {
  if (type === 'peer-left') {
    if (payload !== null) throw new Error('สัญญาณ peer-left ต้องไม่มี payload');
    return null;
  }
  if (!payload || typeof payload !== 'object') throw new Error('ข้อมูลสัญญาณ WebRTC ไม่ถูกต้อง');

  if (type === 'offer' || type === 'answer') {
    const description = payload as RTCSessionDescriptionInit;
    if (description.type !== type || typeof description.sdp !== 'string' || !description.sdp) {
      throw new Error(`ข้อมูล ${type} ไม่ถูกต้อง`);
    }
    return { type, sdp: description.sdp };
  }

  const candidate = payload as RTCIceCandidateInit;
  if (typeof candidate.candidate !== 'string') throw new Error('ICE candidate ไม่ถูกต้อง');
  return {
    candidate: candidate.candidate,
    sdpMid: candidate.sdpMid ?? null,
    sdpMLineIndex: candidate.sdpMLineIndex ?? null,
    usernameFragment: candidate.usernameFragment ?? null,
  };
}

export async function sendPartySignal(
  roomCode: string,
  toUid: string,
  type: PartySignalType,
  payload: PartySignalPayload,
): Promise<string> {
  const user = requireCurrentUser();
  const code = normalizePartyCode(roomCode);
  const cleanToUid = toUid.trim();
  if (!cleanToUid || cleanToUid === user.uid) throw new Error('ผู้รับสัญญาณ WebRTC ไม่ถูกต้อง');
  const normalizedPayload = normalizeSignalPayload(type, payload);
  const roomRef = doc(db, 'partyRooms', code);
  const signalRef = doc(collection(roomRef, 'signals'));
  const now = Date.now();

  // Membership is already verified atomically by Firestore Rules. A direct
  // write avoids three preliminary reads for every ICE candidate, which was
  // slow enough to make peer negotiation time out on mobile networks.
  await setDoc(signalRef, {
    id: signalRef.id,
    fromUid: user.uid,
    toUid: cleanToUid,
    type,
    payload: normalizedPayload,
    createdAtMs: now,
    expiresAtMs: now + PARTY_SIGNAL_LIFETIME_MS,
  });
  return signalRef.id;
}

export function subscribePartySignals(
  roomCode: string,
  onSignal: (signal: PartySignal) => void,
  onError?: SubscriptionErrorHandler,
): Unsubscribe {
  const user = requireCurrentUser();
  const code = normalizePartyCode(roomCode);
  const subscribedAtMs = Date.now();
  const seen = new Set<string>();
  const signalsQuery = query(
    collection(db, 'partyRooms', code, 'signals'),
    where('toUid', '==', user.uid),
  );
  return onSnapshot(
    signalsQuery,
    snapshot => {
      const now = Date.now();
      snapshot.docChanges().forEach(change => {
        if (change.type !== 'added' || seen.has(change.doc.id)) return;
        seen.add(change.doc.id);
        const signal = mapPartySignal(change.doc, code);
        if (!signal || signal.expiresAtMs <= now || signal.createdAtMs < subscribedAtMs - 10_000) return;
        try {
          onSignal(signal);
        } finally {
          void deleteDoc(change.doc.ref).catch(() => {});
        }
      });
    },
    forwardSubscriptionError(onError),
  );
}
