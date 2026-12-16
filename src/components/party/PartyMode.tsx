import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import {
  ArrowLeft,
  Check,
  Copy,
  Crown,
  DoorOpen,
  Gamepad2,
  KeyRound,
  Loader2,
  LogIn,
  Medal,
  Play,
  Plus,
  ShieldCheck,
  Sparkles,
  Trophy,
  UserRound,
  UsersRound,
  Wifi,
  WifiOff,
  X,
} from 'lucide-react';
import type { UserSession } from '../../types';
import {
  createPartyRoom,
  joinPartyRoom,
  leavePartyRoom,
  startPartyGame,
  subscribePartyPlayers,
  subscribePartyRoom,
  type PartyPlayer,
  type PartyRoom,
} from '../../services/partyGameService';
import ThemeBackdrop from '../ThemeBackdrop';
import WannaLogo from '../WannaLogo';
import usePartyMesh from './usePartyMesh';
import PartyGameArena, { preparePartyVisionModels } from './PartyGameArena';

interface PartyModeProps {
  session: UserSession;
  onClose: () => void;
}

type PartyStage = 'menu' | 'lobby' | 'game' | 'results';

function getDisplayName(session: UserSession): string {
  const emailName = (session.email ?? '').split('@')[0]?.trim();
  return (emailName || 'ผู้เล่นวันนา').slice(0, 36);
}

function normalizeRoomCode(value: string): string {
  return value.toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 6);
}

function explainError(error: unknown): string {
  const message = error instanceof Error ? error.message : '';
  if (message.includes('ROOM_NOT_FOUND')) return 'ไม่พบห้องนี้ กรุณาตรวจรหัสจากโฮสต์อีกครั้ง';
  if (message.includes('ROOM_FULL')) return 'ห้องนี้มีผู้เล่นครบ 5 คนแล้ว';
  if (message.includes('ROOM_NOT_JOINABLE')) return 'ห้องนี้เริ่มเกมหรือปิดไปแล้ว';
  if (message.includes('MIN_PLAYERS')) return 'ต้องมีผู้เล่นอย่างน้อย 2 คนก่อนเริ่มเกม';
  if (message.includes('permission-denied')) return 'ยังเชื่อมต่อห้องปาร์ตี้ไม่ได้ กรุณาลองใหม่อีกครั้ง';
  return message || 'เกิดข้อผิดพลาดในการเชื่อมต่อห้อง กรุณาลองใหม่';
}

function unlockPartyAudio(): void {
  const audio = new Audio('/audio/wanna/countdown-1.mp3');
  audio.volume = 0.001;
  void audio.play()
    .then(() => {
      audio.pause();
      audio.currentTime = 0;
    })
    .catch(() => {});
}

function CameraPreview({ stream, mirrored = false }: { stream: MediaStream | null; mirrored?: boolean }) {
  const videoRef = useRef<HTMLVideoElement | null>(null);

  useEffect(() => {
    const video = videoRef.current;
    if (!video) return;
    video.srcObject = stream;
    if (stream) void video.play().catch(() => {});
    return () => {
      if (video.srcObject === stream) video.srcObject = null;
    };
  }, [stream]);

  return (
    <video
      ref={videoRef}
      autoPlay
      playsInline
      muted
      className={`h-full w-full object-cover ${mirrored ? 'scale-x-[-1]' : ''}`}
    />
  );
}

function LobbyPlayerCard({
  player,
  hostUid,
  localUid,
  stream,
  fallbackFrame,
  connectionState,
}: {
  player: PartyPlayer | null;
  hostUid: string;
  localUid: string;
  stream: MediaStream | null;
  fallbackFrame?: string | null;
  connectionState?: RTCPeerConnectionState;
}) {
  const isLocal = player?.uid === localUid;
  const connected = isLocal || Boolean(stream) && connectionState === 'connected';
  const usingFallback = !stream && Boolean(fallbackFrame);
  return (
    <div className={`relative aspect-[4/3] overflow-hidden rounded-2xl border ${player ? 'border-white/15 bg-[#121827]' : 'border-dashed border-white/10 bg-black/15'} shadow-lg`}>
      {player ? (
        stream ? (
          <CameraPreview stream={stream} mirrored />
        ) : fallbackFrame ? (
          <img
            src={fallbackFrame}
            alt={`ภาพกล้องสำรองของ ${player.displayName}`}
            className="h-full w-full scale-x-[-1] object-cover"
          />
        ) : (
          <div className="flex h-full flex-col items-center justify-center gap-2 bg-[radial-gradient(circle_at_50%_32%,rgba(56,189,248,0.13),transparent_42%),linear-gradient(150deg,#1c2235,#0d1018)] px-3 text-center">
            <span className="grid h-12 w-12 place-items-center rounded-full border border-white/10 bg-white/5 text-lg font-black text-cyan-100">
              {player.displayName.slice(0, 1).toUpperCase()}
            </span>
            <p className="max-w-full truncate text-xs font-bold text-neutral-200">{player.displayName}</p>
          </div>
        )
      ) : (
        <div className="flex h-full flex-col items-center justify-center gap-2 text-neutral-700">
          <UserRound size={24} />
          <p className="text-[10px] font-semibold">รอผู้เล่น</p>
        </div>
      )}

      {player && (
        <div className="absolute inset-x-0 bottom-0 flex items-center justify-between gap-2 bg-gradient-to-t from-black/90 via-black/65 to-transparent px-3 pb-2 pt-7">
          <div className="min-w-0">
            <p className="flex items-center gap-1 truncate text-[10px] font-bold text-white">
              {player.uid === hostUid && <Crown size={11} className="shrink-0 text-wanna-gold" fill="currentColor" />}
              <span className="truncate">{player.displayName}</span>
              {isLocal && <span className="text-cyan-300">(คุณ)</span>}
            </p>
          </div>
          <span className={`inline-flex shrink-0 items-center gap-1 text-[8px] font-bold ${connected ? 'text-emerald-300' : usingFallback ? 'text-cyan-200' : 'text-amber-200'}`}>
            {connected || usingFallback ? <Wifi size={10} /> : <WifiOff size={10} />}
            {connected ? 'พร้อม' : usingFallback ? 'ภาพสำรอง' : 'เชื่อมภาพ'}
          </span>
        </div>
      )}
    </div>
  );
}

function RankingResults({
  players,
  localUid,
  onBack,
}: {
  players: PartyPlayer[];
  localUid: string;
  onBack: () => void;
}) {
  const ranking = useMemo(
    () => [...players].sort((first, second) => (
      second.score - first.score
      || second.correctCount - first.correctCount
      || first.joinedAtMs - second.joinedAtMs
    )),
    [players],
  );
  const winner = ranking[0] ?? null;
  const localRank = ranking.findIndex((player) => player.uid === localUid) + 1;
  const confetti = useMemo(() => Array.from({ length: 34 }, (_, index) => ({
    id: index,
    left: `${(index * 37) % 100}%`,
    delay: (index % 9) * 0.11,
    duration: 2.8 + (index % 5) * 0.35,
    color: ['#facc4f', '#38bdf8', '#fb7185', '#34d399', '#c084fc'][index % 5],
  })), []);

  return (
    <div className="fixed inset-0 z-[440] overflow-y-auto bg-[#070911] px-4 py-8 text-white sm:py-12">
      <ThemeBackdrop theme="mixed" dim="soft" />
      <div className="pointer-events-none fixed inset-0 z-10 overflow-hidden">
        {confetti.map((particle) => (
          <motion.span
            key={particle.id}
            initial={{ y: -40, rotate: 0, opacity: 0 }}
            animate={{ y: '105vh', rotate: 720, opacity: [0, 1, 1, 0] }}
            transition={{ delay: particle.delay, duration: particle.duration, repeat: Infinity, ease: 'linear' }}
            className="absolute top-0 h-3 w-2 rounded-sm"
            style={{ left: particle.left, backgroundColor: particle.color }}
          />
        ))}
      </div>

      <div className="relative z-20 mx-auto w-full max-w-3xl">
        <motion.div
          initial={{ opacity: 0, y: 22, scale: 0.96 }}
          animate={{ opacity: 1, y: 0, scale: 1 }}
          transition={{ type: 'spring', stiffness: 130, damping: 16 }}
          className="overflow-hidden rounded-3xl border border-wanna-gold/30 bg-[linear-gradient(145deg,rgba(46,38,25,0.95),rgba(17,21,39,0.96))] shadow-[0_34px_100px_rgba(0,0,0,0.48)] backdrop-blur-xl"
        >
          <div className="relative overflow-hidden border-b border-wanna-gold/18 px-5 py-8 text-center sm:px-8 sm:py-10">
            <div className="absolute inset-0 bg-[radial-gradient(circle_at_50%_0%,rgba(250,204,79,0.24),transparent_58%)]" />
            <motion.div
              initial={{ rotate: -12, scale: 0.6 }}
              animate={{ rotate: [0, 6, -4, 0], scale: 1 }}
              transition={{ duration: 0.9 }}
              className="relative mx-auto grid h-20 w-20 place-items-center rounded-full border border-amber-200/40 bg-amber-300/14 text-wanna-gold shadow-[0_0_50px_rgba(250,204,79,0.25)]"
            >
              <Trophy size={42} fill="currentColor" />
            </motion.div>
            <p className="relative mt-4 text-[10px] font-bold uppercase tracking-[0.22em] text-wanna-gold">จบการแข่งขัน</p>
            <h2 className="relative mt-2 font-formal text-3xl font-black text-white sm:text-4xl">ผู้ชนะคือ {winner?.displayName ?? 'ผู้เล่นวันนา'}!</h2>
            <p className="relative mt-2 text-xs text-neutral-400">
              {winner ? `${winner.score.toLocaleString('th-TH')} คะแนน · ทำถูก ${winner.correctCount} ท่า` : 'ขอบคุณที่ร่วมเล่นปาร์ตี้เกม'}
            </p>
            {localRank > 0 && (
              <span className="relative mt-4 inline-flex items-center gap-2 rounded-full border border-cyan-300/25 bg-cyan-300/10 px-4 py-2 text-xs font-bold text-cyan-100">
                <Medal size={16} /> คุณได้อันดับ {localRank}
              </span>
            )}
          </div>

          <div className="space-y-2 p-4 sm:p-6">
            {ranking.map((player, index) => (
              <motion.div
                key={player.uid}
                initial={{ opacity: 0, x: -18 }}
                animate={{ opacity: 1, x: 0 }}
                transition={{ delay: 0.16 + index * 0.09 }}
                className={`flex items-center gap-3 rounded-2xl border p-3 sm:p-4 ${index === 0 ? 'border-wanna-gold/35 bg-wanna-gold/10' : player.uid === localUid ? 'border-cyan-300/25 bg-cyan-300/8' : 'border-white/8 bg-white/[0.025]'}`}
              >
                <span className={`grid h-10 w-10 shrink-0 place-items-center rounded-xl text-sm font-black ${index === 0 ? 'bg-wanna-gold text-neutral-950' : index === 1 ? 'bg-neutral-300 text-neutral-900' : index === 2 ? 'bg-amber-700 text-amber-50' : 'bg-white/6 text-neutral-400'}`}>
                  {index + 1}
                </span>
                <div className="min-w-0 flex-1">
                  <p className="flex items-center gap-1.5 truncate text-sm font-bold text-neutral-100">
                    {index === 0 && <Crown size={14} className="shrink-0 text-wanna-gold" fill="currentColor" />}
                    <span className="truncate">{player.displayName}</span>
                    {player.uid === localUid && <span className="text-[10px] text-cyan-300">(คุณ)</span>}
                  </p>
                  <p className="mt-0.5 text-[10px] text-neutral-500">ทำถูก {player.correctCount} ท่า</p>
                </div>
                <div className="text-right">
                  <p className="text-lg font-black tabular-nums text-amber-100">{player.score.toLocaleString('th-TH')}</p>
                  <p className="text-[8px] font-bold uppercase tracking-wider text-neutral-600">คะแนน</p>
                </div>
              </motion.div>
            ))}
          </div>

          <div className="border-t border-white/8 p-4 sm:p-6">
            <button
              type="button"
              onClick={onBack}
              className="flex h-13 w-full items-center justify-center gap-2 rounded-2xl bg-[linear-gradient(135deg,#f5d96a,#c5a028)] px-5 py-4 text-sm font-black text-neutral-950 shadow-lg transition hover:brightness-110"
            >
              <Gamepad2 size={18} /> กลับสู่หน้ามินิเกม
            </button>
          </div>
        </motion.div>
      </div>
    </div>
  );
}

export default function PartyMode({ session, onClose }: PartyModeProps) {
  const localUid = session.uid ?? '';
  const displayName = getDisplayName(session);
  const [stage, setStage] = useState<PartyStage>('menu');
  const [roomCode, setRoomCode] = useState<string | null>(null);
  const [room, setRoom] = useState<PartyRoom | null>(null);
  const [players, setPlayers] = useState<PartyPlayer[]>([]);
  const [joinCode, setJoinCode] = useState('');
  const [localStream, setLocalStream] = useState<MediaStream | null>(null);
  const [busyAction, setBusyAction] = useState<'create' | 'join' | 'start' | null>(null);
  const [error, setError] = useState('');
  const [copied, setCopied] = useState(false);
  const roomCodeRef = useRef<string | null>(null);
  const localStreamRef = useRef<MediaStream | null>(null);

  useEffect(() => {
    void preparePartyVisionModels().catch(() => {
      // Arena surfaces a retryable model error if the early warm-up cannot finish.
    });
  }, []);

  const {
    remoteStreams,
    remoteFrames,
    relayedEffects,
    connectionStates,
    disconnect,
  } = usePartyMesh({
    roomCode: stage === 'lobby' || stage === 'game' ? roomCode : null,
    localUid,
    localStream,
    players,
  });

  useEffect(() => {
    roomCodeRef.current = roomCode;
  }, [roomCode]);

  useEffect(() => {
    localStreamRef.current = localStream;
  }, [localStream]);

  useEffect(() => {
    if (stage !== 'results') return;
    disconnect();
    localStreamRef.current?.getTracks().forEach((track) => track.stop());
    localStreamRef.current = null;
    setLocalStream(null);
  }, [disconnect, stage]);

  const stopCamera = useCallback(() => {
    localStreamRef.current?.getTracks().forEach((track) => track.stop());
    localStreamRef.current = null;
    setLocalStream(null);
  }, []);

  const ensureCamera = useCallback(async (): Promise<MediaStream> => {
    if (localStreamRef.current?.active) return localStreamRef.current;
    if (!navigator.mediaDevices?.getUserMedia) throw new Error('อุปกรณ์นี้ไม่รองรับการเปิดกล้อง');
    // Party mode runs video sharing and two vision models at the same time.
    // 480p preserves motion while avoiding the frame drops seen at 720p.
    const resolution = { width: 854, height: 480 };
    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        video: {
          facingMode: { ideal: 'user' },
          width: { ideal: resolution.width },
          height: { ideal: resolution.height },
          frameRate: { ideal: 20, max: 24 },
        },
        audio: false,
      });
      localStreamRef.current = stream;
      setLocalStream(stream);
      return stream;
    } catch {
      throw new Error('กรุณาอนุญาตสิทธิ์กล้องก่อนเข้าห้องปาร์ตี้');
    }
  }, []);

  const resetRoomState = useCallback(() => {
    disconnect();
    setRoomCode(null);
    setRoom(null);
    setPlayers([]);
    setJoinCode('');
    setCopied(false);
  }, [disconnect]);

  const leaveCurrentRoom = useCallback(async (nextStage: PartyStage = 'menu') => {
    const code = roomCodeRef.current;
    if (code && localUid) {
      try {
        await leavePartyRoom(code, localUid);
      } catch {}
    }
    resetRoomState();
    stopCamera();
    setStage(nextStage);
  }, [localUid, resetRoomState, stopCamera]);

  const closePartyMode = useCallback(() => {
    void leaveCurrentRoom('menu').finally(onClose);
  }, [leaveCurrentRoom, onClose]);

  useEffect(() => () => {
    const code = roomCodeRef.current;
    if (code && localUid) void leavePartyRoom(code, localUid).catch(() => {});
    disconnect();
    localStreamRef.current?.getTracks().forEach((track) => track.stop());
  }, [disconnect, localUid]);

  useEffect(() => {
    if (!roomCode) return;
    const unsubscribeRoom = subscribePartyRoom(
      roomCode,
      (nextRoom) => {
        if (!nextRoom || nextRoom.status === 'closed') {
          setError('ห้องถูกปิดแล้ว คุณสามารถสร้างหรือเข้าร่วมห้องใหม่ได้');
          resetRoomState();
          stopCamera();
          setStage('menu');
          return;
        }
        setRoom(nextRoom);
        if (nextRoom.status === 'playing') setStage((current) => current === 'results' ? current : 'game');
        if (nextRoom.status === 'finished') setStage('results');
      },
      (subscriptionError) => setError(explainError(subscriptionError)),
    );
    const unsubscribePlayers = subscribePartyPlayers(
      roomCode,
      setPlayers,
      (subscriptionError) => setError(explainError(subscriptionError)),
    );
    return () => {
      unsubscribeRoom();
      unsubscribePlayers();
    };
  }, [resetRoomState, roomCode, stopCamera]);

  const handleCreateRoom = async () => {
    if (!localUid) {
      setError('กรุณาเข้าสู่ระบบก่อนสร้างห้อง');
      return;
    }
    setBusyAction('create');
    setError('');
    unlockPartyAudio();
    try {
      await ensureCamera();
      const created = await createPartyRoom(localUid, displayName);
      roomCodeRef.current = created.code;
      setRoomCode(created.code);
      setRoom(created);
      setStage('lobby');
    } catch (createError) {
      setError(explainError(createError));
    } finally {
      setBusyAction(null);
    }
  };

  const handleJoinRoom = async () => {
    const code = normalizeRoomCode(joinCode);
    if (!localUid) {
      setError('กรุณาเข้าสู่ระบบก่อนเข้าร่วมห้อง');
      return;
    }
    if (code.length !== 6) {
      setError('กรุณาใส่รหัสห้อง 6 ตัว');
      return;
    }
    setBusyAction('join');
    setError('');
    unlockPartyAudio();
    try {
      await ensureCamera();
      const joined = await joinPartyRoom(code, localUid, displayName);
      roomCodeRef.current = joined.code;
      setRoomCode(joined.code);
      setRoom(joined);
      setStage('lobby');
    } catch (joinError) {
      stopCamera();
      setError(explainError(joinError));
    } finally {
      setBusyAction(null);
    }
  };

  const handleStartGame = async () => {
    if (!room || room.hostUid !== localUid) return;
    if (players.length < 2) {
      setError('ต้องมีผู้เล่นอย่างน้อย 2 คนก่อนเริ่มเกม');
      return;
    }
    setBusyAction('start');
    setError('');
    try {
      await startPartyGame(room.code, localUid);
    } catch (startError) {
      setError(explainError(startError));
    } finally {
      setBusyAction(null);
    }
  };

  const handleCopyCode = async () => {
    if (!room?.code) return;
    try {
      await navigator.clipboard.writeText(room.code);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1_800);
    } catch {
      setError('คัดลอกรหัสไม่สำเร็จ กรุณาจดรหัสที่แสดงไว้');
    }
  };

  const lobbySlots = Array.from({ length: 5 }, (_, index) => players[index] ?? null);
  const isHost = room?.hostUid === localUid;

  if (stage === 'game' && room && localStream) {
    return (
      <PartyGameArena
        room={room}
        players={players}
        localUid={localUid}
        localStream={localStream}
        remoteStreams={remoteStreams}
        remoteFrames={remoteFrames}
        relayedEffects={relayedEffects}
        connectionStates={connectionStates}
        onFinish={() => setStage('results')}
        onExit={() => void leaveCurrentRoom('menu')}
      />
    );
  }

  if (stage === 'results') {
    return (
      <RankingResults
        players={players}
        localUid={localUid}
        onBack={() => void leaveCurrentRoom('menu').finally(onClose)}
      />
    );
  }

  return (
    <div className="fixed inset-0 z-[410] overflow-y-auto bg-[#070911] text-white">
      <ThemeBackdrop theme="mixed" dim="soft" />
      <header className="sticky top-0 z-40 border-b border-white/10 bg-[#090b13]/88 px-4 backdrop-blur-xl sm:px-6">
        <div className="mx-auto flex h-16 max-w-6xl items-center justify-between gap-3">
          <div className="flex min-w-0 items-center gap-3">
            <WannaLogo size="sm" showText={false} />
            <div className="min-w-0">
              <p className="truncate font-formal text-sm font-black text-wanna-gold sm:text-lg">ปาร์ตี้ท่าไหนใครถูก?</p>
              <p className="text-[9px] tracking-[0.14em] text-neutral-500">WANNA PARTY MODE</p>
            </div>
          </div>
          <button
            type="button"
            onClick={closePartyMode}
            className="grid h-10 w-10 place-items-center rounded-xl border border-white/10 bg-white/5 text-neutral-300 transition hover:border-red-400/25 hover:bg-red-400/10 hover:text-red-200"
            aria-label="ปิดโหมดปาร์ตี้"
          >
            <X size={18} />
          </button>
        </div>
      </header>

      <main className="relative z-10 mx-auto w-full max-w-6xl px-4 py-7 sm:px-6 sm:py-10">
        <AnimatePresence mode="wait">
          {stage === 'menu' ? (
            <motion.div
              key="party-menu"
              initial={{ opacity: 0, y: 14 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -10 }}
              className="mx-auto max-w-5xl"
            >
              <div className="mx-auto max-w-3xl text-center">
                <h1 className="font-formal text-3xl font-black text-white sm:text-5xl">พร้อมชวนเพื่อนมาประชันท่าหรือยัง?</h1>
                <p className="mt-3 text-xs leading-6 text-neutral-300 sm:text-sm">
                  โฮสต์สร้างห้องแล้วส่งรหัส 6 ตัวให้เพื่อน เมื่อมีอย่างน้อย 2 คนก็กดเริ่ม แข่งทำท่าถูกให้ได้คะแนนมากที่สุดใน 120 วินาที
                </p>
              </div>

              {error && (
                <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }} className="mx-auto mt-5 max-w-2xl rounded-xl border border-red-400/25 bg-red-950/35 px-4 py-3 text-center text-xs text-red-200">
                  {error}
                </motion.div>
              )}

              <div className="mt-8 grid gap-4 md:grid-cols-2">
                <section className="relative overflow-hidden rounded-3xl border border-wanna-gold/35 bg-[linear-gradient(145deg,rgba(67,48,13,0.94),rgba(16,19,31,0.99))] p-6 shadow-[0_24px_70px_rgba(0,0,0,0.44)] sm:p-7">
                  <div className="absolute -right-12 -top-12 h-40 w-40 rounded-full bg-wanna-gold/12 blur-3xl" />
                  <span className="relative grid h-14 w-14 place-items-center rounded-2xl border border-wanna-gold/25 bg-wanna-gold/12 text-wanna-gold">
                    <Plus size={27} />
                  </span>
                  <h2 className="relative mt-5 font-formal text-2xl font-black text-white">สร้างห้อง</h2>
                  <p className="relative mt-2 text-xs leading-6 text-neutral-400">รับรหัสห้องทันที เชิญเพื่อนเข้ามา และคุณเป็นผู้กดเริ่มเกมเมื่อทุกคนพร้อม</p>
                  <div className="relative mt-5 flex flex-wrap gap-2 text-[9px] font-bold text-neutral-400">
                    <span className="rounded-full border border-white/8 bg-black/20 px-3 py-1.5">คุณเป็น Host</span>
                    <span className="rounded-full border border-white/8 bg-black/20 px-3 py-1.5">รองรับ 2–5 คน</span>
                  </div>
                  <button
                    type="button"
                    onClick={() => void handleCreateRoom()}
                    disabled={busyAction !== null}
                    className="relative mt-6 flex h-13 w-full items-center justify-center gap-2 rounded-2xl bg-[linear-gradient(135deg,#f5d96a,#c5a028)] px-5 py-4 text-sm font-black text-neutral-950 shadow-lg transition hover:brightness-110 disabled:cursor-wait disabled:opacity-60"
                  >
                    {busyAction === 'create' ? <Loader2 size={18} className="animate-spin" /> : <DoorOpen size={18} />}
                    {busyAction === 'create' ? 'กำลังสร้างห้อง...' : 'สร้างห้องใหม่'}
                  </button>
                </section>

                <section className="relative overflow-hidden rounded-3xl border border-cyan-300/35 bg-[linear-gradient(145deg,rgba(12,48,69,0.95),rgba(16,20,32,0.99))] p-6 shadow-[0_24px_70px_rgba(0,0,0,0.44)] sm:p-7">
                  <div className="absolute -left-12 -top-12 h-40 w-40 rounded-full bg-cyan-300/10 blur-3xl" />
                  <span className="relative grid h-14 w-14 place-items-center rounded-2xl border border-cyan-300/25 bg-cyan-300/10 text-cyan-200">
                    <KeyRound size={26} />
                  </span>
                  <h2 className="relative mt-5 font-formal text-2xl font-black text-white">เข้าร่วมห้อง</h2>
                  <p className="relative mt-2 text-xs leading-6 text-neutral-400">ใส่รหัส 6 ตัวที่ได้รับจากโฮสต์ แล้วเข้ารอในห้องพร้อมภาพกล้องของทุกคน</p>
                  <label className="relative mt-5 block">
                    <span className="sr-only">รหัสห้อง 6 ตัว</span>
                    <input
                      value={joinCode}
                      onChange={(event) => {
                        setJoinCode(normalizeRoomCode(event.target.value));
                        setError('');
                      }}
                      onKeyDown={(event) => {
                        if (event.key === 'Enter') void handleJoinRoom();
                      }}
                      inputMode="text"
                      autoComplete="off"
                      maxLength={6}
                      placeholder="ABC123"
                      className="h-14 w-full rounded-2xl border border-cyan-100/20 bg-black/55 px-4 text-center font-mono text-2xl font-black uppercase tracking-[0.28em] text-cyan-100 outline-none transition placeholder:text-neutral-500 focus:border-cyan-300/55 focus:ring-4 focus:ring-cyan-300/10"
                    />
                  </label>
                  <button
                    type="button"
                    onClick={() => void handleJoinRoom()}
                    disabled={busyAction !== null || joinCode.length !== 6}
                    className="relative mt-4 flex h-13 w-full items-center justify-center gap-2 rounded-2xl border border-cyan-200/35 bg-cyan-300/18 px-5 py-4 text-sm font-black text-cyan-50 transition hover:bg-cyan-300/28 disabled:cursor-not-allowed disabled:opacity-70"
                  >
                    {busyAction === 'join' ? <Loader2 size={18} className="animate-spin" /> : <LogIn size={18} />}
                    {busyAction === 'join' ? 'กำลังเข้าห้อง...' : 'เข้าร่วมห้อง'}
                  </button>
                </section>
              </div>

            </motion.div>
          ) : room ? (
            <motion.div
              key="party-lobby"
              initial={{ opacity: 0, y: 14 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -10 }}
              className="grid gap-5 lg:grid-cols-[minmax(0,1fr)_320px]"
            >
              <section className="rounded-3xl border border-white/12 bg-[#151a2a]/88 p-4 shadow-2xl backdrop-blur-xl sm:p-6">
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div>
                    <p className="text-[10px] font-bold uppercase tracking-[0.2em] text-cyan-300">ห้องรอเริ่มเกม</p>
                    <h2 className="mt-1 font-formal text-2xl font-black text-white">ผู้เล่นพร้อมแล้ว {players.length}/5 คน</h2>
                    <p className="mt-1 text-[10px] text-neutral-500">ทุกช่องจะเชื่อมภาพโดยตรงระหว่างผู้เล่น หากภาพช้า เกมและคะแนนยังทำงานต่อได้</p>
                  </div>
                  <span className="inline-flex items-center gap-1.5 rounded-full border border-emerald-300/20 bg-emerald-300/8 px-3 py-1.5 text-[9px] font-bold text-emerald-200">
                    <ShieldCheck size={13} /> ห้องพร้อมใช้งาน
                  </span>
                </div>

                {error && <div className="mt-4 rounded-xl border border-red-400/25 bg-red-950/30 px-4 py-3 text-xs text-red-200">{error}</div>}

                <div className="mt-5 grid grid-cols-2 gap-3 sm:grid-cols-3">
                  {lobbySlots.map((player, index) => (
                    <LobbyPlayerCard
                      key={player?.uid ?? `slot-${index}`}
                      player={player}
                      hostUid={room.hostUid}
                      localUid={localUid}
                      stream={player?.uid === localUid ? localStream : player ? remoteStreams[player.uid] ?? null : null}
                      fallbackFrame={player && player.uid !== localUid ? remoteFrames[player.uid] ?? null : null}
                      connectionState={player ? connectionStates[player.uid] : undefined}
                    />
                  ))}
                </div>
              </section>

              <aside className="space-y-4">
                <section className="rounded-3xl border border-wanna-gold/30 bg-[linear-gradient(145deg,rgba(73,52,13,0.76),rgba(20,22,36,0.96))] p-5 text-center shadow-xl">
                  <p className="text-[9px] font-bold uppercase tracking-[0.2em] text-wanna-gold">รหัสเข้าห้อง</p>
                  <p className="mt-3 font-mono text-4xl font-black tracking-[0.18em] text-amber-50 sm:text-5xl">{room.code}</p>
                  <button
                    type="button"
                    onClick={() => void handleCopyCode()}
                    className="mt-4 inline-flex h-10 w-full items-center justify-center gap-2 rounded-xl border border-amber-200/25 bg-amber-200/10 text-xs font-bold text-amber-100 transition hover:bg-amber-200/18"
                  >
                    {copied ? <Check size={15} /> : <Copy size={15} />}
                    {copied ? 'คัดลอกแล้ว' : 'คัดลอกรหัสส่งให้เพื่อน'}
                  </button>
                </section>

                <section className="rounded-3xl border border-white/10 bg-[#151a2a]/88 p-5 shadow-xl backdrop-blur-xl">
                  <div className="flex items-center gap-2">
                    {isHost ? <Crown size={18} className="text-wanna-gold" fill="currentColor" /> : <UsersRound size={18} className="text-cyan-300" />}
                    <h3 className="font-formal text-lg font-black text-white">{isHost ? 'คุณเป็น Host' : 'กำลังรอ Host'}</h3>
                  </div>
                  <p className="mt-2 text-[10px] leading-5 text-neutral-500">
                    {isHost
                      ? players.length >= 2 ? 'ครบขั้นต่ำแล้ว กดเริ่มเมื่อทุกคนพร้อมได้เลย' : 'ต้องมีผู้เล่นอย่างน้อย 2 คน จึงจะเริ่มเกมได้'
                      : 'เมื่อโฮสต์กดเริ่ม ทุกคนจะนับถอยหลัง 3–2–1 พร้อมเสียงวันนา'}
                  </p>

                  {isHost ? (
                    <button
                      type="button"
                      onClick={() => void handleStartGame()}
                      disabled={players.length < 2 || busyAction !== null}
                      className="mt-5 flex h-13 w-full items-center justify-center gap-2 rounded-2xl bg-[linear-gradient(135deg,#f5d96a,#c5a028)] px-5 py-4 text-sm font-black text-neutral-950 shadow-lg transition hover:brightness-110 disabled:cursor-not-allowed disabled:grayscale disabled:opacity-45"
                    >
                      {busyAction === 'start' ? <Loader2 size={18} className="animate-spin" /> : <Play size={18} fill="currentColor" />}
                      {busyAction === 'start' ? 'กำลังเริ่มเกม...' : 'เริ่มเกม'}
                    </button>
                  ) : (
                    <div className="mt-5 flex h-13 items-center justify-center gap-2 rounded-2xl border border-cyan-300/18 bg-cyan-300/8 px-5 py-4 text-xs font-bold text-cyan-100">
                      <Loader2 size={17} className="animate-spin" /> รอสัญญาณเริ่มเกม
                    </div>
                  )}

                  <button
                    type="button"
                    onClick={() => void leaveCurrentRoom('menu')}
                    className="mt-3 flex h-11 w-full items-center justify-center gap-2 rounded-xl border border-white/10 bg-white/4 text-xs font-bold text-neutral-400 transition hover:border-red-400/20 hover:bg-red-400/8 hover:text-red-200"
                  >
                    <ArrowLeft size={15} /> ออกจากห้อง
                  </button>
                </section>

                <div className="rounded-2xl border border-white/8 bg-black/18 p-4 text-[9px] leading-5 text-neutral-500">
                  <span className="inline-flex items-center gap-1.5 font-bold text-neutral-300"><Sparkles size={13} className="text-wanna-gold" /> เตรียมตัวก่อนเริ่ม</span>
                  <p className="mt-1">ยืนให้กล้องเห็นช่วงตัวและแขนชัด มีพื้นที่ขยับมือ และเพิ่มเสียงอุปกรณ์เพื่อฟังคำแนะนำจากวันนา</p>
                </div>
              </aside>
            </motion.div>
          ) : null}
        </AnimatePresence>
      </main>
    </div>
  );
}
