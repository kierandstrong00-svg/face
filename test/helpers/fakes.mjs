/**
 * Test doubles for the DOM/canvas bits the pipeline depends on, so the real
 * modules can run unmodified under `node --test`.
 */

const NOOP = () => {};

/** A 2D context stand-in that records every call it receives. */
export function createFakeContext(label = "ctx") {
  const calls = [];
  const props = {};
  const target = { label };

  return new Proxy(target, {
    get(obj, prop) {
      if (typeof prop === "symbol") return undefined;
      if (prop === "calls") return calls;
      if (prop === "props") return props;
      if (prop === "createImageData") {
        return (width, height) => ({
          width,
          height,
          data: new Uint8ClampedArray(width * height * 4),
        });
      }
      if (prop === "getImageData") {
        return (x, y, width, height) => ({
          width,
          height,
          data: new Uint8ClampedArray(width * height * 4),
        });
      }
      if (prop in obj) return obj[prop];
      return (...args) => {
        calls.push({ fn: prop, args });
      };
    },
    set(obj, prop, value) {
      props[prop] = value;
      obj[prop] = value;
      return true;
    },
  });
}

/** A canvas stand-in with its own recording context. */
export function createFakeCanvas(width = 0, height = 0, label = "canvas") {
  const context = createFakeContext(label);
  return {
    width,
    height,
    label,
    getContext() {
      return context;
    },
    get context() {
      return context;
    },
  };
}

export function createCanvasFactory() {
  const canvases = [];
  const factory = (width = 0, height = 0) => {
    const canvas = createFakeCanvas(width, height, `canvas-${canvases.length}`);
    canvases.push(canvas);
    return canvas;
  };
  factory.canvases = canvases;
  return factory;
}

/**
 * ImageBitmap factory that tracks lifecycle, i.e. proves frames are freed.
 * Pass `rejectResize: true` to emulate a WebView without resize options.
 */
export function createBitmapFactory({ rejectResize = false } = {}) {
  const stats = { created: 0, closed: 0, resizeCalls: 0 };

  const factory = async (source, options) => {
    if (options) {
      stats.resizeCalls++;
      if (rejectResize) throw new Error("resize options unsupported");
    }
    stats.created++;
    let open = true;
    return {
      source,
      options,
      close() {
        if (open) {
          open = false;
          stats.closed++;
        }
      },
      get closed() {
        return !open;
      },
    };
  };

  factory.stats = stats;
  return factory;
}

/** Build a 478-point landmark array with two eyes at the given positions. */
export function makeFace({ rightEye = { x: 0.42, y: 0.42 }, leftEye = { x: 0.58, y: 0.42 } } = {}) {
  const landmarks = Array.from({ length: 478 }, () => ({ x: 0.5, y: 0.5, z: 0 }));
  landmarks[33] = { x: rightEye.x, y: rightEye.y, z: 0 };
  landmarks[263] = { x: leftEye.x, y: leftEye.y, z: 0 };
  landmarks[1] = { x: 0.5, y: 0.5, z: 0 };
  return landmarks;
}

export const NO_BLINKS = [
  { categoryName: "jawOpen", score: 0 },
  { categoryName: "eyeBlinkLeft", score: 0 },
  { categoryName: "eyeBlinkRight", score: 0 },
];

export { NOOP };
