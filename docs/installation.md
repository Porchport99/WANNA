# Run WANNA on your own computer

The default build opens a Thai learner dashboard. No sign-in, camera, Python, Firebase project or secret is required. Internet access is needed to obtain packages. The study application does not fetch models or original media in the background.

## 1 · Start with a clean source directory

Use a current Node.js release satisfying `>=22.14` and npm. The reference environment was Windows with Node 24.14.0 and npm 11.9.0. Unpack the source archive or check out the repository. In the directory containing `package.json` run the following.

```sh
npm ci --ignore-scripts
npm run dev
```

Visit [127.0.0.1:5173](http://127.0.0.1:5173/). Keep the terminal open. Stop the server with Ctrl+C. If a port is occupied, close the other local server. A strict port prevents the app from silently moving to a different browser storage origin.

### Try a lesson

1. Open **บทที่ 1 • ตั้งวง**. Select **แบบทดสอบก่อนเรียน** and answer ten text questions. The theory activities do not require camera setup.
2. Open **แบบฝึกหัดระหว่างเรียน**. Look at the explanation after submitting an answer. A missed question returns for practice. The first attempt determines the score.
3. Use **ทบทวนท้ายบท** to check the theory again. Try the music and Jeeb chapter or read about *Duang Chan Khwan Fa*. The three chapters can be explored independently.
4. Open **คลังคำศัพท์ท่ารำไทย** for step-by-step pose instructions and **ความคืบหน้า** for local scores. **ล้างผล** clears this edition’s guest progress after confirmation. It does not remove unrelated site data or global display preferences.

A local result belongs to the browser profile and origin, including the port. Development and preview can therefore show different results. Do not use this build for official grading.

## 2 · Verify the default build

```sh
npm test
npm run build
npm run test:browser
npm run preview
```

- `npm test` checks the original banks, text selection, pose mappings, joint math and sequence alignment with invented frames. The fixtures are software checks.
- `npm run build` type-checks and writes `dist/`. The test command serves this build itself on `127.0.0.1:4189` and closes it when done. Keep both optional service flags off. Use a fresh checkout without `public/vision` for the guest test.
- The browser tests use Playwright Core with a system Chrome installation. To select another Chromium executable, set `WANNA_TEST_BROWSER` to its absolute path. The tests launch a disposable profile, block external web requests and use simulated video. They do not require permission to use a real camera.
- Preview runs on [127.0.0.1:4173](http://127.0.0.1:4173/). Stop it before rebuilding. The archived competition media are absent.
- To view the independent research showcase, open [index.html](index.html) directly in a browser. It works from the `docs/` directory without a build step.

## 3 · Optional camera practice

Read [privacy](privacy.md) and [third-party terms](../THIRD_PARTY_NOTICES.md) first. This step contacts Google to obtain three MediaPipe tasks. They are separate from the experimental WANNA regressor.

```sh
npm run vision:setup
npm run build
npm run test:camera
npm run dev
```

The [setup script](../scripts/prepare-vision.mjs) verifies SHA-256 digests, then copies the matched WebAssembly runtime from the locked npm package. If a checksum fails, stop and check the source. For a permitted offline mirror, run `npm run vision:setup -- /path/to/task-directory` with `pose_landmarker_full.task`, `pose_landmarker_lite.task` and `hand_landmarker.task`. The same digests apply.

Restart Vite after setup. In **คลังคำศัพท์ท่ารำไทย**, select one of the eight poses, choose **เตรียมฝึกท่ารำ**, wait for the models and then press **เปิดกล้องและเริ่มฝึก**. Grant video only if you choose to practise. Use **ปิดโหมดฝึก** to finish. Without the files the app gives setup instructions. Use a fresh checkout to go back to the text-only build. Keep `public/vision/` and `dist/` out of source control.

Modern Chromium with WebAssembly and WebGL is the tested browser family. If the GPU delegate fails the practice component tries CPU initialization. If no camera is available, permission is denied or tracking fails, close the exercise and continue with the text activities.

## 4 · Optional Flask geometry API

The Python example runs independently. Use Python 3.12 in a dedicated virtual environment. In PowerShell on Windows run the following from the project root.

```powershell
python -m venv .venv
.\.venv\Scripts\python.exe -m pip install -r ai/requirements.txt
.\.venv\Scripts\python.exe -m unittest discover -s tests -p "test_*.py"
.\.venv\Scripts\python.exe ai/app.py
```

On macOS or Linux use `python3.12 -m venv .venv` and replace the Windows interpreter path with `.venv/bin/python`. Tests and API commands are otherwise identical. Visit [the health endpoint](http://127.0.0.1:5000/health). Expect `status` to be `ok`, `model_ready` to be false and `teachers_ready` to be empty. Those are the correct results for this distribution.

To try the optional connection, enable camera practice, copy [the example](../.env.example) to `.env.local`, set `VITE_LOCAL_PREDICTION=true` and restart Vite in a second terminal. The dev and preview proxy forwards only `/local-prediction/health` and `/local-prediction/predict` to Flask on this machine. Rebuild to change the compiled client in preview. Geometry works without a neural model. See [the API contract](architecture.md#local-api) for a request that uses only synthetic numbers.

The [augmentation example](../research/methodology.md#reproduce-the-augmentation-example) uses a separate optional requirements file. The historical video extractor requires another environment because it uses NumPy 1.x. It is unnecessary for installation.

## 5 · Optional account and rules experiments

Use a local Firebase CLI and Java runtime. The checks used Firebase CLI 15.40.0, Firestore Emulator 1.22.0 and Java 21. Consult the [Firebase Emulator Suite guide](https://firebase.google.com/docs/emulator-suite/install_and_configure) for your CLI’s Java requirements and initial downloads. No real Firebase project, cloud login, billing or account is needed for this configuration.

```sh
firebase emulators:exec --project demo-wanna --only firestore "npm run test:rules"
firebase emulators:start --project demo-wanna --only auth,firestore
```

While the second command runs, set `VITE_USE_EMULATORS=true` in `.env.local`, restart the dev server and register a **fictional** address under `example.invalid` with a disposable password of at least ten characters. Auth uses `127.0.0.1:9099` and Firestore uses `127.0.0.1:8080`. Auth session persistence is in memory. Sign in again after reloading. Use **ออกจากระบบ** before leaving. Stop the emulators when done and set both flags to false.

Do not import existing records, supply production settings or deploy the included rules. The account experiment supports individual learner records only. Classroom, administrator, party, public ranking and certificate workflows are intentionally unavailable.

## Troubleshooting

| Symptom | Check |
| --- | --- |
| The camera button shows installation instructions | Restart the dev server or rebuild after model setup. Check all verified task and WASM files are present. |
| Progress seems missing | Use the same profile, host and port. In emulator mode, check that the same temporary instance is still running. |
| The Python API returns 503 for `/evaluate` | No cleared reference series ships with this edition. The tests inject synthetic data in memory. |
| The camera works but the neural model is unavailable | This is intentional. See [the model card](model-card.md) for the input mismatch. |
| The preview cannot load a file under a hosting subpath | Use the local Vite commands for the application. Only the self-contained `docs/` showcase is designed for Pages. |

Do not expose the local servers to a network. When sharing the project, distribute reviewed source files rather than a working directory with local assets.
