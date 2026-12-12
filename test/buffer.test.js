import assert from "node:assert/strict";
import { describe, it } from "node:test";

import { FrameDelayBuffer } from "../www/src/buffer.js";
import { createBitmapFactory, createCanvasFactory } from "./helpers/fakes.mjs";

function makeBuffer(overrides = {}) {
  const createBitmap = overrides.createBitmap || createBitmapFactory();
  return {
    buffer: new FrameDelayBuffer({
      width: 720,
      height: 1280,
      scale: 1,
      delayMs: 1500,
      createBitmap,
      createCanvas: createCanvasFactory(),
      ...overrides,
    }),
    createBitmap,
  };
}

describe("FrameDelayBuffer", () => {
  it("holds frames until they are older than the delay", async () => {
    const { buffer } = makeBuffer();
    const source = {};

    for (let i = 0; i < 50; i++) await buffer.push(source, i * 33);
    assert.equal(buffer.length, 50);

    const drawn = [];
    const draw = (bitmap) => drawn.push(bitmap);

    // 1499 ms after the first frame: still too fresh to show.
    assert.equal(buffer.present(1499, draw), false);
    assert.equal(drawn.length, 0);

    // 1516 ms: the first couple of frames have expired.
    assert.equal(buffer.present(1516, draw), true);
    assert.ok(drawn.length >= 1);
  });

  it("keeps at most delayMs worth of frames as time advances", async () => {
    const { buffer, createBitmap } = makeBuffer();
    const source = {};

    for (let at = 0; at <= 10_000; at += 33) {
      await buffer.push(source, at);
      buffer.present(at, () => {});
    }

    // 1500 ms / 33 ms ≈ 45 frames, never unbounded growth.
    assert.ok(buffer.length <= 47, `buffer grew to ${buffer.length}`);
    assert.equal(createBitmap.stats.created, createBitmap.stats.closed + buffer.length);
  });

  it("discard() frees expired frames without drawing them", async () => {
    const { buffer } = makeBuffer();
    for (let i = 0; i < 10; i++) await buffer.push({}, i * 100);

    assert.equal(buffer.discard(3000), true);
    assert.equal(buffer.length, 0);
    assert.equal(buffer.length, 0);
  });

  it("purge() closes every buffered bitmap", async () => {
    const { buffer, createBitmap } = makeBuffer();
    for (let i = 0; i < 5; i++) await buffer.push({}, i);

    buffer.purge();
    assert.equal(buffer.length, 0);
    assert.equal(createBitmap.stats.closed, 5);
  });

  it("downscales the buffer on low-memory devices", async () => {
    const { buffer } = makeBuffer({ scale: 0.5 });
    assert.equal(buffer.bufferWidth, 360);
    assert.equal(buffer.bufferHeight, 640);
  });

  it("falls back to a scratch canvas when resize options are unsupported", async () => {
    const createBitmap = createBitmapFactory({ rejectResize: true });
    const { buffer } = makeBuffer({ createBitmap, scale: 0.5 });

    await buffer.push({}, 0);
    await buffer.push({}, 33);

    assert.equal(buffer.resizeSupported, false);
    // One rejected attempt, then plain bitmaps from the scratch canvas.
    assert.equal(createBitmap.stats.resizeCalls, 1);
    assert.equal(createBitmap.stats.created, 2);
  });

  it("reports buffer fill progress", async () => {
    const { buffer } = makeBuffer();
    assert.equal(buffer.progress(0), 0);
    await buffer.push({}, 0);
    assert.equal(buffer.progress(750), 0.5);
    assert.equal(buffer.progress(5000), 1);
  });
});
