# Data flow and privacy

**For learners** · The default study edition runs on your computer. It needs no name, email or camera. Anyone using the same browser profile on the same site can see its guest results. Choose **ล้างผล** and confirm when you finish on a shared device.

**สำหรับผู้เรียน** · ใช้บทเรียนฉบับศึกษาได้โดยไม่ต้องแจ้งชื่อหรือสมัครสมาชิก ผลการเรียนคงอยู่ในเบราว์เซอร์ เมื่อใช้เครื่องร่วมกับคนอื่น ให้กด **ล้างผล** และยืนยันก่อนออก ปิดหน้าฝึกเมื่อเลิกใช้กล้อง การตรวจท่ารำยังไม่แม่นยำทั้งหมด ครูผู้สอนนาฏศิลป์เป็นผู้แนะนำด้านเนื้อหา

## Scope

This note covers a clean checkout with its supplied settings. The separately hosted competition website, third-party services and forks may have different behaviour. Do not use identifiable learner data to test this software.

| Choice | What is processed | Where it goes and how to clear it |
| --- | --- | --- |
| View the static showcase | Local HTML, CSS, graphics and report | No login, camera, analytics or embedded third-party service. A hosting provider may keep normal request logs. Following an external link contacts its destination. |
| Use the default course | Quiz answers, completion flags, review scores and activity history | The current browser’s local storage, keyed to `study-local-v1`. **ล้างผล** removes guest progress. Font size and preferred resolution are separate device settings. Clear the site’s stored data for a full reset. |
| Install optional vision tasks | The setup script requests public model files, unless a local mirror is used | The download provider sees ordinary network requests. Files remain under `public/vision/` and are copied into local builds. No camera data is used during installation. |
| Start a pose exercise | Live video, landmarks, measurements and on-screen feedback | Browser memory and canvas. The single-pose path requests video after a start action, with audio disabled. It stops tracks on exit and discards a late permission grant. Completion and scores may persist locally. Close the tab and revoke the site’s camera permission in the browser if desired. |
| Enable local prediction | Pose name, two elbow angles, pinch measures, body x/y and available hand x/y/z coordinates | A same-origin request to the Vite proxy, then Flask on `127.0.0.1:5000`. No camera frames are part of this request. The example does not intentionally save the payload. Local servers can log request paths and times. Stop them and switch the flag off. |
| Enable account emulators | A fictional email, password for local Auth, account identifier, timestamps, progress context, answers, scores, history and settings | Firebase Auth and Firestore emulators on loopback, plus browser storage. Auth persistence is in memory. Sign out, stop the disposable emulators, clear browser site data, and keep any exports or logs private. No production fallback is provided. |

Coordinates, measurements, session histories and combinations of timestamps can still be sensitive, even without a name or photograph. The default learner flow has been exercised in a temporary browser profile with external HTTP requests blocked. That is a check on the tested flows, not a guarantee covering third-party software, browser extensions or future versions.

## Original features with different data flows

The original implementation had more ways to handle identifiable data. Their source is retained for study. The public study navigation and emulator rules do not enable these shared workflows.

- The original account and classroom services handled email addresses, account and class identifiers, attendance-like session times, results and teacher views.
- [Custom pose references](../src/services/customPoseService.ts) can include compressed reference images and derived features. [The practical post-test](../src/components/Step6PostTest.tsx) and [song exercise](../src/components/Chapter3DancePractice.tsx) can keep still frames for feedback.
- [Party mode](../src/components/party/usePartyMesh.ts) uses peer connections and signaling. Video and reduced image frames can be exchanged with other players. The absence of images in the prediction request does not describe this mode.
- The certificate flow could accept a real name. The research edition does not issue a certificate.

No claim is made about the live database, retention periods, historical deletion, access logs or the configuration running on another site.

## Before using a fork with learners

Use a private test environment. Decide what data is necessary, which people can access it, when to delete it and how someone can withdraw. Obtain the required permissions for participants, educators, performers and minors before collecting or publishing records. Provide a camera-free alternative. Avoid background bystanders and use invented examples in bug reports. Never publish raw frames, transcripts, motion traces or class lists in a repository.

The [security notes](../SECURITY.md) describe how to report concerns. See [installation](installation.md) for tested settings and [the architecture](architecture.md) for the numerical fields.
