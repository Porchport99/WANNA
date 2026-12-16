# How WANNA analyses movement

WANNA combines a Thai-language course with two different kinds of analysis. A single-pose exercise asks where a learner could move an arm or adjust a hand. A song exercise asks how a sequence compares with reference movements performed over time.

The measures below describe the code in this edition. They are implementation choices, not validated standards for Thai classical dance. An adviser helped with dance content. Automated checks are incomplete and may be wrong.

## Which implementation runs?

| Layer | Study edition | Competition context |
| --- | --- | --- |
| User interface | React 18.3.1, TypeScript 5.8.3, Tailwind CSS 4.3.2, Motion and Framer Motion 11.18.2, Lucide React 0.344.0 | Thai source from the competition working tree, adapted for missing media |
| Tooling | Vite 6.4.6, esbuild 0.25.12, Node.js, npm lockfile | The original manifest used a scaffold version. Historical deployments may differ. |
| Vision | Optional MediaPipe Tasks Vision 0.10.35 in the browser, local Pose and Hand Landmarker tasks | Original practice included guide images and recorded prompts |
| Correction | Local geometry. Optional Python 3.12, Flask 3.1.3, NumPy 2.5.5 | TensorFlow/Keras research artifacts have an unresolved input contract |
| Song comparison | Browser and Python code can be exercised with synthetic frames | Full exercise depended on private references, music and video |
| Accounts | Off by default. Firebase JS 13.5.1 for optional Auth and Firestore emulators | Cloud accounts, classroom and multi-user features in the original implementation |
| Hosting | Vite on loopback. The separate showcase is static HTML and CSS | Cloudflare Pages hosted the original front end. A production prediction host has not been independently verified. |

See [package-lock.json](../package-lock.json) for resolved dependencies. The original workspace contained TensorFlow.js dependencies, but the inspected learner path calls MediaPipe and the Python interface. The archived speech prompts use audio files. We found no active speech-synthesis path in this build.

## Single-pose practice

```mermaid
flowchart TD
    A["Learner starts practice"] --> B["Camera video in browser"]
    B --> C["MediaPipe pose and hand landmarks"]
    C --> D["Elbow angles, wrist targets and finger checks"]
    D --> E["Browser geometry"]
    D -. "Optional numeric request" .-> F["Flask on loopback"]
    F --> G["Geometry or a compatible adapter"]
    E --> H["Text, arrows and hold timer"]
    G --> H
    H --> I["Local learner progress"]
    I -. "Emulator mode only" .-> J["Individual Firestore record"]
```

1. [The entry point](../src/main.tsx) uses a local guest session by default. The [dashboard](../src/components/WannaDashboard.tsx) filters photo questions out of the banks and maps the eight poses to [API codes](../src/utils/poseModelNames.ts).
2. [Step3LessonPractice](../src/components/Step3LessonPractice.tsx) initializes local WASM and task files. A separate action mounts the video element and requests video without audio. The code checks for stale permission results, stops discarded tracks and disposes of detectors on exit.
3. At a joint B the code forms **BA = A − B** and **BC = C − B**, then takes the inverse cosine of the normalized dot product, clamped to [−1, 1]. It converts radians to degrees. The static elbow calculation uses image-plane coordinates. Other checks use relative wrist position, finger configuration, orientation and pose-specific tolerances.
4. Browser rules provide immediate feedback. When opted in, upper and lower Tang Wong and side Jeeb can request additional corrections from Flask. The middle Tang Wong and other Jeeb exercises keep local rules. Requests can time out and fall back to the browser. A geometry response is identified explicitly.
5. The feedback loop updates guidance and a hold timer. There is a warm-up period before a success can count. Rehearsal results, quiz answers and history are separate from the underlying pose estimates.

The **126** values are 2 hands × 21 keypoints × 3 coordinate components. They are not 126 independent angles. Counting body coordinates, pose identity and measured elbow angles gives a different width. See the [model comparison](model-card.md).

## Local API

[ai/app.py](../ai/app.py) binds to `127.0.0.1:5000`. The Flask development server is for experiments on one computer. POST requests use JSON, are size-limited and reject unexpected fields. No image upload route is required. Responses use `Cache-Control: no-store`.

| Route | Contract |
| --- | --- |
| `GET /health` | Status, supported pose codes, adapter status and locally loaded reference indexes |
| `POST /predict` | `pose_name`, numeric `angle_elbow_r` and `angle_elbow_l` in [0, 180], 33 body [x,y] pairs in `pose_landmarks`. Optional `pinch_r`, `pinch_l` and left/right hand arrays with 21 [x,y,z] triples each. The arrays may be flattened. |
| `POST /evaluate` | `student_angles` with 1–600 ordered records, numeric `timestamp` in seconds and active angle fields in [0, 180]. Optional `tracking_mode` is `upper` or `full`. Returns 503 without local reference data. The full-song browser path uses its own evaluator. |

With Flask running, execute this Python snippet in a second terminal or interpreter. It uses only invented coordinates.

```python
import json
from urllib.request import Request, urlopen

sample = {
    "pose_name": "upwong",
    "angle_elbow_r": 110,
    "angle_elbow_l": 140,
    "pose_landmarks": [0.5, 0.5] * 33,
}
request = Request("http://127.0.0.1:5000/predict", data=json.dumps(sample).encode(),
                  headers={"Content-Type": "application/json"})
with urlopen(request, timeout=3) as response:
    result = json.load(response)
assert result["mode"] == "geometry"
assert (result["fix_elbow_r"], result["fix_elbow_l"]) == (25, -5)
```

The default Python example subtracts the observed elbow values from 135° and uses fixed normalized wrist targets. Its constants do not reproduce every browser rule. The browser and Python paths should be compared as separate algorithms.

## Song alignment

```mermaid
flowchart TD
    A["Tracked body landmarks"] --> B["Joint triplets form 3D angles"]
    B --> C["14 channels or 8 upper-body channels"]
    C --> D["Validate, sort and median-filter"]
    E["Four reference sequences, excluded"] --> F["Crop from 7 seconds and filter"]
    D --> G["Banded dynamic time warping"]
    F --> G
    G --> H["Choose lowest cost per path step"]
    H --> I["Pose and motion penalties"]
    I --> J["Capture coverage and score mapping"]
    H --> K["Timed feedback on sustained differences"]
```

The [video extractor](../ai/extract_database.py) computes angles from triplets of body landmarks. The fourteen channels are the left and right elbow, shoulder, wrist, hand, hip, knee and ankle. The first four pairs form the upper-body subset. This is a count of **angles**, not a count of input landmarks.

[Chapter3DancePractice](../src/components/Chapter3DancePractice.tsx) contains the browser algorithm. It rejects fewer than 12 reliable learner frames, sorts timestamps, filters invalid angles and closely spaced samples, and applies a short median filter. It compares with four local reference paths starting at 7 seconds, optionally limiting the duration. The private song and references are excluded. [The tests](../tests/research.test.cjs) inject four artificial sequences instead.

- The dynamic program allows diagonal, vertical and horizontal steps within a band around equal relative progress. Half-width is the larger of 14 frames and 14% of the reference length, rounded up.
- Each step adds a weighted root-mean-square angular distance and 18 times the absolute difference in relative sequence progress. The reference with the smallest cost divided by path length wins.
- For each learner frame, the algorithm averages the matched reference indices. The pose component penalizes deviations beyond 8°. It combines the mean excess with the more severe errors, then applies an exponential mapping. The motion component compares changes between successive frames, with a 6° allowance.
- The raw score uses 88% pose and 12% motion, multiplied by a coverage adjustment based on sample count and duration. Values above 50 are mapped nonlinearly into a higher display range. The score is a heuristic. It has no established interpretation as a probability or percentage accuracy.

The separate Python evaluator implements full-grid Euclidean DTW and a different scoring formula. It does not apply the browser’s timing penalty or display remapping. Reproducing one score does not validate the other.

## Files worth reading

| Question | Source |
| --- | --- |
| Which text questions are asked? | [Chapters 1–2](../src/data/chapterQuizzes.ts), [chapter 3](../src/data/chapter3Curriculum.ts), [integrity checks](../scripts/validate-quiz-data.cjs) |
| What is stored and synchronized? | [Assessment service](../src/services/assessmentService.ts), [progress service](../src/services/progressService.ts), [privacy notes](privacy.md) |
| Where are optional connections selected? | [Firebase client](../src/lib/firebase.ts), [study flags](../src/lib/study.ts), [Vite](../vite.config.ts) |
| How were perturbations generated? | [Experiment](../research/augment.py), [data and methods](../research/methodology.md) |
| How are image references handled in the archived custom-pose path? | [Pose trainer](../src/utils/customPoseTrainer.ts), [custom pose service](../src/services/customPoseService.ts) |
