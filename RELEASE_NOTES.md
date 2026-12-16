# WANNA v1.0.0 — Open Source Research Release

**Draft for the first stable release.** The current source is `1.0.0-rc.1`. The stable title is reserved for the reviewed snapshot. This document does not represent a published tag, release date or DOI.

## Project

WANNA: Thai Dance Learning Media Using Motion Detection Technology

WANNA preserves the original student team’s software for Thai classical dance education. It received Second Place at national level in the student division of the 28th National Software Contest (NSC 2026), Thailand. Category **โปรแกรมเพื่อส่งเสริมทักษะการเรียนรู้**, project 28P22N00592. This edition prepares the competition work for study, academic citation and further development by others.

## Included

- The Thai learner dashboard, three modules, a glossary, text quizzes and a theory review. Local results can be cleared without an account.
- Eight optional camera exercises with MediaPipe, pose-specific geometry and on-screen feedback.
- The original motion-analysis implementation, browser and Python sequence alignment examples, a local Flask geometry API and a reproducible synthetic augmentation example.
- Local Firebase emulation for individual learner experiments, permission tests, bilingual project introductions, research documentation, a static showcase and an abridged report.

## Run and verify

In the source root with Node.js 22.14 or newer, run `npm ci --ignore-scripts`, then `npm run dev`. To verify the default package, run `npm test` and `npm run build`. For optional camera practice and tests, use the [installation guide](docs/installation.md). [The change log](CHANGELOG.md) describes what differs from the competition version.

## Evidence and limitations

The original report describes 20 lower-secondary learners. Overall satisfaction was high or highest for all 20, and ease of use was high or highest for 95%. High or highest interest rose from 25% to 90% (+65 percentage points). The small pilot reflects self-reported experience. It supplies no estimate of model accuracy, no causal finding and no peer-review claim.

A Thai classical dance teacher served as an adviser. Automated checks may miss errors or suggest an incorrect adjustment. This release is unsuitable for formal assessment.

The camera model download is optional. The original Keras regressor is withheld because the saved and serving inputs do not match. Real classroom and multi-user access, practical examinations, certificates and full-song playback are unavailable. Raw data, model weights, grant documents and restricted media are excluded. See [privacy](docs/privacy.md) and [the model card](docs/model-card.md).

## Credits and terms

- ณัฐภัทร ขันแก้วน่าน
- ชิษณุพงศ์ โรจนเสาวภาคย์
- ธีทัต ธรรมาธิติกุล

The Prince Royal’s College, Chiang Mai, Thailand

**Research Project Completed — Limited Maintenance**. No commitment to updates, fixes or support. Original code is licensed under [GNU AGPL-3.0-only](LICENSE). [Separate terms apply](THIRD_PARTY_NOTICES.md) to third-party work and non-code materials. Cite all three developers using [CITATION.cff](CITATION.cff).

## Funding

โครงการ วันนา : สื่อการสอนการร่ายรำนาฏศิลป์ผ่านเทคโนโลยีการตรวจจับการเคลื่อนไหวด้วยปัญญาประดิษฐ์ ได้รับทุนอุดหนุนการทำกิจกรรมส่งเสริมและสนับสนุนการวิจัยและนวัตกรรมจากสำนักงานการวิจัยแห่งชาติ และสำนักงานพัฒนาวิทยาศาสตร์และเทคโนโลยีแห่งชาติ

This research and innovation activity is funded by National Research Council of Thailand (NRCT) and National Science and Technology Development Agency (NSTDA).
