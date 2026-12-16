
import { PoseLandmarker, FilesetResolver } from '@mediapipe/tasks-vision';
import type {
  CustomPoseAngleSet,
  CustomPoseReference,
  CustomPoseTrainedModel,
} from '../types/customPose';

export const DEFAULT_ANGLE_TOLERANCE = 16.0; // องศาที่ยอมรับได้
export const DEFAULT_POSITION_TOLERANCE = 0.18; // Normalized shoulder width units

export const ANGLE_NORM = 60.0;
export const POS_NORM = 0.5;

interface Pt2D {
  x: number;
  y: number;
}

/**
 * คำนวณองศาระหว่างจุด A, B, C ในระนาบ 2D (จุดยอดมุมคือ B)
 * โดยไม่ใช้แกน Z ตามข้อกำหนด
 */
export function calculate2DAngle(a: Pt2D, b: Pt2D, c: Pt2D): number {
  const ba = { x: a.x - b.x, y: a.y - b.y };
  const bc = { x: c.x - b.x, y: c.y - b.y };
  const dot = ba.x * bc.x + ba.y * bc.y;
  const magBA = Math.hypot(ba.x, ba.y);
  const magBC = Math.hypot(bc.x, bc.y);
  const denom = magBA * magBC;
  if (denom <= 1e-7) return 0;
  const cosine = Math.max(-1.0, Math.min(1.0, dot / denom));
  return (Math.acos(cosine) * 180) / Math.PI;
}

let cachedPoseDetector: PoseLandmarker | null = null;

export async function getPoseDetector(): Promise<PoseLandmarker> {
  if (cachedPoseDetector) return cachedPoseDetector;
  const vision = await FilesetResolver.forVisionTasks(
    '/vision/wasm',
  );
  cachedPoseDetector = await PoseLandmarker.createFromOptions(vision, {
    baseOptions: {
      modelAssetPath:
        '/vision/pose_landmarker_full.task',
      delegate: 'GPU',
    },
    runningMode: 'IMAGE',
    numPoses: 1,
    minPoseDetectionConfidence: 0.45,
    minPosePresenceConfidence: 0.45,
  });
  return cachedPoseDetector;
}

export interface ImageAnalysisResult {
  success: boolean;
  reference?: CustomPoseReference;
  errorMessage?: string;
}

/**
 * วิเคราะห์ภาพตัวอย่างท่ารำของครูผ่าน MediaPipe Pose (2D Landmarks)
 * ปรับระบบพิกัดเป้าหมายให้อยู่ในโหมด Mirror Imitation (มองครูแล้วรำตามเหมือนส่องกระจก):
 * - ด้านซ้ายของภาพต้นแบบ -> เป็นเป้าหมายสำหรับ แขนซ้าย/มือซ้าย ของผู้เรียน (ปรากฏฝั่งซ้ายของจอ)
 * - ด้านขวาของภาพต้นแบบ -> เป็นเป้าหมายสำหรับ แขนขวา/มือขวา ของผู้เรียน (ปรากฏฝั่งขวาของจอ)
 */
export async function analyzeReferenceImage(
  imageElement: HTMLImageElement | ImageBitmap,
  imageId: string,
  imageUrl: string,
): Promise<ImageAnalysisResult> {
  try {
    const detector = await getPoseDetector();
    const result = detector.detect(imageElement);

    if (!result.landmarks || result.landmarks.length === 0) {
      return {
        success: false,
        errorMessage: 'ไม่พบบุคคลในภาพ กรุณาถ่ายภาพให้เห็นบุคคลชัดเจนและมีแสงสว่างเพียงพอ',
      };
    }

    const rawLandmarks = result.landmarks[0];
    if (rawLandmarks.length < 25) {
      return {
        success: false,
        errorMessage: 'ตรวจพบจุดของร่างกายน้อยเกินไป กรุณาถ่ายภาพให้อยู่ในกรอบชัดเจน',
      };
    }

    // ตรวจสอบ Upper body landmarks ที่จำเป็น
    const requiredIndices = [11, 12, 13, 14, 15, 16, 23, 24];
    for (const idx of requiredIndices) {
      const lm = rawLandmarks[idx];
      if (!lm || (lm.visibility !== undefined && lm.visibility < 0.35)) {
        const jointNames: Record<number, string> = {
          11: 'หัวไหล่ซ้าย',
          12: 'หัวไหล่ขวา',
          13: 'ข้อศอกซ้าย',
          14: 'ข้อศอกขวา',
          15: 'ข้อมือซ้าย',
          16: 'ข้อมือขวา',
          23: 'สะโพกซ้าย',
          24: 'สะโพกขวา',
        };
        return {
          success: false,
          errorMessage: `มองเห็นจุด${jointNames[idx] ?? 'ข้อต่อ'}ไม่ชัดเจน กรุณาถ่ายภาพใหม่โดยไม่ให้แขนหรือมือถูกบัง`,
        };
      }
    }

    const landmarks2D = rawLandmarks.map((lm) => ({
      x: lm.x,
      y: lm.y,
      visibility: lm.visibility,
    }));

    // ในภาพต้นแบบ:
    // - แขนที่ปรากฏทาง "ด้านซ้ายของภาพ" (x < 0.5) คือ Landmarks 12 (ไหล่), 14 (ศอก), 16 (ข้อมือ), 24 (สะโพก)
    //   -> สอดคล้องกับ "แขนซ้ายของผู้เรียน" (ปรากฏฝั่งซ้ายของจอภาพนักเรียน)
    // - แขนที่ปรากฏทาง "ด้านขวาของภาพ" (x > 0.5) คือ Landmarks 11 (ไหล่), 13 (ศอก), 15 (ข้อมือ), 23 (สะโพก)
    //   -> สอดคล้องกับ "แขนขวาของผู้เรียน" (ปรากฏฝั่งขวาของจอภาพนักเรียน)
    const photoLeft_Sh = landmarks2D[12];
    const photoLeft_El = landmarks2D[14];
    const photoLeft_Wr = landmarks2D[16];
    const photoLeft_Hp = landmarks2D[24];

    const photoRight_Sh = landmarks2D[11];
    const photoRight_El = landmarks2D[13];
    const photoRight_Wr = landmarks2D[15];
    const photoRight_Hp = landmarks2D[23];

    // คำนวณองศาเป้าหมายสำหรับผู้เรียน:
    // left_elbow / left_shoulder = มุมของแขนฝั่งซ้ายของจอ (สกัดจากด้านซ้ายของภาพต้นแบบ)
    // right_elbow / right_shoulder = มุมของแขนฝั่งขวาของจอ (สกัดจากด้านขวาของภาพต้นแบบ)
    const angles: CustomPoseAngleSet = {
      left_elbow: Math.round(calculate2DAngle(photoLeft_Sh, photoLeft_El, photoLeft_Wr) * 10) / 10,
      right_elbow: Math.round(calculate2DAngle(photoRight_Sh, photoRight_El, photoRight_Wr) * 10) / 10,
      left_shoulder: Math.round(calculate2DAngle(photoLeft_El, photoLeft_Sh, photoLeft_Hp) * 10) / 10,
      right_shoulder: Math.round(calculate2DAngle(photoRight_El, photoRight_Sh, photoRight_Hp) * 10) / 10,
      left_wrist: Math.round(calculate2DAngle(photoLeft_El, photoLeft_Wr, landmarks2D[20] ?? photoLeft_Wr) * 10) / 10,
      right_wrist: Math.round(calculate2DAngle(photoRight_El, photoRight_Wr, landmarks2D[19] ?? photoRight_Wr) * 10) / 10,
    };

    const shoulderWidth = Math.max(0.08, Math.hypot(photoRight_Sh.x - photoLeft_Sh.x, photoRight_Sh.y - photoLeft_Sh.y));
    const shoulderCenter = {
      x: (photoRight_Sh.x + photoLeft_Sh.x) / 2,
      y: (photoRight_Sh.y + photoLeft_Sh.y) / 2,
    };

    // คำนวณ Normalized Offset สำหรับตำแหน่งข้อมือ:
    // lx = ระยะกางออกของข้อมือซ้ายไปทางฝั่งซ้ายของจอ (ค่าบวก = กางออกไปทางซ้ายจอ)
    // rx = ระยะกางออกของข้อมือขวาไปทางฝั่งขวาของจอ (ค่าบวก = กางออกไปทางขวาจอ)
    const wristNorm = {
      lx: Math.round(((shoulderCenter.x - photoLeft_Wr.x) / shoulderWidth) * 1000) / 1000,
      ly: Math.round(((photoLeft_Wr.y - shoulderCenter.y) / shoulderWidth) * 1000) / 1000,
      rx: Math.round(((photoRight_Wr.x - shoulderCenter.x) / shoulderWidth) * 1000) / 1000,
      ry: Math.round(((photoRight_Wr.y - shoulderCenter.y) / shoulderWidth) * 1000) / 1000,
    };

    const reference: CustomPoseReference = {
      imageId,
      imageUrl,
      landmarks: landmarks2D,
      angles,
      wristNorm,
      shoulderWidth,
      shoulderCenter,
    };

    return {
      success: true,
      reference,
    };
  } catch (error) {
    return {
      success: false,
      errorMessage: `เกิดข้อผิดพลาดในการวิเคราะห์ภาพ: ${error instanceof Error ? error.message : 'ไม่สามารถประมวลผลได้'}`,
    };
  }
}

export interface TrainingProgressCallback {
  (epoch: number, totalEpochs: number, loss: number): void;
}

export async function processCustomPoseReferences(
  references: CustomPoseReference[],
  _toleranceDegrees = DEFAULT_ANGLE_TOLERANCE,
): Promise<CustomPoseTrainedModel> {
  if (!references || references.length === 0) {
    throw new Error('ไม่พบข้อมูล Reference สำหรับการวิเคราะห์');
  }

  // คำนวณ Mean Angles สำหรับ Geometry Fallback
  const count = references.length;
  const meanAngles: CustomPoseAngleSet = {
    left_elbow: Math.round(references.reduce((s, r) => s + r.angles.left_elbow, 0) / count),
    right_elbow: Math.round(references.reduce((s, r) => s + r.angles.right_elbow, 0) / count),
    left_shoulder: Math.round(references.reduce((s, r) => s + r.angles.left_shoulder, 0) / count),
    right_shoulder: Math.round(references.reduce((s, r) => s + r.angles.right_shoulder, 0) / count),
    left_wrist: Math.round(references.reduce((s, r) => s + r.angles.left_wrist, 0) / count),
    right_wrist: Math.round(references.reduce((s, r) => s + r.angles.right_wrist, 0) / count),
  };

  const targetAnglesList = references.map((r) => r.angles);
  const targetWristsList = references.map((r) => r.wristNorm);

  return {
    modelJson: '', // Not used anymore
    weightSpecs: [],
    weightDataBase64: '',
    inputDim: 8,
    outputDim: 8,
    featureKeys: [
      'dev_elbow_l',
      'dev_elbow_r',
      'dev_shoulder_l',
      'dev_shoulder_r',
      'dev_hand_lx',
      'dev_hand_ly',
      'dev_hand_rx',
      'dev_hand_ry',
    ],
    meanAngles,
    targetAnglesList,
    targetWristsList,
    trainedAt: Date.now(),
    trainingEpochs: 0,
    finalLoss: 0,
  };
}
