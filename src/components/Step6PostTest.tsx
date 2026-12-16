import { useState, useEffect, useRef, useCallback } from 'react';
import { motion } from 'motion/react';
import {
  X, Heart, AlertCircle, Award, Camera, Ban, Timer, Zap, Target, Lightbulb, PartyPopper
} from 'lucide-react';
import {
  getJibGeometryTargets,
  buildJibFeedback,
  checkJibPosePerfect,
  computeJibExamScore,
} from '../utils/jibPoseLogic';
import {
  PoseLandmarker, HandLandmarker, FilesetResolver,
} from '@mediapipe/tasks-vision';
import type { QuizQuestion } from '../data/chapterQuizzes';
import type { CustomPose } from '../types/customPose';
import {
  evaluateCustomPoseFrameSync,
  computeCustomPoseExamScore,
  buildCustomPoseFeedbackComments,
} from '../utils/customPoseInference';
import { recordActivity } from '../services/progressService';
import ThemeBackdrop, { type LessonTheme } from './ThemeBackdrop';
import { playWannaFeedback } from '../services/wannaFeedbackService';

// Types
type Pt = { x: number; y: number };
type Pt3D = { x: number; y: number; z?: number };

interface TargetState {
  rx: number; ry: number;
  lx: number; ly: number;
  elbow_r: number; elbow_l: number;
}

interface AIFeedback {
  fix_elbow_r: number;
  fix_elbow_l: number;
  fix_hand_rx: number;
  fix_hand_ry: number;
  fix_hand_lx: number;
  fix_hand_ly: number;
  fingers_ok_r: boolean;
  fingers_ok_l: boolean;
}


const ELBOW_TOL = 10;
const HAND_TOL  = 0.08;   // normalized units

interface Question {
  id: number;
  text: string;
  options: {
    key: 'ก' | 'ข' | 'ค' | 'ง';
    text: string;
    image?: string;
    imageAlt?: string;
  }[];
  correctAnswer: 'ก' | 'ข' | 'ค' | 'ง';
}

export interface PracticalPose {
  name: string;
  targetPose: number;
}

function getWongGeometryTargets(targetPose: number, poseLms: { x: number; y: number }[]): TargetState {
  const rSh = poseLms[12] ?? { x: 0.35, y: 0.35 };
  const lSh = poseLms[11] ?? { x: 0.65, y: 0.35 };
  const shWidth = Math.abs(lSh.x - rSh.x) || 0.3;

  if (targetPose === 1) {
    return {
      rx: rSh.x - shWidth * 1.0, ry: rSh.y - shWidth * 0.2,
      lx: lSh.x + shWidth * 1.0, ly: lSh.y - shWidth * 0.2,
      elbow_r: 145, elbow_l: 145,
    };
  }
  if (targetPose === 2) {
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
  return {
    rx: rSh.x - shWidth * 0.8, ry: rSh.y - shWidth * 0.8,
    lx: lSh.x + shWidth * 0.8, ly: lSh.y - shWidth * 0.8,
    elbow_r: 135, elbow_l: 135,
  };
}

function getGeometryTargets(targetPose: number, poseLms: { x: number; y: number }[], practiceMode: 'wong' | 'jib'): TargetState {
  if (practiceMode === 'wong') {
    return getWongGeometryTargets(targetPose, poseLms);
  }
  return getJibGeometryTargets(targetPose, poseLms);
}

function shuffleArray<T>(array: T[]): T[] {
  const newArr = [...array];
  for (let i = newArr.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [newArr[i], newArr[j]] = [newArr[j], newArr[i]];
  }
  return newArr;
}

function drawWarningIcon(ctx: CanvasRenderingContext2D, x: number, y: number, label?: string) {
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

  ctx.fillStyle = '#FFFFFF';
  ctx.font = 'bold 22px Arial';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText('!', x, y + 1);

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

  const angle  = Math.atan2(dy, dx);
  const len    = Math.min(dist, 85);
  const ex     = fx + Math.cos(angle) * len;
  const ey     = fy + Math.sin(angle) * len;

  ctx.shadowBlur = 0;
  ctx.strokeStyle = color; ctx.lineWidth = 5; ctx.lineCap = 'round';
  ctx.globalAlpha = 0.85;
  ctx.beginPath(); ctx.moveTo(fx, fy); ctx.lineTo(ex, ey); ctx.stroke();
  ctx.globalAlpha = 1;

  const HL = 16;
  ctx.fillStyle = color;
  ctx.beginPath();
  ctx.moveTo(ex, ey);
  ctx.lineTo(ex - HL * Math.cos(angle - Math.PI/6), ey - HL * Math.sin(angle - Math.PI/6));
  ctx.lineTo(ex - HL * Math.cos(angle + Math.PI/6), ey - HL * Math.sin(angle + Math.PI/6));
  ctx.closePath(); ctx.fill();
}

function dist3D(a: Pt3D, b: Pt3D) {
  return Math.hypot(a.x - b.x, a.y - b.y, (a.z || 0) - (b.z || 0));
}

function calcAngle(a: Pt, b: Pt, c: Pt): number {
  const ab = { x: a.x - b.x, y: a.y - b.y };
  const cb = { x: c.x - b.x, y: c.y - b.y };
  const dot  = ab.x * cb.x + ab.y * cb.y;
  const mag  = Math.sqrt(ab.x**2 + ab.y**2) * Math.sqrt(cb.x**2 + cb.y**2);
  return mag === 0 ? 0 : (Math.acos(Math.max(-1, Math.min(1, dot / mag))) * 180) / Math.PI;
}

function isPalmFacingCamera(hand: Pt3D[], isLeftHand: boolean): boolean {
  if (hand.length < 21) return true;
  const ax = hand[5].x - hand[0].x, ay = hand[5].y - hand[0].y;
  const bx = hand[17].x - hand[0].x, by = hand[17].y - hand[0].y;
  const normalZ = ax * by - ay * bx;

  // MediaPipe Tasks HandLandmarker returns "Right"=camera-right (person's LEFT)
  // so isLeftHand is already corrected at call site — just check sign of normal
  // Palm facing camera: for person's right hand normalZ < 0, left hand normalZ > 0
  // (in raw non-mirrored camera coordinates where x=0 is camera-left)
  if (Math.abs(normalZ) > 0.008) {
    return isLeftHand ? (normalZ > 0) : (normalZ < 0);
  }
  // Fallback: use z-depth of thumb vs pinky base
  const thumbZ = (hand[2].z ?? 0) + (hand[3].z ?? 0) + (hand[4].z ?? 0);
  const pinkyZ = (hand[17].z ?? 0) + (hand[18].z ?? 0) + (hand[19].z ?? 0);
  return isLeftHand ? (thumbZ > pinkyZ) : (thumbZ < pinkyZ);
}

function checkFingers(hand: Pt3D[], isLeftHand: boolean, skipPalmCheck: boolean = false): boolean {
  if (hand.length < 21) return false;
  const handSize = dist3D(hand[0], hand[9]);
  if (handSize < 0.02) return false; // hand too small / not detected properly

  if (!skipPalmCheck) {
    const palmOk = isPalmFacingCamera(hand, isLeftHand);
    if (!palmOk) return false;
  }

  // Relaxed straightness: ratio of direct tip-to-MCP distance vs sum of bone segments
  // 0.82 is forgiving of slight bends that occur at camera angles
  function isStraight(mcp: number, pip: number, dip: number, tip: number) {
    const straightLen = dist3D(hand[mcp], hand[tip]);
    const boneLen = dist3D(hand[mcp], hand[pip]) + dist3D(hand[pip], hand[dip]) + dist3D(hand[dip], hand[tip]);
    return boneLen > 0 && (straightLen / boneLen) > 0.82;
  }

  const idxStraight  = isStraight(5, 6, 7, 8);
  const midStraight  = isStraight(9, 10, 11, 12);
  const ringStraight = isStraight(13, 14, 15, 16);
  const pkyStraight  = isStraight(17, 18, 19, 20);

  // Require at least 3 of 4 fingers to be straight (tolerates 1 slightly bent)
  const straightCount = [idxStraight, midStraight, ringStraight, pkyStraight].filter(Boolean).length;
  if (straightCount < 3) return false;

  // Closeness between adjacent finger tips — relaxed to 0.32 of hand size
  const CLOSE_THR = handSize * 0.32;
  const d8_12  = dist3D(hand[8],  hand[12]);
  const d12_16 = dist3D(hand[12], hand[16]);
  const d16_20 = dist3D(hand[16], hand[20]);

  // Require at least 2 of 3 inter-finger gaps to be close (more forgiving)
  const closeCount = [d8_12 < CLOSE_THR, d12_16 < CLOSE_THR, d16_20 < CLOSE_THR].filter(Boolean).length;
  return closeCount >= 2;
}

interface Step6PostTestProps {
  theoryQuestions?: QuizQuestion[];
  practicalPoses?: PracticalPose[];
  practiceMode?: 'wong' | 'jib' | 'custom';
  customPose?: CustomPose;
  unitNumber?: number;
  unitLabel?: string;
  practicalCountLabel?: string;
  finalTitle?: string;
  finalDescription?: string;
  onComplete: (score: number) => void;
  onClose: () => void;
  theme?: LessonTheme;
  practicalOnly?: boolean;
  session?: { uid?: string | null; email: string | null };
}

export default function Step6PostTest({
  theoryQuestions = [],
  practicalPoses = [],
  practiceMode = 'wong',
  customPose,
  unitLabel = '',
  practicalCountLabel = '',
  finalTitle = 'ผ่านการทดสอบแล้วค่ะ!',
  finalDescription = 'ผลการประเมินทักษะท่ารำของคุณ',
  onComplete,
  onClose,
  theme = 'loykratong',
  practicalOnly = false,
  session,
}: Step6PostTestProps) {
  // Mode selection: 'intro' | 'theory' | 'game_over' | 'practical_intro' | 'practical' | 'practical_failed' | 'final_result'
  const [phase, setPhase] = useState<'intro' | 'theory' | 'game_over' | 'practical_intro' | 'practical' | 'practical_failed' | 'final_result'>(() => {
    return practicalOnly ? 'practical_intro' : 'intro';
  });

  // Theory Quiz States
  const [questionQueue, setQuestionQueue] = useState<Question[]>([]);
  const [currentQueueIndex, setCurrentQueueIndex] = useState(0);
  const [selectedOptionKey, setSelectedOptionKey] = useState<'ก' | 'ข' | 'ค' | 'ง' | null>(null);
  const [lives, setLives] = useState(3);
  const [wrongFeedbackMsg, setWrongFeedbackMsg] = useState<string | null>(null);
  const theoryCorrectRef = useRef(0);
  const theoryAttemptsRef = useRef(0);

  // Practical Exam States
  const [practicalPoseIndex, setPracticalPoseIndex] = useState(0);
  const practicalPoseIndexRef = useRef(0); // Mirror ref to avoid stale closure
  const [timer, setTimer] = useState(30);
  const [cameraLoading, setCameraLoading] = useState(false);
  const [cameraActive, setCameraActive] = useState(false);
  const [cameraError, setCameraError] = useState<string | null>(null);
  const [mpReady, setMpReady] = useState(false);
  const [practicalLives, setPracticalLives] = useState(3);
  const [currentScore, setCurrentScore] = useState(0);
  const [perfectCountdown, setPerfectCountdown] = useState<number | null>(null);
  const [lastAttemptPassed, setLastAttemptPassed] = useState(false);
  const isPosePerfectRef = useRef(false);

  // Refs for Practical Camera
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const failedCanvasRef = useRef<HTMLCanvasElement | null>(null); // For failure feedback screen overlay
  const streamRef = useRef<MediaStream | null>(null);
  const poseLmRef = useRef<PoseLandmarker | null>(null);
  const handLmRef = useRef<HandLandmarker | null>(null);
  const rafRef = useRef<number | null>(null);
  const timerIntervalRef = useRef<NodeJS.Timeout | null>(null);
  const terminalFeedbackTimerRef = useRef<number | null>(null);
  // Flag to prevent double-evaluation
  const evaluatedRef = useRef(false);
  // Temporal smoothing buffers for finger detection stability (5-frame window)
  const fingerBufR = useRef<boolean[]>([]);
  const fingerBufL = useRef<boolean[]>([]);
  const FINGER_BUF_SIZE = 5;
  const FINGER_BUF_PASS = 3; // need at least 3/5 frames to pass

  // Real-time Pose State Refs
  const poseFeedbackRef = useRef<AIFeedback>({
    fix_elbow_r: 0, fix_elbow_l: 0,
    fix_hand_rx: 0, fix_hand_ry: 0,
    fix_hand_lx: 0, fix_hand_ly: 0,
    fingers_ok_r: false, fingers_ok_l: false
  });
  const maxScoreRef = useRef(0);
  const practicalScoresRef = useRef<number[]>([]);

  // Failure screen peak references
  const bestFrameImgRef = useRef<string | null>(null);
  const bestFrameSizeRef = useRef({ width: 640, height: 480 });
  const bestPoseLmsRef = useRef<any[]>([]);
  const bestLHandRef = useRef<any[]>([]);
  const bestRHandRef = useRef<any[]>([]);
  const bestFeedbackRef = useRef<AIFeedback | null>(null);

  const effectivePracticalPoses = (practiceMode === 'custom' && customPose)
    ? [{ name: customPose.name, targetPose: 0 }]
    : practicalPoses;

  const posesToTest = effectivePracticalPoses;
  const posesToTestRef = useRef(effectivePracticalPoses);
  useEffect(() => {
    posesToTestRef.current = effectivePracticalPoses;
  }, [effectivePracticalPoses]);

  // ── Theory Initialization ──────────────────────────────────────────────
  const startTheoryQuiz = () => {
    if (terminalFeedbackTimerRef.current !== null) {
      window.clearTimeout(terminalFeedbackTimerRef.current);
      terminalFeedbackTimerRef.current = null;
    }
    // Keep each question, its answer key, and its shuffled choices together for
    // the whole attempt. This prevents a queue append from reshuffling the
    // currently displayed choices while wrong-answer feedback is still open.
    const shuffledQuestions = shuffleArray(theoryQuestions).map((question) => ({
      ...question,
      options: shuffleArray(question.options),
    }));
    setQuestionQueue(shuffledQuestions);
    setCurrentQueueIndex(0);
    setLives(3);
    setSelectedOptionKey(null);
    setWrongFeedbackMsg(null);
    theoryCorrectRef.current = 0;
    theoryAttemptsRef.current = 0;
    practicalScoresRef.current = [];
    setPhase('theory');
  };

  const startPracticalOnlyExam = () => {
    practicalScoresRef.current = [];
    theoryCorrectRef.current = 0;
    theoryAttemptsRef.current = 0;
    setPracticalPoseIndex(0);
    setPracticalLives(3);
    setPhase('practical_intro');
  };

  const currentTheoryQuestion = questionQueue[currentQueueIndex] ?? null;

  const handleSelectOption = (key: 'ก' | 'ข' | 'ค' | 'ง') => {
    if (wrongFeedbackMsg !== null) return; // Wait for user to dismiss feedback
    setSelectedOptionKey(key);
  };

  const handleSubmitAnswer = () => {
    if (!selectedOptionKey || !currentTheoryQuestion) return;
    const currentQuestion = currentTheoryQuestion;
    theoryAttemptsRef.current += 1;

    if (selectedOptionKey === currentQuestion.correctAnswer) {
      playWannaFeedback('correct');
      theoryCorrectRef.current += 1;
      setSelectedOptionKey(null);
      // Correct!
      if (currentQueueIndex + 1 >= questionQueue.length) {
        // Clear theory quiz! Proceed to practical exam intro
        setPhase('practical_intro');
      } else {
        setCurrentQueueIndex(prev => prev + 1);
      }
    } else {
      // Incorrect!
      const newLives = lives - 1;
      setLives(newLives);

      playWannaFeedback('wrong');
      if (newLives <= 0) {
        // Let the answer cue finish before announcing that the whole attempt
        // did not pass. Starting a new attempt clears this pending cue.
        terminalFeedbackTimerRef.current = window.setTimeout(() => {
          playWannaFeedback('uncomplete');
          terminalFeedbackTimerRef.current = null;
        }, 2400);
      }

      // Append copy of this question to the end of the queue so it is repeated
      setQuestionQueue(prev => [...prev, currentQuestion]);

      if (newLives <= 0) {
        setPhase('game_over');
      } else {
        const selectedOption = currentQuestion.options.find((option) => option.key === selectedOptionKey);
        const selectedLabel = selectedOption ? ` “${selectedOption.text}”` : '';
        setWrongFeedbackMsg(`คำตอบ${selectedLabel} ยังไม่ถูกต้องค่ะ เสียหัวใจ 1 ดวง (เหลือ ${newLives} ดวง) ท้ายแบบทดสอบข้อนี้จะวนกลับมาถามซ้ำอีกครั้งนะคะ`);
      }
    }
  };

  const handleDismissWrongFeedback = () => {
    setWrongFeedbackMsg(null);
    setSelectedOptionKey(null);
    setCurrentQueueIndex(prev => prev + 1);
  };

  // ── MediaPipe Practical Loader ──────────────────────────────────────────
  useEffect(() => {
    let alive = true;
    (async () => {
      try {
        const vision = await FilesetResolver.forVisionTasks(
          '/vision/wasm',
        );
        const [pose, hand] = await Promise.all([
          PoseLandmarker.createFromOptions(vision, {
            baseOptions: {
              modelAssetPath: '/vision/pose_landmarker_full.task',
              delegate: 'GPU',
            },
            runningMode: 'VIDEO', numPoses: 1,
          }),
          HandLandmarker.createFromOptions(vision, {
            baseOptions: {
              modelAssetPath: '/vision/hand_landmarker.task',
              delegate: 'GPU',
            },
            runningMode: 'VIDEO', numHands: 2,
          }),
        ]);
        if (alive) {
          poseLmRef.current = pose;
          handLmRef.current = hand;
          setMpReady(true);
        }
      } catch (e) {
        console.error('MediaPipe load failed:', e);
      }
    })();
    return () => { alive = false; };
  }, []);

  // ── Camera Control ──────────────────────────────────────────────────────
  const startCamera = useCallback(async () => {
    setCameraLoading(true);
    setCameraError(null);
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
      streamRef.current = stream;
      if (videoRef.current) {
        videoRef.current.srcObject = stream;
        await new Promise<void>(res => {
          videoRef.current!.onloadedmetadata = () => {
            videoRef.current!.play();
            res();
          };
        });
        setCameraActive(true);
      }
    } catch {
      setCameraError('ไม่สามารถเข้าถึงกล้องได้ กรุณาอนุญาตสิทธิ์กล้องแล้วลองใหม่');
    } finally {
      setCameraLoading(false);
    }
  }, []);

  const stopCamera = useCallback(() => {
    streamRef.current?.getTracks().forEach(t => t.stop());
    streamRef.current = null;
    if (videoRef.current) videoRef.current.srcObject = null;
    if (rafRef.current) {
      cancelAnimationFrame(rafRef.current);
      rafRef.current = null;
    }
    setCameraActive(false);
  }, []);

  // Keep pose index ref in sync with state
  useEffect(() => {
    practicalPoseIndexRef.current = practicalPoseIndex;
  }, [practicalPoseIndex]);

  // ── Practical Loop Timer ────────────────────────────────────────────────
  const startPracticalTimer = useCallback(() => {
    setTimer(30);
    setPerfectCountdown(null);
    maxScoreRef.current = 0;
    setCurrentScore(0);
    evaluatedRef.current = false;
    let perfectSecs = 3;

    if (timerIntervalRef.current) clearInterval(timerIntervalRef.current);
    timerIntervalRef.current = setInterval(() => {
      // Check if perfect now (elbows within 8 deg, hands aligned, fingers ok, palm ok)
      if (isPosePerfectRef.current) {
        perfectSecs -= 1;
        setPerfectCountdown(perfectSecs);
        if (perfectSecs <= 0) {
          clearInterval(timerIntervalRef.current!);
          timerIntervalRef.current = null;
          setTimeout(() => evaluateAndSubmit(true), 0);
          return;
        }
      } else {
        perfectSecs = 3;
        setPerfectCountdown(null);
      }

      setTimer(prev => {
        if (prev <= 1) {
          clearInterval(timerIntervalRef.current!);
          timerIntervalRef.current = null;
          setTimeout(() => evaluateAndSubmit(false), 0);
          return 0;
        }
        return prev - 1;
      });
    }, 1000);
  }, []);  // eslint-disable-line react-hooks/exhaustive-deps

  const evaluateAndSubmit = useCallback((forcePass = false) => {
    if (evaluatedRef.current) return; // Prevent double evaluation
    evaluatedRef.current = true;

    stopCamera();
    if (timerIntervalRef.current) {
      clearInterval(timerIntervalRef.current);
      timerIntervalRef.current = null;
    }

    // Evaluate the final peak score
    const finalScore = forcePass ? 100 : Math.floor(maxScoreRef.current);
    setCurrentScore(finalScore);

    const passed = forcePass || finalScore >= 70;
    setLastAttemptPassed(passed);
    playWannaFeedback(passed ? 'complete' : 'uncomplete');

    if (passed) {
      practicalScoresRef.current[practicalPoseIndexRef.current] = finalScore;
      // Pass this pose! Go to feedback screen first so user sees their improvements.
      setPhase('practical_failed');
    } else {
      // Fail!
      const nextLives = Math.max(0, practicalLives - 1);
      setPracticalLives(nextLives);
      setPhase('practical_failed');
    }
  }, [stopCamera, practicalLives]);

  const getFinalCourseScore = () => {
    const theoryScore = theoryAttemptsRef.current > 0
      ? (theoryCorrectRef.current / theoryAttemptsRef.current) * 100
      : 0;
    const practicalScores = practicalScoresRef.current.filter(score => Number.isFinite(score));
    const practicalScore = practicalScores.length > 0
      ? practicalScores.reduce((sum, score) => sum + score, 0) / practicalScores.length
      : 0;
    return practicalOnly
      ? Math.round(practicalScore)
      : Math.round(theoryScore * 0.4 + practicalScore * 0.6);
  };

  // When phase becomes 'practical', open camera THEN start timer after camera is active
  useEffect(() => {
    if (phase === 'practical') {
      evaluatedRef.current = false;
      startCamera();
    } else {
      // Entering any non-practical phase: stop camera and timer
      stopCamera();
      if (timerIntervalRef.current) {
        clearInterval(timerIntervalRef.current);
        timerIntervalRef.current = null;
      }
    }
  }, [phase]);

  // Start timer only once camera becomes active
  useEffect(() => {
    if (cameraActive && phase === 'practical') {
      startPracticalTimer();
    }
  }, [cameraActive]);

  // Clean up all timers on unmount
  useEffect(() => {
    return () => {
      stopCamera();
      if (timerIntervalRef.current) clearInterval(timerIntervalRef.current);
      if (terminalFeedbackTimerRef.current !== null) {
        window.clearTimeout(terminalFeedbackTimerRef.current);
      }
    };
  }, []);

  // ── Calculate Score (0-100) ─────────────────────────────────────────────
  const computeScore = (fb: AIFeedback): number => {
    // Elbows: max 30 points (15 points each)
    // Perfect if angle difference is <= 10 degrees
    const diff_r = Math.abs(fb.fix_elbow_r);
    const diff_l = Math.abs(fb.fix_elbow_l);
    const penalty_r = diff_r <= ELBOW_TOL ? 0 : (diff_r - ELBOW_TOL) * 0.7;
    const penalty_l = diff_l <= ELBOW_TOL ? 0 : (diff_l - ELBOW_TOL) * 0.7;
    const elbowScore = Math.max(0, 30 - (penalty_r + penalty_l));

    // Hands: max 40 points
    const dist_r = Math.hypot(fb.fix_hand_rx, fb.fix_hand_ry);
    const dist_l = Math.hypot(fb.fix_hand_lx, fb.fix_hand_ly);
    const handScore = Math.max(0, 40 - (dist_r + dist_l) * 110);

    // Fingers: max 30 points (15 per hand)
    const fingerScore = (fb.fingers_ok_r ? 15 : 0) + (fb.fingers_ok_l ? 15 : 0);

    return Math.min(100, Math.round(elbowScore + handScore + fingerScore));
  };

  // ── Real-time Camera Logic ──────────────────────────────────────────────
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
      const currentTargetPose = posesToTest[practicalPoseIndex].targetPose;

      // 1. Detect Landmarks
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
          r.handedness?.forEach((handed, i) => {
            const label = handed[0]?.categoryName ?? '';
            // MediaPipe Tasks: "Right" = camera-right = person's LEFT hand (raw non-mirrored frame)
            // "Left"  = camera-left  = person's RIGHT hand
            if (label === 'Right') lHand = r.landmarks[i] as any;
            else if (label === 'Left') rHand = r.landmarks[i] as any;
          });
        } catch {}
      }

      // 2. Real-time offsets and feedback (Geometry Only for Exams)
      let elbowR = 135, elbowL = 135;
      if (poseLms.length >= 17) {
        const p = (i: number): Pt => ({ x: poseLms[i].x, y: poseLms[i].y });
        elbowR = calcAngle(p(12), p(14), p(16));
        elbowL = calcAngle(p(11), p(13), p(15));
      }

      const rw = poseLms[16] ?? { x: 0.5, y: 0.5 };
      const lw = poseLms[15] ?? { x: 0.5, y: 0.5 };

      const isBottomWong = practiceMode === 'wong' && currentTargetPose === 2;

      let fb: AIFeedback;
      let jibVisible: { rVisible: boolean; lVisible: boolean; profile: import('../utils/jibPoseLogic').SideProfile } | null = null;
      let customFbResult: import('../types/customPose').CustomPoseFeedback | null = null;

      if (practiceMode === 'custom' && customPose) {
        customFbResult = evaluateCustomPoseFrameSync(customPose, poseLms, rHand, lHand);
        fb = {
          fix_hand_rx: customFbResult.fix_hand_rx,
          fix_hand_ry: customFbResult.fix_hand_ry,
          fix_hand_lx: customFbResult.fix_hand_lx,
          fix_hand_ly: customFbResult.fix_hand_ly,
          fix_elbow_r: customFbResult.fix_elbow_r,
          fix_elbow_l: customFbResult.fix_elbow_l,
          fingers_ok_r: customFbResult.fingers_ok_r,
          fingers_ok_l: customFbResult.fingers_ok_l,
        };
      } else if (practiceMode === 'jib') {
        const jibTg = getJibGeometryTargets(currentTargetPose, poseLms);
        const jibResult = buildJibFeedback(jibTg, poseLms, rHand, lHand, elbowR, elbowL, currentTargetPose);
        fb = jibResult.fb;
        jibVisible = {
          rVisible: jibResult.rVisible,
          lVisible: jibResult.lVisible,
          profile: jibResult.profile,
        };
      } else {
        const tg = getGeometryTargets(currentTargetPose, poseLms, 'wong');
        const isMiddleOrLowerWong = currentTargetPose === 1 || currentTargetPose === 2;
        const rawFingerR = isMiddleOrLowerWong ? true : checkFingers(rHand, false, isBottomWong);
        const rawFingerL = isMiddleOrLowerWong ? true : checkFingers(lHand, true, isBottomWong);

        fingerBufR.current = [...fingerBufR.current.slice(-(FINGER_BUF_SIZE - 1)), rawFingerR];
        fingerBufL.current = [...fingerBufL.current.slice(-(FINGER_BUF_SIZE - 1)), rawFingerL];
        const smoothFingerR = fingerBufR.current.filter(Boolean).length >= FINGER_BUF_PASS;
        const smoothFingerL = fingerBufL.current.filter(Boolean).length >= FINGER_BUF_PASS;

        fb = {
          fix_hand_rx: tg.rx - rw.x,
          fix_hand_ry: tg.ry - rw.y,
          fix_hand_lx: tg.lx - lw.x,
          fix_hand_ly: tg.ly - lw.y,
          fix_elbow_r: tg.elbow_r - elbowR,
          fix_elbow_l: tg.elbow_l - elbowL,
          fingers_ok_r: smoothFingerR,
          fingers_ok_l: smoothFingerL,
        };
      }

      poseFeedbackRef.current = fb;

      const isPerfectNow = (practiceMode === 'custom' && customFbResult)
        ? customFbResult.isPerfect
        : (practiceMode === 'jib' && jibVisible)
        ? checkJibPosePerfect(
            fb,
            currentTargetPose,
            jibVisible.rVisible,
            jibVisible.lVisible,
            jibVisible.profile,
            HAND_TOL,
            ELBOW_TOL,
          )
        : (
            Math.abs(fb.fix_elbow_r) <= 8 &&
            Math.abs(fb.fix_elbow_l) <= 8 &&
            Math.hypot(fb.fix_hand_rx, fb.fix_hand_ry) <= HAND_TOL &&
            Math.hypot(fb.fix_hand_lx, fb.fix_hand_ly) <= HAND_TOL &&
            fb.fingers_ok_r &&
            fb.fingers_ok_l
          );
      isPosePerfectRef.current = isPerfectNow;

      if (poseLms.length >= 17) {
        const score = (practiceMode === 'custom' && customPose && customFbResult)
          ? computeCustomPoseExamScore(customFbResult, customPose)
          : (practiceMode === 'jib' && jibVisible)
          ? computeJibExamScore(
              fb,
              jibVisible.rVisible,
              jibVisible.lVisible,
              jibVisible.profile,
              currentTargetPose,
              HAND_TOL,
              ELBOW_TOL,
            )
          : computeScore(fb);
        if (score > maxScoreRef.current) {
          maxScoreRef.current = score;

          // Capture current video frame mirrored to match live view
          try {
            const capCanvas = document.createElement('canvas');
            capCanvas.width = video.videoWidth || 640;
            capCanvas.height = video.videoHeight || 480;
            bestFrameSizeRef.current = {
              width: capCanvas.width,
              height: capCanvas.height,
            };
            const capCtx = capCanvas.getContext('2d');
            if (capCtx) {
              capCtx.translate(capCanvas.width, 0);
              capCtx.scale(-1, 1);
              capCtx.drawImage(video, 0, 0, capCanvas.width, capCanvas.height);
              capCtx.setTransform(1, 0, 0, 1, 0, 0);
              bestFrameImgRef.current = capCanvas.toDataURL('image/jpeg', 0.85);
            }
          } catch (err) {
            console.error('Frame capture failed:', err);
          }

          bestPoseLmsRef.current = JSON.parse(JSON.stringify(poseLms));
          bestLHandRef.current = JSON.parse(JSON.stringify(lHand));
          bestRHandRef.current = JSON.parse(JSON.stringify(rHand));
          bestFeedbackRef.current = JSON.parse(JSON.stringify(fb));
        }
      }

      // 4. Draw skeleton and hand dots only (NO target arrows/warning labels/guides)
      if (poseLms.length >= 17) drawSkeleton(ctx, poseLms, W, H);
      if (lHand.length) drawHandDots(ctx, lHand, W, H, '#60A5FA');
      if (rHand.length) drawHandDots(ctx, rHand, W, H, '#FB7185');
    };

    render();
    return () => { if (rafRef.current) cancelAnimationFrame(rafRef.current); };
  }, [cameraActive, practicalPoseIndex]);

  // Skeleton Drawing helper
  function drawSkeleton(ctx: CanvasRenderingContext2D, lms: { x: number; y: number }[], W: number, H: number) {
    const p = (i: number): Pt => ({ x: (1 - lms[i].x) * W, y: lms[i].y * H });
    const edges = [[11,12],[11,13],[13,15],[12,14],[14,16],[11,23],[12,24],[23,24]];
    ctx.save();
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    edges.forEach(([a, b]) => {
      if (!lms[a] || !lms[b]) return;
      const start = p(a);
      const end = p(b);
      ctx.beginPath(); ctx.moveTo(start.x, start.y); ctx.lineTo(end.x, end.y);
      ctx.strokeStyle = 'rgba(5, 8, 18, 0.9)'; ctx.lineWidth = 9; ctx.stroke();
      ctx.strokeStyle = '#FCD34D'; ctx.lineWidth = 4.5; ctx.stroke();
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

  function drawHandDots(ctx: CanvasRenderingContext2D, hand: { x: number; y: number }[], W: number, H: number, color: string) {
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
      ctx.strokeStyle = 'rgba(5, 8, 18, 0.92)'; ctx.lineWidth = 6; ctx.stroke();
      ctx.strokeStyle = color; ctx.lineWidth = 3.2;
      ctx.stroke();
    });
    hand.forEach(lm => {
      ctx.beginPath(); ctx.arc((1-lm.x)*W, lm.y*H, 4.5, 0, Math.PI*2);
      ctx.fillStyle = color; ctx.fill();
      ctx.strokeStyle = '#FFF'; ctx.lineWidth = 1.2; ctx.stroke();
    });
    ctx.restore();
  }
  // Draw landmarks overlay on the static captured best attempt image
  useEffect(() => {
    if (phase === 'practical_failed' && bestFrameImgRef.current) {
      // Use requestAnimationFrame to ensure the canvas DOM is rendered
      const handle = requestAnimationFrame(() => {
        const canvas = failedCanvasRef.current;
        if (!canvas) return;
        const ctx = canvas.getContext('2d');
        if (!ctx) return;

        const { width, height } = bestFrameSizeRef.current;
        if (canvas.width !== width || canvas.height !== height) {
          canvas.width = width;
          canvas.height = height;
        }
        const W = canvas.width;
        const H = canvas.height;
        ctx.clearRect(0, 0, W, H);

        const poseLms = bestPoseLmsRef.current;
        const lHand = bestLHandRef.current;
        const rHand = bestRHandRef.current;
        const fb = bestFeedbackRef.current;

        if (poseLms && poseLms.length >= 17) {
          // Draw skeleton
          drawSkeleton(ctx, poseLms, W, H);

          // Draw hand dots
          if (lHand && lHand.length) {
            drawHandDots(ctx, lHand, W, H, '#60A5FA');
          }
          if (rHand && rHand.length) {
            drawHandDots(ctx, rHand, W, H, '#FB7185');
          }

          if (fb) {
            const p = (i: number): Pt => ({ x: (1 - poseLms[i].x) * W, y: poseLms[i].y * H });
            const rWrist = p(16);
            const lWrist = p(15);
            const rElbow = p(14);
            const lElbow = p(13);
            const rShoulder = p(12);
            const lShoulder = p(11);

            const idealRWrist: Pt = {
              x: rWrist.x - (fb.fix_hand_rx * W),
              y: rWrist.y + (fb.fix_hand_ry * H)
            };
            const idealLWrist: Pt = {
              x: lWrist.x - (fb.fix_hand_lx * W),
              y: lWrist.y + (fb.fix_hand_ly * H)
            };

            // Draw hand target arrows
            const W_TOL = HAND_TOL * W;
            const rwDist = Math.hypot(rWrist.x - idealRWrist.x, rWrist.y - idealRWrist.y);
            if (rwDist > W_TOL) {
              drawArrow(ctx, rWrist.x, rWrist.y, idealRWrist.x, idealRWrist.y, '#FCD34D');
            }
            const lwDist = Math.hypot(lWrist.x - idealLWrist.x, lWrist.y - idealLWrist.y);
            if (lwDist > W_TOL) {
              drawArrow(ctx, lWrist.x, lWrist.y, idealLWrist.x, idealLWrist.y, '#FCD34D');
            }

            // Elbow outward arrows
            const shDx = rShoulder.x - lShoulder.x;
            const shDy = rShoulder.y - lShoulder.y;
            const shLen = Math.hypot(shDx, shDy);
            const rnx = shLen > 0 ? shDx / shLen : 1;
            const rny = shLen > 0 ? shDy / shLen : 0;

            if (Math.abs(fb.fix_elbow_r) > ELBOW_TOL) {
              const sign = fb.fix_elbow_r > 0 ? 1 : -1;
              const arrowPx = Math.min(80, Math.abs(fb.fix_elbow_r) * 2.5);
              drawArrow(ctx, rElbow.x, rElbow.y, rElbow.x + sign * rnx * arrowPx, rElbow.y + sign * rny * arrowPx, '#F87171');
            }

            if (Math.abs(fb.fix_elbow_l) > ELBOW_TOL) {
              const sign = fb.fix_elbow_l > 0 ? -1 : 1;
              const arrowPx = Math.min(80, Math.abs(fb.fix_elbow_l) * 2.5);
              drawArrow(ctx, lElbow.x, lElbow.y, lElbow.x + sign * rnx * arrowPx, lElbow.y + sign * rny * arrowPx, '#F87171');
            }

            // Finger warning icons
            const poseIdx = practicalPoseIndexRef.current;
            const currentTargetPose = posesToTestRef.current[poseIdx]?.targetPose;
            const _isMiddleOrLowerWong = currentTargetPose === 1 || currentTargetPose === 2;

            if (practiceMode === 'custom' && customPose) {
              if (!fb.fingers_ok_r && rHand && rHand.length >= 21) {
                const wx = (1 - rHand[0].x) * W;
                const wy = rHand[0].y * H;
                drawWarningIcon(ctx, wx, wy - 50, customPose.rightHandJeeb ? 'จีบไม่ถูกต้อง!' : 'ชิดมือ!');
              }
              if (!fb.fingers_ok_l && lHand && lHand.length >= 21) {
                const wx = (1 - lHand[0].x) * W;
                const wy = lHand[0].y * H;
                drawWarningIcon(ctx, wx, wy - 50, customPose.leftHandJeeb ? 'จีบไม่ถูกต้อง!' : 'ชิดมือ!');
              }
            } else {
              if (!fb.fingers_ok_r && rHand && rHand.length >= 21 && !_isMiddleOrLowerWong) {
                const wx = (1 - rHand[0].x) * W;
                const wy = rHand[0].y * H;
                drawWarningIcon(ctx, wx, wy - 50, 'ชิดมือ!');
              }
              if (!fb.fingers_ok_l && lHand && lHand.length >= 21 && !_isMiddleOrLowerWong) {
                const wx = (1 - lHand[0].x) * W;
                const wy = lHand[0].y * H;
                drawWarningIcon(ctx, wx, wy - 50, 'ชิดมือ!');
              }
            }
          }
        }
      });
      return () => cancelAnimationFrame(handle);
    }
  }, [phase]);

  const getFeedbackComments = (): string[] => {
    const fb = bestFeedbackRef.current;
    if (!fb) return ['ไม่พบข้อมูลการวิเคราะห์ท่าทาง กรุณาลองจัดท่าทางให้ตรงหน้ากล้องเพื่อรับการแนะนำนะคะ'];

    if (practiceMode === 'custom' && customPose) {
      const customFb: import('../types/customPose').CustomPoseFeedback = {
        ...fb,
        fix_shoulder_r: 0,
        fix_shoulder_l: 0,
        isPerfect: isPosePerfectRef.current,
        closestReferenceIndex: 0,
        mode: 'geometry',
      };
      return buildCustomPoseFeedbackComments(customFb, customPose);
    }

    const comments: string[] = [];

    const poseIdx = practicalPoseIndexRef.current;
    const isBottomWong = posesToTestRef.current[poseIdx]?.targetPose === 2;

    // Right hand position
    const dist_r = Math.hypot(fb.fix_hand_rx, fb.fix_hand_ry);
    if (dist_r > HAND_TOL) {
      comments.push('ตำแหน่งมือขวาเบี่ยงเบนจากวงมาตรฐาน (กรุณาดูทิศทางลูกศรสีเหลืองเพื่อปรับขยับมือ)');
    }
    // Left hand position
    const dist_l = Math.hypot(fb.fix_hand_lx, fb.fix_hand_ly);
    if (dist_l > HAND_TOL) {
      comments.push('ตำแหน่งมือซ้ายเบี่ยงเบนจากวงมาตรฐาน (กรุณาดูทิศทางลูกศรสีเหลืองเพื่อปรับขยับมือ)');
    }

    // Right elbow angle
    if (Math.abs(fb.fix_elbow_r) > ELBOW_TOL) {
      if (fb.fix_elbow_r > 0) {
        comments.push('ข้อศอกขวาหุบต่ำเกินไปเล็กน้อย (กรุณากางข้อศอกขวาออกตามทิศทางลูกศรสีแดง)');
      } else {
        comments.push('ข้อศอกขวากางกว้างสูงเกินไปเล็กน้อย (กรุณาปรับหุบข้อศอกขวาลง)');
      }
    }
    // Left elbow angle
    if (Math.abs(fb.fix_elbow_l) > ELBOW_TOL) {
      if (fb.fix_elbow_l > 0) {
        comments.push('ข้อศอกซ้ายหุบต่ำเกินไปเล็กน้อย (กรุณากางข้อศอกซ้ายออกตามทิศทางลูกศรสีแดง)');
      } else {
        comments.push('ข้อศอกซ้ายกางกว้างสูงเกินไปเล็กน้อย (กรุณาปรับหุบข้อศอกซ้ายลง)');
      }
    }

    // Right fingers
    if (!fb.fingers_ok_r) {
      const palmOk = isBottomWong || isPalmFacingCamera(bestRHandRef.current, false);
      if (!palmOk) {
        comments.push('หน้ามือขวาเอียงหรือไม่ตั้งตรง (กรุณาหันหน้ามือขวาเข้าหากล้องตรงๆ)');
      } else {
        comments.push('ชิดนิ้วมือขวาให้แน่น');
      }
    }
    // Left fingers
    if (!fb.fingers_ok_l) {
      const palmOk = isBottomWong || isPalmFacingCamera(bestLHandRef.current, true);
      if (!palmOk) {
        comments.push('หน้ามือซ้ายเอียงหรือไม่ตั้งตรง (กรุณาหันหน้ามือซ้ายเข้าหากล้องตรงๆ)');
      } else {
        comments.push('ชิดนิ้วมือซ้ายให้แน่น');
      }
    }

    if (comments.length === 0) {
      comments.push('มุมศอกและตำแหน่งมือของคุณค่อนข้างถูกต้องแล้ว แต่ยังคงต้องรักษาตำแหน่งให้สมดุลมากขึ้นค่ะ');
    }
    return comments;
  };

  return (
    <div id="step-6-post-test-overlay" className="fixed inset-0 z-50 bg-[#070707] flex flex-col overflow-hidden text-neutral-200">
      <ThemeBackdrop theme={theme} />

      {/* Header */}
      <div className="relative z-10 flex shrink-0 items-center justify-between border-b border-wanna-border bg-wanna-card/95 px-6 py-4 backdrop-blur-md">
        <div className="flex items-center gap-3">
          <div className="w-8 h-8 rounded-full bg-red-950/20 border border-red-500/30 flex items-center justify-center text-red-400">
            <Award size={15} />
          </div>
          <div>
            <h2 className="font-formal text-sm font-bold text-neutral-200">แบบทดสอบหลังเรียน (Post-test)</h2>
            <p className="text-[10px] text-wanna-gold font-medium tracking-wider">{unitLabel}</p>
          </div>
        </div>
        <button onClick={onClose} className="p-1.5 rounded-full hover:bg-neutral-800 text-neutral-400 hover:text-red-400 transition-colors">
          <X size={18} />
        </button>
      </div>

      {/* Main Content Area */}
      <div className="relative z-10 flex flex-1 flex-col items-center justify-center overflow-y-auto p-4">

        {/* ── 1. INTRO PHASE ───────────────────────────────────────────────── */}
        {phase === 'intro' && (
          <motion.div initial={{ opacity: 0, y: 15 }} animate={{ opacity: 1, y: 0 }}
            className="max-w-md w-full bg-wanna-card border border-wanna-border rounded-3xl p-8 space-y-6 text-center shadow-2xl">
            <div className="w-20 h-20 rounded-full bg-wanna-gold/10 border-2 border-wanna-gold/30 flex items-center justify-center text-wanna-gold mx-auto shadow-inner">
              <Award size={36} />
            </div>

            <div className="space-y-2">
              <h3 className="font-serif text-2xl font-bold bg-gradient-to-r from-gold-100 via-wanna-gold to-gold-100 bg-clip-text text-transparent">
                {practicalOnly ? 'ทดสอบท่ารำด้วย AI' : 'ยินดีต้อนรับสู่บททดสอบสุดท้าย'}
              </h3>
              <div className="text-xs text-neutral-300 leading-relaxed text-left space-y-3 mt-5">
                {!practicalOnly && <span className="block font-bold text-center text-wanna-gold text-sm mb-3">การทดสอบประกอบด้วย 2 ส่วน</span>}
                {!practicalOnly && (
                  <div className="p-3.5 rounded-xl bg-[#141414] border border-wanna-border/50 flex flex-col gap-1">
                    <strong className="text-wanna-gold text-sm font-formal">1. ภาคทฤษฎี {theoryQuestions.length} ข้อ</strong>
                    <span>มีหัวใจ 3 ดวง ตอบผิดเสียพลังชีวิต ข้อที่ตอบผิดจะวนกลับมาถามซ้ำ</span>
                  </div>
                )}
                <div className="p-3.5 rounded-xl bg-[#141414] border border-wanna-border/50 flex flex-col gap-1">
                  <strong className="text-wanna-gold text-sm font-formal">{practicalOnly ? 'ภาคปฏิบัติกับ AI' : '2. ภาคปฏิบัติกับ AI'} {practicalCountLabel}</strong>
                  <span>ไม่มีระบบนำทางขึ้นโชว์ ให้จดจำตำแหน่งรำด้วยตัวเอง 30 วินาที</span>
                </div>
              </div>
            </div>

            <button onClick={practicalOnly ? startPracticalOnlyExam : startTheoryQuiz}
              className="w-full py-4 bg-wanna-gold hover:bg-wanna-gold-hover text-[#0A0A0A] font-bold rounded-2xl text-sm uppercase tracking-wider transition-all shadow-md active:scale-95">
              เริ่มทำแบบทดสอบ
            </button>
          </motion.div>
        )}

        {/* ── 2. THEORY QUIZ PHASE ─────────────────────────────────────────── */}
        {phase === 'theory' && currentTheoryQuestion && (
          <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }}
            className="max-w-xl w-full bg-wanna-card border border-wanna-border rounded-3xl p-6 sm:p-8 space-y-6 shadow-2xl relative overflow-hidden">

            {/* Top Stats HUD */}
            <div className="flex items-center justify-between border-b border-wanna-border pb-4">
              <span className="text-xs font-bold text-neutral-400">
                ข้อที่ {currentQueueIndex + 1} จาก {questionQueue.length}
              </span>
              <div className="flex items-center gap-1">
                {[1, 2, 3].map(h => (
                  <Heart key={h} size={18}
                    className={h <= lives ? 'text-red-500 fill-red-500 filter drop-shadow-[0_0_5px_rgba(239,68,68,0.5)]' : 'text-neutral-800'} />
                ))}
              </div>
            </div>

            {/* Question Text */}
            <h3 className="font-formal text-base sm:text-lg font-bold text-neutral-100 leading-relaxed">
              {currentTheoryQuestion.text}
            </h3>

            {/* Options List */}
            <div className={currentTheoryQuestion.options.some((option) => option.image) ? 'grid grid-cols-2 gap-3 sm:grid-cols-4' : 'space-y-3'}>
              {currentTheoryQuestion.options.map((opt) => (
                <button key={opt.key} onClick={() => handleSelectOption(opt.key)}
                  className={`w-full overflow-hidden rounded-xl border text-left text-sm transition-all duration-200 ${
                    selectedOptionKey === opt.key
                      ? 'bg-wanna-gold/10 border-wanna-gold text-wanna-gold font-bold shadow-md shadow-wanna-gold/5'
                      : 'bg-wanna-input border-wanna-border text-neutral-300 hover:text-neutral-100 hover:border-neutral-800'
                  }`}>
                  {opt.image && (
                    <img
                      src={opt.image}
                      alt={opt.imageAlt ?? `ภาพท่ารำตัวเลือก ${opt.key}`}
                      className="aspect-[4/5] w-full object-cover"
                    />
                  )}
                  <div className="flex items-center justify-between gap-3 p-4">
                    <span className="leading-relaxed">{opt.text}</span>
                    <span className={`flex h-5 w-5 shrink-0 items-center justify-center rounded-full border text-[10px] ${
                      selectedOptionKey === opt.key ? 'border-wanna-gold bg-wanna-gold text-[#0A0A0A]' : 'border-neutral-700 text-neutral-500'
                    }`}>
                      {opt.key}
                    </span>
                  </div>
                </button>
              ))}
            </div>

            {/* Feedback & Actions */}
            <div className="pt-2">
              {wrongFeedbackMsg ? (
                <div className="space-y-4">
                  <div className="flex items-start gap-2.5 bg-red-950/20 border border-red-500/20 rounded-xl p-4 text-xs text-red-300 leading-relaxed">
                    <AlertCircle size={15} className="mt-0.5 shrink-0 text-red-400" />
                    <span>{wrongFeedbackMsg}</span>
                  </div>
                  <button onClick={handleDismissWrongFeedback}
                    className="w-full py-3.5 bg-neutral-900 hover:bg-neutral-800 border border-wanna-border text-neutral-300 font-bold rounded-xl text-xs uppercase tracking-wider transition-all">
                    ตกลง
                  </button>
                </div>
              ) : (
                <button onClick={handleSubmitAnswer} disabled={!selectedOptionKey}
                  className="w-full py-4 bg-wanna-gold hover:bg-wanna-gold-hover disabled:bg-neutral-800 disabled:text-neutral-500 disabled:cursor-not-allowed text-[#0A0A0A] font-bold rounded-2xl text-sm uppercase tracking-wider transition-all shadow-md active:scale-95">
                  ส่งคำตอบ
                </button>
              )}
            </div>
          </motion.div>
        )}

        {/* ── 3. GAME OVER PHASE ───────────────────────────────────────────── */}
        {phase === 'game_over' && (
          <motion.div initial={{ opacity: 0, scale: 0.95 }} animate={{ opacity: 1, scale: 1 }}
            className="max-w-md w-full bg-wanna-card border border-wanna-border rounded-3xl p-8 space-y-6 text-center shadow-2xl">
            <div className="w-16 h-16 rounded-full bg-red-950/40 border border-red-500/30 flex items-center justify-center text-red-400 mx-auto">
              <X size={32} />
            </div>

            <div className="space-y-2">
              <h3 className="font-formal text-xl font-bold text-red-400">หัวใจหมดลงแล้วค่ะ</h3>
              <p className="text-xs text-neutral-400 leading-relaxed">
                เนื่องจากคำตอบยังไม่ผ่านเกณฑ์ทดสอบความจำ กรุณาพยายามเริ่มต้นทดสอบใหม่อีกครั้งนะคะ คุณสามารถทำความเข้าใจได้แน่นอนค่ะ สู้ๆ!
              </p>
            </div>

            <button onClick={startTheoryQuiz}
              className="w-full py-4 bg-wanna-gold hover:bg-wanna-gold-hover text-[#0A0A0A] font-bold rounded-2xl text-sm uppercase tracking-wider transition-all shadow-md active:scale-95">
              เริ่มทำแบบทดสอบใหม่
            </button>
          </motion.div>
        )}

        {/* ── 4. PRACTICAL EXAM INTRO ──────────────────────────────────────── */}
        {phase === 'practical_intro' && (
          <motion.div initial={{ opacity: 0, y: 15 }} animate={{ opacity: 1, y: 0 }}
            className="max-w-lg w-full bg-wanna-card border border-wanna-border rounded-3xl overflow-hidden shadow-2xl">

            {/* Header */}
            <div className="bg-gradient-to-r from-emerald-950/60 to-wanna-card px-8 pt-8 pb-5 flex flex-col items-center gap-3 border-b border-wanna-border">
              <div className="w-16 h-16 rounded-full bg-emerald-950/50 border-2 border-emerald-500/40 flex items-center justify-center text-emerald-400 shadow-inner">
                <Camera size={30} className="animate-bounce" />
              </div>
              <div className="text-center">
                <p className="text-[10px] text-emerald-400 font-bold uppercase tracking-widest mb-0.5">ภาคปฏิบัติกับ AI — ท่าที่ {practicalPoseIndex + 1} จาก {posesToTest.length}</p>
                <h3 className="font-formal text-2xl font-bold text-neutral-100">
                  {posesToTest[practicalPoseIndex].name}
                </h3>
              </div>
              {/* Hearts remaining */}
              <div className="flex items-center gap-1.5 mt-1">
                {[1,2,3].map(h => (
                  <Heart key={h} size={16} className={h <= practicalLives ? 'text-red-500 fill-red-500' : 'text-neutral-700'} />
                ))}
                <span className="text-[10px] text-neutral-400 ml-1">หัวใจคงเหลือ {practicalLives} ดวง</span>
              </div>
            </div>

            {/* Rules list */}
            <div className="px-8 py-5 space-y-3">
              <p className="text-[11px] font-bold text-neutral-400 uppercase tracking-widest">กติกาการสอบ</p>
              <ul className="space-y-2.5">
                {[
                  { Icon: Ban, text: 'ไม่มีเส้นนำทางหรือรูปต้นแบบปรากฏบนหน้าจอ — จดจำท่าด้วยตัวเอง' },
                  { Icon: Timer, text: 'ตั้งท่ารำให้ได้คะแนนสูงสุดใน 30 วินาที ระบบบันทึกคะแนนสูงสุดอัตโนมัติ' },
                  { Icon: Zap, text: 'ถ้าทำท่าถูกต้องสมบูรณ์ (เพอร์เฟกต์) ค้างไว้ 3 วินาที ผ่านทันทีโดยไม่ต้องรอ' },
                  { Icon: Target, text: 'เกณฑ์ผ่าน: คะแนนสูงสุด 70 คะแนนขึ้นไปจาก 100 คะแนน' },
                  { Icon: Heart, text: 'ไม่ผ่านจะหักหัวใจ 1 ดวง หากหัวใจหมดต้องเริ่มสอบปฏิบัติใหม่ตั้งแต่ท่าแรก' },
                ].map(({ Icon, text }, i) => (
                  <li key={i} className="flex items-start gap-3 text-xs text-neutral-300 leading-relaxed">
                    <span className="shrink-0 w-5 h-5 rounded-md bg-wanna-gold/10 border border-wanna-gold/20 text-wanna-gold flex items-center justify-center">
                      <Icon size={12} />
                    </span>
                    <span>{text}</span>
                  </li>
                ))}
              </ul>
            </div>

            {/* CTA */}
            <div className="px-8 pb-8">
              <button onClick={() => setPhase('practical')} disabled={!mpReady}
                className="w-full py-4 bg-wanna-gold hover:bg-wanna-gold-hover disabled:bg-neutral-800 disabled:text-neutral-500 disabled:cursor-not-allowed text-[#0A0A0A] font-bold rounded-2xl text-sm uppercase tracking-wider transition-all shadow-md active:scale-95 flex items-center justify-center gap-2">
                <Camera size={16} />
                {mpReady ? 'เปิดกล้องและเริ่มทดสอบ' : 'กำลังโหลดระบบตรวจจับ AI...'}
              </button>
            </div>
          </motion.div>
        )}

        {/* ── 5. PRACTICAL EXAM (CAMERA ACTIVE) ────────────────────────────── */}
        {phase === 'practical' && (
          <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }}
            className="wanna-glass-panel w-full max-w-4xl h-full min-h-[500px] rounded-3xl overflow-hidden flex flex-col">

            {/* Top HUD */}
            <div className="bg-[#0A0A0A] px-6 py-4 flex items-center justify-between border-b border-wanna-border">
              <div className="space-y-1">
                <span className="text-[10px] text-wanna-gold font-bold uppercase tracking-wider block">การทดสอบท่าที่ {practicalPoseIndex + 1} จาก {posesToTest.length}</span>
                <h3 className="font-formal text-lg font-bold text-neutral-100">
                  กรุณาทำท่า: <span className="text-wanna-gold underline">{posesToTest[practicalPoseIndex].name}</span>
                </h3>
              </div>
              <div className="flex items-center gap-4">
                <div className="flex items-center gap-1 border border-wanna-border px-3 py-1.5 bg-[#121212] rounded-xl">
                  <span className="text-[10px] text-neutral-400 mr-1 font-semibold uppercase">หัวใจ:</span>
                  {[1, 2, 3].map(h => (
                    <Heart key={h} size={15}
                      className={h <= practicalLives ? 'text-red-500 fill-red-500 filter drop-shadow-[0_0_4px_rgba(239,68,68,0.4)]' : 'text-neutral-800'} />
                  ))}
                </div>
                <div className="bg-red-950/20 border border-red-500/30 text-red-400 font-bold px-4 py-2 rounded-xl text-lg tabular-nums">
                  เวลาที่เหลือ: {timer} วิ
                </div>
              </div>
            </div>

            {/* Camera Area */}
            <div className="wanna-camera-viewport relative mx-3 my-3 flex min-h-[350px] flex-1 items-center justify-center overflow-hidden rounded-[1.75rem] bg-black">

              {cameraLoading && (
                <div className="absolute inset-0 bg-black/85 flex flex-col items-center justify-center gap-3 z-20">
                  <div className="w-10 h-10 rounded-full border-2 border-wanna-gold/30 border-t-wanna-gold animate-spin" />
                  <p className="text-xs text-neutral-400">กำลังเชื่อมต่อกล้อง…</p>
                </div>
              )}

              {cameraError && (
                <div className="absolute inset-0 bg-black/90 p-6 flex items-center justify-center z-20">
                  <div className="max-w-xs text-center space-y-4">
                    <AlertCircle size={32} className="text-red-400 mx-auto" />
                    <p className="text-xs text-red-300 leading-relaxed">{cameraError}</p>
                    <button onClick={startCamera} className="px-5 py-2 bg-wanna-gold hover:bg-wanna-gold-hover text-[#0A0A0A] font-bold rounded-xl text-xs">
                      ลองใหม่
                    </button>
                  </div>
                </div>
              )}

              <video ref={videoRef} playsInline muted
                className="h-full w-full object-contain scale-x-[-1]" />

              <canvas ref={canvasRef} width={640} height={480}
                className="absolute inset-0 z-[13] h-full w-full object-contain pointer-events-none" />

              {perfectCountdown !== null && (
                <div className="absolute top-1/2 left-1/2 transform -translate-x-1/2 -translate-y-1/2 bg-emerald-950/90 border border-emerald-500/50 rounded-2xl px-6 py-4 flex flex-col items-center gap-1.5 z-30 shadow-2xl animate-pulse text-center">
                  <span className="text-xs text-emerald-400 font-semibold tracking-wider">ทำท่าทางถูกต้องแล้วค่ะ! กรุณาค้างท่าไว้</span>
                  <span className="text-3xl font-extrabold text-white tracking-widest tabular-nums">{perfectCountdown}</span>
                </div>
              )}

              {/* HUD indicating no reference */}
              <div className="absolute top-4 left-4 bg-black/60 border border-wanna-gold/25 rounded-lg px-2.5 py-1 z-20">
                <span className="text-[10px] font-bold text-wanna-gold inline-flex items-center gap-1">
                  <AlertCircle size={12} /> โหมดสอบปฏิบัติ: ไม่แสดงพิกัดนำทาง
                </span>
              </div>
            </div>

            {/* Bottom Actions */}
            <div className="bg-[#0A0A0A] p-4 flex gap-4 border-t border-wanna-border justify-center">
              <button onClick={() => { stopCamera(); onClose(); }}
                className="w-full max-w-xs py-3.5 bg-neutral-900 border border-wanna-border hover:bg-neutral-800 text-neutral-300 hover:text-red-400 font-bold rounded-2xl text-xs transition-all flex items-center justify-center gap-1.5">
                <X size={15} />
                <span>ออกจากการสอบ</span>
              </button>
            </div>

          </motion.div>
        )}

        {/* ── 6. PRACTICAL FEEDBACK SCREEN ─────────────────────────────────── */}
        {phase === 'practical_failed' && (
          <motion.div initial={{ opacity: 0, scale: 0.95 }} animate={{ opacity: 1, scale: 1 }}
            className="max-w-4xl w-full bg-wanna-card border border-wanna-border rounded-3xl p-6 sm:p-8 space-y-6 shadow-2xl flex flex-col">

            {/* Header / HUD */}
            <div className="flex flex-col sm:flex-row sm:items-center justify-between border-b border-wanna-border pb-4 gap-4">
              <div className="space-y-1">
                {lastAttemptPassed ? (
                  <h3 className="font-formal text-xl font-bold text-emerald-400 inline-flex items-center gap-2">
                    <PartyPopper size={20} /> ผ่านเกณฑ์การประเมินแล้วค่ะ!
                  </h3>
                ) : (
                  <h3 className="font-formal text-xl font-bold text-red-400">ผลการทดสอบท่ารำยังไม่ผ่านเกณฑ์ค่ะ</h3>
                )}
                <p className="text-xs text-neutral-400">
                  {lastAttemptPassed
                    ? 'วิเคราะห์ผลท่ารำจากท่าที่ทำคะแนนได้สูงสุดของคุณเพื่อคำแนะนำในการปรับปรุง'
                    : 'วิเคราะห์ผลท่ารำจากท่าที่ทำคะแนนได้สูงสุดของคุณ'}
                </p>
              </div>

              <div className="flex items-center gap-4">
                <div className="flex items-center gap-1 border border-wanna-border px-3 py-1.5 bg-[#121212] rounded-xl">
                  <span className="text-[10px] text-neutral-400 mr-1 font-semibold uppercase">หัวใจท่านี้:</span>
                  {[1, 2, 3].map(h => (
                    <Heart key={h} size={15}
                      className={h <= practicalLives ? 'text-red-500 fill-red-500 filter drop-shadow-[0_0_4px_rgba(239,68,68,0.4)]' : 'text-neutral-800'} />
                  ))}
                </div>
                <div className="bg-neutral-900 border border-wanna-border text-wanna-gold font-bold px-4 py-2 rounded-xl text-lg tabular-nums">
                  คะแนนที่ได้: {currentScore} / 100 {lastAttemptPassed && '(ผ่านเกณฑ์)'}
                </div>
              </div>
            </div>

            <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">

              {/* Left Column: Best Attempt Snapshot with Canvas Overlay */}
              <div className="lg:col-span-7 flex flex-col items-center">
                <div className="relative w-full aspect-[4/3] bg-black border border-wanna-border rounded-2xl overflow-hidden shadow-2xl max-w-md lg:max-w-none">
                  {bestFrameImgRef.current ? (
                    <img src={bestFrameImgRef.current} alt="ความพยายามที่ดีที่สุดของคุณ" className="h-full w-full object-contain" />
                  ) : (
                    <div className="w-full h-full flex items-center justify-center text-xs text-neutral-500">ไม่มีภาพจำลองภาพนิ่ง</div>
                  )}
                  <canvas ref={failedCanvasRef} width={640} height={480}
                    className="absolute inset-0 z-10 h-full w-full object-contain pointer-events-none" />
                </div>
                <p className="text-[10px] text-neutral-500 mt-2.5 text-center leading-relaxed">
                  {lastAttemptPassed
                    ? '* ภาพนิ่งและโครงร่างแสดงช่วงที่ทำคะแนนได้สูงสุดเพื่อดูแนวทางปรับปรุงให้สง่างามสมบูรณ์แบบยิ่งขึ้น'
                    : '* ภาพนิ่งและโครงร่างแสดงช่วงที่ทำคะแนนได้สูงสุดเพื่อดูข้อผิดพลาดตามคำแนะนำในการแก้ไข'}
                </p>
              </div>

              {/* Right Column: Recommendations & Action Buttons */}
              <div className="lg:col-span-5 space-y-6">

                {/* Feedback Comments */}
                <div className="space-y-3 bg-[#0A0A0A]/50 border border-wanna-border rounded-2xl p-5 shadow-inner">
                  <h4 className="font-formal text-sm font-bold text-neutral-200">
                    <span className="inline-flex items-center gap-1.5">
                      <Lightbulb size={14} className="text-wanna-gold shrink-0" />
                      {lastAttemptPassed ? 'ข้อแนะนำเพื่อเพิ่มคะแนนให้สมบูรณ์ยิ่งขึ้น:' : 'ข้อเสนอแนะในการปรับปรุงท่าเพื่อให้ผ่านเกณฑ์:'}
                    </span>
                  </h4>
                  <ul className="space-y-2 text-xs text-neutral-400 leading-relaxed font-sans">
                    {getFeedbackComments().map((comment, index) => (
                      <li key={index} className="flex gap-2">
                        <span className="text-red-400 shrink-0 select-none">•</span>
                        <span>{comment}</span>
                      </li>
                    ))}
                  </ul>
                </div>

                {/* Actions */}
                <div className="space-y-3">
                  {lastAttemptPassed ? (
                    practicalPoseIndex + 1 >= posesToTest.length ? (
                      <button onClick={() => { setPhase('final_result'); }}
                        className="w-full py-4 bg-emerald-500 hover:bg-emerald-600 text-[#0A0A0A] font-bold rounded-2xl text-sm uppercase tracking-wider transition-all shadow-md active:scale-95 flex items-center justify-center gap-2">
                        <span>เสร็จสิ้นการสอบปฏิบัติ</span>
                      </button>
                    ) : (
                      <button onClick={() => { setPracticalPoseIndex(prev => prev + 1); setPracticalLives(3); setPhase('practical_intro'); }}
                        className="w-full py-4 bg-emerald-500 hover:bg-emerald-600 text-[#0A0A0A] font-bold rounded-2xl text-sm uppercase tracking-wider transition-all shadow-md active:scale-95 flex items-center justify-center gap-2">
                        <span>ไปยังบททดสอบถัดไป</span>
                      </button>
                    )
                  ) : (
                    practicalLives > 0 ? (
                      <button onClick={() => setPhase('practical')}
                        className="w-full py-4 bg-wanna-gold hover:bg-wanna-gold-hover text-[#0A0A0A] font-bold rounded-2xl text-sm uppercase tracking-wider transition-all shadow-md active:scale-95 flex items-center justify-center gap-2">
                        <Heart size={16} className="fill-[#0A0A0A]" />
                        <span>ลองใหม่อีกครั้ง (เหลือหัวใจ {practicalLives} ดวง)</span>
                      </button>
                    ) : (
                      <button onClick={() => { setPracticalPoseIndex(0); setPracticalLives(3); setPhase('practical_intro'); }}
                        className="w-full py-4 bg-red-600 hover:bg-red-700 text-white font-bold rounded-2xl text-sm uppercase tracking-wider transition-all shadow-md active:scale-95 flex items-center justify-center gap-2">
                        <AlertCircle size={16} />
                        <span>หัวใจหมดแล้ว! เริ่มการสอบปฏิบัติใหม่</span>
                      </button>
                    )
                  )}

                  <button onClick={() => { stopCamera(); onClose(); }}
                    className="w-full py-3.5 bg-transparent border border-wanna-border hover:bg-neutral-800 text-neutral-400 hover:text-neutral-200 font-semibold rounded-2xl text-xs transition-all">
                    ออกจากการสอบและกลับหน้าหลัก
                  </button>
                </div>

              </div>

            </div>

          </motion.div>
        )}

        {/* ── 7. FINAL RESULT (SUCCESS) ────────────────────────────────────── */}
        {phase === 'final_result' && (
          <motion.div initial={{ opacity: 0, scale: 0.95 }} animate={{ opacity: 1, scale: 1 }}
            className="max-w-md w-full bg-wanna-card border border-wanna-border rounded-3xl p-8 space-y-6 text-center shadow-2xl">
            <div className="w-24 h-24 rounded-full bg-wanna-gold/10 border-2 border-wanna-gold/30 flex items-center justify-center text-wanna-gold mx-auto shadow-inner">
              <Award size={46} className="animate-bounce" />
            </div>

            <div className="space-y-2">
              <h3 className="font-formal text-2xl font-bold bg-gradient-to-r from-gold-100 via-wanna-gold to-gold-100 bg-clip-text text-transparent">
                {finalTitle}
              </h3>
              <p className="text-xs text-neutral-400 leading-relaxed">
                {finalDescription}
              </p>
              <div className="mx-auto mt-4 inline-flex items-baseline gap-2 rounded-xl border border-wanna-gold/25 bg-wanna-gold/10 px-5 py-2">
                <span className="text-xs font-bold text-neutral-300">คะแนนสอบท้ายบท</span>
                <span className="text-2xl font-bold text-wanna-gold">{getFinalCourseScore()}</span>
                <span className="text-xs text-neutral-500">/ 100</span>
              </div>
            </div>

            <button onClick={async () => {
              const finalScore = getFinalCourseScore();
              if (session?.email && practiceMode === 'custom' && customPose) {
                try {
                  await recordActivity(session?.uid ?? null, session.email, {
                    id: `custom-test-${customPose.id}-${Date.now()}`,
                    title: `สอบปฏิบัติ: ${customPose.name}`,
                    type: 'test',
                    score: finalScore,
                    maxScore: 100,
                    timestamp: Date.now(),
                    chapter: 1,
                    stageId: `custom-pose-${customPose.id}`,
                    durationSeconds: 30,
                    details: {
                      customPoseId: customPose.id,
                      customPoseName: customPose.name,
                      feedback: getFeedbackComments().join('; '),
                      passed: finalScore >= 70,
                    },
                  });
                } catch (err) {
                  console.warn('Failed to record custom pose exam activity:', err);
                }
              }
              onComplete(finalScore);
            }}
              className="w-full py-4 bg-wanna-gold hover:bg-wanna-gold-hover text-[#0A0A0A] font-bold rounded-2xl text-sm uppercase tracking-wider transition-all shadow-md active:scale-95">
              {practiceMode === 'custom' ? 'เสร็จสิ้นการสอบ' : 'เสร็จสิ้นและรับประกาศนียบัตร'}
            </button>
          </motion.div>
        )}

      </div>
    </div>
  );
}
