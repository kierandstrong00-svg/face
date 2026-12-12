# Credits and third-party notices

StreamMask is MIT licensed (see [LICENSE](LICENSE)). It stands on a lot of free,
open-source work — this file records what is used, under which licence, and which
projects were consulted for ideas.

## Bundled at runtime

| Project                                                                                                                                        | Licence    | What we use                                                                                   | Notes                                                                                                                                                                                                                                      |
| ---------------------------------------------------------------------------------------------------------------------------------------------- | ---------- | --------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| [Google MediaPipe Tasks — Vision](https://github.com/google-ai-edge/mediapipe)                                                                 | Apache-2.0 | Face Landmarker (478 landmarks, 52 blendshapes), Image Segmenter (selfie model), WASM runtime | Vendored into `www/vendor/mediapipe/` by `npm run vendor`. Licence text: [LICENSES/Apache-2.0.txt](LICENSES/Apache-2.0.txt), notices: [LICENSES/MediaPipe-NOTICE.txt](LICENSES/MediaPipe-NOTICE.txt). Models are redistributed unmodified. |
| [Face Landmarker model bundle](https://storage.googleapis.com/mediapipe-models/face_landmarker/face_landmarker/float16/1/face_landmarker.task) | Apache-2.0 | 478-point face mesh + blendshapes                                                             | 3.6 MB, float16                                                                                                                                                                                                                            |
| [Selfie Segmenter model](https://storage.googleapis.com/mediapipe-models/image_segmenter/selfie_segmenter/float16/1/selfie_segmenter.tflite)   | Apache-2.0 | Person/background confidence mask for AI background blur                                      | ~250 KB                                                                                                                                                                                                                                    |
| [Ionic Capacitor](https://github.com/ionic-team/capacitor)                                                                                     | MIT        | Android bridge, plugin + permission plumbing                                                  | `package.json`                                                                                                                                                                                                                             |
| [AndroidX](https://developer.android.com/jetpack/androidx)                                                                                     | Apache-2.0 | `BridgeActivity`, `NotificationCompat`, `ContextCompat`                                       | pulled in by Capacitor                                                                                                                                                                                                                     |

MediaPipe is pinned to **0.10.14** on purpose. Version 1.x ships ~15 MB of WASM per
variant (30 MB total) against ~9 MB here (19 MB total), and this app bundles the
runtime for offline use. The API used (`FilesetResolver`, `FaceLandmarker`,
`ImageSegmenter`, `detectForVideo`, `segmentForVideo`) is unchanged between the
two lines, so lifting the pin is a one-line change plus an APK budget decision.

## Build and test tooling

| Tool                                                    | Licence    | Purpose                                               |
| ------------------------------------------------------- | ---------- | ----------------------------------------------------- |
| [Node.js test runner](https://nodejs.org/api/test.html) | MIT        | `npm test` — unit and app-shell tests, no extra deps  |
| [ESLint](https://github.com/eslint/eslint)              | MIT        | `npm run lint`                                        |
| [Prettier](https://github.com/prettier/prettier)        | MIT        | `npm run format:check`                                |
| [Playwright](https://github.com/microsoft/playwright)   | Apache-2.0 | `npm run e2e` — real Chromium with a synthetic camera |
| [GitHub Actions](https://github.com/actions)            | MIT        | CI: quality, e2e, APK build, CodeQL, Dependabot       |

## Ideas borrowed from other projects

No source code was copied from these; the patterns were studied and reimplemented
against this app's constraints.

- **[google-ai-edge/mediapipe](https://github.com/google-ai-edge/mediapipe)** and the
  [Tasks web demos](https://codepen.io/mediapipe-preview) — the `FilesetResolver` →
  `createFromOptions` → `detectForVideo`/`segmentForVideo` sequence, and the
  confidence-mask → `destination-in` compositing approach behind the AI background blur.
- **[google-ai-edge/mediapipe-samples](https://github.com/google-ai-edge/mediapipe-samples)** —
  treating a lost face as "cut the feed" rather than reusing the last frame.
- **[jorel13/face-puppet](https://github.com/jorel13/face-puppet)** (MIT) — a browser
  face-puppet rig that ships a _"Swap left/right eyes"_ toggle. That was the hint that
  MediaPipe's `eyeBlinkLeft`/`eyeBlinkRight` are named from the subject's point of view
  and invert in a mirrored preview; the avatar here maps them accordingly and a test
  pins the behaviour.
- **[fifixu01/face-analyzer](https://github.com/fifixu01/face-analyzer)** — a clean
  example of a framework-free MediaPipe webcam loop with local-only processing, which
  informed the module split (`vision`, `tracker`, `renderer`, `buffer`).
- **[MDN Web Docs](https://developer.mozilla.org/)** — `createImageBitmap()` resize
  options, `CanvasRenderingContext2D.filter`, and `globalCompositeOperation` semantics
  used for the person cutout.
- **Android developer docs** — [Picture-in-Picture](https://developer.android.com/develop/ui/views/picture-in-picture),
  [foreground service types](https://developer.android.com/develop/background-work/services/fgs/service-types)
  and the Android 14 behaviour that shaped the service in `android-patches/`.

## Not used, but evaluated

- [jeelizFaceFilter](https://github.com/jeeliz/jeelizFaceFilter) (Apache-2.0) — a strong
  WebGL face tracker; not adopted because MediaPipe already ships the blendshapes this
  avatar needs, and running two trackers would halve the frame budget.
- Commercial face-effect SDKs (Banuba, Visage, BytePlus) — excluded on licence cost;
  the brief was free tooling.
