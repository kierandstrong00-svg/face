/**
 * Thin wrapper around the Android PipPlugin.
 *
 * Everything degrades to a no-op in a plain browser, so the web layer can be
 * developed and tested without the APK.
 */
export function createNativeBridge(capacitor = globalThis.Capacitor) {
  const available =
    !!capacitor &&
    typeof capacitor.isNativePlatform === "function" &&
    capacitor.isNativePlatform() &&
    !!capacitor.Plugins?.PipPlugin;

  const plugin = available ? capacitor.Plugins.PipPlugin : null;

  const call = async (method, options) => {
    if (!plugin) throw new Error("Native features are only available in the Android app");
    return plugin[method](options);
  };

  return {
    available,
    isNative: available,
    getStatus: () => call("getStatus"),
    requestCameraPermissions: () => call("requestPermissions", { permissions: ["camera"] }),
    requestNotificationPermissions: () => call("requestPermissions", { permissions: ["notifications"] }),
    startForeground: () => call("startForeground"),
    stopForeground: () => call("stopForeground"),
    enterPip: (aspect) => call("enterPip", aspect),
    armAutoPip: (aspect) => call("armAutoPip", aspect),

    /**
     * Android reports real Picture-in-Picture transitions from MainActivity.
     * @param {(active: boolean) => void} handler
     */
    onPipChange(handler) {
      const listener = (event) => handler(!!event.detail?.active);
      window.addEventListener("streammask:pipchange", listener);
      return () => window.removeEventListener("streammask:pipchange", listener);
    },
  };
}
