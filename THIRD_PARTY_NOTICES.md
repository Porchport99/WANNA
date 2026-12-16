# Licensing and third-party notices

## Scope of the source grant

The original WANNA software code in this edition is distributed under the **GNU Affero General Public License, version 3 only** ([AGPL-3.0-only](https://spdx.org/licenses/AGPL-3.0-only.html)). The [full text](LICENSE) governs the code. Original development team, 2026 · ณัฐภัทร ขันแก้วน่าน · ชิษณุพงศ์ โรจนเสาวภาคย์ · ธีทัต ธรรมาธิติกุล.

This edition was modified on 16 December 2026 for private review and open-source preparation. The [change record](CHANGELOG.md) identifies the differences. Preserve copyright notices, the licence text and notices of changes. If you modify the program and it supports remote network interaction, see section 13 of the licence for the prominent offer of the corresponding source to users of your modified version. Source for a hosted modification must correspond to the actual version users interact with.

## Asset register

| Material | Treatment in this edition |
| --- | --- |
| Original TypeScript, CSS, Python, scripts, tests, rules and application code | AGPL-3.0-only, including the motion-analysis and augmentation implementation |
| Original training pipeline | No verified end-to-end training program was recovered. No claim to reproduce training. |
| Question text, educational explanations, story content, titles and cultural material | The study source retains text used by the original software. The code licence does not grant separate publishing rights over teaching materials, third-party works or the name. Confirm rights before independent reuse. |
| Research report, explanatory prose, screenshots, editorial graphics and new study artwork | Included for documentation and study. No separate Creative Commons or media licence is granted. Contact the rights holders for reuse beyond applicable permissions. |
| Historical WANNA logo, character artwork, sound prompts, music, videos, images, fonts, school and funder logos | Original media excluded. The study build uses newly drawn vector assets and system fonts. The screenshot captions identify the edition. No endorsement or trademark licence is implied. |
| Student records, private documents, raw or augmented data, reference images, extracted motion and teacher sequences | Excluded. The code grant conveys no consent to share personal or performance data. |
| WANNA Keras/HDF5 model weights | Excluded. No distribution grant. See [model card](docs/model-card.md). |
| MediaPipe tasks and runtime resources | Task weights and compiled WebAssembly are not bundled with the source. The optional local setup obtains them separately. Check the model and runtime terms before distributing a built application. |
| Third-party packages | Each remains under its own terms. The source archive does not redistribute `node_modules`, Python wheels, a browser or the compiled application. |

The software licence does not change the original funding acknowledgement. Please retain [both funding paragraphs](docs/funding.md).

## Direct dependencies

The table records the selected versions from [package-lock.json](package-lock.json) and Python requirement files. The JS runtime set has permissive licence declarations. The development graph also includes build-only MPL-2.0 packages (Lightning CSS and platform packages) and CC-BY-4.0 data (caniuse-lite). A dependency declaration is a starting point for review. It is not a legal clearance for every file, bundle or combination.

| Package | Version | Upstream licence or terms |
| --- | --- | --- |
| React and React DOM | 18.3.1 | [MIT, Meta and affiliates](https://github.com/facebook/react/blob/v18.3.1/LICENSE) |
| Motion and Framer Motion | 11.18.2 | [MIT, Motion and Framer](https://github.com/motiondivision/motion) |
| lucide-react | 0.344.0 | [ISC, Lucide Contributors, incorporating Feather under MIT](https://lucide.dev/license) |
| @mediapipe/tasks-vision | 0.10.35 | [Apache-2.0, MediaPipe source](https://github.com/google-ai-edge/mediapipe/blob/master/LICENSE) |
| Firebase JS SDK | 13.5.1 | [Apache-2.0, Firebase](https://github.com/firebase/firebase-js-sdk/blob/main/LICENSE) |
| Tailwind CSS and Vite integration | 4.3.2 | [MIT](https://github.com/tailwindlabs/tailwindcss/blob/main/LICENSE) |
| Vite, React plugin, esbuild | 6.4.6, 4.7.0, 0.25.12 | MIT, see the installed packages |
| TypeScript, Playwright Core | 5.8.3, 1.62.1 | Apache-2.0 |
| @types/react, @types/react-dom | 18.3.31, 18.3.7 | MIT |
| Flask | 3.1.3 | [BSD-3-Clause](https://github.com/pallets/flask/blob/main/LICENSE.txt) |
| NumPy | 2.5.5 for API and augmentation, 1.26.4 for the optional extractor | [BSD-3-Clause and bundled notices](https://numpy.org/doc/stable/license.html) |
| pandas | 3.1.2 | [BSD-3-Clause](https://github.com/pandas-dev/pandas/blob/main/LICENSE) |
| MediaPipe Python, opencv-contrib-python | 0.10.21, 4.11.0.86 for extraction only | [MediaPipe](https://github.com/google-ai-edge/mediapipe), [OpenCV wheel and third-party terms](https://github.com/opencv/opencv-python#licensing). Review binary dependencies separately. |

The JavaScript dependency inventory is generated by `npm ls --all` after installation. Each installed package has its own metadata, and many include a LICENSE or NOTICE. Before distributing a bundle, inventory the exact modules, preserve all applicable upstream notices, supply required licence texts and check optional binaries independently. The table is a guide for source users, not a replacement for those notices.

## Vision assets

[Pose Landmarker](https://ai.google.dev/edge/mediapipe/solutions/vision/pose_landmarker) and [Hand Landmarker](https://ai.google.dev/edge/mediapipe/solutions/vision/hand_landmarker) are Google MediaPipe tools. The [installer](scripts/prepare-vision.mjs) selects version 1 float16 task bundles (full pose, lite pose and hand), pins each download by SHA-256 and copies the WASM from the installed SDK. A checksum verifies bytes. It does not establish redistribution rights. The SDK licence alone does not establish the terms for every downloaded model.

## UI library attribution

React, React DOM and Scheduler · Copyright (c) Facebook, Inc. and its affiliates.

Motion, Motion DOM and Motion Utils · Copyright (c) 2024 Motion B.V.

Framer Motion · Copyright (c) 2018 Framer B.V.

Feather portions of Lucide · Copyright (c) Cole Bemis 2013–2022. Other Lucide portions · Copyright (c) Lucide Contributors 2022.

See [selected UI package licence texts](docs/ui-licenses.txt), preserved verbatim from the installed packages.
