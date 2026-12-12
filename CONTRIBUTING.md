# Contributing

Thanks for helping out. This project is small enough to stay boring on purpose.

## Setup

```bash
npm install
npm run serve        # http://localhost:4173 (camera needs localhost or HTTPS)
npm test             # unit + app-shell tests, no browser required
npm run lint
npm run format:check
npm run vendor       # optional: bundle MediaPipe into www/vendor for offline testing
npm run e2e          # optional: real Chromium; run `npx playwright install chromium` once
```

Android work additionally needs JDK 17 and the Android SDK:

```bash
npx cap add android && npx cap sync android
bash android-patches/apply.sh
cd android && ./gradlew assembleDebug
```

## Layout

- `www/src/*.js` — the app, split into testable units (`buffer`, `tracker`, `renderer`,
  `vision`, `native`). Keep DOM access in `main.js` so the rest stays unit-testable.
- `www/index.html` — markup and styles only.
- `android-patches/` — every native change. `android/` is generated and gitignored, so
  **never edit it**: put the change in a patch file and update `apply.sh`.
- `test/` — `node:test` suites. Anything timing-, memory- or mirroring-related deserves
  a test; those are the bugs this codebase actually had.

## Rules of the road

1. `npm run verify` must pass (lint + format + tests).
2. A change to the frame pipeline must keep the privacy invariant: **nothing reaches the
   screen before it is `DELAY_MS` old**, and panic must bypass that delay.
3. Buffered frames are `ImageBitmap`s — close them. Tests assert `created === closed + buffered`.
4. Keep the APK offline-capable: new runtime assets belong in `scripts/vendor-mediapipe.mjs`.
5. Attribution: new third-party code or assets go into `CREDITS.md` with their licence.

## Commits and PRs

Conventional-ish subjects ("Fix …", "Add …"), one concern per PR, and fill in the PR
template — the "how did you verify this" section is not optional.
