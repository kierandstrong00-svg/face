## What changed

<!-- One or two sentences. Link the issue if there is one. -->

## Why

<!-- The user-visible or engineering reason. -->

## How it was verified

- [ ] `npm run verify` (lint + format + unit/app tests)
- [ ] `npm run e2e` (or CI's browser job)
- [ ] On a device / emulator, if native code changed

## Checklist

- [ ] Privacy invariant intact: nothing is shown before it is `DELAY_MS` old; panic still cuts instantly
- [ ] Buffered `ImageBitmap`s are closed (no leaks)
- [ ] Native changes live in `android-patches/`, not in generated `android/`
- [ ] New third-party code or assets added to `CREDITS.md` with their licence
