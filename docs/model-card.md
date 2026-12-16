# WANNA pose correction model card

**Model name** · WANNA Thai dance correction regressor (internal artifact name `thai_dance_fix_model`)
**Status** · Architecture documented. No weights distributed. No validated standalone inference recipe.
**Project** · [WANNA](../README.md) · NSC 2026 · 28P22N00592
**Authors** · ณัฐภัทร ขันแก้วน่าน · ชิษณุพงศ์ โรจนเสาวภาคย์ · ธีทัต ธรรมาธิติกุล
The Prince Royal’s College, Chiang Mai, Thailand

## Intended use

The prototype explored continuous corrections for individual poses. Examples include the direction in which a learner could change an elbow angle or move a wrist. Its intended audience was learners using the system as a practice aid. A dance teacher advised on content. Automatic checks can be inaccurate. Do not use the outputs for certification, grading, diagnosis, identification or judgments about a performer’s ability.

MediaPipe locates landmarks. The archived neural network was intended to predict corrections from features. The song evaluator uses dynamic time warping. These are three different components.

## Architecture recovered from the artifacts

The saved HDF5 and Keras archives describe a Keras 3.13.2 functional network with a TensorFlow backend and mean-squared-error loss. Their 16 non-optimizer weight arrays match in shape and byte digest across formats. The comparison does not establish the training process or operational correctness.

```mermaid
flowchart TD
    A["pose_input · 29"] --> C["Concatenate · 158"]
    B["feature_input · 129"] --> C
    C --> D["256 ReLU · BN · Dropout 0.30"]
    D --> E["128 ReLU · BN · Dropout 0.20"]
    E --> F["64 ReLU"]
    F --> G["fix_output · 8 linear values"]
```

Each hidden layer is fully connected. BN stands for batch normalization. The model has one vector-valued regression head. The input names are recorded in the artifacts, but the meaning of each position in the two vectors is unresolved. The number 29 does not establish an encoding scheme, even though the reference table happens to have 29 rows.

## Why the study build uses geometry

| Artifact | Input | Output |
| --- | --- | --- |
| Saved network | Two tensors of width 29 and 129 | One width-8 tensor |
| [API vector builder](../ai/app.py) | One width-202 tensor, consisting of 8 pose indicators + 2 elbow values + 66 body x/y + 126 hand x/y/z | Expects eight ordered corrections |
| [Augmentation code](../research/augment.py) | Two elbows, 126 hand coordinates and a pose label | Eight inverse perturbations and a separate count |

The archived serving path attempted to adjust a flat vector to an input width. That cannot reconstruct two named inputs, their encoding or their normalization. The local API refuses an incompatible adapter. It does not load files from disk. A caller with a separately verified adapter may explicitly pass it to `set_compatible_model`. A matching shape alone does not establish scientific validity.

The API expects corrections in this order.

| Index | Field | Meaning in the local geometry example |
| --- | --- | --- |
| 0, 1 | `fix_elbow_r`, `fix_elbow_l` | Target angle minus measured angle, in degrees |
| 2, 3 | `fix_hand_rx`, `fix_hand_ry` | Right wrist displacement in normalized image coordinates |
| 4, 5 | `fix_hand_lx`, `fix_hand_ly` | Left wrist displacement in normalized image coordinates |
| 6, 7 | `fix_pinch_r`, `fix_pinch_l` | Negative of the supplied right and left pinch measurements |

Pinch angles travel separately in the request. They are absent from the 202 features. The augmentation routine scales hand shifts and pinch perturbations by 100, while the browser uses normalized positions and an angular pinch measure. There is no confirmed inverse transform, feature ordering or output mapping for the original checkpoint. Do not pad, truncate or guess these units.

## Data, training and evaluation

The [methods](../research/methodology.md) describe the recovered 29-row source table, alternative augmented exports and eight recognized pose codes. The original training program, exact label encoding, split by performer, preprocessing artifacts, seed and independent validation metrics have not been verified. Variants of one reference are correlated. Neither the size of an augmented CSV nor the learner survey measures model accuracy.

**Evaluation results** · No reproducible held-out MAE, RMSE, directional accuracy or subgroup results are available. Synthetic tests verify data handling only. Camera angle, distance, occlusion, clothing, lighting, handedness, mobility, body proportions and legitimate differences in style may affect results. No fairness or deployment suitability claim is made.

## Distribution decision

The original source code is licensed under [AGPL-3.0-only](../LICENSE). No rights to model weights, training data, reference motion or third-party tasks are granted by the code licence. See [asset terms](../THIRD_PARTY_NOTICES.md).

A standalone model release, including on Hugging Face, is withheld. It would require separate clearance, a recovered or verified preprocessing pipeline, explicit input/output names and units, a reference inference example with permission-cleared data, and credible evaluation against a held-out baseline. No training or model hosting is required for the study edition.

## Citation

ณัฐภัทร ขันแก้วน่าน, ชิษณุพงศ์ โรจนเสาวภาคย์, ธีทัต ธรรมาธิติกุล (2026). *WANNA: Thai Dance Learning Media Using Motion Detection Technology* (version 1.0.0-rc.1) [Research software]. The Prince Royal’s College, Chiang Mai, Thailand.

Use [CITATION.cff](../CITATION.cff) for the software. No separate model identifier has been issued.

## Funding

โครงการ วันนา : สื่อการสอนการร่ายรำนาฏศิลป์ผ่านเทคโนโลยีการตรวจจับการเคลื่อนไหวด้วยปัญญาประดิษฐ์ ได้รับทุนอุดหนุนการทำกิจกรรมส่งเสริมและสนับสนุนการวิจัยและนวัตกรรมจากสำนักงานการวิจัยแห่งชาติ และสำนักงานพัฒนาวิทยาศาสตร์และเทคโนโลยีแห่งชาติ

This research and innovation activity is funded by National Research Council of Thailand (NRCT) and National Science and Technology Development Agency (NSTDA).

[GitHub · WANNA](https://github.com/Porchport99/WANNA)
