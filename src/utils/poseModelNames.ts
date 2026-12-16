/** ชื่อ pose ที่ใช้เรียกโมเดล AI (ต้องตรงกับ ai/app.py) */

export const POSE_MODEL_NAMES = {
  upwong: 'upwong',
  middlewong: 'middlewong',
  bottomwong: 'bottomwong',
  jibup: 'jibup',
  jibdown: 'jibdown',
  jibside: 'jibside',
  jibface: 'jibface',
  jibback: 'jibback',
} as const;

export type PoseModelName = typeof POSE_MODEL_NAMES[keyof typeof POSE_MODEL_NAMES];

const WONG_MODEL_BY_POSE = ['upwong', 'middlewong', 'bottomwong'] as const;
const JIB_MODEL_BY_POSE = ['jibup', 'jibface', 'jibside', 'jibdown', 'jibback'] as const;

export function getPoseModelName(
  practiceMode: 'wong' | 'jib',
  targetPose: number,
): PoseModelName {
  if (practiceMode === 'wong') {
    return WONG_MODEL_BY_POSE[targetPose] ?? 'upwong';
  }
  return JIB_MODEL_BY_POSE[targetPose] ?? 'jibup';
}
