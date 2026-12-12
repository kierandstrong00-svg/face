import assert from "node:assert/strict";
import { describe, it } from "node:test";

import { FaceTracker } from "../www/src/tracker.js";
import { makeFace, NO_BLINKS } from "./helpers/fakes.mjs";

const WIDTH = 720;
const HEIGHT = 1280;

function tracker() {
  return new FaceTracker({ width: WIDTH, height: HEIGHT });
}

describe("FaceTracker", () => {
  it("starts invalid so the UI can shield before any face is seen", () => {
    assert.equal(tracker().valid, false);
    assert.equal(tracker().msSinceSeen(0), Number.POSITIVE_INFINITY);
  });

  it("puts a level mirrored face at roll 0 and the centre of the frame", () => {
    const t = tracker();
    // Subject's right eye at x=0.42 -> mirrored to x=0.58 of the screen.
    t.update(makeFace(), NO_BLINKS, 1000, 16);

    assert.ok(Math.abs(t.roll) < 1e-6, `roll was ${t.roll}`);
    assert.ok(Math.abs(t.cx - WIDTH / 2) < 1, `cx was ${t.cx}`);

    const eyeSpan = 0.16 * WIDTH; // 0.58 - 0.42
    assert.ok(Math.abs(t.scale - eyeSpan / 135) < 0.02, `scale was ${t.scale}`);
  });

  it("mirrors the horizontal position", () => {
    const t = tracker();
    const face = makeFace({ rightEye: { x: 0.2, y: 0.4 }, leftEye: { x: 0.36, y: 0.4 } });
    t.update(face, NO_BLINKS, 1000, 16);
    // Mirrored centre is around (1 - 0.28) * 720.
    assert.ok(Math.abs(t.cx - 0.72 * WIDTH) < 2, `cx was ${t.cx}`);
  });

  it("tracks head tilt in screen space", () => {
    const t = tracker();
    // Subject's right eye sits higher in the camera image. Mirroring puts it on
    // the right of the preview, so the head leans anticlockwise on screen and
    // the avatar must rotate by the same (negative) angle.
    const tilted = makeFace({
      rightEye: { x: 0.42, y: 0.38 },
      leftEye: { x: 0.58, y: 0.46 },
    });
    t.update(tilted, NO_BLINKS, 1000, 16);

    const expected = Math.atan2((0.38 - 0.46) * HEIGHT, (0.58 - 0.42) * WIDTH);
    assert.ok(Math.abs(t.roll - expected) < 1e-6, `roll was ${t.roll}, expected ${expected}`);
    assert.ok(t.roll < 0, "a screen-right eye that is higher means a negative roll");
  });

  it("swaps blink channels because the preview is mirrored", () => {
    const t = tracker();
    // MediaPipe names blendshapes from the subject's point of view; the
    // subject's left eye lands on the right of a mirrored preview.
    t.update(
      makeFace(),
      [
        { categoryName: "jawOpen", score: 0 },
        { categoryName: "eyeBlinkLeft", score: 1 },
        { categoryName: "eyeBlinkRight", score: 0 },
      ],
      1000,
      100
    );

    assert.ok(t.blinkScreenRight > 0.8, `right blink was ${t.blinkScreenRight}`);
    assert.ok(t.blinkScreenLeft < 0.2, `left blink was ${t.blinkScreenLeft}`);
  });

  it("smooths instead of snapping", () => {
    const t = tracker();
    t.update(makeFace(), NO_BLINKS, 0, 16);
    const firstCx = t.cx;

    const moved = makeFace({ rightEye: { x: 0.22, y: 0.42 }, leftEye: { x: 0.38, y: 0.42 } });
    t.update(moved, NO_BLINKS, 33, 16);

    assert.notEqual(t.cx, firstCx);
    assert.ok(t.cx < 0.78 * WIDTH, "should move towards the new target, not jump past it");
  });

  it("rejects unusable landmarks", () => {
    const t = tracker();
    assert.equal(t.update(null, NO_BLINKS, 0, 16), false);
    const collapsed = makeFace({ rightEye: { x: 0.5, y: 0.5 }, leftEye: { x: 0.5, y: 0.5 } });
    assert.equal(t.update(collapsed, NO_BLINKS, 0, 16), false);
    assert.equal(t.valid, false);
  });

  it("reports time since the face was last tracked", () => {
    const t = tracker();
    t.update(makeFace(), NO_BLINKS, 500, 16);
    assert.equal(t.msSinceSeen(650), 150);
    t.reset();
    assert.equal(t.msSinceSeen(650), Number.POSITIVE_INFINITY);
  });
});
