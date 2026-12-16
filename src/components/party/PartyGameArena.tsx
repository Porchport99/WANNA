import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import {
  AlertTriangle,
  Camera,
  Crown,
  Hand,
  Loader2,
  LogOut,
  Move,
  Sparkles,
  Timer,
  Trophy,
  Wifi,
  WifiOff,
  Zap,
} from 'lucide-react';
import { FilesetResolver, HandLandmarker, PoseLandmarker } from '@mediapipe/tasks-vision';
import type { PartyEffectEvent, PartyPlayer, PartyRoom } from '../../services/partyGameService';
import {
  finishPartyGame,
  sendPartySignal,
  subscribePartyEffects,
  triggerPartyEffect,
  updatePartyPlayerProgress,
} from '../../services/partyGameService';
import PartyAttackLayer from './PartyAttackLayer';
import {
  chooseNextPartyPose,
  drawPartyPoseOverlay,
  evaluatePartyPose,
  type PartyPoseDefinition,
} from './partyPoseEngine';
import { encodePartyEffectSignal } from './partyRelayProtocol';

export type PartyPowerItem = 'krathong' | 'lantern' | 'watergun' | 'bowl';

interface PartyGameArenaProps {
  room: PartyRoom;
  players: PartyPlayer[];
  localUid: string;
  localStream: MediaStream;
  remoteStreams: Record<string, MediaStream>;
  remoteFrames: Record<string, string>;
  relayedEffects: PartyEffectEvent[];
  connectionStates: Record<string, RTCPeerConnectionState>;
  onFinish: () => void;
  onExit: () => void;
}

interface DragState {
  source: 'pointer' | 'hand';
  x: number;
  y: number;
}

interface HandCursor {
  x: number;
  y: number;
  latched: boolean;
}

const ITEM_LABELS: Record<PartyPowerItem, string> = {
  krathong: 'กระทง',
  lantern: 'โคมลอย',
  watergun: 'ปืนฉีดน้ำ',
  bowl: 'ขันน้ำ',
};

const ITEM_IMAGES: Record<PartyPowerItem, string> = {
  krathong: '/refphoto/krathong.png',
  lantern: '/refphoto/komloy.png',
  watergun: '/refphoto/watergun.png',
  bowl: '/refphoto/kan.png',
};

const POWER_ITEMS = Object.keys(ITEM_LABELS) as PartyPowerItem[];
const GAME_DURATION_MS = 120_000;
const POSE_DURATION_MS = 15_000;
const PERFECT_HOLD_MS = 2_000;
const PERFECT_DROPOUT_GRACE_MS = 260;
const FINISH_SYNC_GRACE_MS = 2_500;
const PARTY_MUSIC_VOLUME = 0.11;
const PARTY_MUSIC_DUCK_VOLUME = 0.035;
const POWER_ITEM_TOUCH_PADDING_PX = 34;
const POWER_ITEM_LOST_HAND_GRACE_MS = 420;
const POWER_ITEM_LAUNCH_SETTLE_MS = 140;
const SUCCESS_CONFETTI = Array.from({ length: 18 }, (_, index) => ({
  left: 5 + ((index * 29) % 90),
  delay: (index % 6) * 0.055,
  drift: ((index * 37) % 100) - 50,
  rotate: 160 + ((index * 47) % 250),
  color: ['#facc4f', '#67e8f9', '#f9a8d4', '#86efac'][index % 4],
}));

interface PartyVisionModels {
  pose: PoseLandmarker;
  hand: HandLandmarker;
}

let partyVisionModelsPromise: Promise<PartyVisionModels> | null = null;

async function createPartyVisionModels(delegate: 'GPU' | 'CPU'): Promise<PartyVisionModels> {
  const vision = await FilesetResolver.forVisionTasks(
    '/vision/wasm',
  );
  const [pose, hand] = await Promise.all([
    PoseLandmarker.createFromOptions(vision, {
      baseOptions: {
        modelAssetPath: '/vision/pose_landmarker_lite.task',
        delegate,
      },
      runningMode: 'VIDEO',
      numPoses: 1,
      minPoseDetectionConfidence: 0.4,
      minPosePresenceConfidence: 0.4,
      minTrackingConfidence: 0.4,
    }),
    HandLandmarker.createFromOptions(vision, {
      baseOptions: {
        modelAssetPath: '/vision/hand_landmarker.task',
        delegate,
      },
      runningMode: 'VIDEO',
      numHands: 2,
      minHandDetectionConfidence: 0.35,
      minHandPresenceConfidence: 0.35,
      minTrackingConfidence: 0.35,
    }),
  ]);
  return { pose, hand };
}

export function preparePartyVisionModels(): Promise<PartyVisionModels> {
  if (!partyVisionModelsPromise) {
    partyVisionModelsPromise = (async () => {
      try {
        return await createPartyVisionModels('GPU');
      } catch {
        return createPartyVisionModels('CPU');
      }
    })().catch((error) => {
      partyVisionModelsPromise = null;
      throw error;
    });
  }
  return partyVisionModelsPromise;
}

function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}

function pickPowerItem(): PartyPowerItem {
  return POWER_ITEMS[Math.floor(Math.random() * POWER_ITEMS.length)] ?? 'krathong';
}

function formatClock(totalSeconds: number): string {
  const safe = Math.max(0, totalSeconds);
  return `${Math.floor(safe / 60)}:${String(safe % 60).padStart(2, '0')}`;
}

function AnimatedScore({ value, compact = false }: { value: number; compact?: boolean }) {
  const [displayed, setDisplayed] = useState(value);
  const displayedRef = useRef(value);

  useEffect(() => {
    let animationFrame = 0;
    const animate = () => {
      const current = displayedRef.current;
      const difference = value - current;
      if (Math.abs(difference) < 0.6) {
        displayedRef.current = value;
        setDisplayed(value);
        return;
      }
      displayedRef.current = current + difference * 0.18;
      setDisplayed(displayedRef.current);
      animationFrame = window.requestAnimationFrame(animate);
    };
    animationFrame = window.requestAnimationFrame(animate);
    return () => window.cancelAnimationFrame(animationFrame);
  }, [value]);

  return (
    <span className={compact ? 'text-xs font-black tabular-nums' : 'text-lg font-black tabular-nums'}>
      {Math.round(displayed).toLocaleString('th-TH')}
    </span>
  );
}

function StreamVideo({
  stream,
  muted = true,
  className,
}: {
  stream: MediaStream | null;
  muted?: boolean;
  className?: string;
}) {
  const ref = useRef<HTMLVideoElement | null>(null);

  useEffect(() => {
    const video = ref.current;
    if (!video) return;
    video.srcObject = stream;
    if (stream) void video.play().catch(() => {});
    return () => {
      if (video.srcObject === stream) video.srcObject = null;
    };
  }, [stream]);

  return <video ref={ref} autoPlay playsInline muted={muted} className={className} />;
}

function RemotePlayerTile({
  player,
  stream,
  fallbackFrame,
  connectionState,
  isHost,
}: {
  player: PartyPlayer | null;
  stream: MediaStream | null;
  fallbackFrame: string | null;
  connectionState?: RTCPeerConnectionState;
  isHost: boolean;
}) {
  const connected = Boolean(stream) && connectionState === 'connected';
  const usingFallback = !stream && Boolean(fallbackFrame);
  return (
    <div className="relative min-h-0 overflow-hidden rounded-2xl border border-white/12 bg-[#111522] shadow-[0_18px_48px_rgba(0,0,0,0.32)]">
      {player && stream ? (
        <StreamVideo stream={stream} className="h-full w-full scale-x-[-1] object-cover" />
      ) : player && fallbackFrame ? (
        <img
          src={fallbackFrame}
          alt={`ภาพกล้องสำรองของ ${player.displayName}`}
          className="h-full w-full scale-x-[-1] object-cover"
        />
      ) : (
        <div className="flex h-full min-h-40 flex-col items-center justify-center gap-2 bg-[radial-gradient(circle_at_50%_35%,rgba(56,189,248,0.12),transparent_45%),linear-gradient(160deg,#1c2233,#0d1019)] px-4 text-center">
          {player ? (
            <>
              <span className="grid h-12 w-12 place-items-center rounded-full border border-white/10 bg-white/5 text-lg font-black text-cyan-100">
                {player.displayName.slice(0, 1).toUpperCase()}
              </span>
              <p className="max-w-full truncate text-xs font-bold text-neutral-200">{player.displayName}</p>
              <span className={`inline-flex items-center gap-1 text-[9px] ${usingFallback ? 'text-cyan-200' : 'text-neutral-500'}`}>
                {connected || usingFallback ? <Wifi size={11} /> : <WifiOff size={11} />}{' '}
                {connected ? 'ภาพพร้อม' : usingFallback ? 'กำลังใช้ภาพสำรอง' : 'กำลังเชื่อมภาพ'}
              </span>
            </>
          ) : (
            <>
              <span className="grid h-12 w-12 place-items-center rounded-full border border-dashed border-white/10 text-neutral-700">
                <Camera size={20} />
              </span>
              <p className="text-[10px] font-semibold text-neutral-600">ช่องผู้เล่นว่าง</p>
            </>
          )}
        </div>
      )}

      {player && (
        <>
          <div className="absolute left-2 top-2 flex max-w-[60%] items-center gap-1.5 rounded-lg border border-black/15 bg-black/65 px-2 py-1 text-[9px] font-bold text-white backdrop-blur-md">
            {isHost && <Crown size={11} className="text-wanna-gold" fill="currentColor" />}
            <span className="truncate">{player.displayName}</span>
          </div>
          <div className="absolute right-2 top-2 rounded-lg border border-amber-200/35 bg-[linear-gradient(135deg,rgba(88,59,6,0.92),rgba(197,160,40,0.92))] px-2 py-1 text-amber-50 shadow-lg">
            <AnimatedScore value={player.score} compact />
          </div>
        </>
      )}
    </div>
  );
}

function PartySuccessBurst({ burstId }: { burstId: number | null }) {
  return (
    <AnimatePresence>
      {burstId !== null && (
        <motion.div
          key={burstId}
          className="pointer-events-none absolute inset-0 z-[18] overflow-hidden"
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
        >
          {SUCCESS_CONFETTI.map((particle, index) => (
            <motion.span
              key={`${burstId}-${index}`}
              className="absolute top-0 h-2.5 w-1.5 rounded-[2px] shadow-[0_0_8px_currentColor] sm:h-3 sm:w-2"
              style={{ left: `${particle.left}%`, backgroundColor: particle.color, color: particle.color }}
              initial={{ y: -18, x: 0, opacity: 0, scale: 0.35, rotate: 0 }}
              animate={{
                y: ['0vh', '18vh', '48vh'],
                x: [0, particle.drift * 0.45, particle.drift],
                opacity: [0, 1, 0],
                scale: [0.35, 1, 0.75],
                rotate: particle.rotate,
              }}
              transition={{ duration: 1.45, delay: particle.delay, ease: 'easeOut' }}
            />
          ))}
          <motion.div
            className="absolute left-1/2 top-[24%] -translate-x-1/2 rounded-full border border-emerald-200/35 bg-emerald-300/20 px-5 py-2 font-formal text-lg font-black text-emerald-50 shadow-[0_0_36px_rgba(52,211,153,0.3)] backdrop-blur-md"
            initial={{ opacity: 0, y: 10, scale: 0.72 }}
            animate={{ opacity: [0, 1, 1, 0], y: [10, 0, 0, -14], scale: [0.72, 1.08, 1, 0.95] }}
            transition={{ duration: 1.25 }}
          >
            ถูกต้อง! +100
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}

export default function PartyGameArena({
  room,
  players,
  localUid,
  localStream,
  remoteStreams,
  remoteFrames,
  relayedEffects,
  connectionStates,
  onFinish,
  onExit,
}: PartyGameArenaProps) {
  const localVideoRef = useRef<HTMLVideoElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const localViewportRef = useRef<HTMLDivElement | null>(null);
  const itemRef = useRef<HTMLButtonElement | null>(null);
  const poseLandmarkerRef = useRef<PoseLandmarker | null>(null);
  const handLandmarkerRef = useRef<HandLandmarker | null>(null);
  const animationFrameRef = useRef(0);
  const poseDeadlineRef = useRef(0);
  const currentPoseRef = useRef<PartyPoseDefinition | null>(null);
  const perfectSinceRef = useRef<number | null>(null);
  const lastPerfectAtRef = useRef(0);
  const playedHoldOneRef = useRef(false);
  const scoringLockedRef = useRef(false);
  const scoreRef = useRef(0);
  const correctCountRef = useRef(0);
  const lastDetectionAtRef = useRef(0);
  const lastVideoTimeRef = useRef(-1);
  const powerItemRef = useRef<PartyPowerItem | null>(null);
  const powerSubmittingRef = useRef(false);
  const dragRef = useRef<DragState | null>(null);
  const launchOriginRef = useRef<{ x: number; y: number } | null>(null);
  const launchStartedAtRef = useRef(0);
  const handLatchedRef = useRef(false);
  const lastHandSeenAtRef = useRef(0);
  const finishedRef = useRef(false);
  const finishRequestedRef = useRef(false);
  const finishSyncStartedAtRef = useRef<number | null>(null);
  const playedStartCountdownRef = useRef(new Set<number>());
  const progressWriteRef = useRef<Promise<unknown>>(Promise.resolve());
  const partyMusicRef = useRef<HTMLAudioElement | null>(null);
  const activeVoiceCountRef = useRef(0);

  const localPlayer = players.find((player) => player.uid === localUid) ?? null;
  const [now, setNow] = useState(Date.now());
  const [modelState, setModelState] = useState<'loading' | 'ready' | 'error'>('loading');
  const [modelError, setModelError] = useState('');
  const [currentPose, setCurrentPose] = useState<PartyPoseDefinition | null>(null);
  const [poseSecondsLeft, setPoseSecondsLeft] = useState(15);
  const [holdCountdown, setHoldCountdown] = useState<number | null>(null);
  const [liveAccuracy, setLiveAccuracy] = useState(0);
  const [score, setScore] = useState(localPlayer?.score ?? 0);
  const [correctCount, setCorrectCount] = useState(localPlayer?.correctCount ?? 0);
  const [powerItem, setPowerItem] = useState<PartyPowerItem | null>(null);
  const [powerSubmitting, setPowerSubmitting] = useState(false);
  const [powerError, setPowerError] = useState('');
  const [drag, setDrag] = useState<DragState | null>(null);
  const [handCursor, setHandCursor] = useState<HandCursor | null>(null);
  const [effectQueue, setEffectQueue] = useState<PartyEffectEvent[]>([]);
  const [activeEffect, setActiveEffect] = useState<PartyEffectEvent | null>(null);
  const [isFinalizing, setIsFinalizing] = useState(false);
  const [successBurstId, setSuccessBurstId] = useState<number | null>(null);

  const setActiveDrag = useCallback((next: DragState | null) => {
    dragRef.current = next;
    setDrag(next);
  }, []);

  const playPartyAudio = useCallback((src: string, volume = 0.9, duckMusic = src.includes('/wanna')) => {
    const audio = new Audio(src);
    audio.volume = volume;
    let released = false;
    if (duckMusic) {
      activeVoiceCountRef.current += 1;
      if (partyMusicRef.current) partyMusicRef.current.volume = PARTY_MUSIC_DUCK_VOLUME;
    }
    const releaseDuck = () => {
      if (released || !duckMusic) return;
      released = true;
      activeVoiceCountRef.current = Math.max(0, activeVoiceCountRef.current - 1);
      if (activeVoiceCountRef.current === 0 && partyMusicRef.current) {
        partyMusicRef.current.volume = PARTY_MUSIC_VOLUME;
      }
    };
    audio.addEventListener('ended', releaseDuck, { once: true });
    audio.addEventListener('error', releaseDuck, { once: true });
    void audio.play().catch(releaseDuck);
  }, []);

  useEffect(() => {
    const music = new Audio('/audio/party/song1.mp3');
    music.loop = true;
    music.preload = 'auto';
    music.volume = PARTY_MUSIC_VOLUME;
    partyMusicRef.current = music;
    const startMusic = () => void music.play().catch(() => {});
    startMusic();
    window.addEventListener('pointerdown', startMusic, { once: true });
    window.addEventListener('keydown', startMusic, { once: true });
    return () => {
      window.removeEventListener('pointerdown', startMusic);
      window.removeEventListener('keydown', startMusic);
      music.pause();
      music.src = '';
      if (partyMusicRef.current === music) partyMusicRef.current = null;
      activeVoiceCountRef.current = 0;
    };
  }, []);

  const startedAtMs = room.startedAtMs || Date.now();
  const endsAtMs = room.endsAtMs || startedAtMs + GAME_DURATION_MS;
  const millisecondsUntilStart = startedAtMs - now;
  const startCountdown = millisecondsUntilStart > 0
    ? clamp(Math.ceil(millisecondsUntilStart / 1_000), 1, 3)
    : 0;
  const gameActive = now >= startedAtMs && now < endsAtMs;
  const gameSecondsLeft = Math.max(0, Math.ceil((endsAtMs - now) / 1_000));
  const isBowlAttack = Boolean(
    activeEffect
    && activeEffect.fromUid !== localUid
    && activeEffect.item === 'bowl'
    && activeEffect.expiresAtMs > now,
  );

  useEffect(() => {
    scoreRef.current = score;
  }, [score]);

  useEffect(() => {
    correctCountRef.current = correctCount;
  }, [correctCount]);

  useEffect(() => {
    currentPoseRef.current = currentPose;
  }, [currentPose]);

  useEffect(() => {
    powerItemRef.current = powerItem;
  }, [powerItem]);

  useEffect(() => {
    dragRef.current = drag;
  }, [drag]);

  useEffect(() => {
    const video = localVideoRef.current;
    if (!video) return;
    video.srcObject = localStream;
    void video.play().catch(() => {});
    return () => {
      if (video.srcObject === localStream) video.srcObject = null;
    };
  }, [localStream]);

  useEffect(() => {
    const interval = window.setInterval(() => setNow(Date.now()), 100);
    return () => window.clearInterval(interval);
  }, []);

  useEffect(() => {
    if (startCountdown < 1 || playedStartCountdownRef.current.has(startCountdown)) return;
    playedStartCountdownRef.current.add(startCountdown);
    playPartyAudio(`/audio/wanna/countdown-${startCountdown}.mp3`, 1);
  }, [playPartyAudio, startCountdown]);

  useEffect(() => {
    let cancelled = false;

    void (async () => {
      setModelState('loading');
      setModelError('');
      try {
        const models = await preparePartyVisionModels();
        if (cancelled) return;
        poseLandmarkerRef.current = models.pose;
        handLandmarkerRef.current = models.hand;
        setModelState('ready');
      } catch (error) {
        if (cancelled) return;
        setModelState('error');
        setModelError(error instanceof Error ? error.message : 'ไม่สามารถเตรียมระบบตรวจจับท่าได้');
      }
    })();

    return () => {
      cancelled = true;
      poseLandmarkerRef.current = null;
      handLandmarkerRef.current = null;
    };
  }, []);

  useEffect(() => subscribePartyEffects(
    room.code,
    (event) => {
      if (event.fromUid === localUid) return;
      setEffectQueue((current) => (
        current.some((queued) => queued.id === event.id) ? current : [...current, event]
      ));
    },
    () => setPowerError('การรับเอฟเฟกต์ขัดข้อง ระบบกำลังเชื่อมต่อใหม่'),
  ), [localUid, room.code]);

  useEffect(() => {
    relayedEffects.forEach((event) => {
      if (event.fromUid === localUid) return;
      setEffectQueue((current) => (
        current.some(queued => queued.id === event.id) ? current : [...current, event]
      ));
    });
  }, [localUid, relayedEffects]);

  useEffect(() => {
    if (activeEffect || effectQueue.length === 0) return;
    const queued = effectQueue[0];
    const displayStartedAt = Date.now();
    setActiveEffect({
      ...queued,
      createdAtMs: displayStartedAt,
      expiresAtMs: displayStartedAt + 5_000,
    });
  }, [activeEffect, effectQueue]);

  useEffect(() => {
    if (!activeEffect) return;
    const remaining = Math.max(250, activeEffect.expiresAtMs - Date.now());
    const timeout = window.setTimeout(() => {
      setEffectQueue((current) => current.filter((event) => event.id !== activeEffect.id));
      setActiveEffect(null);
    }, remaining);
    return () => window.clearTimeout(timeout);
  }, [activeEffect]);

  const resetPerfectHold = useCallback(() => {
    perfectSinceRef.current = null;
    lastPerfectAtRef.current = 0;
    playedHoldOneRef.current = false;
    setHoldCountdown(null);
  }, []);

  const beginPose = useCallback((previousId?: string) => {
    const nextPose = chooseNextPartyPose(previousId);
    scoringLockedRef.current = false;
    poseDeadlineRef.current = Date.now() + POSE_DURATION_MS;
    setCurrentPose(nextPose);
    setPoseSecondsLeft(15);
    setLiveAccuracy(0);
    resetPerfectHold();
  }, [resetPerfectHold]);

  const completePowerItem = useCallback((item: PartyPowerItem) => {
    if (powerSubmittingRef.current) return;
    powerSubmittingRef.current = true;
    setPowerSubmitting(true);
    setPowerError('');
    setActiveDrag(null);
    setHandCursor(null);
    launchOriginRef.current = null;
    launchStartedAtRef.current = 0;
    handLatchedRef.current = false;
    void progressWriteRef.current
      .then(() => triggerPartyEffect(room.code, item))
      .then(async (event) => {
        const relaySdp = encodePartyEffectSignal(event.id, event.item);
        await Promise.allSettled(players
          .filter(player => player.uid !== localUid)
          .map(player => sendPartySignal(
            room.code,
            player.uid,
            'offer',
            { type: 'offer', sdp: relaySdp },
          )));
        setPowerItem(null);
        powerItemRef.current = null;
        playPartyAudio('/audio/ching-chap/chap-closed.mp3', 0.85, false);
        window.setTimeout(() => beginPose(currentPoseRef.current?.id), 260);
      })
      .catch(() => {
        setPowerError('ส่งไอเท็มไม่สำเร็จ ลองแตะแล้วสะบัดมืออีกครั้ง');
        playPartyAudio('/audio/wanna-feedback/wrong.mp3', 0.45);
      })
      .finally(() => {
        powerSubmittingRef.current = false;
        setPowerSubmitting(false);
      });
  }, [beginPose, localUid, playPartyAudio, players, room.code, setActiveDrag]);

  const launchPowerItemIfReady = useCallback((clientX: number, clientY: number) => {
    const item = powerItemRef.current;
    const origin = launchOriginRef.current;
    const activeDrag = dragRef.current;
    if (!item || !origin || !activeDrag || powerSubmittingRef.current) return false;
    if (activeDrag.source === 'hand' && performance.now() - launchStartedAtRef.current < POWER_ITEM_LAUNCH_SETTLE_MS) {
      return false;
    }
    const viewportWidth = localViewportRef.current?.getBoundingClientRect().width ?? 720;
    const requiredDistance = clamp(viewportWidth * 0.09, 62, 104);
    if (Math.hypot(clientX - origin.x, clientY - origin.y) < requiredDistance) return false;
    completePowerItem(item);
    return true;
  }, [completePowerItem]);

  const pointerDragging = drag?.source === 'pointer';
  useEffect(() => {
    if (!pointerDragging) return;
    const handleMove = (event: PointerEvent) => {
      event.preventDefault();
      setActiveDrag({ source: 'pointer', x: event.clientX, y: event.clientY });
      launchPowerItemIfReady(event.clientX, event.clientY);
    };
    const resetPointerLaunch = () => {
      launchOriginRef.current = null;
      launchStartedAtRef.current = 0;
      setActiveDrag(null);
    };
    const handleUp = (event: PointerEvent) => {
      if (!launchPowerItemIfReady(event.clientX, event.clientY)) resetPointerLaunch();
    };
    const handleCancel = () => resetPointerLaunch();
    window.addEventListener('pointermove', handleMove, { passive: false });
    window.addEventListener('pointerup', handleUp, { once: true });
    window.addEventListener('pointercancel', handleCancel, { once: true });
    return () => {
      window.removeEventListener('pointermove', handleMove);
      window.removeEventListener('pointerup', handleUp);
      window.removeEventListener('pointercancel', handleCancel);
    };
  }, [launchPowerItemIfReady, pointerDragging, setActiveDrag]);

  const awardPose = useCallback(() => {
    if (scoringLockedRef.current || !currentPoseRef.current) return;
    scoringLockedRef.current = true;
    const pose = currentPoseRef.current;
    const nextScore = scoreRef.current + 100;
    const nextCorrectCount = correctCountRef.current + 1;
    scoreRef.current = nextScore;
    correctCountRef.current = nextCorrectCount;
    setScore(nextScore);
    setCorrectCount(nextCorrectCount);
    const burstId = Date.now();
    setSuccessBurstId(burstId);
    window.setTimeout(() => {
      setSuccessBurstId(current => current === burstId ? null : current);
    }, 1_650);
    resetPerfectHold();
    playPartyAudio('/audio/wanna-feedback/correct.mp3', 0.88);
    const queuedWrite = progressWriteRef.current
      .catch(() => {})
      .then(() => updatePartyPlayerProgress(room.code, {
        scoreDelta: 100,
        correctPoseDelta: 1,
        currentPoseId: pose.id,
        connectionState: 'playing',
      }));
    progressWriteRef.current = queuedWrite;
    void queuedWrite.catch(() => {});

    if (nextCorrectCount % 2 === 0) {
      const item = pickPowerItem();
      powerItemRef.current = item;
      setPowerItem(item);
      setCurrentPose(null);
      currentPoseRef.current = null;
      poseDeadlineRef.current = 0;
      playPartyAudio('/audio/ching-chap/ching-open.mp3', 0.78, false);
      return;
    }
    window.setTimeout(() => beginPose(pose.id), 520);
  }, [beginPose, localUid, playPartyAudio, resetPerfectHold, room.code]);

  const mapHandToScreen = useCallback((landmark: { x: number; y: number }) => {
    const video = localVideoRef.current;
    const viewport = localViewportRef.current;
    if (!video || !viewport || video.videoWidth === 0 || video.videoHeight === 0) return null;
    const rectangle = viewport.getBoundingClientRect();
    const scale = Math.max(rectangle.width / video.videoWidth, rectangle.height / video.videoHeight);
    const renderedWidth = video.videoWidth * scale;
    const renderedHeight = video.videoHeight * scale;
    const offsetX = (rectangle.width - renderedWidth) / 2;
    const offsetY = (rectangle.height - renderedHeight) / 2;
    return {
      x: rectangle.left + offsetX + (1 - landmark.x) * renderedWidth,
      y: rectangle.top + offsetY + landmark.y * renderedHeight,
    };
  }, []);

  const updateHandDrag = useCallback((
    hand: Array<{ x: number; y: number; z?: number }>,
  ) => {
    if (!powerItemRef.current || hand.length < 21) {
      if (performance.now() - lastHandSeenAtRef.current <= POWER_ITEM_LOST_HAND_GRACE_MS) return;
      setHandCursor(null);
      handLatchedRef.current = false;
      launchOriginRef.current = null;
      launchStartedAtRef.current = 0;
      if (dragRef.current?.source === 'hand') setActiveDrag(null);
      return;
    }
    lastHandSeenAtRef.current = performance.now();
    const point = mapHandToScreen(hand[9]);
    if (!point) return;
    setHandCursor({ ...point, latched: handLatchedRef.current });

    if (!handLatchedRef.current) {
      const itemBounds = itemRef.current?.getBoundingClientRect();
      const overItem = Boolean(
        itemBounds
        && point.x >= itemBounds.left - POWER_ITEM_TOUCH_PADDING_PX
        && point.x <= itemBounds.right + POWER_ITEM_TOUCH_PADDING_PX
        && point.y >= itemBounds.top - POWER_ITEM_TOUCH_PADDING_PX
        && point.y <= itemBounds.bottom + POWER_ITEM_TOUCH_PADDING_PX,
      );
      if (!overItem) return;
      handLatchedRef.current = true;
      launchOriginRef.current = point;
      launchStartedAtRef.current = performance.now();
      setHandCursor({ ...point, latched: true });
      setActiveDrag({ source: 'hand', ...point });
      return;
    }
    setHandCursor({ ...point, latched: true });
    setActiveDrag({ source: 'hand', ...point });
    launchPowerItemIfReady(point.x, point.y);
  }, [launchPowerItemIfReady, mapHandToScreen, setActiveDrag]);

  useEffect(() => {
    if (modelState !== 'ready') return;
    let cancelled = false;

    const render = (timestamp: number) => {
      if (cancelled) return;
      animationFrameRef.current = window.requestAnimationFrame(render);
      const video = localVideoRef.current;
      const canvas = canvasRef.current;
      if (!video || !canvas || video.readyState < 2 || video.currentTime === lastVideoTimeRef.current) return;
      if (timestamp - lastDetectionAtRef.current < 76) return;
      lastDetectionAtRef.current = timestamp;
      lastVideoTimeRef.current = video.currentTime;

      const sourceWidth = video.videoWidth || 640;
      const sourceHeight = video.videoHeight || 480;
      if (canvas.width !== sourceWidth || canvas.height !== sourceHeight) {
        canvas.width = sourceWidth;
        canvas.height = sourceHeight;
      }
      const context = canvas.getContext('2d');
      if (!context) return;
      context.clearRect(0, 0, canvas.width, canvas.height);

      let poseLandmarks: Array<{ x: number; y: number; z?: number; visibility?: number }> = [];
      let rightHand: Array<{ x: number; y: number; z?: number }> = [];
      let leftHand: Array<{ x: number; y: number; z?: number }> = [];
      try {
        const poseResult = poseLandmarkerRef.current?.detectForVideo(video, timestamp);
        if (poseResult?.landmarks?.[0]) poseLandmarks = poseResult.landmarks[0];
      } catch {}
      try {
        const handResult = handLandmarkerRef.current?.detectForVideo(video, timestamp);
        handResult?.handedness?.forEach((handedness, index) => {
          const label = handedness[0]?.categoryName ?? '';
          if (label === 'Right') rightHand = handResult.landmarks[index] ?? [];
          if (label === 'Left') leftHand = handResult.landmarks[index] ?? [];
        });
      } catch {}

      if (powerItemRef.current) {
        const candidateHands = [rightHand, leftHand].filter((hand) => hand.length >= 21);
        const itemBounds = itemRef.current?.getBoundingClientRect();
        const targetPoint = dragRef.current?.source === 'hand'
          ? { x: dragRef.current.x, y: dragRef.current.y }
          : itemBounds
            ? { x: itemBounds.left + itemBounds.width / 2, y: itemBounds.top + itemBounds.height / 2 }
            : null;
        const bestHand = candidateHands.sort((first, second) => {
          if (!targetPoint) return 0;
          const firstPoint = mapHandToScreen(first[9]);
          const secondPoint = mapHandToScreen(second[9]);
          const firstDistance = firstPoint ? Math.hypot(firstPoint.x - targetPoint.x, firstPoint.y - targetPoint.y) : Number.POSITIVE_INFINITY;
          const secondDistance = secondPoint ? Math.hypot(secondPoint.x - targetPoint.x, secondPoint.y - targetPoint.y) : Number.POSITIVE_INFINITY;
          return firstDistance - secondDistance;
        })[0];
        if (bestHand) updateHandDrag(bestHand);
        else updateHandDrag([]);
        return;
      }

      if (!gameActive || !currentPoseRef.current || scoringLockedRef.current) return;
      const evaluation = evaluatePartyPose(currentPoseRef.current, poseLandmarks, rightHand, leftHand);
      drawPartyPoseOverlay(context, evaluation, canvas.width, canvas.height);
      setLiveAccuracy((current) => (
        Math.abs(current - evaluation.score) >= 2 ? evaluation.score : current
      ));

      const detectionNow = performance.now();
      if (evaluation.perfect) lastPerfectAtRef.current = detectionNow;
      const consideredPerfect = evaluation.perfect
        || (lastPerfectAtRef.current > 0 && detectionNow - lastPerfectAtRef.current <= PERFECT_DROPOUT_GRACE_MS);
      if (!consideredPerfect) {
        resetPerfectHold();
        return;
      }
      if (perfectSinceRef.current === null) {
        perfectSinceRef.current = detectionNow;
        playedHoldOneRef.current = false;
        setHoldCountdown(2);
        playPartyAudio('/audio/wanna/countdown-2.mp3', 0.95);
        return;
      }
      const heldFor = detectionNow - perfectSinceRef.current;
      if (heldFor >= 1_000 && !playedHoldOneRef.current) {
        playedHoldOneRef.current = true;
        setHoldCountdown(1);
        playPartyAudio('/audio/wanna/countdown-1.mp3', 0.95);
      }
      if (heldFor >= PERFECT_HOLD_MS) awardPose();
    };

    animationFrameRef.current = window.requestAnimationFrame(render);
    return () => {
      cancelled = true;
      window.cancelAnimationFrame(animationFrameRef.current);
    };
  }, [awardPose, gameActive, mapHandToScreen, modelState, playPartyAudio, resetPerfectHold, updateHandDrag]);

  useEffect(() => {
    if (gameActive && !currentPose && !powerItem && modelState === 'ready') beginPose();
  }, [beginPose, currentPose, gameActive, modelState, powerItem]);

  useEffect(() => {
    if (!gameActive || !currentPose || poseDeadlineRef.current <= 0) return;
    const remaining = Math.max(0, Math.ceil((poseDeadlineRef.current - now) / 1_000));
    setPoseSecondsLeft(remaining);
    if (remaining > 0 || scoringLockedRef.current) return;
    scoringLockedRef.current = true;
    resetPerfectHold();
    playPartyAudio('/audio/wanna-feedback/wrong.mp3', 0.55);
    window.setTimeout(() => beginPose(currentPose.id), 360);
  }, [beginPose, currentPose, gameActive, now, playPartyAudio, resetPerfectHold]);

  useEffect(() => {
    if (now < endsAtMs || finishedRef.current) return;
    finishedRef.current = true;
    finishSyncStartedAtRef.current = Date.now();
    setIsFinalizing(true);
    resetPerfectHold();
    scoringLockedRef.current = true;
    currentPoseRef.current = null;
    powerItemRef.current = null;
    launchOriginRef.current = null;
    launchStartedAtRef.current = 0;
    handLatchedRef.current = false;
    setHandCursor(null);
    poseDeadlineRef.current = 0;
    setCurrentPose(null);
    setPowerItem(null);
    setActiveDrag(null);
    playPartyAudio('/audio/wanna-feedback/complete.mp3', 0.9);
    void (async () => {
      try {
        await progressWriteRef.current;
      } catch {}
      try {
        await updatePartyPlayerProgress(room.code, { connectionState: 'finished' });
      } catch {}
    })();
  }, [endsAtMs, now, playPartyAudio, resetPerfectHold, room.code, setActiveDrag]);

  useEffect(() => {
    if (!isFinalizing || room.hostUid !== localUid || finishRequestedRef.current) return;
    const syncStartedAt = finishSyncStartedAtRef.current ?? now;
    const everyoneFinished = players.length > 0
      && players.every((player) => player.connectionState === 'finished');
    const graceElapsed = now - syncStartedAt >= FINISH_SYNC_GRACE_MS;
    if (!everyoneFinished && !graceElapsed) return;

    finishRequestedRef.current = true;
    void finishPartyGame(room.code, localUid)
      .then(() => onFinish())
      .catch(() => {
        finishRequestedRef.current = false;
      });
  }, [isFinalizing, localUid, now, onFinish, players, room.code, room.hostUid]);

  const opponents = useMemo(
    () => players.filter((player) => player.uid !== localUid).slice(0, 4),
    [localUid, players],
  );
  const opponentSlots = Array.from({ length: 4 }, (_, index) => opponents[index] ?? null);
  const progressPercent = currentPose
    ? clamp((poseSecondsLeft / 15) * 100, 0, 100)
    : 0;

  return (
    <div className="fixed inset-0 z-[420] overflow-hidden bg-[#070911] text-white">
      <div className="pointer-events-none absolute inset-0 bg-[radial-gradient(circle_at_12%_6%,rgba(250,204,79,0.13),transparent_28rem),radial-gradient(circle_at_88%_10%,rgba(56,189,248,0.14),transparent_30rem)]" />

      <header className="relative z-30 flex h-16 items-center justify-between gap-3 border-b border-white/10 bg-[#090b13]/92 px-3 backdrop-blur-xl sm:px-5">
        <div className="min-w-0">
          <p className="truncate font-formal text-sm font-black text-wanna-gold sm:text-lg">ปาร์ตี้ท่าไหนใครถูก?</p>
          <p className="text-[9px] font-semibold tracking-[0.14em] text-neutral-500">ห้อง {room.code} · {players.length}/5 คน</p>
        </div>

        <div className="absolute left-1/2 flex -translate-x-1/2 items-center gap-2 rounded-2xl border border-wanna-gold/30 bg-[linear-gradient(135deg,rgba(73,52,12,0.92),rgba(18,20,31,0.95))] px-3 py-1.5 shadow-lg sm:px-5">
          <Timer size={17} className={gameSecondsLeft <= 15 ? 'animate-pulse text-red-300' : 'text-wanna-gold'} />
          <span className={`font-mono text-lg font-black tabular-nums sm:text-2xl ${gameSecondsLeft <= 15 ? 'text-red-200' : 'text-amber-50'}`}>
            {formatClock(gameSecondsLeft)}
          </span>
        </div>

        <button
          type="button"
          onClick={onExit}
          className="inline-flex h-10 items-center gap-1.5 rounded-xl border border-white/10 bg-white/5 px-3 text-[10px] font-bold text-neutral-300 transition hover:border-red-400/30 hover:bg-red-400/10 hover:text-red-200"
        >
          <LogOut size={14} /> <span className="hidden sm:inline">ออกจากเกม</span>
        </button>
      </header>

      <main className="relative z-10 grid h-[calc(100dvh-4rem)] gap-2 p-2 lg:grid-cols-2 lg:gap-3 lg:p-3">
        <section
          ref={localViewportRef}
          className="relative min-h-0 overflow-hidden rounded-2xl border border-wanna-gold/30 bg-black shadow-[0_22px_60px_rgba(0,0,0,0.45)]"
        >
          <video
            ref={localVideoRef}
            autoPlay
            playsInline
            muted
            data-party-local-feed={localUid}
            className={`absolute inset-0 h-full w-full scale-x-[-1] object-cover transition-[filter] duration-500 ${isBowlAttack ? 'blur-xl saturate-50' : ''}`}
          />
          <canvas
            ref={canvasRef}
            data-party-local-feed={localUid}
            className={`pointer-events-none absolute inset-0 h-full w-full object-cover transition-[filter] duration-500 ${isBowlAttack ? 'blur-xl saturate-50' : ''}`}
          />
          <div className="pointer-events-none absolute inset-0 bg-[linear-gradient(180deg,rgba(3,5,10,0.58),transparent_24%,transparent_68%,rgba(3,5,10,0.76))]" />

          <PartySuccessBurst burstId={successBurstId} />

          <div className="absolute left-3 right-3 top-3 z-10 flex items-start justify-between gap-3">
            <div className="max-w-[76%] rounded-2xl border border-white/12 bg-black/72 px-3 py-2 shadow-xl backdrop-blur-md sm:px-5 sm:py-3">
              <p className="text-[9px] font-bold uppercase tracking-[0.16em] text-cyan-300">โจทย์ของคุณ</p>
              <div className="mt-1 flex items-center gap-2.5">
                {currentPose ? (
                  <div className="min-w-0 py-0.5">
                    <p className="font-formal text-[clamp(1.65rem,3.1vw,3.35rem)] font-black leading-none tracking-tight text-white drop-shadow-[0_3px_12px_rgba(0,0,0,0.75)]">{currentPose.name}</p>
                    <p className="mt-1 hidden truncate text-[10px] font-semibold text-neutral-300 sm:block sm:text-xs">{currentPose.shortHint}</p>
                  </div>
                ) : powerItem ? (
                  <div>
                    <p className="font-formal text-base font-black text-amber-100 sm:text-xl">โบนัสป่วนมาแล้ว!</p>
                    <p className="text-[10px] text-neutral-400">เอามือแตะไอเท็ม แล้วสะบัดไปทางไหนก็ได้</p>
                  </div>
                ) : (
                  <div className="flex items-center gap-2 text-xs font-bold text-neutral-300">
                    <Loader2 size={16} className="animate-spin text-wanna-gold" /> กำลังสุ่มโจทย์...
                  </div>
                )}
              </div>
            </div>

            <div className="shrink-0 rounded-xl border border-amber-200/40 bg-[linear-gradient(135deg,rgba(87,57,6,0.96),rgba(197,160,40,0.96))] px-3 py-2 text-right text-amber-50 shadow-[0_8px_24px_rgba(197,160,40,0.24)]">
              <p className="text-[8px] font-bold uppercase tracking-[0.14em] text-amber-100/75">คะแนน</p>
              <AnimatedScore value={score} />
            </div>
          </div>

          {currentPose && (
            <div className="absolute bottom-3 left-3 right-3 z-10 space-y-2">
              <div className="flex items-end justify-between gap-3">
                <div className="rounded-xl border border-white/10 bg-black/68 px-3 py-2 backdrop-blur-md">
                  <p className="text-[8px] font-bold uppercase tracking-[0.14em] text-neutral-500">ความแม่นยำ</p>
                  <p className={`text-sm font-black tabular-nums ${liveAccuracy >= 80 ? 'text-emerald-300' : 'text-neutral-200'}`}>{liveAccuracy}%</p>
                </div>
                <AnimatePresence>
                  {holdCountdown !== null && (
                    <motion.div
                      initial={{ opacity: 0, scale: 0.72 }}
                      animate={{ opacity: 1, scale: 1 }}
                      exit={{ opacity: 0, scale: 1.3 }}
                      className="rounded-2xl border border-emerald-300/40 bg-emerald-400/18 px-5 py-2 text-center shadow-[0_0_32px_rgba(52,211,153,0.24)] backdrop-blur-md"
                    >
                      <p className="text-[9px] font-bold text-emerald-100">ค้างท่าไว้</p>
                      <p className="text-3xl font-black text-white">{holdCountdown}</p>
                    </motion.div>
                  )}
                </AnimatePresence>
                <div className="rounded-xl border border-white/10 bg-black/68 px-3 py-2 text-right backdrop-blur-md">
                  <p className="text-[8px] font-bold uppercase tracking-[0.14em] text-neutral-500">เปลี่ยนท่าใน</p>
                  <p className={`text-sm font-black tabular-nums ${poseSecondsLeft <= 5 ? 'text-red-300' : 'text-amber-100'}`}>{poseSecondsLeft} วิ</p>
                </div>
              </div>
              <div className="h-1.5 overflow-hidden rounded-full bg-white/10">
                <motion.div
                  className={poseSecondsLeft <= 5 ? 'h-full rounded-full bg-red-400' : 'h-full rounded-full bg-[linear-gradient(90deg,#38bdf8,#facc4f)]'}
                  animate={{ width: `${progressPercent}%` }}
                  transition={{ duration: 0.12, ease: 'linear' }}
                />
              </div>
            </div>
          )}

          {powerItem && (
            <div className="absolute inset-0 z-20">
              <button
                ref={itemRef}
                type="button"
                aria-label={`แตะ${ITEM_LABELS[powerItem]}แล้วสะบัดส่ง`}
                disabled={powerSubmitting}
                onPointerDown={(event) => {
                  if (powerSubmittingRef.current) return;
                  event.preventDefault();
                  const point = { x: event.clientX, y: event.clientY };
                  launchOriginRef.current = point;
                  launchStartedAtRef.current = performance.now();
                  setActiveDrag({ source: 'pointer', ...point });
                }}
                className={`absolute left-1/2 top-[18%] grid h-24 w-24 -translate-x-1/2 cursor-pointer place-items-center rounded-3xl border border-amber-200/35 bg-black/52 shadow-[0_0_40px_rgba(250,204,79,0.2)] backdrop-blur-md disabled:cursor-wait sm:h-28 sm:w-28 ${drag || powerSubmitting ? 'opacity-25' : ''}`}
              >
                <img
                  src={ITEM_IMAGES[powerItem]}
                  alt={ITEM_LABELS[powerItem]}
                  className={`h-20 w-20 object-contain sm:h-24 sm:w-24 ${powerItem === 'watergun' ? '[clip-path:inset(0_8%_0_0)]' : ''}`}
                />
              </button>
              <div className="pointer-events-none absolute bottom-5 left-1/2 flex w-[min(82%,30rem)] -translate-x-1/2 items-center justify-center rounded-3xl border border-amber-200/35 bg-black/58 px-5 py-4 shadow-[0_14px_42px_rgba(0,0,0,0.32)] backdrop-blur-md">
                <div className="text-center">
                  <motion.div
                    animate={powerSubmitting ? undefined : { x: [0, 7, 0, -7, 0], y: [0, -5, 0, 5, 0] }}
                    transition={{ duration: 1.8, repeat: Infinity, ease: 'easeInOut' }}
                  >
                    <Move size={24} className="mx-auto text-amber-200" />
                  </motion.div>
                  <p className="mt-1 font-formal text-lg font-black text-amber-50">{powerSubmitting ? 'กำลังส่งไอเท็ม...' : drag ? 'สะบัดออกไปเลย!' : 'แตะมือให้โดนไอเท็ม'}</p>
                  <p className="text-[9px] text-amber-100/65">{powerError || 'ไม่ต้องกำมือ · ส่งได้ทั้งบน ล่าง ซ้าย ขวา และแนวทแยง'}</p>
                </div>
              </div>
            </div>
          )}

          {modelState !== 'ready' && gameActive && (
            <div className="absolute inset-0 z-30 grid place-items-center bg-black/72 p-6 text-center backdrop-blur-sm">
              {modelState === 'loading' ? (
                <div>
                  <Loader2 size={34} className="mx-auto animate-spin text-wanna-gold" />
                  <p className="mt-3 text-sm font-bold text-neutral-200">กำลังเตรียมระบบตรวจจับท่า</p>
                  <p className="mt-1 text-[10px] text-neutral-500">ภาพเพื่อนและเวลาการแข่งขันยังทำงานตามปกติ</p>
                </div>
              ) : (
                <div className="max-w-sm rounded-2xl border border-red-400/25 bg-red-950/35 p-5">
                  <AlertTriangle size={30} className="mx-auto text-red-300" />
                  <p className="mt-2 text-sm font-bold text-red-100">ระบบตรวจจับท่ายังไม่พร้อม</p>
                  <p className="mt-1 text-[10px] leading-5 text-red-200/70">{modelError || 'กรุณาตรวจสอบอินเทอร์เน็ตแล้วเปิดเกมใหม่'}</p>
                </div>
              )}
            </div>
          )}
        </section>

        <section className="grid min-h-0 grid-cols-2 grid-rows-2 gap-2 lg:gap-3">
          {opponentSlots.map((player, index) => (
            <RemotePlayerTile
              key={player?.uid ?? `empty-${index}`}
              player={player}
              stream={player ? remoteStreams[player.uid] ?? null : null}
              fallbackFrame={player ? remoteFrames[player.uid] ?? null : null}
              connectionState={player ? connectionStates[player.uid] : undefined}
              isHost={player?.uid === room.hostUid}
            />
          ))}
        </section>
      </main>

      {startCountdown > 0 && (
        <motion.div
          key={startCountdown}
          initial={{ opacity: 0, scale: 0.55 }}
          animate={{ opacity: 1, scale: 1 }}
          exit={{ opacity: 0, scale: 1.45 }}
          className="fixed inset-0 z-[470] grid place-items-center bg-black/58 backdrop-blur-sm"
        >
          <div className="text-center">
            <motion.div
              key={`count-${startCountdown}`}
              initial={{ scale: 0.55, rotate: -6 }}
              animate={{ scale: [0.55, 1.12, 1], rotate: 0 }}
              transition={{ duration: 0.42 }}
              className="mx-auto grid h-40 w-40 place-items-center rounded-full border-4 border-wanna-gold/55 bg-[radial-gradient(circle,#5d4711,#17130b)] text-8xl font-black text-amber-50 shadow-[0_0_80px_rgba(250,204,79,0.32)] sm:h-52 sm:w-52 sm:text-9xl"
            >
              {startCountdown}
            </motion.div>
            <p className="mt-6 font-formal text-xl font-black text-white sm:text-3xl">เตรียมท่าให้พร้อม!</p>
          </div>
        </motion.div>
      )}

      {isFinalizing && (
        <div className="fixed inset-0 z-[472] grid place-items-center bg-black/68 p-6 text-center backdrop-blur-md">
          <motion.div
            initial={{ opacity: 0, y: 14, scale: 0.96 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            className="rounded-3xl border border-wanna-gold/30 bg-[#151a2a]/95 px-8 py-7 shadow-2xl"
          >
            <Loader2 size={34} className="mx-auto animate-spin text-wanna-gold" />
            <p className="mt-4 font-formal text-xl font-black text-white">กำลังสรุปคะแนน...</p>
            <p className="mt-1 text-[10px] text-neutral-400">รอบันทึกคะแนนสุดท้ายจากทุกคนสักครู่</p>
          </motion.div>
        </div>
      )}

      {drag && powerItem && (
        <div
          className="pointer-events-none fixed z-[490] h-28 w-28 -translate-x-1/2 -translate-y-1/2"
          style={{ left: drag.x, top: drag.y }}
        >
          <img
            src={ITEM_IMAGES[powerItem]}
            alt=""
            className={`h-full w-full object-contain drop-shadow-[0_16px_24px_rgba(0,0,0,0.55)] ${powerItem === 'watergun' ? '[clip-path:inset(0_8%_0_0)]' : ''}`}
          />
        </div>
      )}

      {handCursor && powerItem && (
        <div
          className={`pointer-events-none fixed z-[495] grid h-10 w-10 -translate-x-1/2 -translate-y-1/2 place-items-center rounded-full border-2 shadow-lg transition-all ${handCursor.latched ? 'scale-110 border-amber-100 bg-amber-300/80 text-neutral-950 shadow-[0_0_24px_rgba(250,204,79,0.48)]' : 'border-cyan-100 bg-cyan-300/35 text-white'}`}
          style={{ left: handCursor.x, top: handCursor.y }}
        >
          <Hand size={16} />
        </div>
      )}

      <AnimatePresence>
        {activeEffect && (
          <PartyAttackLayer
            key={activeEffect.id}
            activeEffect={activeEffect}
            localUid={localUid}
            onEffectEnd={() => {
              setEffectQueue((current) => current.filter((event) => event.id !== activeEffect.id));
              setActiveEffect(null);
            }}
          />
        )}
      </AnimatePresence>

      <AnimatePresence>
        {correctCount > 0 && correctCount % 2 === 0 && powerItem && (
          <motion.div
            initial={{ opacity: 0, y: -18, scale: 0.92 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: -18 }}
            className="pointer-events-none fixed left-1/2 top-20 z-[455] -translate-x-1/2 rounded-full border border-amber-200/35 bg-amber-300/18 px-4 py-2 text-xs font-black text-amber-50 shadow-xl backdrop-blur-md"
          >
            <span className="inline-flex items-center gap-2"><Zap size={15} fill="currentColor" /> ทำถูกครบ 2 ท่า · ได้{ITEM_LABELS[powerItem]}!</span>
          </motion.div>
        )}
      </AnimatePresence>

      <div className="pointer-events-none fixed bottom-4 right-4 z-30 hidden items-center gap-2 rounded-xl border border-white/10 bg-black/55 px-3 py-2 text-[9px] text-neutral-400 xl:flex">
        <Trophy size={13} className="text-wanna-gold" /> ถูก {correctCount} ท่า
        <Sparkles size={13} className="text-cyan-300" /> ทุก 2 ท่าได้ไอเท็ม
      </div>
    </div>
  );
}
