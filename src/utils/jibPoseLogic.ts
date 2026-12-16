/** Shared jib / side-profile pose detection logic */

export interface TargetState {
  rx: number; ry: number;
  lx: number; ly: number;
  elbow_r: number; elbow_l: number;
}

export interface PoseLandmark {
  x: number;
  y: number;
  z?: number;
  visibility?: number;
}

export interface HandLandmark {
  x: number;
  y: number;
  z?: number;
}

export interface SideProfile {
  isSide: boolean;
  facing: 'left' | 'right' | null;
  shoulderWidth: number;
}

export interface JibFeedback {
  fix_elbow_r: number;
  fix_elbow_l: number;
  fix_hand_rx: number;
  fix_hand_ry: number;
  fix_hand_lx: number;
  fix_hand_ly: number;
  fingers_ok_r: boolean;
  fingers_ok_l: boolean;
  back_position_r?: BackJibPositionStatus;
  back_position_l?: BackJibPositionStatus;
}

export type BackJibPositionStatus = 'not-behind' | 'ok' | 'too-far';

interface BackJibPositionResult {
  status: BackJibPositionStatus;
}

export const SIDE_PROFILE_SHOULDER_MAX = 0.22;

/** จีบหลัง (4) ต้องยืนหันข้าง ส่วนจีบปรกหน้าตรวจแค่ระดับมือกับหัว */
export function requiresSideProfile(targetPose: number): boolean {
  return targetPose === 4;
}

/** ระดับหัว/ใบหน้าใช้กับจีบปรกหน้า (jibface) และจีบข้าง (jibside) */
export function requiresFaceLevel(targetPose: number): boolean {
  return targetPose === 1 || targetPose === 2;
}

export function isJibLevelOnlyHandTarget(targetPose: number): boolean {
  return targetPose === 0 || targetPose === 1 || targetPose === 2 || targetPose === 3;
}

export function detectSideProfile(poseLms: PoseLandmark[]): SideProfile {
  if (poseLms.length < 13) {
    return { isSide: false, facing: null, shoulderWidth: 0 };
  }

  const lSh = poseLms[11];
  const rSh = poseLms[12];
  const nose = poseLms[0];
  const shoulderWidth = Math.abs(lSh.x - rSh.x);
  const isSide = shoulderWidth < SIDE_PROFILE_SHOULDER_MAX;

  if (!isSide) {
    return { isSide: false, facing: null, shoulderWidth };
  }

  const midShX = (lSh.x + rSh.x) / 2;
  const facing: 'left' | 'right' = nose.x < midShX ? 'left' : 'right';
  return { isSide, facing, shoulderWidth };
}

function isPoseWristVisible(poseLms: PoseLandmark[], wristIdx: number): boolean {
  const wrist = poseLms[wristIdx];
  return Boolean(wrist) && (wrist.visibility ?? 1) >= 0.35;
}

/** มือมองเห็นจาก Hand Landmarker — ไม่เดาจาก pose wrist */
export function isHandDetected(hand: HandLandmark[]): boolean {
  if (hand.length < 21) return false;
  const handSize = Math.hypot(hand[8].x - hand[0].x, hand[8].y - hand[0].y);
  // A slightly smaller floor keeps distant hands usable. The shape checks below
  // still reject a closed fist, so small MediaPipe jitter cannot pass by itself.
  return handSize >= 0.018;
}

function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}

/**
 * ตรวจจีบส่งหลังเป็น "ช่วง" ด้านหลังลำตัว ไม่ใช่จุดเดียว
 *
 * shoulderWidth ใช้เป็นสเกลไม่ได้เมื่อผู้เรียนหันข้าง เพราะความกว้างที่เห็น
 * จะหดเหลือน้อยมาก จึงอ้างอิงขอบหลังของไหล่/สะโพก และปรับระยะด้วยความสูงลำตัวแทน
 */
function evaluateBackJibPosition(
  poseLms: PoseLandmark[],
  side: 'r' | 'l',
  profile: SideProfile,
): BackJibPositionResult {
  if (!profile.isSide || !profile.facing) {
    return { status: 'not-behind' };
  }

  const shoulderIdx = side === 'r' ? 12 : 11;
  const elbowIdx = side === 'r' ? 14 : 13;
  const wristIdx = side === 'r' ? 16 : 15;
  const shoulder = poseLms[shoulderIdx];
  const elbow = poseLms[elbowIdx];
  const wrist = poseLms[wristIdx];
  if (!shoulder || !elbow || !wrist) {
    return { status: 'not-behind' };
  }

  const isReliableTorsoPoint = (point: PoseLandmark | undefined): point is PoseLandmark =>
    Boolean(point) && (point?.visibility ?? 1) >= 0.25;
  const shoulders = [poseLms[11], poseLms[12]].filter(isReliableTorsoPoint);
  const hips = [poseLms[23], poseLms[24]].filter(isReliableTorsoPoint);
  const torsoPoints = [...shoulders, ...hips];
  if (torsoPoints.length === 0) {
    return { status: 'not-behind' };
  }

  const shoulderY = shoulders.length > 0
    ? shoulders.reduce((sum, point) => sum + point.y, 0) / shoulders.length
    : shoulder.y;
  const hipY = hips.length > 0
    ? hips.reduce((sum, point) => sum + point.y, 0) / hips.length
    : shoulderY + 0.24;
  const torsoHeight = clamp(Math.abs(hipY - shoulderY), 0.12, 0.42);
  const backDirection = profile.facing === 'right' ? -1 : 1;
  const backEdgeX = profile.facing === 'right'
    ? Math.min(...torsoPoints.map(point => point.x))
    : Math.max(...torsoPoints.map(point => point.x));

  const wristBehind = backDirection * (wrist.x - backEdgeX);
  const elbowBehind = backDirection * (elbow.x - backEdgeX);
  const minimumBehind = clamp(torsoHeight * 0.08, 0.015, 0.04);
  const maximumBehind = clamp(torsoHeight * 1.25, 0.18, 0.38);
  const minimumArmSlope = clamp(torsoHeight * 0.04, 0.008, 0.02);

  if (wristBehind > maximumBehind || elbowBehind > maximumBehind * 0.9) {
    return { status: 'too-far' };
  }

  const elbowIsNotInFront = elbowBehind >= -minimumBehind;
  const armAnglesBehind =
    wristBehind >= elbowBehind + minimumArmSlope || elbowBehind >= minimumBehind;
  if (wristBehind >= minimumBehind && elbowIsNotInFront && armAnglesBehind) {
    return { status: 'ok' };
  }

  return { status: 'not-behind' };
}

export const JIB_POSE_LABELS: Record<number, string> = {
  0: 'จีบหงาย',
  1: 'จีบปรกหน้า',
  2: 'จีบข้าง',
  3: 'จีบคว่ำ',
  4: 'จีบหลัง',
};

export type JibPalmMode = 'ngai' | 'kwam' | 'any';

export function getJibPalmMode(targetPose: number): JibPalmMode {
  if (targetPose === 0) return 'ngai';
  if (targetPose === 3) return 'kwam';
  return 'any';
}

function palmNormalZ(hand: HandLandmark[]): number {
  if (hand.length < 21) return 0;
  const ax = hand[5].x - hand[0].x;
  const ay = hand[5].y - hand[0].y;
  const bx = hand[17].x - hand[0].x;
  const by = hand[17].y - hand[0].y;
  return ax * by - ay * bx;
}

/** ฝ่ามือหงาย/คว่ำ — isPersonsLeftHand = มือซ้ายของผู้เรียน */
function checkJibPalmOrientation(
  hand: HandLandmark[],
  palmMode: JibPalmMode,
  isPersonsLeftHand: boolean,
): boolean {
  if (palmMode === 'any') return true;

  const nz = palmNormalZ(hand);
  if (Math.abs(nz) < 0.015) return true;

  const palmUp = isPersonsLeftHand ? nz < 0 : nz > 0;
  return palmMode === 'ngai' ? palmUp : !palmUp;
}

function checkJibFingerShape(hand: HandLandmark[]): boolean {
  if (hand.length < 21) return false;

  const handSize = Math.hypot(
    hand[0].x - hand[9].x,
    hand[0].y - hand[9].y,
    (hand[0].z ?? 0) - (hand[9].z ?? 0),
  );
  if (handSize < 0.02) return false;

  const pinchOk = Math.hypot(hand[4].x - hand[8].x, hand[4].y - hand[8].y) < handSize * 0.7;

  function straightness(mcp: number, pip: number, dip: number, tip: number) {
    const straightLen = Math.hypot(hand[mcp].x - hand[tip].x, hand[mcp].y - hand[tip].y);
    const boneLen =
      Math.hypot(hand[mcp].x - hand[pip].x, hand[mcp].y - hand[pip].y) +
      Math.hypot(hand[pip].x - hand[dip].x, hand[pip].y - hand[dip].y) +
      Math.hypot(hand[dip].x - hand[tip].x, hand[dip].y - hand[tip].y);
    return boneLen > 0 ? straightLen / boneLen : 0;
  }

  const indexStraightness = straightness(5, 6, 7, 8);
  const otherStraightness = [
    straightness(9, 10, 11, 12),
    straightness(13, 14, 15, 16),
    straightness(17, 18, 19, 20),
  ];
  const extendedOtherFingers = otherStraightness.filter(value => value >= 0.55).length;
  const averageOtherStraightness = otherStraightness.reduce((sum, value) => sum + value, 0) / otherStraightness.length;
  const fanOk =
    Math.hypot(hand[12].x - hand[16].x, hand[12].y - hand[16].y) < handSize * 0.95 &&
    Math.hypot(hand[16].x - hand[20].x, hand[16].y - hand[20].y) < handSize * 1.05;

  return pinchOk
    && indexStraightness >= 0.52
    && extendedOtherFingers >= 2
    && averageOtherStraightness >= 0.54
    && fanOk;
}

export function checkJibFingers(
  hand: HandLandmark[],
  targetPose = 0,
  isPersonsLeftHand = false,
): boolean {
  if (!checkJibFingerShape(hand)) return false;
  return checkJibPalmOrientation(hand, getJibPalmMode(targetPose), isPersonsLeftHand);
}

export function getJibGeometryTargets(targetPose: number, poseLms: PoseLandmark[]): TargetState {
  const rSh = poseLms[12] ?? { x: 0.35, y: 0.35 };
  const lSh = poseLms[11] ?? { x: 0.65, y: 0.35 };
  const nose = poseLms[0] ?? { x: (rSh.x + lSh.x) / 2, y: rSh.y - 0.24 };
  const shWidth = Math.abs(lSh.x - rSh.x) || 0.3;
  const centerX = (rSh.x + lSh.x) / 2;
  const hipY = (poseLms[23] && poseLms[24])
    ? (poseLms[23].y + poseLms[24].y) / 2
    : rSh.y + shWidth * 1.9;

  const profile = detectSideProfile(poseLms);
  const shoulderY = (rSh.y + lSh.y) / 2;

  // จีบหงาย (upjib) — มือระดับไหล่-อก ไม่ใช่ระดับหน้า
  if (targetPose === 0) {
    const handY = shoulderY + shWidth * 0.08;
    return {
      rx: rSh.x - shWidth * 0.65, ry: handY,
      lx: lSh.x + shWidth * 0.65, ly: handY,
      elbow_r: 125, elbow_l: 125,
    };
  }

  // จีบปรกหน้า — มืออยู่ระดับแนวเดียวกับหัว/ใบหน้า ไม่ล็อกตำแหน่งซ้ายขวา
  if (targetPose === 1) {
    if (profile.isSide && profile.facing === 'left') {
      return {
        lx: nose.x + shWidth * 0.45, ly: nose.y,
        rx: rSh.x, ry: rSh.y,
        elbow_l: 105, elbow_r: 120,
      };
    }
    if (profile.isSide && profile.facing === 'right') {
      return {
        rx: nose.x - shWidth * 0.45, ry: nose.y,
        lx: lSh.x, ly: lSh.y,
        elbow_r: 105, elbow_l: 120,
      };
    }
    return {
      rx: nose.x - shWidth * 0.35, ry: nose.y,
      lx: nose.x + shWidth * 0.35, ly: nose.y,
      elbow_r: 110, elbow_l: 110,
    };
  }

  // จีบข้าง (jibside / targetPose 2) — ตรวจแค่ว่ามืออยู่ในแนวระดับหัว
  if (targetPose === 2) {
    return {
      rx: nose.x - shWidth * 0.45, ry: nose.y,
      lx: nose.x + shWidth * 0.45, ly: nose.y,
      elbow_r: 105, elbow_l: 105,
    };
  }

  // จีบคว่ำ (downjib) — มือด้านหน้าระดับอก-เอว ฝ่ามือคว่ำ
  if (targetPose === 3) {
    const handY = shoulderY + shWidth * 0.85;
    return {
      rx: centerX - shWidth * 0.28, ry: handY,
      lx: centerX + shWidth * 0.28, ly: handY,
      elbow_r: 142, elbow_l: 142,
    };
  }

  // จีบหลัง — หันข้าง, มือจีบเลยแนวลำตัวไปด้านหลังชัดเจน
  if (targetPose === 4) {
    const backX = profile.facing === 'right'
      ? centerX - shWidth * 1.2
      : centerX + shWidth * 1.2;
    const upperBackY = hipY - shWidth * 0.35;
    const lowerBackY = hipY - shWidth * 0.05;

    if (profile.isSide && profile.facing === 'left') {
      return {
        lx: backX + shWidth * 0.08, ly: upperBackY,
        rx: backX - shWidth * 0.08, ry: lowerBackY,
        elbow_l: 120, elbow_r: 120,
      };
    }
    if (profile.isSide && profile.facing === 'right') {
      return {
        rx: backX - shWidth * 0.08, ry: upperBackY,
        lx: backX + shWidth * 0.08, ly: lowerBackY,
        elbow_r: 120, elbow_l: 120,
      };
    }
    return {
      rx: centerX - shWidth * 0.65, ry: upperBackY,
      lx: centerX + shWidth * 0.65, ly: lowerBackY,
      elbow_r: 120, elbow_l: 120,
    };
  }

  return {
    rx: rSh.x - shWidth * 0.65, ry: shoulderY + shWidth * 0.08,
    lx: lSh.x + shWidth * 0.65, ly: shoulderY + shWidth * 0.08,
    elbow_r: 125, elbow_l: 125,
  };
}

export function buildJibFeedback(
  tg: TargetState,
  poseLms: PoseLandmark[],
  rHand: HandLandmark[],
  lHand: HandLandmark[],
  elbowR: number,
  elbowL: number,
  targetPose = 0,
): { fb: JibFeedback; rVisible: boolean; lVisible: boolean; profile: SideProfile } {
  const profile = detectSideProfile(poseLms);
  const rHandDetected = isHandDetected(rHand);
  const lHandDetected = isHandDetected(lHand);
  let rVisible = rHandDetected;
  let lVisible = lHandDetected;

  if (targetPose === 4) {
    rVisible = isPoseWristVisible(poseLms, 16);
    lVisible = isPoseWristVisible(poseLms, 15);
  }

  const rw = poseLms[16];
  const lw = poseLms[15];
  const backPositionR = targetPose === 4
    ? evaluateBackJibPosition(poseLms, 'r', profile)
    : null;
  const backPositionL = targetPose === 4
    ? evaluateBackJibPosition(poseLms, 'l', profile)
    : null;

  const fb: JibFeedback = {
    fix_hand_rx: rVisible && rw && !isJibLevelOnlyHandTarget(targetPose) ? tg.rx - rw.x : 0,
    fix_hand_ry: rVisible && rw ? tg.ry - rw.y : 0,
    fix_hand_lx: lVisible && lw && !isJibLevelOnlyHandTarget(targetPose) ? tg.lx - lw.x : 0,
    fix_hand_ly: lVisible && lw ? tg.ly - lw.y : 0,
    fix_elbow_r: rVisible && targetPose !== 4 ? tg.elbow_r - elbowR : 0,
    fix_elbow_l: lVisible && targetPose !== 4 ? tg.elbow_l - elbowL : 0,
    fingers_ok_r: rVisible ? (targetPose === 4 ? (rHandDetected && checkJibFingers(rHand, targetPose, false)) : checkJibFingers(rHand, targetPose, false)) : true,
    fingers_ok_l: lVisible ? (targetPose === 4 ? (lHandDetected && checkJibFingers(lHand, targetPose, true)) : checkJibFingers(lHand, targetPose, true)) : true,
    back_position_r: backPositionR?.status,
    back_position_l: backPositionL?.status,
  };

  return { fb, rVisible, lVisible, profile };
}

export function checkJibPosePerfect(
  fb: JibFeedback,
  targetPose: number,
  rVisible: boolean,
  lVisible: boolean,
  profile: SideProfile,
  handTol = 0.08,
  elbowTol = 8,
): boolean {
  if (requiresSideProfile(targetPose) && !profile.isSide) return false;
  if (!rVisible && !lVisible) return false;
  const effectiveHandTol = isJibLevelOnlyHandTarget(targetPose)
    ? Math.max(handTol, 0.11)
    : targetPose === 4
    ? Math.max(handTol, 0.12)
    : Math.max(handTol, 0.09);
  const effectiveElbowTol = Math.max(elbowTol, 14);

  if (targetPose === 4) {
    const checkBackHand = (side: 'r' | 'l'): boolean => {
      const visible = side === 'r' ? rVisible : lVisible;
      if (!visible) return false;
      const fingers = side === 'r' ? fb.fingers_ok_r : fb.fingers_ok_l;
      const backPosition = side === 'r' ? fb.back_position_r : fb.back_position_l;
      return backPosition === 'ok' && fingers;
    };

    return checkBackHand('r') || checkBackHand('l');
  }

  const checkHand = (side: 'r' | 'l'): boolean => {
    const visible = side === 'r' ? rVisible : lVisible;
    if (!visible) return true;

    const fx = side === 'r' ? fb.fix_hand_rx : fb.fix_hand_lx;
    const fy = side === 'r' ? fb.fix_hand_ry : fb.fix_hand_ly;
    const elbow = side === 'r' ? fb.fix_elbow_r : fb.fix_elbow_l;
    const fingers = side === 'r' ? fb.fingers_ok_r : fb.fingers_ok_l;
    const handOk = isJibLevelOnlyHandTarget(targetPose)
      ? Math.abs(fy) <= effectiveHandTol
      : Math.hypot(fx, fy) <= effectiveHandTol;

    if (Math.abs(elbow) > effectiveElbowTol) return false;
    if (!handOk) return false;
    if (!fingers) return false;
    return true;
  };

  return checkHand('r') && checkHand('l');
}

export function computeJibExamScore(
  fb: JibFeedback,
  rVisible: boolean,
  lVisible: boolean,
  profile: SideProfile,
  targetPose: number,
  _handTol = 0.08,
  elbowTol = 10,
): number {
  if (requiresSideProfile(targetPose) && !profile.isSide) return 0;
  if (!rVisible && !lVisible) return 0;
  const effectiveElbowTol = Math.max(elbowTol, 14);

  if (targetPose === 4) {
    const scoreBackHand = (side: 'r' | 'l'): number => {
      const visible = side === 'r' ? rVisible : lVisible;
      if (!visible) return 0;
      const fx = side === 'r' ? fb.fix_hand_rx : fb.fix_hand_lx;
      const fy = side === 'r' ? fb.fix_hand_ry : fb.fix_hand_ly;
      const fingers = side === 'r' ? fb.fingers_ok_r : fb.fingers_ok_l;
      const backPosition = side === 'r' ? fb.back_position_r : fb.back_position_l;
      const dist = Math.hypot(fx, fy);
      const handScore = backPosition === 'ok'
        ? 65
        : Math.max(0, 14 - dist * 35);
      const fingerScore = fingers ? 35 : 0;
      const combinedScore = handScore + fingerScore;
      return backPosition === 'ok' && fingers
        ? combinedScore
        : Math.min(49, combinedScore);
    };

    return Math.min(100, Math.round(Math.max(scoreBackHand('r'), scoreBackHand('l'))));
  }

  const visibleCount = (rVisible ? 1 : 0) + (lVisible ? 1 : 0);
  const elbowMax = visibleCount === 1 ? 30 : 15;
  const handMax = visibleCount === 1 ? 40 : 20;
  const fingerMax = visibleCount === 1 ? 30 : 15;

  let elbowScore = 0;
  let handScore = 0;
  let fingerScore = 0;

  if (rVisible) {
    const diff = Math.abs(fb.fix_elbow_r);
    elbowScore += diff <= effectiveElbowTol ? elbowMax : Math.max(0, elbowMax - (diff - effectiveElbowTol) * 0.7);
    const dist = isJibLevelOnlyHandTarget(targetPose)
      ? Math.abs(fb.fix_hand_ry)
      : Math.hypot(fb.fix_hand_rx, fb.fix_hand_ry);
    handScore += Math.max(0, handMax - dist * (targetPose === 4 ? 70 : 110));
    fingerScore += fb.fingers_ok_r ? fingerMax : 0;
  }
  if (lVisible) {
    const diff = Math.abs(fb.fix_elbow_l);
    elbowScore += diff <= effectiveElbowTol ? elbowMax : Math.max(0, elbowMax - (diff - effectiveElbowTol) * 0.7);
    const dist = isJibLevelOnlyHandTarget(targetPose)
      ? Math.abs(fb.fix_hand_ly)
      : Math.hypot(fb.fix_hand_lx, fb.fix_hand_ly);
    handScore += Math.max(0, handMax - dist * (targetPose === 4 ? 70 : 110));
    fingerScore += fb.fingers_ok_l ? fingerMax : 0;
  }

  return Math.min(100, Math.round(elbowScore + handScore + fingerScore));
}
