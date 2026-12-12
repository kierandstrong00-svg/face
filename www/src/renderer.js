import { HEIGHT, PALETTE, WIDTH } from "./config.js";

/**
 * Draws every frame that goes into the delay buffer, plus the privacy wipes.
 *
 * Two camera treatments are supported:
 *  - plain / whole-frame blur (cheap, no segmentation model)
 *  - AI background blur: the person is cut out with a segmentation mask and
 *    composited over a blurred copy of the frame (virtual-background style)
 */
export class Renderer {
  /**
   * @param {object} options
   * @param {CanvasRenderingContext2D} options.ctx target context
   * @param {HTMLVideoElement} options.video camera element
   * @param {() => HTMLCanvasElement} options.createCanvas
   * @param {number} [options.width]
   * @param {number} [options.height]
   */
  constructor({ ctx, video, createCanvas, width = WIDTH, height = HEIGHT }) {
    this.ctx = ctx;
    this.video = video;
    this.createCanvas = createCanvas;
    this.width = width;
    this.height = height;

    this.mode = "avatar"; // "avatar" | "mask"
    this.chroma = false;
    this.blur = false;
    this.avatarImage = null;
    this.track = null;

    this._person = null;
    this._maskCanvas = null;
    this._maskCtx = null;
    this._maskImageData = null;
    this.hasMask = false;
  }

  setOptions({ mode, chroma, blur, avatarImage } = {}) {
    if (mode === "avatar" || mode === "mask") this.mode = mode;
    if (typeof chroma === "boolean") this.chroma = chroma;
    if (typeof blur === "boolean") this.blur = blur;
    if (avatarImage !== undefined) this.avatarImage = avatarImage;
  }

  /**
   * Feed the latest person-confidence mask (0 = background, 1 = person).
   * @param {Float32Array|Uint8Array} values
   * @param {number} width
   * @param {number} height
   */
  setMask(values, width, height) {
    if (!values || !width || !height) return;
    if (!this._maskCanvas || this._maskCanvas.width !== width || this._maskCanvas.height !== height) {
      this._maskCanvas = this.createCanvas();
      this._maskCanvas.width = width;
      this._maskCanvas.height = height;
      this._maskCtx = this._maskCanvas.getContext("2d");
      this._maskImageData = this._maskCtx.createImageData(width, height);
    }

    const pixels = this._maskImageData.data;
    for (let i = 0; i < values.length; i++) {
      const o = i * 4;
      pixels[o] = 255;
      pixels[o + 1] = 255;
      pixels[o + 2] = 255;
      // Float masks are 0..1, category masks are 0..255.
      const alpha = values instanceof Float32Array ? values[i] * 255 : values[i];
      pixels[o + 3] = alpha < 0 ? 0 : alpha > 255 ? 255 : alpha;
    }
    this._maskCtx.putImageData(this._maskImageData, 0, 0);
    this.hasMask = true;
  }

  clearMask() {
    this.hasMask = false;
  }

  /** Flat privacy wipe, honouring the chroma-key background option. */
  wipe(title, subtitle) {
    paintWipe(this.ctx, {
      width: this.width,
      height: this.height,
      chroma: this.chroma,
      title,
      subtitle,
    });
  }

  /** Full composite: background treatment + avatar + watermark. */
  scene(track) {
    this.track = track;
    const { ctx } = this;
    ctx.save();
    if (this.mode === "mask") this.#cameraScene();
    else this.#avatarBackground();
    this.#avatar();
    this.#watermark();
    ctx.restore();
  }

  /* ------------------------------------------------------------------ */

  #coverDraw(target, zoom = 1) {
    const video = this.video;
    const vw = video?.videoWidth || this.width;
    const vh = video?.videoHeight || this.height;
    const scale = Math.max(this.width / vw, this.height / vh) * zoom;
    const dw = vw * scale;
    const dh = vh * scale;
    target.drawImage(video, (this.width - dw) / 2, (this.height - dh) / 2, dw, dh);
  }

  #mirrored(target, fn) {
    target.save();
    target.translate(this.width, 0);
    target.scale(-1, 1);
    fn();
    target.restore();
  }

  #personLayer() {
    if (!this._person) {
      this._person = this.createCanvas();
      this._person.width = this.width;
      this._person.height = this.height;
      this._personCtx = this._person.getContext("2d", { alpha: true });
    }
    return this._personCtx;
  }

  #cameraScene() {
    const { ctx } = this;

    if (!this.blur) {
      this.#mirrored(ctx, () => this.#coverDraw(ctx, 1));
      return;
    }

    // Blurred backdrop (slightly zoomed so the blur never shows hard edges).
    ctx.save();
    ctx.filter = "blur(18px)";
    this.#mirrored(ctx, () => this.#coverDraw(ctx, 1.08));
    ctx.restore();
    ctx.filter = "none";

    if (this.hasMask) {
      const pctx = this.#personLayer();
      pctx.clearRect(0, 0, this.width, this.height);
      this.#mirrored(pctx, () => this.#coverDraw(pctx, 1));

      // Keep only the person: destination-in with a soft, mirrored mask.
      pctx.globalCompositeOperation = "destination-in";
      this.#mirrored(pctx, () => pctx.drawImage(this._maskCanvas, 0, 0, this.width, this.height));
      pctx.globalCompositeOperation = "source-over";

      ctx.drawImage(this._person, 0, 0);
    }
  }

  #avatarBackground() {
    const { ctx, width, height } = this;
    ctx.fillStyle = this.chroma ? PALETTE.chroma : PALETTE.stage;
    ctx.fillRect(0, 0, width, height);
    if (!this.chroma) {
      ctx.fillStyle = "rgba(56, 189, 248, 0.07)";
      ctx.beginPath();
      ctx.arc(width / 2, height * 0.44, 300, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  #avatar() {
    const track = this.track;
    if (!track) return;
    const { ctx } = this;

    ctx.save();
    ctx.translate(track.cx, track.cy);
    ctx.rotate(track.roll);
    ctx.scale(track.scale, track.scale);

    if (this.avatarImage) {
      const bounce = track.jaw * 22;
      ctx.drawImage(this.avatarImage, -220, -220 - bounce, 440, 440);
      ctx.restore();
      return;
    }

    // Head shell
    ctx.shadowColor = "rgba(56, 189, 248, 0.55)";
    ctx.shadowBlur = 28;
    ctx.fillStyle = PALETTE.shell;
    ctx.strokeStyle = PALETTE.accent;
    ctx.lineWidth = 9;
    roundRect(ctx, -170, -210, 340, 420, 92);
    ctx.fill();
    ctx.stroke();
    ctx.shadowBlur = 0;

    // Visor band
    ctx.fillStyle = PALETTE.visor;
    ctx.strokeStyle = "rgba(56, 189, 248, 0.35)";
    ctx.lineWidth = 4;
    roundRect(ctx, -138, -92, 276, 84, 40);
    ctx.fill();
    ctx.stroke();

    // Eyes: screen-left is the subject's right eye (mirrored preview)
    ctx.fillStyle = PALETTE.accent;
    const leftHeight = Math.max(4, 40 * (1 - track.blinkScreenLeft));
    const rightHeight = Math.max(4, 40 * (1 - track.blinkScreenRight));
    roundRect(ctx, -104, -50 - leftHeight / 2, 74, leftHeight, Math.min(18, leftHeight / 2));
    ctx.fill();
    roundRect(ctx, 30, -50 - rightHeight / 2, 74, rightHeight, Math.min(18, rightHeight / 2));
    ctx.fill();

    // Reactive mouth
    const mouthHeight = 12 + track.jaw * 78;
    ctx.fillStyle = PALETTE.mouth;
    roundRect(ctx, -66, 88 - mouthHeight / 2, 132, mouthHeight, Math.min(20, mouthHeight / 2));
    ctx.fill();

    // Side vents
    ctx.fillStyle = "rgba(56, 189, 248, 0.25)";
    roundRect(ctx, -196, 10, 18, 76, 9);
    ctx.fill();
    roundRect(ctx, 178, 10, 18, 76, 9);
    ctx.fill();

    ctx.restore();
  }

  #watermark() {
    const { ctx, width, height } = this;
    ctx.fillStyle = "rgba(255, 255, 255, 0.6)";
    ctx.font = "700 20px system-ui, -apple-system, sans-serif";
    ctx.textAlign = "right";
    ctx.textBaseline = "alphabetic";
    ctx.fillText("AI AVATAR", width - 24, height - 26);
  }
}

/**
 * Flat privacy wipe on any context (used for the composite, the visible canvas
 * and the boot screen).
 */
export function paintWipe(ctx, { width = WIDTH, height = HEIGHT, chroma = false, title, subtitle }) {
  ctx.save();
  ctx.fillStyle = chroma ? PALETTE.chroma : PALETTE.ink;
  ctx.fillRect(0, 0, width, height);
  if (!chroma) {
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillStyle = "#ef4444";
    ctx.font = "700 38px system-ui, -apple-system, sans-serif";
    ctx.fillText(title, width / 2, height / 2 - 16, width - 96);
    if (subtitle) {
      ctx.fillStyle = "#71717a";
      ctx.font = "400 23px system-ui, -apple-system, sans-serif";
      ctx.fillText(subtitle, width / 2, height / 2 + 34, width - 96);
    }
  }
  ctx.restore();
}

/** roundRect with a fallback for WebViews older than Chrome 99. */
export function roundRect(ctx, x, y, w, h, r) {
  const radius = Math.min(r, w / 2, h / 2);
  if (typeof ctx.roundRect === "function") {
    ctx.beginPath();
    ctx.roundRect(x, y, w, h, r);
    return;
  }
  ctx.beginPath();
  ctx.moveTo(x + radius, y);
  ctx.arcTo(x + w, y, x + w, y + h, radius);
  ctx.arcTo(x + w, y + h, x, y + h, radius);
  ctx.arcTo(x, y + h, x, y, radius);
  ctx.arcTo(x, y, x + w, y, radius);
  ctx.closePath();
}
