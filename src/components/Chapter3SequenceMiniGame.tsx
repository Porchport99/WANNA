import { useCallback, useEffect, useRef, useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import { PoseLandmarker, FilesetResolver } from '@mediapipe/tasks-vision';
import {
  AlertCircle,
  Camera,
  CheckCircle2,
  Loader2,
  MousePointer2,
  Move,
  RotateCcw,
  Sparkles,
  Timer,
  Trophy,
  X,
} from 'lucide-react';
import { playWannaFeedback, unlockWannaFeedbackAudio } from '../services/wannaFeedbackService';
import { playClockTick, playSuccessChime, unlockMiniGameAudioContext } from '../utils/miniGameAudio';
import MiniGameFireworks, { type MiniGameFireworksRef } from './MiniGameFireworks';
import ThemeBackdrop from './ThemeBackdrop';

type GameMode = 'body' | 'pointer';

interface Chapter3SequenceMiniGameProps {
  onClose: () => void;
  onComplete: () => void;
  onContinue?: () => void;
}

interface DancePose {
  id: number;
  label: string;
  image: string;
  time: number;
}

interface DragState {
  poseId: number;
  x: number;
  y: number;
  source: GameMode;
}

const POSES: DancePose[] = [
  { id: 0, label: 'ท่าเริ่มต้น', image: '/chapter3-minigame/pose-0.webp', time: 0 },
  { id: 1, label: 'ท่าลำดับที่ 1', image: '/chapter3-minigame/pose-1.webp', time: 1.281 },
  { id: 2, label: 'ท่าลำดับที่ 2', image: '/chapter3-minigame/pose-2.webp', time: 2.888 },
  { id: 3, label: 'ท่าลำดับที่ 3', image: '/chapter3-minigame/pose-3.webp', time: 5.623 },
  { id: 4, label: 'ท่าลำดับที่ 4', image: '/chapter3-minigame/pose-4.webp', time: 6.838 },
];

const MUSIC_URL = '/videodatabase/musicwanna.mp3';
const MUSIC_START_SECONDS = 7;
const DANCE_SEQUENCE_VIDEO_URL = '/chapter3-minigame/dance-sequence-15s.mp4';
const FINAL_CONTINUATION_END_SECONDS = 15;
const WANNA_INSTRUCTION_IMAGE = '/study/emblem.svg';
const CONTINUOUS_PLAYBACK_DRIFT_SECONDS = 0.18;
const STEP_TIMER_SECONDS = 10;

interface Pose2DFeatures {
  leftWristRelY: number;
  rightWristRelY: number;
  avgWristRelY: number;
  leftWristRelX: number;
  rightWristRelX: number;
  armSpread: number;           // Average horizontal distance of wrists from centerline
  wristSpan: number;           // Direct distance between both wrists
  handSpan: number;            // Direct distance between both fingertips
  wristCenterOffsetX: number;  // Lateral center offset
  leftHandDirY: number;        // > 0 = pointing DOWN (คว่ำ), < 0 = pointing UP (หงาย/ตั้ง)
  rightHandDirY: number;       // > 0 = pointing DOWN (คว่ำ), < 0 = pointing UP (หงาย/ตั้ง)
  handFacingY: number;         // Overall vertical hand facing direction
  leftElbowAngle: number;
  rightElbowAngle: number;
  leftShoulderAngle: number;
  rightShoulderAngle: number;
}

// Strict directional templates for the 5 poses in Chapter 3 Dance
const POSE_2D_TEMPLATES: Record<number, {
  wristSpan: number;
  armSpread: number;
  avgWristRelY: number;
  handFacingY: number;
  wristCenterOffsetX: number;
  isWide: boolean;
  isNarrow: boolean;
  isLow: boolean;
}> = {
  0: {
    // ท่าเริ่มต้น: มือแนบลำตัวต่ำ
    wristSpan: 0.70,
    armSpread: 0.35,
    avgWristRelY: 1.15,
    handFacingY: 0.30,
    wristCenterOffsetX: 0.0,
    isWide: false,
    isNarrow: false,
    isLow: true,
  },
  1: {
    // ท่าที่ 1: หุบแขน / มือชิดระดับอก
    wristSpan: 0.40,
    armSpread: 0.20,
    avgWristRelY: 0.45,
    handFacingY: 0.15,
    wristCenterOffsetX: 0.0,
    isWide: false,
    isNarrow: true,
    isLow: false,
  },
  2: {
    // ท่าที่ 2: มือทั้งสองเอียงไปทางเดียวกัน
    wristSpan: 0.45,
    armSpread: 0.55,
    avgWristRelY: 0.35,
    handFacingY: 0.15,
    wristCenterOffsetX: -0.80,
    isWide: false,
    isNarrow: true,
    isLow: false,
  },
  3: {
    // ท่าที่ 3: กางแขนกว้าง + คว่ำมือลง (นิ้วชี้ลงพื้น)
    wristSpan: 2.50,
    armSpread: 1.25,
    avgWristRelY: 0.05,
    handFacingY: 0.30, // คว่ำมือ ชี้ลง
    wristCenterOffsetX: 0.0,
    isWide: true,
    isNarrow: false,
    isLow: false,
  },
  4: {
    // ท่าที่ 4: กางแขนกว้าง + ตั้งมือขึ้นฟ้า (นิ้วชี้ขึ้น)
    wristSpan: 2.50,
    armSpread: 1.25,
    avgWristRelY: 0.05,
    handFacingY: -0.30, // ตั้งมือ ชี้ขึ้น
    wristCenterOffsetX: 0.0,
    isWide: true,
    isNarrow: false,
    isLow: false,
  },
};

const POSE_CONNECTIONS: Array<[number, number]> = [
  [11, 12], [11, 13], [13, 15],
  [12, 14], [14, 16],
  [11, 23], [12, 24], [23, 24],
  [23, 25], [25, 27],
  [24, 26], [26, 28],
];

function extractPose2DFeatures(
  landmarks: Array<{ x: number; y: number; visibility?: number }>,
): Pose2DFeatures | null {
  if (!landmarks || landmarks.length < 25) return null;
  const p11 = landmarks[11]; // Left shoulder
  const p12 = landmarks[12]; // Right shoulder
  const p13 = landmarks[13]; // Left elbow
  const p14 = landmarks[14]; // Right elbow
  const p15 = landmarks[15]; // Left wrist
  const p16 = landmarks[16]; // Right wrist

  const p17 = landmarks[17] ?? p15; // Left pinky
  const p19 = landmarks[19] ?? p15; // Left index
  const p21 = landmarks[21] ?? p15; // Left thumb

  const p18 = landmarks[18] ?? p16; // Right pinky
  const p20 = landmarks[20] ?? p16; // Right index
  const p22 = landmarks[22] ?? p16; // Right thumb

  const p23 = landmarks[23];
  const p24 = landmarks[24];

  if (!p11 || !p12 || !p13 || !p14 || !p15 || !p16 || !p23 || !p24) return null;

  // Screen space coordinates (accounting for mirrored video scale-x-[-1]):
  const screenShoulderMid = {
    x: (1 - p11.x + 1 - p12.x) / 2,
    y: (p11.y + p12.y) / 2,
  };
  const screenHipMid = {
    x: (1 - p23.x + 1 - p24.x) / 2,
    y: (p23.y + p24.y) / 2,
  };
  const shoulderWidth = Math.hypot((1 - p11.x) - (1 - p12.x), p11.y - p12.y);
  const torsoHeight = Math.hypot(screenShoulderMid.x - screenHipMid.x, screenShoulderMid.y - screenHipMid.y);
  // Robust body scale that works whether full body or chest-up is framed
  const bodyScale = Math.max(0.08, Math.max(torsoHeight, shoulderWidth * 1.35));

  const leftWristScreen = { x: 1 - p15.x, y: p15.y };
  const rightWristScreen = { x: 1 - p16.x, y: p16.y };

  // Averaged fingertip cluster for robust hand direction detection
  const leftTipY = (p17.y + p19.y + p21.y) / 3;
  const leftTipX = ((1 - p17.x) + (1 - p19.x) + (1 - p21.x)) / 3;
  const rightTipY = (p18.y + p20.y + p22.y) / 3;
  const rightTipX = ((1 - p18.x) + (1 - p20.x) + (1 - p22.x)) / 3;

  const leftHandDirY = (leftTipY - p15.y) / bodyScale;
  const rightHandDirY = (rightTipY - p16.y) / bodyScale;
  const handFacingY = (leftHandDirY + rightHandDirY) / 2;

  const leftWristRelX = (leftWristScreen.x - screenShoulderMid.x) / bodyScale;
  const rightWristRelX = (rightWristScreen.x - screenShoulderMid.x) / bodyScale;
  const armSpread = (Math.abs(leftWristRelX) + Math.abs(rightWristRelX)) / 2;

  const leftWristRelY = (p15.y - screenShoulderMid.y) / bodyScale;
  const rightWristRelY = (p16.y - screenShoulderMid.y) / bodyScale;
  const avgWristRelY = (leftWristRelY + rightWristRelY) / 2;

  const wristSpan = Math.hypot(leftWristScreen.x - rightWristScreen.x, p15.y - p16.y) / bodyScale;
  const handSpan = Math.hypot(leftTipX - rightTipX, leftTipY - rightTipY) / bodyScale;
  const wristCenterOffsetX = ((leftWristScreen.x + rightWristScreen.x) / 2 - screenShoulderMid.x) / bodyScale;

  const calc2DAngle = (a: { x: number; y: number }, b: { x: number; y: number }, c: { x: number; y: number }) => {
    const ba = { x: a.x - b.x, y: a.y - b.y };
    const bc = { x: c.x - b.x, y: c.y - b.y };
    const dot = ba.x * bc.x + ba.y * bc.y;
    const mag = Math.hypot(ba.x, ba.y) * Math.hypot(bc.x, bc.y);
    if (mag === 0) return 180;
    return (Math.acos(Math.max(-1, Math.min(1, dot / mag))) * 180) / Math.PI;
  };

  return {
    leftWristRelY,
    rightWristRelY,
    avgWristRelY,
    leftWristRelX,
    rightWristRelX,
    armSpread,
    wristSpan,
    handSpan,
    wristCenterOffsetX,
    leftHandDirY,
    rightHandDirY,
    handFacingY,
    leftElbowAngle: calc2DAngle(p11, p13, p15),
    rightElbowAngle: calc2DAngle(p12, p14, p16),
    leftShoulderAngle: calc2DAngle(p13, p11, p23),
    rightShoulderAngle: calc2DAngle(p14, p12, p24),
  };
}

// Strict directional comparison emphasizing hand span and hand vertical direction
function calculateStrict2DPoseDistance(f: Pose2DFeatures, targetPoseId: number): number {
  const t = POSE_2D_TEMPLATES[targetPoseId];
  if (!t) return 999;

  let score = 0;

  // 1. PRIMARY: Wide Arms (กางแขน) vs Narrow Arms (หุบแขน) vs Low (ห้อยแขน)
  const isUserWide = f.wristSpan >= 1.30 || f.armSpread >= 0.65;
  const isUserNarrow = f.wristSpan <= 0.95 && f.armSpread <= 0.50;
  const isUserLow = f.avgWristRelY >= 0.85;

  if (t.isWide && isUserNarrow) {
    score += 60.0; // Massive penalty: target is WIDE (Pose 3 or 4), but user has TUCKED / NARROW arms
  } else if (t.isNarrow && isUserWide) {
    score += 60.0; // Massive penalty: target is NARROW (Pose 1 or 2), but user is SPREADING WIDE
  } else if (t.isLow && !isUserLow) {
    score += 30.0;
  } else if (!t.isLow && isUserLow) {
    score += 30.0;
  }

  // 2. PRIMARY: Hand Direction (Facing UP vs Facing DOWN) - Decisive between Pose 3 and Pose 4
  if (targetPoseId === 3) {
    // Target is Pose 3 (กางแขน คว่ำมือ)
    if (f.handFacingY < -0.04) {
      score += 45.0; // Huge penalty: user is pointing UP (Pose 4) instead of DOWN (Pose 3)
    } else if (f.handFacingY > 0.06) {
      score -= 5.0; // Bonus for correct down orientation
    }
  } else if (targetPoseId === 4) {
    // Target is Pose 4 (กางแขน ตั้งมือขึ้น)
    if (f.handFacingY > 0.04) {
      score += 45.0; // Huge penalty: user is pointing DOWN (Pose 3) instead of UP (Pose 4)
    } else if (f.handFacingY < -0.06) {
      score -= 5.0; // Bonus for correct up orientation
    }
  }

  // 3. PRIMARY: Side Offset (Pose 2 vs others)
  if (targetPoseId === 2) {
    if (Math.abs(f.wristCenterOffsetX) < 0.35) {
      score += 40.0; // Penalty: user is centered instead of shifted to side
    } else {
      score -= 5.0;
    }
  } else {
    if (Math.abs(f.wristCenterOffsetX) > 0.55) {
      score += 30.0; // Penalty: user is shifted to side instead of centered
    }
  }

  // Continuous fine distance
  score += Math.abs(f.wristSpan - t.wristSpan) * 6.0;
  score += Math.abs(f.armSpread - t.armSpread) * 5.0;
  score += Math.abs(f.avgWristRelY - t.avgWristRelY) * 4.5;
  score += Math.abs(f.handFacingY - t.handFacingY) * 6.0;
  score += Math.abs(f.wristCenterOffsetX - t.wristCenterOffsetX) * 4.0;

  return score;
}

function createChoices(step: number, previousDistractor: number | null) {
  const correctId = step + 1;
  const available = POSES
    .map((pose) => pose.id)
    .filter((id) => id !== step && id !== correctId);
  const withoutRepeat = available.filter((id) => id !== previousDistractor);
  const pool = withoutRepeat.length > 0 ? withoutRepeat : available;
  const distractor = pool[Math.floor(Math.random() * pool.length)] ?? ((correctId + 1) % POSES.length);
  return {
    choices: Math.random() < 0.5 ? [correctId, distractor] : [distractor, correctId],
    distractor,
  };
}

export default function Chapter3SequenceMiniGame({
  onClose,
  onComplete,
}: Chapter3SequenceMiniGameProps) {
  const initialChoicesRef = useRef(createChoices(0, null));
  const [instructionsAcknowledged, setInstructionsAcknowledged] = useState(false);
  const [mode, setMode] = useState<GameMode | null>(null);
  const [currentPoseIndex, setCurrentPoseIndex] = useState(0);
  const [choices, setChoices] = useState<number[]>(initialChoicesRef.current.choices);
  const [drag, setDrag] = useState<DragState | null>(null);
  const [shakePoseId, setShakePoseId] = useState<number | null>(null);
  const [transitioning, setTransitioning] = useState(false);
  const [transitionBuffering, setTransitionBuffering] = useState(false);
  const [hasVideoFrame, setHasVideoFrame] = useState(false);
  const [videoUnavailable, setVideoUnavailable] = useState(false);
  const [playingFinale, setPlayingFinale] = useState(false);
  const [finished, setFinished] = useState(false);
  const [gameOver, setGameOver] = useState(false);
  const [failedReason, setFailedReason] = useState<'wrong_pose' | 'timeout' | null>(null);
  const [evaluatedPoseId, setEvaluatedPoseId] = useState<number | null>(null);
  const [cameraStatus, setCameraStatus] = useState<'idle' | 'loading' | 'ready' | 'error'>('idle');
  const [cameraError, setCameraError] = useState('');
  const [showSuccessBadge, setShowSuccessBadge] = useState(false);

  // 10-second timer state
  const [timeLeft, setTimeLeft] = useState<number>(STEP_TIMER_SECONDS);
  const [detectedChoiceId, setDetectedChoiceId] = useState<number | null>(null);
  const [hasDetectedBody, setHasDetectedBody] = useState(false);

  const fireworksRef = useRef<MiniGameFireworksRef | null>(null);
  const gameAreaRef = useRef<HTMLDivElement | null>(null);
  const dropZoneRef = useRef<HTMLDivElement | null>(null);
  const choiceRefs = useRef<Record<number, HTMLButtonElement | null>>({});
  const cameraVideoRef = useRef<HTMLVideoElement | null>(null);
  const skeletonCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const countdownAudioRef = useRef<HTMLAudioElement | null>(null);
  const transitionVideoRef = useRef<HTMLVideoElement | null>(null);
  const transitionMusicRef = useRef<HTMLAudioElement | null>(null);
  const transitionTargetRef = useRef<number | null>(null);
  const transitionFallbackRef = useRef<number | null>(null);
  const videoUnavailableRef = useRef(false);
  const videoHeldPoseRef = useRef<number | null>(null);
  const playingFinaleRef = useRef(false);
  const previousDistractorRef = useRef(initialChoicesRef.current.distractor);
  const completedRef = useRef(false);
  const dragRef = useRef<DragState | null>(null);
  const choicesRef = useRef(choices);
  const transitioningRef = useRef(transitioning);
  const currentPoseIndexRef = useRef(currentPoseIndex);
  const modeRef = useRef(mode);
  const finishedRef = useRef(finished);
  const gameOverRef = useRef(gameOver);
  const timeLeftRef = useRef(timeLeft);
  const recentFeaturesBufferRef = useRef<Pose2DFeatures[]>([]);

  const updateDrag = useCallback((next: DragState | null) => {
    dragRef.current = next;
    setDrag(next);
  }, []);

  useEffect(() => {
    choicesRef.current = choices;
  }, [choices]);

  useEffect(() => {
    transitioningRef.current = transitioning;
  }, [transitioning]);

  useEffect(() => {
    currentPoseIndexRef.current = currentPoseIndex;
  }, [currentPoseIndex]);

  useEffect(() => {
    modeRef.current = mode;
  }, [mode]);

  useEffect(() => {
    finishedRef.current = finished;
  }, [finished]);

  useEffect(() => {
    gameOverRef.current = gameOver;
  }, [gameOver]);

  useEffect(() => {
    timeLeftRef.current = timeLeft;
  }, [timeLeft]);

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

  useEffect(() => {
    const preloader = document.createElement('video');
    preloader.preload = 'auto';
    preloader.muted = true;
    preloader.playsInline = true;
    preloader.src = DANCE_SEQUENCE_VIDEO_URL;
    preloader.load();

    return () => {
      preloader.pause();
      preloader.removeAttribute('src');
      preloader.load();
    };
  }, []);

  const clearTransitionFallback = useCallback(() => {
    if (transitionFallbackRef.current !== null) {
      window.clearTimeout(transitionFallbackRef.current);
      transitionFallbackRef.current = null;
    }
  }, []);

  const completeGame = useCallback(() => {
    clearTransitionFallback();
    const video = transitionVideoRef.current;
    const music = transitionMusicRef.current;
    video?.pause();
    music?.pause();
    if (video?.readyState && video.readyState >= 1) {
      try {
        video.currentTime = Math.min(FINAL_CONTINUATION_END_SECONDS, video.duration || FINAL_CONTINUATION_END_SECONDS);
      } catch {
        // Ignored
      }
    }
    transitionTargetRef.current = null;
    videoHeldPoseRef.current = null;
    playingFinaleRef.current = false;
    transitioningRef.current = false;
    setPlayingFinale(false);
    setTransitioning(false);
    setTransitionBuffering(false);
    setFinished(true);

    // Trigger grand celebration fireworks
    fireworksRef.current?.triggerVictory();

    if (!completedRef.current) {
      completedRef.current = true;
      playWannaFeedback('complete');
      onComplete();
    }
  }, [clearTransitionFallback, onComplete]);

  const finishTransition = useCallback((targetId: number) => {
    if (transitionTargetRef.current !== targetId) return;
    clearTransitionFallback();
    const video = transitionVideoRef.current;
    transitionTargetRef.current = null;
    currentPoseIndexRef.current = targetId;
    setCurrentPoseIndex(targetId);
    setTransitionBuffering(false);
    setEvaluatedPoseId(null);
    setShowSuccessBadge(false);

    if (targetId === POSES.length - 1) {
      if (!video || videoUnavailableRef.current || video.readyState < 1) {
        completeGame();
        return;
      }

      playingFinaleRef.current = true;
      transitioningRef.current = true;
      setPlayingFinale(true);
      setTransitioning(true);
      const remainingSeconds = Math.max(0, FINAL_CONTINUATION_END_SECONDS - video.currentTime);
      transitionFallbackRef.current = window.setTimeout(
        completeGame,
        Math.max(4_000, (remainingSeconds + 2.5) * 1000),
      );
      return;
    }

    transitionMusicRef.current?.pause();
    if (video) {
      video.pause();
      videoHeldPoseRef.current = targetId;
    }
    setTransitioning(false);
    transitioningRef.current = false;

    const next = createChoices(targetId, previousDistractorRef.current);
    previousDistractorRef.current = next.distractor;
    choicesRef.current = next.choices;
    setChoices(next.choices);
    setTimeLeft(STEP_TIMER_SECONDS);
    recentFeaturesBufferRef.current = [];
    setDetectedChoiceId(null);
  }, [clearTransitionFallback, completeGame]);

  const scheduleUnavailableFinish = useCallback((targetId: number) => {
    clearTransitionFallback();
    transitionFallbackRef.current = window.setTimeout(() => finishTransition(targetId), 1450);
  }, [clearTransitionFallback, finishTransition]);

  useEffect(() => () => {
    clearTransitionFallback();
    transitionMusicRef.current?.pause();
  }, [clearTransitionFallback]);

  const startTransition = useCallback((targetId: number) => {
    const fromPose = POSES[currentPoseIndexRef.current];
    const targetPose = POSES[targetId];
    const video = transitionVideoRef.current;
    const canContinueFromHeldFrame = videoHeldPoseRef.current === fromPose.id;

    // Trigger subtle celebratory fireworks burst and sounds
    playSuccessChime();
    fireworksRef.current?.triggerBurst();
    setShowSuccessBadge(true);

    setTransitioning(true);
    transitioningRef.current = true;
    setTransitionBuffering(true);
    setHasVideoFrame(true);
    transitionTargetRef.current = targetId;

    if (!video || videoUnavailableRef.current) {
      scheduleUnavailableFinish(targetId);
      return;
    }

    let playbackStarted = false;
    const beginPlayback = () => {
      if (playbackStarted) return;
      if (transitionTargetRef.current !== targetId) return;
      try {
        const play = () => {
          if (playbackStarted || transitionTargetRef.current !== targetId) return;
          playbackStarted = true;
          videoHeldPoseRef.current = null;
          video.playbackRate = 1;
          video.muted = true;
          void video.play().then(() => {
            setTransitionBuffering(false);
            const music = transitionMusicRef.current;
            if (music) {
              try {
                music.currentTime = MUSIC_START_SECONDS + video.currentTime;
              } catch {
                // Audio seek catch
              }
              music.muted = false;
              music.volume = 0.72;
              void music.play().catch(() => {});
            }
          }).catch(() => {
            videoUnavailableRef.current = true;
            setVideoUnavailable(true);
            scheduleUnavailableFinish(targetId);
          });
        };

        if (
          !canContinueFromHeldFrame
          && Math.abs(video.currentTime - fromPose.time) > CONTINUOUS_PLAYBACK_DRIFT_SECONDS
        ) {
          const handleSeeked = () => play();
          video.addEventListener('seeked', handleSeeked, { once: true });
          video.currentTime = fromPose.time;
          if (!video.seeking) {
            video.removeEventListener('seeked', handleSeeked);
            play();
          }
          return;
        }

        play();
      } catch {
        videoUnavailableRef.current = true;
        setVideoUnavailable(true);
        scheduleUnavailableFinish(targetId);
      }
    };

    const beginWhenDecodedDataIsReady = () => {
      if (transitionTargetRef.current !== targetId) return;
      if (video.readyState >= HTMLMediaElement.HAVE_FUTURE_DATA) beginPlayback();
      else video.addEventListener('canplay', beginPlayback, { once: true });
    };

    if (video.readyState >= HTMLMediaElement.HAVE_METADATA) beginWhenDecodedDataIsReady();
    else video.addEventListener('loadedmetadata', beginWhenDecodedDataIsReady, { once: true });

    const maximumWaitMs = Math.max(4_000, (targetPose.time - fromPose.time + 2.5) * 1000);
    clearTransitionFallback();
    transitionFallbackRef.current = window.setTimeout(() => {
      if (transitionTargetRef.current === targetId) {
        videoUnavailableRef.current = true;
        setVideoUnavailable(true);
        finishTransition(targetId);
      }
    }, maximumWaitMs);
  }, [clearTransitionFallback, finishTransition, scheduleUnavailableFinish]);

  const triggerGameOver = useCallback((reason: 'wrong_pose' | 'timeout', chosenPoseId?: number) => {
    transitionMusicRef.current?.pause();
    transitionVideoRef.current?.pause();
    clearTransitionFallback();
    setFailedReason(reason);
    setEvaluatedPoseId(chosenPoseId ?? null);
    setShowSuccessBadge(false);
    setGameOver(true);
    playWannaFeedback('wrong');
  }, [clearTransitionFallback]);

  // Handle pointer drop or click choice evaluation
  const evaluateChoiceSelection = useCallback((poseId: number) => {
    if (transitioningRef.current || finished || gameOver) {
      updateDrag(null);
      return;
    }
    const correctPoseId = currentPoseIndexRef.current + 1;
    const isCorrect = poseId === correctPoseId;
    updateDrag(null);

    setEvaluatedPoseId(poseId);

    if (isCorrect) {
      playWannaFeedback('correct');
      startTransition(poseId);
    } else {
      setShakePoseId(poseId);
      window.setTimeout(() => setShakePoseId((c) => c === poseId ? null : c), 600);
      triggerGameOver('wrong_pose', poseId);
    }
  }, [finished, gameOver, startTransition, triggerGameOver, updateDrag]);

  // Evaluate the pose decision when the 10-second countdown expires
  const handleCountdownExpire = useCallback(() => {
    if (transitioningRef.current || finishedRef.current || gameOverRef.current) return;

    const currentChoices = choicesRef.current;
    const correctPoseId = currentPoseIndexRef.current + 1;
    const buffer = recentFeaturesBufferRef.current;

    if (buffer.length === 0) {
      triggerGameOver('timeout');
      return;
    }

    const avgF: Pose2DFeatures = {
      leftWristRelY: 0, rightWristRelY: 0, avgWristRelY: 0,
      leftWristRelX: 0, rightWristRelX: 0, armSpread: 0,
      wristSpan: 0, handSpan: 0, wristCenterOffsetX: 0,
      leftHandDirY: 0, rightHandDirY: 0, handFacingY: 0,
      leftElbowAngle: 0, rightElbowAngle: 0, leftShoulderAngle: 0, rightShoulderAngle: 0,
    };
    const len = buffer.length;
    buffer.forEach((item) => {
      (Object.keys(avgF) as Array<keyof Pose2DFeatures>).forEach((k) => {
        avgF[k] += item[k] / len;
      });
    });

    const d0 = calculateStrict2DPoseDistance(avgF, currentChoices[0]);
    const d1 = calculateStrict2DPoseDistance(avgF, currentChoices[1]);

    const chosenPoseId = d0 <= d1 ? currentChoices[0] : currentChoices[1];
    setEvaluatedPoseId(chosenPoseId);

    if (chosenPoseId === correctPoseId) {
      playWannaFeedback('correct');
      startTransition(chosenPoseId);
    } else {
      triggerGameOver('wrong_pose', chosenPoseId);
    }
  }, [startTransition, triggerGameOver]);

  // Step countdown timer effect with Clock Tick audio + Wanna voice count for 4, 3, 2, 1
  useEffect(() => {
    if (
      !instructionsAcknowledged
      || !mode
      || transitioning
      || finished
      || gameOver
      || (mode === 'body' && cameraStatus !== 'ready')
    ) {
      return undefined;
    }

    const timer = window.setInterval(() => {
      setTimeLeft((prev) => {
        const nextTime = prev <= 1 ? 0 : prev - 1;

        // Play subtle clock tick sound effect on each second
        if (mode === 'body') {
          playClockTick(nextTime <= 3);
        }

        // Play Wanna voice countdown for 4, 3, 2, 1
        if (mode === 'body' && nextTime >= 1 && nextTime <= 4) {
          if (countdownAudioRef.current) {
            countdownAudioRef.current.src = `/audio/wanna/countdown-${nextTime}.mp3`;
            countdownAudioRef.current.currentTime = 0;
            countdownAudioRef.current.volume = 1.0;
            void countdownAudioRef.current.play().catch(() => {});
          }
        }

        if (nextTime === 0) {
          window.clearInterval(timer);
          if (mode === 'body') {
            handleCountdownExpire();
          }
        }
        return nextTime;
      });
    }, 1000);

    return () => window.clearInterval(timer);
  }, [instructionsAcknowledged, mode, transitioning, finished, gameOver, cameraStatus, currentPoseIndex, handleCountdownExpire]);

  // Drag & drop handlers for pointer mode
  useEffect(() => {
    if (!drag || drag.source !== 'pointer') return undefined;
    const poseId = drag.poseId;
    const handleMove = (event: PointerEvent) => {
      updateDrag({ poseId, x: event.clientX, y: event.clientY, source: 'pointer' });
    };
    const handleUp = (event: PointerEvent) => {
      const target = dropZoneRef.current?.getBoundingClientRect();
      const insideTarget = Boolean(
        target
        && event.clientX >= target.left
        && event.clientX <= target.right
        && event.clientY >= target.top
        && event.clientY <= target.bottom,
      );
      if (insideTarget) {
        evaluateChoiceSelection(poseId);
      } else {
        updateDrag(null);
      }
    };
    const handleCancel = () => updateDrag(null);
    window.addEventListener('pointermove', handleMove, { passive: false });
    window.addEventListener('pointerup', handleUp, { once: true });
    window.addEventListener('pointercancel', handleCancel, { once: true });
    return () => {
      window.removeEventListener('pointermove', handleMove);
      window.removeEventListener('pointerup', handleUp);
      window.removeEventListener('pointercancel', handleCancel);
    };
  }, [drag?.poseId, drag?.source, evaluateChoiceSelection, updateDrag]);

  const startGame = (nextMode: GameMode) => {
    unlockWannaFeedbackAudio();
    unlockMiniGameAudioContext();
    clearTransitionFallback();
    if (transitionVideoRef.current) {
      transitionVideoRef.current.pause();
      if (transitionVideoRef.current.readyState >= 1) {
        try {
          transitionVideoRef.current.currentTime = 0;
        } catch {
          // Ignored
        }
      }
    }
    if (transitionMusicRef.current) {
      const music = transitionMusicRef.current;
      music.pause();
      music.muted = false;
      music.volume = 0;
      try {
        music.currentTime = MUSIC_START_SECONDS;
      } catch {
        // Ignored
      }
      void music.play().then(() => {
        if (transitionTargetRef.current === null) music.pause();
        music.volume = 0.72;
        try {
          music.currentTime = MUSIC_START_SECONDS;
        } catch {
          // Ignored
        }
      }).catch(() => {
        music.volume = 0.72;
      });
    }
    const initial = createChoices(0, null);
    previousDistractorRef.current = initial.distractor;
    currentPoseIndexRef.current = 0;
    choicesRef.current = initial.choices;
    transitioningRef.current = false;
    transitionTargetRef.current = null;
    videoHeldPoseRef.current = null;
    completedRef.current = false;
    playingFinaleRef.current = false;
    videoUnavailableRef.current = false;
    recentFeaturesBufferRef.current = [];
    setShowSuccessBadge(false);
    setMode(nextMode);
    setCurrentPoseIndex(0);
    setChoices(initial.choices);
    updateDrag(null);
    setTransitioning(false);
    setTransitionBuffering(false);
    setHasVideoFrame(false);
    setVideoUnavailable(false);
    setPlayingFinale(false);
    setFinished(false);
    setGameOver(false);
    setFailedReason(null);
    setEvaluatedPoseId(null);
    setShakePoseId(null);
    setTimeLeft(STEP_TIMER_SECONDS);
    setDetectedChoiceId(null);
    setHasDetectedBody(false);
  };

  const returnToModeSelection = () => {
    clearTransitionFallback();
    transitionTargetRef.current = null;
    videoHeldPoseRef.current = null;
    playingFinaleRef.current = false;
    transitioningRef.current = false;
    updateDrag(null);
    if (transitionVideoRef.current) transitionVideoRef.current.pause();
    transitionMusicRef.current?.pause();
    setTransitioning(false);
    setTransitionBuffering(false);
    setPlayingFinale(false);
    setGameOver(false);
    setFinished(false);
    setShowSuccessBadge(false);
    setMode(null);
  };

  // ── MediaPipe PoseLandmarker (Strict 2D Directional Matching) ──────────────────────
  useEffect(() => {
    if (mode !== 'body') {
      setCameraStatus('idle');
      return undefined;
    }

    let cancelled = false;
    let stream: MediaStream | null = null;
    let poseLandmarker: PoseLandmarker | null = null;
    let animationFrame = 0;
    let lastDetectionAt = 0;
    let lastVideoTime = -1;

    setCameraStatus('loading');
    setCameraError('');

    const detect = (now: number) => {
      if (cancelled) return;
      const video = cameraVideoRef.current;
      const canvas = skeletonCanvasRef.current;

      if (
        poseLandmarker
        && video
        && video.readyState >= 2
        && now - lastDetectionAt >= 75
        && video.currentTime !== lastVideoTime
      ) {
        lastDetectionAt = now;
        lastVideoTime = video.currentTime;

        try {
          const result = poseLandmarker.detectForVideo(video, now);
          const normLms = result.landmarks?.[0];

          // Draw skeleton on canvas overlay
          if (canvas && normLms && normLms.length >= 33) {
            if (canvas.width !== video.videoWidth || canvas.height !== video.videoHeight) {
              canvas.width = video.videoWidth || 640;
              canvas.height = video.videoHeight || 480;
            }
            const ctx = canvas.getContext('2d');
            if (ctx) {
              ctx.clearRect(0, 0, canvas.width, canvas.height);
              ctx.save();
              ctx.translate(canvas.width, 0);
              ctx.scale(-1, 1);

              // Draw bones with dynamic gold glow
              ctx.lineWidth = 4;
              ctx.strokeStyle = 'rgba(234, 179, 8, 0.7)';
              ctx.lineCap = 'round';
              ctx.shadowColor = '#eab308';
              ctx.shadowBlur = 8;
              POSE_CONNECTIONS.forEach(([i1, i2]) => {
                const p1 = normLms[i1];
                const p2 = normLms[i2];
                if (p1 && p2 && (p1.visibility ?? 1) > 0.35 && (p2.visibility ?? 1) > 0.35) {
                  ctx.beginPath();
                  ctx.moveTo(p1.x * canvas.width, p1.y * canvas.height);
                  ctx.lineTo(p2.x * canvas.width, p2.y * canvas.height);
                  ctx.stroke();
                }
              });

              // Draw joint dots
              [11, 12, 13, 14, 15, 16, 23, 24, 25, 26, 27, 28].forEach((idx) => {
                const p = normLms[idx];
                if (p && (p.visibility ?? 1) > 0.35) {
                  ctx.beginPath();
                  ctx.arc(p.x * canvas.width, p.y * canvas.height, 5, 0, Math.PI * 2);
                  ctx.fillStyle = '#ffffff';
                  ctx.shadowColor = '#eab308';
                  ctx.shadowBlur = 12;
                  ctx.fill();
                }
              });

              ctx.restore();
            }
          } else if (canvas) {
            const ctx = canvas.getContext('2d');
            ctx?.clearRect(0, 0, canvas.width, canvas.height);
          }

          if (normLms && normLms.length >= 33 && !transitioningRef.current) {
            setHasDetectedBody(true);
            const userFeatures = extractPose2DFeatures(normLms);

            if (userFeatures) {
              const buf = recentFeaturesBufferRef.current;
              buf.push(userFeatures);
              if (buf.length > 30) buf.shift();

              const currentChoices = choicesRef.current;
              if (currentChoices && currentChoices.length === 2) {
                const d0 = calculateStrict2DPoseDistance(userFeatures, currentChoices[0]);
                const d1 = calculateStrict2DPoseDistance(userFeatures, currentChoices[1]);
                setDetectedChoiceId(d0 <= d1 ? currentChoices[0] : currentChoices[1]);
              }
            }
          } else {
            setHasDetectedBody(false);
            setDetectedChoiceId(null);
          }
        } catch {
          // Frame glitch handling
        }
      }
      animationFrame = window.requestAnimationFrame(detect);
    };

    void (async () => {
      try {
        stream = await navigator.mediaDevices.getUserMedia({
          video: {
            facingMode: 'user',
            width: { ideal: 1280 },
            height: { ideal: 720 },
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
        try {
          poseLandmarker = await PoseLandmarker.createFromOptions(vision, {
            baseOptions: {
              modelAssetPath:
                '/vision/pose_landmarker_lite.task',
              delegate: 'GPU',
            },
            runningMode: 'VIDEO',
            numPoses: 1,
            minPoseDetectionConfidence: 0.3,
            minPosePresenceConfidence: 0.3,
            minTrackingConfidence: 0.3,
          });
        } catch {
          poseLandmarker = await PoseLandmarker.createFromOptions(vision, {
            baseOptions: {
              modelAssetPath:
                '/vision/pose_landmarker_lite.task',
              delegate: 'CPU',
            },
            runningMode: 'VIDEO',
            numPoses: 1,
            minPoseDetectionConfidence: 0.3,
            minPosePresenceConfidence: 0.3,
            minTrackingConfidence: 0.3,
          });
        }
        if (cancelled) {
          poseLandmarker.close();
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
      stream?.getTracks().forEach((track) => track.stop());
      if (cameraVideoRef.current) cameraVideoRef.current.srcObject = null;
      updateDrag(null);
    };
  }, [mode, updateDrag]);

  const currentPose = POSES[currentPoseIndex];
  const draggedPose = drag ? POSES[drag.poseId] : null;
  const progress = Math.round((currentPoseIndex / (POSES.length - 1)) * 100);
  const correctChoiceId = currentPoseIndex + 1;

  return (
    <div className="fixed inset-0 z-[300] overflow-hidden bg-neutral-950 text-white">
      {/* Dynamic Particle Fireworks Canvas */}
      <MiniGameFireworks ref={fireworksRef} />

      {mode !== 'body' && <ThemeBackdrop theme="mixed" dim="soft" />}
      <header className="absolute inset-x-0 top-0 z-40 flex items-center justify-between border-b border-white/10 bg-neutral-950/90 px-4 py-3 backdrop-blur-xl sm:px-6">
        <div className="min-w-0">
          <p className="text-xs font-bold uppercase tracking-[0.22em] text-wanna-gold">มินิเกมบทที่ 3</p>
          <h1 className="truncate font-formal text-lg font-bold sm:text-2xl">มินิเกม "เรียงงงๆ จงถูกต้อง!"</h1>
        </div>
        <button
          type="button"
          onClick={onClose}
          aria-label="ปิดมินิเกม"
          className="ml-3 grid h-11 w-11 shrink-0 place-items-center rounded-full border border-white/15 bg-white/5 transition hover:bg-white/10"
        >
          <X className="h-5 w-5" />
        </button>
      </header>
      <audio ref={transitionMusicRef} src={MUSIC_URL} preload="auto" className="hidden" />
      <audio ref={countdownAudioRef} preload="auto" className="hidden" />

      {!instructionsAcknowledged ? (
        <main className="relative z-10 flex h-screen items-start justify-center overflow-y-auto px-4 pb-[max(2rem,env(safe-area-inset-bottom))] pt-24 sm:items-center sm:px-6">
          <motion.section
            initial={{ opacity: 0, y: 18 }}
            animate={{ opacity: 1, y: 0 }}
            className="w-full max-w-4xl overflow-hidden rounded-3xl border border-wanna-gold/25 bg-neutral-900/92 shadow-2xl"
          >
            <div className="grid items-center gap-2 md:grid-cols-[minmax(230px,0.8fr)_minmax(0,1.35fr)]">
              <div className="relative mx-auto flex h-[250px] w-full max-w-[320px] items-end justify-center overflow-hidden md:h-[470px] md:max-w-none">
                <div className="absolute inset-8 rounded-full bg-wanna-gold/15 blur-3xl" />
                <img
                  src={WANNA_INSTRUCTION_IMAGE}
                  alt="น้องวันนาอธิบายวิธีเล่น"
                  className="relative z-10 h-full w-full object-contain object-bottom drop-shadow-2xl"
                />
              </div>

              <div className="p-5 pt-1 sm:p-8 md:pl-2">
                <p className="text-sm font-bold uppercase tracking-[0.2em] text-wanna-gold">ก่อนเริ่มเล่น</p>
                <h2 className="mt-2 font-formal text-2xl font-bold sm:text-3xl">มาช่วยกันเรียงท่ารำให้ถูกต้องนะคะ</h2>
                <p className="mt-3 text-sm leading-6 text-neutral-300 sm:text-base sm:leading-7">
                  สังเกตท่ารำบนหน้าจอ แล้วเลือกท่ารำถัดไปที่ถูกต้อง เมื่อเลือกถูก วิดีโอจะรำต่อไปยังท่านั้นจนจบเพลงค่ะ
                </p>

                <div className="mt-5 grid gap-3 sm:grid-cols-2">
                  <div className="rounded-2xl border border-emerald-300/20 bg-emerald-950/35 p-4">
                    <Camera className="h-6 w-6 text-emerald-300" />
                    <h3 className="mt-2 font-bold text-emerald-100">เล่นโดยใช้ร่างกาย</h3>
                    <p className="mt-1 text-sm leading-6 text-emerald-100/70">
                      เปิดกล้อง ทำท่ารำและหันตามทิศทางในภาพของช้อยส์ที่ต้องการเลือกภายใน 10 วินาที ระบบ AI จะตรวจจับและตัดสินท่าที่คล้ายที่สุดอัตโนมัติ
                    </p>
                  </div>
                  <div className="rounded-2xl border border-sky-300/20 bg-sky-950/35 p-4">
                    <MousePointer2 className="h-6 w-6 text-sky-300" />
                    <h3 className="mt-2 font-bold text-sky-100">เล่นโดยไม่ใช้ร่างกาย</h3>
                    <p className="mt-1 text-sm leading-6 text-sky-100/70">
                      ใช้เมาส์คลิกหรือแตะลากภาพตัวเลือกมาวางบนภาพตรงกลางได้ทันที โดยไม่ต้องเปิดกล้อง
                    </p>
                  </div>
                </div>

                <div className="mt-4 flex items-start gap-3 rounded-2xl border border-white/10 bg-black/30 p-4 text-sm leading-6 text-neutral-300">
                  <Timer className="mt-0.5 h-5 w-5 shrink-0 text-wanna-gold" />
                  <p>หากเลือกท่าถูกต้องจะไปยังด่านถัดไป แต่ถ้าเลือกผิดจะจบด่านพร้อมปุ่มลองอีกครั้งค่ะ</p>
                </div>

                <button
                  type="button"
                  onClick={() => {
                    unlockWannaFeedbackAudio();
                    unlockMiniGameAudioContext();
                    setInstructionsAcknowledged(true);
                  }}
                  className="mt-6 inline-flex h-12 w-full items-center justify-center gap-2 rounded-xl bg-wanna-gold px-6 font-bold text-neutral-950 transition hover:bg-wanna-gold-hover"
                >
                  เข้าใจแล้ว เริ่มเลย!
                </button>
              </div>
            </div>
          </motion.section>
        </main>
      ) : !mode ? (
        <main className="relative z-10 flex h-screen items-start justify-center overflow-y-auto px-4 pb-[max(2rem,env(safe-area-inset-bottom))] pt-24 sm:items-center sm:px-6">
          <motion.section
            initial={{ opacity: 0, y: 18 }}
            animate={{ opacity: 1, y: 0 }}
            className="w-full max-w-4xl rounded-3xl border border-wanna-gold/20 bg-neutral-900/90 p-5 shadow-2xl sm:p-8"
          >
            <div className="mx-auto mb-7 max-w-2xl text-center">
              <div className="mx-auto mb-4 grid h-16 w-16 place-items-center rounded-2xl bg-wanna-gold/15 text-wanna-gold">
                <Sparkles className="h-8 w-8" />
              </div>
              <h2 className="font-formal text-2xl font-bold sm:text-3xl">เลือกวิธีเล่น</h2>
              <p className="mt-2 text-sm leading-6 text-neutral-300 sm:text-base">
                ทบทวนลำดับท่ารำเพลงดวงจันทร์ขวัญฟ้า เลือกวิธีที่คุณสะดวกเพื่อเริ่มเล่น
              </p>
            </div>

            <div className="grid gap-4 md:grid-cols-2">
              <button
                type="button"
                onClick={() => startGame('body')}
                className="group rounded-3xl border-2 border-emerald-400/25 bg-emerald-950/35 p-6 text-left transition hover:-translate-y-1 hover:border-emerald-300/70 hover:bg-emerald-950/55"
              >
                <span className="mb-5 grid h-16 w-16 place-items-center rounded-2xl bg-emerald-400/15 text-emerald-300 transition group-hover:scale-105">
                  <Camera className="h-8 w-8" />
                </span>
                <span className="block font-formal text-xl font-bold text-emerald-100 sm:text-2xl">เล่นโดยใช้ร่างกาย</span>
                <span className="mt-2 block text-sm leading-6 text-emerald-100/70">
                  เปิดกล้อง ทำท่ารำและหันตามทิศทางในภาพให้ตรงกับช้อยส์ภายใน 10 วินาที AI จะตัดสินทันที
                </span>
              </button>

              <button
                type="button"
                onClick={() => startGame('pointer')}
                className="group rounded-3xl border-2 border-sky-400/25 bg-sky-950/35 p-6 text-left transition hover:-translate-y-1 hover:border-sky-300/70 hover:bg-sky-950/55"
              >
                <span className="mb-5 grid h-16 w-16 place-items-center rounded-2xl bg-sky-400/15 text-sky-300 transition group-hover:scale-105">
                  <MousePointer2 className="h-8 w-8" />
                </span>
                <span className="block font-formal text-xl font-bold text-sky-100 sm:text-2xl">เล่นโดยไม่ใช้ร่างกาย</span>
                <span className="mt-2 block text-sm leading-6 text-sky-100/70">
                  คลิกหรือลากภาพตัวเลือกมาวางตรงกลางได้ทันที โดยไม่ต้องเปิดกล้อง
                </span>
              </button>
            </div>
          </motion.section>
        </main>
      ) : (
        <main
          ref={gameAreaRef}
          className="relative z-10 h-screen w-screen overflow-hidden pb-4 pt-[74px] sm:pt-[82px]"
          onContextMenu={(event) => event.preventDefault()}
        >
          {mode === 'body' ? (
            <>
              <video
                ref={cameraVideoRef}
                muted
                playsInline
                className="absolute inset-0 h-full w-full scale-x-[-1] object-cover"
              />
              <canvas
                ref={skeletonCanvasRef}
                className="pointer-events-none absolute inset-0 h-full w-full object-cover"
              />
              <div className="absolute inset-0 bg-gradient-to-b from-black/35 via-transparent to-black/60" />
            </>
          ) : (
            <div className="absolute inset-0 bg-[radial-gradient(circle_at_50%_35%,rgba(180,137,43,0.2),transparent_42%)] bg-black/20" />
          )}

          {/* Top Progress & HUD */}
          <div className="absolute left-3 right-3 top-[84px] z-20 sm:left-6 sm:right-6 sm:top-[94px]">
            <div className="mx-auto flex max-w-3xl items-center gap-3 rounded-2xl border border-white/15 bg-black/65 px-3 py-2 backdrop-blur-md sm:px-5">
              <div className="min-w-0 flex-1">
                <div className="mb-1 flex items-center justify-between gap-3 text-xs font-bold sm:text-sm">
                  <span>ลำดับ {Math.min(currentPoseIndex + 1, POSES.length)} / {POSES.length}</span>
                  <span className="text-wanna-gold">{progress}%</span>
                </div>
                <div className="h-2 overflow-hidden rounded-full bg-white/10">
                  <motion.div className="h-full rounded-full bg-wanna-gold" animate={{ width: `${progress}%` }} />
                </div>
              </div>
              <button
                type="button"
                onClick={returnToModeSelection}
                className="shrink-0 rounded-xl border border-white/15 px-3 py-2 text-xs font-bold text-neutral-200 transition hover:bg-white/10"
              >
                เปลี่ยนวิธีเล่น
              </button>
            </div>
          </div>

          {/* Camera Loading / Error Banner */}
          {mode === 'body' && cameraStatus !== 'ready' && (
            <div className="absolute left-1/2 top-[155px] z-30 w-[min(92vw,480px)] -translate-x-1/2 rounded-2xl border border-white/15 bg-black/80 p-4 text-center backdrop-blur-xl">
              {cameraStatus === 'error' ? (
                <>
                  <p className="font-bold text-rose-300">เปิดกล้องหรือระบบตรวจจับท่าไม่สำเร็จ</p>
                  <p className="mt-1 text-sm text-neutral-300">{cameraError || 'กรุณาอนุญาตการใช้กล้อง แล้วลองอีกครั้ง'}</p>
                  <button
                    type="button"
                    onClick={() => startGame('pointer')}
                    className="mt-3 rounded-xl bg-wanna-gold px-4 py-2 text-sm font-bold text-neutral-950"
                  >
                    เล่นโดยไม่ใช้ร่างกายแทน
                  </button>
                </>
              ) : (
                <div className="flex items-center justify-center gap-3 text-sm font-bold text-neutral-200">
                  <Loader2 className="h-5 w-5 animate-spin text-wanna-gold" />
                  กำลังเปิดกล้องและเตรียมระบบตรวจจับท่าทาง…
                </div>
              )}
            </div>
          )}

          {/* 10-Second Timer Card and Hint Banner */}
          {!transitioning && !finished && !gameOver && (
            <div className="absolute left-1/2 top-[142px] z-20 flex -translate-x-1/2 flex-col items-center gap-2 sm:top-[152px]">
              {mode === 'body' && (
                <motion.div
                  key={timeLeft}
                  initial={{ scale: 1.15 }}
                  animate={{ scale: 1 }}
                  className={`flex items-center gap-2.5 rounded-full border-2 px-5 py-2 text-sm font-black shadow-2xl backdrop-blur-md transition-colors ${
                    timeLeft <= 4
                      ? 'border-rose-400 bg-rose-950/90 text-rose-200 animate-pulse ring-4 ring-rose-500/30'
                      : timeLeft <= 6
                      ? 'border-amber-400 bg-amber-950/90 text-amber-200'
                      : 'border-wanna-gold/70 bg-black/75 text-wanna-gold'
                  }`}
                >
                  <Timer className={`h-5 w-5 ${timeLeft <= 4 ? 'text-rose-400' : 'text-wanna-gold'}`} />
                  <span>เหลือเวลาทำท่า: {timeLeft} วินาที</span>
                </motion.div>
              )}

              <div className="rounded-full border border-white/15 bg-black/60 px-4 py-1.5 text-center text-xs font-bold text-neutral-200 backdrop-blur sm:text-sm">
                {mode === 'body'
                  ? hasDetectedBody
                    ? 'กำลังตรวจจับท่าของคุณ… ทำท่าและหันตามภาพให้ชัดเจน'
                    : 'ขยับตัวให้อยู่ในกรอบกล้อง แล้วทำท่ารำตามภาพช้อยส์ที่ต้องการเลือก'
                  : 'คลิกหรือลากภาพท่าถัดไปมาวางตรงกลาง'}
              </div>
            </div>
          )}

          {/* Floating Correct Answer Banner with Sparkles */}
          <AnimatePresence>
            {showSuccessBadge && (
              <motion.div
                initial={{ opacity: 0, y: 15, scale: 0.8 }}
                animate={{ opacity: 1, y: -20, scale: 1.15 }}
                exit={{ opacity: 0, y: -40, scale: 0.9 }}
                transition={{ type: 'spring', stiffness: 350, damping: 20 }}
                className="absolute left-1/2 top-[210px] z-40 -translate-x-1/2 rounded-2xl border-2 border-emerald-400 bg-emerald-950/95 px-6 py-2.5 shadow-[0_10px_35px_rgba(16,185,129,0.5)] backdrop-blur-md"
              >
                <div className="flex items-center gap-2 text-base font-black text-emerald-200 sm:text-lg">
                  <CheckCircle2 className="h-6 w-6 text-emerald-400" />
                  <span>ถูกต้อง! ยอดเยี่ยมมาก</span>
                  <Sparkles className="h-5 w-5 text-emerald-300" />
                </div>
              </motion.div>
            )}
          </AnimatePresence>

          {/* Playing Transition Banner */}
          {transitioning && (
            <div className="absolute left-1/2 top-[152px] z-20 -translate-x-1/2 rounded-full border border-wanna-gold/50 bg-black/75 px-5 py-2 text-center text-xs font-bold text-wanna-gold backdrop-blur sm:text-sm">
              <div className="flex items-center gap-2">
                <Loader2 className="h-4 w-4 animate-spin" />
                {playingFinale ? 'เรียงครบแล้ว กำลังชมท่ารำต่อเนื่องจนจบเพลง…' : 'ถูกต้องค่ะ! กำลังเปลี่ยนไปยังท่าถัดไป…'}
              </div>
            </div>
          )}

          {/* Choices on Left & Right */}
          <div className="absolute inset-x-2 top-1/2 z-20 flex -translate-y-1/2 items-center justify-between gap-2 sm:inset-x-6">
            {choices.map((poseId, index) => {
              const pose = POSES[poseId];
              const isDragged = drag?.poseId === poseId;
              const isDetected = mode === 'body' && detectedChoiceId === poseId;
              const isEvaluated = evaluatedPoseId === poseId;

              return (
                <motion.button
                  key={`${currentPoseIndex}-${poseId}`}
                  ref={(element) => { choiceRefs.current[poseId] = element; }}
                  type="button"
                  disabled={transitioning || finished || gameOver || (mode === 'body' && cameraStatus !== 'ready')}
                  onClick={mode === 'pointer' ? () => evaluateChoiceSelection(poseId) : undefined}
                  onPointerDown={mode === 'pointer' ? (event) => {
                    if (transitioningRef.current || gameOver) return;
                    event.preventDefault();
                    updateDrag({ poseId, x: event.clientX, y: event.clientY, source: 'pointer' });
                  } : undefined}
                  initial={{ opacity: 0, x: index === 0 ? -35 : 35 }}
                  animate={shakePoseId === poseId
                    ? { opacity: 1, x: [0, -15, 13, -10, 7, 0], scale: [1, 0.96, 1] }
                    : {
                        opacity: isDragged ? 0.25 : 1,
                        x: 0,
                        scale: isDetected ? 1.05 : 1,
                      }}
                  transition={{ duration: shakePoseId === poseId ? 0.48 : 0.25 }}
                  className={`group relative w-[27vw] max-w-[200px] touch-none overflow-hidden rounded-2xl border-2 p-1.5 shadow-2xl backdrop-blur transition-all disabled:cursor-not-allowed sm:w-[20vw] sm:max-w-[240px] sm:p-2 ${
                    isEvaluated && gameOver
                      ? 'border-rose-500 bg-rose-950/80 ring-4 ring-rose-500/50'
                      : isEvaluated && transitioning
                      ? 'border-emerald-400 bg-emerald-950/80 ring-4 ring-emerald-400/50'
                      : isDetected
                      ? 'border-wanna-gold bg-wanna-gold/15 ring-4 ring-wanna-gold/50 shadow-[0_0_30px_rgba(234,179,8,0.4)]'
                      : 'border-white/30 bg-black/75 hover:border-wanna-gold'
                  }`}
                  aria-label={`ตัวเลือก ${index + 1}: ${pose.label}`}
                >
                  {/* Real-time selection badge (No percentages, only indicating active selection) */}
                  {mode === 'body' && isDetected && (
                    <div className="absolute left-2 right-2 top-2 z-10 rounded-lg bg-wanna-gold px-2.5 py-1 text-center text-xs font-black text-neutral-950 shadow-md animate-pulse">
                      กำลังเลือกท่านี้
                    </div>
                  )}

                  <span className="relative block aspect-[9/16] max-h-[41vh] overflow-hidden rounded-xl bg-neutral-800">
                    <img src={pose.image} alt={pose.label} draggable={false} className="h-full w-full select-none object-cover" />
                    <span className="absolute inset-x-0 bottom-0 bg-gradient-to-t from-black via-black/70 to-transparent px-2 pb-2 pt-8 text-center text-xs font-bold sm:text-sm">
                      ตัวเลือก {index + 1}
                    </span>
                  </span>
                </motion.button>
              );
            })}
          </div>

          {/* Center Target & Sequence Video */}
          <motion.div
            ref={dropZoneRef}
            animate={transitioning ? { scale: [1, 1.025, 1] } : { scale: 1 }}
            transition={transitioning ? { repeat: Infinity, duration: 1.8 } : undefined}
            className={`absolute left-1/2 z-10 -translate-x-1/2 overflow-hidden rounded-2xl border-4 bg-neutral-900 shadow-[0_18px_55px_rgba(0,0,0,0.65)] ${
              mode === 'body'
                ? 'bottom-4 h-[29vh] max-h-[300px] min-h-[180px] w-[min(29vw,190px)] border-emerald-300/80 sm:bottom-6 sm:w-[min(20vw,220px)]'
                : 'top-1/2 h-[48vh] max-h-[520px] min-h-[260px] w-[min(36vw,290px)] -translate-y-1/2 border-wanna-gold/80'
            }`}
          >
            <video
              ref={transitionVideoRef}
              src={DANCE_SEQUENCE_VIDEO_URL}
              poster={POSES[0].image}
              muted
              playsInline
              preload="auto"
              onPlaying={(event) => {
                setTransitionBuffering(false);
                const music = transitionMusicRef.current;
                if (music && (transitionTargetRef.current !== null || playingFinaleRef.current)) {
                  const wantedTime = MUSIC_START_SECONDS + event.currentTarget.currentTime;
                  try {
                    if (Math.abs(music.currentTime - wantedTime) > 0.12) music.currentTime = wantedTime;
                  } catch {
                    // Audio sync catch
                  }
                  music.muted = false;
                  music.volume = 0.72;
                  void music.play().catch(() => {});
                }
              }}
              onWaiting={() => {
                if (transitioning) {
                  transitionMusicRef.current?.pause();
                  setTransitionBuffering(true);
                }
              }}
              onTimeUpdate={(event) => {
                if (
                  playingFinaleRef.current
                  && event.currentTarget.currentTime >= FINAL_CONTINUATION_END_SECONDS - 0.06
                ) {
                  completeGame();
                  return;
                }
                const targetId = transitionTargetRef.current;
                if (targetId !== null && event.currentTarget.currentTime >= POSES[targetId].time - 0.06) {
                  finishTransition(targetId);
                }
              }}
              onEnded={() => {
                if (playingFinaleRef.current) {
                  completeGame();
                  return;
                }
                const targetId = transitionTargetRef.current;
                if (targetId !== null) finishTransition(targetId);
              }}
              onError={() => {
                videoUnavailableRef.current = true;
                setVideoUnavailable(true);
                if (playingFinaleRef.current) {
                  completeGame();
                  return;
                }
                const targetId = transitionTargetRef.current;
                if (targetId !== null) scheduleUnavailableFinish(targetId);
              }}
              className={`absolute inset-0 h-full w-full object-cover transition-opacity ${hasVideoFrame && !videoUnavailable ? 'opacity-100' : 'opacity-0'}`}
            />
            {(!hasVideoFrame || videoUnavailable) && (
              <img
                src={currentPose.image}
                alt={currentPose.label}
                className="absolute inset-0 h-full w-full object-cover"
              />
            )}
            <div className="pointer-events-none absolute inset-0 ring-1 ring-inset ring-white/10" />
            <div className="absolute inset-x-0 bottom-0 bg-gradient-to-t from-black via-black/75 to-transparent px-2 pb-2 pt-10 text-center">
              <div className="flex items-center justify-center gap-1.5 text-xs font-bold text-white sm:text-sm">
                {transitioning ? <Loader2 className="h-4 w-4 animate-spin text-wanna-gold" /> : <Move className="h-4 w-4 text-wanna-gold" />}
                {playingFinale ? 'กำลังชมท่ารำต่อเนื่อง' : transitioning ? 'กำลังเปลี่ยนท่า' : 'ท่าปัจจุบัน'}
              </div>
            </div>
            {transitionBuffering && (
              <div className="absolute inset-0 grid place-items-center bg-black/45">
                <Loader2 className="h-9 w-9 animate-spin text-wanna-gold" />
              </div>
            )}
          </motion.div>

          {/* Pointer Drag Overlay */}
          <AnimatePresence>
            {draggedPose && (
              <motion.div
                key={`${draggedPose.id}-${drag?.source}`}
                initial={{ opacity: 0, scale: 0.72 }}
                animate={{ opacity: 0.92, scale: 1 }}
                exit={{ opacity: 0, scale: 0.7 }}
                className="pointer-events-none fixed z-40 h-36 w-24 -translate-x-1/2 -translate-y-1/2 overflow-hidden rounded-xl border-2 border-wanna-gold bg-black shadow-2xl sm:h-44 sm:w-28"
                style={{ left: drag?.x, top: drag?.y }}
              >
                <img src={draggedPose.image} alt="" className="h-full w-full object-cover" />
              </motion.div>
            )}
          </AnimatePresence>

          {/* Victory Modal (Passed All Poses) */}
          <AnimatePresence>
            {finished && (
              <motion.div
                initial={{ opacity: 0 }}
                animate={{ opacity: 1 }}
                className="absolute inset-0 z-[60] flex items-center justify-center bg-black/80 p-4 backdrop-blur-md"
              >
                <motion.div
                  initial={{ scale: 0.82, y: 22 }}
                  animate={{ scale: 1, y: 0 }}
                  className="w-full max-w-lg rounded-3xl border border-wanna-gold/35 bg-neutral-900 p-6 text-center shadow-2xl sm:p-8"
                >
                  <div className="mx-auto grid h-20 w-20 place-items-center rounded-full bg-wanna-gold/15 text-wanna-gold">
                    <Trophy className="h-10 w-10" />
                  </div>
                  <CheckCircle2 className="mx-auto mt-5 h-8 w-8 text-emerald-400" />
                  <h2 className="mt-3 font-formal text-3xl font-bold text-wanna-gold">เรียงท่าครบแล้ว!</h2>
                  <p className="mt-3 leading-7 text-neutral-300">
                    คุณสังเกตและเรียงลำดับท่ารำได้ครบทุกท่า ระบบบันทึกผลมินิเกมเรียบร้อยแล้วค่ะ
                  </p>
                  <button
                    type="button"
                    onClick={onClose}
                    className="mt-6 inline-flex h-12 w-full items-center justify-center gap-2 rounded-xl bg-wanna-gold px-6 font-bold text-neutral-950 transition hover:bg-wanna-gold-hover"
                  >
                    กลับสู่หน้าหลัก
                  </button>
                </motion.div>
              </motion.div>
            )}
          </AnimatePresence>

          {/* Game Over / Wrong Pose Modal */}
          <AnimatePresence>
            {gameOver && (
              <motion.div
                initial={{ opacity: 0 }}
                animate={{ opacity: 1 }}
                className="absolute inset-0 z-[60] flex items-center justify-center bg-black/85 p-4 backdrop-blur-md"
              >
                <motion.div
                  initial={{ scale: 0.82, y: 22 }}
                  animate={{ scale: 1, y: 0 }}
                  className="w-full max-w-md rounded-3xl border border-rose-500/35 bg-neutral-900 p-6 text-center shadow-2xl sm:p-8"
                >
                  <div className="mx-auto grid h-20 w-20 place-items-center rounded-full bg-rose-500/15 text-rose-400">
                    <AlertCircle className="h-10 w-10" />
                  </div>
                  <h2 className="mt-4 font-formal text-2xl font-bold text-rose-300 sm:text-3xl">ยังไม่ถูกต้องนะคะ!</h2>
                  <p className="mt-2 text-sm leading-6 text-neutral-300">
                    {failedReason === 'timeout'
                      ? 'หมดเวลา 10 วินาที และไม่สามารถตรวจจับท่ารำที่ชัดเจนได้'
                      : 'ท่าที่คุณทำยังไม่ตรงกับลำดับถัดไปของเพลงดวงจันทร์ขวัญฟ้า'}
                  </p>

                  <div className="my-4 rounded-2xl border border-white/10 bg-black/40 p-3 text-xs text-neutral-400">
                    ท่าที่ถูกต้องคือ <strong className="text-emerald-300">"{POSES[correctChoiceId]?.label}"</strong>
                  </div>

                  <div className="mt-6 flex flex-col gap-3 sm:flex-row">
                    <button
                      type="button"
                      onClick={() => startGame(mode)}
                      className="inline-flex h-12 flex-1 items-center justify-center gap-2 rounded-xl bg-wanna-gold px-4 text-sm font-bold text-neutral-950 transition hover:bg-wanna-gold-hover"
                    >
                      <RotateCcw className="h-4 w-4" /> ลองอีกครั้ง!
                    </button>
                    <button
                      type="button"
                      onClick={onClose}
                      className="inline-flex h-12 flex-1 items-center justify-center gap-2 rounded-xl border border-white/20 bg-white/5 px-4 text-sm font-bold text-white transition hover:bg-white/10"
                    >
                      กลับไปยังหน้าหลัก
                    </button>
                  </div>
                </motion.div>
              </motion.div>
            )}
          </AnimatePresence>

          {/* Restart Button in bottom corner */}
          {!finished && !gameOver && (
            <button
              type="button"
              onClick={() => startGame(mode)}
              className="absolute bottom-3 left-3 z-30 grid h-11 w-11 place-items-center rounded-full border border-white/15 bg-black/65 text-white backdrop-blur transition hover:bg-black/85 sm:bottom-5 sm:left-5"
              aria-label="เริ่มมินิเกมใหม่"
              title="เริ่มมินิเกมใหม่"
            >
              <RotateCcw className="h-5 w-5" />
            </button>
          )}
        </main>
      )}
    </div>
  );
}
