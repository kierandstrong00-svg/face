/**
 * Static configuration for the StreamMask web layer.
 *
 * Everything the renderer and the AI pipeline need is defined here so the
 * numbers can be tuned (or overridden in tests) without hunting through code.
 */

/** Output resolution. 9:16 portrait, small enough for mid-range phones. */
export const WIDTH = 720;
export const HEIGHT = 1280;

/** Anti-leak buffer depth: nothing reaches the screen before it is this old. */
export const DELAY_MS = 1500;

/** How long a lost face is tolerated before the feed is cut. */
export const FACE_LOST_GRACE_MS = 400;

/** Pipeline ceiling. A 60 fps camera would double memory for no visual gain. */
export const MIN_FRAME_INTERVAL_MS = 30;

/** Person segmentation is expensive (~30-70 ms), so it refreshes ~10x/second. */
export const SEGMENT_INTERVAL_MS = 100;

/** Distance between the avatar's eye centres at scale 1, in output pixels. */
export const AVATAR_EYE_DISTANCE = 135;

/**
 * MediaPipe Tasks Vision, pinned.
 *
 * 1.x ships ~15 MB per WASM variant (30 MB total) versus ~9 MB here (19 MB
 * total), and this app bundles the runtime for offline use. Revisit when the
 * runtime shrinks or when the APK size budget allows it.
 */
export const MEDIAPIPE_VERSION = "0.10.14";
export const MEDIAPIPE_CDN = `https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@${MEDIAPIPE_VERSION}`;
export const MODEL_CDN = "https://storage.googleapis.com/mediapipe-models";

export const MODELS = {
  faceLandmarker: {
    file: "face_landmarker.task",
    cdn: `${MODEL_CDN}/face_landmarker/face_landmarker/float16/1/face_landmarker.task`,
  },
  selfieSegmenter: {
    file: "selfie_segmenter.tflite",
    cdn: `${MODEL_CDN}/image_segmenter/selfie_segmenter/float16/1/selfie_segmenter.tflite`,
  },
};

/** Avatar/brand palette, shared by the renderer and the icon generator. */
export const PALETTE = {
  ink: "#09090b",
  shell: "#111827",
  visor: "#0b1220",
  accent: "#38bdf8",
  mouth: "#f43f5e",
  chroma: "#00ff00",
  stage: "#0f172a",
};
