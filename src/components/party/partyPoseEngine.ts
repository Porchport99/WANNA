import {
  buildJibFeedback,
  checkJibPosePerfect,
  computeJibExamScore,
  getJibGeometryTargets,
  type HandLandmark,
  type JibFeedback,
  type PoseLandmark,
} from '../../utils/jibPoseLogic';

export type PartyPoseMode = 'wong' | 'jib';
export type PartyPoseId =
  | 'upper-wong'
  | 'middle-wong'
  | 'lower-wong'
  | 'up-jib'
  | 'face-jib'
  | 'side-jib'
  | 'down-jib'
  | 'behind-jib';

export interface PartyPoseDefinition {
  id: PartyPoseId;
  name: string;
  shortHint: string;
  image: string;
  mode: PartyPoseMode;
  targetPose: number;
}

export interface PartyPoseFeedback {
  fix_elbow_r: number;
  fix_elbow_l: number;
  fix_hand_rx: number;
  fix_hand_ry: number;
  fix_hand_lx: number;
  fix_hand_ly: number;
  fingers_ok_r: boolean;
  fingers_ok_l: boolean;
}

export interface PartyPoseEvaluation {
  perfect: boolean;
  score: number;
  feedback: PartyPoseFeedback;
  poseLandmarks: PoseLandmark[];
  rightHand: HandLandmark[];
  leftHand: HandLandmark[];
}

interface TargetState {
  rx: number;
  ry: number;
  lx: number;
  ly: number;
  elbow_r: number;
  elbow_l: number;
}

type Point = { x: number; y: number };
type Point3D = { x: number; y: number; z?: number };

export const PARTY_POSES: PartyPoseDefinition[] = [
  {
    id: 'upper-wong',
    name: 'ตั้งวงบน',
    shortHint: 'ยกวงแขนให้สูง เปิดศอก และชิดนิ้ว',
    image: '/refphoto/upperwong.png',
    mode: 'wong',
    targetPose: 0,
  },
  {
    id: 'middle-wong',
    name: 'ตั้งวงกลาง',
    shortHint: 'วางปลายนิ้วระดับไหล่ รักษาวงแขนให้นุ่ม',
    image: '/refphoto/middlewong.png',
    mode: 'wong',
    targetPose: 1,
  },
  {
    id: 'lower-wong',
    name: 'ตั้งวงล่าง',
    shortHint: 'ลดวงแขนถึงระดับเอวและเปิดศอกเล็กน้อย',
    image: '/refphoto/bottomwong.png',
    mode: 'wong',
    targetPose: 2,
  },
  {
    id: 'up-jib',
    name: 'จีบหงาย',
    shortHint: 'หงายฝ่ามือ จรดนิ้วจีบ และเปิดศอก',
    image: '/refphoto/upjib.png',
    mode: 'jib',
    targetPose: 0,
  },
  {
    id: 'face-jib',
    name: 'จีบปรกหน้า',
    shortHint: 'ยกจีบขึ้นกรอบหน้าโดยไม่บังใบหน้า',
    image: '/refphoto/facejib.png',
    mode: 'jib',
    targetPose: 1,
  },
  {
    id: 'side-jib',
    name: 'จีบปรกข้าง',
    shortHint: 'ยกจีบใกล้ขมับและเอียงศีรษะรับวงแขน',
    image: '/refphoto/sidejib.png',
    mode: 'jib',
    targetPose: 2,
  },
  {
    id: 'down-jib',
    name: 'จีบคว่ำ',
    shortHint: 'คว่ำฝ่ามือและรักษาวงแขนด้านหน้า',
    image: '/refphoto/downjib.png',
    mode: 'jib',
    targetPose: 3,
  },
  {
    id: 'behind-jib',
    name: 'จีบส่งหลัง',
    shortHint: 'หันข้าง ส่งจีบไปด้านหลัง และเปิดอก',
    image: '/refphoto/behindjib.png',
    mode: 'jib',
    targetPose: 4,
  },
];

// Party mode deliberately accepts a broader pose range than lesson practice.
// Players are moving quickly and sharing the same device budget with video calls.
const HAND_TOLERANCE = 0.13;
const ELBOW_TOLERANCE = 17;

function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}

function distance3D(a: Point3D, b: Point3D): number {
  return Math.hypot(a.x - b.x, a.y - b.y, (a.z ?? 0) - (b.z ?? 0));
}

function calculateAngle(a: Point, b: Point, c: Point): number {
  const ab = { x: a.x - b.x, y: a.y - b.y };
  const cb = { x: c.x - b.x, y: c.y - b.y };
  const dot = ab.x * cb.x + ab.y * cb.y;
  const magnitude = Math.hypot(ab.x, ab.y) * Math.hypot(cb.x, cb.y);
  if (magnitude === 0) return 0;
  return Math.acos(clamp(dot / magnitude, -1, 1)) * 180 / Math.PI;
}

function getWongGeometryTargets(targetPose: number, poseLandmarks: PoseLandmark[]): TargetState {
  const rightShoulder = poseLandmarks[12] ?? { x: 0.35, y: 0.35 };
  const leftShoulder = poseLandmarks[11] ?? { x: 0.65, y: 0.35 };
  const shoulderWidth = Math.abs(leftShoulder.x - rightShoulder.x) || 0.3;

  if (targetPose === 1) {
    const shoulderY = (rightShoulder.y + leftShoulder.y) / 2;
    return {
      rx: rightShoulder.x - shoulderWidth,
      ry: shoulderY,
      lx: leftShoulder.x + shoulderWidth,
      ly: shoulderY,
      elbow_r: 145,
      elbow_l: 145,
    };
  }

  if (targetPose === 2) {
    const waistY = poseLandmarks[24] && poseLandmarks[23]
      ? (poseLandmarks[24].y + poseLandmarks[23].y) / 2
      : rightShoulder.y + shoulderWidth * 2.2;
    const centerX = (rightShoulder.x + leftShoulder.x) / 2;
    return {
      rx: centerX - shoulderWidth * 0.15,
      ry: waistY,
      lx: centerX + shoulderWidth * 0.15,
      ly: waistY,
      elbow_r: 150,
      elbow_l: 150,
    };
  }

  return {
    rx: rightShoulder.x - shoulderWidth * 0.8,
    ry: rightShoulder.y - shoulderWidth * 0.8,
    lx: leftShoulder.x + shoulderWidth * 0.8,
    ly: leftShoulder.y - shoulderWidth * 0.8,
    elbow_r: 135,
    elbow_l: 135,
  };
}

function checkWongFingers(hand: HandLandmark[]): boolean {
  if (hand.length < 21) return false;
  const handSize = distance3D(hand[0], hand[9]);
  if (handSize < 0.024) return false;

  const straightness = (mcp: number, pip: number, dip: number, tip: number) => {
    const straightLength = distance3D(hand[mcp], hand[tip]);
    const boneLength = distance3D(hand[mcp], hand[pip])
      + distance3D(hand[pip], hand[dip])
      + distance3D(hand[dip], hand[tip]);
    return boneLength > 0 ? straightLength / boneLength : 0;
  };

  const straightFingers = [
    straightness(5, 6, 7, 8),
    straightness(9, 10, 11, 12),
    straightness(13, 14, 15, 16),
    straightness(17, 18, 19, 20),
  ].filter(value => value >= 0.7).length;
  if (straightFingers < 3) return false;

  return distance3D(hand[8], hand[12]) < handSize * 0.58
    && distance3D(hand[12], hand[16]) < handSize * 0.58
    && distance3D(hand[16], hand[20]) < handSize * 0.64;
}

function checkPartyJibFingers(hand: HandLandmark[]): boolean {
  if (hand.length < 21) return false;
  const handSize = distance3D(hand[0], hand[9]);
  if (handSize < 0.018) return false;

  const pinchOk = distance3D(hand[4], hand[8]) < handSize * 0.85;
  const straightness = (mcp: number, pip: number, dip: number, tip: number) => {
    const straightLength = distance3D(hand[mcp], hand[tip]);
    const boneLength = distance3D(hand[mcp], hand[pip])
      + distance3D(hand[pip], hand[dip])
      + distance3D(hand[dip], hand[tip]);
    return boneLength > 0 ? straightLength / boneLength : 0;
  };
  const indexIsOpen = straightness(5, 6, 7, 8) >= 0.47;
  const otherFingers = [
    straightness(9, 10, 11, 12),
    straightness(13, 14, 15, 16),
    straightness(17, 18, 19, 20),
  ];
  const visiblyOpen = otherFingers.filter(value => value >= 0.48).length >= 2;
  const averageOpen = otherFingers.reduce((sum, value) => sum + value, 0) / otherFingers.length >= 0.49;
  return pinchOk && indexIsOpen && visiblyOpen && averageOpen;
}

function emptyFeedback(): PartyPoseFeedback {
  return {
    fix_elbow_r: 180,
    fix_elbow_l: 180,
    fix_hand_rx: 1,
    fix_hand_ry: 1,
    fix_hand_lx: 1,
    fix_hand_ly: 1,
    fingers_ok_r: false,
    fingers_ok_l: false,
  };
}

function computeWongScore(feedback: PartyPoseFeedback): number {
  const elbowPenalty = [feedback.fix_elbow_r, feedback.fix_elbow_l]
    .reduce((sum, difference) => sum + Math.max(0, Math.abs(difference) - ELBOW_TOLERANCE) * 0.7, 0);
  const elbowScore = Math.max(0, 30 - elbowPenalty);
  const handDistance = Math.hypot(feedback.fix_hand_rx, feedback.fix_hand_ry)
    + Math.hypot(feedback.fix_hand_lx, feedback.fix_hand_ly);
  const handScore = Math.max(0, 40 - handDistance * 110);
  const fingerScore = (feedback.fingers_ok_r ? 15 : 0) + (feedback.fingers_ok_l ? 15 : 0);
  return clamp(Math.round(elbowScore + handScore + fingerScore), 0, 100);
}

export function evaluatePartyPose(
  pose: PartyPoseDefinition,
  poseLandmarks: PoseLandmark[],
  rightHand: HandLandmark[],
  leftHand: HandLandmark[],
): PartyPoseEvaluation {
  if (poseLandmarks.length < 17) {
    return {
      perfect: false,
      score: 0,
      feedback: emptyFeedback(),
      poseLandmarks,
      rightHand,
      leftHand,
    };
  }

  const point = (index: number): Point => ({
    x: poseLandmarks[index].x,
    y: poseLandmarks[index].y,
  });
  const rightElbow = calculateAngle(point(12), point(14), point(16));
  const leftElbow = calculateAngle(point(11), point(13), point(15));

  if (pose.mode === 'jib') {
    const targets = getJibGeometryTargets(pose.targetPose, poseLandmarks);
    const result = buildJibFeedback(
      targets,
      poseLandmarks,
      rightHand,
      leftHand,
      rightElbow,
      leftElbow,
      pose.targetPose,
    );
    const feedback = {
      ...result.fb,
      fingers_ok_r: result.rVisible ? checkPartyJibFingers(rightHand) : true,
      fingers_ok_l: result.lVisible ? checkPartyJibFingers(leftHand) : true,
    } as JibFeedback & PartyPoseFeedback;
    return {
      perfect: checkJibPosePerfect(
        feedback,
        pose.targetPose,
        result.rVisible,
        result.lVisible,
        result.profile,
        HAND_TOLERANCE,
        ELBOW_TOLERANCE,
      ),
      score: computeJibExamScore(
        feedback,
        result.rVisible,
        result.lVisible,
        result.profile,
        pose.targetPose,
        HAND_TOLERANCE,
        ELBOW_TOLERANCE,
      ),
      feedback,
      poseLandmarks,
      rightHand,
      leftHand,
    };
  }

  const targets = getWongGeometryTargets(pose.targetPose, poseLandmarks);
  const rightWrist = poseLandmarks[16];
  const leftWrist = poseLandmarks[15];
  const skipFingerDetail = pose.targetPose === 1 || pose.targetPose === 2;
  const feedback: PartyPoseFeedback = {
    fix_hand_rx: pose.targetPose === 1 ? 0 : targets.rx - rightWrist.x,
    fix_hand_ry: targets.ry - rightWrist.y,
    fix_hand_lx: pose.targetPose === 1 ? 0 : targets.lx - leftWrist.x,
    fix_hand_ly: targets.ly - leftWrist.y,
    fix_elbow_r: targets.elbow_r - rightElbow,
    fix_elbow_l: targets.elbow_l - leftElbow,
    fingers_ok_r: skipFingerDetail || checkWongFingers(rightHand),
    fingers_ok_l: skipFingerDetail || checkWongFingers(leftHand),
  };
  const rightHandXOk = pose.targetPose === 2
    ? Math.abs(feedback.fix_hand_rx) <= HAND_TOLERANCE * 2.5
    : Math.abs(feedback.fix_hand_rx) <= HAND_TOLERANCE;
  const leftHandXOk = pose.targetPose === 2
    ? Math.abs(feedback.fix_hand_lx) <= HAND_TOLERANCE * 2.5
    : Math.abs(feedback.fix_hand_lx) <= HAND_TOLERANCE;
  const rightHandYOk = pose.targetPose === 2
    ? Math.abs(feedback.fix_hand_ry) <= HAND_TOLERANCE * 1.5
    : Math.abs(feedback.fix_hand_ry) <= HAND_TOLERANCE;
  const leftHandYOk = pose.targetPose === 2
    ? Math.abs(feedback.fix_hand_ly) <= HAND_TOLERANCE * 1.5
    : Math.abs(feedback.fix_hand_ly) <= HAND_TOLERANCE;
  const perfect = Math.abs(feedback.fix_elbow_r) <= ELBOW_TOLERANCE
    && Math.abs(feedback.fix_elbow_l) <= ELBOW_TOLERANCE
    && rightHandXOk
    && leftHandXOk
    && rightHandYOk
    && leftHandYOk
    && feedback.fingers_ok_r
    && feedback.fingers_ok_l;

  return {
    perfect,
    score: computeWongScore(feedback),
    feedback,
    poseLandmarks,
    rightHand,
    leftHand,
  };
}

function drawArrow(
  context: CanvasRenderingContext2D,
  fromX: number,
  fromY: number,
  toX: number,
  toY: number,
  color: string,
): void {
  const deltaX = toX - fromX;
  const deltaY = toY - fromY;
  const distance = Math.hypot(deltaX, deltaY);
  if (distance < 10) return;
  const angle = Math.atan2(deltaY, deltaX);
  const length = Math.min(distance, 82);
  const endX = fromX + Math.cos(angle) * length;
  const endY = fromY + Math.sin(angle) * length;

  context.save();
  context.lineCap = 'round';
  context.strokeStyle = color;
  context.fillStyle = color;
  context.lineWidth = 5;
  context.shadowColor = color;
  context.shadowBlur = 10;
  context.beginPath();
  context.moveTo(fromX, fromY);
  context.lineTo(endX, endY);
  context.stroke();
  context.shadowBlur = 0;
  context.beginPath();
  context.moveTo(endX, endY);
  context.lineTo(endX - 15 * Math.cos(angle - Math.PI / 6), endY - 15 * Math.sin(angle - Math.PI / 6));
  context.lineTo(endX - 15 * Math.cos(angle + Math.PI / 6), endY - 15 * Math.sin(angle + Math.PI / 6));
  context.closePath();
  context.fill();
  context.restore();
}

function drawSkeleton(
  context: CanvasRenderingContext2D,
  landmarks: PoseLandmark[],
  width: number,
  height: number,
): void {
  const toPoint = (index: number): Point => ({
    x: (1 - landmarks[index].x) * width,
    y: landmarks[index].y * height,
  });
  const edges = [[11, 12], [11, 13], [13, 15], [12, 14], [14, 16], [11, 23], [12, 24], [23, 24]];
  context.save();
  context.lineCap = 'round';
  context.lineJoin = 'round';
  edges.forEach(([from, to]) => {
    if (!landmarks[from] || !landmarks[to]) return;
    const start = toPoint(from);
    const end = toPoint(to);
    context.beginPath();
    context.moveTo(start.x, start.y);
    context.lineTo(end.x, end.y);
    context.strokeStyle = 'rgba(5, 8, 18, 0.9)';
    context.lineWidth = 9;
    context.stroke();
    context.strokeStyle = '#facc4f';
    context.lineWidth = 4;
    context.stroke();
  });
  [11, 12, 13, 14, 15, 16, 23, 24].forEach((index) => {
    if (!landmarks[index]) return;
    const point = toPoint(index);
    context.beginPath();
    context.arc(point.x, point.y, 6, 0, Math.PI * 2);
    context.fillStyle = '#facc4f';
    context.fill();
    context.strokeStyle = '#fffdf5';
    context.lineWidth = 2;
    context.stroke();
  });
  context.restore();
}

function drawHand(
  context: CanvasRenderingContext2D,
  hand: HandLandmark[],
  width: number,
  height: number,
  color: string,
): void {
  if (hand.length < 21) return;
  const edges = [
    [0, 1], [1, 2], [2, 3], [3, 4], [0, 5], [5, 6], [6, 7], [7, 8],
    [0, 9], [9, 10], [10, 11], [11, 12], [0, 13], [13, 14], [14, 15], [15, 16],
    [0, 17], [17, 18], [18, 19], [19, 20], [5, 9], [9, 13], [13, 17],
  ];
  context.save();
  context.lineCap = 'round';
  context.lineJoin = 'round';
  edges.forEach(([from, to]) => {
    const start = hand[from];
    const end = hand[to];
    context.beginPath();
    context.moveTo((1 - start.x) * width, start.y * height);
    context.lineTo((1 - end.x) * width, end.y * height);
    context.strokeStyle = 'rgba(5, 8, 18, 0.9)';
    context.lineWidth = 6;
    context.stroke();
    context.strokeStyle = color;
    context.lineWidth = 3;
    context.stroke();
  });
  hand.forEach((landmark) => {
    context.beginPath();
    context.arc((1 - landmark.x) * width, landmark.y * height, 4, 0, Math.PI * 2);
    context.fillStyle = color;
    context.fill();
  });
  context.restore();
}

function drawFingerWarning(
  context: CanvasRenderingContext2D,
  hand: HandLandmark[],
  width: number,
  height: number,
): void {
  if (hand.length < 1) return;
  const x = (1 - hand[0].x) * width;
  const y = hand[0].y * height - 38;
  context.save();
  context.shadowColor = '#ef4444';
  context.shadowBlur = 12;
  context.beginPath();
  context.arc(x, y, 16, 0, Math.PI * 2);
  context.fillStyle = 'rgba(239, 68, 68, 0.95)';
  context.fill();
  context.shadowBlur = 0;
  context.font = '700 18px Sarabun, sans-serif';
  context.textAlign = 'center';
  context.textBaseline = 'middle';
  context.fillStyle = '#fff';
  context.fillText('!', x, y + 1);
  context.restore();
}

export function drawPartyPoseOverlay(
  context: CanvasRenderingContext2D,
  evaluation: PartyPoseEvaluation,
  width: number,
  height: number,
): void {
  const landmarks = evaluation.poseLandmarks;
  if (landmarks.length < 17) return;
  drawSkeleton(context, landmarks, width, height);
  drawHand(context, evaluation.leftHand, width, height, '#60a5fa');
  drawHand(context, evaluation.rightHand, width, height, '#fb7185');

  const toPoint = (index: number): Point => ({
    x: (1 - landmarks[index].x) * width,
    y: landmarks[index].y * height,
  });
  const feedback = evaluation.feedback;
  const rightWrist = toPoint(16);
  const leftWrist = toPoint(15);
  const idealRightWrist = {
    x: rightWrist.x - feedback.fix_hand_rx * width,
    y: rightWrist.y + feedback.fix_hand_ry * height,
  };
  const idealLeftWrist = {
    x: leftWrist.x - feedback.fix_hand_lx * width,
    y: leftWrist.y + feedback.fix_hand_ly * height,
  };
  if (Math.hypot(rightWrist.x - idealRightWrist.x, rightWrist.y - idealRightWrist.y) > HAND_TOLERANCE * width) {
    drawArrow(context, rightWrist.x, rightWrist.y, idealRightWrist.x, idealRightWrist.y, '#facc4f');
  }
  if (Math.hypot(leftWrist.x - idealLeftWrist.x, leftWrist.y - idealLeftWrist.y) > HAND_TOLERANCE * width) {
    drawArrow(context, leftWrist.x, leftWrist.y, idealLeftWrist.x, idealLeftWrist.y, '#facc4f');
  }

  const rightElbow = toPoint(14);
  const leftElbow = toPoint(13);
  const rightShoulder = toPoint(12);
  const leftShoulder = toPoint(11);
  const shoulderDeltaX = rightShoulder.x - leftShoulder.x;
  const shoulderDeltaY = rightShoulder.y - leftShoulder.y;
  const shoulderLength = Math.max(1, Math.hypot(shoulderDeltaX, shoulderDeltaY));
  const normalX = shoulderDeltaX / shoulderLength;
  const normalY = shoulderDeltaY / shoulderLength;
  if (Math.abs(feedback.fix_elbow_r) > ELBOW_TOLERANCE) {
    const direction = feedback.fix_elbow_r > 0 ? 1 : -1;
    const length = Math.min(70, Math.abs(feedback.fix_elbow_r) * 2.2);
    drawArrow(
      context,
      rightElbow.x,
      rightElbow.y,
      rightElbow.x + direction * normalX * length,
      rightElbow.y + direction * normalY * length,
      '#f87171',
    );
  }
  if (Math.abs(feedback.fix_elbow_l) > ELBOW_TOLERANCE) {
    const direction = feedback.fix_elbow_l > 0 ? -1 : 1;
    const length = Math.min(70, Math.abs(feedback.fix_elbow_l) * 2.2);
    drawArrow(
      context,
      leftElbow.x,
      leftElbow.y,
      leftElbow.x + direction * normalX * length,
      leftElbow.y + direction * normalY * length,
      '#f87171',
    );
  }

  if (!feedback.fingers_ok_r) drawFingerWarning(context, evaluation.rightHand, width, height);
  if (!feedback.fingers_ok_l) drawFingerWarning(context, evaluation.leftHand, width, height);
}

export function chooseNextPartyPose(previousId?: string): PartyPoseDefinition {
  const available = PARTY_POSES.filter((pose) => pose.id !== previousId);
  return available[Math.floor(Math.random() * available.length)] ?? PARTY_POSES[0];
}
