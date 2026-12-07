import { AVATAR_EYE_DISTANCE } from "./config.js";

const lerp = (a, b, t) => a + (b - a) * t;
const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));
const shortestAngle = (from, to) => {
  let delta = to - from;
  while (delta > Math.PI) delta -= Math.PI * 2;
  while (delta < -Math.PI) delta += Math.PI * 2;
  return delta;
};

/**
 * Turns MediaPipe face landmarks + blendshapes into a smoothed pose for the
 * avatar.
 *
 * The preview is mirrored (selfie view), and MediaPipe's `*Left`/`*Right`
 * blendshapes are named from the subject's point of view. Mirroring therefore
 * swaps the eyes on screen, which is why `blinkScreenLeft` is fed by
 * `eyeBlinkRight` and vice versa — getting this backwards makes the avatar wink
 * with the wrong eye.
 */
export class FaceTracker {
  constructor({ width, height, eyeDistance = AVATAR_EYE_DISTANCE } = {}) {
    this.width = width;
    this.height = height;
    this.eyeDistance = eyeDistance;
    this.reset();
  }

  reset() {
    this.cx = this.width / 2;
    this.cy = this.height * 0.42;
    this.scale = 1;
    this.roll = 0;
    this.jaw = 0;
    this.blinkScreenLeft = 0;
    this.blinkScreenRight = 0;
    this.valid = false;
    this.lastSeen = 0;
  }

  /**
   * @param {Array<{x:number,y:number}>} landmarks 478 normalised points
   * @param {Array<{categoryName:string,score:number}>} blendshapes
   * @param {number} now
   * @param {number} dt milliseconds since the previous frame
   * @returns {boolean} whether the landmarks were usable
   */
  update(landmarks, blendshapes, now, dt) {
    if (!landmarks || !landmarks[33] || !landmarks[263]) return false;

    const mirrorX = (index) => (1 - landmarks[index].x) * this.width;
    const scaledY = (index) => landmarks[index].y * this.height;

    // 33 = outer corner of the subject's right eye, 263 = left eye.
    // After mirroring, 33 sits on the right of the screen.
    const rightX = mirrorX(33);
    const rightY = scaledY(33);
    const leftX = mirrorX(263);
    const leftY = scaledY(263);

    const eyeSpan = Math.hypot(rightX - leftX, rightY - leftY);
    if (!Number.isFinite(eyeSpan) || eyeSpan < 4) return false;

    const roll = Math.atan2(rightY - leftY, rightX - leftX);
    const scale = clamp(eyeSpan / this.eyeDistance, 0.45, 2.4);
    const targetCx = (rightX + leftX) / 2;
    // The avatar's eye line is 50 px above its origin at scale 1.
    const targetCy = (rightY + leftY) / 2 + 50 * scale;

    // Time-based smoothing (~80 ms) keeps the mask glued to the head without
    // inheriting landmark jitter.
    const k = 1 - Math.exp(-dt / 80);
    this.cx = this.valid ? lerp(this.cx, targetCx, k) : targetCx;
    this.cy = this.valid ? lerp(this.cy, targetCy, k) : targetCy;
    this.scale = this.valid ? lerp(this.scale, scale, k) : scale;
    this.roll = this.valid ? this.roll + shortestAngle(this.roll, roll) * k : roll;

    const get = (name) => {
      const entry = blendshapes?.find((c) => c.categoryName === name);
      return entry ? entry.score : 0;
    };
    const attack = 1 - Math.exp(-dt / 45);
    this.jaw = lerp(this.jaw, get("jawOpen"), attack);
    this.blinkScreenLeft = lerp(this.blinkScreenLeft, get("eyeBlinkRight"), attack);
    this.blinkScreenRight = lerp(this.blinkScreenRight, get("eyeBlinkLeft"), attack);

    this.lastSeen = now;
    this.valid = true;
    return true;
  }

  /** Milliseconds since the face was last successfully tracked. */
  msSinceSeen(now) {
    return this.valid ? now - this.lastSeen : Number.POSITIVE_INFINITY;
  }
}
