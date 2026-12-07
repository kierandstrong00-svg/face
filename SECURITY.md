# Security policy

## Reporting

Please report vulnerabilities privately via GitHub's **Security → Report a
vulnerability** flow rather than a public issue. Expect an acknowledgement within a
few days.

## Scope worth knowing about

- **Nothing leaves the device.** Camera frames, landmarks and masks are processed in
  the WebView; the only network traffic is fetching the MediaPipe runtime and models
  (removed by `npm run vendor`, which bundles them into the APK).
- **MediaPipe metrics.** Google's MediaPipe Tasks runtime may send anonymous
  performance metrics to Google. See `LICENSES/MediaPipe-NOTICE.txt` for the vendor's
  own privacy notice; if you ship this app commercially, review it and consider
  disclosing it.
- **Permissions.** Camera, microphone and notifications are requested at the moment
  they are needed, never at launch.
- **Debug builds** use the Android debug keystore. Anything you intend to distribute
  needs its own release keystore and `assembleRelease`.

## Static analysis

`npm run lint` (ESLint) runs on every PR. CodeQL is configured in
`.github/workflows/codeql.yml` but only runs on demand/weekly: code scanning needs
GitHub Advanced Security on private repositories. Enable it under
**Settings → Code security**, then add the `push`/`pull_request` triggers back.

## Supported versions

`main` only; this is an app, not a library.
