"""Endpoint and math regressions. No camera, accounts, models or recordings."""
import unittest
from unittest.mock import Mock, patch

import numpy as np

from ai import app as api


def measurements():
    return dict(pose_name="upwong", angle_elbow_r=110, angle_elbow_l=140,
                pose_landmarks=[0.5] * 66, right_hand_landmarks=[0.4] * 63)


def series(angle=90, joints=api.ANGLE_JOINTS):
    return [dict.fromkeys(joints, angle) | {"timestamp": 7 + i / 10} for i in range(20)]


class LocalTests(unittest.TestCase):
    def setUp(self):
        self.client = api.app.test_client()
        self.enterContext(patch.object(api, "model", None))
        self.enterContext(patch.dict(api.TEACHERS, clear=True))

    def test_no_model_or_private_data_required(self):
        response = self.client.get("/health")
        self.assertEqual(response.status_code, 200)
        self.assertEqual(response.headers["Cache-Control"], "no-store")
        self.assertFalse(response.json["model_ready"])
        self.assertEqual(response.json["teachers_ready"], [])
        self.assertEqual(len(response.json["poses"]), 8)
        self.assertEqual(self.client.post("/evaluate", json={"student_angles": series()}).status_code, 503)

    def test_geometry_units_and_packing(self):
        data = measurements()
        answer = self.client.post("/predict", json=data)
        self.assertEqual(answer.status_code, 200)
        self.assertEqual(answer.json["mode"], "geometry")
        self.assertEqual(answer.json["fix_elbow_r"], 25)
        self.assertEqual(answer.json["fix_elbow_l"], -5)
        self.assertAlmostEqual(answer.json["fix_hand_rx"], -0.22)
        data["pose_landmarks"] = [[0.5, 0.5]] * 33
        self.assertEqual(self.client.post("/predict", json=data).json, answer.json)
        for name in api.POSE_NAME_TO_IDX:
            self.assertEqual(self.client.post("/predict", json=data | {"pose_name": name}).status_code, 200)

    def test_explicit_adapter_only(self):
        dual = Mock(input_shape=[(None, 29), (None, 129)], output_shape=(None, 8))
        with self.assertRaises(ValueError):
            api.set_compatible_model(dual)
        model = Mock(input_shape=(None, 202), output_shape=(None, 8))
        model.predict.return_value = np.zeros((1, 8))
        api.set_compatible_model(model)
        response = self.client.post("/predict", json=measurements())
        self.assertEqual(response.json["mode"], "ai")
        row = model.predict.call_args.args[0]
        self.assertEqual(row.shape, (1, 202))
        np.testing.assert_allclose(row[0, :10], [1] + [0] * 7 + [110, 140])
        np.testing.assert_allclose(row[0, 76:139], np.zeros(63))
        np.testing.assert_allclose(row[0, 139:], [0.4] * 63)
        for invalid in [np.zeros((1, 7)), np.full((1, 8), np.nan)]:
            model.predict.return_value = invalid
            self.assertEqual(self.client.post("/predict", json=measurements()).status_code, 503)

    def test_reject_malformed_or_excess_data(self):
        for change in [{"angle_elbow_r": bad} for bad in [None, True, "10", -1, 181, float("nan")]] + [
            {"photo": "synthetic"}, {"pose_name": "invalid"}, {"pose_landmarks": [0] * 65},
            {"pose_landmarks": []}, {"left_hand_landmarks": [[0, 1]] * 21}, {"pinch_r": float("inf")},
        ]:
            with self.subTest(change=change):
                self.assertEqual(self.client.post("/predict", json=measurements() | change).status_code, 400)
        self.assertEqual(self.client.post("/predict", data="x").status_code, 415)
        self.assertEqual(self.client.post("/predict", json=[1]).status_code, 400)
        self.assertEqual(self.client.post("/predict", json={"extra": "x" * 1048576}).status_code, 413)

    def test_local_only_and_no_cors(self):
        for origin in ["https://example.invalid", "null", "https://["]:
            reply = self.client.post("/predict", json=measurements(), headers={"Origin": origin})
            self.assertEqual(reply.status_code, 403)
            self.assertNotIn("Access-Control-Allow-Origin", reply.headers)
        self.assertEqual(self.client.get("/health", headers={"Host": "invalid.test"}).status_code, 400)
        self.assertEqual(self.client.post("/predict", json=measurements(),
                                          headers={"Origin": "http://127.0.0.1:5173"}).status_code, 200)

    def test_exact_dtw_and_reference_selection(self):
        distance, path = api.exact_dtw([[0], [5], [10]], [[0], [5], [5], [10]])
        self.assertEqual(distance, 0)
        self.assertEqual(path[0], (0, 0))
        self.assertEqual(path[-1], (2, 3))
        api.TEACHERS.update({1: series(30), 2: series()})
        matched = self.client.post("/evaluate", json={"student_angles": series()}).json
        self.assertEqual(matched["matched_teacher_idx"], 2)
        self.assertEqual(matched["score"], 100)
        self.assertFalse(matched["feedbacks"])
        changed = self.client.post("/evaluate", json={
            "student_angles": series(120, api.UPPER_ANGLE_JOINTS), "tracking_mode": "upper",
        }).json
        self.assertLess(changed["score"], matched["score"])
        self.assertTrue(changed["feedbacks"])

    def test_invalid_angles_and_timestamps(self):
        valid = series()
        for data in [[], valid[::-1], [valid[0]] * 2, valid * 31, series(181), series(-1),
                     [valid[0] | {"email": "x"}], series(90, api.UPPER_ANGLE_JOINTS)]:
            self.assertEqual(self.client.post("/evaluate", json={"student_angles": data}).status_code, 400)
        self.assertEqual(self.client.post("/evaluate", json={
            "student_angles": valid, "tracking_mode": "unknown"
        }).status_code, 400)


if __name__ == "__main__":
    unittest.main()
