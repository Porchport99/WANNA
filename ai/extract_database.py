import json
import os
import sys
from pathlib import Path

import cv2
import mediapipe as mp
import numpy as np
from mediapipe.tasks import python
from mediapipe.tasks.python import vision


if sys.stdout.encoding != "utf-8":
    try:
        sys.stdout.reconfigure(encoding="utf-8")
    except Exception:
        pass


PROJECT_DIR = Path(__file__).resolve().parent.parent
VIDEO_DIR = PROJECT_DIR / "videodatabase"
AI_OUTPUT_DIR = PROJECT_DIR / "ai" / "database"
MODEL_PATH = Path(__file__).resolve().parent / "pose_landmarker.task"
DANCE_START_OFFSET_SECONDS = 7.0
TARGET_FPS = float(os.environ.get("WANNA_EXTRACT_FPS", "10"))
TEACHER_INDEXES = [
    int(value)
    for value in os.environ.get("WANNA_TEACHER_INDEXES", "1,2,3,4").split(",")
    if value.strip()
]

ANGLE_TRIPLETS = {
    "left_elbow": (11, 13, 15),
    "right_elbow": (12, 14, 16),
    "left_shoulder": (13, 11, 23),
    "right_shoulder": (14, 12, 24),
    "left_wrist": (13, 15, 19),
    "right_wrist": (14, 16, 20),
    "left_hand": (21, 15, 17),
    "right_hand": (22, 16, 18),
    "left_hip": (11, 23, 25),
    "right_hip": (12, 24, 26),
    "left_knee": (23, 25, 27),
    "right_knee": (24, 26, 28),
    "left_ankle": (25, 27, 31),
    "right_ankle": (26, 28, 32),
}


def calculate_angle(p1, p2, p3):
    a = np.array([p1.x, p1.y, p1.z], dtype=np.float64)
    b = np.array([p2.x, p2.y, p2.z], dtype=np.float64)
    c = np.array([p3.x, p3.y, p3.z], dtype=np.float64)
    ba = a - b
    bc = c - b
    denominator = np.linalg.norm(ba) * np.linalg.norm(bc)
    if denominator <= 1e-8:
        return 0.0
    cosine = np.dot(ba, bc) / denominator
    return float(np.degrees(np.arccos(np.clip(cosine, -1.0, 1.0))))


def is_reliable_full_body_pose(landmarks):
    if not landmarks or len(landmarks) < 33:
        return False

    upper_indices = (11, 12, 13, 14, 15, 16, 23, 24)
    lower_indices = (25, 26, 27, 28)

    def in_frame(landmark):
        return -0.06 <= landmark.x <= 1.06 and -0.06 <= landmark.y <= 1.06

    upper_visible = sum(
        1 for index in upper_indices
        if in_frame(landmarks[index]) and (landmarks[index].visibility or 0.0) >= 0.5
    )
    lower_visible = sum(
        1 for index in lower_indices
        if in_frame(landmarks[index]) and (landmarks[index].visibility or 0.0) >= 0.3
    )
    shoulder_span = np.hypot(
        landmarks[11].x - landmarks[12].x,
        landmarks[11].y - landmarks[12].y,
    )
    shoulder_mid_y = (landmarks[11].y + landmarks[12].y) / 2.0
    hip_mid_y = (landmarks[23].y + landmarks[24].y) / 2.0
    torso_height = abs(hip_mid_y - shoulder_mid_y)
    return upper_visible >= 7 and lower_visible >= 2 and shoulder_span >= 0.075 and torso_height >= 0.08


def frame_angles(world_landmarks, timestamp):
    result = {"timestamp": round(timestamp, 3)}
    for name, (a, b, c) in ANGLE_TRIPLETS.items():
        result[name] = round(calculate_angle(world_landmarks[a], world_landmarks[b], world_landmarks[c]), 1)
    return result


def process_video(detector, video_path):
    capture = cv2.VideoCapture(str(video_path))
    if not capture.isOpened():
        raise RuntimeError(f"Cannot open {video_path}")

    fps = capture.get(cv2.CAP_PROP_FPS)
    if not fps or fps <= 0:
        fps = 60.0
    frame_step = max(1, int(round(fps / TARGET_FPS)))
    frames_data = []
    frame_index = 0

    try:
        while capture.grab():
            if frame_index % frame_step != 0:
                frame_index += 1
                continue

            ok, frame = capture.retrieve()
            if not ok:
                frame_index += 1
                continue

            video_timestamp = frame_index / fps
            timestamp = video_timestamp + DANCE_START_OFFSET_SECONDS
            height, width = frame.shape[:2]
            if height > 720:
                resized_width = max(1, int(round(width * (720 / height))))
                frame = cv2.resize(frame, (resized_width, 720), interpolation=cv2.INTER_AREA)

            rgb_frame = cv2.cvtColor(frame, cv2.COLOR_BGR2RGB)
            mp_image = mp.Image(image_format=mp.ImageFormat.SRGB, data=rgb_frame)
            detection = detector.detect(mp_image)
            pose = detection.pose_landmarks[0] if detection.pose_landmarks else None
            world = detection.pose_world_landmarks[0] if detection.pose_world_landmarks else None

            if pose and world and is_reliable_full_body_pose(pose):
                frames_data.append(frame_angles(world, timestamp))
            elif frames_data and timestamp - frames_data[-1]["timestamp"] <= 0.65:
                duplicate = dict(frames_data[-1])
                duplicate["timestamp"] = round(timestamp, 3)
                frames_data.append(duplicate)

            if frame_index % max(frame_step, int(fps * 5)) == 0:
                print(f"  {video_path.name}: {timestamp:5.1f}s, reliable frames={len(frames_data)}", flush=True)
            frame_index += 1
    finally:
        capture.release()

    return frames_data


def main():
    if not MODEL_PATH.exists():
        raise FileNotFoundError(f"Pose model not found: {MODEL_PATH}")

    AI_OUTPUT_DIR.mkdir(parents=True, exist_ok=True)
    with MODEL_PATH.open("rb") as model_file:
        model_bytes = model_file.read()
    base_options = python.BaseOptions(model_asset_buffer=model_bytes)
    options = vision.PoseLandmarkerOptions(
        base_options=base_options,
        running_mode=vision.RunningMode.IMAGE,
        num_poses=1,
        min_pose_detection_confidence=0.45,
        min_pose_presence_confidence=0.45,
    )

    with vision.PoseLandmarker.create_from_options(options) as detector:
        for index in TEACHER_INDEXES:
            video_path = VIDEO_DIR / f"wannadata{index}.mp4"
            print(f"Processing {video_path.name}...", flush=True)
            frames = process_video(detector, video_path)
            minimum_frames = max(40, int((45 * TARGET_FPS) * 0.55))
            if len(frames) < minimum_frames:
                raise RuntimeError(f"Too few reliable frames from {video_path.name}: {len(frames)}")

            output_path = AI_OUTPUT_DIR / f"teacher_{index}.json"
            with output_path.open("x", encoding="utf-8") as output_file:
                json.dump(frames, output_file, ensure_ascii=False, indent=2)
            print(f"Saved teacher_{index}.json with {len(frames)} frames", flush=True)


if __name__ == "__main__":
    os.environ.setdefault("TF_CPP_MIN_LOG_LEVEL", "2")
    main()
