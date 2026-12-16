"""ชื่อ pose สำหรับเรียกโมเดล — ต้องตรงกับ src/utils/poseModelNames.ts"""

POSE_NAME_TO_IDX = {
    'upwong': 0,
    'middlewong': 1,
    'bottomwong': 2,
    'jibup': 3,
    'jibdown': 4,
    'jibside': 5,
    'jibface': 6,
    'jibback': 7,
}

POSE_COUNT = len(POSE_NAME_TO_IDX)

# Geometry fallback ideals (normalized) เมื่อโมเดลไม่พร้อม
POSE_IDEALS = [
    {'rx': 0.28, 'ry': 0.26, 'lx': 0.72, 'ly': 0.26},  # upwong
    {'rx': 0.28, 'ry': 0.45, 'lx': 0.72, 'ly': 0.45},  # middlewong
    {'rx': 0.40, 'ry': 0.75, 'lx': 0.60, 'ly': 0.75},  # bottomwong
    {'rx': 0.22, 'ry': 0.38, 'lx': 0.78, 'ly': 0.38},  # jibup
    {'rx': 0.35, 'ry': 0.55, 'lx': 0.65, 'ly': 0.55},  # jibdown
    {'rx': 0.12, 'ry': 0.40, 'lx': 0.88, 'ly': 0.40},  # jibside
    {'rx': 0.42, 'ry': 0.22, 'lx': 0.58, 'ly': 0.22},  # jibface
    {'rx': 0.46, 'ry': 0.62, 'lx': 0.54, 'ly': 0.62},  # jibback
]
