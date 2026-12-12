import assert from "node:assert/strict";
import { after, before, describe, it } from "node:test";

import { createBitmapFactory, makeFace, NO_BLINKS } from "./helpers/fakes.mjs";
import { installDom } from "./helpers/dom.mjs";

/**
 * Drives the real app shell (`createApp`) with fake AI tasks and a manually
 * pumped animation frame clock — the closest thing to the WebView short of a
 * browser.
 */
describe("app shell", () => {
  let dom;
  let createApp;
  let clock;
  let rafQueue;
  let bitmapFactory;

  before(async () => {
    ({ createApp } = await import("../www/src/main.js"));
  });

  after(() => dom.restore());

  function makeVision({ detectFaces = true } = {}) {
    return {
      async createFaceLandmarker() {
        return {
          detectForVideo() {
            if (!detectFaces) return { faceLandmarks: [] };
            return {
              faceLandmarks: [makeFace()],
              faceBlendshapes: [{ categories: NO_BLINKS }],
            };
          },
        };
      },
      async createSelfieSegmenter() {
        return {
          segmentForVideo() {
            return {
              confidenceMasks: [
                { width: 2, height: 2, getAsFloat32Array: () => new Float32Array([0, 0, 1, 1]) },
              ],
            };
          },
        };
      },
    };
  }

  function makeNative() {
    return {
      available: false,
      getStatus: async () => ({ sdkInt: 33, pipSupported: true, cameraPermission: true }),
      requestCameraPermissions: async () => ({ camera: "granted" }),
      requestNotificationPermissions: async () => ({}),
      startForeground: async () => {},
      stopForeground: async () => {},
      enterPip: async () => {},
      armAutoPip: async () => {},
      onPipChange: () => () => {},
    };
  }

  function boot({ detectFaces = true } = {}) {
    // Every test gets its own DOM: createApp binds listeners to the elements
    // that exist at call time, and sharing them leaks handlers between tests.
    if (dom) dom.restore();
    dom = installDom();

    clock = 0;
    rafQueue = [];
    bitmapFactory = createBitmapFactory();

    const app = createApp({
      vision: makeVision({ detectFaces }),
      native: makeNative(),
      createCanvas: () => dom.document.createElement("canvas"),
      createBitmap: bitmapFactory,
      memoryGb: 8,
      now: () => clock,
      raf: (cb) => {
        rafQueue.push(cb);
        return rafQueue.length;
      },
      caf: () => {
        rafQueue = [];
      },
    });

    return app;
  }

  async function pump(frames, step = 1000 / 60) {
    for (let i = 0; i < frames; i++) {
      clock += step;
      dom.video.currentTime += step / 1000;
      const queue = rafQueue;
      rafQueue = [];
      for (const cb of queue) cb(clock);
      // Let the async tick() (which awaits bitmap creation) settle.
      await new Promise((resolve) => setImmediate(resolve));
    }
  }

  const status = () => dom.elements.get("statusBadge").textContent;

  it("boots into an idle, shielding state", () => {
    const app = boot();
    assert.equal(app.state.running, false);
    assert.equal(status(), "IDLE");
    assert.equal(app.buffer.length, 0);
  });

  it("fills the 1.5 s buffer before showing live frames", async () => {
    const app = boot();
    await app.start();

    await pump(60); // 1 s
    assert.ok(app.state.running);
    assert.ok(app.bufferFrames > 20, `buffer should be filling (${app.bufferFrames})`);

    await pump(40); // past the 1.5 s mark
    assert.match(status(), /SAFE/);
    assert.ok(app.bufferFrames <= 50, `buffer should stay bounded (${app.bufferFrames})`);
  });

  it("keeps memory flat over a long session", async () => {
    const app = boot();
    await app.start();
    await pump(400); // ~6.7 s at 60 Hz

    assert.ok(app.bufferFrames <= 50, `buffer grew to ${app.bufferFrames}`);
    assert.equal(bitmapFactory.stats.created, bitmapFactory.stats.closed + app.bufferFrames);
  });

  it("cuts to the shield when the face is lost and recovers afterwards", async () => {
    const app = boot();
    await app.start();
    await pump(120);

    app.state.landmarker.detectForVideo = () => ({ faceLandmarks: [] });
    await pump(120);
    assert.match(status(), /FACE LOST/);

    app.state.landmarker.detectForVideo = () => ({
      faceLandmarks: [makeFace()],
      faceBlendshapes: [{ categories: NO_BLINKS }],
    });
    await pump(120);
    assert.match(status(), /SAFE/);
  });

  it("panic wipes the buffer and bypasses the delay without leaking memory", async () => {
    const app = boot();
    await app.start();
    await pump(120);

    dom.elements.get("btnPanic").click();
    assert.equal(app.state.panic, true);

    await pump(300); // 5 s locked
    assert.match(status(), /PANIC/);
    assert.ok(app.bufferFrames <= 50, `buffer grew while locked (${app.bufferFrames})`);
    assert.equal(bitmapFactory.stats.created, bitmapFactory.stats.closed + app.bufferFrames);
  });

  it("stops cleanly and frees every buffered frame", async () => {
    const app = boot();
    await app.start();
    await pump(120);

    app.stop();
    assert.equal(app.state.running, false);
    assert.equal(app.bufferFrames, 0);
    assert.equal(bitmapFactory.stats.created, bitmapFactory.stats.closed);
    assert.equal(status(), "STOPPED");
  });

  it("uses the segmenter for AI background blur and reuses its mask", async () => {
    const app = boot();
    dom.elements.get("btnMode").click(); // AR mask mode: the camera is visible
    dom.elements.get("btnBlur").click();
    assert.equal(app.state.blur, true);

    await app.start();
    await pump(120);

    assert.ok(app.state.segmenter, "segmenter should be created when blur is on");
    assert.equal(app.renderer.hasMask, true, "person mask should reach the renderer");
    assert.match(dom.elements.get("btnBlur").textContent, /On \(AI\)/);
  });

  it("falls back to full-frame blur when segmentation is unavailable", async () => {
    if (dom) dom.restore();
    dom = installDom();
    clock = 0;
    bitmapFactory = createBitmapFactory();

    // Simulate a device where the segmenter model cannot be initialised.
    const vision = {
      async createFaceLandmarker() {
        return {
          detectForVideo: () => ({
            faceLandmarks: [makeFace()],
            faceBlendshapes: [{ categories: NO_BLINKS }],
          }),
        };
      },
      async createSelfieSegmenter() {
        throw new Error("model missing");
      },
    };
    const app = createApp({
      vision,
      native: makeNative(),
      createCanvas: () => dom.document.createElement("canvas"),
      createBitmap: bitmapFactory,
      memoryGb: 8,
      now: () => clock,
      raf: () => 1,
      caf: () => {},
    });

    await app.start();
    dom.elements.get("btnBlur").click();
    // Let the async ensureSegmenter() rejection settle.
    await new Promise((resolve) => setImmediate(resolve));

    assert.equal(app.state.segmentUnavailable, true);
    assert.equal(app.renderer.hasMask, false, "no mask means plain blur");
    assert.match(dom.elements.get("banner").textContent, /full-frame blur/i);
  });

  it("surfaces a camera failure instead of pretending to run", async () => {
    const app = boot();
    Object.defineProperty(globalThis.navigator, "mediaDevices", {
      configurable: true,
      value: {
        getUserMedia: async () => {
          const error = new Error("denied");
          error.name = "NotAllowedError";
          throw error;
        },
      },
    });

    await app.start();
    assert.equal(app.state.running, false);
    assert.equal(status(), "ERROR");
    assert.match(dom.elements.get("banner").textContent, /denied/i);
  });
});
