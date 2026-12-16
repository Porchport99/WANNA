"""Synthetic fixtures test transformations, not real motion quality."""
import unittest

from research.augment import augment, synthetic_example


class AugmentationTests(unittest.TestCase):
    def test_shapes_and_seed(self):
        sample = synthetic_example()
        sample["filename"] = "omit"
        sample["angle_knee_l"] = 90
        result = augment(sample, seed=1)
        self.assertEqual(result.shape, (700, 138))
        self.assertNotIn("filename", result)
        self.assertNotIn("angle_knee_l", result)
        self.assertTrue(result.equals(augment(sample, seed=1)))
        self.assertTrue(result.n_errors.between(0, 6).all())
        self.assertTrue((result.iloc[:350].fix_pinch_r == 0).all())
        self.assertTrue((result.iloc[350:].fix_pinch_r < 0).any())

    def test_inverse_targets(self):
        a = augment(synthetic_example(), seed=5, variations=30)
        self.assertTrue((a.angle_elbow_r - 135 + a.fix_elbow_r).abs().le(0.051).all())
        self.assertTrue(((a.lh_0_y - 0.5) * 100 + a.fix_hand_ly).abs().le(0.051).all())
        self.assertTrue(((a.rh_4_x - a.rh_8_x) * 50 + a.fix_pinch_r).abs().le(0.051).all())

    def test_ambiguous_input(self):
        sample = synthetic_example()
        with self.assertRaises(ValueError):
            augment(sample.drop(columns=["angle_elbow_l"]))
        with self.assertRaises(ValueError):
            augment(sample.assign(target_pose="unknown"))
        with self.assertRaises(ValueError):
            augment(sample.assign(angle_elbow_l=float("nan")))


if __name__ == "__main__":
    unittest.main()
