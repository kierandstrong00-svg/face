/**
 * Time-based frame delay buffer.
 *
 * Frames are held as ImageBitmaps and only released once they are older than
 * `delayMs`, which is what guarantees "nothing on screen is younger than
 * 1.5 s". Storage is GPU-backed and optionally downscaled, because 45 full
 * 720x1280 frames is ~166 MB and would get a mid-range phone killed.
 */
export class FrameDelayBuffer {
  /**
   * @param {object} options
   * @param {number} options.width
   * @param {number} options.height
   * @param {number} [options.scale=1] buffer resolution multiplier
   * @param {number} options.delayMs
   * @param {(source: any, options?: object) => Promise<any>} options.createBitmap
   * @param {() => HTMLCanvasElement} [options.createCanvas] fallback downscaler
   */
  constructor({ width, height, scale = 1, delayMs, createBitmap, createCanvas }) {
    this.width = width;
    this.height = height;
    this.scale = scale;
    this.bufferWidth = Math.max(1, Math.round(width * scale));
    this.bufferHeight = Math.max(1, Math.round(height * scale));
    this.delayMs = delayMs;
    this.createBitmap = createBitmap;
    this.createCanvas = createCanvas;
    this.entries = [];
    this.resizeSupported = true;
    this.bitmapsCreated = 0;
    this.bitmapsClosed = 0;
    this._scratch = null;
    this._scratchCtx = null;
  }

  get length() {
    return this.entries.length;
  }

  /** Capture `source` (usually an offscreen canvas) into the buffer. */
  async push(source, at) {
    const bitmap = await this.#toBitmap(source);
    this.bitmapsCreated++;
    this.entries.push({ bitmap, at });
    return bitmap;
  }

  async #toBitmap(source) {
    if (this.resizeSupported) {
      try {
        return await this.createBitmap(source, {
          resizeWidth: this.bufferWidth,
          resizeHeight: this.bufferHeight,
          resizeQuality: "low",
        });
      } catch {
        this.resizeSupported = false;
      }
    }

    // WebView without resize options: downscale by hand so the buffer never
    // holds full-resolution frames.
    if (!this._scratch) {
      this._scratch = this.createCanvas();
      this._scratch.width = this.bufferWidth;
      this._scratch.height = this.bufferHeight;
      this._scratchCtx = this._scratch.getContext("2d", { alpha: false });
    }
    this._scratchCtx.drawImage(source, 0, 0, this.bufferWidth, this.bufferHeight);
    return this.createBitmap(this._scratch);
  }

  #close(entry) {
    if (entry && typeof entry.bitmap.close === "function") {
      entry.bitmap.close();
      this.bitmapsClosed++;
    }
  }

  /**
   * Release everything older than delayMs. When `draw` is provided, the newest
   * expired frame is handed to it (the frame that should now be on screen).
   * @returns {boolean} whether a frame was released
   */
  #expire(now, draw) {
    let newest = null;
    while (this.entries.length && now - this.entries[0].at >= this.delayMs) {
      if (newest) this.#close(newest);
      newest = this.entries.shift();
    }
    if (!newest) return false;
    if (draw) draw(newest.bitmap, this.width, this.height);
    this.#close(newest);
    return true;
  }

  /** Show the frame that has now been delayed by delayMs. */
  present(now, draw) {
    return this.#expire(now, draw);
  }

  /** Drop expired frames without drawing (used while the panic shield is up). */
  discard(now) {
    return this.#expire(now, null);
  }

  /** Hard cut: free every buffered frame. */
  purge() {
    for (const entry of this.entries) this.#close(entry);
    this.entries.length = 0;
  }

  /** 0..1 fill level of the delay pipeline. */
  progress(now) {
    if (!this.entries.length) return 0;
    return Math.min(1, (now - this.entries[0].at) / this.delayMs);
  }
}
