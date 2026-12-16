import {
  collection,
  doc,
  getDoc,
  getDocs,
  onSnapshot,
  orderBy,
  query,
  runTransaction,
  serverTimestamp,
  updateDoc,
  where,
  writeBatch,
  type DocumentData,
  type DocumentSnapshot,
  type FirestoreError,
  type Unsubscribe,
} from 'firebase/firestore';
import { auth, db } from '../lib/firebase';
import {
  deleteCurrentAccountAfterReauthentication,
  reauthenticateCurrentUser,
} from './authService';
import {
  clearLocalProgress,
  createProgressContextToken,
  createEmptyLearningData,
  setLocalProgressContext,
} from './progressService';
import type {
  Classroom,
  ClassroomChapterPlan,
  ClassroomLearningData,
  ClassroomLearningPlan,
  ClassroomMembership,
  ClassroomRemovalReason,
  LearningSessionRecord,
  TeacherAccount,
} from '../types';

export type {
  Classroom,
  ClassroomLearningData,
  ClassroomLearningPlan,
  ClassroomMembership,
  LearningSessionRecord,
  TeacherAccount,
} from '../types';

const CLASSROOM_CODE_ALPHABET = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789';
const CLASSROOM_CODE_LENGTH = 6;
const MAX_CLASSROOMS = 20;
const MAX_STUDENTS = 50;
const MAX_CREATE_ATTEMPTS = 48;
const CLASSROOM_CODE_PATTERN = /^[A-Za-z0-9]{6}$/;
const CLASSROOM_COLORS = [
  '#C5A028', '#2563EB', '#059669', '#7C3AED', '#DB2777',
  '#D97706', '#0891B2', '#DC2626', '#4F46E5', '#65A30D',
  '#0D9488', '#9333EA', '#EA580C', '#0284C7', '#16A34A',
  '#BE123C', '#A16207', '#475569', '#B45309', '#0369A1',
];

const DEFAULT_CHAPTER_PLAN: ClassroomChapterPlan = {
  enabled: true,
  preTest: true,
  theory: true,
  practice: true,
  postTest: true,
  miniGame: false,
};

export const DEFAULT_CLASSROOM_LEARNING_PLAN: ClassroomLearningPlan = {
  chapterOrder: [1, 2, 3],
  chapters: {
    '1': { ...DEFAULT_CHAPTER_PLAN },
    '2': { ...DEFAULT_CHAPTER_PLAN, miniGame: true },
    '3': { ...DEFAULT_CHAPTER_PLAN, miniGame: true },
  },
};

type SubscriptionErrorHandler = (error: Error) => void;

class ClassroomServiceError extends Error {
  constructor(
    public readonly reason: 'slot-taken' | 'membership-changed' | 'classroom-changed',
    message: string,
  ) {
    super(message);
    this.name = 'ClassroomServiceError';
  }
}

function cloneDefaultLearningPlan(): ClassroomLearningPlan {
  return {
    chapterOrder: [...DEFAULT_CLASSROOM_LEARNING_PLAN.chapterOrder],
    chapters: {
      '1': { ...DEFAULT_CLASSROOM_LEARNING_PLAN.chapters['1'] },
      '2': { ...DEFAULT_CLASSROOM_LEARNING_PLAN.chapters['2'] },
      '3': { ...DEFAULT_CLASSROOM_LEARNING_PLAN.chapters['3'] },
    },
  };
}

function normalizeChapterPlan(value: unknown, fallback: ClassroomChapterPlan): ClassroomChapterPlan {
  if (!value || typeof value !== 'object') return { ...fallback };
  const plan = value as Partial<ClassroomChapterPlan>;
  return {
    enabled: typeof plan.enabled === 'boolean' ? plan.enabled : fallback.enabled,
    preTest: typeof plan.preTest === 'boolean' ? plan.preTest : fallback.preTest,
    theory: typeof plan.theory === 'boolean' ? plan.theory : fallback.theory,
    practice: typeof plan.practice === 'boolean' ? plan.practice : fallback.practice,
    postTest: typeof plan.postTest === 'boolean' ? plan.postTest : fallback.postTest,
    miniGame: typeof plan.miniGame === 'boolean' ? plan.miniGame : fallback.miniGame,
  };
}

function normalizeLearningPlan(value: unknown): ClassroomLearningPlan {
  const fallback = cloneDefaultLearningPlan();
  if (!value || typeof value !== 'object') return fallback;
  const raw = value as Partial<ClassroomLearningPlan>;
  const order = Array.isArray(raw.chapterOrder)
    ? raw.chapterOrder.filter((item): item is 1 | 2 | 3 => item === 1 || item === 2 || item === 3)
    : [];
  const uniqueOrder = Array.from(new Set(order));
  const chapters = raw.chapters as Partial<ClassroomLearningPlan['chapters']> | undefined;
  const normalized: ClassroomLearningPlan = {
    chapterOrder: uniqueOrder.length === 3 ? uniqueOrder : fallback.chapterOrder,
    chapters: {
      '1': normalizeChapterPlan(chapters?.['1'], fallback.chapters['1']),
      '2': normalizeChapterPlan(chapters?.['2'], fallback.chapters['2']),
      '3': normalizeChapterPlan(chapters?.['3'], fallback.chapters['3']),
    },
  };
  normalized.chapters['1'].miniGame = false;
  return normalized;
}

function assertUsefulLearningPlan(plan: ClassroomLearningPlan): ClassroomLearningPlan {
  const enabled = plan.chapterOrder.filter(chapter => plan.chapters[String(chapter) as '1' | '2' | '3'].enabled);
  if (enabled.length === 0) throw new Error('เส้นทางการเรียนรู้ต้องเปิดใช้งานอย่างน้อย 1 บท');
  enabled.forEach((chapter) => {
    const config = plan.chapters[String(chapter) as '1' | '2' | '3'];
    const hasStage = config.preTest
      || config.theory
      || config.practice
      || config.postTest
      || (chapter !== 1 && config.miniGame);
    if (!hasStage) throw new Error(`บทที่ ${chapter} ต้องเปิดอย่างน้อย 1 ขั้นตอนการเรียนรู้`);
  });
  return plan;
}

function timestampToMillis(value: unknown): number | null {
  if (value && typeof value === 'object' && 'toMillis' in value) {
    const toMillis = (value as { toMillis?: unknown }).toMillis;
    if (typeof toMillis === 'function') return toMillis.call(value) as number;
  }
  return typeof value === 'number' && Number.isFinite(value) ? value : null;
}

function normalizeSessionHistory(value: unknown): LearningSessionRecord[] {
  if (!Array.isArray(value)) return [];
  return value.flatMap((item) => {
    if (!item || typeof item !== 'object') return [];
    const record = item as Partial<LearningSessionRecord>;
    if (
      typeof record.id !== 'string'
      || !Number.isFinite(record.startedAt)
      || !Number.isFinite(record.lastActiveAt)
      || !Number.isFinite(record.durationSeconds)
    ) return [];
    return [{
      id: record.id,
      startedAt: Math.max(0, Math.floor(record.startedAt!)),
      lastActiveAt: Math.max(0, Math.floor(record.lastActiveAt!)),
      durationSeconds: Math.max(0, Math.min(86400, Math.floor(record.durationSeconds!))),
    }];
  }).slice(-50);
}

function mapTeacherAccount(snapshot: DocumentSnapshot<DocumentData>): TeacherAccount | null {
  if (!snapshot.exists()) return null;
  const data = snapshot.data();
  return {
    uid: snapshot.id,
    email: typeof data.email === 'string' ? data.email : '',
    displayName: typeof data.displayName === 'string' ? data.displayName : '',
    status: data.status === 'deleted' ? 'deleted' : data.status === 'deleting' ? 'deleting' : 'active',
    createdAt: timestampToMillis(data.createdAt),
    updatedAt: timestampToMillis(data.updatedAt),
    deletedAt: timestampToMillis(data.deletedAt),
  };
}

function mapClassroom(snapshot: DocumentSnapshot<DocumentData>): Classroom | null {
  if (!snapshot.exists()) return null;
  const data = snapshot.data();
  return {
    code: snapshot.id,
    teacherUid: typeof data.teacherUid === 'string' ? data.teacherUid : '',
    teacherEmail: typeof data.teacherEmail === 'string' ? data.teacherEmail : '',
    teacherDisplayName: typeof data.teacherDisplayName === 'string' ? data.teacherDisplayName : '',
    slotId: typeof data.slotId === 'string' ? data.slotId : '',
    name: typeof data.name === 'string' ? data.name : '',
    color: typeof data.color === 'string' ? data.color : CLASSROOM_COLORS[0],
    status: data.status === 'deleting' || data.status === 'deleted' ? data.status : 'active',
    enrollmentOpen: typeof data.enrollmentOpen === 'boolean' ? data.enrollmentOpen : true,
    memberCount: typeof data.memberCount === 'number' && Number.isFinite(data.memberCount)
      ? Math.max(0, Math.floor(data.memberCount))
      : 0,
    learningPlan: normalizeLearningPlan(data.learningPlan),
    createdAt: timestampToMillis(data.createdAt),
    updatedAt: timestampToMillis(data.updatedAt),
    deletedAt: timestampToMillis(data.deletedAt),
  };
}

function mapMembership(snapshot: DocumentSnapshot<DocumentData>): ClassroomMembership | null {
  if (!snapshot.exists()) return null;
  const data = snapshot.data();
  const studentEmail = typeof data.studentEmail === 'string' ? data.studentEmail : '';
  const learningData = data.learningData && typeof data.learningData === 'object'
    ? data.learningData as ClassroomLearningData
    : createEmptyLearningData(studentEmail);
  return {
    studentUid: snapshot.id,
    studentEmail,
    classroomCode: typeof data.classroomCode === 'string' ? data.classroomCode : '',
    teacherUid: typeof data.teacherUid === 'string' ? data.teacherUid : '',
    memberSlotId: typeof data.memberSlotId === 'string' ? data.memberSlotId : '',
    progressContextToken: typeof data.progressContextToken === 'string' ? data.progressContextToken : '',
    displayName: typeof data.displayName === 'string' ? data.displayName : '',
    status: data.status === 'removed' ? 'removed' : 'active',
    resetRequired: data.resetRequired === true,
    learningData,
    sessionHistory: normalizeSessionHistory(data.sessionHistory),
    joinedAt: timestampToMillis(data.joinedAt),
    lastSeenAt: timestampToMillis(data.lastSeenAt),
    updatedAt: timestampToMillis(data.updatedAt),
    removedAt: timestampToMillis(data.removedAt),
    removalReason: data.removalReason as ClassroomRemovalReason | undefined,
  };
}

function requireCurrentUser(expectedUid?: string) {
  const user = auth.currentUser;
  if (!user?.uid || !user.email) throw new Error('กรุณาเข้าสู่ระบบก่อนดำเนินการ');
  if (expectedUid && user.uid !== expectedUid) throw new Error('คุณไม่มีสิทธิ์ดำเนินการแทนบัญชีอื่น');
  return user;
}

function normalizeClassroomCode(code: string): string {
  const clean = code.trim();
  if (!CLASSROOM_CODE_PATTERN.test(clean)) {
    throw new Error('รหัสชั้นเรียนต้องมี 6 ตัว และคำนึงถึงตัวพิมพ์ใหญ่-เล็ก');
  }
  return clean;
}

function normalizeName(value: string, label: string, maxLength: number): string {
  const clean = value.trim().replace(/\s+/g, ' ');
  if (!clean) throw new Error(`กรุณากรอก${label}`);
  if (clean.length > maxLength) throw new Error(`${label}ต้องไม่เกิน ${maxLength} ตัวอักษร`);
  return clean;
}

function normalizeColor(value: string): string {
  const clean = value.trim();
  if (!/^#[0-9A-Fa-f]{6}$/.test(clean)) throw new Error('รูปแบบสีของห้องเรียนไม่ถูกต้อง');
  return clean.toUpperCase();
}

function randomClassroomCode(): string {
  if (!globalThis.crypto?.getRandomValues) {
    throw new Error('อุปกรณ์นี้ไม่รองรับการสร้างรหัสชั้นเรียนอย่างปลอดภัย');
  }
  let result = '';
  while (result.length < CLASSROOM_CODE_LENGTH) {
    const bytes = crypto.getRandomValues(new Uint8Array(16));
    for (const value of bytes) {
      if (value >= 248) continue;
      result += CLASSROOM_CODE_ALPHABET[value % CLASSROOM_CODE_ALPHABET.length];
      if (result.length === CLASSROOM_CODE_LENGTH) break;
    }
  }
  return result;
}

function slotId(index: number): string {
  return String(index + 1).padStart(2, '0');
}

function randomizedMemberSlotIds(): string[] {
  const ids = Array.from({ length: MAX_STUDENTS }, (_, index) => slotId(index));
  const random = crypto.getRandomValues(new Uint32Array(1))[0] % ids.length;
  return [...ids.slice(random), ...ids.slice(0, random)];
}

function forwardSubscriptionError(handler: SubscriptionErrorHandler | undefined) {
  return (error: FirestoreError) => handler?.(error);
}

export function subscribeTeacherAccount(
  uid: string,
  onValue: (account: TeacherAccount | null) => void,
  onError?: SubscriptionErrorHandler,
): Unsubscribe {
  return onSnapshot(
    doc(db, 'teacherAccounts', uid),
    snapshot => onValue(mapTeacherAccount(snapshot)),
    forwardSubscriptionError(onError),
  );
}

export async function convertAccountToTeacher(password: string): Promise<TeacherAccount> {
  const user = await reauthenticateCurrentUser(password);
  if (!user.email) throw new Error('บัญชีนี้ไม่มีอีเมลสำหรับสร้างบัญชีผู้สอน');

  const membershipSnap = await getDoc(doc(db, 'classroomMemberships', user.uid));
  if (membershipSnap.exists()) {
    throw new Error('กรุณาออกจากชั้นเรียนเดิมและยืนยันการรีเซ็ตความก้าวหน้าก่อนเปลี่ยนเป็นบัญชีผู้สอน');
  }

  const accountRef = doc(db, 'teacherAccounts', user.uid);
  await runTransaction(db, async (transaction) => {
    const accountSnap = await transaction.get(accountRef);
    if (accountSnap.exists()) return;
    const displayName = user.email!.split('@')[0] || user.email!;
    transaction.set(accountRef, {
      uid: user.uid,
      email: user.email,
      displayName,
      status: 'active',
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
  });

  const snapshot = await getDoc(accountRef);
  const account = mapTeacherAccount(snapshot);
  if (!account) throw new Error('ไม่สามารถสร้างบัญชีผู้สอนได้ กรุณาลองใหม่');
  return account;
}

export function subscribeTeacherClassrooms(
  uid: string,
  onValue: (classrooms: Classroom[]) => void,
  onError?: SubscriptionErrorHandler,
): Unsubscribe {
  const roomsQuery = query(
    collection(db, 'classrooms'),
    where('teacherUid', '==', uid),
    orderBy('createdAt', 'desc'),
  );
  const membersQuery = query(
    collection(db, 'classroomMemberships'),
    where('teacherUid', '==', uid),
    where('status', '==', 'active'),
  );
  let rooms: Classroom[] = [];
  let counts = new Map<string, number>();
  const emit = () => onValue(rooms.map(room => ({
    ...room,
    memberCount: counts.get(room.code) ?? 0,
  })));
  const unsubscribeRooms = onSnapshot(
    roomsQuery,
    snapshot => {
      rooms = snapshot.docs
        .map(mapClassroom)
        .filter((room): room is Classroom => Boolean(room && room.status !== 'deleted'));
      emit();
    },
    forwardSubscriptionError(onError),
  );
  const unsubscribeMembers = onSnapshot(
    membersQuery,
    snapshot => {
      counts = new Map<string, number>();
      snapshot.docs.forEach((member) => {
        const code = member.data().classroomCode;
        if (typeof code === 'string') counts.set(code, (counts.get(code) ?? 0) + 1);
      });
      emit();
    },
    forwardSubscriptionError(onError),
  );
  return () => {
    unsubscribeRooms();
    unsubscribeMembers();
  };
}

export function subscribeClassroom(
  code: string,
  onValue: (classroom: Classroom | null) => void,
  onError?: SubscriptionErrorHandler,
): Unsubscribe {
  let cleanCode: string;
  try {
    cleanCode = normalizeClassroomCode(code);
  } catch (error) {
    onError?.(error instanceof Error ? error : new Error('รหัสชั้นเรียนไม่ถูกต้อง'));
    return () => {};
  }
  return onSnapshot(
    doc(db, 'classrooms', cleanCode),
    snapshot => {
      const room = mapClassroom(snapshot);
      onValue(room?.status === 'active' ? room : null);
    },
    forwardSubscriptionError(onError),
  );
}

export async function createClassroom(params: {
  teacherUid: string;
  teacherEmail: string;
  name: string;
  color?: string;
}): Promise<Classroom> {
  const user = requireCurrentUser(params.teacherUid);
  const name = normalizeName(params.name, 'ชื่อห้องเรียน', 80);
  const requestedColor = params.color ? normalizeColor(params.color) : null;
  if (params.teacherEmail.trim() !== user.email) throw new Error('อีเมลผู้สอนไม่ตรงกับบัญชีที่เข้าสู่ระบบ');

  const accountRef = doc(db, 'teacherAccounts', params.teacherUid);
  const accountSnap = await getDoc(accountRef);
  const account = mapTeacherAccount(accountSnap);
  if (!account || account.status !== 'active') {
    throw new Error('บัญชีผู้สอนกำลังปิดและไม่สามารถสร้างห้องเรียนใหม่ได้');
  }

  for (let attempt = 0; attempt < MAX_CREATE_ATTEMPTS; attempt += 1) {
    const occupiedSlots = await getDocs(collection(db, 'teacherClassroomSlots', params.teacherUid, 'slots'));
    const occupiedIds = new Set(occupiedSlots.docs.map(item => item.id));
    const availableIndex = Array.from({ length: MAX_CLASSROOMS }, (_, index) => index)
      .find(index => !occupiedIds.has(slotId(index)));
    if (availableIndex === undefined) throw new Error('บัญชีผู้สอนสร้างห้องเรียนครบ 20 ห้องแล้ว');

    const roomSlotId = slotId(availableIndex);
    const code = randomClassroomCode();
    const roomRef = doc(db, 'classrooms', code);
    const slotRef = doc(db, 'teacherClassroomSlots', params.teacherUid, 'slots', roomSlotId);
    try {
      await runTransaction(db, async (transaction) => {
        const latestAccount = await transaction.get(accountRef);
        const existingRoom = await transaction.get(roomRef);
        const existingSlot = await transaction.get(slotRef);
        if (!latestAccount.exists() || latestAccount.data().status !== 'active') {
          throw new Error('บัญชีผู้สอนกำลังปิดและไม่สามารถสร้างห้องเรียนใหม่ได้');
        }
        if (existingRoom.exists()) throw new ClassroomServiceError('classroom-changed', 'รหัสซ้ำ');
        if (existingSlot.exists()) throw new ClassroomServiceError('slot-taken', 'slot ถูกใช้แล้ว');

        const displayName = latestAccount.data().displayName as string;
        transaction.set(roomRef, {
          code,
          teacherUid: params.teacherUid,
          teacherEmail: params.teacherEmail.trim(),
          teacherDisplayName: displayName,
          slotId: roomSlotId,
          name,
          color: requestedColor ?? CLASSROOM_COLORS[availableIndex % CLASSROOM_COLORS.length],
          status: 'active',
          enrollmentOpen: true,
          memberCount: 0,
          learningPlan: cloneDefaultLearningPlan(),
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
        transaction.set(slotRef, {
          code,
          teacherUid: params.teacherUid,
          slotId: roomSlotId,
          createdAt: serverTimestamp(),
        });
      });
      const created = mapClassroom(await getDoc(roomRef));
      if (created) return created;
    } catch (error) {
      if (error instanceof Error && error.message === 'ไม่พบบัญชีผู้สอน') throw error;
      if (error instanceof ClassroomServiceError) continue;
      throw error;
    }
  }
  throw new Error('ไม่สามารถสร้างรหัสห้องเรียนที่ไม่ซ้ำได้ กรุณาลองใหม่');
}

export async function updateClassroom(
  code: string,
  patch: Partial<Pick<Classroom, 'name' | 'color' | 'learningPlan' | 'enrollmentOpen'>>,
): Promise<void> {
  requireCurrentUser();
  const cleanCode = normalizeClassroomCode(code);
  const updates: Record<string, unknown> = { updatedAt: serverTimestamp() };
  if (patch.name !== undefined) updates.name = normalizeName(patch.name, 'ชื่อห้องเรียน', 80);
  if (patch.color !== undefined) updates.color = normalizeColor(patch.color);
  if (patch.enrollmentOpen !== undefined) {
    if (typeof patch.enrollmentOpen !== 'boolean') {
      throw new Error('สถานะการรับนักเรียนไม่ถูกต้อง');
    }
    updates.enrollmentOpen = patch.enrollmentOpen;
  }
  if (patch.learningPlan !== undefined) {
    updates.learningPlan = assertUsefulLearningPlan(normalizeLearningPlan(patch.learningPlan));
  }
  if (Object.keys(updates).length === 1) return;
  await updateDoc(doc(db, 'classrooms', cleanCode), updates as DocumentData);
}

export async function deleteClassroom(code: string): Promise<void> {
  const user = requireCurrentUser();
  const cleanCode = normalizeClassroomCode(code);
  const roomRef = doc(db, 'classrooms', cleanCode);
  const initialRoom = mapClassroom(await getDoc(roomRef));
  if (!initialRoom || initialRoom.status === 'deleted') return;
  if (initialRoom.teacherUid !== user.uid) throw new Error('คุณไม่มีสิทธิ์ลบห้องเรียนนี้');

  if (initialRoom.status === 'active') {
    await updateDoc(roomRef, { status: 'deleting', updatedAt: serverTimestamp() });
  }

  const membersQuery = query(
    collection(db, 'classroomMemberships'),
    where('teacherUid', '==', user.uid),
    where('classroomCode', '==', cleanCode),
    where('status', '==', 'active'),
  );
  const members = await getDocs(membersQuery);
  for (const memberSnapshot of members.docs) {
    await runTransaction(db, async transaction => {
      const latestMemberSnapshot = await transaction.get(memberSnapshot.ref);
      if (!latestMemberSnapshot.exists()) return;
      const latestMember = mapMembership(latestMemberSnapshot);
      if (
        !latestMember
        || latestMember.status !== 'active'
        || latestMember.teacherUid !== user.uid
        || latestMember.classroomCode !== cleanCode
      ) return;
      transaction.update(memberSnapshot.ref, {
        studentEmail: '',
        displayName: 'ออกจากชั้นเรียนแล้ว',
        status: 'removed',
        resetRequired: true,
        learningData: createEmptyLearningData(''),
        sessionHistory: [],
        removalReason: 'classroom-deleted',
        removedAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
      transaction.delete(doc(db, 'classrooms', cleanCode, 'memberSlots', latestMember.memberSlotId));
    });
  }

  const teacherSlotRef = doc(db, 'teacherClassroomSlots', user.uid, 'slots', initialRoom.slotId);
  await runTransaction(db, async transaction => {
    const latestRoomSnapshot = await transaction.get(roomRef);
    const teacherSlotSnapshot = await transaction.get(teacherSlotRef);
    if (!latestRoomSnapshot.exists() || latestRoomSnapshot.data().status === 'deleted') return;
    if (latestRoomSnapshot.data().teacherUid !== user.uid) throw new Error('คุณไม่มีสิทธิ์ลบห้องเรียนนี้');
    if (teacherSlotSnapshot.exists()) transaction.delete(teacherSlotRef);
    transaction.set(roomRef, {
      code: cleanCode,
      status: 'deleted',
      deletedAt: serverTimestamp(),
    });
  });
}

export async function getClassroomPreview(code: string): Promise<Classroom | null> {
  const cleanCode = normalizeClassroomCode(code);
  const room = mapClassroom(await getDoc(doc(db, 'classrooms', cleanCode)));
  if (room?.status === 'active' && !room.enrollmentOpen) {
    throw new Error('ชั้นเรียนนี้ปิดรับนักเรียนชั่วคราว กรุณาติดต่อผู้สอน');
  }
  return room?.status === 'active' ? room : null;
}

export async function joinClassroom(params: {
  studentUid: string;
  studentEmail: string;
  code: string;
  displayName: string;
}): Promise<ClassroomMembership> {
  const user = requireCurrentUser(params.studentUid);
  if (params.studentEmail.trim() !== user.email) throw new Error('อีเมลนักเรียนไม่ตรงกับบัญชีที่เข้าสู่ระบบ');
  const cleanCode = normalizeClassroomCode(params.code);
  const displayName = normalizeName(params.displayName, 'ชื่อของคุณ', 60);
  const membershipRef = doc(db, 'classroomMemberships', params.studentUid);
  const existingMembership = mapMembership(await getDoc(membershipRef));
  if (existingMembership) {
    if (existingMembership.status === 'active' && existingMembership.classroomCode === cleanCode) {
      return existingMembership;
    }
    throw new Error(existingMembership.resetRequired
      ? 'กรุณายืนยันการรีเซ็ตข้อมูลจากชั้นเรียนเดิมก่อนเข้าร่วมห้องใหม่'
      : 'บัญชีนี้อยู่ในชั้นเรียนอื่นแล้ว');
  }

  const roomRef = doc(db, 'classrooms', cleanCode);
  const userRef = doc(db, 'users', params.studentUid);
  const emptyLearningData = createEmptyLearningData(params.studentEmail);
  const progressContext = {
    token: createProgressContextToken(),
    classroomCode: cleanCode,
  };
  for (const memberSlotId of randomizedMemberSlotIds()) {
    const memberSlotRef = doc(db, 'classrooms', cleanCode, 'memberSlots', memberSlotId);
    try {
      await runTransaction(db, async (transaction) => {
        const roomSnapshot = await transaction.get(roomRef);
        const membershipSnapshot = await transaction.get(membershipRef);
        const userSnapshot = await transaction.get(userRef);
        const room = mapClassroom(roomSnapshot);
        if (!room || room.status !== 'active' || !room.enrollmentOpen) {
          throw new ClassroomServiceError('classroom-changed', 'ห้องเรียนนี้ปิดรับนักเรียนแล้ว');
        }
        if (membershipSnapshot.exists()) {
          throw new ClassroomServiceError('membership-changed', 'บัญชีนี้เข้าร่วมชั้นเรียนแล้ว');
        }
        transaction.set(membershipRef, {
          studentUid: params.studentUid,
          studentEmail: params.studentEmail.trim(),
          classroomCode: cleanCode,
          teacherUid: room.teacherUid,
          memberSlotId,
          progressContextToken: progressContext.token,
          displayName,
          status: 'active',
          resetRequired: false,
          learningData: emptyLearningData,
          sessionHistory: [],
          joinedAt: serverTimestamp(),
          lastSeenAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
        transaction.set(memberSlotRef, {
          classroomCode: cleanCode,
          teacherUid: room.teacherUid,
          studentUid: params.studentUid,
          slotId: memberSlotId,
          createdAt: serverTimestamp(),
        });
        transaction.set(userRef, {
          email: params.studentEmail.trim(),
          progress: {},
          learningData: emptyLearningData,
          progressContext,
          progressResetAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
          ...(!userSnapshot.exists() ? { createdAt: serverTimestamp() } : {}),
        }, { merge: true });
      });
      clearLocalProgress(params.studentEmail);
      setLocalProgressContext(params.studentEmail, progressContext);
      const membership = mapMembership(await getDoc(membershipRef));
      if (membership) return membership;
    } catch (error) {
      if (error instanceof ClassroomServiceError && error.reason !== 'slot-taken') throw error;
      if (error instanceof ClassroomServiceError && error.reason === 'slot-taken') continue;
      if ((error as { code?: string })?.code === 'permission-denied') continue;
      throw error;
    }
  }
  throw new Error('ห้องเรียนนี้มีนักเรียนครบ 50 คนแล้ว');
}

export function subscribeClassroomMembership(
  uid: string,
  onValue: (membership: ClassroomMembership | null) => void,
  onError?: SubscriptionErrorHandler,
): Unsubscribe {
  return onSnapshot(
    doc(db, 'classroomMemberships', uid),
    snapshot => onValue(mapMembership(snapshot)),
    forwardSubscriptionError(onError),
  );
}

export async function leaveClassroom(studentUid: string): Promise<void> {
  const user = requireCurrentUser(studentUid);
  const membershipRef = doc(db, 'classroomMemberships', studentUid);
  const userRef = doc(db, 'users', studentUid);
  let studentEmail = user.email!;
  const progressContext = {
    token: createProgressContextToken(),
    classroomCode: '',
  };
  await runTransaction(db, async (transaction) => {
    const membershipSnapshot = await transaction.get(membershipRef);
    const userSnapshot = await transaction.get(userRef);
    if (!membershipSnapshot.exists()) return;
    const membership = mapMembership(membershipSnapshot);
    if (!membership) return;
    studentEmail = membership.studentEmail || studentEmail;
    const emptyLearningData = createEmptyLearningData(studentEmail);
    transaction.delete(doc(db, 'classrooms', membership.classroomCode, 'memberSlots', membership.memberSlotId));
    transaction.delete(membershipRef);
    transaction.set(userRef, {
      email: studentEmail,
      progress: {},
      learningData: emptyLearningData,
      progressContext,
      progressResetAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
      ...(!userSnapshot.exists() ? { createdAt: serverTimestamp() } : {}),
    }, { merge: true });
  });
  clearLocalProgress(studentEmail);
  setLocalProgressContext(studentEmail, progressContext);
}

export async function acknowledgeClassroomRemoval(studentUid: string): Promise<void> {
  const user = requireCurrentUser(studentUid);
  const membershipRef = doc(db, 'classroomMemberships', studentUid);
  const userRef = doc(db, 'users', studentUid);
  let studentEmail = user.email!;
  const progressContext = {
    token: createProgressContextToken(),
    classroomCode: '',
  };
  await runTransaction(db, async transaction => {
    const membershipSnapshot = await transaction.get(membershipRef);
    const userSnapshot = await transaction.get(userRef);
    if (!membershipSnapshot.exists()) return;
    const membership = mapMembership(membershipSnapshot);
    if (!membership || membership.status !== 'removed') {
      throw new Error('ข้อมูลการออกจากชั้นเรียนยังไม่พร้อมรีเซ็ต');
    }
    studentEmail = membership.studentEmail || studentEmail;
    const emptyLearningData = createEmptyLearningData(studentEmail);
    transaction.delete(membershipRef);
    transaction.set(userRef, {
      email: studentEmail,
      progress: {},
      learningData: emptyLearningData,
      progressContext,
      progressResetAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
      ...(!userSnapshot.exists() ? { createdAt: serverTimestamp() } : {}),
    }, { merge: true });
  });
  clearLocalProgress(studentEmail);
  setLocalProgressContext(studentEmail, progressContext);
}

type StudentsValueHandler = (students: ClassroomMembership[]) => void;

export function subscribeClassroomStudents(
  code: string,
  onValue: StudentsValueHandler,
  onError?: SubscriptionErrorHandler,
): Unsubscribe;
export function subscribeClassroomStudents(
  teacherUid: string,
  code: string,
  onValue: StudentsValueHandler,
  onError?: SubscriptionErrorHandler,
): Unsubscribe;
export function subscribeClassroomStudents(
  first: string,
  second: string | StudentsValueHandler,
  third?: StudentsValueHandler | SubscriptionErrorHandler,
  fourth?: SubscriptionErrorHandler,
): Unsubscribe {
  const user = requireCurrentUser();
  const hasExplicitTeacher = typeof second === 'string';
  const teacherUid = hasExplicitTeacher ? first : user.uid;
  const code = normalizeClassroomCode(hasExplicitTeacher ? second : first);
  const onValue = (hasExplicitTeacher ? third : second) as StudentsValueHandler;
  const onError = hasExplicitTeacher ? fourth : third as SubscriptionErrorHandler | undefined;
  if (teacherUid !== user.uid) {
    onError?.(new Error('คุณไม่มีสิทธิ์ดูรายชื่อนักเรียนของผู้สอนคนอื่น'));
    return () => {};
  }
  const studentsQuery = query(
    collection(db, 'classroomMemberships'),
    where('teacherUid', '==', teacherUid),
    where('classroomCode', '==', code),
    where('status', '==', 'active'),
    orderBy('joinedAt', 'asc'),
  );
  return onSnapshot(
    studentsQuery,
    snapshot => onValue(snapshot.docs.map(mapMembership).filter((item): item is ClassroomMembership => Boolean(item))),
    forwardSubscriptionError(onError),
  );
}

export async function removeStudentFromClassroom(code: string, studentUid: string): Promise<void> {
  const user = requireCurrentUser();
  const cleanCode = normalizeClassroomCode(code);
  const roomRef = doc(db, 'classrooms', cleanCode);
  const membershipRef = doc(db, 'classroomMemberships', studentUid);
  await runTransaction(db, async (transaction) => {
    const roomSnapshot = await transaction.get(roomRef);
    const membershipSnapshot = await transaction.get(membershipRef);
    const room = mapClassroom(roomSnapshot);
    const membership = mapMembership(membershipSnapshot);
    if (!room || room.teacherUid !== user.uid) throw new Error('คุณไม่มีสิทธิ์จัดการห้องเรียนนี้');
    if (!membership || membership.classroomCode !== cleanCode || membership.status !== 'active') return;
    transaction.update(membershipRef, {
      studentEmail: '',
      displayName: 'ออกจากชั้นเรียนแล้ว',
      status: 'removed',
      resetRequired: true,
      learningData: createEmptyLearningData(''),
      sessionHistory: [],
      removalReason: 'teacher-removed',
      removedAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    transaction.delete(doc(db, 'classrooms', cleanCode, 'memberSlots', membership.memberSlotId));
  });
}

export async function syncClassroomLearningData(
  studentUid: string,
  learningData: ClassroomLearningData,
  sessionHistory: LearningSessionRecord[] = learningData.engagement.sessionHistory,
): Promise<void> {
  requireCurrentUser(studentUid);
  const membershipRef = doc(db, 'classroomMemberships', studentUid);
  const membership = mapMembership(await getDoc(membershipRef));
  if (!membership || membership.status !== 'active') return;
  await updateDoc(membershipRef, {
    learningData,
    sessionHistory: normalizeSessionHistory(sessionHistory),
    lastSeenAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  });
}

async function markOrphanedTeacherMembershipsRemoved(teacherUid: string): Promise<void> {
  const memberships = await getDocs(query(
    collection(db, 'classroomMemberships'),
    where('teacherUid', '==', teacherUid),
    where('status', '==', 'active'),
  ));
  for (let offset = 0; offset < memberships.docs.length; offset += 200) {
    const batch = writeBatch(db);
    memberships.docs.slice(offset, offset + 200).forEach((membership) => {
      const data = membership.data();
      batch.update(membership.ref, {
        studentEmail: '',
        displayName: 'ออกจากชั้นเรียนแล้ว',
        status: 'removed',
        resetRequired: true,
        learningData: createEmptyLearningData(''),
        sessionHistory: [],
        removalReason: 'teacher-account-deleted',
        removedAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
      if (data.classroomCode && data.memberSlotId) {
        batch.delete(doc(db, 'classrooms', data.classroomCode, 'memberSlots', data.memberSlotId));
      }
    });
    await batch.commit();
  }
}

export async function deleteTeacherAccount(password: string): Promise<void> {
  const user = await reauthenticateCurrentUser(password);
  const accountRef = doc(db, 'teacherAccounts', user.uid);
  await runTransaction(db, async transaction => {
    const accountSnapshot = await transaction.get(accountRef);
    if (!accountSnapshot.exists()) throw new Error('ไม่พบบัญชีผู้สอน');
    if (accountSnapshot.data().status === 'active') {
      transaction.update(accountRef, {
        status: 'deleting',
        updatedAt: serverTimestamp(),
      });
    }
  });
  const rooms = await getDocs(query(collection(db, 'classrooms'), where('teacherUid', '==', user.uid)));
  for (const roomSnapshot of rooms.docs) {
    const room = mapClassroom(roomSnapshot);
    if (room && room.status !== 'deleted') await deleteClassroom(room.code);
  }
  await markOrphanedTeacherMembershipsRemoved(user.uid);

  const slots = await getDocs(collection(db, 'teacherClassroomSlots', user.uid, 'slots'));
  for (let offset = 0; offset < slots.docs.length; offset += 400) {
    const batch = writeBatch(db);
    slots.docs.slice(offset, offset + 400).forEach(slot => batch.delete(slot.ref));
    await batch.commit();
  }
  await runTransaction(db, async transaction => {
    const accountSnapshot = await transaction.get(accountRef);
    if (!accountSnapshot.exists() || accountSnapshot.data().status === 'deleted') return;
    if (accountSnapshot.data().status !== 'deleting') {
      throw new Error('สถานะการปิดบัญชีผู้สอนไม่ถูกต้อง กรุณาลองใหม่');
    }
    transaction.set(accountRef, {
      uid: user.uid,
      status: 'deleted',
      deletedAt: serverTimestamp(),
    });
  });
  await deleteCurrentAccountAfterReauthentication();
}
