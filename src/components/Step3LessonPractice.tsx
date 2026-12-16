import { hasVision, predictionPath } from '../lib/study';
import { useState, useEffect, useRef, useCallback } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import {
  X, AlertCircle, Award,
  Camera, Sparkles, ChevronRight
} from 'lucide-react';
import {
  PoseLandmarker, HandLandmarker, FilesetResolver,
} from '@mediapipe/tasks-vision';
import type { CustomPose } from '../types/customPose';
import { evaluateCustomPoseFrameSync } from '../utils/customPoseInference';
import {
  getJibGeometryTargets,
  buildJibFeedback,
  checkJibPosePerfect,
  requiresSideProfile,
  isJibLevelOnlyHandTarget,
  type BackJibPositionStatus,
  type SideProfile,
} from '../utils/jibPoseLogic';
import { getPoseModelName } from '../utils/poseModelNames';
import {
  COUNTDOWN_VOICE_PROMPTS,
  VOICE_PROMPT_LIST,
  VOICE_PROMPTS,
  type VoicePrompt,
} from '../data/voicePrompts';
import ThemeBackdrop, { type LessonTheme } from './ThemeBackdrop';
import { playWannaFeedback } from '../services/wannaFeedbackService';

const AI_API_BASE_URL = predictionPath;
const AI_API_URL = AI_API_BASE_URL ? `${AI_API_BASE_URL}/predict` : '';
const refImageProp = '/refphoto/upjib.png';
const RIGHT_HAND_BACK_MORE_PROMPT: VoicePrompt = {
  id: 'right-hand-back-more',
  text: 'เบี่ยงแขนและมือขวาไปด้านหลังอีกเล็กน้อยค่ะ',
  // There is no matching recorded line yet. Keep the precise visual cue
  // instead of pairing it with an unrelated "move outward" recording.
  src: '',
};
const LEFT_HAND_BACK_MORE_PROMPT: VoicePrompt = {
  id: 'left-hand-back-more',
  text: 'เบี่ยงแขนและมือซ้ายไปด้านหลังอีกเล็กน้อยค่ะ',
  src: '',
};

const ELBOW_TOL    = 8;     // degrees
const HAND_TOL     = 0.08;  // normalized units
const PASS_SECONDS = 5;

interface TargetState {
  rx: number; ry: number;
  lx: number; ly: number;
  elbow_r: number; elbow_l: number;
}

function getGeometryTargets(targetPose: number, poseLms: { x: number; y: number }[]): TargetState {
  const rSh = poseLms[12] ?? { x: 0.35, y: 0.35 };
  const lSh = poseLms[11] ?? { x: 0.65, y: 0.35 };
  const shWidth = Math.abs(lSh.x - rSh.x) || 0.3;

  if (targetPose === 1) { // วงกลาง
    const shoulderY = (rSh.y + lSh.y) / 2;
    return {
      rx: rSh.x - shWidth * 1.0, ry: shoulderY,
      lx: lSh.x + shWidth * 1.0, ly: shoulderY,
      elbow_r: 145, elbow_l: 145,
    };
  } else if (targetPose === 2) { // วงล่าง
    const waistY = (poseLms[24] && poseLms[23])
      ? (poseLms[24].y + poseLms[23].y) / 2
      : rSh.y + shWidth * 2.2;
    const cx = (rSh.x + lSh.x) / 2;
    return {
      rx: cx - shWidth * 0.15, ry: waistY,
      lx: cx + shWidth * 0.15, ly: waistY,
      elbow_r: 150, elbow_l: 150,
    };
  }
  // ตั้งวงบน (default)
  return {
    rx: rSh.x - shWidth * 0.8, ry: rSh.y - shWidth * 0.8,
    lx: lSh.x + shWidth * 0.8, ly: lSh.y - shWidth * 0.8,
    elbow_r: 135, elbow_l: 135,
  };
}

const DISPLAY_HZ = 150;

// ─────────────────────────────────────────────────────────────────────────────
// Types
// ─────────────────────────────────────────────────────────────────────────────
interface Step3LessonPracticeProps {
  targetPose?: number;
  poseName?: string;
  refImage?: string;
  stepId?: string;
  practiceMode?: 'wong' | 'jib' | 'custom';
  customPose?: CustomPose;
  activityMode?: 'practice' | 'test';
  onComplete: (score: number) => void;
  onClose: () => void;
  alreadyCompleted: boolean;
  session: { email: string | null };
  theme?: LessonTheme;
}

interface AIFeedback {
  fix_elbow_r: number;
  fix_elbow_l: number;
  fix_hand_rx: number;
  fix_hand_ry: number;
  fix_hand_lx: number;
  fix_hand_ly: number;
  fix_pinch_r: number;
  fix_pinch_l: number;
  fingers_ok_r?: boolean;
  fingers_ok_l?: boolean;
  back_position_r?: BackJibPositionStatus;
  back_position_l?: BackJibPositionStatus;
  mode?: 'ai' | 'geometry';
}

type Pt = { x: number; y: number };
type Pt3D = { x: number; y: number; z?: number };

// ─────────────────────────────────────────────────────────────────────────────
// Pure helpers
// ─────────────────────────────────────────────────────────────────────────────
function calcAngle(a: Pt, b: Pt, c: Pt): number {
  const ab = { x: a.x - b.x, y: a.y - b.y };
  const cb = { x: c.x - b.x, y: c.y - b.y };
  const dot  = ab.x * cb.x + ab.y * cb.y;
  const mag  = Math.sqrt(ab.x**2 + ab.y**2) * Math.sqrt(cb.x**2 + cb.y**2);
  return mag === 0 ? 0 : (Math.acos(Math.max(-1, Math.min(1, dot / mag))) * 180) / Math.PI;
}

function pinchAngle(lms: Pt3D[]): number {
  if (lms.length < 9) return 0;
  return calcAngle(lms[4], lms[8], lms[5]);
}

// ─────────────────────────────────────────────────────────────────────────────
// 3D Finger Constraints Validation (Index, Middle, Ring, Pinky)
// ─────────────────────────────────────────────────────────────────────────────
function dist3D(a: Pt3D, b: Pt3D) {
  return Math.hypot(a.x - b.x, a.y - b.y, (a.z || 0) - (b.z || 0));
}

// ─────────────────────────────────────────────────────────────────────────────
// Palm facing camera detection (Official MediaPipe method)
// In MediaPipe Tasks Vision, each hand is given as if viewed FROM the camera.
// The Z-coordinate of the wrist (lm[0]) is 0, and landmarks closer to camera have NEGATIVE z.
// ─────────────────────────────────────────────────────────────────────────────
/*
function isPalmFacingCamera(hand: Pt3D[], isLeftHand: boolean): boolean {
  if (hand.length < 21) return true;

  const ax = hand[5].x - hand[0].x, ay = hand[5].y - hand[0].y;
  const bx = hand[17].x - hand[0].x, by = hand[17].y - hand[0].y;

  const normalZ = ax * by - ay * bx;

  if (Math.abs(normalZ) > 0.01) {
    return isLeftHand ? (normalZ < 0) : (normalZ > 0);
  }

  const thumbZ = (hand[2].z ?? 0) + (hand[3].z ?? 0) + (hand[4].z ?? 0);
  const pinkyZ = (hand[17].z ?? 0) + (hand[18].z ?? 0) + (hand[19].z ?? 0);
  return thumbZ > pinkyZ;
}
*/

function checkFingers(hand: Pt3D[]): boolean {
  if (hand.length < 21) return false; // ถ้า detect ไม่ครบ ถือว่าไม่ผ่าน

  const handSize = dist3D(hand[0], hand[9]);
  if (handSize < 0.025) return false; // รองรับมือที่อยู่ไกลกล้อง แต่ยังกันจุดรบกวนขนาดเล็กมาก

  // 1. Palm facing camera check — REMOVED per user request (too sensitive)
  // const palmOk = isPalmFacingCamera(hand, isLeftHand);
  // if (!palmOk) return false;

  // 2. Straightness Check: ยอมให้ผลตรวจสั่นเล็กน้อยเมื่อมืออยู่ไกลกล้อง
  function straightness(mcp: number, pip: number, dip: number, tip: number) {
    const straightLen = dist3D(hand[mcp], hand[tip]);
    const boneLen = dist3D(hand[mcp], hand[pip]) + dist3D(hand[pip], hand[dip]) + dist3D(hand[dip], hand[tip]);
    return boneLen > 0 ? straightLen / boneLen : 0;
  }

  const straightFingers = [
    straightness(5, 6, 7, 8),
    straightness(9, 10, 11, 12),
    straightness(13, 14, 15, 16),
    straightness(17, 18, 19, 20),
  ].filter(value => value >= 0.78).length;

  // 3. Closeness Check: นิ้วต้องชิดกัน (< 0.35 * handSize) — ให้กว้างขึ้นจาก 0.18 ตาม feedback ของผู้ใช้งาน
  const d8_12 = dist3D(hand[8], hand[12]);
  const d12_16 = dist3D(hand[12], hand[16]);
  const d16_20 = dist3D(hand[16], hand[20]);

  const isClose = d8_12 < handSize * 0.52 && d12_16 < handSize * 0.52 && d16_20 < handSize * 0.58;

  return straightFingers >= 3 && isClose;
}

// buildInputVector removed — Python backend builds the vector internally

void getGeometryTargets;
void checkFingers;

function isLevelOnlyHandTarget(practiceMode: 'wong' | 'jib', targetPose: number): boolean {
  return (practiceMode === 'wong' && targetPose === 1)
    || (practiceMode === 'jib' && isJibLevelOnlyHandTarget(targetPose));
}

function resolveGeometryTargets(practiceMode: 'wong' | 'jib', targetPose: number, poseLms: { x: number; y: number }[]): TargetState {
  return practiceMode === 'wong'
    ? getGeometryTargets(targetPose, poseLms)
    : getJibGeometryTargets(targetPose, poseLms);
}

function geometryFallback(
  practiceMode: 'wong' | 'jib',
  targetPose: number,
  elbowR: number, elbowL: number,
  poseLms: { x: number; y: number }[],
  pinchR: number, pinchL: number,
): AIFeedback {
  const rw = poseLms[16] ?? { x: 0.5, y: 0.5 };
  const lw = poseLms[15] ?? { x: 0.5, y: 0.5 };
  const tg = resolveGeometryTargets(practiceMode, targetPose, poseLms);
  return {
    fix_elbow_r: parseFloat((tg.elbow_r - elbowR).toFixed(1)),
    fix_elbow_l: parseFloat((tg.elbow_l - elbowL).toFixed(1)),
    fix_hand_rx: parseFloat((tg.rx - rw.x).toFixed(3)),
    fix_hand_ry: parseFloat((tg.ry - rw.y).toFixed(3)),
    fix_hand_lx: parseFloat((tg.lx - lw.x).toFixed(3)),
    fix_hand_ly: parseFloat((tg.ly - lw.y).toFixed(3)),
    fix_pinch_r: parseFloat((-pinchR).toFixed(1)),
    fix_pinch_l: parseFloat((-pinchL).toFixed(1)),
    mode: 'geometry',
  };
}

function checkPerfect(
  fb: AIFeedback,
  targetPose: number,
  practiceMode: 'wong' | 'jib',
  jibCtx?: { rVisible: boolean; lVisible: boolean; profile: SideProfile },
): boolean {
  if (practiceMode === 'jib' && jibCtx) {
    return checkJibPosePerfect(
      {
        fix_elbow_r: fb.fix_elbow_r,
        fix_elbow_l: fb.fix_elbow_l,
        fix_hand_rx: fb.fix_hand_rx,
        fix_hand_ry: fb.fix_hand_ry,
        fix_hand_lx: fb.fix_hand_lx,
        fix_hand_ly: fb.fix_hand_ly,
        fingers_ok_r: fb.fingers_ok_r ?? true,
        fingers_ok_l: fb.fingers_ok_l ?? true,
        back_position_r: fb.back_position_r,
        back_position_l: fb.back_position_l,
      },
      targetPose,
      jibCtx.rVisible,
      jibCtx.lVisible,
      jibCtx.profile,
      HAND_TOL,
      ELBOW_TOL,
    );
  }

  let rX_ok = Math.abs(fb.fix_hand_rx) <= HAND_TOL;
  let rY_ok = Math.abs(fb.fix_hand_ry) <= HAND_TOL;
  let lX_ok = Math.abs(fb.fix_hand_lx) <= HAND_TOL;
  let lY_ok = Math.abs(fb.fix_hand_ly) <= HAND_TOL;

  if (practiceMode === 'wong') {
    if (targetPose === 1) {
      rX_ok = true;
      lX_ok = true;
    }
    if (targetPose === 2) {
      rX_ok = Math.abs(fb.fix_hand_rx) <= HAND_TOL * 2.5;
      lX_ok = Math.abs(fb.fix_hand_lx) <= HAND_TOL * 2.5;
      rY_ok = Math.abs(fb.fix_hand_ry) <= HAND_TOL * 1.5;
      lY_ok = Math.abs(fb.fix_hand_ly) <= HAND_TOL * 1.5;
    }
  }

  return (
    Math.abs(fb.fix_elbow_r) <= ELBOW_TOL &&
    Math.abs(fb.fix_elbow_l) <= ELBOW_TOL &&
    rX_ok && rY_ok && lX_ok && lY_ok &&
    (fb.fingers_ok_r ?? true) &&
    (fb.fingers_ok_l ?? true)
  );
}

// ─────────────────────────────────────────────────────────────────────────────
// Component
// ─────────────────────────────────────────────────────────────────────────────
export default function Step3LessonPractice({
  targetPose = 0,
  poseName = 'จีบหงาย',
  refImage = refImageProp,
  stepId: _stepId = 'step-3',
  practiceMode = 'jib',
  customPose,
  activityMode = 'practice',
  onComplete, onClose, alreadyCompleted: _ac, session: _s, theme = 'loykratong',
}: Step3LessonPracticeProps) {
  const effectivePoseName = customPose?.name || poseName;
  const selectedRefIdx = customPose?.coverImageIndex ?? 0;
  const actualRefImage = customPose?.images?.[selectedRefIdx] ||
    (refImage && !refImage.startsWith('/refphoto/') ? refImage : undefined);

  let objectPosition = 'center top';
  if (customPose && customPose.references) {
    const activeRef = customPose.references[selectedRefIdx] || customPose.references[0];
    if (activeRef?.landmarks && activeRef.landmarks.length > 0) {
      const xs = activeRef.landmarks.map((l) => l.x);
      const ys = activeRef.landmarks.map((l) => l.y);
      const cx = (Math.min(...xs) + Math.max(...xs)) / 2;
      const cy = (Math.min(...ys) + Math.max(...ys)) / 2;
      const px = Math.max(0, Math.min(100, cx * 100));
      const py = Math.max(0, Math.min(100, (cy - 0.05) * 100)); // offset slightly upwards
      objectPosition = `${px.toFixed(1)}% ${py.toFixed(1)}%`;
    }
  }

  const [phase, setPhase]               = useState<'intro' | 'practice' | 'result'>('intro');
  const [cameraLoading, setCameraLoading] = useState(false);
  const [cameraActive, setCameraActive]   = useState(false);
  const [cameraError, setCameraError]     = useState<string | null>(null);
  const apiReadyRef                       = useRef(false);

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
  const [modelError, setModelError] = useState(false);
  const cameraRequest = useRef(0);
  const [mpReady, setMpReady]             = useState(false);
  const [feedback, setFeedback]           = useState<AIFeedback>({
    fix_elbow_r: 0, fix_elbow_l: 0,
    fix_hand_rx: 0, fix_hand_ry: 0,
    fix_hand_lx: 0, fix_hand_ly: 0,
    fix_pinch_r: 0, fix_pinch_l: 0,
  });
  const [isPerfect, setIsPerfect]   = useState(false);
  const [countdown, setCountdown]   = useState(PASS_SECONDS);
  const [stars, setStars]           = useState(0);
  const [elapsedTime, setElapsedTime] = useState(0);
  const startTimeRef = useRef<number | null>(null);
  const resultFeedbackPlayedRef = useRef(false);

  // ── Recorded Wanna voice coaching ───────────────────────────────────────────
  const [voiceCaption, setVoiceCaption] = useState<string | null>(null);
  const voiceLastRef = useRef<string>('');
  const voiceLastTimeRef = useRef<number>(0);
  const voiceAudioRef = useRef<HTMLAudioElement | null>(null);
  const voiceCaptionTimerRef = useRef<number | null>(null);
  const VOICE_COOLDOWN = 3500;

  const stopVoicePlayback = useCallback((hideCaption = true) => {
    if (voiceCaptionTimerRef.current !== null) {
      window.clearTimeout(voiceCaptionTimerRef.current);
      voiceCaptionTimerRef.current = null;
    }
    if (voiceAudioRef.current) {
      voiceAudioRef.current.pause();
      voiceAudioRef.current.currentTime = 0;
      voiceAudioRef.current = null;
    }
    if (hideCaption) setVoiceCaption(null);
  }, []);

  const playVoicePrompt = (prompt: VoicePrompt, force = false) => {
    const now = Date.now();
    if (!force && prompt.id === voiceLastRef.current && now - voiceLastTimeRef.current < VOICE_COOLDOWN) return;
    if (!force && now - voiceLastTimeRef.current < VOICE_COOLDOWN) return;

    stopVoicePlayback(false);
    setVoiceCaption(prompt.text);

    const audio = prompt.src ? new Audio(prompt.src) : null;
    if (audio) {
      audio.preload = 'auto';
      voiceAudioRef.current = audio;
      audio.onended = () => {
        if (voiceAudioRef.current !== audio) return;
        voiceAudioRef.current = null;
        setVoiceCaption(null);
      };
      audio.onerror = () => {
        if (voiceAudioRef.current === audio) voiceAudioRef.current = null;
      };
      void audio.play().catch(() => {
        // The on-screen caption remains available if a browser blocks audio.
      });
    }

    voiceCaptionTimerRef.current = window.setTimeout(() => {
      if (audio && voiceAudioRef.current === audio) {
        audio.pause();
        voiceAudioRef.current = null;
      }
      setVoiceCaption(null);
      voiceCaptionTimerRef.current = null;
    }, audio ? 6500 : 4000);
    voiceLastRef.current = prompt.id;
    voiceLastTimeRef.current = now;
  };

  useEffect(() => {
    const preloadedAudio = VOICE_PROMPT_LIST.filter(prompt => prompt.src).map(prompt => {
      const audio = new Audio(prompt.src);
      audio.preload = 'auto';
      audio.load();
      return audio;
    });
    return () => preloadedAudio.forEach(audio => audio.pause());
  }, []);

  const getVoiceTip = (
    fb: AIFeedback,
    pose: number,
    jibCtx?: { rVisible: boolean; lVisible: boolean; profile: SideProfile },
    handDetected = { right: false, left: false },
  ): VoicePrompt | null => {
    if (customPose || practiceMode === 'custom') {
      if (handDetected.left && fb.fingers_ok_l === false) {
        return customPose?.leftHandJeeb ? VOICE_PROMPTS.leftJibShape : VOICE_PROMPTS.leftFingersClose;
      }
      if (handDetected.right && fb.fingers_ok_r === false) {
        return customPose?.rightHandJeeb ? VOICE_PROMPTS.rightJibShape : VOICE_PROMPTS.rightFingersClose;
      }
      if (Math.abs(fb.fix_elbow_r) > 12) {
        return fb.fix_elbow_r > 0 ? VOICE_PROMPTS.rightElbowExtend : VOICE_PROMPTS.rightElbowIn;
      }
      if (Math.abs(fb.fix_elbow_l) > 12) {
        return fb.fix_elbow_l > 0 ? VOICE_PROMPTS.leftElbowExtend : VOICE_PROMPTS.leftElbowIn;
      }
      if (Math.abs(fb.fix_hand_ry) > 0.08) {
        return fb.fix_hand_ry > 0 ? VOICE_PROMPTS.rightHandDown : VOICE_PROMPTS.rightHandUp;
      }
      if (Math.abs(fb.fix_hand_ly) > 0.08) {
        return fb.fix_hand_ly > 0 ? VOICE_PROMPTS.leftHandDown : VOICE_PROMPTS.leftHandUp;
      }
      return null;
    }

    if (practiceMode === 'jib' && requiresSideProfile(pose) && jibCtx && !jibCtx.profile.isSide) {
      return VOICE_PROMPTS.turnSide;
    }

    // Hand-shape guidance is the most difficult cue to notice on camera, so keep
    // it ahead of the elbow and wrist corrections. This also keeps the recorded
    // voice in sync with the large on-screen hand warning below.
    if (practiceMode === 'wong' && pose === 0) {
      if (handDetected.right && fb.fingers_ok_r === false) return VOICE_PROMPTS.rightFingersClose;
      if (handDetected.left && fb.fingers_ok_l === false) return VOICE_PROMPTS.leftFingersClose;
    }
    if (practiceMode === 'jib') {
      if (jibCtx?.rVisible && handDetected.right && fb.fingers_ok_r === false) {
        if (targetPose === 0) return VOICE_PROMPTS.rightJibPalmUp;
        if (targetPose === 3) return VOICE_PROMPTS.rightJibPalmDown;
        return VOICE_PROMPTS.rightJibShape;
      }
      if (jibCtx?.lVisible && handDetected.left && fb.fingers_ok_l === false) {
        if (targetPose === 0) return VOICE_PROMPTS.leftJibPalmUp;
        if (targetPose === 3) return VOICE_PROMPTS.leftJibPalmDown;
        return VOICE_PROMPTS.leftJibShape;
      }
    }

    const ELBOW_T = 12, HAND_T = 0.08;

    if (jibCtx?.rVisible !== false && Math.abs(fb.fix_elbow_r) > ELBOW_T) {
      if (practiceMode === 'jib' && pose === 2) {
        return fb.fix_elbow_r > 0 ? VOICE_PROMPTS.rightElbowRelax : VOICE_PROMPTS.rightElbowBend;
      }
      return fb.fix_elbow_r > 0 ? VOICE_PROMPTS.rightElbowExtend : VOICE_PROMPTS.rightElbowIn;
    }
    if (jibCtx?.lVisible !== false && Math.abs(fb.fix_elbow_l) > ELBOW_T) {
      if (practiceMode === 'jib' && pose === 2) {
        return fb.fix_elbow_l > 0 ? VOICE_PROMPTS.leftElbowRelax : VOICE_PROMPTS.leftElbowBend;
      }
      return fb.fix_elbow_l > 0 ? VOICE_PROMPTS.leftElbowExtend : VOICE_PROMPTS.leftElbowIn;
    }
    const levelOnly = isLevelOnlyHandTarget(practiceMode as 'wong' | 'jib', pose);
    const isBackJib = practiceMode === 'jib' && pose === 4;
    const rHandNeedsMove = isBackJib
      ? fb.back_position_r !== 'ok'
      : levelOnly
        ? Math.abs(fb.fix_hand_ry) > HAND_T
        : Math.hypot(fb.fix_hand_rx, fb.fix_hand_ry) > HAND_T;
    const lHandNeedsMove = isBackJib
      ? fb.back_position_l !== 'ok'
      : levelOnly
        ? Math.abs(fb.fix_hand_ly) > HAND_T
        : Math.hypot(fb.fix_hand_lx, fb.fix_hand_ly) > HAND_T;

    if (jibCtx?.rVisible !== false && rHandNeedsMove) {
      if (isBackJib) {
        return fb.back_position_r === 'too-far'
          ? VOICE_PROMPTS.rightHandBackClose
          : RIGHT_HAND_BACK_MORE_PROMPT;
      }
      if (levelOnly || Math.abs(fb.fix_hand_ry) > Math.abs(fb.fix_hand_rx)) {
        return fb.fix_hand_ry > 0 ? VOICE_PROMPTS.rightHandDown : VOICE_PROMPTS.rightHandUp;
      }
      return fb.fix_hand_rx > 0 ? VOICE_PROMPTS.rightHandIn : VOICE_PROMPTS.rightHandOut;
    }
    if (jibCtx?.lVisible !== false && lHandNeedsMove) {
      if (isBackJib) {
        return fb.back_position_l === 'too-far'
          ? VOICE_PROMPTS.leftHandBackClose
          : LEFT_HAND_BACK_MORE_PROMPT;
      }
      if (levelOnly || Math.abs(fb.fix_hand_ly) > Math.abs(fb.fix_hand_lx)) {
        return fb.fix_hand_ly > 0 ? VOICE_PROMPTS.leftHandDown : VOICE_PROMPTS.leftHandUp;
      }
      return fb.fix_hand_lx > 0 ? VOICE_PROMPTS.leftHandIn : VOICE_PROMPTS.leftHandOut;
    }

    return null;
  };

  // Refs
  const videoRef    = useRef<HTMLVideoElement | null>(null);
  const canvasRef   = useRef<HTMLCanvasElement | null>(null);
  const streamRef   = useRef<MediaStream | null>(null);
  const poseLmRef   = useRef<PoseLandmarker | null>(null);
  const targetRef   = useRef<TargetState | null>(null);
  const handLmRef   = useRef<HandLandmarker | null>(null);
  // aiRef removed — using Python fetch API instead
  const rafRef      = useRef<number | null>(null);
  const cdTimerRef  = useRef<NodeJS.Timeout | null>(null);
  const failTimerRef= useRef<NodeJS.Timeout | null>(null);

  // Real-time state refs (don't cause re-renders)
  const feedbackRef        = useRef<AIFeedback>(feedback);
  const isPerfectRef       = useRef(false);
  const isInferringRef     = useRef(false);
  const lastDisplayUpd     = useRef(0);
  const detectedHandsRef   = useRef({ right: false, left: false });
  // Warmup guard: ต้องผ่านการ detect ครบ N เฟรมก่อนจะเริ่ม perfect check (ป้องกันผ่านทันทีตอนเริ่ม)
  const warmupFramesRef    = useRef(0);
  const WARMUP_FRAMES      = 20; // ~0.67 วินาทีที่ 30fps

  // ── Ping Python AI API ────────────────────────────────────────────────────
  useEffect(() => {
    if (!AI_API_BASE_URL) return undefined;
    let alive = true;
    (async () => {
      try {
        const res = await fetch(`${AI_API_BASE_URL}/health`, { signal: AbortSignal.timeout(3000) });
        const json = await res.json();
        if (alive) apiReadyRef.current = json.status === 'ok';
      } catch {
        // The browser-based geometry model remains available without a server.
        if (alive) apiReadyRef.current = false;
      }
    })();
    return () => { alive = false; };
  }, []);

  // The task files and matching WASM are optional, locally staged resources.
  useEffect(() => {
    if (!hasVision) return;
    let alive = true;
    async function load() {
      const vision = await FilesetResolver.forVisionTasks('/vision/wasm');
      if (!alive) return;
      for (const delegate of ['GPU', 'CPU'] as const) {
        let pose: PoseLandmarker | undefined;
        try {
          pose = await PoseLandmarker.createFromOptions(vision, {
            baseOptions: { modelAssetPath: '/vision/pose_landmarker_full.task', delegate },
            runningMode: 'VIDEO', numPoses: 1,
          });
          if (!alive) { pose.close(); return; }
          const hand = await HandLandmarker.createFromOptions(vision, {
            baseOptions: { modelAssetPath: '/vision/hand_landmarker.task', delegate },
            runningMode: 'VIDEO', numHands: 2,
          });
          if (!alive) { pose.close(); hand.close(); return; }
          poseLmRef.current = pose;
          handLmRef.current = hand;
          setMpReady(true);
          return;
        } catch (error) {
          pose?.close();
          if (!alive) return;
          if (delegate === 'CPU') throw error;
        }
      }
    }
    void load().catch(() => { if (alive) setModelError(true); });
    return () => {
      alive = false;
      poseLmRef.current?.close();
      handLmRef.current?.close();
      poseLmRef.current = null;
      handLmRef.current = null;
    };
  }, []);

  // ── Camera ────────────────────────────────────────────────────────────────
  const startCamera = useCallback(async () => {
    const requestId = ++cameraRequest.current;
    setCameraLoading(true); setCameraError(null);
    try {
      const resolution = localStorage.getItem('wanna_camera_resolution') === '480p'
        ? { width: 854, height: 480 }
        : { width: 1280, height: 720 };
      const stream = await navigator.mediaDevices.getUserMedia({
        video: {
          width: { ideal: resolution.width },
          height: { ideal: resolution.height },
          facingMode: { ideal: 'user' },
          frameRate: { ideal: 30, max: 30 },
        },
        audio: false,
      });
      const video = videoRef.current;
      if (!video || cameraRequest.current !== requestId) {
        stream.getTracks().forEach(track => track.stop());
        return;
      }
      streamRef.current = stream;
      video.srcObject = stream;
      await video.play();
      if (cameraRequest.current !== requestId) return;
      setCameraActive(true);
      startTimeRef.current = Date.now();
    } catch {
      if (cameraRequest.current !== requestId) return;
      streamRef.current?.getTracks().forEach(track => track.stop());
      streamRef.current = null;
      setCameraError('ไม่สามารถเข้าถึงกล้องได้ กรุณาตรวจสิทธิ์กล้องแล้วลองใหม่');
    } finally {
      if (cameraRequest.current === requestId) setCameraLoading(false);
    }
  }, []);

  const stopCamera = useCallback(() => {
    ++cameraRequest.current;
    streamRef.current?.getTracks().forEach(t => t.stop());
    streamRef.current = null;
    if (videoRef.current) videoRef.current.srcObject = null;
    if (rafRef.current) { cancelAnimationFrame(rafRef.current); rafRef.current = null; }
    setCameraActive(false);
  }, []);

  // The outgoing intro can still be animating when permission is already
  // granted. Wait for the actual video node before acquiring a stream.
  const bindPracticeVideo = useCallback((node: HTMLVideoElement | null) => {
    videoRef.current = node;
    if (node) void startCamera();
    else stopCamera();
  }, [startCamera, stopCamera]);

  useEffect(() => {
    if (phase === 'practice') {
      stopVoicePlayback();
      detectedHandsRef.current = { right: false, left: false };
      voiceLastRef.current = '';
      voiceLastTimeRef.current = 0;
      resultFeedbackPlayedRef.current = false;
      setIsPerfect(false);
      isPerfectRef.current = false;
      warmupFramesRef.current = 0; // รีเซ็ต warmup ทุกครั้งที่เข้าหน้า practice
      setCountdown(PASS_SECONDS);
      setFeedback({
        fix_elbow_r: 0, fix_elbow_l: 0,
        fix_hand_rx: 0, fix_hand_ry: 0,
        fix_hand_lx: 0, fix_hand_ly: 0,
        fix_pinch_r: 0, fix_pinch_l: 0,
      });
      feedbackRef.current = {
        fix_elbow_r: 0, fix_elbow_l: 0,
        fix_hand_rx: 0, fix_hand_ry: 0,
        fix_hand_lx: 0, fix_hand_ly: 0,
        fix_pinch_r: 0, fix_pinch_l: 0,
      };
      targetRef.current = null;
      if (cdTimerRef.current) {
        clearInterval(cdTimerRef.current);
        cdTimerRef.current = null;
      }
      if (failTimerRef.current) {
        clearTimeout(failTimerRef.current);
        failTimerRef.current = null;
      }
    }
    return () => { if (phase === 'practice') stopCamera(); };
  }, [phase]);

  useEffect(() => () => {
    stopCamera();
    if (cdTimerRef.current) clearInterval(cdTimerRef.current);
    if (failTimerRef.current) clearTimeout(failTimerRef.current);
  }, []);

  // ── Countdown ─────────────────────────────────────────────────────────────
  useEffect(() => {
    if (phase !== 'practice') return;
    if (isPerfect) {
      if (!cdTimerRef.current) {
        playVoicePrompt(VOICE_PROMPTS.holdPose, true);
        cdTimerRef.current = setInterval(() => {
          setCountdown(prev => {
            if (prev <= 1) { clearInterval(cdTimerRef.current!); cdTimerRef.current = null; handlePass(); return 0; }
            const next = prev - 1;
            const countdownPrompt = COUNTDOWN_VOICE_PROMPTS[next];
            if (countdownPrompt) playVoicePrompt(countdownPrompt, true);
            return next;
          });
        }, 1000);
      }
    } else {
      if (cdTimerRef.current) { clearInterval(cdTimerRef.current); cdTimerRef.current = null; }
      setCountdown(PASS_SECONDS);
    }
    return () => { if (cdTimerRef.current) clearInterval(cdTimerRef.current); };
  }, [isPerfect, phase]);

  // Stop recorded coaching audio when unmounting or closing.
  useEffect(() => {
    return () => stopVoicePlayback(false);
  }, [stopVoicePlayback]);

  const handlePass = () => {
    stopVoicePlayback();
    stopCamera();
    const elapsed = startTimeRef.current ? (Date.now() - startTimeRef.current) / 1000 : 999;
    setElapsedTime(Math.floor(elapsed));

    let earned = 0;
    if (elapsed <= 30) earned = 3;
    else if (elapsed <= 90) earned = 2;
    else if (elapsed <= 180) earned = 1;

    if (!resultFeedbackPlayedRef.current) {
      resultFeedbackPlayedRef.current = true;
      playWannaFeedback(earned === 3 ? 'complete' : 'uncomplete');
    }

    setStars(earned);
    setPhase('result');
  };

  // ── AI inference via Python API (async, non-blocking) ────────────────────
  const callAPI = useCallback(async (
    poseLms: { x: number; y: number; z: number; visibility?: number }[],
    lh: { x: number; y: number; z: number }[],
    rh: { x: number; y: number; z: number }[],
    elbowR: number, elbowL: number,
    pinchR: number, pinchL: number,
  ): Promise<AIFeedback> => {
    if (practiceMode === 'custom') {
      return {
        fix_elbow_r: 0, fix_elbow_l: 0,
        fix_hand_rx: 0, fix_hand_ry: 0,
        fix_hand_lx: 0, fix_hand_ly: 0,
        fix_pinch_r: 0, fix_pinch_l: 0,
        fingers_ok_r: true, fingers_ok_l: true,
        mode: 'geometry',
      };
    }
    const mode = practiceMode as 'wong' | 'jib';
    if (poseLms.length < 33) {
      return geometryFallback(mode, targetPose, elbowR, elbowL, poseLms, pinchR, pinchL);
    }

    const poseName = getPoseModelName(mode, targetPose);

    if (!AI_API_URL) {
      return geometryFallback(mode, targetPose, elbowR, elbowL, poseLms, pinchR, pinchL);
    }

    try {
      const body = JSON.stringify({
        pose_name: poseName,
        angle_elbow_r: elbowR,
        angle_elbow_l: elbowL,
        pinch_r: pinchR,
        pinch_l: pinchL,
        pose_landmarks: poseLms.flatMap(lm => [lm.x, lm.y]),
        left_hand_landmarks: lh.flatMap(lm => [lm.x, lm.y, lm.z]),
        right_hand_landmarks: rh.flatMap(lm => [lm.x, lm.y, lm.z]),
      });
      const res = await fetch(AI_API_URL, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body,
        signal: AbortSignal.timeout(1500),
      });
      if (!res.ok) throw new Error(`API error: ${res.status}`);
      const out = await res.json() as AIFeedback;
      apiReadyRef.current = true;
      return out;
    } catch {
      // Fallback to geometry when API is unreachable
    }
    return geometryFallback(practiceMode, targetPose, elbowR, elbowL, poseLms, pinchR, pinchL);
  }, [targetPose, practiceMode]);

  // ── RAF render loop ───────────────────────────────────────────────────────
  useEffect(() => {
    if (!cameraActive) return;
    const canvas = canvasRef.current;
    const video  = videoRef.current;
    if (!canvas || !video) return;
    const ctx = canvas.getContext('2d')!;

    const render = () => {
      if (!cameraActive) return;
      rafRef.current = requestAnimationFrame(render);

      if (video.readyState < 2) return;
      const sourceWidth = video.videoWidth || 640;
      const sourceHeight = video.videoHeight || 480;
      if (canvas.width !== sourceWidth || canvas.height !== sourceHeight) {
        canvas.width = sourceWidth;
        canvas.height = sourceHeight;
      }
      const W = canvas.width;
      const H = canvas.height;
      ctx.clearRect(0, 0, W, H);

      const now = performance.now();

      // ── Detect landmarks ─────────────────────────────────────────────────
      let poseLms: { x: number; y: number; z: number; visibility?: number }[] = [];
      let lHand:   { x: number; y: number; z: number }[] = [];
      let rHand:   { x: number; y: number; z: number }[] = [];

      if (poseLmRef.current) {
        try {
          const r = poseLmRef.current.detectForVideo(video, now);
          if (r.landmarks?.length) poseLms = r.landmarks[0] as any;
        } catch {}
      }
      if (handLmRef.current) {
        try {
          const r = handLmRef.current.detectForVideo(video, now);
          const detected = (r.landmarks || []) as Array<{ x: number; y: number; z: number }[]>;
          if (detected.length === 1) {
            const h = detected[0];
            const hWrist = h[0];
            const pL = poseLms[15];
            const pR = poseLms[16];
            if (pL && pR) {
              const dL = Math.hypot(hWrist.x - pL.x, hWrist.y - pL.y);
              const dR = Math.hypot(hWrist.x - pR.x, hWrist.y - pR.y);
              if (dL < dR) lHand = h;
              else rHand = h;
            } else {
              if (hWrist.x > 0.5) lHand = h;
              else rHand = h;
            }
          } else if (detected.length >= 2) {
            const h0 = detected[0];
            const h1 = detected[1];
            const pL = poseLms[15];
            const pR = poseLms[16];
            if (pL && pR) {
              const d0L = Math.hypot(h0[0].x - pL.x, h0[0].y - pL.y);
              const d1L = Math.hypot(h1[0].x - pL.x, h1[0].y - pL.y);
              if (d0L < d1L) {
                lHand = h0;
                rHand = h1;
              } else {
                lHand = h1;
                rHand = h0;
              }
            } else {
              if (h0[0].x > h1[0].x) {
                lHand = h0;
                rHand = h1;
              } else {
                lHand = h1;
                rHand = h0;
              }
            }
          }
        } catch {}
      }

      // ── Canvas-space points (mirrored: x = (1-lm.x)*W) ───────────────────
      const mapP = (lm: { x: number; y: number }): Pt => ({ x: (1 - lm.x) * W, y: lm.y * H });

      // Key joints (safe fallback to mid-screen)
      const lShoulder = poseLms[11] ? mapP(poseLms[11]) : { x: W*0.4, y: H*0.4 };
      const rShoulder = poseLms[12] ? mapP(poseLms[12]) : { x: W*0.6, y: H*0.4 };
      const lElbow    = poseLms[13] ? mapP(poseLms[13]) : { x: W*0.3, y: H*0.5 };
      const rElbow    = poseLms[14] ? mapP(poseLms[14]) : { x: W*0.7, y: H*0.5 };
      const lWrist    = poseLms[15] ? mapP(poseLms[15]) : { x: W*0.3, y: H*0.3 };
      const rWrist    = poseLms[16] ? mapP(poseLms[16]) : { x: W*0.7, y: H*0.3 };

      // ── Real-time feedback (geometry — synchronous, every frame) ──────────
      let elbowR = 135, elbowL = 135;
      let pinchR = 0,   pinchL = 0;
      if (poseLms.length >= 17) {
        const p = (i: number): Pt => ({ x: poseLms[i].x, y: poseLms[i].y });
        elbowR = calcAngle(p(12), p(14), p(16));
        elbowL = calcAngle(p(11), p(13), p(15));
      }
      if (rHand.length >= 9) pinchR = pinchAngle(rHand);
      if (lHand.length >= 9) pinchL = pinchAngle(lHand);
      const useAiDirectFeedback = practiceMode === 'jib' && targetPose === 2;

      let fb: AIFeedback;
      let jibCtx: { rVisible: boolean; lVisible: boolean; profile: SideProfile } | undefined;
      let customPerfect = false;

      // ── Maintain Absolute Target ─────────────────────────────────────────────
      if (customPose || practiceMode === 'custom') {
        const customResult = evaluateCustomPoseFrameSync(customPose!, poseLms, rHand, lHand);
        targetRef.current = {
          rx: (poseLms[16]?.x ?? 0.5) + customResult.fix_hand_rx,
          ry: (poseLms[16]?.y ?? 0.5) + customResult.fix_hand_ry,
          lx: (poseLms[15]?.x ?? 0.5) + customResult.fix_hand_lx,
          ly: (poseLms[15]?.y ?? 0.5) + customResult.fix_hand_ly,
          elbow_r: elbowR + customResult.fix_elbow_r,
          elbow_l: elbowL + customResult.fix_elbow_l,
        };
        fb = {
          fix_elbow_r: customResult.fix_elbow_r,
          fix_elbow_l: customResult.fix_elbow_l,
          fix_hand_rx: customResult.fix_hand_rx,
          fix_hand_ry: customResult.fix_hand_ry,
          fix_hand_lx: customResult.fix_hand_lx,
          fix_hand_ly: customResult.fix_hand_ly,
          fix_pinch_r: 0,
          fix_pinch_l: 0,
          fingers_ok_r: customResult.fingers_ok_r,
          fingers_ok_l: customResult.fingers_ok_l,
          mode: customResult.mode,
        };
        customPerfect = customResult.isPerfect;
      } else {
        const standardMode = practiceMode as 'wong' | 'jib';
        // Only compute geometry fallback if API hasn't given us a target yet
        if (!apiReadyRef.current || !targetRef.current) {
          targetRef.current = resolveGeometryTargets(standardMode, targetPose, poseLms);
        }

        // ── Async AI inference via Python API ─────────────────────────────────
        if (
          ((standardMode === 'wong' && targetPose !== 1) || useAiDirectFeedback) &&
          !isInferringRef.current &&
          poseLms.length >= 33
        ) {
          isInferringRef.current = true;
          const lmsCopy = poseLms.map(l => ({ x: l.x, y: l.y, z: l.z ?? 0, visibility: l.visibility }));
          const lhCopy  = lHand.map(l => ({ x: l.x, y: l.y, z: l.z }));
          const rhCopy  = rHand.map(l => ({ x: l.x, y: l.y, z: l.z }));
          const er = elbowR, el = elbowL, pr = pinchR, pl = pinchL;
          callAPI(lmsCopy, lhCopy, rhCopy, er, el, pr, pl).then(aiFb => {
            const usableAiFb = useAiDirectFeedback && aiFb.mode === 'geometry'
              ? { ...aiFb, fix_elbow_r: 0, fix_elbow_l: 0 }
              : aiFb;
            // Calculate absolute targets from offsets + original frame's position
            targetRef.current = {
              rx: (lmsCopy[16]?.x ?? 0.5) + usableAiFb.fix_hand_rx,
              ry: (lmsCopy[16]?.y ?? 0.5) + usableAiFb.fix_hand_ry,
              lx: (lmsCopy[15]?.x ?? 0.5) + usableAiFb.fix_hand_lx,
              ly: (lmsCopy[15]?.y ?? 0.5) + usableAiFb.fix_hand_ly,
              elbow_r: er + usableAiFb.fix_elbow_r,
              elbow_l: el + usableAiFb.fix_elbow_l,
            };
            feedbackRef.current = usableAiFb;
          }).catch(() => {}).finally(() => { isInferringRef.current = false; });
        }

        if (isLevelOnlyHandTarget(standardMode, targetPose) && !useAiDirectFeedback) {
          targetRef.current = resolveGeometryTargets(standardMode, targetPose, poseLms);
        }

        if (useAiDirectFeedback) {
          const jibTg = targetRef.current ?? getJibGeometryTargets(targetPose, poseLms);
          const jibResult = buildJibFeedback(jibTg, poseLms, rHand, lHand, elbowR, elbowL, targetPose);
          fb = {
            ...feedbackRef.current,
            fingers_ok_r: jibResult.rVisible ? jibResult.fb.fingers_ok_r : true,
            fingers_ok_l: jibResult.lVisible ? jibResult.fb.fingers_ok_l : true,
          };
          jibCtx = {
            rVisible: jibResult.rVisible,
            lVisible: jibResult.lVisible,
            profile: jibResult.profile,
          };
        } else if (standardMode === 'jib') {
          const jibResult = buildJibFeedback(targetRef.current ?? getJibGeometryTargets(targetPose, poseLms), poseLms, rHand, lHand, elbowR, elbowL, targetPose);
          fb = {
            ...jibResult.fb,
            fix_pinch_r: 0,
            fix_pinch_l: 0,
          };
          jibCtx = {
            rVisible: jibResult.rVisible,
            lVisible: jibResult.lVisible,
            profile: jibResult.profile,
          };
        } else {
          fb = feedbackRef.current;
        }
      }

      feedbackRef.current = fb;

      const hasEnoughDetection = customPose
        ? poseLms.length >= 17 && (rHand.length >= 21 || lHand.length >= 21)
        : practiceMode === 'jib'
        ? poseLms.length >= 17 && Boolean(jibCtx?.rVisible || jibCtx?.lVisible)
        : poseLms.length >= 17 && rHand.length >= 21 && lHand.length >= 21;

      if (hasEnoughDetection) {
        if (warmupFramesRef.current < WARMUP_FRAMES) {
          warmupFramesRef.current++;
        }
      }
      const warmupDone = warmupFramesRef.current >= WARMUP_FRAMES;

      const perfect = customPose
        ? warmupDone && customPerfect
        : warmupDone && checkPerfect(fb, targetPose, practiceMode as 'wong' | 'jib', jibCtx);
      if (perfect) {
        if (failTimerRef.current) {
          clearTimeout(failTimerRef.current);
          failTimerRef.current = null;
        }
        if (!isPerfectRef.current) {
          isPerfectRef.current = true;
          setIsPerfect(true);
        }
      } else {
        if (isPerfectRef.current) {
          if (!failTimerRef.current) {
            failTimerRef.current = setTimeout(() => {
              isPerfectRef.current = false;
              setIsPerfect(false);
              failTimerRef.current = null;
            }, 1000);
          }
        }
        const tip = getVoiceTip(fb, targetPose, jibCtx, {
          right: rHand.length >= 21,
          left: lHand.length >= 21,
        });
        if (tip) playVoicePrompt(tip);
      }

      // ── Update React display state (rate-limited) ─────────────────────────
      if (now - lastDisplayUpd.current > DISPLAY_HZ) {
        lastDisplayUpd.current = now;
        setFeedback({ ...fb });
        const nextDetectedHands = {
          right: rHand.length >= 21,
          left: lHand.length >= 21,
        };
        if (
          nextDetectedHands.right !== detectedHandsRef.current.right
          || nextDetectedHands.left !== detectedHandsRef.current.left
        ) {
          detectedHandsRef.current = nextDetectedHands;
        }
      }

      // ── Draw skeleton ─────────────────────────────────────────────────────
      if (poseLms.length >= 17) drawSkeleton(ctx, poseLms, W, H);
      if (lHand.length) drawHandDots(ctx, lHand, W, H, '#60A5FA');
      if (rHand.length) drawHandDots(ctx, rHand, W, H, '#FB7185');

      // ── Dynamic ideal positions from AI feedback ──────────────────────────
      // The AI returns fix_hand_rx = ideal_x - current_x (in raw normalized space).
      // Canvas X is mirrored: canvasX = (1 - rawX) * W.
      // So idealCanvasX = rWrist.x - (fb.fix_hand_rx * W).
      // Canvas Y is not mirrored: canvasY = rawY * H.
      // So idealCanvasY = rWrist.y + (fb.fix_hand_ry * H).
      const idealRWrist: Pt = {
        x: rWrist.x - (fb.fix_hand_rx * W),
        y: rWrist.y + (fb.fix_hand_ry * H)
      };
      const idealLWrist: Pt = {
        x: lWrist.x - (fb.fix_hand_lx * W),
        y: lWrist.y + (fb.fix_hand_ly * H)
      };

      // ── RIGHT WRIST arrow → dynamic AI target ────────────────────────────
      const showRightGuide = practiceMode !== 'jib' || Boolean(jibCtx?.rVisible);
      const showLeftGuide = practiceMode !== 'jib' || Boolean(jibCtx?.lVisible);
      const levelOnlyGuide = practiceMode !== 'custom' && isLevelOnlyHandTarget(practiceMode, targetPose);
      const isBackJibGuide = practiceMode === 'jib' && targetPose === 4;

      if (isBackJibGuide) {
        // The back-jib target is a flexible rearward band. Point horizontally toward
        // the band edge instead of pulling the wrist back to one exact hip position.
        const backCanvasDirection = jibCtx?.profile.facing === 'right'
          ? 1
          : jibCtx?.profile.facing === 'left'
            ? -1
            : 0;
        const drawBackGuide = (
          wrist: Pt,
          status: BackJibPositionStatus | undefined,
          visible: boolean,
        ) => {
          if (!visible || status === 'ok' || backCanvasDirection === 0) return;
          const direction = status === 'too-far'
            ? -backCanvasDirection
            : backCanvasDirection;
          drawArrow(ctx, wrist.x, wrist.y, wrist.x + direction * 72, wrist.y, '#FCD34D');
        };
        drawBackGuide(rWrist, fb.back_position_r, showRightGuide && Boolean(poseLms[16]));
        drawBackGuide(lWrist, fb.back_position_l, showLeftGuide && Boolean(poseLms[15]));
      } else {
        const rwDist = levelOnlyGuide
          ? Math.abs(rWrist.y - idealRWrist.y)
          : Math.hypot(rWrist.x - idealRWrist.x, rWrist.y - idealRWrist.y);
        if (showRightGuide && poseLms[16] && rwDist > HAND_TOL * W) {
          drawArrow(ctx, rWrist.x, rWrist.y, levelOnlyGuide ? rWrist.x : idealRWrist.x, idealRWrist.y, '#FCD34D');
        }

        const lwDist = levelOnlyGuide
          ? Math.abs(lWrist.y - idealLWrist.y)
          : Math.hypot(lWrist.x - idealLWrist.x, lWrist.y - idealLWrist.y);
        if (showLeftGuide && poseLms[15] && lwDist > HAND_TOL * W) {
          drawArrow(ctx, lWrist.x, lWrist.y, levelOnlyGuide ? lWrist.x : idealLWrist.x, idealLWrist.y, '#FCD34D');
        }
      }

      // ── ELBOW arrows — direction: ด้านข้าง (outward) not upward ──────────
      // Compute the "rightward" unit vector from the person's own shoulder line
      const shDx = rShoulder.x - lShoulder.x;
      const shDy = rShoulder.y - lShoulder.y;
      const shLen = Math.hypot(shDx, shDy);
      const rnx = shLen > 0 ? shDx / shLen : 1;   // rightward in canvas
      const rny = shLen > 0 ? shDy / shLen : 0;

      // Right elbow: fix > 0 → กางออกด้านขวา (outward) ; fix < 0 → หุบเข้า
      if (showRightGuide && Math.abs(fb.fix_elbow_r) > ELBOW_TOL) {
        const sign    = fb.fix_elbow_r > 0 ? 1 : -1;
        const arrowPx = Math.min(80, Math.abs(fb.fix_elbow_r) * 2.5);
        const tx = rElbow.x + sign * rnx * arrowPx;
        const ty = rElbow.y + sign * rny * arrowPx;
        drawArrow(ctx, rElbow.x, rElbow.y, tx, ty, '#F87171');
      }

      // Left elbow: fix > 0 → กางออกด้านซ้าย (outward = -right) ; fix < 0 → หุบเข้า
      if (showLeftGuide && Math.abs(fb.fix_elbow_l) > ELBOW_TOL) {
        const sign    = fb.fix_elbow_l > 0 ? -1 : 1;  // outward = leftward = -right
        const arrowPx = Math.min(80, Math.abs(fb.fix_elbow_l) * 2.5);
        const tx = lElbow.x + sign * rnx * arrowPx;
        const ty = lElbow.y + sign * rny * arrowPx;
        drawArrow(ctx, lElbow.x, lElbow.y, tx, ty, '#F87171');
      }

      // ── Finger Warnings ──────────────────────────────────────────────────
      // Right hand (visual right of mirrored screen)
      if (showRightGuide && !(fb.fingers_ok_r ?? true) && rHand.length >= 21) {
        const label = customPose
          ? (customPose.rightHandJeeb ? 'จีบไม่ถูกต้อง!' : 'ชิดมือ!')
          : (practiceMode === 'jib' ? 'จีบไม่ถูกต้อง!' : 'ชิดมือ!');
        const wx = rHand.length ? (1 - rHand[0].x) * W : rWrist.x;
        const wy = rHand.length ? rHand[0].y * H : rWrist.y;
        drawWarningIcon(ctx, wx, wy - 50, label);
      }
      // Left hand (visual left of mirrored screen)
      if (showLeftGuide && !(fb.fingers_ok_l ?? true) && lHand.length >= 21) {
        const label = customPose
          ? (customPose.leftHandJeeb ? 'จีบไม่ถูกต้อง!' : 'ชิดมือ!')
          : (practiceMode === 'jib' ? 'จีบไม่ถูกต้อง!' : 'ชิดมือ!');
        const wx = lHand.length ? (1 - lHand[0].x) * W : lWrist.x;
        const wy = lHand.length ? lHand[0].y * H : lWrist.y;
        drawWarningIcon(ctx, wx, wy - 50, label);
      }

      // ไม่ใช้การจีบในท่าตั้งวง จึงไม่ต้องแสดงลูกศรจีบ
    };

    render();
    return () => { if (rafRef.current) cancelAnimationFrame(rafRef.current); };
  }, [cameraActive, callAPI, targetPose]);

  // ─────────────────────────────────────────────────────────────────────────
  // Canvas drawing helpers
  // ─────────────────────────────────────────────────────────────────────────
  function drawSkeleton(
    ctx: CanvasRenderingContext2D,
    lms: { x: number; y: number }[],
    W: number, H: number,
  ) {
    const p = (i: number): Pt => ({ x: (1 - lms[i].x) * W, y: lms[i].y * H });
    const edges = [[11,12],[11,13],[13,15],[12,14],[14,16],[11,23],[12,24],[23,24]];
    ctx.save();
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    edges.forEach(([a, b]) => {
      if (!lms[a] || !lms[b]) return;
      const start = p(a);
      const end = p(b);
      ctx.beginPath();
      ctx.moveTo(start.x, start.y);
      ctx.lineTo(end.x, end.y);
      ctx.strokeStyle = 'rgba(5, 8, 18, 0.88)';
      ctx.lineWidth = 9;
      ctx.stroke();
      ctx.strokeStyle = '#FCD34D';
      ctx.lineWidth = 4.5;
      ctx.stroke();
    });
    [11,12,13,14,15,16,23,24].forEach(i => {
      if (!lms[i]) return;
      const pt = p(i);
      ctx.beginPath(); ctx.arc(pt.x, pt.y, 6.5, 0, Math.PI*2);
      ctx.fillStyle = '#FCD34D'; ctx.fill();
      ctx.strokeStyle = '#FFFDF5'; ctx.lineWidth = 2; ctx.stroke();
    });
    ctx.restore();
  }

  function drawHandDots(
    ctx: CanvasRenderingContext2D,
    hand: { x: number; y: number }[],
    W: number, H: number, color: string,
  ) {
    const edges = [
      [0,1],[1,2],[2,3],[3,4],[0,5],[5,6],[6,7],[7,8],
      [0,9],[9,10],[10,11],[11,12],[0,13],[13,14],[14,15],[15,16],
      [0,17],[17,18],[18,19],[19,20],[5,9],[9,13],[13,17],
    ];
    ctx.save();
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    edges.forEach(([a, b]) => {
      if (!hand[a] || !hand[b]) return;
      ctx.beginPath();
      ctx.moveTo((1-hand[a].x)*W, hand[a].y*H);
      ctx.lineTo((1-hand[b].x)*W, hand[b].y*H);
      ctx.strokeStyle = 'rgba(5, 8, 18, 0.9)';
      ctx.lineWidth = 6;
      ctx.stroke();
      ctx.strokeStyle = color;
      ctx.lineWidth = 3.2;
      ctx.stroke();
    });
    hand.forEach(lm => {
      ctx.beginPath(); ctx.arc((1-lm.x)*W, lm.y*H, 4.5, 0, Math.PI*2);
      ctx.fillStyle = color; ctx.fill();
      ctx.strokeStyle = '#FFF'; ctx.lineWidth = 1.2; ctx.stroke();
    });
    ctx.restore();
  }

  function drawWarningIcon(ctx: CanvasRenderingContext2D, x: number, y: number, label?: string) {
    // Background circle
    ctx.shadowColor = '#EF4444';
    ctx.shadowBlur = 12;
    ctx.beginPath();
    ctx.arc(x, y, 18, 0, 2 * Math.PI);
    ctx.fillStyle = 'rgba(239,68,68,0.92)';
    ctx.fill();
    ctx.lineWidth = 2;
    ctx.strokeStyle = '#FFFFFF';
    ctx.stroke();
    ctx.shadowBlur = 0;

    // Exclamation mark
    ctx.fillStyle = '#FFFFFF';
    ctx.font = 'bold 22px Arial';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText('!', x, y + 1);

    // Label text below icon
    if (label) {
      ctx.font = 'bold 12px Arial';
      ctx.fillStyle = '#FCA5A5';
      ctx.textBaseline = 'top';
      ctx.fillText(label, x, y + 22);
    }
  }

  function drawArrow(
    ctx: CanvasRenderingContext2D,
    fx: number, fy: number,
    tx: number, ty: number,
    color: string,
  ) {
    const dx = tx - fx, dy = ty - fy;
    const dist = Math.hypot(dx, dy);
    if (dist < 10) return;

    // ตรีโกณมิติ: คำนวณมุมทิศทาง
    const angle  = Math.atan2(dy, dx);
    const len    = Math.min(dist, 85);
    const ex     = fx + Math.cos(angle) * len;
    const ey     = fy + Math.sin(angle) * len;

    ctx.shadowBlur = 0; // No glow per user request
    ctx.strokeStyle = color; ctx.lineWidth = 5; ctx.lineCap = 'round';
    ctx.globalAlpha = 0.85;
    ctx.beginPath(); ctx.moveTo(fx, fy); ctx.lineTo(ex, ey); ctx.stroke();
    ctx.globalAlpha = 1;

    // Arrowhead
    const HL = 16;
    ctx.fillStyle = color;
    ctx.beginPath();
    ctx.moveTo(ex, ey);
    ctx.lineTo(ex - HL * Math.cos(angle - Math.PI/6), ey - HL * Math.sin(angle - Math.PI/6));
    ctx.lineTo(ex - HL * Math.cos(angle + Math.PI/6), ey - HL * Math.sin(angle + Math.PI/6));
    ctx.closePath(); ctx.fill();
  }



  // ─────────────────────────────────────────────────────────────────────────
  // Render
  // ─────────────────────────────────────────────────────────────────────────
  const activeCoachCaption = voiceCaption;

  return (
    <div id="step-3-practice-overlay" className={`fixed inset-0 z-50 flex flex-col overflow-hidden bg-[#0A0A0A] ${activityMode === 'test' ? 'wanna-activity-test' : 'wanna-activity-practice'}`}>
      <ThemeBackdrop theme={theme} />

      {/* Header */}
      <div className="relative z-[100] flex shrink-0 items-center justify-between border-b border-wanna-gold/15 bg-[#101115] px-4 py-3 shadow-[0_10px_30px_rgba(0,0,0,0.32)]">
        <div className="flex items-center gap-3">
          <div className="w-8 h-8 rounded-full bg-wanna-gold/10 border border-wanna-gold/30 flex items-center justify-center text-wanna-gold">
            <Sparkles size={15} />
          </div>
          <div>
            <h2 className="font-formal text-sm font-bold text-neutral-200">{activityMode === 'test' ? 'ทดสอบ' : 'ฝึกปฏิบัติ'}ท่า {effectivePoseName}</h2>
            <p className="text-[10px] text-wanna-gold/80 font-medium">
              {customPose ? 'ท่ารำที่คุณครูกำหนดขึ้นเอง' : 'การตรวจท่ารำอาจคลาดเคลื่อน ใช้เป็นแนวทางในการฝึก'}
            </p>
          </div>
        </div>
        <button aria-label="ปิดโหมดฝึก" onClick={onClose} className="p-1.5 rounded-full hover:bg-neutral-800 text-neutral-400 hover:text-red-400 transition-colors">
          <X size={18} />
        </button>
      </div>

      {/* Content */}
      <div className="relative z-10 flex-1 overflow-y-auto flex flex-col">
        <AnimatePresence mode="wait">

          {/* ── INTRO ─────────────────────────────────────────────────────── */}
          {phase === 'intro' && (
            <motion.div key="intro" initial={{ opacity:0, y:16 }} animate={{ opacity:1, y:0 }} exit={{ opacity:0, y:-16 }}
              className="mx-auto flex max-w-3xl flex-col items-center gap-6 px-4 py-8">

              <div className="wanna-glass-panel wanna-pattern-surface grid w-full items-center gap-5 rounded-3xl border-wanna-gold/25 p-5 text-left sm:grid-cols-[150px_minmax(0,1fr)] sm:p-6">
                <div className="mx-auto flex h-44 w-36 items-end justify-center overflow-hidden">
                  <img
                    src="/study/emblem.svg"
                    alt="น้องวันนาอธิบายวิธีฝึก"
                    className="h-full w-full object-contain object-bottom drop-shadow-[0_12px_22px_rgba(0,0,0,0.55)]"
                  />
                </div>
                <div>
                  <p className="text-[10px] font-bold uppercase tracking-[0.18em] text-wanna-gold">คำแนะนำก่อนเปิดกล้อง</p>
                  <h3 className="mt-1 font-formal text-xl font-bold text-neutral-100">
                    {customPose ? `${activityMode === 'test' ? 'วิธีทดสอบ' : 'วิธีฝึก'}ท่า ${effectivePoseName}` : 'วิธีผ่านด่านแบบย่อ'}
                  </h3>
                  {customPose?.description ? (
                    <div className="mt-2 rounded-xl bg-black/30 border border-white/5 p-3 text-xs leading-relaxed text-neutral-300">
                      <strong className="text-wanna-gold block mb-1">คำแนะนำจากคุณครู:</strong>
                      {customPose.description}
                    </div>
                  ) : null}
                  <ol className="mt-3 space-y-2 text-xs leading-relaxed text-neutral-300">
                    <li><strong className="text-wanna-gold">1.</strong> จัดกล้องให้เห็นศีรษะ แขน มือ และช่วงสะโพกชัดเจน</li>
                    <li><strong className="text-wanna-gold">2.</strong> ทำท่า <strong className="text-neutral-100">{effectivePoseName}</strong> ตามคำอธิบายในคลังคำศัพท์ แล้วปรับตามลูกศรหรือคำแนะนำ</li>
                    <li><strong className="text-wanna-gold">3.</strong> เมื่อท่าถูกต้อง ให้ค้างไว้ 5 วินาที และทำให้สำเร็จภายใน 30 วินาทีเพื่อผ่านด่าน</li>
                  </ol>
                </div>
              </div>

              <div className="max-w-xl rounded-2xl border border-amber-100/20 bg-black/35 p-5 text-center text-sm leading-7 text-neutral-100">
                <p>ระบบตรวจท่ารำยังไม่แม่นยำทั้งหมด ใช้คำแนะนำประกอบการฝึกและสอบถามครูเมื่อไม่แน่ใจ</p>
                <p>{predictionPath
                  ? 'ระบบจะส่งเฉพาะค่ามุมและพิกัดไปยัง Flask บนเครื่องนี้'
                  : 'ภาพและพิกัดจะประมวลผลในเบราว์เซอร์เท่านั้น'}</p>
                {!hasVision && <p className="mt-3 text-amber-200">โหมดนี้ต้องใช้โมเดล MediaPipe ในเครื่อง เรียก <code dir="ltr">npm run vision:setup</code> จากโฟลเดอร์โครงการ แล้วเริ่มเว็บใหม่ ระหว่างนี้ใช้คลังคำศัพท์และแบบทดสอบได้</p>}
                {modelError && <p role="alert">โหลดโมเดลไม่ได้ ตรวจไฟล์ใน public/vision แล้วเปิดหน้านี้ใหม่</p>}
              </div>
              {hasVision && !modelError && (
                <button id="step3-start-btn" disabled={!mpReady} onClick={() => setPhase('practice')}
                  className="flex items-center gap-3 rounded-2xl bg-wanna-gold px-8 py-4 text-sm font-bold text-neutral-950 hover:bg-wanna-gold-hover disabled:opacity-60">
                  <Camera size={18} />
                  <span>{mpReady ? 'เปิดกล้องและเริ่มฝึก' : 'กำลังเตรียมระบบตรวจจับท่าทาง'}</span>
                  <ChevronRight size={16} />
                </button>
              )}
            </motion.div>
          )}

          {/* ── PRACTICE ──────────────────────────────────────────────────── */}
          {phase === 'practice' && (
            <motion.div key="practice" initial={{ opacity:0 }} animate={{ opacity:1 }} exit={{ opacity:0 }}
              className="relative flex-1 min-h-0 grid grid-cols-1 overflow-hidden bg-[#062448] lg:grid-cols-5">

              {/* Left: Reference + Feedback */}
              <div className="lg:col-span-2 flex flex-col bg-[#0D0D0D] border-r border-wanna-border relative">
                <div className="relative flex-1 min-h-0 overflow-hidden">
                  {actualRefImage ? (
                    <img src={actualRefImage} alt="ต้นแบบ" style={{ objectPosition }} className="absolute inset-0 w-full h-full object-cover bg-neutral-950" />
                  ) : (
                    <div className="study-plate"><img src="/study/emblem.svg" alt="" /><span>{effectivePoseName}</span></div>
                  )}
                  <div className="absolute inset-0 bg-gradient-to-t from-[#0D0D0D] via-transparent to-transparent pointer-events-none" />

                </div>
              </div>

              {/* Right: Camera + Canvas */}
              <div className="wanna-camera-shell relative flex flex-col overflow-hidden rounded-[1.75rem] lg:col-span-3">

                {/* Countdown overlay */}
                <AnimatePresence>
                  {isPerfect && (
                    <motion.div key="cd" initial={{ opacity:0, scale:0.5, y: -20 }} animate={{ opacity:1, scale:1, y: 0 }} exit={{ opacity:0, scale:0.5 }}
                      className="absolute top-10 left-0 right-0 flex justify-center z-30">
                      <div className="bg-emerald-500 text-[#0A0A0A] font-bold px-12 py-4 rounded-3xl flex flex-col items-center gap-1 shadow-[0_0_50px_rgba(16,185,129,0.8)] border-4 border-emerald-200">
                        <span className="text-xl tracking-wide">ค้างท่าไว้!</span>
                        <span className="text-7xl tabular-nums leading-none">{countdown}</span>
                      </div>
                    </motion.div>
                  )}
                </AnimatePresence>

                {/* Large readable coaching caption, presented as Wanna speaking. */}
                <AnimatePresence mode="wait">
                  {activeCoachCaption && !isPerfect && (
                    <div className="pointer-events-none absolute inset-x-3 bottom-3 z-30 sm:inset-x-6 sm:bottom-6">
                      <motion.aside
                        key={activeCoachCaption}
                        initial={{ opacity: 0, y: 20, scale: 0.94 }}
                        animate={{ opacity: 1, y: 0, scale: 1 }}
                        exit={{ opacity: 0, y: 12, scale: 0.96 }}
                        transition={{ type: 'spring', stiffness: 300, damping: 24 }}
                        role="alert"
                        aria-live="assertive"
                        className="mx-auto flex w-full max-w-3xl items-end justify-center gap-1 sm:gap-3"
                      >
                        <img
                          src="/study/emblem.svg"
                          alt="น้องวันนากำลังให้คำแนะนำ"
                          className="wanna-talking-avatar h-28 w-24 shrink-0 object-contain object-bottom drop-shadow-[0_12px_20px_rgba(0,0,0,0.7)] sm:h-44 sm:w-36"
                        />
                        <div className="wanna-speech-bubble mb-3 min-w-0 rounded-3xl border-2 border-red-400/85 bg-[#111827]/95 px-4 py-3 text-red-200 [--wanna-bubble-tail:#111827] shadow-[0_14px_45px_rgba(190,24,45,0.38)] backdrop-blur-md sm:mb-7 sm:px-7 sm:py-5">
                          <div className="mb-1 flex items-center justify-center gap-2 text-[10px] font-extrabold uppercase tracking-[0.18em] text-white/75 sm:text-xs">
                            <span>น้องวันนาแนะนำ</span>
                            <span className="wanna-speaking-dots" aria-hidden="true"><i /><i /><i /></span>
                          </div>
                          <p className="text-center text-lg font-extrabold leading-snug drop-shadow-[0_2px_3px_rgba(0,0,0,0.95)] sm:text-2xl lg:text-3xl">
                            {activeCoachCaption}
                          </p>
                        </div>
                      </motion.aside>
                    </div>
                  )}
                </AnimatePresence>

                {/* Camera error */}
                {cameraError && (
                  <div className="absolute inset-0 flex items-center justify-center z-20 bg-black/90 p-6">
                    <div className="bg-red-950/40 border border-red-500/30 rounded-2xl p-6 max-w-sm text-center space-y-3">
                      <AlertCircle size={32} className="text-red-400 mx-auto" />
                      <p className="text-sm text-red-300 leading-relaxed">{cameraError}</p>
                      <button onClick={() => { setCameraError(null); startCamera(); }}
                        className="px-5 py-2 bg-wanna-gold hover:bg-wanna-gold-hover text-[#0A0A0A] font-bold rounded-xl text-xs">
                        ลองใหม่
                      </button>
                    </div>
                  </div>
                )}

                {/* Loading */}
                {cameraLoading && (
                  <div className="absolute inset-0 flex flex-col items-center justify-center z-20 bg-black/80 gap-3">
                    <div className="w-10 h-10 rounded-full border-2 border-wanna-gold/30 border-t-wanna-gold animate-spin" />
                    <p className="text-xs text-neutral-400">กำลังเปิดกล้อง…</p>
                  </div>
                )}
                <video ref={bindPracticeVideo} playsInline muted
                  className="absolute inset-0 h-full w-full object-contain will-change-transform"
                  style={{ transform: 'scale(-1.12, 1.12)' }} />

                <canvas ref={canvasRef} width={640} height={480}
                  className="absolute inset-0 z-[13] h-full w-full object-contain pointer-events-none will-change-transform"
                  style={{ transform: 'scale(1.12)' }} />

              </div>
            </motion.div>
          )}

          {/* ── RESULT ────────────────────────────────────────────────────── */}
          {phase === 'result' && (
            <motion.div key="result" initial={{ opacity:0, scale:0.95 }} animate={{ opacity:1, scale:1 }} exit={{ opacity:0 }}
              className="max-w-md mx-auto px-4 py-12 flex flex-col items-center gap-6 text-center">

              <div className="w-24 h-24 rounded-full bg-wanna-gold/10 border-2 border-wanna-gold/30 flex items-center justify-center text-wanna-gold shadow-inner">
                <Award size={42} />
              </div>

              <div className="space-y-2">
                <h3 className="font-formal text-2xl font-bold bg-gradient-to-r from-gold-100 via-wanna-gold to-gold-100 bg-clip-text text-transparent">
                  {stars === 3 ? 'ผ่านด่านแล้วค่ะ!' : 'ยังไม่ผ่านเกณฑ์'}
                </h3>
                <p className="text-sm text-neutral-400 leading-relaxed">
                  {stars === 3
                    ? `ระบบตรวจพบว่าท่า ${poseName} เข้าเกณฑ์เบื้องต้นภายใน ${elapsedTime} วินาที`
                    : `คุณทำท่า ${poseName} สำเร็จใน ${elapsedTime} วินาที (ต้องทำได้ภายใน 30 วินาทีถึงจะผ่าน)`}
                </p>
              </div>

              <div className="flex gap-4 my-2">
                {[1, 2, 3].map(s => (
                  <div key={s} className="relative">
                    <Award size={48} className={s <= stars ? 'text-wanna-gold drop-shadow-[0_0_15px_rgba(197,160,40,0.8)]' : 'text-neutral-700'} />
                  </div>
                ))}
              </div>

              <div className="w-full bg-wanna-card border border-wanna-border rounded-2xl p-6 space-y-4">
                <div className="flex items-start gap-2.5 bg-neutral-900/50 border border-neutral-800 rounded-xl p-3.5 text-xs text-neutral-300 text-left leading-relaxed">
                  <Sparkles size={14} className="text-wanna-gold mt-0.5 shrink-0" />
                  <span>{stars === 3
                    ? activityMode === 'test'
                      ? 'ผลการทดสอบนี้ใช้สำหรับประเมินท่ารำในคลังคำศัพท์ และไม่กระทบความคืบหน้าหลักค่ะ'
                      : 'กดปุ่มกลับเพื่อจบการฝึก ผลที่ได้เป็นเพียงคำแนะนำเบื้องต้น'
                    : activityMode === 'test'
                      ? 'ลองทดสอบอีกครั้งเพื่อปรับคะแนนให้ดีขึ้นนะคะ'
                      : 'ฝึกฝนใหม่เพื่อทำเวลาให้ดีขึ้นนะคะ สู้ๆ ค่ะ!'} </span>
                </div>
              </div>

              {stars === 3 ? (
                <button onClick={() => { onComplete(3); onClose(); }}
                  className="w-full py-4 bg-wanna-gold hover:bg-wanna-gold-hover text-[#0A0A0A] font-bold rounded-2xl text-sm uppercase tracking-wider transition-all shadow-md active:scale-95">
                  {activityMode === 'test' ? 'กลับสู่คลังคำศัพท์' : 'กลับสู่เส้นทางการเรียนรู้'}
                </button>
              ) : (
                <div className="flex w-full gap-3">
                  <button onClick={() => { setPhase('practice'); }}
                    className="flex-1 py-4 bg-wanna-gold hover:bg-wanna-gold-hover text-[#0A0A0A] font-bold rounded-2xl text-sm uppercase tracking-wider transition-all shadow-md active:scale-95">
                    ลองอีกครั้ง
                  </button>
                  <button onClick={onClose}
                    className="flex-1 py-4 bg-transparent border border-wanna-border hover:bg-wanna-border/50 text-neutral-300 font-bold rounded-2xl text-sm uppercase tracking-wider transition-all shadow-md active:scale-95">
                    ออกไปพัก
                  </button>
                </div>
              )}
            </motion.div>
          )}

        </AnimatePresence>
      </div>

    </div>
  );
}
