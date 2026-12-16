import { useState, useEffect, useRef, useCallback } from 'react';
import { motion } from 'motion/react';
import {
  X, AlertCircle, Camera, Sparkles, CheckCircle2,
  AlertTriangle, Play, RotateCcw, Music, Loader2, Info,
  PersonStanding, UserRound
} from 'lucide-react';
import { PoseLandmarker, HandLandmarker, FilesetResolver } from '@mediapipe/tasks-vision';
import ThemeBackdrop from './ThemeBackdrop';
import { TEACHER_VIDEO_URL } from '../lib/media';
import { playWannaFeedback } from '../services/wannaFeedbackService';

const MUSIC_URL = '/videodatabase/musicwanna.mp3';
const DANCE_START_DELAY_SECONDS = 7;
const ANGLE_TOLERANCE_DEGREES = 8;
const STUDENT_SNAPSHOT_INTERVAL_SECONDS = 0.8;
const STUDENT_RECORD_INTERVAL_MS = 150;
const MIN_RELIABLE_CAPTURE_FPS = 5;
const MAX_FEEDBACK_SEGMENTS = 8;
const FRAMING_CONFIRMATION_MS = 1200;
const HAND_SHAPE_TOLERANCE = 0.16;
const CAMERA_REQUEST_TIMEOUT_MS = 15000;

interface RuntimePerformanceProfile {
  poseIntervalMs: number;
  handIntervalMs: number;
  teacherHandIntervalMs: number;
}

function getRuntimePerformanceProfile(): RuntimePerformanceProfile {
  const cores = typeof navigator === 'undefined' ? 4 : (navigator.hardwareConcurrency || 4);
  const memory = typeof navigator === 'undefined'
    ? 4
    : ((navigator as Navigator & { deviceMemory?: number }).deviceMemory ?? 4);
  const isLowerPowerDevice = cores <= 4 || memory <= 4;

  return isLowerPowerDevice
    ? { poseIntervalMs: 125, handIntervalMs: 300, teacherHandIntervalMs: 650 }
    : { poseIntervalMs: 80, handIntervalMs: 190, teacherHandIntervalMs: 360 };
}

type TrackingMode = 'upper' | 'full';

interface Chapter3DancePracticeProps {
  onComplete: (score: number) => void;
  onClose: () => void;
  variant?: 'practice' | 'exam';
  segmentDurationSeconds?: number;
  stageTitle?: string;
}

interface FeedbackItem {
  joint: string;
  startTime: number;
  endTime: number;
  message: string;
  studentTime?: number;
  teacherTime?: number;
  studentFrameIndex?: number;
  teacherFrameIndex?: number;
  studentAngle?: number;
  teacherAngle?: number;
  angleDiff?: number;
  maxError?: number;
}

interface EvaluationResult {
  score: number;
  matched_teacher_idx: number;
  matched_style_name: string;
  analysis_tolerance_degrees?: number;
  capture_quality?: number;
  frames_analyzed?: number;
  tracking_mode?: TrackingMode;
  feedbacks: FeedbackItem[];
}

interface RecordedFrame {
  timestamp: number;
  left_elbow: number;
  right_elbow: number;
  left_shoulder: number;
  right_shoulder: number;
  left_wrist: number;
  right_wrist: number;
  left_hand: number;
  right_hand: number;
  left_hip: number;
  right_hip: number;
  left_knee: number;
  right_knee: number;
  left_ankle: number;
  right_ankle: number;
}

type AngleKey = Exclude<keyof RecordedFrame, 'timestamp'>;

interface StudentSnapshot extends RecordedFrame {
  image: string;
}

interface HandShapeFeature {
  pinch: number;
  spread: number;
  extension: number;
}

interface StudentHandFrame {
  timestamp: number;
  left?: HandShapeFeature;
  right?: HandShapeFeature;
}

interface TeacherHandFrame {
  timestamp: number;
  hands: HandShapeFeature[];
}

// Helper to calculate 3D angles (elbows and shoulders)
export function calc3DAngle(p1: { x: number; y: number; z: number }, p2: { x: number; y: number; z: number }, p3: { x: number; y: number; z: number }): number {
  const ba = { x: p1.x - p2.x, y: p1.y - p2.y, z: p1.z - p2.z };
  const bc = { x: p3.x - p2.x, y: p3.y - p2.y, z: p3.z - p2.z };

  const dot = ba.x * bc.x + ba.y * bc.y + ba.z * bc.z;
  const magA = Math.sqrt(ba.x**2 + ba.y**2 + ba.z**2);
  const magC = Math.sqrt(bc.x**2 + bc.y**2 + bc.z**2);

  const mag = magA * magC;
  if (mag === 0) return 0;

  const cosAngle = Math.max(-1, Math.min(1, dot / mag));
  return (Math.acos(cosAngle) * 180) / Math.PI;
}

function landmarkDistance(a: any, b: any) {
  if (!a || !b) return 0;
  return Math.hypot(a.x - b.x, a.y - b.y, (a.z ?? 0) - (b.z ?? 0));
}

function extractHandShape(hand: any[]): HandShapeFeature | null {
  if (!hand || hand.length < 21) return null;
  const palmSize = landmarkDistance(hand[0], hand[9]);
  if (palmSize < 0.001) return null;
  const tipIndexes = [8, 12, 16, 20];
  const adjacentSpread = [
    landmarkDistance(hand[8], hand[12]),
    landmarkDistance(hand[12], hand[16]),
    landmarkDistance(hand[16], hand[20]),
  ];
  return {
    pinch: landmarkDistance(hand[4], hand[8]) / palmSize,
    spread: adjacentSpread.reduce((sum, value) => sum + value, 0) / adjacentSpread.length / palmSize,
    extension: tipIndexes.reduce((sum, index) => sum + landmarkDistance(hand[0], hand[index]), 0) / tipIndexes.length / palmSize,
  };
}

function assignHandsToBody(hands: any[][], poseLandmarks: any[]) {
  const assigned: { left?: HandShapeFeature; right?: HandShapeFeature } = {};
  const candidates = hands.flatMap(hand => {
    const feature = extractHandShape(hand);
    if (!feature || !hand[0] || !poseLandmarks?.[15] || !poseLandmarks?.[16]) return [];
    return [
      { side: 'left' as const, distance: landmarkDistance(hand[0], poseLandmarks[15]), feature },
      { side: 'right' as const, distance: landmarkDistance(hand[0], poseLandmarks[16]), feature },
    ];
  }).sort((a, b) => a.distance - b.distance);

  const usedFeatures = new Set<HandShapeFeature>();
  candidates.forEach(candidate => {
    if (assigned[candidate.side] || usedFeatures.has(candidate.feature)) return;
    assigned[candidate.side] = candidate.feature;
    usedFeatures.add(candidate.feature);
  });
  return assigned;
}

function handShapeDifference(student: HandShapeFeature, teacher: HandShapeFeature) {
  const parts = {
    pinch: student.pinch - teacher.pinch,
    spread: student.spread - teacher.spread,
    extension: student.extension - teacher.extension,
  };
  return {
    parts,
    total: Math.abs(parts.pinch) * 0.5 + Math.abs(parts.spread) * 0.32 + Math.abs(parts.extension) * 0.18,
  };
}

function hasLiveVideoTrack(stream: MediaStream | null) {
  return !!stream?.getVideoTracks().some(track => track.readyState === 'live');
}

function isReliablePose(landmarks: any[], mode: TrackingMode) {
  if (!landmarks || landmarks.length < 33) return false;

  const upperIndices = [0, 11, 12, 13, 14, 15, 16, 23, 24];
  const handIndices = [17, 18, 19, 20, 21, 22];
  const lowerIndices = [25, 26, 27, 28];
  const footIndices = [27, 28, 31, 32];
  const inFrame = (landmark: any) => (
    landmark
    && landmark.x >= -0.08
    && landmark.x <= 1.08
    && landmark.y >= -0.08
    && landmark.y <= 1.08
  );
  const visibleCount = (indices: number[], minVisibility: number) => indices.filter(index => (
    inFrame(landmarks[index]) && (landmarks[index].visibility ?? 0) >= minVisibility
  )).length;
  const upperVisible = visibleCount(upperIndices, 0.35);
  const handsVisible = visibleCount(handIndices, 0.2);
  const lowerVisible = visibleCount(lowerIndices, 0.22);
  const feetVisible = visibleCount(footIndices, 0.12);

  const shoulderSpan = Math.hypot(
    landmarks[11].x - landmarks[12].x,
    landmarks[11].y - landmarks[12].y,
  );
  const shoulderMidY = (landmarks[11].y + landmarks[12].y) / 2;
  const hipMidY = (landmarks[23].y + landmarks[24].y) / 2;
  const torsoHeight = Math.abs(hipMidY - shoulderMidY);

  const upperBodyReady = upperVisible >= 7
    && handsVisible >= 3
    && shoulderSpan >= 0.055
    && torsoHeight >= 0.065;
  return mode === 'upper'
    ? upperBodyReady
    : upperBodyReady && lowerVisible >= 3 && feetVisible >= 2;
}

const ANGLE_KEYS: AngleKey[] = [
  'left_elbow',
  'right_elbow',
  'left_shoulder',
  'right_shoulder',
  'left_wrist',
  'right_wrist',
  'left_hand',
  'right_hand',
  'left_hip',
  'right_hip',
  'left_knee',
  'right_knee',
  'left_ankle',
  'right_ankle',
];

const UPPER_ANGLE_KEYS: AngleKey[] = [
  'left_elbow',
  'right_elbow',
  'left_shoulder',
  'right_shoulder',
  'left_wrist',
  'right_wrist',
  'left_hand',
  'right_hand',
];

export function angleKeysForMode(mode: TrackingMode) {
  return mode === 'upper' ? UPPER_ANGLE_KEYS : ANGLE_KEYS;
}

const ANGLE_WEIGHTS: Record<AngleKey, number> = {
  left_elbow: 1,
  right_elbow: 1,
  left_shoulder: 1,
  right_shoulder: 1,
  left_wrist: 0.78,
  right_wrist: 0.78,
  left_hand: 0.5,
  right_hand: 0.5,
  left_hip: 0.68,
  right_hip: 0.68,
  left_knee: 0.62,
  right_knee: 0.62,
  left_ankle: 0.55,
  right_ankle: 0.55,
};

const ANGLE_TRIPLETS: Record<AngleKey, [number, number, number]> = {
  left_elbow: [11, 13, 15],
  right_elbow: [12, 14, 16],
  left_shoulder: [13, 11, 23],
  right_shoulder: [14, 12, 24],
  left_wrist: [13, 15, 19],
  right_wrist: [14, 16, 20],
  left_hand: [21, 15, 17],
  right_hand: [22, 16, 18],
  left_hip: [11, 23, 25],
  right_hip: [12, 24, 26],
  left_knee: [23, 25, 27],
  right_knee: [24, 26, 28],
  left_ankle: [25, 27, 31],
  right_ankle: [26, 28, 32],
};

function createEmptyAngleHistory(): Record<AngleKey, number[]> {
  return Object.fromEntries(ANGLE_KEYS.map(key => [key, [] as number[]])) as unknown as Record<AngleKey, number[]>;
}

function angleDistance(a: RecordedFrame, b: RecordedFrame, angleKeys: AngleKey[]) {
  const totalWeight = angleKeys.reduce((sum, key) => sum + ANGLE_WEIGHTS[key], 0);
  return Math.sqrt(angleKeys.reduce((sum, key) => {
    const diff = a[key] - b[key];
    return sum + diff * diff * ANGLE_WEIGHTS[key];
  }, 0) / totalWeight);
}

function median(values: number[]) {
  const sorted = [...values].sort((a, b) => a - b);
  const middle = Math.floor(sorted.length / 2);
  return sorted.length % 2 === 0
    ? (sorted[middle - 1] + sorted[middle]) / 2
    : sorted[middle];
}

export function prepareAngleFrames(frames: RecordedFrame[], angleKeys: AngleKey[]) {
  const valid = frames
    .filter(frame => Number.isFinite(frame.timestamp) && angleKeys.every(key => (
      Number.isFinite(frame[key]) && frame[key] >= 0 && frame[key] <= 180
    )))
    .sort((a, b) => a.timestamp - b.timestamp)
    .filter((frame, index, all) => index === 0 || frame.timestamp - all[index - 1].timestamp > 0.02);

  return valid.map((frame, index) => {
    const from = Math.max(0, index - 1);
    const to = Math.min(valid.length, index + 2);
    const window = valid.slice(from, to);
    const smoothed = { ...frame };
    angleKeys.forEach(key => {
      smoothed[key] = median(window.map(item => item[key]));
    });
    return smoothed;
  });
}

export function exactDtwPath(student: RecordedFrame[], teacher: RecordedFrame[], angleKeys: AngleKey[]) {
  const n = student.length;
  const m = teacher.length;
  const cols = m + 1;
  const total = (n + 1) * (m + 1);
  const cost = new Float64Array(total);
  const dir = new Uint8Array(total);
  cost.fill(Number.POSITIVE_INFINITY);
  cost[0] = 0;

  const teacherBand = Math.max(14, Math.ceil(m * 0.14));

  for (let i = 1; i <= n; i += 1) {
    const progress = n <= 1 ? 0 : (i - 1) / (n - 1);
    const center = 1 + progress * Math.max(0, m - 1);
    const startJ = Math.max(1, Math.floor(center - teacherBand));
    const endJ = Math.min(m, Math.ceil(center + teacherBand));

    for (let j = startJ; j <= endJ; j += 1) {
      const diag = cost[(i - 1) * cols + (j - 1)];
      const up = cost[(i - 1) * cols + j];
      const left = cost[i * cols + (j - 1)];
      let best = diag;
      let step = 0;
      if (up < best) {
        best = up;
        step = 1;
      }
      if (left < best) {
        best = left;
        step = 2;
      }
      const teacherProgress = m <= 1 ? 0 : (j - 1) / (m - 1);
      const timingPenalty = Math.abs(progress - teacherProgress) * 18;
      cost[i * cols + j] = angleDistance(student[i - 1], teacher[j - 1], angleKeys) + timingPenalty + best;
      dir[i * cols + j] = step;
    }
  }

  if (!Number.isFinite(cost[n * cols + m])) {
    throw new Error('Unable to align student movement with teacher movement');
  }

  const path: Array<[number, number]> = [];
  let i = n;
  let j = m;
  while (i > 0 && j > 0) {
    path.push([i - 1, j - 1]);
    const step = dir[i * cols + j];
    if (step === 0) {
      i -= 1;
      j -= 1;
    } else if (step === 1) {
      i -= 1;
    } else {
      j -= 1;
    }
  }
  while (i > 0) {
    path.push([i - 1, 0]);
    i -= 1;
  }
  while (j > 0) {
    path.push([0, j - 1]);
    j -= 1;
  }

  return {
    distance: cost[n * cols + m],
    path: path.reverse(),
  };
}

function formatFeedbackTime(seconds: number) {
  const safe = Math.max(0, seconds || 0);
  return `${Math.floor(safe / 60)}:${Math.floor(safe % 60).toString().padStart(2, '0')}`;
}

function localJointLabel(joint: string) {
  const labels: Record<string, string> = {
    left_elbow: 'ศอกซ้าย',
    right_elbow: 'ศอกขวา',
    left_shoulder: 'ไหล่ซ้าย',
    right_shoulder: 'ไหล่ขวา',
    left_wrist: 'ข้อมือซ้าย',
    right_wrist: 'ข้อมือขวา',
    left_hand: 'รูปมือซ้าย',
    right_hand: 'รูปมือขวา',
    left_hip: 'สะโพกซ้าย',
    right_hip: 'สะโพกขวา',
    left_knee: 'เข่าซ้าย',
    right_knee: 'เข่าขวา',
    left_ankle: 'ข้อเท้าซ้าย',
    right_ankle: 'ข้อเท้าขวา',
  };
  return labels[joint] ?? joint;
}

function buildLocalFeedbackMessage(joint: string, sign: number, startTime: number, endTime: number) {
  const side = joint.startsWith('left_') ? 'ซ้าย' : 'ขวา';
  const feedbackByJoint: Record<string, [string, string]> = {
    left_shoulder: ['ต้นแขนซ้ายเปิดหรือยกห่างจากลำตัวมากกว่าท่าครู ลดระดับต้นแขนและผ่อนไหล่ลง', 'ต้นแขนซ้ายตกหรือหุบใกล้ลำตัวเกินไป ยกศอกขึ้นและเปิดวงแขนอีกเล็กน้อย'],
    right_shoulder: ['ต้นแขนขวาเปิดหรือยกห่างจากลำตัวมากกว่าท่าครู ลดระดับต้นแขนและผ่อนไหล่ลง', 'ต้นแขนขวาตกหรือหุบใกล้ลำตัวเกินไป ยกศอกขึ้นและเปิดวงแขนอีกเล็กน้อย'],
    left_elbow: ['แขนซ้ายเหยียดตรงเกินไป งอศอกให้นุ่มและรักษาเส้นแขนให้เป็นวงโค้ง', 'ศอกซ้ายงอและหุบมากเกินไป คลายศอกออกจากลำตัวเพื่อให้วงแขนกว้างขึ้น'],
    right_elbow: ['แขนขวาเหยียดตรงเกินไป งอศอกให้นุ่มและรักษาเส้นแขนให้เป็นวงโค้ง', 'ศอกขวางอและหุบมากเกินไป คลายศอกออกจากลำตัวเพื่อให้วงแขนกว้างขึ้น'],
    left_wrist: ['ข้อมือซ้ายยังตรงเกินไป หักข้อมือเข้าหาท้องแขนอย่างนุ่มนวล', 'ข้อมือซ้ายพับเข้ามากเกินไป คลายข้อมือออกเล็กน้อยและอย่าเกร็ง'],
    right_wrist: ['ข้อมือขวายังตรงเกินไป หักข้อมือเข้าหาท้องแขนอย่างนุ่มนวล', 'ข้อมือขวาพับเข้ามากเกินไป คลายข้อมือออกเล็กน้อยและอย่าเกร็ง'],
    left_hand: ['รูปมือซ้ายกางและแผ่นิ้วกว้างกว่าครู ชิดมือให้เรียงตามต้นแบบ', 'รูปมือซ้ายหุบหรือบิดเข้ามากกว่าครู เปิดนิ้วและหันฝ่ามือให้ตรงกับภาพต้นแบบ'],
    right_hand: ['รูปมือขวากางและแผ่นิ้วกว้างกว่าครู ชิดมือให้เรียงตามต้นแบบ', 'รูปมือขวาหุบหรือบิดเข้ามากกว่าครู เปิดนิ้วและหันฝ่ามือให้ตรงกับภาพต้นแบบ'],
    left_hip: ['สะโพกซ้ายเปิดออกหรือเอนมากกว่าครู ดึงลำตัวกลับและถ่ายน้ำหนักให้อยู่กึ่งกลาง', 'สะโพกซ้ายยังไม่ส่งตามจังหวะครู ถ่ายน้ำหนักมาทางซ้ายเพิ่มอีกเล็กน้อย'],
    right_hip: ['สะโพกขวาเปิดออกหรือเอนมากกว่าครู ดึงลำตัวกลับและถ่ายน้ำหนักให้อยู่กึ่งกลาง', 'สะโพกขวายังไม่ส่งตามจังหวะครู ถ่ายน้ำหนักมาทางขวาเพิ่มอีกเล็กน้อย'],
    left_knee: ['เข่าซ้ายเหยียดตึงเกินไป ผ่อนเข่าและย่อตามจังหวะให้การเคลื่อนไหวนุ่มขึ้น', 'เข่าซ้ายย่อลึกเกินไป ยืดตัวขึ้นเล็กน้อยและรักษาน้ำหนักให้สมดุล'],
    right_knee: ['เข่าขวาเหยียดตึงเกินไป ผ่อนเข่าและย่อตามจังหวะให้การเคลื่อนไหวนุ่มขึ้น', 'เข่าขวาย่อลึกเกินไป ยืดตัวขึ้นเล็กน้อยและรักษาน้ำหนักให้สมดุล'],
    left_ankle: ['เท้าซ้ายเหยียดหรือเปิดมากเกินไป ลดการกดปลายเท้าและวางเท้าให้ใกล้ภาพครู', 'ข้อเท้าซ้ายยังพับไม่พอ เหยียดปลายเท้าและจัดทิศเท้าให้ชัดขึ้น'],
    right_ankle: ['เท้าขวาเหยียดหรือเปิดมากเกินไป ลดการกดปลายเท้าและวางเท้าให้ใกล้ภาพครู', 'ข้อเท้าขวายังพับไม่พอ เหยียดปลายเท้าและจัดทิศเท้าให้ชัดขึ้น'],
  };
  const choices = feedbackByJoint[joint];
  const advice = choices
    ? choices[sign > 0 ? 0 : 1]
    : `ตำแหน่งด้าน${side}ยังไม่ตรงกับจังหวะครู ลองดูภาพเปรียบเทียบแล้วปรับให้ใกล้ต้นแบบมากขึ้น`;
  return `ช่วงเวลา ${formatFeedbackTime(startTime)} - ${formatFeedbackTime(endTime)} (${localJointLabel(joint)}) ${advice}`;
}

function buildDetailedHandFeedback(
  studentFrames: StudentHandFrame[],
  teacherFrames: TeacherHandFrame[],
): FeedbackItem[] {
  if (studentFrames.length < 5 || teacherFrames.length < 5) return [];
  const teacher = [...teacherFrames].sort((a, b) => a.timestamp - b.timestamp);
  const results: FeedbackItem[] = [];

  (['left', 'right'] as const).forEach(side => {
    const samples = studentFrames.flatMap((frame, studentFrameIndex) => {
      const feature = frame[side];
      if (!feature) return [];
      let teacherFrameIndex = 0;
      let nearestTime = Number.POSITIVE_INFINITY;
      teacher.forEach((candidate, index) => {
        const delta = Math.abs(candidate.timestamp - frame.timestamp);
        if (delta < nearestTime) {
          nearestTime = delta;
          teacherFrameIndex = index;
        }
      });
      const teacherFrame = teacher[teacherFrameIndex];
      if (nearestTime > 0.55 || !teacherFrame?.hands.length) return [];
      const comparisons = teacherFrame.hands.map(candidate => ({
        feature: candidate,
        difference: handShapeDifference(feature, candidate),
      })).sort((a, b) => a.difference.total - b.difference.total);
      return [{
        frame,
        studentFrameIndex,
        teacherFrame,
        teacherFrameIndex,
        studentFeature: feature,
        teacherFeature: comparisons[0].feature,
        difference: comparisons[0].difference,
      }];
    });

    let segmentStart = -1;
    let previousErrorIndex = -1;
    const finishSegment = (endIndex: number) => {
      if (segmentStart < 0 || endIndex < segmentStart) return;
      const segment = samples.slice(segmentStart, endIndex + 1);
      const duration = segment[segment.length - 1].frame.timestamp - segment[0].frame.timestamp;
      if (duration < 0.6 || segment.length < 4) return;
      const worst = [...segment].sort((a, b) => b.difference.total - a.difference.total)[0];
      const dominant = (Object.entries(worst.difference.parts) as Array<[keyof HandShapeFeature, number]>)
        .sort((a, b) => Math.abs(b[1]) - Math.abs(a[1]))[0];
      const sideLabel = side === 'left' ? 'ซ้าย' : 'ขวา';
      const advice = dominant[0] === 'pinch'
        ? dominant[1] > 0
          ? `นิ้วหัวแม่มือกับนิ้วชี้ของมือ${sideLabel}แยกจากกันมากกว่าครู จัดจุดจีบให้ชัดและผ่อนนิ้วที่เหลือ`
          : `มือ${sideLabel}บีบจีบชิดและเกร็งกว่าครู คลายปลายนิ้วเล็กน้อยให้รูปมือนุ่มขึ้น`
        : dominant[0] === 'spread'
          ? dominant[1] > 0
            ? `นิ้วมือ${sideLabel}กางแยกกันมากกว่าครู ชิดมือให้เรียงตามต้นแบบ`
            : `นิ้วมือ${sideLabel}หุบติดกันมากกว่าครู กรีดนิ้วออกพองามให้เห็นรูปมือชัดขึ้น`
          : dominant[1] > 0
            ? `นิ้วมือ${sideLabel}เหยียดเกร็งกว่าครู ผ่อนข้อนิ้วและรักษาปลายนิ้วให้อ่อนช้อย`
            : `ปลายนิ้วมือ${sideLabel}ยังงอมากกว่าครู เหยียดนิ้วให้ยาวขึ้นโดยไม่เกร็ง`;

      results.push({
        joint: `${side}_hand`,
        startTime: Number(segment[0].frame.timestamp.toFixed(2)),
        endTime: Number(segment[segment.length - 1].frame.timestamp.toFixed(2)),
        studentTime: Number(worst.frame.timestamp.toFixed(2)),
        teacherTime: Number(worst.teacherFrame.timestamp.toFixed(2)),
        studentFrameIndex: worst.studentFrameIndex,
        teacherFrameIndex: worst.teacherFrameIndex,
        maxError: Number((worst.difference.total * 100).toFixed(1)),
        message: `ช่วงเวลา ${formatFeedbackTime(segment[0].frame.timestamp)} - ${formatFeedbackTime(segment[segment.length - 1].frame.timestamp)} (รูปมือ${sideLabel}) ${advice}`,
      });
    };

    samples.forEach((sample, index) => {
      const isError = sample.difference.total > HAND_SHAPE_TOLERANCE;
      const separated = previousErrorIndex >= 0
        && sample.frame.timestamp - samples[previousErrorIndex].frame.timestamp > 0.5;
      if (isError && (segmentStart < 0 || separated)) {
        if (separated) finishSegment(previousErrorIndex);
        segmentStart = index;
      }
      if (isError) {
        previousErrorIndex = index;
      } else if (segmentStart >= 0) {
        finishSegment(previousErrorIndex);
        segmentStart = -1;
        previousErrorIndex = -1;
      }
    });
    if (segmentStart >= 0) finishSegment(previousErrorIndex);
  });

  return results
    .sort((a, b) => (b.maxError ?? 0) - (a.maxError ?? 0))
    .slice(0, 2);
}

export async function evaluateStudentAnglesLocally(
  studentAngles: RecordedFrame[],
  trackingMode: TrackingMode,
  studentHandFrames: StudentHandFrame[] = [],
  teacherHandFrames: TeacherHandFrame[] = [],
  segmentDurationSeconds?: number,
): Promise<EvaluationResult> {
  const activeAngleKeys = angleKeysForMode(trackingMode);
  const student = prepareAngleFrames(studentAngles, activeAngleKeys);
  if (student.length < 12) {
    throw new Error('Not enough reliable pose frames were captured');
  }

  const teachers = await Promise.all([1, 2, 3, 4].map(async idx => {
    const res = await fetch(`/chapter3-database/teacher_${idx}.json`);
    if (!res.ok) throw new Error(`Teacher database ${idx} not found`);
    const frames = (await res.json()) as RecordedFrame[];
    const assessmentEnd = segmentDurationSeconds
      ? DANCE_START_DELAY_SECONDS + segmentDurationSeconds + 0.2
      : Number.POSITIVE_INFINITY;
    return {
      idx,
      frames: prepareAngleFrames(
        frames.filter(frame => (
          Number(frame.timestamp) >= DANCE_START_DELAY_SECONDS
          && Number(frame.timestamp) <= assessmentEnd
        )),
        activeAngleKeys,
      ),
    };
  }));

  let bestTeacher = teachers[0];
  let bestDistance = Number.POSITIVE_INFINITY;
  let bestPath: Array<[number, number]> = [];

  teachers.forEach(teacher => {
    if (!teacher.frames.length) return;
    const { distance, path } = exactDtwPath(student, teacher.frames, activeAngleKeys);
    const normalizedDistance = distance / Math.max(1, path.length);
    if (normalizedDistance < bestDistance) {
      bestDistance = normalizedDistance;
      bestTeacher = teacher;
      bestPath = path;
    }
  });

  if (!bestPath.length || !Number.isFinite(bestDistance)) {
    throw new Error('No usable reference sequence for this recording');
  }

  const teacherIndexTotals = new Map<number, { sum: number; count: number }>();
  bestPath.forEach(([i, j]) => {
    const current = teacherIndexTotals.get(i) ?? { sum: 0, count: 0 };
    current.sum += j;
    current.count += 1;
    teacherIndexTotals.set(i, current);
  });

  const iToJ = new Map<number, number>();
  teacherIndexTotals.forEach(({ sum, count }, i) => {
    iToJ.set(i, Math.max(0, Math.min(bestTeacher.frames.length - 1, Math.round(sum / count))));
  });

  const frameMeanExcesses: number[] = [];
  const frameWorstExcesses: number[] = [];
  const totalAngleWeight = activeAngleKeys.reduce((sum, key) => sum + ANGLE_WEIGHTS[key], 0);
  student.forEach((studentFrame, i) => {
    const j = iToJ.get(i);
    if (j === undefined) return;
    const teacherFrame = bestTeacher.frames[j];
    let weightedExcess = 0;
    let worstWeightedExcess = 0;
    activeAngleKeys.forEach(key => {
      const excess = Math.max(
        0,
        Math.abs(studentFrame[key] - teacherFrame[key]) - ANGLE_TOLERANCE_DEGREES,
      ) * ANGLE_WEIGHTS[key];
      weightedExcess += excess;
      worstWeightedExcess = Math.max(worstWeightedExcess, excess);
    });
    frameMeanExcesses.push(weightedExcess / totalAngleWeight);
    frameWorstExcesses.push(worstWeightedExcess);
  });

  const meanPoseExcess = frameMeanExcesses.reduce((sum, value) => sum + value, 0) / Math.max(1, frameMeanExcesses.length);
  const worstFrameCount = Math.max(1, Math.ceil(frameWorstExcesses.length * 0.2));
  const sustainedWorstExcess = [...frameWorstExcesses]
    .sort((a, b) => b - a)
    .slice(0, worstFrameCount)
    .reduce((sum, value) => sum + value, 0) / worstFrameCount;
  const effectivePoseExcess = meanPoseExcess * 0.6 + sustainedWorstExcess * 0.4;
  const poseScore = 100 * Math.exp(-effectivePoseExcess / 25);

  const motionExcessValues: number[] = [];
  for (let i = 1; i < student.length; i += 1) {
    const previousTeacherIdx = iToJ.get(i - 1);
    const teacherIdx = iToJ.get(i);
    if (previousTeacherIdx === undefined || teacherIdx === undefined || previousTeacherIdx === teacherIdx) continue;
    activeAngleKeys.forEach(key => {
      const studentChange = student[i][key] - student[i - 1][key];
      const teacherChange = bestTeacher.frames[teacherIdx][key] - bestTeacher.frames[previousTeacherIdx][key];
      motionExcessValues.push(Math.max(0, Math.abs(studentChange - teacherChange) - 6) * ANGLE_WEIGHTS[key]);
    });
  }
  const meanMotionExcess = motionExcessValues.reduce((sum, value) => sum + value, 0) / Math.max(1, motionExcessValues.length);
  const motionScore = 100 * Math.exp(-meanMotionExcess / 24);

  const teacherDuration = Math.max(
    1,
    bestTeacher.frames[bestTeacher.frames.length - 1].timestamp - bestTeacher.frames[0].timestamp,
  );
  const studentDuration = Math.max(0, student[student.length - 1].timestamp - student[0].timestamp);
  const expectedSamples = teacherDuration * MIN_RELIABLE_CAPTURE_FPS;
  const sampleCoverage = Math.min(1, student.length / Math.max(1, expectedSamples));
  const timeCoverage = Math.min(1, studentDuration / teacherDuration);
  const captureQuality = sampleCoverage * 0.65 + timeCoverage * 0.35;
  const coverageMultiplier = 0.7 + captureQuality * 0.3;
  const rawScore = Math.max(0, Math.min(100, Math.round((poseScore * 0.88 + motionScore * 0.12) * coverageMultiplier)));
  // Scores below the pass line stay unchanged. Above it, use a wider 70-100
  // band so a successful performance is graded with useful detail.
  const score = rawScore > 50
    ? Math.min(100, Math.round(70 + 30 * Math.pow((rawScore - 50) / 50, 0.82)))
    : rawScore;

  const feedbacks: FeedbackItem[] = [];
  const addSegment = (joint: AngleKey, startIdx: number, endIdx: number, sign: number) => {
    if (endIdx <= startIdx) return;
    const duration = student[endIdx].timestamp - student[startIdx].timestamp;
    if (duration < 0.6) return;

    let sampleIdx = startIdx;
    let maxError = -1;
    for (let idx = startIdx; idx <= endIdx; idx += 1) {
      const teacherIdx = iToJ.get(idx);
      if (teacherIdx === undefined) continue;
      const diff = student[idx][joint] - bestTeacher.frames[teacherIdx][joint];
      const absDiff = Math.abs(diff);
      if (absDiff > maxError) {
        maxError = absDiff;
        sampleIdx = idx;
      }
    }

    const teacherFrameIndex = iToJ.get(sampleIdx);
    if (teacherFrameIndex === undefined) return;
    const studentFrame = student[sampleIdx];
    const teacherFrame = bestTeacher.frames[teacherFrameIndex];
    const angleDiff = studentFrame[joint] - teacherFrame[joint];

    feedbacks.push({
      joint,
      startTime: Number(student[startIdx].timestamp.toFixed(2)),
      endTime: Number(student[endIdx].timestamp.toFixed(2)),
      studentTime: Number(studentFrame.timestamp.toFixed(2)),
      teacherTime: Number(teacherFrame.timestamp.toFixed(2)),
      studentFrameIndex: sampleIdx,
      teacherFrameIndex,
      studentAngle: Number(studentFrame[joint].toFixed(1)),
      teacherAngle: Number(teacherFrame[joint].toFixed(1)),
      angleDiff: Number(angleDiff.toFixed(1)),
      maxError: Number(Math.abs(angleDiff).toFixed(1)),
      message: buildLocalFeedbackMessage(joint, sign, student[startIdx].timestamp, student[endIdx].timestamp),
    });
  };

  activeAngleKeys.forEach(joint => {
    let inError = false;
    let startIdx = 0;
    let lastErrorIdx = 0;
    let sign = 0;
    let quietFrames = 0;

    student.forEach((_, i) => {
      const teacherIdx = iToJ.get(i);
      if (teacherIdx === undefined) return;
      const from = Math.max(0, i - 1);
      const to = Math.min(student.length, i + 2);
      const nearbyDiffs: number[] = [];
      for (let sampleIdx = from; sampleIdx < to; sampleIdx += 1) {
        const nearbyTeacherIdx = iToJ.get(sampleIdx);
        if (nearbyTeacherIdx === undefined) continue;
        nearbyDiffs.push(student[sampleIdx][joint] - bestTeacher.frames[nearbyTeacherIdx][joint]);
      }
      const diff = nearbyDiffs.reduce((sum, value) => sum + value, 0) / Math.max(1, nearbyDiffs.length);

      if (Math.abs(diff) > ANGLE_TOLERANCE_DEGREES) {
        const currentSign = diff > 0 ? 1 : -1;
        if (!inError) {
          inError = true;
          startIdx = i;
          sign = currentSign;
        } else if (currentSign !== sign) {
          addSegment(joint, startIdx, lastErrorIdx, sign);
          startIdx = i;
          sign = currentSign;
        }
        lastErrorIdx = i;
        quietFrames = 0;
      } else if (inError) {
        quietFrames += 1;
        if (quietFrames > 2) {
          addSegment(joint, startIdx, lastErrorIdx, sign);
          inError = false;
          quietFrames = 0;
        }
      }
    });

    if (inError) {
      addSegment(joint, startIdx, lastErrorIdx, sign);
    }
  });

  const detailedHandFeedback = buildDetailedHandFeedback(studentHandFrames, teacherHandFrames);
  if (detailedHandFeedback.length > 0) {
    const detailedJoints = new Set(detailedHandFeedback.map(item => item.joint));
    for (let index = feedbacks.length - 1; index >= 0; index -= 1) {
      if (detailedJoints.has(feedbacks[index].joint)) feedbacks.splice(index, 1);
    }
    feedbacks.push(...detailedHandFeedback);
  }

  const strongestFeedbacks = feedbacks
    .sort((a, b) => (
      (b.maxError ?? 0) * ANGLE_WEIGHTS[b.joint as AngleKey]
      - (a.maxError ?? 0) * ANGLE_WEIGHTS[a.joint as AngleKey]
    ))
    .slice(0, MAX_FEEDBACK_SEGMENTS)
    .sort((a, b) => a.startTime - b.startTime || (b.maxError ?? 0) - (a.maxError ?? 0));

  return {
    score,
    matched_teacher_idx: bestTeacher.idx,
    matched_style_name: `teacher_${bestTeacher.idx}`,
    analysis_tolerance_degrees: ANGLE_TOLERANCE_DEGREES,
    capture_quality: Number((captureQuality * 100).toFixed(1)),
    frames_analyzed: student.length,
    tracking_mode: trackingMode,
    feedbacks: strongestFeedbacks,
  };
}

export default function Chapter3DancePractice({
  onComplete,
  onClose,
  variant = 'exam',
  segmentDurationSeconds,
  stageTitle,
}: Chapter3DancePracticeProps) {
  const isPractice = variant === 'practice';
  const [phase, setPhase] = useState<'intro' | 'observe' | 'framing' | 'countdown' | 'dancing' | 'evaluating' | 'result'>('intro');
  const [trackingMode, setTrackingMode] = useState<TrackingMode>('full');
  const [cameraLoading, setCameraLoading] = useState(false);
  const [cameraActive, setCameraActive] = useState(false);
  const [cameraReady, setCameraReady] = useState(false);
  const [cameraError, setCameraError] = useState<string | null>(null);
  const [mpReady, setMpReady] = useState(false);
  const [poseTracking, setPoseTracking] = useState(false);
  const [countdown, setCountdown] = useState(7);
  const [songProgress, setSongProgress] = useState(0);
  const [songDuration, setSongDuration] = useState(0);
  const [evalResult, setEvalResult] = useState<EvaluationResult | null>(null);
  const [evaluationError, setEvaluationError] = useState<string | null>(null);
  const [selectedFeedbackIdx, setSelectedFeedbackIdx] = useState<number | null>(null);
  const [framingProgress, setFramingProgress] = useState(0);
  const [playbackError, setPlaybackError] = useState<string | null>(null);

  // Audio and Video states
  const [videoLoaded, setVideoLoaded] = useState(false);

  // MediaPipe & Camera references
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const poseLmRef = useRef<PoseLandmarker | null>(null);
  const handLmRef = useRef<HandLandmarker | null>(null);
  const teacherHandLmRef = useRef<HandLandmarker | null>(null);
  const rafRef = useRef<number | null>(null);
  const referenceSyncTimerRef = useRef<number | null>(null);
  const refVideoRetryTimersRef = useRef<number[]>([]);
  const lastHandDetectMsRef = useRef(0);
  const lastHandLmsRef = useRef<any[]>([]);
  const latestStudentHandFeaturesRef = useRef<{ left?: HandShapeFeature; right?: HandShapeFeature }>({});
  const latestStudentHandsSeenAtRef = useRef(0);
  const studentHandFramesRef = useRef<StudentHandFrame[]>([]);
  const teacherHandFramesRef = useRef<TeacherHandFrame[]>([]);
  const lastTeacherHandVideoTimeRef = useRef(-1);
  const lastPoseLmsRef = useRef<any[]>([]);
  const lastPoseVideoTimeRef = useRef(-1);
  const lastPoseDetectMsRef = useRef(0);
  const lastOverlayRenderMsRef = useRef(0);
  const poseErrorLoggedRef = useRef(false);
  const handErrorLoggedRef = useRef(false);
  const teacherHandErrorLoggedRef = useRef(false);
  const latestPoseSeenAtRef = useRef(0);
  const lastPoseUiUpdateRef = useRef(0);
  const cameraRecoveryRef = useRef(false);
  const cameraStartInFlightRef = useRef(false);
  const cameraRequestVersionRef = useRef(0);
  const framingStartRequestedRef = useRef(false);
  const performanceProfileRef = useRef<RuntimePerformanceProfile>(getRuntimePerformanceProfile());

  // Audio & Reference Video references
  const audioElRef = useRef<HTMLAudioElement | null>(null);
  const refVideoRef = useRef<HTMLVideoElement | null>(null);

  // Recording variables
  const recordIntervalRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const recordedFramesRef = useRef<RecordedFrame[]>([]);
  const studentSnapshotsRef = useRef<StudentSnapshot[]>([]);
  const captureCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const pendingSnapshotCapturesRef = useRef<Promise<void>[]>([]);
  const attemptVersionRef = useRef(0);
  const lastSnapshotTimestampRef = useRef(0);
  const danceStartTimeRef = useRef<number>(0);
  const finishRequestedRef = useRef(false);
  const danceStartedRef = useRef(false);
  const scoringWindowEndedRef = useRef(false);
  const angleHistoryRef = useRef<Record<AngleKey, number[]>>(createEmptyAngleHistory());

  const releaseStudentSnapshots = () => {
    studentSnapshotsRef.current.forEach(snapshot => {
      if (snapshot.image.startsWith('blob:')) URL.revokeObjectURL(snapshot.image);
    });
    studentSnapshotsRef.current = [];
  };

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

  // ── Load MediaPipe ────────────────────────────────────────────────────────
  useEffect(() => {
    let alive = true;
    (async () => {
      try {
        const poseModelAssetPath = performanceProfileRef.current.poseIntervalMs >= 120
          ? '/vision/pose_landmarker_lite.task'
          : '/vision/pose_landmarker_full.task';
        const vision = await FilesetResolver.forVisionTasks(
          '/vision/wasm'
        );
        let pose: PoseLandmarker;
        try {
          pose = await PoseLandmarker.createFromOptions(vision, {
            baseOptions: {
              modelAssetPath: poseModelAssetPath,
              delegate: 'GPU',
            },
            runningMode: 'VIDEO',
            numPoses: 1,
            minPoseDetectionConfidence: 0.3,
            minPosePresenceConfidence: 0.3,
            minTrackingConfidence: 0.3,
          });
        } catch (gpuError) {
          console.warn('GPU pose model unavailable, retrying on CPU:', gpuError);
          pose = await PoseLandmarker.createFromOptions(vision, {
            baseOptions: {
              modelAssetPath: poseModelAssetPath,
              delegate: 'CPU',
            },
            runningMode: 'VIDEO',
            numPoses: 1,
            minPoseDetectionConfidence: 0.3,
            minPosePresenceConfidence: 0.3,
            minTrackingConfidence: 0.3,
          });
        }

        let hand: HandLandmarker | null = null;
        try {
          hand = await HandLandmarker.createFromOptions(vision, {
            baseOptions: {
              modelAssetPath: '/vision/hand_landmarker.task',
              delegate: 'CPU',
            },
            runningMode: 'VIDEO',
            numHands: 2,
            minHandDetectionConfidence: 0.4,
            minTrackingConfidence: 0.4,
          });
        } catch (handError) {
          console.warn('Hand tracking unavailable; continuing with body-angle scoring:', handError);
        }

        let teacherHand: HandLandmarker | null = null;
        if (hand) {
          try {
            teacherHand = await HandLandmarker.createFromOptions(vision, {
              baseOptions: {
                modelAssetPath: '/vision/hand_landmarker.task',
                delegate: 'CPU',
              },
              runningMode: 'VIDEO',
              numHands: 2,
              minHandDetectionConfidence: 0.4,
              minTrackingConfidence: 0.4,
            });
          } catch (teacherHandError) {
            console.warn('Teacher hand comparison unavailable:', teacherHandError);
          }
        }

        if (alive) {
          poseLmRef.current = pose;
          handLmRef.current = hand;
          teacherHandLmRef.current = teacherHand;
          setMpReady(true);
        } else {
          pose.close();
          hand?.close();
          teacherHand?.close();
        }
      } catch (e) {
        console.error('MediaPipe landmarker load failed:', e);
      }
    })();
    return () => {
      alive = false;
      poseLmRef.current?.close();
      handLmRef.current?.close();
      teacherHandLmRef.current?.close();
      poseLmRef.current = null;
      handLmRef.current = null;
      teacherHandLmRef.current = null;
    };
  }, []);

  // ── Web Camera Activation ──────────────────────────────────────────────────
  const waitForStudentVideo = async () => {
    for (let i = 0; i < 30; i += 1) {
      if (videoRef.current) return videoRef.current;
      await new Promise(resolve => setTimeout(resolve, 50));
    }
    return null;
  };

  const attachCameraStream = useCallback(async (stream: MediaStream) => {
    const videoEl = await waitForStudentVideo();
    if (!videoEl) return false;

    if (videoEl.srcObject !== stream) {
      videoEl.srcObject = stream;
    }
    videoEl.muted = true;
    videoEl.playsInline = true;

    for (let attempt = 0; attempt < 50; attempt += 1) {
      if (!hasLiveVideoTrack(stream) || videoEl.srcObject !== stream) return false;
      await videoEl.play().catch(() => {});
      if (
        videoEl.readyState >= HTMLMediaElement.HAVE_CURRENT_DATA
        && videoEl.videoWidth > 0
        && videoEl.videoHeight > 0
        && !videoEl.paused
      ) {
        setCameraActive(true);
        setCameraReady(true);
        return true;
      }
      await new Promise(resolve => window.setTimeout(resolve, 100));
    }

    setCameraReady(false);
    return false;
  }, []);

  const startCamera = useCallback(async () => {
    if (cameraStartInFlightRef.current) return false;
    cameraStartInFlightRef.current = true;
    const requestVersion = ++cameraRequestVersionRef.current;
    setCameraLoading(true);
    setCameraError(null);
    setCameraReady(false);
    try {
      if (hasLiveVideoTrack(streamRef.current)) {
        const attached = await attachCameraStream(streamRef.current!);
        if (!attached) {
          setCameraError('เปิดกล้องได้แต่ยังไม่ได้รับภาพ กรุณากดเปิดกล้องอีกครั้ง');
        }
        return attached;
      }

      streamRef.current?.getTracks().forEach(track => track.stop());
      streamRef.current = null;

      const savedResolution = localStorage.getItem('wanna_camera_resolution') || '720p';
      const resolutionMap: Record<string, { width: number; height: number }> = {
        '480p': { width: 854, height: 480 },
        '720p': { width: 1280, height: 720 },
      };
      const resolution = resolutionMap[savedResolution] ?? resolutionMap['720p'];
      const streamRequest = navigator.mediaDevices.getUserMedia({
        video: {
          width: { ideal: resolution.width },
          height: { ideal: resolution.height },
          facingMode: { ideal: 'user' },
          frameRate: { ideal: 30, max: 30 },
        },
        audio: false,
      });
      const stream = await new Promise<MediaStream>((resolve, reject) => {
        let settled = false;
        const timeoutId = window.setTimeout(() => {
          if (settled) return;
          settled = true;
          const timeoutError = new Error('Camera permission request timed out');
          timeoutError.name = 'CameraTimeoutError';
          reject(timeoutError);
        }, CAMERA_REQUEST_TIMEOUT_MS);

        streamRequest.then(candidate => {
          if (settled || requestVersion !== cameraRequestVersionRef.current) {
            candidate.getTracks().forEach(track => track.stop());
            return;
          }
          settled = true;
          window.clearTimeout(timeoutId);
          resolve(candidate);
        }).catch(error => {
          if (settled) return;
          settled = true;
          window.clearTimeout(timeoutId);
          reject(error);
        });
      });
      if (requestVersion !== cameraRequestVersionRef.current) {
        stream.getTracks().forEach(track => track.stop());
        return false;
      }
      streamRef.current = stream;
      setCameraActive(true);
      stream.getVideoTracks().forEach(track => {
        track.onended = () => {
          setCameraActive(false);
          setCameraReady(false);
          setPoseTracking(false);
          setCameraError('สัญญาณกล้องหยุดทำงาน กรุณาเปิดกล้องใหม่อีกครั้ง');
        };
        track.onmute = null;
        track.onunmute = () => setCameraActive(true);
      });
      const attached = await attachCameraStream(stream);
      if (!attached) {
        setCameraError('กล้องเปิดอยู่แต่ไม่มีภาพ กรุณาตรวจว่ากล้องไม่ได้ถูกใช้งานโดยโปรแกรมอื่น');
      }
      return attached;
    } catch (e: any) {
      setCameraActive(false);
      setCameraReady(false);
      const denied = e?.name === 'NotAllowedError' || e?.name === 'SecurityError';
      const timedOut = e?.name === 'CameraTimeoutError';
      setCameraError(
        timedOut
          ? 'ยังไม่ได้รับการตอบกลับจากกล้อง กรุณาอนุญาตใช้กล้องที่แถบด้านบน แล้วกดเปิดกล้องอีกครั้ง'
          : denied
          ? 'ยังไม่ได้อนุญาตใช้กล้อง กรุณาเปิดสิทธิ์กล้องแล้วลองอีกครั้ง'
          : 'ไม่สามารถเปิดกล้องได้ กรุณาปิดโปรแกรมอื่นที่กำลังใช้กล้องแล้วลองใหม่',
      );
      return false;
    } finally {
      if (requestVersion === cameraRequestVersionRef.current) {
        cameraStartInFlightRef.current = false;
      }
      setCameraLoading(false);
    }
  }, [attachCameraStream]);

  const stopCamera = useCallback(() => {
    cameraRequestVersionRef.current += 1;
    cameraStartInFlightRef.current = false;
    streamRef.current?.getTracks().forEach(t => {
      t.onended = null;
      t.onmute = null;
      t.onunmute = null;
      t.stop();
    });
    streamRef.current = null;
    if (videoRef.current) videoRef.current.srcObject = null;
    if (rafRef.current) {
      cancelAnimationFrame(rafRef.current);
      rafRef.current = null;
    }
    setCameraActive(false);
    setCameraReady(false);
    setCameraLoading(false);
    setPoseTracking(false);
  }, []);

  // Clean up on unmount
  useEffect(() => {
    return () => {
      stopCamera();
      if (recordIntervalRef.current) clearInterval(recordIntervalRef.current);
      if (referenceSyncTimerRef.current) window.clearInterval(referenceSyncTimerRef.current);
      refVideoRetryTimersRef.current.forEach(timerId => window.clearTimeout(timerId));
      refVideoRetryTimersRef.current = [];
      releaseStudentSnapshots();
    };
  }, [stopCamera]);

  useEffect(() => {
    if (phase !== 'observe' && phase !== 'framing' && phase !== 'countdown' && phase !== 'dancing') return;

    const keepCameraAlive = () => {
      if (cameraLoading) return;
      const stream = streamRef.current;
      const live = hasLiveVideoTrack(stream);

      if (live && stream) {
        if (!cameraActive) setCameraActive(true);
        const video = videoRef.current;
        const hasFrame = !!video
          && video.srcObject === stream
          && video.readyState >= HTMLMediaElement.HAVE_CURRENT_DATA
          && video.videoWidth > 0
          && video.videoHeight > 0
          && !video.paused;

        if (hasFrame) {
          if (!cameraReady) setCameraReady(true);
        } else if (!cameraRecoveryRef.current) {
          setCameraReady(false);
          cameraRecoveryRef.current = true;
          attachCameraStream(stream)
            .then(attached => {
              if (!attached && hasLiveVideoTrack(streamRef.current)) {
                setCameraError('กล้องยังเปิดอยู่แต่ภาพหยุดทำงาน กรุณาเปิดกล้องอีกครั้ง');
              }
            })
            .finally(() => {
              cameraRecoveryRef.current = false;
            });
        }
        return;
      }

      if (stream || cameraActive || cameraReady) {
        setCameraActive(false);
        setCameraReady(false);
        setPoseTracking(false);
        setCameraError(current => current ?? 'สัญญาณกล้องหยุดทำงาน กรุณาเปิดกล้องใหม่อีกครั้ง');
      }
    };

    keepCameraAlive();
    const timer = window.setInterval(keepCameraAlive, 500);
    return () => window.clearInterval(timer);
  }, [phase, cameraActive, cameraReady, cameraLoading, attachCameraStream]);

  const playReferenceVideo = useCallback((fromStart = false) => {
    const video = refVideoRef.current;
    if (!video) return;

    refVideoRetryTimersRef.current.forEach(timerId => window.clearTimeout(timerId));
    refVideoRetryTimersRef.current = [];
    video.muted = true;
    video.playsInline = true;
    if (fromStart) {
      try {
        video.currentTime = 0;
      } catch {}
    }

    const tryPlay = () => {
      video.play().catch(e => console.error("Reference video play blocked:", e));
    };

    if (video.readyState >= 2) {
      tryPlay();
      return;
    }

    const onReady = () => tryPlay();
    video.addEventListener('loadeddata', onReady, { once: true });
    video.addEventListener('canplay', onReady, { once: true });
    refVideoRetryTimersRef.current = [250, 900].map(delay =>
      window.setTimeout(() => {
        if (video.readyState >= 2) tryPlay();
      }, delay)
    );
  }, []);

  // ── Main Controller Loops ──────────────────────────────────────────────────
  const resetAttemptData = () => {
    attemptVersionRef.current += 1;
    audioElRef.current?.pause();
    if (audioElRef.current) audioElRef.current.currentTime = 0;
    refVideoRef.current?.pause();
    if (refVideoRef.current) refVideoRef.current.currentTime = 0;
    recordedFramesRef.current = [];
    releaseStudentSnapshots();
    pendingSnapshotCapturesRef.current = [];
    studentHandFramesRef.current = [];
    teacherHandFramesRef.current = [];
    latestStudentHandFeaturesRef.current = {};
    latestStudentHandsSeenAtRef.current = 0;
    lastTeacherHandVideoTimeRef.current = -1;
    lastSnapshotTimestampRef.current = 0;
    latestWorldLmsRef.current = null;
    latestPoseSeenAtRef.current = 0;
    lastPoseLmsRef.current = [];
    lastPoseVideoTimeRef.current = -1;
    lastPoseDetectMsRef.current = 0;
    lastOverlayRenderMsRef.current = 0;
    angleHistoryRef.current = createEmptyAngleHistory();
    finishRequestedRef.current = false;
    danceStartedRef.current = false;
    scoringWindowEndedRef.current = false;
    framingStartRequestedRef.current = false;
    setEvalResult(null);
    setEvaluationError(null);
    setSelectedFeedbackIdx(null);
    setPlaybackError(null);
    setFramingProgress(0);
    setSongProgress(0);
    setCountdown(DANCE_START_DELAY_SECONDS);
    setPoseTracking(false);
  };

  const startPracticeWorkflow = async () => {
    resetAttemptData();
    setPhase('framing');

    const cameraOk = await startCamera();
    if (!cameraOk) {
      return;
    }
  };

  const startObservationWorkflow = async () => {
    resetAttemptData();
    setPhase('observe');
    const cameraOk = await startCamera();
    if (!cameraOk) return;
  };

  const beginMusicCountdown = useCallback(() => {
    if (framingStartRequestedRef.current) return;
    const audio = audioElRef.current;
    if (!audio) {
      setPlaybackError('ยังโหลดเพลงไม่เสร็จ กรุณารอสักครู่แล้วแตะเริ่มเพลง');
      return;
    }

    framingStartRequestedRef.current = true;
    setPlaybackError(null);
    setSongProgress(0);
    setCountdown(DANCE_START_DELAY_SECONDS);
    audio.currentTime = 0;
    audio.muted = false;
    setPhase('countdown');
    audio.play().catch(error => {
      console.error('Audio play blocked:', error);
      framingStartRequestedRef.current = false;
      setFramingProgress(0);
      setPlaybackError('เบราว์เซอร์รอการยืนยันเสียง กรุณาแตะปุ่มเริ่มเพลงหนึ่งครั้ง');
      setPhase('framing');
    });
  }, []);

  useEffect(() => {
    if (phase !== 'framing') return;
    if (!cameraReady || !poseTracking || playbackError) {
      setFramingProgress(0);
      return;
    }

    const startedAt = performance.now();
    const progressTimer = window.setInterval(() => {
      const elapsed = performance.now() - startedAt;
      setFramingProgress(Math.min(100, Math.round((elapsed / FRAMING_CONFIRMATION_MS) * 100)));
    }, 50);
    const startTimer = window.setTimeout(() => {
      setFramingProgress(100);
      beginMusicCountdown();
    }, FRAMING_CONFIRMATION_MS);

    return () => {
      window.clearInterval(progressTimer);
      window.clearTimeout(startTimer);
    };
  }, [phase, cameraReady, poseTracking, playbackError, beginMusicCountdown]);

  // Preparation countdown follows the music clock so recording starts at 7.0 seconds.
  useEffect(() => {
    if (phase !== 'countdown' || !cameraReady) return;

    const timer = window.setInterval(() => {
      const current = audioElRef.current?.currentTime ?? 0;
      const remaining = Math.max(0, Math.ceil(DANCE_START_DELAY_SECONDS - current));
      setCountdown(remaining);
      if (current >= DANCE_START_DELAY_SECONDS) startDancing();
    }, 100);

    return () => window.clearInterval(timer);
  }, [phase, cameraReady]);

  // Transition to dancing
  const startDancing = () => {
    if (danceStartedRef.current) return;
    danceStartedRef.current = true;
    setPhase('dancing');
    danceStartTimeRef.current = Date.now();

    // Start reference teacher video
    playReferenceVideo(true);

    // Record angles every 150ms
    if (recordIntervalRef.current) {
      clearInterval(recordIntervalRef.current);
    }
    recordIntervalRef.current = setInterval(() => {
      recordFrame();
    }, STUDENT_RECORD_INTERVAL_MS);
  };

  useEffect(() => {
    if (phase === 'dancing') {
      playReferenceVideo(false);
    }
  }, [phase, videoLoaded, playReferenceVideo]);

  // Keep track of audio track progress
  const handleAudioTimeUpdate = () => {
    if (!audioElRef.current) return;
    const current = audioElRef.current.currentTime;
    setSongProgress(current);

    if (phase === 'countdown') {
      setCountdown(Math.max(0, Math.ceil(DANCE_START_DELAY_SECONDS - current)));
      if (cameraReady && current >= DANCE_START_DELAY_SECONDS) startDancing();
    }

    if (
      phase === 'dancing'
      && segmentDurationSeconds
      && current >= DANCE_START_DELAY_SECONDS + segmentDurationSeconds - 0.05
    ) {
      finishDancing();
      return;
    }

    if (phase === 'dancing' && refVideoRef.current) {
      const targetVideoTime = Math.max(0, current - DANCE_START_DELAY_SECONDS);
      const referenceDuration = refVideoRef.current.duration;
      const referenceFinished = Number.isFinite(referenceDuration)
        && referenceDuration > 0
        && targetVideoTime >= referenceDuration - 0.08;
      if (!referenceFinished && refVideoRef.current.paused) {
        playReferenceVideo(false);
      }
      if (referenceFinished && !scoringWindowEndedRef.current) {
        scoringWindowEndedRef.current = true;
        refVideoRef.current.pause();
        if (recordIntervalRef.current) {
          clearInterval(recordIntervalRef.current);
          recordIntervalRef.current = null;
        }
      }
    }

    // Check if song has finished
    if (phase === 'dancing' && current >= audioElRef.current.duration - 0.25) {
      finishDancing();
    }
  };

  const handleAudioLoadedMetadata = () => {
    if (audioElRef.current) {
      setSongDuration(audioElRef.current.duration);
    }
  };

  useEffect(() => {
    if (phase !== 'dancing') return;

    const keepReferenceLockedToMusic = () => {
      const audio = audioElRef.current;
      const reference = refVideoRef.current;
      if (!audio || !reference) return;

      const targetTime = Math.max(0, audio.currentTime - DANCE_START_DELAY_SECONDS);
      if (Number.isFinite(reference.duration) && reference.duration > 0 && targetTime >= reference.duration - 0.08) {
        reference.pause();
        reference.playbackRate = 1;
        return;
      }
      const drift = reference.currentTime - targetTime;
      if (Math.abs(drift) > 0.65) {
        reference.currentTime = targetTime;
        reference.playbackRate = 1;
      } else if (Math.abs(drift) > 0.12) {
        reference.playbackRate = drift > 0 ? 0.96 : 1.04;
      } else {
        reference.playbackRate = 1;
      }

      if (!audio.paused && reference.paused) playReferenceVideo(false);
    };

    keepReferenceLockedToMusic();
    referenceSyncTimerRef.current = window.setInterval(keepReferenceLockedToMusic, 250);
    return () => {
      if (referenceSyncTimerRef.current) window.clearInterval(referenceSyncTimerRef.current);
      referenceSyncTimerRef.current = null;
      if (refVideoRef.current) refVideoRef.current.playbackRate = 1;
    };
  }, [phase, playReferenceVideo]);

  useEffect(() => {
    if (phase !== 'dancing' || !teacherHandLmRef.current) return;
    const timer = window.setInterval(() => {
      const reference = refVideoRef.current;
      const detector = teacherHandLmRef.current;
      if (!reference || !detector || reference.readyState < 2 || reference.paused) return;
      if (Math.abs(reference.currentTime - lastTeacherHandVideoTimeRef.current) < 0.04) return;
      lastTeacherHandVideoTimeRef.current = reference.currentTime;
      try {
        const result = detector.detectForVideo(reference, performance.now());
        const hands = (result.landmarks ?? [])
          .map(extractHandShape)
          .filter((feature): feature is HandShapeFeature => feature !== null);
        if (!hands.length) return;
        teacherHandFramesRef.current.push({
          timestamp: Number((reference.currentTime + DANCE_START_DELAY_SECONDS).toFixed(3)),
          hands,
        });
        if (teacherHandFramesRef.current.length > 500) teacherHandFramesRef.current.shift();
      } catch (error) {
        if (!teacherHandErrorLoggedRef.current) {
          teacherHandErrorLoggedRef.current = true;
          console.warn('Teacher hand comparison frame failed:', error);
        }
      }
    }, performanceProfileRef.current.teacherHandIntervalMs);
    return () => window.clearInterval(timer);
  }, [phase, videoLoaded]);

  // Record a single frame of student angles
  const latestWorldLmsRef = useRef<any>(null);

  const captureStudentSnapshot = (
    timestamp: number,
    angles: Omit<RecordedFrame, 'timestamp'>,
  ) => {
    const video = videoRef.current;
    if (!video || video.readyState < 2 || !video.videoWidth || !video.videoHeight) return;

    const canvas = captureCanvasRef.current ?? document.createElement('canvas');
    captureCanvasRef.current = canvas;
    const sourceAspect = video.videoWidth / video.videoHeight;
    const width = sourceAspect >= 1 ? 480 : Math.max(1, Math.round(480 * sourceAspect));
    const height = sourceAspect >= 1 ? Math.max(1, Math.round(480 / sourceAspect)) : 480;
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    ctx.save();
    ctx.translate(width, 0);
    ctx.scale(-1, 1);
    ctx.drawImage(video, 0, 0, video.videoWidth, video.videoHeight, 0, 0, width, height);
    ctx.restore();

    const attemptVersion = attemptVersionRef.current;
    const capturePromise = new Promise<void>(resolve => {
      canvas.toBlob(blob => {
        if (blob && attemptVersion === attemptVersionRef.current) {
          const image = URL.createObjectURL(blob);
          studentSnapshotsRef.current.push({ timestamp, image, ...angles });
          if (studentSnapshotsRef.current.length > 120) {
            const removed = studentSnapshotsRef.current.shift();
            if (removed?.image.startsWith('blob:')) URL.revokeObjectURL(removed.image);
          }
        }
        resolve();
      }, 'image/jpeg', 0.58);
    });
    pendingSnapshotCapturesRef.current.push(capturePromise);
    capturePromise.then(() => {
      const index = pendingSnapshotCapturesRef.current.indexOf(capturePromise);
      if (index >= 0) pendingSnapshotCapturesRef.current.splice(index, 1);
    });
  };

  const recordFrame = () => {
    const lms = latestWorldLmsRef.current;
    if (!lms || lms.length < 33 || Date.now() - latestPoseSeenAtRef.current > 900) return;

    const trackedJoints = trackingMode === 'full'
      ? [11, 12, 13, 14, 15, 16, 23, 24, 25, 26, 27, 28, 31, 32]
      : [11, 12, 13, 14, 15, 16, 23, 24];
    const visibility = trackedJoints.reduce((sum, index) => sum + (lms[index]?.visibility ?? 1), 0) / trackedJoints.length;
    if (visibility < 0.28) return;

    try {
      const rawAngles = Object.fromEntries(ANGLE_KEYS.map(key => {
        const [a, b, c] = ANGLE_TRIPLETS[key];
        return [key, calc3DAngle(lms[a], lms[b], lms[c])];
      })) as Record<AngleKey, number>;
      ANGLE_KEYS.forEach(key => {
        const history = [...angleHistoryRef.current[key], rawAngles[key]].slice(-3);
        angleHistoryRef.current[key] = history;
      });

      const relTime = audioElRef.current?.currentTime
        ?? ((Date.now() - danceStartTimeRef.current) / 1000 + DANCE_START_DELAY_SECONDS);
      if (relTime < DANCE_START_DELAY_SECONDS) return;

      const frameAngles = Object.fromEntries(ANGLE_KEYS.map(key => [
        key,
        Number(median(angleHistoryRef.current[key]).toFixed(1)),
      ])) as Omit<RecordedFrame, 'timestamp'>;

      recordedFramesRef.current.push({
        timestamp: parseFloat(relTime.toFixed(3)),
        ...frameAngles
      });

      const detailedHands = latestStudentHandFeaturesRef.current;
      if (
        Date.now() - latestStudentHandsSeenAtRef.current <= 420
        && (detailedHands.left || detailedHands.right)
      ) {
        studentHandFramesRef.current.push({
          timestamp: parseFloat(relTime.toFixed(3)),
          ...(detailedHands.left ? { left: { ...detailedHands.left } } : {}),
          ...(detailedHands.right ? { right: { ...detailedHands.right } } : {}),
        });
        if (studentHandFramesRef.current.length > 500) studentHandFramesRef.current.shift();
      }

      if (relTime - lastSnapshotTimestampRef.current >= STUDENT_SNAPSHOT_INTERVAL_SECONDS) {
        captureStudentSnapshot(parseFloat(relTime.toFixed(3)), frameAngles);
        lastSnapshotTimestampRef.current = relTime;
      }

    } catch (e) {
      console.error("Frame angle calculation failed:", e);
    }
  };

  const finishDancing = async () => {
    if (finishRequestedRef.current) return;
    finishRequestedRef.current = true;

    if (!scoringWindowEndedRef.current) recordFrame();

    if (recordIntervalRef.current) {
      clearInterval(recordIntervalRef.current);
      recordIntervalRef.current = null;
    }

    // Pause audio & video
    audioElRef.current?.pause();
    refVideoRef.current?.pause();

    stopCamera();
    setPhase('evaluating');

    try {
      await Promise.allSettled([...pendingSnapshotCapturesRef.current]);
      if (recordedFramesRef.current.length < 12) {
        throw new Error('Not enough pose frames were captured');
      }

      const result = await evaluateStudentAnglesLocally(
        recordedFramesRef.current,
        trackingMode,
        studentHandFramesRef.current,
        teacherHandFramesRef.current,
        segmentDurationSeconds,
      );

      setEvalResult(result);
      setEvaluationError(null);
      setPhase('result');
      playWannaFeedback(result.score >= 50 ? 'complete' : 'uncomplete');

      setSelectedFeedbackIdx(null);
    } catch (e) {
      console.error(e);
      setEvalResult(null);
      setEvaluationError(trackingMode === 'full'
        ? 'ยังเก็บท่ารำได้ไม่ครบพอสำหรับประเมินจริง กรุณาจัดกล้องให้เห็นตั้งแต่ศีรษะถึงปลายเท้า มือและเท้าไม่หลุดกรอบ แล้วรำใหม่อีกครั้ง'
        : 'ยังเก็บท่ารำได้ไม่ครบพอสำหรับประเมินจริง กรุณาจัดกล้องให้เห็นศีรษะ ไหล่ แขน มือ และช่วงสะโพกชัดเจน แล้วรำใหม่อีกครั้ง'
      );
      setPhase('result');
      playWannaFeedback('uncomplete');
      setSelectedFeedbackIdx(null);
    }
  };

  const handleFinish = () => {
    if (evalResult) {
      // Log to history and invoke completion callbacks
      onComplete(evalResult.score);
    } else {
      onClose();
    }
  };

  // ── RAF render loop for landmarks ──────────────────────────────────────────
  useEffect(() => {
    if (!cameraReady) return;
    const canvas = canvasRef.current;
    const video = videoRef.current;
    if (!canvas || !video) return;
    const ctx = canvas.getContext('2d')!;

    const render = () => {
      if (!hasLiveVideoTrack(streamRef.current)) return;
      rafRef.current = requestAnimationFrame(render);

      if (video.readyState < 2) return;
      const now = performance.now();
      if (now - lastOverlayRenderMsRef.current < performanceProfileRef.current.poseIntervalMs) return;
      lastOverlayRenderMsRef.current = now;

      const canvasScale = Math.min(1, 960 / Math.max(1, video.videoWidth));
      const targetCanvasWidth = Math.max(1, Math.round(video.videoWidth * canvasScale));
      const targetCanvasHeight = Math.max(1, Math.round(video.videoHeight * canvasScale));
      if (video.videoWidth && video.videoHeight && (
        canvas.width !== targetCanvasWidth || canvas.height !== targetCanvasHeight
      )) {
        canvas.width = targetCanvasWidth;
        canvas.height = targetCanvasHeight;
      }
      const W = canvas.width;
      const H = canvas.height;
      ctx.clearRect(0, 0, W, H);

      let worldLms: any = Date.now() - latestPoseSeenAtRef.current <= 900
        ? latestWorldLmsRef.current
        : null;
      let poseLms: any = lastPoseLmsRef.current;
      let handLms: any[] = lastHandLmsRef.current;

      const isNewVideoFrame = Math.abs(video.currentTime - lastPoseVideoTimeRef.current) > 0.0001;
      if (
        poseLmRef.current
        && isNewVideoFrame
        && now - lastPoseDetectMsRef.current >= performanceProfileRef.current.poseIntervalMs
      ) {
        lastPoseDetectMsRef.current = now;
        lastPoseVideoTimeRef.current = video.currentTime;
        try {
          const r = poseLmRef.current.detectForVideo(video, now);
          const detectedPose = r.landmarks?.[0] ?? [];
          const reliablePose = isReliablePose(detectedPose, trackingMode);
          if (reliablePose) {
            poseLms = detectedPose;
            lastPoseLmsRef.current = detectedPose;
          } else {
            poseLms = [];
            lastPoseLmsRef.current = [];
          }
          if (reliablePose && r.worldLandmarks?.length) {
            worldLms = r.worldLandmarks[0];
            latestWorldLmsRef.current = worldLms;
            latestPoseSeenAtRef.current = Date.now();
          }
        } catch (e) {
          if (!poseErrorLoggedRef.current) {
            poseErrorLoggedRef.current = true;
            console.error("Landmarker execution error:", e);
          }
        }
      }

      if (!worldLms && Date.now() - latestPoseSeenAtRef.current > 900) {
        latestWorldLmsRef.current = null;
      }
      if (!poseLms.length) {
        handLms = [];
        lastHandLmsRef.current = [];
        latestStudentHandFeaturesRef.current = {};
      }
      if (now - lastPoseUiUpdateRef.current > 250) {
        lastPoseUiUpdateRef.current = now;
        setPoseTracking(Boolean(worldLms) || Date.now() - latestPoseSeenAtRef.current <= 900);
      }

      if (
        handLmRef.current
        && poseLms.length
        && now - lastHandDetectMsRef.current > performanceProfileRef.current.handIntervalMs
      ) {
        lastHandDetectMsRef.current = now;
        try {
          const r = handLmRef.current.detectForVideo(video, now);
          handLms = r.landmarks ?? [];
          lastHandLmsRef.current = handLms;
          const assignedHands = assignHandsToBody(handLms, poseLms);
          latestStudentHandFeaturesRef.current = assignedHands;
          if (assignedHands.left || assignedHands.right) {
            latestStudentHandsSeenAtRef.current = Date.now();
          }
        } catch (e) {
          if (!handErrorLoggedRef.current) {
            handErrorLoggedRef.current = true;
            console.error("Hand landmarker execution error:", e);
          }
        }
      }

      // Draw mirrored skeleton, hands, ankles and foot tips with a high-contrast
      // double stroke so tracking remains readable on both light and dark video.
      if (poseLms.length >= 17) {
        const mapP = (lm: any) => ({ x: (1 - lm.x) * W, y: lm.y * H });
        const visible = (lm: any) => lm && (lm.visibility === undefined || lm.visibility > 0.12);

        const bodyEdges = [
          [11, 12], [11, 13], [13, 15], [12, 14], [14, 16],
          [11, 23], [12, 24], [23, 24],
          [23, 25], [25, 27], [27, 29], [29, 31], [27, 31],
          [24, 26], [26, 28], [28, 30], [30, 32], [28, 32],
        ];

        ctx.lineCap = 'round';
        ctx.lineJoin = 'round';

        bodyEdges.forEach(([a, b]) => {
          if (visible(poseLms[a]) && visible(poseLms[b])) {
            const pA = mapP(poseLms[a]);
            const pB = mapP(poseLms[b]);
            ctx.beginPath();
            ctx.moveTo(pA.x, pA.y);
            ctx.lineTo(pB.x, pB.y);
            ctx.strokeStyle = 'rgba(5, 8, 18, 0.9)';
            ctx.lineWidth = 9;
            ctx.stroke();
            ctx.strokeStyle = '#FCD34D';
            ctx.lineWidth = 4.5;
            ctx.stroke();
          }
        });

        const keyJoints = [11, 12, 13, 14, 15, 16, 23, 24, 25, 26, 27, 28, 29, 30, 31, 32];
        keyJoints.forEach(idx => {
          if (visible(poseLms[idx])) {
            const pt = mapP(poseLms[idx]);
            ctx.beginPath();
            ctx.arc(pt.x, pt.y, idx >= 27 ? 5.5 : 6.5, 0, Math.PI * 2);
            ctx.fillStyle = idx >= 27 ? '#60A5FA' : '#FCD34D';
            ctx.fill();
            ctx.lineWidth = 2;
            ctx.strokeStyle = '#FFFDF5';
            ctx.stroke();
          }
        });
      }

      const handEdges = [
        [0, 1], [1, 2], [2, 3], [3, 4],
        [0, 5], [5, 6], [6, 7], [7, 8],
        [0, 9], [9, 10], [10, 11], [11, 12],
        [0, 13], [13, 14], [14, 15], [15, 16],
        [0, 17], [17, 18], [18, 19], [19, 20],
        [5, 9], [9, 13], [13, 17],
      ];
      ctx.lineCap = 'round';
      ctx.lineJoin = 'round';
      handLms.forEach(hand => {
        const handColor = '#60A5FA';
        const mapH = (lm: any) => ({ x: (1 - lm.x) * W, y: lm.y * H });
        handEdges.forEach(([a, b]) => {
          if (!hand[a] || !hand[b]) return;
          const pA = mapH(hand[a]);
          const pB = mapH(hand[b]);
          ctx.beginPath();
          ctx.moveTo(pA.x, pA.y);
          ctx.lineTo(pB.x, pB.y);
          ctx.strokeStyle = 'rgba(5, 8, 18, 0.92)';
          ctx.lineWidth = 6;
          ctx.stroke();
          ctx.strokeStyle = handColor;
          ctx.lineWidth = 3.2;
          ctx.stroke();
        });
        hand.forEach((lm: any) => {
          const pt = mapH(lm);
          ctx.beginPath();
          ctx.arc(pt.x, pt.y, 4.5, 0, Math.PI * 2);
          ctx.fillStyle = handColor;
          ctx.fill();
          ctx.strokeStyle = '#FFF';
          ctx.lineWidth = 1.2;
          ctx.stroke();
        });
      });
    };

    render();
    return () => {
      if (rafRef.current) cancelAnimationFrame(rafRef.current);
    };
  }, [cameraReady, trackingMode]);

  // Seek the teacher video to specific feedback timestamp
  const seekTeacherVideo = (time: number, shouldPlay = false) => {
    if (refVideoRef.current) {
      refVideoRef.current.currentTime = Math.max(0, time - DANCE_START_DELAY_SECONDS);
      if (shouldPlay) {
        refVideoRef.current.play().catch(() => {});
      } else {
        refVideoRef.current.pause();
      }
    }
  };

  const formatTime = (seconds: number) => {
    const safe = Math.max(0, seconds || 0);
    return `${Math.floor(safe / 60)}:${Math.floor(safe % 60).toString().padStart(2, '0')}`;
  };

  const jointLabel = (joint: string) => {
    const labels: Record<string, string> = {
      left_elbow: 'ศอกซ้าย',
      right_elbow: 'ศอกขวา',
      left_shoulder: 'ไหล่ซ้าย',
      right_shoulder: 'ไหล่ขวา',
      left_wrist: 'ข้อมือซ้าย',
      right_wrist: 'ข้อมือขวา',
      left_hand: 'รูปมือซ้าย',
      right_hand: 'รูปมือขวา',
      left_hip: 'สะโพกซ้าย',
      right_hip: 'สะโพกขวา',
      left_knee: 'เข่าซ้าย',
      right_knee: 'เข่าขวา',
      left_ankle: 'ข้อเท้าซ้าย',
      right_ankle: 'ข้อเท้าขวา',
    };
    return labels[joint] ?? joint;
  };

  const getStudentSnapshotForFeedback = (fb: FeedbackItem | null) => {
    if (!fb || studentSnapshotsRef.current.length === 0) return null;
    const targetTime = fb.studentTime ?? ((fb.startTime + fb.endTime) / 2);
    return studentSnapshotsRef.current.reduce((best, snapshot) => {
      return Math.abs(snapshot.timestamp - targetTime) < Math.abs(best.timestamp - targetTime)
        ? snapshot
        : best;
    }, studentSnapshotsRef.current[0]);
  };

  useEffect(() => {
    if (phase !== 'result' || !evalResult || selectedFeedbackIdx === null) return;
    const fb = evalResult.feedbacks[selectedFeedbackIdx];
    if (fb) {
      window.setTimeout(() => seekTeacherVideo(fb.teacherTime ?? fb.startTime, false), 80);
    }
  }, [phase, evalResult, selectedFeedbackIdx]);

  const selectedFeedback =
    evalResult && selectedFeedbackIdx !== null
      ? evalResult.feedbacks[selectedFeedbackIdx] ?? null
      : null;
  const selectedSnapshot = getStudentSnapshotForFeedback(selectedFeedback);
  const cameraAvailable = cameraReady && hasLiveVideoTrack(streamRef.current);
  const targetDanceDuration = segmentDurationSeconds
    ?? Math.max(0, songDuration - DANCE_START_DELAY_SECONDS);
  const danceElapsed = Math.max(0, Math.min(
    targetDanceDuration,
    songProgress - DANCE_START_DELAY_SECONDS,
  ));
  const progressPct = targetDanceDuration > 0
    ? Math.min(100, (danceElapsed / targetDanceDuration) * 100)
    : 0;
  const assessmentTimelineDuration = DANCE_START_DELAY_SECONDS + targetDanceDuration;

  return (
    <div className="fixed inset-0 z-50 flex flex-col overflow-hidden bg-[#080808] font-sans text-neutral-200" data-testid="chapter3-practice">

      {/* ── Audio element ──────────────────────────────────────────────────── */}
      <audio
        ref={audioElRef}
        src={MUSIC_URL}
        onTimeUpdate={handleAudioTimeUpdate}
        onLoadedMetadata={handleAudioLoadedMetadata}
        onEnded={finishDancing}
        preload="auto"
      />
      <ThemeBackdrop theme="mixed" />

      {/* Header bar */}
      <div className="relative z-10 flex shrink-0 items-center justify-between gap-2 border-b border-wanna-gold/15 bg-[#101115]/92 px-3 py-2.5 shadow-[0_10px_30px_rgba(0,0,0,0.2)] backdrop-blur-xl sm:px-4">
        <div className="flex min-w-0 flex-1 items-center gap-3">
          <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full border border-wanna-gold/30 bg-wanna-gold/10 text-wanna-gold">
            <Music size={18} className="animate-pulse" />
          </div>
          <div className="min-w-0">
            <h2 className="truncate font-formal text-sm font-bold text-neutral-100 sm:text-lg">
              {stageTitle ?? 'บทเรียนที่ 3: การรำประกอบเพลงดวงจันทร์ขวัญฟ้า'}
            </h2>
            <p className="truncate text-[10px] font-medium text-wanna-gold sm:text-xs">
              {isPractice ? 'สังเกต ทดลองรำ และรับคำแนะนำจากการฝึกจริง' : 'การทดสอบการร่ายรำด้วยระบบ AI'}
            </p>
          </div>
        </div>
        <button
          onClick={onClose}
          aria-label="ปิดบทเรียน"
          className="shrink-0 rounded-lg p-2 text-neutral-400 transition-colors hover:bg-neutral-800 hover:text-red-400"
        >
          <X size={20} />
        </button>
      </div>

      {/* Main content body */}
      <div className="relative z-10 flex min-h-0 flex-1 flex-col items-center overflow-hidden p-3">

        {/* PHASE 1: INTRO */}
        {phase === 'intro' && (
          <motion.div
            initial={{ opacity: 0, scale: 0.98 }}
            animate={{ opacity: 1, scale: 1 }}
            className="wanna-glass-panel wanna-panel-highlight relative mt-1 w-full max-w-3xl space-y-4 overflow-hidden rounded-3xl p-4 text-center md:p-5"
          >
            <div className="absolute top-0 right-0 w-32 h-32 bg-[radial-gradient(circle_at_top_right,rgba(197,160,40,0.1),transparent_70%)] pointer-events-none" />

            <div className="mx-auto flex w-full max-w-2xl items-center gap-4 rounded-2xl border border-wanna-gold/25 bg-wanna-gold/5 px-4 py-3 text-left">
              <img
                src="/study/emblem.svg"
                alt="น้องวันนาแนะนำก่อนเริ่มรำ"
                className="h-28 w-24 shrink-0 object-contain object-bottom drop-shadow-[0_10px_18px_rgba(0,0,0,0.55)] sm:h-32 sm:w-28"
              />
              <div>
                <p className="text-[10px] font-bold uppercase tracking-[0.18em] text-wanna-gold">คำแนะนำก่อนเริ่ม</p>
                <h3 className="mt-1 font-formal text-lg font-bold text-neutral-100">วิธีผ่านด่านแบบย่อ</h3>
                <p className="mt-1 text-xs leading-relaxed text-neutral-300">
                  เลือกขอบเขตที่กล้องเห็นชัด รำตามคลิปครูและจังหวะจนจบ ระบบจะประเมินอัตโนมัติ โดยคะแนนตั้งแต่ 50 คะแนนขึ้นไปถือว่าผ่านค่ะ
                </p>
              </div>
            </div>

            <div className="space-y-1">
              <h3 className="font-formal text-xl font-bold text-wanna-gold">เลือกขอบเขตการตรวจจับ</h3>
              <p className="mx-auto max-w-xl text-xs leading-relaxed text-neutral-400">
                เลือกระยะที่สะดวก ระบบจะรอจน MediaPipe เห็นร่างกายครบตามโหมด แล้วจึงเริ่มเพลงและประเมินเฉพาะส่วนที่เลือก
              </p>
            </div>

            <div className="mx-auto grid w-full max-w-2xl grid-cols-2 gap-2 rounded-xl border border-wanna-border bg-neutral-950/40 p-1.5 max-[520px]:grid-cols-1" role="group" aria-label="เลือกขอบเขตการตรวจจับ">
              <button
                type="button"
                aria-pressed={trackingMode === 'upper'}
                onClick={() => setTrackingMode('upper')}
                className={`flex min-h-24 items-center gap-3 rounded-lg border px-4 py-3 text-left transition ${
                  trackingMode === 'upper'
                    ? 'border-wanna-gold/70 bg-wanna-gold/10 text-neutral-100 shadow-sm'
                    : 'border-transparent text-neutral-400 hover:border-neutral-700 hover:bg-neutral-900/70'
                }`}
              >
                <span className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-lg ${trackingMode === 'upper' ? 'bg-wanna-gold text-neutral-950' : 'bg-neutral-800 text-neutral-400'}`}>
                  <UserRound size={22} />
                </span>
                <span className="min-w-0">
                  <span className="block text-sm font-bold">ครึ่งตัว</span>
                  <span className="mt-0.5 block text-[10px] leading-relaxed text-neutral-500">เห็นศีรษะ แขน มือ ถึงสะโพก</span>
                  <span className="mt-1 block text-[10px] font-bold text-wanna-gold">ประเมินท่าทางช่วงบนและรูปมือ</span>
                </span>
              </button>
              <button
                type="button"
                aria-pressed={trackingMode === 'full'}
                onClick={() => setTrackingMode('full')}
                className={`flex min-h-24 items-center gap-3 rounded-lg border px-4 py-3 text-left transition ${
                  trackingMode === 'full'
                    ? 'border-wanna-gold/70 bg-wanna-gold/10 text-neutral-100 shadow-sm'
                    : 'border-transparent text-neutral-400 hover:border-neutral-700 hover:bg-neutral-900/70'
                }`}
              >
                <span className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-lg ${trackingMode === 'full' ? 'bg-wanna-gold text-neutral-950' : 'bg-neutral-800 text-neutral-400'}`}>
                  <PersonStanding size={23} />
                </span>
                <span className="min-w-0">
                  <span className="block text-sm font-bold">เต็มตัว</span>
                  <span className="mt-0.5 block text-[10px] leading-relaxed text-neutral-500">เห็นศีรษะ มือ และปลายเท้าครบ</span>
                  <span className="mt-1 block text-[10px] font-bold text-wanna-gold">ประเมินท่าทางทั่วร่างกายและรูปมือ</span>
                </span>
              </button>
            </div>

            <div className="mx-auto grid max-w-2xl gap-2 rounded-xl border border-wanna-border bg-wanna-input p-3 text-left sm:grid-cols-3">
              <div className="flex gap-2 text-[10px] leading-relaxed text-neutral-300">
                <Camera size={14} className="mt-0.5 shrink-0 text-wanna-gold" />
                <span><strong>จัดระยะ</strong><br />{trackingMode === 'full' ? 'เว้นพื้นที่ให้เห็นทั้งตัวและเท้า' : 'ให้ศีรษะ แขน มือ และสะโพกอยู่ในกรอบ'}</span>
              </div>
              <div className="flex gap-2 text-[10px] leading-relaxed text-neutral-300">
                <Info size={14} className="mt-0.5 shrink-0 text-wanna-gold" />
                <span><strong>เตรียม 7 วินาที</strong><br />เริ่มนับหลังตรวจพบระยะที่เลือกแล้ว</span>
              </div>
              <div className="flex gap-2 text-[10px] leading-relaxed text-neutral-300">
                <Sparkles size={14} className="mt-0.5 shrink-0 text-wanna-gold" />
                <span><strong>ผลอัตโนมัติ</strong><br />{segmentDurationSeconds ? 'จบช่วงฝึกแล้วดูคะแนนและคำแนะนำได้ทันที' : 'จบเพลงแล้วดูคะแนนและคำแนะนำได้ทันที'}</span>
              </div>
            </div>

            {/* Actions */}
            <div className="mx-auto flex max-w-md gap-3 pt-1">
              <button
                onClick={onClose}
                className="flex-1 py-3 px-4 rounded-xl border border-wanna-border text-sm font-bold text-neutral-400 hover:text-neutral-200 transition active:scale-95"
              >
                ย้อนกลับ
              </button>
              <button
                disabled={!mpReady}
                onClick={isPractice ? startObservationWorkflow : startPracticeWorkflow}
                className={`flex-1 py-3 px-4 rounded-xl text-sm font-bold flex items-center justify-center gap-2 shadow-lg transition active:scale-95 ${
                  mpReady
                    ? 'bg-wanna-gold text-neutral-950 hover:bg-wanna-gold-hover shadow-wanna-gold/15'
                    : 'bg-neutral-800 text-neutral-600 border border-neutral-700/50 cursor-not-allowed'
                }`}
              >
                {!mpReady && <Loader2 size={16} className="animate-spin" />}
                เข้าใจแล้ว เริ่มเลย!
              </button>
            </div>
            {!mpReady && (
              <p className="text-[10px] text-neutral-500">
                * ระบบกำลังเตรียม AI สำหรับตรวจจับท่าทาง กรุณารอสักครู่...
              </p>
            )}
          </motion.div>
        )}

        {/* PHASE 3: DANCING PRACTICE VIEW */}
        {(phase === 'observe' || phase === 'framing' || phase === 'dancing' || phase === 'countdown') && (
          <div
            className="grid h-full w-full max-w-[1480px] grid-cols-[clamp(230px,27vw,340px)_minmax(0,1fr)] gap-3 overflow-hidden max-[720px]:grid-cols-1 max-[720px]:grid-rows-2"
            data-testid="chapter3-live-grid"
          >

            {/* Left Panel: Teacher reference video */}
            <div className="wanna-glass-panel flex min-h-0 flex-col overflow-hidden rounded-3xl p-3">
              <div className="mb-2 flex w-full items-center justify-between text-[10px] font-bold">
                <span className="rounded-md border border-wanna-border bg-neutral-900/80 px-2.5 py-1 text-wanna-gold">คลิปครูต้นแบบ</span>
                <span className="text-neutral-500">แนวตั้ง 9:16</span>
              </div>
              <div className="relative mx-auto aspect-[9/16] min-h-0 w-auto max-w-full flex-1 overflow-hidden rounded-2xl border border-white/10 bg-black shadow-inner">
                <video
                  ref={refVideoRef}
                  src={TEACHER_VIDEO_URL}
                  className="h-full w-full object-contain"
                  onLoadedData={() => {
                    setVideoLoaded(true);
                    if (phase === 'dancing') playReferenceVideo(false);
                  }}
                  onCanPlay={() => {
                    if (phase === 'dancing') playReferenceVideo(false);
                  }}
                  preload="auto"
                  muted
                  playsInline
                  controls={phase === 'observe'}
                  loop={phase === 'observe'}
                />
                {!videoLoaded && (
                  <div className="absolute inset-0 bg-neutral-950/80 flex flex-col items-center justify-center">
                    <Loader2 className="w-8 h-8 animate-spin text-wanna-gold mb-2" />
                    <span className="text-xs text-neutral-400">กำลังโหลดวิดีโอครู...</span>
                  </div>
                )}
                {phase === 'countdown' && (
                  <div className="absolute inset-x-0 bottom-4 flex justify-center">
                    <div className="rounded-full border border-wanna-gold/40 bg-black/70 px-4 py-2 text-center">
                      <span className="block text-3xl font-formal font-bold text-wanna-gold">{countdown}</span>
                      <span className="block text-[10px] font-bold text-neutral-300">เพลงขึ้นแล้ว เตรียมรำ</span>
                    </div>
                  </div>
                )}
                {phase === 'framing' && (
                  <div className="absolute inset-x-3 bottom-3 flex justify-center">
                    <span className="rounded-md border border-wanna-border bg-black/75 px-3 py-1.5 text-[10px] font-bold text-neutral-300">
                      วิดีโอครูจะเริ่มพร้อมท่ารำหลังเพลงขึ้น 7 วินาที
                    </span>
                  </div>
                )}
                {phase === 'observe' && (
                  <div className="pointer-events-none absolute inset-x-3 top-3 flex justify-center">
                    <span className="rounded-md border border-wanna-border bg-black/75 px-3 py-1.5 text-[10px] font-bold text-neutral-200">
                      ดูท่าครูและทดลองรำตามได้จนกว่าจะพร้อม
                    </span>
                  </div>
                )}
              </div>
            </div>

            {/* Right Panel: Student camera feed with skeleton */}
            <div className="wanna-camera-shell flex min-h-0 min-w-0 flex-col overflow-hidden rounded-[1.75rem] p-3" data-testid="student-camera-panel">
              <div className="mb-2 flex items-center justify-between text-[10px] font-bold">
                <span className={`flex items-center gap-1.5 rounded-md border border-wanna-border bg-neutral-900/80 px-2.5 py-1 ${
                  cameraError ? 'text-red-300' : cameraAvailable ? 'text-emerald-400' : 'text-wanna-gold'
                }`}>
                  <span className={`h-1.5 w-1.5 rounded-full ${
                    cameraError ? 'bg-red-500' : cameraAvailable ? 'bg-emerald-500' : 'bg-wanna-gold'
                  } ${cameraAvailable || cameraLoading ? 'animate-pulse' : ''}`} />
                  {cameraError ? 'กล้องมีปัญหา' : cameraAvailable ? 'กล้องพร้อมใช้งาน' : 'กำลังเปิดกล้อง'}
                </span>
                <span className="text-neutral-500">
                  {trackingMode === 'full' ? 'เต็มตัว' : 'ครึ่งตัว'} · {formatTime(danceElapsed)} / {formatTime(targetDanceDuration)}
                </span>
              </div>

              <div className="wanna-camera-viewport relative min-h-0 flex-1 overflow-hidden rounded-2xl bg-neutral-950" data-testid="student-camera-viewport">
                {!cameraAvailable && !cameraLoading && !cameraError && (
                  <div className="absolute inset-0 z-20 flex flex-col items-center justify-center text-center text-xs text-neutral-500">
                    <Camera className="mb-2 text-wanna-gold" size={28} />
                    กำลังเตรียมกล้องของคุณ
                  </div>
                )}
                <video
                  ref={videoRef}
                  className="absolute inset-0 z-0 h-full w-full scale-x-[-1] object-contain"
                  data-testid="student-camera-video"
                  onLoadedData={() => {
                    if (hasLiveVideoTrack(streamRef.current)) setCameraReady(true);
                  }}
                  onPlaying={() => {
                    if (hasLiveVideoTrack(streamRef.current)) {
                      setCameraActive(true);
                      setCameraReady(true);
                      setCameraError(null);
                    }
                  }}
                  onCanPlay={() => videoRef.current?.play().catch(() => {})}
                  playsInline
                  autoPlay
                  muted
                />
                <canvas
                  ref={canvasRef}
                  width={640}
                  height={480}
                  className="pointer-events-none absolute inset-0 z-[13] h-full w-full object-contain"
                />

                {phase === 'countdown' && (
                  <div className="absolute inset-0 z-20 flex items-center justify-center bg-black/35">
                    <motion.div
                      initial={{ scale: 0.75, opacity: 0 }}
                      animate={{ scale: 1, opacity: 1 }}
                      key={countdown}
                      className="flex h-36 w-36 flex-col items-center justify-center rounded-full border-4 border-wanna-gold bg-black/75 shadow-2xl shadow-wanna-gold/15"
                    >
                      <span className="text-5xl font-formal font-bold text-wanna-gold">{countdown}</span>
                      <span className="mt-1 text-[10px] font-bold text-neutral-300">เตรียมรำ</span>
                    </motion.div>
                  </div>
                )}

                {cameraLoading && !cameraAvailable && (
                  <div className="absolute inset-0 bg-neutral-950/80 flex flex-col items-center justify-center">
                    <Loader2 className="w-8 h-8 animate-spin text-wanna-gold mb-2" />
                    <span className="text-xs text-neutral-400">กำลังเปิดกล้องเว็บแคม...</span>
                  </div>
                )}

                {cameraError && (
                  <div className="absolute inset-0 bg-neutral-950/95 flex flex-col items-center justify-center p-6 text-center">
                    <AlertTriangle className="w-10 h-10 text-red-500 mb-3" />
                    <span className="text-xs text-red-400 font-bold">{cameraError}</span>
                    <button
                      onClick={async () => {
                        stopCamera();
                        await new Promise(resolve => window.setTimeout(resolve, 50));
                        if (phase === 'observe') await startObservationWorkflow();
                        else await startPracticeWorkflow();
                      }}
                      className="mt-4 px-4 py-2 bg-wanna-gold text-neutral-950 text-xs font-bold rounded-lg"
                    >
                      เปิดกล้องอีกครั้ง
                    </button>
                  </div>
                )}
              </div>

              <div className="mt-2.5 shrink-0">
                {phase === 'observe' ? (
                  <button
                    type="button"
                    onClick={startPracticeWorkflow}
                    disabled={!cameraAvailable}
                    className="flex h-11 w-full items-center justify-center gap-2 rounded-lg bg-wanna-gold px-4 text-xs font-bold text-neutral-950 transition hover:bg-wanna-gold-hover disabled:cursor-not-allowed disabled:bg-neutral-800 disabled:text-neutral-500"
                  >
                    <Play size={14} />
                    เริ่มการฝึก
                  </button>
                ) : phase === 'framing' ? (
                  <div className="space-y-1.5">
                    <div className="flex items-center justify-between gap-3 text-[10px]">
                      <span className={poseTracking ? 'text-emerald-300' : 'text-neutral-400'}>
                        {playbackError
                          ? playbackError
                          : poseTracking
                            ? 'กำลังยืนยันตำแหน่ง'
                            : 'กำลังเตรียมระบบตรวจจับ'}
                      </span>
                      {playbackError ? (
                        <button
                          type="button"
                          onClick={beginMusicCountdown}
                          className="shrink-0 rounded-md bg-wanna-gold px-3 py-1.5 font-bold text-neutral-950"
                        >
                          เริ่มเพลง
                        </button>
                      ) : (
                        <span className="shrink-0 font-mono text-neutral-400">{framingProgress}%</span>
                      )}
                    </div>
                    <div className="h-1.5 overflow-hidden rounded-full bg-neutral-800">
                      <div
                        className={`h-full transition-all duration-100 ${poseTracking ? 'bg-emerald-500' : 'bg-wanna-gold'}`}
                        style={{ width: `${framingProgress}%` }}
                      />
                    </div>
                  </div>
                ) : (
                  <>
                    <div className="mb-1.5 flex items-center justify-between gap-3 text-[10px] text-neutral-500">
                      <span>{segmentDurationSeconds ? 'ระบบจะแสดงผลเมื่อจบช่วงฝึก' : 'ระบบจะแสดงผลอัตโนมัติเมื่อเพลงจบ'}</span>
                      <span className="font-mono text-neutral-400">{Math.round(progressPct)}%</span>
                    </div>
                    <div className="h-1.5 overflow-hidden rounded-full bg-neutral-800">
                      <div
                        className="h-full bg-wanna-gold transition-all duration-300"
                        style={{ width: `${progressPct}%` }}
                      />
                    </div>
                  </>
                )}
              </div>
            </div>

          </div>
        )}

        {/* PHASE 4: EVALUATING SCREEN */}
        {phase === 'evaluating' && (
          <div className="flex-1 flex flex-col items-center justify-center min-h-[400px]">
            <Loader2 className="w-12 h-12 animate-spin text-wanna-gold mb-4" />
            <h3 className="font-formal text-xl font-bold text-wanna-gold animate-pulse">กำลังประมวลผลการรำของคุณ</h3>
            <p className="text-xs text-neutral-400 mt-2 max-w-sm text-center leading-relaxed">
              ระบบกำลังวิเคราะห์จังหวะ ท่าทาง และรูปมือของคุณ เพื่อสรุปคะแนนพร้อมคำแนะนำที่นำไปฝึกต่อได้ทันที...
            </p>
          </div>
        )}

        {/* PHASE 5: REAL EVALUATION ERROR */}
        {phase === 'result' && evaluationError && (
          <div className="flex h-full w-full max-w-3xl flex-col items-center justify-center gap-5 rounded-2xl border border-red-900/40 bg-wanna-card p-8 text-center shadow-xl">
            <div className="flex h-16 w-16 items-center justify-center rounded-full border border-red-900/50 bg-red-950/30 text-red-400">
              <AlertTriangle size={30} />
            </div>
            <div>
              <h3 className="font-formal text-xl font-bold text-red-300">ยังประเมินผลจริงไม่ได้</h3>
              <p className="mt-2 max-w-xl text-sm leading-relaxed text-neutral-300">{evaluationError}</p>
              <p className="mt-3 text-xs text-neutral-500">ระบบจะไม่สุ่มคะแนนหรือสร้างผลจำลอง และจะแสดงผลเฉพาะเมื่อเก็บข้อมูลท่าทางจริงได้เพียงพอ</p>
            </div>
            <div className="grid w-full max-w-md grid-cols-2 gap-3">
              <button
                onClick={startPracticeWorkflow}
                className="flex h-12 items-center justify-center gap-2 rounded-xl border border-wanna-border bg-wanna-input px-4 text-sm font-bold text-neutral-300 transition hover:text-white active:scale-95"
              >
                <RotateCcw size={15} />
                รำใหม่
              </button>
              <button
                onClick={onClose}
                className="h-12 rounded-xl bg-wanna-gold px-4 text-sm font-bold text-neutral-950 shadow-lg shadow-wanna-gold/10 transition hover:bg-wanna-gold-hover active:scale-95"
              >
                กลับหน้าเรียน
              </button>
            </div>
          </div>
        )}

        {/* PHASE 5: RESULT VIEW */}
        {phase === 'result' && evalResult && (
          <div className="wanna-moonlight-feedback grid h-full w-full max-w-[1480px] grid-cols-[270px_minmax(0,1fr)] gap-3 rounded-[2rem] border border-white/15 p-3 max-[720px]:grid-cols-1 max-[720px]:grid-rows-[auto_minmax(560px,1fr)] max-[720px]:overflow-y-auto">
            <aside className="wanna-pattern-surface min-h-0 rounded-2xl border border-wanna-border bg-wanna-card/90 p-4 shadow-xl backdrop-blur-sm">
              <div className="flex h-full flex-col gap-3">
                <div className="rounded-xl border border-wanna-border bg-wanna-input p-4 text-center">
                  <h4 className="text-xs font-bold uppercase tracking-wider text-neutral-400">คะแนนที่ได้</h4>
                  <div className="mt-3 text-5xl font-formal font-bold text-wanna-gold">{evalResult.score}</div>
                  <div className="mt-1 text-[10px] text-neutral-500">เต็ม 100 คะแนน</div>
                  <div className="mt-2 text-[10px] text-neutral-500">
                    โหมด{(evalResult.tracking_mode ?? trackingMode) === 'full' ? 'เต็มตัว' : 'ครึ่งตัว'} · บันทึกท่ารำสำเร็จ
                  </div>
                  <div className="mt-3 text-xs font-bold">
                    {evalResult.score >= 80 ? (
                      <span className="text-emerald-400">รำได้ดีมาก</span>
                    ) : evalResult.score >= 50 ? (
                      <span className="text-wanna-gold">ทำได้ดี ฝึกช่วงที่ควรปรับเพิ่ม</span>
                    ) : (
                      <span className="text-red-400">ควรฝึกซ้ำตามช่วงที่ระบบพบ</span>
                    )}
                  </div>
                </div>

                <div className="rounded-xl border border-wanna-border bg-wanna-input/50 p-3 text-xs leading-relaxed text-neutral-300">
                  <div className="mb-1 font-bold text-wanna-gold">ส่วนที่ระบบติดตาม</div>
                  {(evalResult.tracking_mode ?? trackingMode) === 'full'
                    ? 'วงแขน รูปมือ ลำตัว การย่อเข่า และการวางเท้าตลอดเพลง'
                    : 'วงแขน การงอศอก ข้อมือ และรูปมือของทั้งสองข้างตลอดเพลง'}
                </div>

                <div className="min-h-0 flex-1 overflow-y-auto pr-1">
                  {selectedFeedback ? (
                    <div className="rounded-2xl border border-wanna-gold/35 bg-wanna-gold/10 p-4">
                      <button
                        type="button"
                        onClick={() => setSelectedFeedbackIdx(null)}
                        className="mb-3 text-[11px] font-bold text-wanna-gold transition hover:text-wanna-gold-hover"
                      >
                        ← ดูหัวข้ออื่น
                      </button>
                      <h5 className="text-base font-bold text-neutral-100">{jointLabel(selectedFeedback.joint)}</h5>
                      <div className="mt-1 font-mono text-[10px] text-neutral-500">
                        {formatTime(selectedFeedback.startTime)} - {formatTime(selectedFeedback.endTime)}
                      </div>
                      <div className="mt-4 rounded-xl border border-wanna-border bg-neutral-950/55 p-4 text-sm leading-7 text-neutral-200">
                        {selectedFeedback.message}
                      </div>
                    </div>
                  ) : evalResult.feedbacks.length > 0 ? (
                    <>
                      <div className="mb-2 text-xs font-bold text-neutral-400">หัวข้อที่ควรปรับปรุง ({evalResult.feedbacks.length})</div>
                    <div className="space-y-2">
                      {evalResult.feedbacks.map((fb, idx) => (
                        <button
                          type="button"
                          key={`${fb.joint}-${fb.startTime}-${idx}`}
                          onClick={() => {
                            setSelectedFeedbackIdx(idx);
                            seekTeacherVideo(fb.teacherTime ?? fb.startTime, false);
                          }}
                          className="w-full rounded-xl border border-wanna-border bg-neutral-950/30 p-3 text-left transition hover:border-wanna-gold/60 hover:bg-wanna-input"
                        >
                          <span className="text-sm font-bold text-neutral-200">{idx + 1}. {jointLabel(fb.joint)}</span>
                        </button>
                      ))}
                    </div>
                    </>
                  ) : (
                    <div className="flex h-full min-h-40 flex-col items-center justify-center rounded-xl border border-emerald-900/30 bg-emerald-950/10 p-4 text-center">
                      <CheckCircle2 className="mb-2 text-emerald-400" size={28} />
                      <div className="text-sm font-bold text-emerald-300">ไม่พบช่วงที่ต้องแก้เพิ่มเติม</div>
                      <p className="mt-1 text-xs text-neutral-500">จังหวะและรูปท่าที่บันทึกได้ใกล้เคียงกับครูตลอดเพลง</p>
                    </div>
                  )}
                </div>

                <div className="grid shrink-0 grid-cols-2 gap-2">
                  <button
                    onClick={startPracticeWorkflow}
                    className="flex h-11 items-center justify-center gap-2 rounded-xl border border-wanna-border bg-wanna-input px-3 text-xs font-bold text-neutral-300 transition hover:text-white active:scale-95"
                  >
                    <RotateCcw size={14} />
                    รำใหม่
                  </button>
                  <button
                    onClick={handleFinish}
                    className="h-11 rounded-xl bg-wanna-gold px-3 text-xs font-bold text-neutral-950 shadow-lg shadow-wanna-gold/10 transition hover:bg-wanna-gold-hover active:scale-95"
                  >
                    เสร็จสิ้น
                  </button>
                </div>
              </div>
            </aside>

            <section className="wanna-pattern-surface min-h-0 min-w-0 rounded-2xl border border-wanna-border bg-wanna-card/90 p-4 shadow-xl backdrop-blur-sm">
              {selectedFeedback ? (
                <div className="flex h-full flex-col gap-3 overflow-hidden">
                  <div className="shrink-0 border-b border-wanna-border pb-3">
                    <div>
                      <h4 className="flex items-center gap-2 text-sm font-bold text-neutral-100">
                        <AlertCircle size={16} className="text-red-400" />
                        เปรียบเทียบจังหวะที่รำผิด
                      </h4>
                      <p className="mt-1 text-xs leading-relaxed text-neutral-400">{selectedFeedback.message}</p>
                    </div>
                  </div>

                  <div className="grid min-h-0 flex-1 grid-cols-2 gap-3 max-[720px]:grid-cols-1">
                    <div className="flex min-h-0 flex-col rounded-2xl border border-red-900/35 bg-red-950/10 p-3">
                      <div className="mb-2 flex items-center justify-between">
                        <span className="text-xs font-bold text-red-200">ผู้เรียน</span>
                        <span className="font-mono text-[10px] text-neutral-500">{formatTime(selectedFeedback.studentTime ?? selectedFeedback.startTime)}</span>
                      </div>
                      <div className="relative min-h-0 flex-1 overflow-hidden rounded-xl bg-black">
                        {selectedSnapshot ? (
                          <img
                            src={selectedSnapshot.image}
                            alt="ภาพผู้เรียนในช่วงที่รำผิด"
                            className="h-full w-full object-contain"
                          />
                        ) : (
                          <div className="flex h-full min-h-72 flex-col items-center justify-center text-center text-xs text-neutral-500">
                            <Camera className="mb-2 text-wanna-gold" size={28} />
                            ไม่มีภาพเฟรมผู้เรียนในช่วงนี้
                          </div>
                        )}
                      </div>
                    </div>

                    <div className="flex min-h-0 flex-col rounded-2xl border border-emerald-900/35 bg-emerald-950/10 p-3">
                      <div className="mb-2 flex items-center justify-between">
                        <span className="text-xs font-bold text-emerald-200">ครูต้นแบบที่ถูกต้อง</span>
                        <span className="font-mono text-[10px] text-neutral-500">{formatTime(selectedFeedback.teacherTime ?? selectedFeedback.startTime)}</span>
                      </div>
                      <div className="relative min-h-0 flex-1 overflow-hidden rounded-xl bg-black">
                        <video
                          ref={refVideoRef}
                          src={TEACHER_VIDEO_URL}
                          className="h-full w-full object-contain"
                          playsInline
                          muted
                          controls
                          preload="auto"
                        />
                      </div>
                    </div>
                  </div>

                  <div className="shrink-0">
                    <div className="rounded-2xl border border-wanna-border bg-wanna-input/50 p-3">
                      <div className="mb-2 flex items-center justify-between text-xs">
                        <span className="font-bold text-neutral-300">ตำแหน่งบนเพลง</span>
                        <span className="font-mono text-neutral-500">{formatTime(selectedFeedback.startTime)} - {formatTime(selectedFeedback.endTime)}</span>
                      </div>
                      <div className="relative h-8 overflow-hidden rounded-lg bg-neutral-950">
                        {evalResult.feedbacks.map((fb, idx) => {
                          const maxDuration = assessmentTimelineDuration
                            || Math.max(...evalResult.feedbacks.map(item => item.endTime), 60);
                          const leftPct = (fb.startTime / maxDuration) * 100;
                          const widthPct = ((fb.endTime - fb.startTime) / maxDuration) * 100;
                          return (
                            <button
                              type="button"
                              key={`timeline-${idx}`}
                              onClick={() => {
                                setSelectedFeedbackIdx(idx);
                                seekTeacherVideo(fb.teacherTime ?? fb.startTime, false);
                              }}
                              className={`absolute top-1 bottom-1 rounded-md transition ${
                                selectedFeedbackIdx === idx ? 'bg-red-400' : 'bg-red-700/60 hover:bg-red-500'
                              }`}
                              style={{ left: `${leftPct}%`, width: `${Math.max(2, widthPct)}%` }}
                              title={fb.message}
                            />
                          );
                        })}
                      </div>
                    </div>
                  </div>

                  <button
                    type="button"
                    onClick={() => seekTeacherVideo(selectedFeedback.teacherTime ?? selectedFeedback.startTime, true)}
                    className="shrink-0 rounded-xl border border-wanna-border bg-wanna-input px-4 py-3 text-sm font-bold text-neutral-200 transition hover:text-white active:scale-95"
                  >
                    <Play size={15} className="mr-2 inline text-wanna-gold" />
                    เล่นวิดีโอครูช่วงนี้
                  </button>
                </div>
              ) : evalResult.feedbacks.length > 0 ? (
                <div className="flex h-full flex-col items-center justify-center text-center">
                  <Info className="mb-3 text-wanna-gold" size={42} />
                  <h4 className="text-lg font-bold text-neutral-200">เลือกหัวข้อที่ควรปรับปรุง</h4>
                  <p className="mt-2 max-w-md text-sm leading-relaxed text-neutral-500">
                    กดหัวข้อด้านซ้ายเพื่อเปิดคำอธิบายแบบเต็ม ภาพเปรียบเทียบ และช่วงเวลาที่ควรฝึกซ้ำ
                  </p>
                </div>
              ) : (
                <div className="flex h-full flex-col items-center justify-center text-center">
                  <CheckCircle2 className="mb-3 text-emerald-400" size={42} />
                  <h4 className="text-lg font-bold text-neutral-200">รำได้ตรงมาก</h4>
                  <p className="mt-2 max-w-md text-sm leading-relaxed text-neutral-500">
                    ระบบตรวจจังหวะ วงแขน รูปมือ และการเคลื่อนไหวแล้ว ไม่พบช่วงที่ต้องแก้เพิ่มเติม
                  </p>
                </div>
              )}
            </section>
          </div>
        )}

      </div>
    </div>
  );
}
