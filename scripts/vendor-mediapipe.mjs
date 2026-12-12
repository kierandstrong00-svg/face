#!/usr/bin/env node
/**
 * Bundles the MediaPipe runtime and models into `www/vendor/mediapipe/` so the
 * installed APK works offline (and CI e2e needs no CDN).
 *
 *   node scripts/vendor-mediapipe.mjs              # runtime + models
 *   node scripts/vendor-mediapipe.mjs --no-models  # runtime only (fast)
 *   node scripts/vendor-mediapipe.mjs --strict     # fail if a model is missing
 *
 * Asset layout matches `www/src/assets.js`:
 *   vision_bundle.mjs, wasm/, face_landmarker.task, selfie_segmenter.tflite
 */
import { copyFile, mkdir, readdir, stat, writeFile } from "node:fs/promises";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

import { MEDIAPIPE_VERSION, MODELS } from "../www/src/config.js";

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const PACKAGE = join(ROOT, "node_modules/@mediapipe/tasks-vision");
const OUT = join(ROOT, "www/vendor/mediapipe");

const args = new Set(process.argv.slice(2));
const withModels = !args.has("--no-models");
const strict = args.has("--strict");

async function copyRuntime() {
  await mkdir(join(OUT, "wasm"), { recursive: true });

  const bundle = join(PACKAGE, "vision_bundle.mjs");
  await copyFile(bundle, join(OUT, "vision_bundle.mjs"));

  const wasmDir = join(PACKAGE, "wasm");
  const files = await readdir(wasmDir);
  for (const file of files) {
    if (file.endsWith(".wasm") || file.endsWith(".js")) {
      await copyFile(join(wasmDir, file), join(OUT, "wasm", file));
    }
  }

  // Apache-2.0 requires the licence and notices to travel with the runtime.
  // Older versions of the package ship none, so fall back to the repository copy.
  const licences = [
    ["LICENSE", join(ROOT, "LICENSES/Apache-2.0.txt")],
    ["NOTICE", join(ROOT, "LICENSES/MediaPipe-NOTICE.txt")],
  ];
  for (const [name, fallback] of licences) {
    try {
      await copyFile(join(PACKAGE, name), join(OUT, name));
    } catch {
      await copyFile(fallback, join(OUT, name));
    }
  }

  return files.filter((f) => f.endsWith(".wasm")).length;
}

async function downloadModel({ file, cdn }) {
  const target = join(OUT, file);
  try {
    const existing = await stat(target);
    if (existing.size > 1024) return { file, bytes: existing.size, cached: true };
  } catch {
    /* not cached yet */
  }

  try {
    const response = await fetch(cdn);
    if (!response.ok) throw new Error(`HTTP ${response.status}`);
    const buffer = Buffer.from(await response.arrayBuffer());
    if (buffer.byteLength < 1024) throw new Error("suspiciously small download");
    await writeFile(target, buffer);
    return { file, bytes: buffer.byteLength, cached: false };
  } catch (error) {
    if (strict) throw new Error(`could not download ${file} from ${cdn}: ${error.message}`);
    console.warn(`warn: ${file} not vendored (${error.message}) — the app will fall back to the CDN`);
    return { file, bytes: 0, failed: true };
  }
}

async function main() {
  console.log(`Vendoring MediaPipe Tasks Vision ${MEDIAPIPE_VERSION} into www/vendor/mediapipe`);

  const wasmVariants = await copyRuntime();
  const manifest = {
    version: MEDIAPIPE_VERSION,
    vendoredAt: new Date().toISOString(),
    wasmVariants,
    models: [],
  };

  if (withModels) {
    for (const model of Object.values(MODELS)) {
      const result = await downloadModel(model);
      manifest.models.push(result);
      if (!result.failed) {
        const mb = (result.bytes / 1024 / 1024).toFixed(1);
        console.log(`  ${result.file}: ${mb} MB${result.cached ? " (cached)" : ""}`);
      }
    }
  }

  await writeFile(join(OUT, "manifest.json"), `${JSON.stringify(manifest, null, 2)}\n`);
  console.log(`Done. ${wasmVariants} WASM variant(s) bundled.`);
}

main().catch((error) => {
  console.error(error.message);
  process.exit(1);
});
