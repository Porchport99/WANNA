"""WANNA local study API. Run from the repository root with python ai/app.py."""

import json
import math
from pathlib import Path
from urllib.parse import urlparse

import numpy as np
from flask import Flask, jsonify, request

if __package__:
    from .pose_names import POSE_NAME_TO_IDX, POSE_COUNT, POSE_IDEALS
else:
    from pose_names import POSE_NAME_TO_IDX, POSE_COUNT, POSE_IDEALS

app = Flask(__name__, static_folder=None)
app.config.update(MAX_CONTENT_LENGTH=1024 * 1024, TRUSTED_HOSTS=['127.0.0.1', 'localhost'])
model = None
TEACHERS = {}
DATABASE_DIR = Path(__file__).resolve().parent / 'database'
MAX_FRAMES = 600
DANCE_START_OFFSET_SECONDS = 7.0
ANGLE_TOLERANCE_DEGREES = 8.0
MIN_FEEDBACK_DURATION_SECONDS = 0.6
ANGLE_JOINTS = [
    'left_elbow', 'right_elbow', 'left_shoulder', 'right_shoulder',
    'left_wrist', 'right_wrist', 'left_hand', 'right_hand',
    'left_hip', 'right_hip', 'left_knee', 'right_knee',
    'left_ankle', 'right_ankle',
]
UPPER_ANGLE_JOINTS = ANGLE_JOINTS[:8]
ANGLE_WEIGHTS = {
    'left_elbow': 1.0, 'right_elbow': 1.0,
    'left_shoulder': 1.0, 'right_shoulder': 1.0,
    'left_wrist': 0.78, 'right_wrist': 0.78,
    'left_hand': 0.5, 'right_hand': 0.5,
    'left_hip': 0.68, 'right_hip': 0.68,
    'left_knee': 0.62, 'right_knee': 0.62,
    'left_ankle': 0.55, 'right_ankle': 0.55,
}


def euclidean_distance(a, b):
    return float(np.linalg.norm(np.array(a, dtype=float) - np.array(b, dtype=float)))


def exact_dtw(seq_a, seq_b):
    """Small dependency-free DTW fallback for teacher matching."""
    n = len(seq_a)
    m = len(seq_b)
    cost = np.full((n + 1, m + 1), np.inf, dtype=float)
    cost[0, 0] = 0.0

    for i in range(1, n + 1):
        for j in range(1, m + 1):
            d = euclidean_distance(seq_a[i - 1], seq_b[j - 1])
            cost[i, j] = d + min(cost[i - 1, j], cost[i, j - 1], cost[i - 1, j - 1])

    path = []
    i, j = n, m
    while i > 0 and j > 0:
        path.append((i - 1, j - 1))
        choices = (cost[i - 1, j - 1], cost[i - 1, j], cost[i, j - 1])
        step = int(np.argmin(choices))
        if step == 0:
            i -= 1
            j -= 1
        elif step == 1:
            i -= 1
        else:
            j -= 1

    while i > 0:
        path.append((i - 1, 0))
        i -= 1
    while j > 0:
        path.append((0, j - 1))
        j -= 1

    path.reverse()
    return float(cost[n, m]), path


def dtw_distance_path(seq_a, seq_b):
    # Use a single reproducible implementation for the public example.
    return exact_dtw(seq_a, seq_b)


def trim_to_dance_section(frames):
    trimmed = [
        frame for frame in frames
        if float(frame.get('timestamp', 0.0)) >= DANCE_START_OFFSET_SECONDS
    ]
    return trimmed or frames


def set_compatible_model(candidate):
    """An explicit opt-in for a trusted, externally prepared adapter.

    The two recovered competition files have a different feature contract.
    Never deserialize local model files on startup or guess that conversion.
    """
    global model
    width = POSE_COUNT + 2 + 33 * 2 + 2 * 21 * 3
    if candidate.input_shape != (None, width) or candidate.output_shape != (None, 8):
        raise ValueError('Expected one 202-value input and one 8-value output.')
    model = candidate


def number(value, low, high):
    if type(value) not in (int, float) or not low <= value <= high:
        raise ValueError('Invalid or out-of-range measurement')
    return float(value)


def landmarks(raw, stride, count):
    if raw == []:
        return []
    if not isinstance(raw, list):
        raise ValueError('Expected a list')
    if len(raw) == stride * count:
        raw = [raw[i:i + stride] for i in range(0, len(raw), stride)]
    if len(raw) != count or any(not isinstance(p, list) or len(p) != stride for p in raw):
        raise ValueError('Invalid point count')
    return [[number(v, -10, 10) for v in p] for p in raw]


def checked_frames(frames, joints):
    if not isinstance(frames, list) or not 1 <= len(frames) <= MAX_FRAMES:
        raise ValueError('Invalid frame count')
    previous = -1
    for frame in frames:
        if not isinstance(frame, dict) or not set(frame) <= {'timestamp', *ANGLE_JOINTS}:
            raise ValueError('Unexpected frame field')
        current = number(frame.get('timestamp'), 0, 3600)
        if current <= previous:
            raise ValueError('Expected increasing timestamps')
        previous = current
        for key in set(joints) | (set(frame) - {'timestamp'}):
            number(frame.get(key), 0, 180)
    return frames


@app.before_request
def local_json_only():
    if request.method == 'POST':
        origin = request.headers.get('Origin')
        if origin:
            try:
                parsed = urlparse(origin)
                local = parsed.scheme in ('http', 'https') and parsed.hostname in ('localhost', '127.0.0.1')
            except ValueError:
                local = False
            if not local:
                return jsonify(error='Local requests only'), 403
        if not request.is_json:
            return jsonify(error='Expected application/json'), 415
        try:
            data = request.get_json(silent=True)
        except (ValueError, RecursionError):
            data = None
        if not isinstance(data, dict):
            return jsonify(error='Expected a JSON object'), 400


@app.after_request
def no_cache(response):
    response.headers['Cache-Control'] = 'no-store'
    return response


def preload_teachers():
    """Use only locally supplied, permission-cleared reference angles."""
    TEACHERS.clear()
    for i in range(1, 5):
        path = DATABASE_DIR / f'teacher_{i}.json'
        if path.is_file():
            frames = checked_frames(json.loads(path.read_text('utf-8')), ANGLE_JOINTS)
            TEACHERS[i] = trim_to_dance_section(frames)


def build_input_vector(pose_idx, elbow_r, elbow_l, pose_lms, lh, rh):
    one_hot = [1.0 if i == pose_idx else 0.0 for i in range(POSE_COUNT)]

    p_flat = []
    for i in range(33):
        lm = pose_lms[i] if i < len(pose_lms) else [0.0, 0.0]
        p_flat.extend([lm[0], lm[1]])

    def h_flat(hand):
        arr = []
        for i in range(21):
            lm = hand[i] if i < len(hand) else [0.0, 0.0, 0.0]
            arr.extend([lm[0], lm[1], lm[2]])
        return arr

    return one_hot + [elbow_r, elbow_l] + p_flat + h_flat(lh) + h_flat(rh)


def geometry_fallback(pose_idx, elbow_r, elbow_l, pose_lms, pinch_r=0, pinch_l=0):
    ideal = POSE_IDEALS[pose_idx]
    rw = pose_lms[16] if len(pose_lms) > 16 else [0.5, 0.5]
    lw = pose_lms[15] if len(pose_lms) > 15 else [0.5, 0.5]
    return {
        'fix_elbow_r': round(135.0 - elbow_r, 1),
        'fix_elbow_l': round(135.0 - elbow_l, 1),
        'fix_hand_rx': round(ideal['rx'] - rw[0], 3),
        'fix_hand_ry': round(ideal['ry'] - rw[1], 3),
        'fix_hand_lx': round(ideal['lx'] - lw[0], 3),
        'fix_hand_ly': round(ideal['ly'] - lw[1], 3),
        'fix_pinch_r': round(-pinch_r, 1),
        'fix_pinch_l': round(-pinch_l, 1),
        'mode': 'geometry',
    }


@app.route('/health', methods=['GET'])
def health():
    return jsonify({
        'status': 'ok',
        'model_ready': model is not None,
        'teachers_ready': list(TEACHERS.keys()),
        'poses': list(POSE_NAME_TO_IDX.keys()),
    })


@app.route('/predict', methods=['POST'])
def predict():
    try:
        data = request.get_json()

        allowed = {'pose_name', 'angle_elbow_r', 'angle_elbow_l', 'pinch_r', 'pinch_l',
                   'pose_landmarks', 'left_hand_landmarks', 'right_hand_landmarks'}
        if set(data) - allowed:
            return jsonify(error='Unexpected field'), 400
        pose_name = str(data.get('pose_name', '')).lower().strip()
        pose_idx = POSE_NAME_TO_IDX.get(pose_name)
        if pose_idx is None:
            return jsonify(error='Unknown pose'), 400
        elbow_r = number(data.get('angle_elbow_r'), 0, 180)
        elbow_l = number(data.get('angle_elbow_l'), 0, 180)
        pinch_r = number(data.get('pinch_r', 0), -1000, 1000)
        pinch_l = number(data.get('pinch_l', 0), -1000, 1000)
        pose_lms = landmarks(data.get('pose_landmarks'), 2, 33)
        if not pose_lms:
            return jsonify(error='Body landmarks required'), 400
        lh = landmarks(data.get('left_hand_landmarks', []), 3, 21)
        rh = landmarks(data.get('right_hand_landmarks', []), 3, 21)

        if model is None:
            return jsonify(geometry_fallback(pose_idx, elbow_r, elbow_l, pose_lms, pinch_r, pinch_l))

        vec = build_input_vector(pose_idx, elbow_r, elbow_l, pose_lms, lh, rh)
        values = np.asarray(model.predict(np.asarray([vec], dtype=np.float32), verbose=0))
        if values.shape != (1, 8) or not np.isfinite(values).all():
            return jsonify(error='Invalid adapter response'), 503
        pred = values[0]
        return jsonify({
            'fix_elbow_r': round(float(pred[0]), 1),
            'fix_elbow_l': round(float(pred[1]), 1),
            'fix_hand_rx': round(float(pred[2]), 3),
            'fix_hand_ry': round(float(pred[3]), 3),
            'fix_hand_lx': round(float(pred[4]), 3),
            'fix_hand_ly': round(float(pred[5]), 3),
            'fix_pinch_r': round(float(pred[6]), 1),
            'fix_pinch_l': round(float(pred[7]), 1),
            'mode': 'ai',
            'pose_name': pose_name,
        })

    except (ValueError, TypeError, KeyError, OverflowError):
        return jsonify(error='Invalid measurements'), 400
    except Exception:
        return jsonify(error='Processing unavailable'), 503


@app.route('/evaluate', methods=['POST'])
def evaluate():
    try:
        data = request.get_json()
        if set(data) - {'student_angles', 'tracking_mode'}:
            return jsonify(error='Unexpected field'), 400
        tracking_mode = data.get('tracking_mode', 'full')
        if tracking_mode not in ('upper', 'full'):
            return jsonify(error='Unknown tracking mode'), 400
        active_joints = UPPER_ANGLE_JOINTS if tracking_mode == 'upper' else ANGLE_JOINTS
        student_angles = checked_frames(data.get('student_angles'), active_joints)
        if not TEACHERS:
            return jsonify(error='No local reference sequences'), 503

        # Extract sequence from student data
        student_times = [float(f.get('timestamp', 0.0)) for f in student_angles]
        student_seq = [
            [float(frame.get(joint, 90.0)) for joint in active_joints]
            for frame in student_angles
        ]

        best_teacher_idx = -1
        best_distance = float('inf')
        best_path = None
        best_teacher_seq = None
        best_teacher_frames = None

        # Compare with each teacher to find the minimum DTW distance style
        for idx, teacher_frames in TEACHERS.items():
            teacher_seq = [
                [float(frame[joint]) for joint in active_joints]
                for frame in teacher_frames
            ]

            # DTW alignment
            distance, path = dtw_distance_path(student_seq, teacher_seq)

            normalized_distance = distance / max(1, len(path))
            if normalized_distance < best_distance:
                best_distance = normalized_distance
                best_teacher_idx = idx
                best_path = path
                best_teacher_seq = teacher_seq
                best_teacher_frames = teacher_frames

        if best_teacher_idx == -1:
            return jsonify({'error': 'Failed to align pose sequence'}), 500

        # Calculate frame-by-frame error and scores
        # best_path is a list of tuples (student_idx, teacher_idx)
        frame_scores = []
        total_joint_weight = sum(ANGLE_WEIGHTS[joint] for joint in active_joints)
        i_to_j = {}
        for i, j in best_path:
            if i not in i_to_j:
                i_to_j[i] = j

        for i in range(len(student_seq)):
            if i not in i_to_j:
                continue
            j = i_to_j[i]

            s_angles = student_seq[i]
            t_angles = best_teacher_seq[j]

            # Sum only the error outside the accepted ±8 degree tolerance per joint.
            err = sum(
                max(0.0, abs(s_angles[k] - t_angles[k]) - ANGLE_TOLERANCE_DEGREES)
                * ANGLE_WEIGHTS[active_joints[k]]
                for k in range(len(active_joints))
            ) / total_joint_weight

            # Perfect if every tracked joint is within tolerance; deduct from real excess error only.
            f_score = 100.0 * math.exp(-err / 22.0)
            frame_scores.append(f_score)

        final_score = int(round(np.mean(frame_scores))) if frame_scores else 0

        # Actionable feedback logic
        feedback_items = []
        joints = active_joints

        def add_feedback_segment(joint, joint_idx, start_idx, end_idx, error_sign):
            if end_idx < start_idx:
                return

            duration = student_times[end_idx] - student_times[start_idx]
            if duration < MIN_FEEDBACK_DURATION_SECONDS:
                return

            valid_indices = [idx for idx in range(start_idx, end_idx + 1) if idx in i_to_j]
            if not valid_indices:
                return

            sample_idx = max(
                valid_indices,
                key=lambda idx: abs(student_seq[idx][joint_idx] - best_teacher_seq[i_to_j[idx]][joint_idx])
            )
            teacher_idx = i_to_j[sample_idx]
            student_angle = float(student_seq[sample_idx][joint_idx])
            teacher_angle = float(best_teacher_seq[teacher_idx][joint_idx])
            angle_diff = student_angle - teacher_angle
            teacher_time = float(best_teacher_frames[teacher_idx].get('timestamp', student_times[sample_idx]))

            feedback_items.append({
                "joint": joint,
                "start_time": student_times[start_idx],
                "end_time": student_times[end_idx],
                "student_time": student_times[sample_idx],
                "teacher_time": teacher_time,
                "student_frame_index": sample_idx,
                "teacher_frame_index": teacher_idx,
                "student_angle": student_angle,
                "teacher_angle": teacher_angle,
                "angle_diff": angle_diff,
                "max_error": abs(angle_diff),
                "error_sign": error_sign
            })

        for joint_idx, joint in enumerate(joints):
            in_error = False
            error_start_idx = 0
            error_sign = 0

            for i in range(len(student_seq)):
                if i not in i_to_j:
                    continue
                j = i_to_j[i]
                diff = student_seq[i][joint_idx] - best_teacher_seq[j][joint_idx]

                # Differences within ±8 degrees are accepted and not counted as wrong.
                if abs(diff) > ANGLE_TOLERANCE_DEGREES:
                    current_sign = 1 if diff > 0 else -1
                    if not in_error:
                        in_error = True
                        error_start_idx = i
                        error_sign = current_sign
                    elif current_sign != error_sign:
                        add_feedback_segment(joint, joint_idx, error_start_idx, i - 1, error_sign)
                        error_start_idx = i
                        error_sign = current_sign
                else:
                    if in_error:
                        add_feedback_segment(joint, joint_idx, error_start_idx, i - 1, error_sign)
                        in_error = False

            if in_error:
                add_feedback_segment(joint, joint_idx, error_start_idx, len(student_seq) - 1, error_sign)

        feedback_items = sorted(
            feedback_items,
            key=lambda item: item["max_error"] * ANGLE_WEIGHTS[item["joint"]],
            reverse=True,
        )[:8]
        feedback_items.sort(key=lambda item: (item["start_time"], -item["max_error"]))

        # Format human-friendly feedback messages
        def get_feedback_message(joint, sign, t_start, t_end):
            m_start, s_start = int(t_start // 60), int(t_start % 60)
            m_end, s_end = int(t_end // 60), int(t_end % 60)
            time_range = f"{m_start}:{s_start:02d} - {m_end}:{s_end:02d}"

            if joint == 'right_shoulder':
                if sign < 0:
                    return f"ช่วงเวลา {time_range} (ท่อนแขนขวา) แขนขวาตกเกินไปเล็กน้อย ยกศอกและเปิดไหล่ขึ้นอีกนิดจะสวยงามมากค่ะ"
                else:
                    return f"ช่วงเวลา {time_range} (ท่อนแขนขวา) ยกแขนขวาสูงเกินไปเล็กน้อย ลดไหล่ลงและประคองวงให้อยู่ในระดับที่เหมาะสมค่ะ"
            elif joint == 'left_shoulder':
                if sign < 0:
                    return f"ช่วงเวลา {time_range} (ท่อนแขนซ้าย) แขนซ้ายตกเกินไปเล็กน้อย ยกศอกและเปิดไหล่ขึ้นอีกนิดจะสวยงามมากค่ะ"
                else:
                    return f"ช่วงเวลา {time_range} (ท่อนแขนซ้าย) ยกแขนซ้ายสูงเกินไปเล็กน้อย ลดไหล่ลงและประคองวงให้อยู่ในระดับที่เหมาะสมค่ะ"
            elif joint == 'right_elbow':
                if sign < 0:
                    return f"ช่วงเวลา {time_range} (ข้อศอกขวา) ข้อศอกขวาหุบเข้าหาตัวมากเกินไป ยืดศอกออกให้แขนโค้งเป็นวงสวยงามค่ะ"
                else:
                    return f"ช่วงเวลา {time_range} (ข้อศอกขวา) ข้อศอกขวาตึงเกินไป งอข้อศอกลงเล็กน้อยเพื่อให้แขนโค้งเป็นวงสวยงามค่ะ"
            elif joint == 'left_elbow':
                if sign < 0:
                    return f"ช่วงเวลา {time_range} (ข้อศอกซ้าย) ข้อศอกซ้ายหุบเข้าหาตัวมากเกินไป ยืดศอกออกให้แขนโค้งเป็นวงสวยงามค่ะ"
                else:
                    return f"ช่วงเวลา {time_range} (ข้อศอกซ้าย) ข้อศอกซ้ายตึงเกินไป งอข้อศอกลงเล็กน้อยเพื่อให้แขนโค้งเป็นวงสวยงามค่ะ"
            return f"ช่วงเวลา {time_range} ท่ารำบริเวณ {joint} เพี้ยนไปเล็กน้อย"

        final_feedbacks = []
        for item in feedback_items:
            final_feedbacks.append({
                "joint": item["joint"],
                "startTime": round(item["start_time"], 2),
                "endTime": round(item["end_time"], 2),
                "studentTime": round(item["student_time"], 2),
                "teacherTime": round(item["teacher_time"], 2),
                "studentFrameIndex": int(item["student_frame_index"]),
                "teacherFrameIndex": int(item["teacher_frame_index"]),
                "studentAngle": round(item["student_angle"], 1),
                "teacherAngle": round(item["teacher_angle"], 1),
                "angleDiff": round(item["angle_diff"], 1),
                "maxError": round(item["max_error"], 1),
                "message": get_feedback_message(item["joint"], item["error_sign"], item["start_time"], item["end_time"])
            })

        style_names = {
            1: "เน้นรำจังหวะกระชับ (แบบที่ 1)",
            2: "เน้นรำช้า อ่อนช้อย (แบบที่ 2)",
            3: "เน้นความถูกต้องของรูปทรง (แบบที่ 3)",
            4: "เน้นจังหวะสม่ำเสมอ (แบบที่ 4)"
        }

        return jsonify({
            'score': final_score,
            'matched_teacher_idx': best_teacher_idx,
            'matched_style_name': style_names.get(best_teacher_idx, f"สไตล์ครูท่านที่ {best_teacher_idx}"),
            'analysis_tolerance_degrees': ANGLE_TOLERANCE_DEGREES,
            'tracking_mode': tracking_mode,
            'feedbacks': final_feedbacks
        })

    except (ValueError, TypeError, KeyError, OverflowError):
        return jsonify(error='Invalid measurements'), 400
    except Exception:
        return jsonify(error='Processing unavailable'), 503


if __name__ == '__main__':
    preload_teachers()
    app.run(host='127.0.0.1', port=5000, debug=False, threaded=False)
