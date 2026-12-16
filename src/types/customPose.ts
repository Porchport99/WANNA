/**
 * Type definitions for Custom Poses created by teachers in WANNA.
 */

export interface CustomPoseAngleSet {
  left_elbow: number;
  right_elbow: number;
  left_shoulder: number;
  right_shoulder: number;
  left_wrist: number;
  right_wrist: number;
}

export interface CustomPoseReference {
  imageId: string;
  imageUrl: string;
  landmarks: Array<{ x: number; y: number; visibility?: number }>;
  angles: CustomPoseAngleSet;
  wristNorm: {
    rx: number;
    ry: number;
    lx: number;
    ly: number;
  };
  shoulderWidth: number;
  shoulderCenter: { x: number; y: number };
}

export interface CustomPoseTrainedModel {
  modelJson?: string;
  weightSpecs?: any[];
  weightDataBase64?: string;
  inputDim: number;
  outputDim: number;
  featureKeys: string[];
  meanAngles: CustomPoseAngleSet;
  targetAnglesList: CustomPoseAngleSet[];
  targetWristsList: Array<{ rx: number; ry: number; lx: number; ly: number }>;
  trainedAt: number;
  trainingEpochs: number;
  finalLoss: number;
}

export interface CustomPose {
  id: string;
  teacherUid: string;
  teacherEmail: string;
  name: string;
  description: string;
  images: string[]; // 1 to 10 image DataURLs / URLs
  /** มือด้านซ้ายของภาพถ่ายของครู: true = จีบ, false = ไม่จีบ (แบมือ) */
  leftHandJeeb: boolean;
  /** มือด้านขวาของภาพถ่ายของครู: true = จีบ, false = ไม่จีบ (แบมือ) */
  rightHandJeeb: boolean;
  references: CustomPoseReference[];
  trainedModel?: CustomPoseTrainedModel;
  toleranceDegrees: number; // Default: 8 degrees
  coverImageIndex?: number;
  assignedClassroomCodes: string[];
  createdAt: number;
  updatedAt: number;
}

export interface CustomPoseFeedback {
  fix_elbow_r: number;
  fix_elbow_l: number;
  fix_shoulder_r: number;
  fix_shoulder_l: number;
  fix_hand_rx: number;
  fix_hand_ry: number;
  fix_hand_lx: number;
  fix_hand_ly: number;
  fingers_ok_r: boolean;
  fingers_ok_l: boolean;
  isPerfect: boolean;
  closestReferenceIndex: number;
  mode: 'ai' | 'geometry';
}
