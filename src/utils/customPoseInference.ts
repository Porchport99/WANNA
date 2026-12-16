import type {
  CustomPose,
  CustomPoseFeedback,
} from '../types/customPose';
import { calculate2DAngle } from './customPoseTrainer';

interface Pt3D {
  x: number;
  y: number;
  z?: number;
}

export const ANGLE_NORM = 60.0;
export const POS_NORM = 0.5;

/**
 * ไม่มีการใช้ TensorFlow แล้ว แต่เก็บฟังก์ชันเปล่าไว้เพื่อความเข้ากันได้
 */
export async function preloadCustomPoseModel(
  _customPose: CustomPose,
): Promise<any | null> {
  return null;
}

/**
 * ตรวจสอบความถูกต้องของรูปมือจีบ (MediaPipe Hands 21 จุด)
 */
export function checkCustomJibHand(hand: Pt3D[]): boolean {
  if (!hand || hand.length < 21) return false;
  const handSize = Math.hypot(hand[0].x - hand[9].x, hand[0].y - hand[9].y);
  if (handSize < 0.015) return false;

  // นิ้วโป้งกับนิ้วชี้จรดกันเป็นวงจีบ
  const pinchDist = Math.hypot(hand[4].x - hand[8].x, hand[4].y - hand[8].y);
  const pinchOk = pinchDist < handSize * 0.72;

  function straightness(mcp: number, pip: number, dip: number, tip: number) {
    const straightLen = Math.hypot(hand[mcp].x - hand[tip].x, hand[mcp].y - hand[tip].y);
    const boneLen =
      Math.hypot(hand[mcp].x - hand[pip].x, hand[mcp].y - hand[pip].y) +
      Math.hypot(hand[pip].x - hand[dip].x, hand[pip].y - hand[dip].y) +
      Math.hypot(hand[dip].x - hand[tip].x, hand[dip].y - hand[tip].y);
    return boneLen > 0 ? straightLen / boneLen : 0;
  }

  // นิ้วกลาง นิ้วนาง นิ้วก้อย เหยียดตรงและกรีดเป็นรูปพัด
  const otherStraightness = [
    straightness(9, 10, 11, 12),
    straightness(13, 14, 15, 16),
    straightness(17, 18, 19, 20),
  ];
  const extendedCount = otherStraightness.filter((val) => val >= 0.52).length;

  return pinchOk && extendedCount >= 2;
}

/**
 * ตรวจสอบความถูกต้องของรูปมือแบบไม่จีบ / แบมือนิ้วชิด (เช่น ท่าตั้งวง)
 */
export function checkCustomFlatHand(hand: Pt3D[]): boolean {
  if (!hand || hand.length < 21) return false;
  const handSize = Math.hypot(hand[0].x - hand[9].x, hand[0].y - hand[9].y);
  if (handSize < 0.015) return false;

  function straightness(mcp: number, pip: number, dip: number, tip: number) {
    const straightLen = Math.hypot(hand[mcp].x - hand[tip].x, hand[mcp].y - hand[tip].y);
    const boneLen =
      Math.hypot(hand[mcp].x - hand[pip].x, hand[mcp].y - hand[pip].y) +
      Math.hypot(hand[pip].x - hand[dip].x, hand[pip].y - hand[dip].y) +
      Math.hypot(hand[dip].x - hand[tip].x, hand[dip].y - hand[tip].y);
    return boneLen > 0 ? straightLen / boneLen : 0;
  }

  const straightFingers = [
    straightness(5, 6, 7, 8),
    straightness(9, 10, 11, 12),
    straightness(13, 14, 15, 16),
    straightness(17, 18, 19, 20),
  ].filter((val) => val >= 0.72).length;

  const d8_12 = Math.hypot(hand[8].x - hand[12].x, hand[8].y - hand[12].y);
  const d12_16 = Math.hypot(hand[12].x - hand[16].x, hand[12].y - hand[16].y);
  const isClose = d8_12 < handSize * 0.65 && d12_16 < handSize * 0.65;

  return straightFingers >= 3 && isClose;
}

/**
 * ประเมินท่ารำสดของนักเรียนเทียบกับ Custom Pose แบบ Synchronous
 * สอดคล้องกับพิกัดกล้องและแบบแผนท่ารำ Mirror Imitation 100%
 */
export function evaluateCustomPoseFrameSync(
  customPose: CustomPose,
  poseLms: Array<{ x: number; y: number; z?: number; visibility?: number }>,
  rHand: Pt3D[],
  lHand: Pt3D[],
): CustomPoseFeedback {
  const tolerance = customPose.toleranceDegrees || 8.0;
  const posTolerance = 0.18; // Increased from 0.12 for more forgiving hand position checks

  if (!poseLms || poseLms.length < 25) {
    return {
      fix_elbow_r: 0,
      fix_elbow_l: 0,
      fix_shoulder_r: 0,
      fix_shoulder_l: 0,
      fix_hand_rx: 0,
      fix_hand_ry: 0,
      fix_hand_lx: 0,
      fix_hand_ly: 0,
      fingers_ok_r: true,
      fingers_ok_l: true,
      isPerfect: false,
      closestReferenceIndex: 0,
      mode: 'geometry',
    };
  }

  const lSh = poseLms[11] ?? { x: 0.65, y: 0.35 };
  const rSh = poseLms[12] ?? { x: 0.35, y: 0.35 };
  const lEl = poseLms[13] ?? { x: 0.75, y: 0.5 };
  const rEl = poseLms[14] ?? { x: 0.25, y: 0.5 };
  const lWr = poseLms[15] ?? { x: 0.75, y: 0.3 };
  const rWr = poseLms[16] ?? { x: 0.25, y: 0.3 };
  const lHp = poseLms[23] ?? { x: 0.6, y: 0.75 };
  const rHp = poseLms[24] ?? { x: 0.4, y: 0.75 };

  // 1. คำนวณองศาปัจจุบันของผู้เรียน (2D)
  // แขนซ้าย (ฝั่งซ้ายของจอภาพนักเรียน)
  const studentElbowL = calculate2DAngle(lSh, lEl, lWr);
  const studentShoulderL = calculate2DAngle(lEl, lSh, lHp);
  // แขนขวา (ฝั่งขวาของจอภาพนักเรียน)
  const studentElbowR = calculate2DAngle(rSh, rEl, rWr);
  const studentShoulderR = calculate2DAngle(rEl, rSh, rHp);

  const studentShWidth = Math.max(0.08, Math.hypot(lSh.x - rSh.x, lSh.y - rSh.y));
  const studentShCenter = {
    x: (lSh.x + rSh.x) / 2,
    y: (lSh.y + rSh.y) / 2,
  };

  // ตำแหน่งข้อมือ Normalized:
  // studentLxNorm = ระยะข้อมือซ้ายกางออกไปทางซ้ายจอ (บวก)
  // studentRxNorm = ระยะข้อมือขวากางออกไปทางขวาจอ (บวก)
  const studentLxNorm = (lWr.x - studentShCenter.x) / studentShWidth;
  const studentLyNorm = (lWr.y - studentShCenter.y) / studentShWidth;
  const studentRxNorm = (studentShCenter.x - rWr.x) / studentShWidth;
  const studentRyNorm = (rWr.y - studentShCenter.y) / studentShWidth;

  // 2. ค้นหา Reference ที่ใกล้เคียงที่สุดจากตัวอย่างทั้ง N ภาพ
  const references = customPose.references || [];
  let bestRefIdx = 0;
  let minDistance = Infinity;

  for (let i = 0; i < references.length; i++) {
    const ref = references[i];
    const angleDist =
      Math.abs(ref.angles.left_elbow - studentElbowL) +
      Math.abs(ref.angles.right_elbow - studentElbowR) +
      Math.abs(ref.angles.left_shoulder - studentShoulderL) +
      Math.abs(ref.angles.right_shoulder - studentShoulderR);
    const wristDist =
      (Math.hypot(ref.wristNorm.lx - studentLxNorm, ref.wristNorm.ly - studentLyNorm) +
        Math.hypot(ref.wristNorm.rx - studentRxNorm, ref.wristNorm.ry - studentRyNorm)) *
      50;
    const totalDist = angleDist + wristDist;
    if (totalDist < minDistance) {
      minDistance = totalDist;
      bestRefIdx = i;
    }
  }

  const bestRef = references[bestRefIdx] || references[0];

  // 3. Compute deviations from nearest reference
  let devElbowL = 0;
  let devElbowR = 0;
  let devShoulderL = 0;
  let devShoulderR = 0;
  let devLx = 0;
  let devLy = 0;
  let devRx = 0;
  let devRy = 0;

  if (bestRef) {
    devElbowL = studentElbowL - bestRef.angles.left_elbow;
    devElbowR = studentElbowR - bestRef.angles.right_elbow;
    devShoulderL = studentShoulderL - bestRef.angles.left_shoulder;
    devShoulderR = studentShoulderR - bestRef.angles.right_shoulder;

    devLx = studentLxNorm - bestRef.wristNorm.lx;
    devLy = studentLyNorm - bestRef.wristNorm.ly;
    devRx = studentRxNorm - bestRef.wristNorm.rx;
    devRy = studentRyNorm - bestRef.wristNorm.ry;
  }

  // 4. ตรวจสอบรูปมือตามที่ครูกำหนด
  // - มือฝั่งซ้ายของจอภาพ (lHand, landmark 15) -> ตรวจเทียบกับ customPose.leftHandJeeb
  // - มือฝั่งขวาของจอภาพ (rHand, landmark 16) -> ตรวจเทียบกับ customPose.rightHandJeeb
  let fingersOkL = true;
  let fingersOkR = true;

  if (lHand && lHand.length >= 21) {
    fingersOkL = customPose.leftHandJeeb ? checkCustomJibHand(lHand) : checkCustomFlatHand(lHand);
  }
  if (rHand && rHand.length >= 21) {
    fingersOkR = customPose.rightHandJeeb ? checkCustomJibHand(rHand) : checkCustomFlatHand(rHand);
  }

  // 5. คำนวณ Correction Output ผ่าน Geometry Logic (เทียบองศาโดยตรง)
  let fixElbowL = 0;
  let fixElbowR = 0;
  let fixShoulderL = 0;
  let fixShoulderR = 0;
  let fixLxNorm = 0;
  let fixLyNorm = 0;
  let fixRxNorm = 0;
  let fixRyNorm = 0;

  const usedMode: 'ai' | 'geometry' = 'geometry';

  if (bestRef) {
    fixElbowL = Math.abs(devElbowL) <= tolerance ? 0 : Math.round(-devElbowL * 10) / 10;
    fixElbowR = Math.abs(devElbowR) <= tolerance ? 0 : Math.round(-devElbowR * 10) / 10;
    fixShoulderL = Math.abs(devShoulderL) <= tolerance ? 0 : Math.round(-devShoulderL * 10) / 10;
    fixShoulderR = Math.abs(devShoulderR) <= tolerance ? 0 : Math.round(-devShoulderR * 10) / 10;

    fixLxNorm = Math.abs(devLx) <= posTolerance ? 0 : -devLx;
    fixLyNorm = Math.abs(devLy) <= posTolerance ? 0 : -devLy;
    fixRxNorm = Math.abs(devRx) <= posTolerance ? 0 : -devRx;
    fixRyNorm = Math.abs(devRy) <= posTolerance ? 0 : -devRy;
  }

  // 6. แปลง Normalized position corrections กลับเป็น raw camera offsets (target - current):
  // สำหรับข้อมือซ้าย: targetLx = studentShCenter.x + targetLxNorm * studentShWidth
  // fixHandLx = targetLx - lWr.x = (targetLxNorm - studentLxNorm) * studentShWidth = fixLxNorm * studentShWidth
  const fixHandLx = Math.round(fixLxNorm * studentShWidth * 1000) / 1000;
  const fixHandLy = Math.round(fixLyNorm * studentShWidth * 1000) / 1000;

  // สำหรับข้อมือขวา: targetRx = studentShCenter.x - targetRxNorm * studentShWidth
  // fixHandRx = targetRx - rWr.x = (studentShCenter.x - rWr.x) - targetRxNorm * studentShWidth = -fixRxNorm * studentShWidth
  const fixHandRx = Math.round(-fixRxNorm * studentShWidth * 1000) / 1000;
  const fixHandRy = Math.round(fixRyNorm * studentShWidth * 1000) / 1000;

  // 7. ตรวจสอบว่าท่าทางถูกต้องทั้งหมดหรือยัง (isPerfect)
  // ให้สอดคล้องกับ UI 100% คือ ถ้าไม่มีลูกศรโชว์ = ผ่าน
  // UI ลูกศรศอกโชว์เมื่อ: Math.abs(fix) > tolerance
  const isAnglesOk =
    Math.abs(fixElbowL) <= tolerance &&
    Math.abs(fixElbowR) <= tolerance &&
    Math.abs(fixShoulderL) <= tolerance &&
    Math.abs(fixShoulderR) <= tolerance;

  // UI ลูกศรมือโชว์เมื่อ: Math.hypot(fix_hand_x, fix_hand_y) > 0.08
  const isWristsOk =
    Math.hypot(fixHandLx, fixHandLy) <= 0.08 &&
    Math.hypot(fixHandRx, fixHandRy) <= 0.08;

  const isPerfect = isAnglesOk && isWristsOk && fingersOkL && fingersOkR;

  return {
    fix_elbow_r: fixElbowR,
    fix_elbow_l: fixElbowL,
    fix_shoulder_r: fixShoulderR,
    fix_shoulder_l: fixShoulderL,
    fix_hand_rx: fixHandRx,
    fix_hand_ry: fixHandRy,
    fix_hand_lx: fixHandLx,
    fix_hand_ly: fixHandLy,
    fingers_ok_r: fingersOkR,
    fingers_ok_l: fingersOkL,
    isPerfect,
    closestReferenceIndex: bestRefIdx,
    mode: usedMode,
  };
}

/**
 * คำนวณคะแนนสอบสำหรับ Custom Pose (0 - 100 คะแนน)
 */
export function computeCustomPoseExamScore(
  fb: CustomPoseFeedback,
  customPose: CustomPose,
): number {
  if (fb.isPerfect) return 100;

  const tolerance = customPose.toleranceDegrees || 8.0;

  // 1. Arm & Shoulder angles score (40 points max)
  const devElbowL = Math.max(0, Math.abs(fb.fix_elbow_l) - tolerance);
  const devElbowR = Math.max(0, Math.abs(fb.fix_elbow_r) - tolerance);
  const devShoulderL = Math.max(0, Math.abs(fb.fix_shoulder_l) - tolerance);
  const devShoulderR = Math.max(0, Math.abs(fb.fix_shoulder_r) - tolerance);
  const totalAngleDev = devElbowL + devElbowR + devShoulderL + devShoulderR;
  const angleScore = Math.max(0, 40 - totalAngleDev * 0.7);

  // 2. Hand / Wrist positions score (30 points max)
  const wristDistL = Math.max(0, Math.hypot(fb.fix_hand_lx, fb.fix_hand_ly) - 0.08);
  const wristDistR = Math.max(0, Math.hypot(fb.fix_hand_rx, fb.fix_hand_ry) - 0.08);
  const totalWristDist = wristDistL + wristDistR;
  const posScore = Math.max(0, 30 - totalWristDist * 120);

  // 3. Hand shape / Jeeb score (30 points max - 15 each hand)
  const fingerScoreL = fb.fingers_ok_l ? 15 : 0;
  const fingerScoreR = fb.fingers_ok_r ? 15 : 0;
  const fingerScore = fingerScoreL + fingerScoreR;

  const rawScore = angleScore + posScore + fingerScore;
  return Math.min(100, Math.max(0, Math.round(rawScore)));
}

/**
 * สร้างข้อเสนอแนะและคำแนะนำภาษาไทยที่ตรงกับข้อผิดพลาดของ Custom Pose
 */
export function buildCustomPoseFeedbackComments(
  fb: CustomPoseFeedback,
  customPose: CustomPose,
): string[] {
  if (!fb) return ['ไม่พบข้อมูลการวิเคราะห์ท่าทาง กรุณาลองจัดท่าทางให้ตรงหน้ากล้องเพื่อรับการแนะนำนะคะ'];

  const comments: string[] = [];
  const tolerance = customPose.toleranceDegrees || 8.0;

  // Hand positions
  const distR = Math.hypot(fb.fix_hand_rx, fb.fix_hand_ry);
  if (distR > 0.08) {
    if (Math.abs(fb.fix_hand_ry) > Math.abs(fb.fix_hand_rx)) {
      comments.push(
        fb.fix_hand_ry > 0
          ? 'ตำแหน่งมือขวาต่ำเกินไป (กรุณายกมือขวาขึ้นตามภาพต้นแบบของคุณครู)'
          : 'ตำแหน่งมือขวาสูงเกินไป (กรุณาลดระดับมือขวาลงเล็กน้อย)'
      );
    } else {
      comments.push(
        fb.fix_hand_rx > 0
          ? 'ตำแหน่งมือขวาหุบเข้าลำตัวเกินไป (กรุณากางมือขวาออก)'
          : 'ตำแหน่งมือขวากางออกกว้างเกินไป (กรุณาขยับมือขวาเข้าหาลำตัว)'
      );
    }
  }

  const distL = Math.hypot(fb.fix_hand_lx, fb.fix_hand_ly);
  if (distL > 0.08) {
    if (Math.abs(fb.fix_hand_ly) > Math.abs(fb.fix_hand_lx)) {
      comments.push(
        fb.fix_hand_ly > 0
          ? 'ตำแหน่งมือซ้ายต่ำเกินไป (กรุณายกมือซ้ายขึ้นตามภาพต้นแบบของคุณครู)'
          : 'ตำแหน่งมือซ้ายสูงเกินไป (กรุณาลดระดับมือซ้ายลงเล็กน้อย)'
      );
    } else {
      comments.push(
        fb.fix_hand_lx > 0
          ? 'ตำแหน่งมือซ้ายหุบเข้าลำตัวเกินไป (กรุณากางมือซ้ายออก)'
          : 'ตำแหน่งมือซ้ายกางออกกว้างเกินไป (กรุณาขยับมือซ้ายเข้าหาลำตัว)'
      );
    }
  }

  // Elbow angles
  if (Math.abs(fb.fix_elbow_r) > tolerance) {
    comments.push(
      fb.fix_elbow_r > 0
        ? 'ข้อศอกขวาหุบต่ำเกินไป (กรุณากางข้อศอกขวาออกตามทิศทางลูกศรสีแดง)'
        : 'ข้อศอกขวากางกว้างเกินไป (กรุณาปรับหุบข้อศอกขวาลงเล็กน้อย)'
    );
  }

  if (Math.abs(fb.fix_elbow_l) > tolerance) {
    comments.push(
      fb.fix_elbow_l > 0
        ? 'ข้อศอกซ้ายหุบต่ำเกินไป (กรุณากางข้อศอกซ้ายออกตามทิศทางลูกศรสีแดง)'
        : 'ข้อศอกซ้ายกางกว้างเกินไป (กรุณาปรับหุบข้อศอกซ้ายลงเล็กน้อย)'
    );
  }

  // Finger / Jeeb shape
  if (!fb.fingers_ok_r) {
    if (customPose.rightHandJeeb) {
      comments.push('มือขวา: รูปมือจีบยังไม่ถูกต้อง (กรุณาใช้นิ้วหัวแม่มือจรดข้อแรกของนิ้วชี้ และกรีดนิ้วที่เหลือเป็นพัด)');
    } else {
      comments.push('มือขวา: นิ้วมือยังไม่แนบชิดหรือเหยียดตรง (กรุณาเหยียดนิ้วชี้ กลาง นาง ก้อย ให้ตรงและแนบชิดกัน)');
    }
  }

  if (!fb.fingers_ok_l) {
    if (customPose.leftHandJeeb) {
      comments.push('มือซ้าย: รูปมือจีบยังไม่ถูกต้อง (กรุณาใช้นิ้วหัวแม่มือจรดข้อแรกของนิ้วชี้ และกรีดนิ้วที่เหลือเป็นพัด)');
    } else {
      comments.push('มือซ้าย: นิ้วมือยังไม่แนบชิดหรือเหยียดตรง (กรุณาเหยียดนิ้วชี้ กลาง นาง ก้อย ให้ตรงและแนบชิดกัน)');
    }
  }

  if (comments.length === 0) {
    comments.push('ทำท่าทางได้ถูกต้องสวยงามสอดคล้องกับภาพต้นแบบของคุณครูแล้วค่ะ!');
  }

  return comments;
}
