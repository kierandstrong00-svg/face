import { MEDIAPIPE_CDN, MODELS } from "./config.js";
import { candidates, localAsset } from "./assets.js";

/**
 * MediaPipe Tasks Vision loader.
 *
 * Resolution order for both the WASM runtime and the models is
 * "vendored copy first, CDN second", so the installed APK works with no network
 * while `npm run serve` still works without vendoring.
 */

let modulePromise = null;

/** @returns {Promise<typeof import("@mediapipe/tasks-vision")>} */
export function loadVisionModule() {
  if (!modulePromise) {
    modulePromise = import(localAsset("vision_bundle.mjs")).catch((error) => {
      console.info("StreamMask: vendored MediaPipe runtime missing, using CDN", error?.message);
      return import(`${MEDIAPIPE_CDN}/vision_bundle.mjs`);
    });
  }
  return modulePromise;
}

function wasmBases() {
  return [localAsset("wasm"), `${MEDIAPIPE_CDN}/wasm`];
}

/**
 * Try every (runtime, model) combination before giving up.
 * @param {string} modelFile
 * @param {(mod: any, fileset: any, modelUrl: string) => Promise<any>} create
 */
async function createTask(modelFile, create) {
  const mod = await loadVisionModule();
  const errors = [];
  const bases = wasmBases();
  const models = candidates(modelFile);

  for (const modelUrl of models) {
    for (const base of bases) {
      try {
        const fileset = await mod.FilesetResolver.forVisionTasks(base);
        return await create(mod, fileset, modelUrl);
      } catch (error) {
        errors.push(error);
      }
    }
  }

  const last = errors[errors.length - 1];
  throw new Error(last?.message || "MediaPipe task could not be initialised");
}

/**
 * Face Landmarker (478 landmarks + 52 blendshapes), GPU with CPU fallback.
 * @returns {Promise<any>}
 */
export function createFaceLandmarker() {
  return createTask(MODELS.faceLandmarker.file, async (mod, fileset, modelUrl) => {
    const options = (delegate) => ({
      baseOptions: { modelAssetPath: modelUrl, delegate },
      runningMode: "VIDEO",
      numFaces: 1,
      outputFaceBlendshapes: true,
      minFaceDetectionConfidence: 0.5,
      minFacePresenceConfidence: 0.5,
      minTrackingConfidence: 0.5,
    });

    try {
      return await mod.FaceLandmarker.createFromOptions(fileset, options("GPU"));
    } catch (gpuError) {
      console.info("StreamMask: GPU delegate unavailable, using CPU", gpuError?.message);
      return mod.FaceLandmarker.createFromOptions(fileset, options("CPU"));
    }
  });
}

/**
 * Selfie segmenter: soft person/background confidence mask used for AI
 * background blur. Optional — the app falls back to whole-frame blur.
 * @returns {Promise<any>}
 */
export function createSelfieSegmenter() {
  return createTask(MODELS.selfieSegmenter.file, async (mod, fileset, modelUrl) => {
    const options = (delegate) => ({
      baseOptions: { modelAssetPath: modelUrl, delegate },
      runningMode: "VIDEO",
      outputCategoryMask: false,
      outputConfidenceMasks: true,
    });

    try {
      return await mod.ImageSegmenter.createFromOptions(fileset, options("GPU"));
    } catch (gpuError) {
      console.info("StreamMask: segmenter GPU delegate unavailable, using CPU", gpuError?.message);
      return mod.ImageSegmenter.createFromOptions(fileset, options("CPU"));
    }
  });
}
