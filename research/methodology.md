# Methods and evidence

**WANNA: Thai Dance Learning Media Using Motion Detection Technology**

ณัฐภัทร ขันแก้วน่าน · ชิษณุพงศ์ โรจนเสาวภาคย์ · ธีทัต ธรรมาธิติกุล

The Prince Royal’s College, Chiang Mai, Thailand · NSC 2026 · 28P22N00592

The team built WANNA for Thai classical dance learners, particularly those aged 13 and over who want to rehearse between classes. A video can demonstrate the shape of a gesture but cannot respond when the learner moves a wrist. WANNA explores whether a camera and immediate visual cues can help the learner decide what to try next.

## Learning design

The competition design combined a pre-test, short demonstrations and stories, interactive exercises, camera practice and a post-test. Its three modules cover **ตั้งวง** (Tang Wong, curved arm positions), **ดนตรีและจีบ** (music and Jeeb hand shapes), and **ดวงจันทร์ขวัญฟ้า** (*Duang Chan Khwan Fa*). A Thai classical dance teacher advised the team about the material. Feedback may be wrong, and a teacher should guide interpretation.

The released study path is narrower. It exposes the text banks, instructions and progress view. It supports optional single-pose practice with local tasks. For each pre-test, exercise and post-test bank the original chapter sizes are 13, 15 and 10 respectively. The study view selects ten text questions from each bank. This gives **90 question slots** across the three chapters and activity types. Some concepts recur. The final review covers theory only.

The glossary has three Tang Wong entries, five Jeeb entries and one song entry. The song entry describes ช้างประสานงา and จันทร์ทรงกลดแปลง. The photo-question data use ten pose labels. These are different counts, and the two figures in the song are not standalone camera exercises.

## Preliminary learner evaluation

The sole source for the pilot figures is the **87-page 2026 final project report**, English abstract on PDF page 4 and Thai results on printed page 56 (PDF page 69). The 20 participants were lower-secondary students at The Prince Royal’s College. The percentages below come from the report’s grouped ratings. Counts in parentheses are arithmetic conversions using the stated sample size. No participant records are included.

| Measure | Reported distribution | High or highest |
| --- | --- | --- |
| Overall satisfaction | 80% highest (16), 20% high (4) | **100% (20/20)** |
| Ease of use | 35% highest (7), 60% high (12), 5% moderate (1) | **95% (19/20)** |
| Interest before use | High or highest combined | **25% (5/20)** |
| Interest after use | High or highest combined | **90% (18/20)** |

The change in the share reporting high or highest interest is **90% − 25% = 65 percentage points**. The aggregate difference does not show which individuals changed their rating. It does not measure dance proficiency, model error or pose recognition accuracy.

This is a descriptive, small, single-school evaluation of the original prototype. The study edition has not been independently evaluated with students. No control comparison, inferential estimate, independent replication or peer review is claimed. The aggregate results do not establish causation or generalizability. See the [public report](../docs/report/wanna-research-report.pdf).

## Motion features in the implementation

The browser uses 33 pose landmarks and up to 21 keypoints per hand. The static correction interface can carry 66 body coordinate components and 126 hand components. Elbow measurements and pinch checks are separate. For a song, the code derives 14 angles from landmark triplets, with an eight-angle upper-body option. See the [architecture](../docs/architecture.md) for differences between the browser and the Python example.

## Reproduce the augmentation example

From the repository root, use Python 3.12 in a virtual environment. The commands assume `python` refers to that environment.

```sh
python -m pip install -r research/requirements.txt
python research/augment.py --seed 2026
python -m unittest research.test_augment -v
```

Expect two **synthetic constant rows**, 700 variations and 138 columns. The script writes no file by default. The generated rows test perturbation and inverse targets. Constant points cannot represent a person’s pose.

The [adapted experiment](augment.py) keeps the original independent switches and default 350 variations per input. It adds an explicit random seed, removes file paths and participant fields, and rejects ambiguous labels. A seed makes this example repeatable. The seed used for the original exports is unknown.

| Perturbation, independently per side | Probability | Signed target used by the script |
| --- | --- | --- |
| Elbow offset uniformly between −25° and +25° | 0.35 | Negative offset in degrees |
| Common horizontal and vertical hand shifts, each between −0.15 and +0.15 | 0.35 | Negative coordinate shifts × 100 |
| Jeeb only, shift x of thumb and index tips in opposite directions by 0.02–0.10 | 0.30 | Negative shift × 100 |

An optional `--input` CSV needs `target_pose`, `angle_elbow_r`, `angle_elbow_l` and columns such as `lh_0_x` through `rh_20_z`, using each side, all indices 0–20 and x/y/z. Use one of the eight codes in [pose_names.py](../ai/pose_names.py). The generated table has 128 numeric inputs, a pose code, eight correction targets and `n_errors`. The latter counts enabled perturbations, so using it as an input could leak information about the target. `--output` accepts a new file path. Store any authorized derived data outside the repository.

### What the surviving files establish

- The private base table contains 29 reference rows, including one unknown pose label. Two alternative augmented exports each contain 10,150 rows (29 × 350), including 350 rows with the unknown label. They should not be pooled as independent observations.
- The exported tables contain filenames. Neither filenames nor original coordinates are included here. The study script drops unrelated columns and requires known labels.
- The recovered data and augmentation script do not establish the exact training inputs, split, normalization or checkpoint provenance. A reproducible end-to-end training procedure is unavailable. See [the model card](../docs/model-card.md).

For an independent experiment, use permission-cleared data. Separate performers and source sequences **before** augmentation, retain a real held-out evaluation set, report per-output errors with units and compare against the geometry baseline. Measure learner outcomes separately. These are suggestions for replication, not completed experiments.

## Reference extraction for local research

[ai/extract_database.py](../ai/extract_database.py) is an optional offline tool for permission-cleared videos. Use a separate Python 3.12 virtual environment with [the extraction dependencies](../ai/requirements-extraction.txt). The extractor expects a compatible MediaPipe Pose task at `ai/pose_landmarker.task` and local files `videodatabase/wannadata1.mp4` through `wannadata4.mp4`. Configure a subset via `WANNA_TEACHER_INDEXES` if needed. Its outputs are ignored `ai/database/teacher_N.json` files. It refuses to overwrite an existing output. Run the extractor only on a private copy with all web servers stopped.

The original reference videos, traces, music and trained weights are excluded. Browser song scoring expects a separate set of paths. Keep private traces out of every web root.

## Funding

โครงการ วันนา : สื่อการสอนการร่ายรำนาฏศิลป์ผ่านเทคโนโลยีการตรวจจับการเคลื่อนไหวด้วยปัญญาประดิษฐ์ ได้รับทุนอุดหนุนการทำกิจกรรมส่งเสริมและสนับสนุนการวิจัยและนวัตกรรมจากสำนักงานการวิจัยแห่งชาติ และสำนักงานพัฒนาวิทยาศาสตร์และเทคโนโลยีแห่งชาติ

This research and innovation activity is funded by National Research Council of Thailand (NRCT) and National Science and Technology Development Agency (NSTDA).
