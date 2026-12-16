import { useCallback, useEffect, useRef, useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import { FilesetResolver, HandLandmarker, PoseLandmarker } from '@mediapipe/tasks-vision';
import {
  Camera,
  CheckCircle2,
  Hand,
  Keyboard,
  Loader2,
  MousePointer2,
  Music2,
  Play,
  RotateCcw,
  Sparkles,
  Trophy,
  X,
} from 'lucide-react';
import ThemeBackdrop from './ThemeBackdrop';
import { playWannaFeedback, unlockWannaFeedbackAudio } from '../services/wannaFeedbackService';
import { playRhythmHitSpark, playSuccessChime, unlockMiniGameAudioContext } from '../utils/miniGameAudio';
import MiniGameFireworks, { type MiniGameFireworksRef } from './MiniGameFireworks';

type GameMode = 'body' | 'pointer';
type GamePhase = 'instruction' | 'mode-select' | 'ready' | 'waiting-hands' | 'countdown' | 'running' | 'complete';
type TargetKind = 'ching' | 'chap';

interface RhythmLevel {
  id: string;
  name: string;
  shortName: string;
  bpm: number;
  tokens: string[];
}

interface Chapter2RhythmMiniGameProps {
  levelIndex: 0 | 1 | 2;
  onComplete: () => void;
  onClose: () => void;
}

const LEVELS: RhythmLevel[] = [
  {
    id: 'sam-chan',
    name: 'มินิเกม "1 2 ฉิ่ง!"',
    shortName: '3 ชั้น',
    bpm: 80,
    tokens: ['1', '2', '3', '4', '1', '2', '3', 'ฉิ่ง', '1', '2', '3', '4', '1', '2', '3', 'ฉับ'],
  },
  {
    id: 'song-chan',
    name: 'มินิเกม "1 2 ฉิ่ง!"',
    shortName: '2 ชั้น',
    bpm: 96,
    tokens: ['1', '2', '3', 'ฉิ่ง', '1', '2', '3', 'ฉับ'],
  },
  {
    id: 'chan-diao',
    name: 'มินิเกม "1 2 ฉิ่ง!"',
    shortName: 'ชั้นเดียว',
    bpm: 112,
    tokens: ['1', 'ฉิ่ง', '3', 'ฉับ'],
  },
];

const REQUIRED_SUCCESSFUL_ROUNDS = 5;
const CHING_AUDIO_URL = '/audio/ching-chap/ching-open.mp3';
const CHAP_AUDIO_URL = '/audio/ching-chap/chap-closed.mp3';
const NORMAL_INSTRUMENT_IMAGE = '/chapter2-rhythm/ching-open.webp';
const HIT_INSTRUMENT_IMAGE = '/chapter2-rhythm/chap-closed.webp';
const WANNA_INSTRUCTION_IMAGE = '/study/emblem.svg';
const COUNTDOWN_AUDIO: Record<number, string> = {
  3: '/audio/wanna/countdown-3.mp3',
  2: '/audio/wanna/countdown-2.mp3',
  1: '/audio/wanna/countdown-1.mp3',
};

const targetKindForToken = (token: string): TargetKind | null => {
  if (token === 'ฉิ่ง') return 'ching';
  if (token === 'ฉับ') return 'chap';
  return null;
};

const distance = (a: { x: number; y: number }, b: { x: number; y: number }) =>
  Math.hypot(a.x - b.x, a.y - b.y);

const getTimingTolerance = (level: RhythmLevel, mode: GameMode) => {
  const beatMs = 60_000 / level.bpm;
  const earlyMs = Math.min(210, Math.max(145, beatMs * 0.28));
  const lateMs = earlyMs + (mode === 'body' ? 65 : 35);
  return { earlyMs, lateMs, beatMs };
};

export default function Chapter2RhythmMiniGame({
  levelIndex,
  onComplete,
  onClose,
}: Chapter2RhythmMiniGameProps) {
  const safeLevelIndex = levelIndex === 1 || levelIndex === 2 ? levelIndex : 0;
  const level = LEVELS[safeLevelIndex];
  const [phase, setPhase] = useState<GamePhase>('instruction');
  const [mode, setMode] = useState<GameMode | null>(null);
  const [audioReady, setAudioReady] = useState(false);
  const [audioError, setAudioError] = useState('');
  const [cameraStatus, setCameraStatus] = useState<'idle' | 'loading' | 'ready' | 'error'>('idle');
  const [cameraError, setCameraError] = useState('');
  const [trackingHands, setTrackingHands] = useState(false);
  const [statusMessage, setStatusMessage] = useState('');
  const [countdown, setCountdown] = useState(3);
  const [currentBeatIndex, setCurrentBeatIndex] = useState(0);
  const [successfulRounds, setSuccessfulRounds] = useState(0);
  const [tempoWarning, setTempoWarning] = useState<string | null>(null);
  const [hitMessage, setHitMessage] = useState<string | null>(null);
  const [instrumentPulse, setInstrumentPulse] = useState(0);

  const fireworksRef = useRef<MiniGameFireworksRef | null>(null);
  const cameraVideoRef = useRef<HTMLVideoElement | null>(null);
  const audioContextRef = useRef<AudioContext | null>(null);
  const audioPreparePromiseRef = useRef<Promise<void> | null>(null);
  const audioBuffersRef = useRef<Partial<Record<TargetKind, AudioBuffer>>>({});
  const countdownBuffersRef = useRef<Partial<Record<number, AudioBuffer>>>({});
  const animationFrameRef = useRef<number | null>(null);
  const warningTimerRef = useRef<number | null>(null);
  const hitTimerRef = useRef<number | null>(null);
  const autoStartTimerRef = useRef<number | null>(null);
  const phaseRef = useRef<GamePhase>('instruction');
  const modeRef = useRef<GameMode | null>(null);
  const trackingHandsRef = useRef(false);
  const successfulRoundsRef = useRef(0);
  const roundStartRef = useRef(0);
  const roundInvalidRef = useRef(false);
  const hitTargetsRef = useRef(new Set<number>());
  const missedTargetsRef = useRef(new Set<number>());
  const lastInputTimeRef = useRef(-Infinity);
  const lastWarningTimeRef = useRef(-Infinity);
  const lastRenderedBeatRef = useRef(-1);
  const lastCountdownRef = useRef(0);
  const completedCalledRef = useRef(false);
  const scheduledTickKeysRef = useRef(new Set<string>());
  const scheduledTickSourcesRef = useRef(new Set<OscillatorNode>());
  const roundSerialRef = useRef(0);
  const autoStartPendingRef = useRef(false);
  const handleRhythmInputRef = useRef<(inputTime?: number) => void>(() => {});
  const startRoundRef = useRef<(withCountdown?: boolean, scheduledStartAt?: number) => Promise<void>>(async () => {});

  const setPhaseSafe = useCallback((next: GamePhase) => {
    phaseRef.current = next;
    setPhase(next);
  }, []);

  const stopTimeline = useCallback(() => {
    if (animationFrameRef.current !== null) {
      window.cancelAnimationFrame(animationFrameRef.current);
      animationFrameRef.current = null;
    }
    scheduledTickSourcesRef.current.forEach((source) => {
      try { source.stop(); } catch {}
      source.disconnect();
    });
    scheduledTickSourcesRef.current.clear();
    scheduledTickKeysRef.current.clear();
  }, []);

  useEffect(() => {
    const previousBodyOverflow = document.body.style.overflow;
    const previousHtmlOverflow = document.documentElement.style.overflow;
    document.body.style.overflow = 'hidden';
    document.documentElement.style.overflow = 'hidden';
    return () => {
      document.body.style.overflow = previousBodyOverflow;
      document.documentElement.style.overflow = previousHtmlOverflow;
    };
  }, []);

  useEffect(() => () => {
    stopTimeline();
    if (warningTimerRef.current !== null) window.clearTimeout(warningTimerRef.current);
    if (hitTimerRef.current !== null) window.clearTimeout(hitTimerRef.current);
    if (autoStartTimerRef.current !== null) window.clearTimeout(autoStartTimerRef.current);
    void audioContextRef.current?.close().catch(() => {});
  }, [stopTimeline]);

  const prepareAudio = useCallback(() => {
    if (audioPreparePromiseRef.current) return audioPreparePromiseRef.current;
    audioPreparePromiseRef.current = (async () => {
      let context: AudioContext;
      try {
        const AudioContextConstructor = window.AudioContext
          ?? (window as typeof window & { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
        if (!AudioContextConstructor) throw new Error('อุปกรณ์นี้ไม่รองรับระบบเสียงของมินิเกม');
        context = audioContextRef.current ?? new AudioContextConstructor({ latencyHint: 'interactive' });
        audioContextRef.current = context;
        await context.resume();
      } catch (error) {
        setAudioReady(false);
        setAudioError(error instanceof Error ? error.message : 'ไม่สามารถเริ่มระบบเสียงได้');
        audioPreparePromiseRef.current = null;
        return;
      }

      try {
        const [chingData, chapData, countdown3Data, countdown2Data, countdown1Data] = await Promise.all([
          fetch(CHING_AUDIO_URL).then((response) => {
            if (!response.ok) throw new Error('โหลดเสียงฉิ่งไม่สำเร็จ');
            return response.arrayBuffer();
          }),
          fetch(CHAP_AUDIO_URL).then((response) => {
            if (!response.ok) throw new Error('โหลดเสียงฉับไม่สำเร็จ');
            return response.arrayBuffer();
          }),
          fetch(COUNTDOWN_AUDIO[3]).then((response) => response.arrayBuffer()),
          fetch(COUNTDOWN_AUDIO[2]).then((response) => response.arrayBuffer()),
          fetch(COUNTDOWN_AUDIO[1]).then((response) => response.arrayBuffer()),
        ]);
        const [ching, chap, countdown3, countdown2, countdown1] = await Promise.all([
          context.decodeAudioData(chingData.slice(0)),
          context.decodeAudioData(chapData.slice(0)),
          context.decodeAudioData(countdown3Data.slice(0)),
          context.decodeAudioData(countdown2Data.slice(0)),
          context.decodeAudioData(countdown1Data.slice(0)),
        ]);
        audioBuffersRef.current = { ching, chap };
        countdownBuffersRef.current = { 3: countdown3, 2: countdown2, 1: countdown1 };
        setAudioError('');
      } catch (error) {
        audioBuffersRef.current = {};
        setAudioError(`${error instanceof Error ? error.message : 'เตรียมเสียงไม่สำเร็จ'} — ใช้เสียงจังหวะสำรอง`);
      }
      setAudioReady(true);
    })();
    return audioPreparePromiseRef.current;
  }, []);

  const playInstrument = useCallback((kind: TargetKind) => {
    const context = audioContextRef.current;
    const buffer = audioBuffersRef.current[kind];
    if (context && buffer) {
      const source = context.createBufferSource();
      const gain = context.createGain();
      source.buffer = buffer;
      gain.gain.value = kind === 'ching' ? 0.9 : 1;
      source.connect(gain).connect(context.destination);
      source.start();
      return;
    }
    const fallback = new Audio(kind === 'ching' ? CHING_AUDIO_URL : CHAP_AUDIO_URL);
    fallback.volume = kind === 'ching' ? 0.9 : 1;
    void fallback.play().catch(() => {});
  }, []);

  const playCountdownVoice = useCallback((number: number) => {
    const context = audioContextRef.current;
    const buffer = countdownBuffersRef.current[number];
    if (context && buffer) {
      const source = context.createBufferSource();
      source.buffer = buffer;
      source.connect(context.destination);
      source.start();
      return;
    }
    const src = COUNTDOWN_AUDIO[number];
    if (!src) return;
    const audio = new Audio(src);
    audio.preload = 'auto';
    void audio.play().catch(() => {});
  }, []);

  const scheduleBeatTick = useCallback((atTime: number, key: string) => {
    const context = audioContextRef.current;
    if (!context || scheduledTickKeysRef.current.has(key)) return;
    scheduledTickKeysRef.current.add(key);
    const oscillator = context.createOscillator();
    const gain = context.createGain();
    const startAt = Math.max(context.currentTime, atTime);
    oscillator.type = 'triangle';
    oscillator.frequency.setValueAtTime(125, startAt);
    oscillator.frequency.exponentialRampToValueAtTime(82, startAt + 0.055);
    gain.gain.setValueAtTime(0.0001, startAt);
    gain.gain.exponentialRampToValueAtTime(0.16, startAt + 0.004);
    gain.gain.exponentialRampToValueAtTime(0.0001, startAt + 0.075);
    oscillator.connect(gain).connect(context.destination);
    scheduledTickSourcesRef.current.add(oscillator);
    oscillator.onended = () => {
      scheduledTickSourcesRef.current.delete(oscillator);
      scheduledTickKeysRef.current.delete(key);
      oscillator.disconnect();
      gain.disconnect();
    };
    oscillator.start(startAt);
    oscillator.stop(startAt + 0.08);
  }, []);

  const performanceTimeToAudioTime = useCallback((eventTime: number) => {
    const context = audioContextRef.current;
    if (!context) return undefined;
    const normalizedPerformanceTime = eventTime > performance.timeOrigin
      ? eventTime - performance.timeOrigin
      : eventTime;
    return context.currentTime + (normalizedPerformanceTime - performance.now()) / 1000;
  }, []);

  const showTempoFeedback = useCallback((direction: 'early' | 'late') => {
    const contextNow = audioContextRef.current?.currentTime ?? performance.now() / 1000;
    if (contextNow - lastWarningTimeRef.current < 0.72) return;
    lastWarningTimeRef.current = contextNow;
    const isEarly = direction === 'early';
    setTempoWarning(isEarly ? 'เร็วไปนิด ช้าลงอีกนิดค่ะ!' : 'ช้าไปนิด เร็วขึ้นอีกนิดค่ะ!');
    playWannaFeedback(isEarly ? 'tempo-slower' : 'tempo-faster');
    if (warningTimerRef.current !== null) window.clearTimeout(warningTimerRef.current);
    warningTimerRef.current = window.setTimeout(() => setTempoWarning(null), 1250);
  }, []);

  const handleRhythmInput = useCallback((inputTime?: number) => {
    const context = audioContextRef.current;
    if (!context || phaseRef.current !== 'running') return;
    const now = inputTime ?? context.currentTime;
    // Automatic retry rounds have a short lead-in. Ignore input during that
    // lead-in instead of treating an early tap/clap as a failed round.
    if (now < roundStartRef.current) return;
    const { earlyMs, lateMs, beatMs } = getTimingTolerance(level, modeRef.current ?? 'pointer');
    const debounceSeconds = Math.max(0.28, (beatMs / 1000) * 0.35);
    if (now - lastInputTimeRef.current < debounceSeconds) return;
    lastInputTimeRef.current = now;

    const candidates = level.tokens
      .map((token, beat) => ({ beat, kind: targetKindForToken(token) }))
      .filter((item): item is { beat: number; kind: TargetKind } => item.kind !== null)
      .map((item) => ({
        ...item,
        targetTime: roundStartRef.current + (item.beat * beatMs) / 1000,
      }));
    const nearest = candidates.reduce<(typeof candidates)[number] | null>((best, candidate) => {
      if (!best) return candidate;
      return Math.abs(candidate.targetTime - now) < Math.abs(best.targetTime - now) ? candidate : best;
    }, null);
    if (!nearest) return;

    const offsetMs = (now - nearest.targetTime) * 1000;
    if (
      !hitTargetsRef.current.has(nearest.beat)
      && offsetMs >= -earlyMs
      && offsetMs <= lateMs
    ) {
      hitTargetsRef.current.add(nearest.beat);
      playInstrument(nearest.kind);
      playRhythmHitSpark(nearest.kind);
      setInstrumentPulse((value) => value + 1);
      const precise = Math.abs(offsetMs) <= 90;
      setHitMessage(precise ? 'ยอดเยี่ยมมาก!' : 'ถูกจังหวะแล้ว!');
      if (!precise) showTempoFeedback(offsetMs < 0 ? 'early' : 'late');
      if (hitTimerRef.current !== null) window.clearTimeout(hitTimerRef.current);
      hitTimerRef.current = window.setTimeout(() => setHitMessage(null), 650);
      return;
    }

    if (
      hitTargetsRef.current.has(nearest.beat)
      && Math.abs(offsetMs) <= Math.max(earlyMs, lateMs)
    ) return;
    roundInvalidRef.current = true;
    showTempoFeedback(offsetMs < 0 ? 'early' : 'late');
  }, [level, playInstrument, showTempoFeedback]);

  useEffect(() => {
    handleRhythmInputRef.current = handleRhythmInput;
  }, [handleRhythmInput]);

  const startRound = useCallback(async (withCountdown = true, scheduledStartAt?: number) => {
    await prepareAudio();
    const context = audioContextRef.current;
    if (!context) return;
    try {
      await context.resume();
    } catch (error) {
      setAudioReady(false);
      setAudioError(error instanceof Error ? error.message : 'ไม่สามารถเปิดระบบเสียงต่อได้ กรุณาแตะเริ่มอีกครั้ง');
      audioPreparePromiseRef.current = null;
      return;
    }

    stopTimeline();
    roundSerialRef.current += 1;
    roundInvalidRef.current = false;
    hitTargetsRef.current = new Set();
    missedTargetsRef.current = new Set();
    lastInputTimeRef.current = -Infinity;
    lastWarningTimeRef.current = -Infinity;
    lastRenderedBeatRef.current = -1;
    // During automatic round changes, keep the final token on screen until the
    // next round reaches its exact audio-clock boundary. This keeps the visual
    // strip on the same cadence as the metronome instead of jumping early.
    if (withCountdown || scheduledStartAt === undefined) setCurrentBeatIndex(0);
    setTempoWarning(null);
    setHitMessage(null);
    setStatusMessage('');
    const beatSeconds = 60 / level.bpm;
    const roundDuration = level.tokens.length * beatSeconds;
    const startDelay = withCountdown ? 3.05 : beatSeconds;
    // Automatic rounds receive the absolute end time of the previous round.
    // Never derive that start from `currentTime`, otherwise render/evaluation
    // work adds a variable pause after the final ching/chap token.
    roundStartRef.current = scheduledStartAt ?? (context.currentTime + startDelay);
    // Schedule the whole metronome in the audio clock up front. AudioContext
    // keeps playing accurately even when a slow device delays animation frames.
    level.tokens.forEach((_, beat) => {
      scheduleBeatTick(
        roundStartRef.current + beat * beatSeconds,
        `${safeLevelIndex}:${roundSerialRef.current}:${beat}`,
      );
    });
    lastCountdownRef.current = withCountdown ? 0 : -1;
    if (withCountdown) {
      setCountdown(3);
      setPhaseSafe('countdown');
    } else {
      setPhaseSafe('running');
    }

    const runFrame = () => {
      if (phaseRef.current !== 'countdown' && phaseRef.current !== 'running') return;
      const now = context.currentTime;

      if (now < roundStartRef.current) {
        if (withCountdown) {
          const nextCountdown = Math.max(1, Math.min(3, Math.ceil(roundStartRef.current - now)));
          setCountdown(nextCountdown);
          if (nextCountdown !== lastCountdownRef.current) {
            lastCountdownRef.current = nextCountdown;
            playCountdownVoice(nextCountdown);
          }
        }
        animationFrameRef.current = window.requestAnimationFrame(runFrame);
        return;
      }
      if (phaseRef.current !== 'running') setPhaseSafe('running');

      const elapsed = now - roundStartRef.current;
      const beatIndex = Math.floor(elapsed / beatSeconds);
      const { lateMs } = getTimingTolerance(level, modeRef.current ?? 'pointer');
      level.tokens.forEach((token, targetBeat) => {
        if (!targetKindForToken(token)) return;
        if (hitTargetsRef.current.has(targetBeat) || missedTargetsRef.current.has(targetBeat)) return;
        const targetTime = roundStartRef.current + targetBeat * beatSeconds;
        if (now > targetTime + lateMs / 1000) {
          missedTargetsRef.current.add(targetBeat);
          showTempoFeedback('late');
        }
      });
      const lastTargetBeat = level.tokens.reduce(
        (lastBeat, token, targetBeat) => targetKindForToken(token) ? targetBeat : lastBeat,
        -1,
      );
      // All valid input for the last target is known before the following beat.
      // Keep a small event-delivery grace, then schedule the next round ahead of
      // time at the exact boundary (`start + tokenCount * beat`). This preserves
      // tolerance for queued pointer events without inserting an audible pause.
      const eventDeliveryGraceSeconds = 0.08;
      const judgeAt = lastTargetBeat >= 0
        ? roundStartRef.current + lastTargetBeat * beatSeconds + lateMs / 1000 + eventDeliveryGraceSeconds
        : roundStartRef.current + roundDuration - eventDeliveryGraceSeconds;
      if (now >= judgeAt) {
        const targetCount = level.tokens.filter((token) => targetKindForToken(token) !== null).length;
        const passed = !roundInvalidRef.current
          && hitTargetsRef.current.size === targetCount;
        if (passed) {
          const nextSuccessful = successfulRoundsRef.current + 1;
          successfulRoundsRef.current = nextSuccessful;
          setSuccessfulRounds(nextSuccessful);
          playSuccessChime();
          fireworksRef.current?.triggerBurst();

          if (nextSuccessful >= REQUIRED_SUCCESSFUL_ROUNDS) {
            stopTimeline();
            setPhaseSafe('complete');
            fireworksRef.current?.triggerVictory();
            playWannaFeedback('complete');
            if (!completedCalledRef.current) {
              completedCalledRef.current = true;
              onComplete();
            }
            return;
          }
        }
        void startRoundRef.current(false, roundStartRef.current + roundDuration);
        return;
      }

      if (beatIndex >= 0 && beatIndex !== lastRenderedBeatRef.current) {
        lastRenderedBeatRef.current = beatIndex;
        setCurrentBeatIndex(beatIndex);
      }
      animationFrameRef.current = window.requestAnimationFrame(runFrame);
    };

    animationFrameRef.current = window.requestAnimationFrame(runFrame);
  }, [level, onComplete, playCountdownVoice, prepareAudio, safeLevelIndex, scheduleBeatTick, setPhaseSafe, showTempoFeedback, stopTimeline]);

  useEffect(() => {
    startRoundRef.current = startRound;
  }, [startRound]);

  const chooseMode = (nextMode: GameMode) => {
    unlockWannaFeedbackAudio();
    unlockMiniGameAudioContext();
    if (autoStartTimerRef.current !== null) window.clearTimeout(autoStartTimerRef.current);
    autoStartTimerRef.current = null;
    autoStartPendingRef.current = false;
    modeRef.current = nextMode;
    setMode(nextMode);
    setPhaseSafe('ready');
    setStatusMessage('');
    void prepareAudio();
  };

  const returnToModeSelection = () => {
    stopTimeline();
    if (autoStartTimerRef.current !== null) window.clearTimeout(autoStartTimerRef.current);
    autoStartTimerRef.current = null;
    autoStartPendingRef.current = false;
    modeRef.current = null;
    setMode(null);
    setPhaseSafe('mode-select');
    setStatusMessage('');
  };

  const retryLevel = () => {
    unlockMiniGameAudioContext();
    successfulRoundsRef.current = 0;
    setSuccessfulRounds(0);
    completedCalledRef.current = false;
    void startRound(true);
  };

  const requestGameStart = () => {
    unlockMiniGameAudioContext();
    setStatusMessage('');
    if (modeRef.current === 'body') {
      autoStartPendingRef.current = false;
      setPhaseSafe('waiting-hands');
      void prepareAudio();
      return;
    }
    void startRound(true);
  };

  useEffect(() => {
    if (mode !== 'pointer') return undefined;
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.code !== 'Space' || event.repeat) return;
      event.preventDefault();
      handleRhythmInputRef.current(performanceTimeToAudioTime(event.timeStamp));
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [mode, performanceTimeToAudioTime]);

  useEffect(() => {
    const handleVisibilityChange = () => {
      if (!document.hidden) return;
      if (phaseRef.current !== 'countdown' && phaseRef.current !== 'running') return;
      stopTimeline();
      setStatusMessage('หน้าจอถูกพักไว้ รอบนี้ไม่ถูกนับ กรุณากดเริ่มอีกครั้ง');
      setPhaseSafe('ready');
    };
    document.addEventListener('visibilitychange', handleVisibilityChange);
    return () => document.removeEventListener('visibilitychange', handleVisibilityChange);
  }, [setPhaseSafe, stopTimeline]);

  useEffect(() => {
    if (mode !== 'body') {
      trackingHandsRef.current = false;
      setTrackingHands(false);
      setCameraStatus('idle');
      return undefined;
    }

    let cancelled = false;
    let stream: MediaStream | null = null;
    let poseLandmarker: PoseLandmarker | null = null;
    let handLandmarker: HandLandmarker | null = null;
    let animationFrame = 0;
    let lastPoseDetectionAt = -Infinity;
    let lastHandDetectionAt = -Infinity;
    let cachedPose: Array<{ x: number; y: number; visibility?: number }> = [];
    let cachedHands: Array<Array<{ x: number; y: number }>> = [];
    let cachedPoseAt = -Infinity;
    let cachedHandsAt = -Infinity;
    let lastTrackingAt = performance.now();
    let previousDistance = Number.POSITIVE_INFINITY;
    let clapArmed = false;
    let separatedFrames = 0;

    setCameraStatus('loading');
    setCameraError('');
    trackingHandsRef.current = false;
    setTrackingHands(false);

    const setTracking = (next: boolean) => {
      trackingHandsRef.current = next;
      setTrackingHands((current) => current === next ? current : next);
    };

    const resetClapDetector = () => {
      previousDistance = Number.POSITIVE_INFINITY;
      clapArmed = false;
      separatedFrames = 0;
    };

    const palmCenter = (hand: Array<{ x: number; y: number }>) => {
      const indices = [0, 5, 9, 13, 17];
      return indices.reduce((center, index) => ({
        x: center.x + hand[index].x / indices.length,
        y: center.y + hand[index].y / indices.length,
      }), { x: 0, y: 0 });
    };

    const processClapMetric = (now: number) => {
      const metrics: number[] = [];
      if (now - cachedHandsAt <= 180 && cachedHands.length >= 2) {
        const first = cachedHands[0];
        const second = cachedHands[1];
        if (first.length >= 21 && second.length >= 21) {
          const palmWidth = Math.max(
            (distance(first[5], first[17]) + distance(second[5], second[17])) / 2,
            0.02,
          );
          metrics.push(distance(palmCenter(first), palmCenter(second)) / palmWidth / 1.35);
        }
      }
      if (now - cachedPoseAt <= 180 && cachedPose.length >= 17) {
        const leftWrist = cachedPose[15];
        const rightWrist = cachedPose[16];
        const leftShoulder = cachedPose[11];
        const rightShoulder = cachedPose[12];
        const visible = leftWrist && rightWrist && leftShoulder && rightShoulder
          && (leftWrist.visibility ?? 1) >= 0.25
          && (rightWrist.visibility ?? 1) >= 0.25;
        if (visible) {
          const shoulderWidth = Math.max(distance(leftShoulder, rightShoulder), 0.12);
          metrics.push(distance(leftWrist, rightWrist) / shoulderWidth / 0.48);
        }
      }

      if (metrics.length === 0) {
        if (now - lastTrackingAt > 900) {
          setTracking(false);
          resetClapDetector();
        }
        return;
      }

      lastTrackingAt = now;
      setTracking(true);
      const normalizedDistance = Math.min(...metrics);
      const closingVelocity = previousDistance - normalizedDistance;
      if (normalizedDistance > 1.55) {
        separatedFrames += 1;
        if (separatedFrames >= 2) clapArmed = true;
      } else {
        separatedFrames = 0;
      }
      if (clapArmed && normalizedDistance < 1 && closingVelocity > 0.06) {
        clapArmed = false;
        handleRhythmInputRef.current(performanceTimeToAudioTime(now));
      }
      previousDistance = normalizedDistance;
    };

    const detect = (now: number) => {
      if (cancelled) return;
      const video = cameraVideoRef.current;
      if (video && video.readyState >= 2) {
        try {
          if (poseLandmarker && now - lastPoseDetectionAt >= 50) {
            lastPoseDetectionAt = now;
            const result = poseLandmarker.detectForVideo(video, now);
            cachedPose = (result.landmarks?.[0] ?? []) as typeof cachedPose;
            cachedPoseAt = now;
          } else if (handLandmarker && now - lastHandDetectionAt >= 66) {
            lastHandDetectionAt = now;
            const result = handLandmarker.detectForVideo(video, now);
            cachedHands = (result.landmarks ?? []) as typeof cachedHands;
            cachedHandsAt = now;
          }
          processClapMetric(now);
        } catch {
          if (now - lastTrackingAt > 900) {
            setTracking(false);
            resetClapDetector();
          }
        }
      }
      animationFrame = window.requestAnimationFrame(detect);
    };

    void (async () => {
      try {
        stream = await navigator.mediaDevices.getUserMedia({
          video: {
            facingMode: 'user',
            width: { ideal: 640 },
            height: { ideal: 480 },
            frameRate: { ideal: 30, max: 30 },
          },
          audio: false,
        });
        if (cancelled) {
          stream.getTracks().forEach((track) => track.stop());
          return;
        }
        const video = cameraVideoRef.current;
        if (!video) throw new Error('ไม่พบวิดีโอกล้อง');
        video.srcObject = stream;
        await video.play();

        const vision = await FilesetResolver.forVisionTasks(
          '/vision/wasm',
        );
        const createPose = (delegate: 'GPU' | 'CPU') => PoseLandmarker.createFromOptions(vision, {
          baseOptions: {
            modelAssetPath: '/vision/pose_landmarker_lite.task',
            delegate,
          },
          runningMode: 'VIDEO',
          numPoses: 1,
          minPoseDetectionConfidence: 0.3,
          minPosePresenceConfidence: 0.3,
          minTrackingConfidence: 0.3,
        });
        const createHands = (delegate: 'GPU' | 'CPU') => HandLandmarker.createFromOptions(vision, {
          baseOptions: {
            modelAssetPath: '/vision/hand_landmarker.task',
            delegate,
          },
          runningMode: 'VIDEO',
          numHands: 2,
          minHandDetectionConfidence: 0.3,
          minHandPresenceConfidence: 0.3,
          minTrackingConfidence: 0.3,
        });
        try { poseLandmarker = await createPose('GPU'); }
        catch { try { poseLandmarker = await createPose('CPU'); } catch { poseLandmarker = null; } }
        const shouldUseDetailedHands = (navigator.hardwareConcurrency || 4) >= 6;
        if (shouldUseDetailedHands) {
          try { handLandmarker = await createHands('GPU'); }
          catch { try { handLandmarker = await createHands('CPU'); } catch { handLandmarker = null; } }
        }
        if (!poseLandmarker && !handLandmarker) throw new Error('ไม่สามารถเริ่มระบบตรวจจับมือได้');
        if (cancelled) {
          poseLandmarker?.close();
          handLandmarker?.close();
          return;
        }
        setCameraStatus('ready');
        animationFrame = window.requestAnimationFrame(detect);
      } catch (error) {
        if (cancelled) return;
        setCameraError(error instanceof Error ? error.message : 'ไม่สามารถเปิดกล้องได้');
        setCameraStatus('error');
      }
    })();

    return () => {
      cancelled = true;
      window.cancelAnimationFrame(animationFrame);
      poseLandmarker?.close();
      handLandmarker?.close();
      stream?.getTracks().forEach((track) => track.stop());
      if (cameraVideoRef.current) cameraVideoRef.current.srcObject = null;
      trackingHandsRef.current = false;
      setTrackingHands(false);
    };
  }, [mode, performanceTimeToAudioTime, setPhaseSafe, stopTimeline]);

  useEffect(() => {
    const canAutoStart = mode === 'body'
      && phase === 'waiting-hands'
      && cameraStatus === 'ready'
      && trackingHands
      && audioReady
      && !autoStartPendingRef.current;

    if (!canAutoStart) {
      if (autoStartTimerRef.current !== null) window.clearTimeout(autoStartTimerRef.current);
      autoStartTimerRef.current = null;
      return;
    }
    if (autoStartTimerRef.current !== null) return;

    autoStartTimerRef.current = window.setTimeout(() => {
      autoStartTimerRef.current = null;
      if (phaseRef.current !== 'waiting-hands' || !trackingHandsRef.current) return;
      autoStartPendingRef.current = true;
      setStatusMessage('พบมือทั้งสองข้างแล้ว กำลังเริ่มนับถอยหลัง');
      void startRound(true).finally(() => {
        autoStartPendingRef.current = false;
      });
    }, 350);

    return () => {
      if (autoStartTimerRef.current !== null) window.clearTimeout(autoStartTimerRef.current);
      autoStartTimerRef.current = null;
    };
  }, [audioReady, cameraStatus, mode, phase, startRound, trackingHands]);

  const currentToken = level.tokens[currentBeatIndex] ?? level.tokens[0];
  const currentTargetKind = targetKindForToken(currentToken);
  const canStart = audioReady
    && (mode === 'pointer' || cameraStatus === 'ready');
  const stripTokens = Array.from({ length: 9 }, (_, index) => {
    const relative = index - 4;
    const sourceIndex = currentBeatIndex + relative;
    const normalizedIndex = ((sourceIndex % level.tokens.length) + level.tokens.length) % level.tokens.length;
    return { relative, token: level.tokens[normalizedIndex], sourceIndex };
  });

  return (
    <div className="fixed inset-0 z-[300] overflow-hidden bg-neutral-950 text-white">
      <MiniGameFireworks ref={fireworksRef} />
      {mode !== 'body' && <ThemeBackdrop theme="songkran" dim="soft" />}
      <header className="absolute inset-x-0 top-0 z-40 flex items-center justify-between border-b border-white/10 bg-neutral-950/90 px-4 py-3 backdrop-blur-xl sm:px-6">
        <div className="min-w-0">
          <p className="text-xs font-bold uppercase tracking-[0.22em] text-cyan-300">มินิเกมบทที่ 2 · {level.shortName}</p>
          <h1 className="truncate font-formal text-lg font-bold sm:text-2xl">{level.name}</h1>
        </div>
        {phase !== 'complete' && (
          <button type="button" onClick={onClose} aria-label="ปิดมินิเกม" className="ml-3 grid h-11 w-11 shrink-0 place-items-center rounded-full border border-white/15 bg-white/5 transition hover:bg-white/10">
            <X className="h-5 w-5" />
          </button>
        )}
      </header>

      {phase === 'instruction' && (
        <main className="relative z-10 flex h-screen items-start justify-center overflow-y-auto px-4 pb-8 pt-24 sm:items-center sm:px-6">
          <section className="w-full max-w-3xl rounded-3xl border border-cyan-300/25 bg-neutral-900/90 p-5 shadow-2xl backdrop-blur-md sm:p-8">
            <div className="grid items-center gap-6 md:grid-cols-[220px_1fr]">
              <img src={WANNA_INSTRUCTION_IMAGE} alt="น้องวันนาอธิบายวิธีเล่น" className="mx-auto max-h-64 w-full object-contain drop-shadow-2xl" />
              <div>
                <p className="text-sm font-bold text-cyan-300">วิธีเล่น {level.name}</p>
                <h2 className="mt-1 font-formal text-2xl font-bold sm:text-3xl">ตบหรือกดเฉพาะคำว่า “ฉิ่ง” และ “ฉับ”</h2>
                <div className="mt-4 rounded-2xl border border-white/10 bg-black/35 p-4 text-center font-bold leading-8 text-neutral-200">
                  {level.tokens.join('  ·  ')}
                </div>
                <ul className="mt-4 space-y-2 text-sm leading-6 text-neutral-300">
                  <li>• เลือกตบมือผ่านกล้อง หรือกด Spacebar/แตะหน้าจอ</li>
                  <li>• โหมดใช้ร่างกายให้กดเริ่มก่อน แล้วแสดงมือสองข้าง ระบบจะนับ 3 · 2 · 1 ให้อัตโนมัติ</li>
                  <li>• ทำให้ถูกครบ 5 รอบที่ผ่าน หากพลาดให้ลองรอบนั้นใหม่</li>
                  <li>• ระบบจะบอกให้เร็วขึ้นหรือช้าลงโดยไม่หักรอบที่ผ่านแล้ว</li>
                </ul>
                <button type="button" onClick={() => setPhaseSafe('mode-select')} className="mt-6 flex h-12 w-full items-center justify-center gap-2 rounded-xl bg-cyan-300 px-6 font-bold text-neutral-950 hover:bg-cyan-200">
                  <CheckCircle2 className="h-5 w-5" />เข้าใจแล้ว เริ่มเลย!
                </button>
              </div>
            </div>
          </section>
        </main>
      )}

      {phase === 'mode-select' && (
        <main className="relative z-10 flex h-screen items-start justify-center overflow-y-auto px-4 pb-8 pt-24 sm:items-center sm:px-6">
          <section className="w-full max-w-4xl rounded-3xl border border-cyan-300/25 bg-neutral-900/90 p-5 shadow-2xl backdrop-blur-md sm:p-8">
            <div className="text-center">
              <Music2 className="mx-auto h-12 w-12 text-cyan-300" />
              <h2 className="mt-3 font-formal text-2xl font-bold sm:text-3xl">เลือกวิธีเล่น</h2>
            </div>
            <div className="mt-6 grid gap-4 md:grid-cols-2">
              <button type="button" onClick={() => chooseMode('body')} className="rounded-3xl border-2 border-emerald-400/25 bg-emerald-950/35 p-6 text-left transition hover:border-emerald-300/70 hover:bg-emerald-950/55">
                <Camera className="h-10 w-10 text-emerald-300" />
                <span className="mt-4 block font-formal text-xl font-bold text-emerald-100">เล่นโดยใช้ร่างกาย</span>
                <span className="mt-2 block text-sm leading-6 text-emerald-100/70">เปิดกล้องและตบมือให้ตรงจังหวะ</span>
              </button>
              <button type="button" onClick={() => chooseMode('pointer')} className="rounded-3xl border-2 border-sky-400/25 bg-sky-950/35 p-6 text-left transition hover:border-sky-300/70 hover:bg-sky-950/55">
                <MousePointer2 className="h-10 w-10 text-sky-300" />
                <span className="mt-4 block font-formal text-xl font-bold text-sky-100">เล่นโดยไม่ใช้ร่างกาย</span>
                <span className="mt-2 block text-sm leading-6 text-sky-100/70">กด Spacebar หรือแตะรูปฉิ่งบนหน้าจอ</span>
              </button>
            </div>
          </section>
        </main>
      )}

      {mode && phase !== 'instruction' && phase !== 'mode-select' && (
        <main className="relative z-10 h-screen overflow-hidden pt-[70px] sm:pt-[78px]">
          {mode === 'body' ? (
            <>
              <video ref={cameraVideoRef} muted playsInline className="absolute inset-0 h-full w-full scale-x-[-1] bg-black object-contain" />
              <div className="pointer-events-none absolute inset-0 bg-gradient-to-b from-black/30 via-transparent to-black/55" />
            </>
          ) : (
            <div className="absolute inset-0 bg-black/20" />
          )}

          <div className="relative z-10 mx-auto flex h-full w-full max-w-6xl flex-col px-3 pb-3 pt-3 sm:px-6 sm:pb-5">
            <div className="flex items-center justify-between gap-3 rounded-2xl border border-white/15 bg-black/65 p-3 backdrop-blur-md">
              <div>
                <p className="text-xs font-bold text-cyan-200">{level.name} · {level.bpm} BPM</p>
                <p className="mt-1 text-lg font-extrabold text-emerald-300">{successfulRounds} / 5 รอบที่ผ่าน</p>
              </div>
              <button type="button" onClick={returnToModeSelection} className="rounded-xl border border-white/15 px-3 py-2 text-xs font-bold text-neutral-200 hover:bg-white/10">เปลี่ยนวิธีเล่น</button>
            </div>

            <div className={`relative mt-3 min-h-0 flex-1 overflow-hidden rounded-3xl border ${mode === 'body' ? 'border-white/10 bg-transparent shadow-none' : 'border-white/15 bg-neutral-950/55 shadow-2xl backdrop-blur-[2px]'}`}>
              {(phase === 'ready' || phase === 'waiting-hands') && (
                <div className="flex h-full min-h-[420px] flex-col items-center justify-center overflow-y-auto p-4 text-center sm:p-7">
                  <img src={WANNA_INSTRUCTION_IMAGE} alt="น้องวันนาเตรียมเริ่มเกม" className="h-28 w-28 object-contain drop-shadow-2xl sm:h-36 sm:w-36" />
                  <h2 className="mt-3 font-formal text-2xl font-bold text-cyan-100">
                    {phase === 'waiting-hands' ? 'แสดงมือทั้งสองข้างให้กล้องเห็น' : `พร้อมเริ่ม ${level.name}`}
                  </h2>
                  {mode === 'body' && (
                    <div className={`mt-4 inline-flex items-center gap-2 rounded-full border px-4 py-2 text-xs font-bold ${phase === 'waiting-hands' && cameraStatus === 'ready' && trackingHands ? 'border-emerald-400/50 bg-emerald-950/80 text-emerald-200' : cameraStatus === 'error' ? 'border-rose-400/50 bg-rose-950/80 text-rose-200' : 'border-white/15 bg-black/60 text-neutral-200'}`}>
                      {cameraStatus === 'loading' ? <Loader2 className="h-4 w-4 animate-spin" /> : <Hand className="h-4 w-4" />}
                      {cameraStatus === 'error'
                        ? cameraError || 'เปิดกล้องไม่สำเร็จ'
                        : cameraStatus === 'ready'
                          ? phase === 'waiting-hands'
                            ? trackingHands
                              ? 'พบมือทั้งสองข้างแล้ว กำลังนับถอยหลังอัตโนมัติ'
                              : 'ยกมือทั้งสองข้างให้อยู่ในภาพ ระบบจะเริ่มให้อัตโนมัติ'
                            : 'กล้องพร้อมแล้ว กดเริ่มได้เลย'
                          : 'กำลังเตรียมกล้อง'}
                    </div>
                  )}
                  {phase === 'waiting-hands' && mode === 'body' && !trackingHands && cameraStatus === 'ready' && (
                    <p className="mt-3 max-w-md text-sm leading-6 text-neutral-200">
                      ไม่ต้องกดปุ่มอีกครั้ง เมื่อระบบเห็นมือครบสองข้างจะนับ 3 · 2 · 1 แล้วเริ่มเกมทันที
                    </p>
                  )}
                  {statusMessage && <p className="mt-3 rounded-xl border border-orange-400/30 bg-orange-950/65 px-4 py-2 text-sm text-orange-200">{statusMessage}</p>}
                  {audioError && <p className="mt-3 text-xs text-orange-300">{audioError}</p>}
                  {!audioReady && audioError && (
                    <button type="button" onClick={() => void prepareAudio()} className="mt-2 text-sm font-bold text-cyan-300 underline underline-offset-4">ลองเปิดระบบเสียงอีกครั้ง</button>
                  )}
                  {phase === 'ready' && (
                    <button type="button" disabled={!canStart} onClick={requestGameStart} className="mt-5 inline-flex h-12 items-center justify-center gap-2 rounded-xl bg-cyan-300 px-8 font-bold text-neutral-950 transition hover:bg-cyan-200 disabled:cursor-not-allowed disabled:opacity-40">
                      {!canStart ? <Loader2 className="h-5 w-5 animate-spin" /> : <Play className="h-5 w-5" />}
                      {mode === 'body' ? 'เริ่ม แล้วแสดงมือทั้งสอง' : 'เริ่มนับ 3 2 1'}
                    </button>
                  )}
                  {mode === 'body' && cameraStatus === 'error' && (
                    <button type="button" onClick={() => chooseMode('pointer')} className="mt-3 text-sm font-bold text-cyan-300 underline underline-offset-4">เล่นโดยไม่ใช้ร่างกายแทน</button>
                  )}
                </div>
              )}

              {(phase === 'countdown' || phase === 'running') && (
                <div className="flex h-full min-h-[420px] flex-col items-center justify-center px-2 py-4 sm:px-6">
                  <div className="w-full overflow-hidden rounded-2xl border border-white/10 bg-black/65 py-3 sm:py-4">
                    <motion.div key={currentBeatIndex} initial={{ x: 28, opacity: 0.75 }} animate={{ x: 0, opacity: 1 }} className="grid grid-cols-9 items-center gap-1 px-2 sm:gap-2 sm:px-4">
                      {stripTokens.map((item) => {
                        const active = item.relative === 0;
                        const isTarget = targetKindForToken(item.token) !== null;
                        return (
                          <div key={`${item.sourceIndex}-${item.relative}`} className={`flex h-14 items-center justify-center rounded-xl border text-center font-bold transition-all sm:h-20 ${active ? isTarget ? 'scale-110 border-wanna-gold bg-wanna-gold text-neutral-950' : 'scale-110 border-cyan-300 bg-cyan-300 text-neutral-950' : 'border-white/10 bg-white/5 text-[11px] text-neutral-400 sm:text-sm'}`}>
                            <span className={active ? 'text-base sm:text-2xl' : ''}>{item.token}</span>
                          </div>
                        );
                      })}
                    </motion.div>
                  </div>

                  <AnimatePresence mode="wait">
                    {tempoWarning && (
                      <motion.div key={tempoWarning} initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0 }} role="alert" className="pointer-events-none absolute left-1/2 top-[34%] z-30 w-max max-w-[90%] -translate-x-1/2 rounded-2xl border-2 border-red-400 bg-black/88 px-4 py-3 text-center text-lg font-extrabold text-red-300 shadow-2xl sm:text-3xl">
                        {tempoWarning}
                      </motion.div>
                    )}
                  </AnimatePresence>

                  <div className={mode === 'body'
                    ? 'absolute bottom-5 right-4 z-20 grid place-items-center sm:bottom-7 sm:right-7'
                    : 'relative mt-5 grid place-items-center'}>
                    <motion.button
                      key={instrumentPulse}
                      type="button"
                      disabled={mode !== 'pointer' || phase !== 'running'}
                      onPointerDown={(event) => {
                        if (mode !== 'pointer') return;
                        event.preventDefault();
                        handleRhythmInputRef.current(performanceTimeToAudioTime(event.timeStamp));
                      }}
                      initial={instrumentPulse > 0 ? { scale: 0.84, rotate: -4 } : false}
                      animate={{ scale: 1, rotate: 0 }}
                      className={`relative grid touch-none place-items-center rounded-full border-4 bg-black/50 shadow-2xl transition ${mode === 'body' ? 'h-24 w-24 sm:h-32 sm:w-32' : 'h-36 w-36 sm:h-52 sm:w-52'} ${currentTargetKind ? 'border-wanna-gold shadow-[0_0_42px_rgba(236,187,72,0.35)]' : 'border-white/15'} ${mode === 'pointer' ? 'cursor-pointer active:scale-95' : 'cursor-default'}`}
                      aria-label={mode === 'pointer' ? 'กดตามจังหวะฉิ่งหรือฉับ' : 'ภาพจังหวะฉิ่งและฉับ'}
                    >
                      <img src={currentTargetKind ? HIT_INSTRUMENT_IMAGE : NORMAL_INSTRUMENT_IMAGE} alt={currentTargetKind ? `ภาพตี${currentToken}` : 'ฉิ่งเตรียมตี'} draggable={false} className="h-[88%] w-[88%] select-none object-contain" />
                      {currentTargetKind && <span className="absolute -bottom-3 rounded-full bg-wanna-gold px-5 py-2 text-lg font-extrabold text-neutral-950 shadow-lg">{currentToken}</span>}
                    </motion.button>
                    {hitMessage && (
                      <motion.div initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} className="absolute -bottom-11 flex items-center gap-1.5 rounded-full border border-emerald-400/40 bg-emerald-950/90 px-4 py-2 text-sm font-bold text-emerald-300">
                        <Sparkles className="h-4 w-4 text-emerald-400" />
                        <span>{hitMessage}</span>
                      </motion.div>
                    )}
                  </div>

                  <div className={mode === 'body'
                    ? 'absolute bottom-5 left-4 z-20 flex items-center gap-2 rounded-full border border-white/10 bg-black/65 px-4 py-2 text-xs font-bold text-neutral-200 sm:bottom-7 sm:left-7'
                    : 'mt-12 flex items-center gap-2 rounded-full border border-white/10 bg-black/65 px-4 py-2 text-xs font-bold text-neutral-200'}>
                    {mode === 'body' ? <><Hand className="h-4 w-4 text-emerald-300" />ตบมือเมื่อเห็น ฉิ่ง / ฉับ</> : <><Keyboard className="h-4 w-4 text-sky-300" />กด Spacebar หรือแตะรูป</>}
                  </div>

                  {phase === 'countdown' && (
                    <div className="absolute inset-0 z-40 grid place-items-center bg-black/55 backdrop-blur-sm">
                      <motion.div key={countdown} initial={{ scale: 0.65, opacity: 0 }} animate={{ scale: 1, opacity: 1 }} className="text-center">
                        <span className="block text-sm font-bold text-cyan-200">เตรียมตบตามจังหวะ</span>
                        <span className="mt-2 block text-8xl font-black text-white drop-shadow-2xl">{countdown}</span>
                      </motion.div>
                    </div>
                  )}
                </div>
              )}

              {phase === 'complete' && (
                <div className="flex h-full min-h-[420px] flex-col items-center justify-center p-6 text-center">
                  <Trophy className="h-20 w-20 text-wanna-gold" />
                  <h2 className="mt-4 font-formal text-3xl font-bold text-wanna-gold">ผ่าน {level.name} แล้ว!</h2>
                  <p className="mt-3 text-neutral-300">คุณตบตรงจังหวะครบ 5 รอบที่ผ่านแล้วค่ะ</p>
                  <button type="button" onClick={onClose} className="mt-6 inline-flex h-12 items-center justify-center rounded-xl bg-wanna-gold px-8 font-bold text-neutral-950 hover:bg-wanna-gold-hover">กลับสู่หน้าหลัก</button>
                </div>
              )}
            </div>

            {(phase === 'countdown' || phase === 'running') && (
              <button type="button" onClick={retryLevel} aria-label="เริ่มด่านนี้ใหม่" className="absolute bottom-4 left-4 z-30 grid h-11 w-11 place-items-center rounded-full border border-white/15 bg-black/70 text-white backdrop-blur hover:bg-black/90 sm:bottom-6 sm:left-6"><RotateCcw className="h-5 w-5" /></button>
            )}
          </div>
        </main>
      )}
    </div>
  );
}
