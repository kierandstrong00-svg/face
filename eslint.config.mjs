/**
 * ESLint flat config.
 *
 * No plugin soup: the goal is to catch real mistakes (undefined globals, unused
 * bindings, accidental loose equality) without fighting formatting — Prettier
 * owns layout.
 */

const browserGlobals = {
  window: "readonly",
  document: "readonly",
  navigator: "readonly",
  localStorage: "readonly",
  performance: "readonly",
  requestAnimationFrame: "readonly",
  cancelAnimationFrame: "readonly",
  createImageBitmap: "readonly",
  Image: "readonly",
  CustomEvent: "readonly",
  URL: "readonly",
  URLSearchParams: "readonly",
  fetch: "readonly",
  console: "readonly",
  setTimeout: "readonly",
  clearTimeout: "readonly",
  setInterval: "readonly",
  clearInterval: "readonly",
  structuredClone: "readonly",
  HTMLElement: "readonly",
  HTMLCanvasElement: "readonly",
  HTMLVideoElement: "readonly",
  CanvasRenderingContext2D: "readonly",
  MediaStream: "readonly",
  Capacitor: "readonly",
};

const nodeGlobals = {
  process: "readonly",
  console: "readonly",
  URL: "readonly",
  Buffer: "readonly",
  setTimeout: "readonly",
  clearTimeout: "readonly",
  setImmediate: "readonly",
  globalThis: "readonly",
  __dirname: "readonly",
};

export default [
  {
    ignores: [
      "node_modules/**",
      "android/**",
      "www/vendor/**",
      "test-results/**",
      "playwright-report/**",
      "android-patches/**",
    ],
  },
  {
    files: ["www/**/*.js", "www/**/*.mjs"],
    languageOptions: {
      ecmaVersion: 2024,
      sourceType: "module",
      globals: browserGlobals,
    },
    rules: {
      "no-undef": "error",
      "no-unused-vars": ["error", { argsIgnorePattern: "^_", caughtErrors: "none" }],
      "no-var": "error",
      "prefer-const": "error",
      eqeqeq: ["error", "smart"],
      "no-dupe-keys": "error",
      "no-unreachable": "error",
      "no-constant-condition": ["error", { checkLoops: false }],
      "no-console": "off",
    },
  },
  {
    files: ["scripts/**/*.mjs", "test/**/*.js", "test/**/*.mjs", "e2e/**/*.js"],
    languageOptions: {
      ecmaVersion: 2024,
      sourceType: "module",
      globals: { ...nodeGlobals, ...browserGlobals },
    },
    rules: {
      "no-undef": "error",
      "no-unused-vars": ["error", { argsIgnorePattern: "^_", caughtErrors: "none" }],
      "no-var": "error",
      "prefer-const": "error",
      eqeqeq: ["error", "smart"],
    },
  },
];
