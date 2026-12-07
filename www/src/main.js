import {
  DELAY_MS,
  FACE_LOST_GRACE_MS,
  HEIGHT,
  MIN_FRAME_INTERVAL_MS,
  SEGMENT_INTERVAL_MS,
  WIDTH,
} from "./config.js";
import { FrameDelayBuffer } from "./buffer.js";
import { FaceTracker } from "./tracker.js";
import { paintWipe, Renderer } from "./renderer.js";
import { createFaceLandmarker, createSelfieSegmenter } from "./vision.js";
import { createNativeBridge } from "./native.js";

const $ = (id) => document.getElementById(id);

const STATUS = {
  idle: ["IDLE", ""],
  requesting: ["REQUESTING ACCESS…", "shield"],
  loading: ["LOADING AI…", "shield"],
  scanning: ["SCANNING — SHIELDED", "shield"],
  lost: ["FACE LOST — SHIELDED", "shield"],
  panic: ["PANIC LOCK", "shield"],
  starting: ["STARTING…", "shield"],
  buffering: ["BUFFERING", "shield"],
  error: ["ERROR", "shield"],
  stopped: ["STOPPED", ""],
};

/** Pipeline + UI state for one app session. */
export function createApp({
  vision = { createFaceLandmarker, createSelfieSegmenter },
  native = createNativeBridge(),
  createCanvas = () => document.createElement("canvas"),
  createBitmap = (source, options) => createImageBitmap(source, options),
  now = () => performance.now(),
  raf = (cb) => requestAnimationFrame(cb),
  caf = (id) => cancelAnimationFrame(id),
  memoryGb = navigator.deviceMemory || 4,
} = {}) {
  const video = $("rawCam");
  const outCanvas = $("outCanvas");
  const outCtx = outCanvas.getContext("2d", { alpha: false });
  const statusBadge = $("statusBadge");
  const fpsBadge = $("fpsBadge");
  const banner = $("banner");
  const btnStart = $("btnStart");
  const btnMode = $("btnMode");
  const btnChroma = $("btnChroma");
  const btnBlur = $("btnBlur");
  const btnPanic = $("btnPanic");
  const btnPip = $("btnPip");

  const comp = createCanvas();
  comp.width = WIDTH;
  comp.height = HEIGHT;
  const compCtx = comp.getContext("2d", { alpha: false });

  // Buffer downscale: only the buffered copy is reduced, never the live frame.
  const bufferScale = memoryGb >= 8 ? 1 : memoryGb >= 4 ? 0.7 : 0.5;

  const buffer = new FrameDelayBuffer({
    width: WIDTH,
    height: HEIGHT,
    scale: bufferScale,
    delayMs: DELAY_MS,
    createBitmap,
    createCanvas,
  });

  const tracker = new FaceTracker({ width: WIDTH, height: HEIGHT });
  const renderer = new Renderer({ ctx: compCtx, video, createCanvas, width: WIDTH, height: HEIGHT });

  const state = {
    running: false,
    starting: false,
    panic: false,
    mode: "avatar",
    chroma: false,
    blur: false,
    landmarker: null,
    segmenter: null,
    segmentUnavailable: false,
    stream: null,
    delegate: "unknown",
    sdkInt: 0,
  };

  let rafId = 0;
  let lastTickAt = 0;
  let lastPushAt = 0;
  let lastVideoTime = -1;
  let lastTimestamp = 0;
  let lastSegmentAt = 0;
  let lastSegmentTs = 0;
  let fpsFrames = 0;
  let fpsStart = now();
  let visible = !document.hidden;
  // Whether the delay pipeline has produced anything yet. The buffer only
  // releases a frame once per interval, so "nothing released this tick" must
  // not be mistaken for "still buffering" — that flickered the status badge
  // between SAFE and BUFFERING on every other frame.
  let presented = false;

  /* ---------------------------------------------------------------- *
   * UI helpers
   * ---------------------------------------------------------------- */
  let bannerTimer = 0;

  function setStatus([text, kind]) {
    statusBadge.textContent = text;
    statusBadge.className = `badge ${kind || ""}`.trim();
  }

  function showBanner(message, isError = false) {
    banner.textContent = message;
    banner.className = isError ? "error" : "";
    banner.hidden = false;
    clearTimeout(bannerTimer);
    bannerTimer = setTimeout(hideBanner, 8000);
  }

  function hideBanner() {
    banner.hidden = true;
  }

  function syncButtons() {
    btnMode.textContent = `Mode: ${state.mode === "avatar" ? "Avatar" : "AR Mask"}`;
    btnChroma.textContent = `BG: ${state.chroma ? "Green" : "Dark"}`;
    btnBlur.textContent = `Blur: ${state.blur ? (state.segmenter ? "On (AI)" : "On") : "Off"}`;
  }

  const settings = {
    load() {
      try {
        const saved = JSON.parse(localStorage.getItem("streammask:settings") || "{}");
        if (saved.mode === "avatar" || saved.mode === "mask") state.mode = saved.mode;
        if (typeof saved.chroma === "boolean") state.chroma = saved.chroma;
        if (typeof saved.blur === "boolean") state.blur = saved.blur;
      } catch {
        /* corrupt settings are not worth failing a boot over */
      }
    },
    save() {
      try {
        localStorage.setItem(
          "streammask:settings",
          JSON.stringify({ mode: state.mode, chroma: state.chroma, blur: state.blur })
        );
      } catch {
        /* private mode */
      }
    },
  };

  function applyRendererOptions() {
    renderer.setOptions({
      mode: state.mode,
      chroma: state.chroma,
      blur: state.blur,
      avatarImage: renderer.avatarImage,
    });
  }

  /* ---------------------------------------------------------------- *
   * Camera + AI
   * ---------------------------------------------------------------- */
  async function openCamera() {
    const attempts = [
      {
        video: {
          facingMode: "user",
          width: { ideal: WIDTH },
          height: { ideal: HEIGHT },
          frameRate: { ideal: 30 },
        },
        audio: false,
      },
      { video: { facingMode: "user" }, audio: false },
    ];

    let lastError = null;
    for (const constraints of attempts) {
      try {
        state.stream = await navigator.mediaDevices.getUserMedia(constraints);
        break;
      } catch (error) {
        lastError = error;
      }
    }
    if (!state.stream) throw new Error(describeCameraError(lastError) || "No camera available");

    video.srcObject = state.stream;
    await video.play().catch(() => {});
  }

  function stopCamera() {
    state.stream?.getTracks().forEach((track) => track.stop());
    state.stream = null;
    video.srcObject = null;
  }

  function describeCameraError(error) {
    const name = error?.name || "";
    if (name === "NotAllowedError") return "Camera permission was denied by the system.";
    if (name === "NotFoundError") return "No camera was found on this device.";
    if (name === "NotReadableError") return "The camera is already in use by another app.";
    return `Camera error: ${error?.message || error}`;
  }

  async function ensureNativePermissions() {
    if (!native.available) return;
    const status = await native.getStatus().catch(() => null);
    if (!status) return;
    state.sdkInt = status.sdkInt || 0;

    if (!status.cameraPermission) {
      const result = await native.requestCameraPermissions();
      if (result?.camera !== "granted") {
        throw new Error(
          "Camera and microphone access was denied. Enable them in Settings › Apps › StreamMask › Permissions, then start again."
        );
      }
    }

    if (state.sdkInt >= 33 && status.notificationPermission === false) {
      await native.requestNotificationPermissions().catch(() => {});
    }
  }

  async function ensureSegmenter() {
    if (state.segmenter || state.segmentUnavailable) return;
    try {
      state.segmenter = await vision.createSelfieSegmenter();
      syncButtons();
    } catch (error) {
      state.segmentUnavailable = true;
      console.info("StreamMask: person segmentation unavailable", error?.message);
      showBanner("AI background blur is unavailable on this device — using full-frame blur.");
    }
  }

  /* ---------------------------------------------------------------- *
   * Frame loop
   * ---------------------------------------------------------------- */
  function schedule() {
    if (state.running && !rafId) rafId = raf(tick);
  }

  function detect(at) {
    if (!state.landmarker) return null;
    if (video.readyState < 2 || video.currentTime === lastVideoTime) return null;
    lastVideoTime = video.currentTime;

    // MediaPipe requires strictly increasing timestamps.
    const timestamp = Math.max(Math.round(at), lastTimestamp + 1);
    lastTimestamp = timestamp;

    try {
      const result = state.landmarker.detectForVideo(video, timestamp);
      if (!result?.faceLandmarks?.length) return null;
      return {
        landmarks: result.faceLandmarks[0],
        blendshapes: result.faceBlendshapes?.[0]?.categories || [],
      };
    } catch (error) {
      console.warn("StreamMask: detectForVideo failed", error);
      return null;
    }
  }

  /**
   * Person segmentation only feeds the AI background blur, so it runs at
   * ~10 fps and reuses its last mask in between.
   */
  function segment(at) {
    if (!state.segmenter || !state.blur || state.mode !== "mask") return;
    if (video.readyState < 2) return;
    if (at - lastSegmentAt < SEGMENT_INTERVAL_MS) return;
    lastSegmentAt = at;

    const timestamp = Math.max(Math.round(at), lastSegmentTs + 1);
    lastSegmentTs = timestamp;

    try {
      const result = state.segmenter.segmentForVideo(video, timestamp);
      const masks = result?.confidenceMasks;
      const person = masks && masks[masks.length - 1];
      if (person) renderer.setMask(person.getAsFloat32Array(), person.width, person.height);
    } catch (error) {
      console.warn("StreamMask: segmentForVideo failed", error);
      renderer.clearMask();
    }
  }

  async function tick() {
    rafId = 0;
    if (!state.running || !visible) return;

    const at = now();
    const dt = lastTickAt ? Math.min(at - lastTickAt, 120) : 16;
    lastTickAt = at;

    fpsFrames++;
    if (at - fpsStart >= 1000) {
      fpsBadge.textContent = `${Math.round((fpsFrames * 1000) / (at - fpsStart))} FPS`;
      fpsFrames = 0;
      fpsStart = at;
    }

    try {
      let mode = "live";

      if (state.panic) {
        mode = "panic";
      } else if (video.readyState < 2) {
        mode = "starting";
      } else {
        const hit = detect(at);
        if (hit) {
          tracker.update(hit.landmarks, hit.blendshapes, at, dt);
        }
        if (!tracker.valid) mode = "searching";
        else if (tracker.msSinceSeen(at) > FACE_LOST_GRACE_MS) mode = "lost";
      }

      if (mode === "live") {
        segment(at);
        renderer.scene(tracker);
        setStatus([`SAFE • ${(DELAY_MS / 1000).toFixed(1)}s DELAY`, "safe"]);
      } else if (mode === "searching") {
        renderer.wipe("LOOKING FOR FACE", "Mask arms once a face is tracked");
        setStatus(STATUS.scanning);
      } else if (mode === "lost") {
        renderer.wipe("FACE LOST", "Feed cut — no face detected");
        setStatus(STATUS.lost);
      } else if (mode === "panic") {
        renderer.wipe("PANIC LOCK", "Buffered frames wiped");
        setStatus(STATUS.panic);
      } else {
        renderer.wipe("STARTING…", "Waiting for camera");
        setStatus(STATUS.starting);
      }

      // Feed the pipeline every tick, shield frames included, so the buffer
      // never runs dry and the output never has to "catch up".
      if (!lastPushAt || at - lastPushAt >= MIN_FRAME_INTERVAL_MS) {
        await buffer.push(comp, at);
        lastPushAt = at;
      }

      if (!state.running) return;

      if (mode === "panic") {
        // Panic bypasses the delay; still expire frames so memory stays flat.
        buffer.discard(at);
        drawOutputWipe("PANIC LOCK", "Buffered frames wiped");
      } else if (buffer.present(at, (bitmap) => outCtx.drawImage(bitmap, 0, 0, WIDTH, HEIGHT))) {
        presented = true;
      } else if (!presented) {
        // Only while the pipeline is still filling for the first time.
        const pct = Math.round(buffer.progress(at) * 100);
        drawOutputWipe("BUFFERING", `${pct}% — anti-leak delay`);
        setStatus(STATUS.buffering);
      }
    } catch (error) {
      console.error("StreamMask: frame loop error", error);
      showBanner(`Render error: ${error.message || error}`, true);
      stop();
      return;
    }

    schedule();
  }

  /** Wipes drawn straight to the visible canvas (boot, panic, stop, errors). */
  function drawOutputWipe(title, subtitle) {
    paintWipe(outCtx, {
      width: WIDTH,
      height: HEIGHT,
      chroma: state.chroma,
      title,
      subtitle,
    });
  }

  /* ---------------------------------------------------------------- *
   * Session control
   * ---------------------------------------------------------------- */
  async function start() {
    if (state.running || state.starting) return;
    state.starting = true;
    btnStart.disabled = true;
    hideBanner();

    try {
      if (typeof createImageBitmap !== "function") {
        throw new Error("This WebView is too old for the anti-leak buffer (createImageBitmap missing).");
      }

      setStatus(STATUS.requesting);
      await ensureNativePermissions();

      setStatus(STATUS.loading);
      const modelPromise = vision.createFaceLandmarker().then((landmarker) => {
        state.landmarker = landmarker;
        state.delegate = "ready";
      });
      await Promise.all([modelPromise, openCamera()]);

      if (state.blur) await ensureSegmenter();

      if (native.available) {
        await native.startForeground().catch((error) => console.warn("startForeground", error));
      }

      buffer.purge();
      tracker.reset();
      lastVideoTime = -1;
      lastTimestamp = 0;
      lastSegmentTs = 0;
      lastSegmentAt = 0;
      lastTickAt = 0;
      lastPushAt = 0;
      presented = false;
      state.panic = false;
      btnPanic.classList.remove("on");
      btnPanic.textContent = "PANIC SHIELD (INSTANT CUT)";

      applyRendererOptions();
      state.running = true;
      btnStart.textContent = "Stop Cam";
      btnStart.classList.add("stop");
      setStatus(STATUS.buffering);

      if (native.available) native.armAutoPip({ aspectWidth: 9, aspectHeight: 16 }).catch(() => {});
      schedule();
    } catch (error) {
      console.error(error);
      showBanner(error.message || String(error), true);
      setStatus(STATUS.error);
      drawOutputWipe("CANNOT START", "See message below");
      stopCamera();
      state.running = false;
    } finally {
      state.starting = false;
      btnStart.disabled = false;
    }
  }

  function stop() {
    state.running = false;
    if (rafId) {
      caf(rafId);
      rafId = 0;
    }
    stopCamera();
    buffer.purge();
    tracker.reset();
    renderer.clearMask();
    lastPushAt = 0;
    presented = false;
    fpsBadge.textContent = "0 FPS";

    btnStart.textContent = "Start Cam";
    btnStart.classList.remove("stop");
    setStatus(STATUS.stopped);
    drawOutputWipe("STOPPED", "Tap Start Cam to resume");

    if (native.available) native.stopForeground().catch(() => {});
  }

  /* ---------------------------------------------------------------- *
   * UI wiring
   * ---------------------------------------------------------------- */
  function bind() {
    btnStart.addEventListener("click", () => (state.running ? stop() : start()));

    btnMode.addEventListener("click", () => {
      state.mode = state.mode === "avatar" ? "mask" : "avatar";
      applyRendererOptions();
      syncButtons();
      settings.save();
    });

    btnChroma.addEventListener("click", () => {
      state.chroma = !state.chroma;
      applyRendererOptions();
      syncButtons();
      settings.save();
    });

    btnBlur.addEventListener("click", async () => {
      state.blur = !state.blur;
      applyRendererOptions();
      syncButtons();
      settings.save();
      if (state.blur) {
        await ensureSegmenter();
        applyRendererOptions();
        syncButtons();
      } else {
        renderer.clearMask();
      }
    });

    btnPanic.addEventListener("click", () => {
      state.panic = !state.panic;
      btnPanic.classList.toggle("on", state.panic);
      btnPanic.textContent = state.panic ? "UNLOCK SHIELD" : "PANIC SHIELD (INSTANT CUT)";
      if (state.panic) {
        buffer.purge();
        drawOutputWipe("PANIC LOCK", "Buffered frames wiped");
        setStatus(STATUS.panic);
      }
    });

    $("avatarUpload").addEventListener("change", (event) => {
      const file = event.target.files?.[0];
      if (!file) return;
      const image = new Image();
      image.onload = () => {
        renderer.setOptions({ avatarImage: image });
        showBanner(`Loaded avatar: ${file.name}`);
      };
      image.onerror = () => showBanner("That image could not be decoded.", true);
      image.src = URL.createObjectURL(file);
      event.target.value = "";
    });

    btnPip.addEventListener("click", async () => {
      if (!native.available) {
        showBanner("Native Picture-in-Picture only works in the installed Android app.");
        return;
      }
      if (!state.running) {
        showBanner("Start the camera before entering Picture-in-Picture.");
        return;
      }
      try {
        await native.enterPip({ aspectWidth: 9, aspectHeight: 16 });
      } catch (error) {
        showBanner(error.message || "Could not enter Picture-in-Picture.", true);
      }
    });

    native.onPipChange((active) => {
      document.body.classList.toggle("pip-active", active);
      if (active) hideBanner();
      else if (state.running && native.available) {
        native.armAutoPip({ aspectWidth: 9, aspectHeight: 16 }).catch(() => {});
      }
    });

    window.addEventListener("resize", () => {
      const small = window.innerWidth < 340 || window.innerHeight < 420;
      document.body.classList.toggle("pip-active", small);
    });

    document.addEventListener("visibilitychange", () => {
      visible = !document.hidden;
      if (!visible) return;
      // The WebView was suspended: MediaPipe timestamps and frames are stale.
      lastVideoTime = -1;
      lastTickAt = 0;
      if (state.running) {
        buffer.purge();
        schedule();
      }
    });

    window.addEventListener("pagehide", () => {
      if (state.running) stop();
    });
  }

  function boot() {
    settings.load();
    applyRendererOptions();
    syncButtons();
    renderer.wipe("TAP START CAM", "AI mask • 1.5s anti-leak buffer");
    setStatus(STATUS.idle);
    bind();

    if (native.available) {
      native
        .getStatus()
        .then((status) => {
          state.sdkInt = status?.sdkInt || 0;
          if (status?.pipSupported === false) {
            btnPip.disabled = true;
            btnPip.textContent = "PiP Unavailable";
          }
        })
        .catch(() => {});
    }
  }

  const app = {
    state,
    buffer,
    tracker,
    renderer,
    start,
    stop,
    boot,
    get bufferFrames() {
      return buffer.length;
    },
    get bufferScale() {
      return bufferScale;
    },
    get delegate() {
      return state.delegate;
    },
  };

  boot();
  return app;
}
