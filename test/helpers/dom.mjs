/**
 * Minimal DOM surface used by the app shell, so `createApp()` can be driven
 * under `node --test` exactly as it runs in the WebView.
 */
import { createFakeCanvas } from "./fakes.mjs";

class FakeElement {
  constructor(id) {
    this.id = id;
    this.textContent = "";
    this.className = "";
    this.disabled = false;
    this.hidden = false;
    this.value = "";
    this.files = [];
    this.style = {};
    this.classes = new Set();
    this.handlers = new Map();

    this.classList = {
      add: (name) => this.classes.add(name),
      remove: (name) => this.classes.delete(name),
      contains: (name) => this.classes.has(name),
      toggle: (name, force) => {
        const on = force === undefined ? !this.classes.has(name) : !!force;
        if (on) this.classes.add(name);
        else this.classes.delete(name);
        return on;
      },
    };
  }

  addEventListener(type, handler) {
    if (!this.handlers.has(type)) this.handlers.set(type, []);
    this.handlers.get(type).push(handler);
  }

  removeEventListener() {}

  click() {
    for (const handler of this.handlers.get("click") || []) handler({ target: this });
  }

  fire(type, event) {
    for (const handler of this.handlers.get(type) || []) handler(event || { target: this });
  }
}

/**
 * Installs the globals the app shell expects and returns handles to drive it.
 */
export function installDom({ width = 412, height = 915 } = {}) {
  const elements = new Map();
  const documentListeners = new Map();
  const windowListeners = new Map();

  const document = {
    hidden: false,
    body: new FakeElement("body"),
    getElementById(id) {
      if (!elements.has(id)) {
        if (id === "rawCam") {
          const video = new FakeElement(id);
          Object.assign(video, {
            readyState: 4,
            currentTime: 0,
            videoWidth: 720,
            videoHeight: 1280,
            srcObject: null,
            play: async () => {},
          });
          elements.set(id, video);
        } else if (id === "outCanvas") {
          elements.set(id, Object.assign(createFakeCanvas(720, 1280, "outCanvas"), { id }));
        } else {
          elements.set(id, new FakeElement(id));
        }
      }
      return elements.get(id);
    },
    createElement(tag) {
      return tag === "canvas" ? createFakeCanvas() : new FakeElement(tag);
    },
    addEventListener(type, handler) {
      documentListeners.set(type, [...(documentListeners.get(type) || []), handler]);
    },
  };

  const window = {
    innerWidth: width,
    innerHeight: height,
    addEventListener(type, handler) {
      windowListeners.set(type, [...(windowListeners.get(type) || []), handler]);
    },
    dispatchEvent(event) {
      for (const handler of windowListeners.get(event.type) || []) handler(event);
    },
  };

  const storage = new Map();

  // Re-installing (fresh DOM per test) must not chain snapshots, otherwise
  // restore() would bring back a fake DOM instead of the real absence.
  if (!globalThis.__streammaskOriginalGlobals) {
    globalThis.__streammaskOriginalGlobals = {
      window: globalThis.window,
      document: globalThis.document,
      navigator: globalThis.navigator,
      localStorage: globalThis.localStorage,
      Image: globalThis.Image,
      createImageBitmap: globalThis.createImageBitmap,
      CustomEvent: globalThis.CustomEvent,
    };
  }

  const define = (name, value) =>
    Object.defineProperty(globalThis, name, { value, configurable: true, writable: true });

  define("window", window);
  define("document", document);
  define("localStorage", {
    getItem: (key) => (storage.has(key) ? storage.get(key) : null),
    setItem: (key, value) => storage.set(key, String(value)),
  });
  define("Image", class FakeImage {});
  define("createImageBitmap", async () => ({ close() {} }));
  define(
    "CustomEvent",
    class FakeCustomEvent {
      constructor(type, options = {}) {
        this.type = type;
        this.detail = options.detail;
      }
    }
  );
  Object.defineProperty(globalThis, "navigator", {
    configurable: true,
    writable: true,
    value: {
      deviceMemory: 8,
      mediaDevices: {
        getUserMedia: async () => ({ getTracks: () => [{ stop() {} }] }),
      },
    },
  });

  return {
    window,
    document,
    elements,
    video: document.getElementById("rawCam"),
    fireWindow(type, event) {
      for (const handler of windowListeners.get(type) || []) handler(event);
    },
    fireDocument(type, event) {
      for (const handler of documentListeners.get(type) || []) handler(event);
    },
    restore() {
      const snapshot = globalThis.__streammaskOriginalGlobals;
      if (!snapshot) return;
      delete globalThis.__streammaskOriginalGlobals;
      for (const [name, value] of Object.entries(snapshot)) {
        if (value === undefined) delete globalThis[name];
        else define(name, value);
      }
    },
  };
}
