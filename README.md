![WANNA. Preserving Culture Through Code. A stylized Thai dancer with arm landmarks.](docs/media/banner.svg)

# WANNA — วันนา

**English** · [ภาษาไทย](README.th.md)　|　[Quick start](#quick-start) · [Research report](docs/report/wanna-research-report.pdf) · [Architecture](docs/architecture.md) · [Cite](CITATION.cff)

![Code licence AGPL-3.0-only, React 18, TypeScript, MediaPipe, Python and Flask](docs/media/stack.svg)

**Second Place at national level** · The 28th National Software Contest, Thailand (NSC 2026) · Student division · **28P22N00592**

WANNA helps learners practise Thai classical dance between lessons. A camera tracks the arms and hands so a learner can see which way to move a wrist or change an elbow angle. The Thai-language course connects those cues to dance vocabulary, quizzes and progress over time.

Three students at **The Prince Royal’s College, Chiang Mai, Thailand** developed the project with research and innovation funding from NRCT and NSTDA. The [award and project record](docs/funding.md) gives the Thai category, **โปรแกรมเพื่อส่งเสริมทักษะการเรียนรู้**, and the basis for the award statement.

> **Research Project Completed — Limited Maintenance**
> This edition preserves the competition software for study and reuse. No ongoing feature programme is planned. Issue responses and fixes may be limited.

## Quick start

From the source directory, with Node.js 22.14 or newer and npm installed, run the following.

```sh
npm ci --ignore-scripts
npm run dev
```

Open [127.0.0.1:5173](http://127.0.0.1:5173/). No account, key, Python installation or camera is required for the default lessons. Choose **บทที่ 1 • ตั้งวง** and **แบบทดสอบก่อนเรียน** for the first quiz. Visit **คลังคำศัพท์ท่ารำไทย** for pose instructions. Choose **ล้างผล** to clear guest results on a shared computer.

For optional camera practice, stop Vite, read [the model download and privacy notes](docs/installation.md), run `npm run vision:setup`, then restart `npm run dev`. The camera opens only after a separate start action. With the default service flags, the browser performs pose and hand analysis locally.

**Verify a clean checkout** with `npm test` and `npm run build`. Run `npm run test:browser` with Chrome before adding the camera assets. The [installation guide](docs/installation.md) covers the optional Flask API, emulator sign-in, a camera test with synthetic video and troubleshooting.

## Why practice needs feedback

A recorded demonstration can show the curve of an arm. It cannot tell a learner that their own wrist has dropped. In a large class a teacher may have little time for individual corrections. WANNA explores a way for learners aged 13 and over to rehearse independently and bring more specific questions back to a teacher.

| Module | What a learner explores |
| --- | --- |
| **01 · ตั้งวง** | Three curved arm positions, from upper to lower Tang Wong |
| **02 · ดนตรีและจีบ** | Music, rhythm and five Jeeb hand shapes |
| **03 · ดวงจันทร์ขวัญฟ้า** | The vocabulary and movement sequence of *Duang Chan Khwan Fa* |

### The study edition in use

[![Learning path in the running Thai study edition, with chapter tabs and a pre-test](docs/media/learning-path.png)](docs/media/learning-path.png)

| [Pose glossary](docs/media/glossary.png) | [Knowledge check](docs/media/quiz.png) |
| --- | --- |
| ![Thai instructions for the upper arm position](docs/media/glossary.png) | ![A text question from the first chapter](docs/media/quiz.png) |

Actual captures of the local study edition with replacement artwork and no participant data. The new banner illustration is decorative. It is not a pose reference.

**[Original hosted site](https://wanna-thai-dance.pages.dev/)** · Separate competition deployment. Its landing page and static assets were reachable on 16 December 2026. Account services, camera behaviour and data handling there may differ. Prefer the local build for experimentation.

**[Project showcase source](docs/index.html)** · Download the source and open `docs/index.html` in a browser. The showcase and public report need neither Firebase nor a prediction server.

## What you can reproduce

| Available now | Requires a separate step | Preserved as code or documentation |
| --- | --- | --- |
| Three modules, ten text questions per activity, retries, theory review, a glossary and browser-local results | Optional MediaPipe tasks for eight camera exercises. Optional Flask geometry service and local Firebase emulators. | Full-song evaluation, practical post-tests, video lessons, story and game flows, classroom and multi-user services, and the original neural correction experiment |

The glossary has eight individual pose entries and one song entry describing two more figures. The original photo banks are filtered. The study build does not mark missing practical activities as completed or issue certificates. The [methods](research/methodology.md) explain the counts.

## From movement to feedback

```mermaid
flowchart TD
    A["Opt-in video"] --> B["MediaPipe pose and hands"]
    B --> C["Angles and relative positions"]
    C --> D["Single-pose geometry"]
    C -. "Optional" .-> E["Flask on loopback"]
    D --> F["Cues and progress"]
    E --> F
    C -. "Recorded sequence" .-> G["Dynamic time warping"]
    H["Reference data excluded"] -.-> G
```

- **React, TypeScript and Tailwind CSS** render the course. The original account layer uses Firebase Auth and Firestore. The study edition defaults to a local guest profile.
- **MediaPipe** tracks body and hand landmarks. Two hands contribute up to 126 coordinate components. The song code compares 14 joint-angle channels, or eight for upper-body tracking.
- **Python, Flask and NumPy** expose a local geometry example. The recovered Keras regressor expects two inputs of widths 29 and 129. The API constructs one 202-value vector. The weights and original data are withheld. The [model card](docs/model-card.md) explains why automatic inference is disabled.
- **Dynamic time warping** aligns movements performed at different speeds. The [architecture](docs/architecture.md) explains timing penalties and scoring. [Synthetic tests](tests/research.test.cjs) exercise the algorithm without distributing a recording.

Automatic checks can miss errors and flag valid variations. A dance teacher advised the team. Use the cues for practice and ask a teacher when in doubt. The system does not certify a performance.

## Preliminary evaluation

The [public report](docs/report/wanna-research-report.pdf) summarizes the original prototype’s evaluation with **20 lower-secondary students at one school**. The figures below are reported learner ratings.

| Measure | Reported result |
| --- | --- |
| Overall satisfaction | 80% highest and 20% high, **100% combined** |
| Ease of use | **95%** high or highest |
| Interest in Thai classical dance, high or highest | **25% before → 90% after** (+65 percentage points) |

These findings describe a small pilot. They do not measure model accuracy, establish causation or validate the study edition. No peer review is claimed. See [the evidence and reproducibility notes](research/methodology.md) and [privacy boundaries](docs/privacy.md).

## Original development team

- ณัฐภัทร ขันแก้วน่าน
- ชิษณุพงศ์ โรจนเสาวภาคย์
- ธีทัต ธรรมาธิติกุล

The Prince Royal’s College, Chiang Mai, Thailand

The project adviser guided the work. A Thai classical dance teacher advised the team on content and reference collection. Automated checks can miss errors or flag a valid variation. The advisers did not certify the software or its scores.

We thank the Performing Arts Academy at The Prince Royal’s College for supporting reference collection, the teachers in the school’s technology talent programme, The Prince Royal’s College, and the students and volunteers who took part.

[Full credits](CONTRIBUTORS.md) · [Changes to the original software](CHANGELOG.md)

## Funding

โครงการ วันนา : สื่อการสอนการร่ายรำนาฏศิลป์ผ่านเทคโนโลยีการตรวจจับการเคลื่อนไหวด้วยปัญญาประดิษฐ์ ได้รับทุนอุดหนุนการทำกิจกรรมส่งเสริมและสนับสนุนการวิจัยและนวัตกรรมจากสำนักงานการวิจัยแห่งชาติ และสำนักงานพัฒนาวิทยาศาสตร์และเทคโนโลยีแห่งชาติ

This research and innovation activity is funded by National Research Council of Thailand (NRCT) and National Science and Technology Development Agency (NSTDA).

## Citation and reuse

ณัฐภัทร ขันแก้วน่าน, ชิษณุพงศ์ โรจนเสาวภาคย์, ธีทัต ธรรมาธิติกุล (2026). *WANNA: Thai Dance Learning Media Using Motion Detection Technology* (version 1.0.0-rc.1) [Research software]. The Prince Royal’s College, Chiang Mai, Thailand.

Use [CITATION.cff](CITATION.cff) for machine-readable metadata and include the exact version or commit in your work. The software and the [abridged report](docs/report/wanna-research-report.pdf) are separate works. No DOI or archive identifier is claimed.

Original code is available under [GNU AGPL-3.0-only](LICENSE). The licence applies to the software code. The dataset, weights, original branding and recordings are excluded. Read the [asset register and third-party notices](THIRD_PARTY_NOTICES.md) before reusing material or distributing a build.

[Contributing](CONTRIBUTING.md) · [Security](SECURITY.md) · [Release notes](RELEASE_NOTES.md)

*Technology for Education. Innovation for Culture.*

[GitHub · WANNA](https://github.com/Porchport99/WANNA)
