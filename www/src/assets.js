import { MEDIAPIPE_CDN } from "./config.js";

/**
 * Asset locations.
 *
 * `scripts/vendor-mediapipe.mjs` copies the runtime and the models into
 * `www/vendor/mediapipe/` at build time so the installed APK works offline.
 * When that has not run (plain `npm run serve`), every URL falls back to the
 * public CDN, so development needs no extra setup.
 */
const LOCAL_ROOT = new URL("../vendor/mediapipe/", import.meta.url);

export function localAsset(path) {
  return new URL(path, LOCAL_ROOT).href;
}

export function cdnAsset(path) {
  return `${MEDIAPIPE_CDN}/${path}`;
}

/** Candidate URLs for an asset, most-local first. */
export function candidates(path) {
  return [localAsset(path), cdnAsset(path)];
}

/** True when the vendored runtime is present (set by the vendor script). */
export const vendored = LOCAL_ROOT.href;
