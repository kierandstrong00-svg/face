import assert from "node:assert/strict";
import { describe, it } from "node:test";

import { paintWipe, Renderer } from "../www/src/renderer.js";
import { createCanvasFactory, createFakeContext } from "./helpers/fakes.mjs";

const WIDTH = 720;
const HEIGHT = 1280;

function makeRenderer(options = {}) {
  const ctx = createFakeContext("output");
  const createCanvas = createCanvasFactory();
  const video = { videoWidth: 720, videoHeight: 1280 };
  const renderer = new Renderer({ ctx, video, createCanvas, width: WIDTH, height: HEIGHT, ...options });
  return { renderer, ctx, createCanvas };
}

const track = {
  cx: 360,
  cy: 500,
  scale: 1,
  roll: 0,
  jaw: 0.2,
  blinkScreenLeft: 0,
  blinkScreenRight: 0,
};

describe("Renderer", () => {
  it("paints a wipe with the title and subtitle", () => {
    const { renderer, ctx } = makeRenderer();
    renderer.wipe("FACE LOST", "no face detected");

    const texts = ctx.calls.filter((c) => c.fn === "fillText").map((c) => c.args[0]);
    assert.deepEqual(texts, ["FACE LOST", "no face detected"]);
    assert.ok(ctx.calls.some((c) => c.fn === "fillRect"));
  });

  it("uses chroma green for wipes and backgrounds when enabled", () => {
    const { renderer, ctx } = makeRenderer();
    renderer.setOptions({ chroma: true });
    renderer.wipe("PANIC", "");

    assert.ok(
      ctx.calls.some((c) => c.fn === "fillRect"),
      "wipe should fill the frame"
    );
    assert.equal(ctx.props.fillStyle, "#00ff00");

    // Chroma wipes carry no text so the green is clean for keying.
    assert.equal(ctx.calls.filter((c) => c.fn === "fillText").length, 0);
  });

  it("stamps the AI watermark on every composed frame", () => {
    const { renderer, ctx } = makeRenderer();
    renderer.scene(track);
    const texts = ctx.calls.filter((c) => c.fn === "fillText").map((c) => c.args[0]);
    assert.ok(texts.includes("AI AVATAR"));
  });

  it("draws the avatar around the tracked head position", () => {
    const { renderer, ctx } = makeRenderer();
    renderer.scene({ ...track, cx: 123, cy: 456 });

    const transform = ctx.calls.find((c) => c.fn === "translate" && c.args[0] === 123);
    assert.ok(transform, "avatar should be translated to the tracked position");
    assert.ok(ctx.calls.some((c) => c.fn === "translate" && c.args[1] === 456));
  });

  it("blurs the whole frame when blur is on but no mask is available", () => {
    const { renderer, ctx } = makeRenderer();
    renderer.setOptions({ mode: "mask", blur: true });
    renderer.scene(track);

    assert.equal(renderer.hasMask, false);
    assert.equal(ctx.props.filter, "none", "filter should be reset after drawing");
    assert.ok(ctx.props.filter === "none");
  });

  it("composites the person over a blurred background when a mask exists", () => {
    const { renderer, ctx, createCanvas } = makeRenderer();
    renderer.setOptions({ mode: "mask", blur: true });

    // 2x2 mask: left column is background, right column is person.
    const values = new Float32Array([0, 0, 1, 1]);
    renderer.setMask(values, 2, 2);
    assert.equal(renderer.hasMask, true);

    renderer.scene(track);

    // The mask canvas (2x2) is created first, the full-size person layer next.
    const personCanvas = createCanvas.canvases.find((c) => c.width === WIDTH && c.height === HEIGHT);
    assert.ok(personCanvas, "a full-size person layer should be allocated");
    const personCtx = personCanvas.context;
    assert.ok(
      personCtx.calls.some((c) => c.fn === "drawImage"),
      "person layer should draw the camera frame"
    );
    assert.equal(personCtx.props.globalCompositeOperation, "source-over", "composite mode restored");
    assert.ok(
      ctx.calls.some((c) => c.fn === "drawImage" && c.args[0] === personCanvas),
      "person layer should be drawn onto the output"
    );
  });

  it("writes mask alpha from float confidences and byte categories", () => {
    const { renderer } = makeRenderer();
    renderer.setMask(new Float32Array([0, 0.5, 1, 0]), 2, 2);
    const pixels = renderer._maskImageData.data;
    assert.equal(pixels[3], 0);
    assert.equal(pixels[7], 128);
    assert.equal(pixels[11], 255);

    renderer.setMask(new Uint8Array([255, 0, 0, 0]), 2, 2);
    assert.equal(renderer._maskImageData.data[3], 255);
  });

  it("paints wipes onto an arbitrary context", () => {
    const ctx = createFakeContext("other");
    paintWipe(ctx, { width: 100, height: 200, title: "HELLO" });
    assert.ok(ctx.calls.some((c) => c.fn === "fillRect"));
    assert.equal(ctx.calls.filter((c) => c.fn === "fillText")[0].args[0], "HELLO");
  });
});
