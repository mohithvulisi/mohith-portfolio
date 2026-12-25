// Capability probes and the initial quality tier. Everything here is read once.

// three.js needs WebGL 2
export const hasWebGL = () => {
  try {
    const canvas = document.createElement("canvas");
    return Boolean(canvas.getContext("webgl2"));
  } catch {
    return false;
  }
};

export const isCoarsePointer = () => window.matchMedia?.("(pointer: coarse)").matches ?? false;

export const prefersReducedMotion = () => window.matchMedia?.("(prefers-reduced-motion: reduce)").matches ?? false;

export const isMobile = () => isCoarsePointer() || /Android|iPhone|iPad|iPod/i.test(navigator.userAgent);

// Phones, either way up: they get the edition of the book with larger type.
export const isSmallScreen = () => Math.min(window.innerWidth, window.innerHeight) < 560;

// Resting resolution. The page textures carry the fine detail, so the canvas
// itself does not need the full retina density to look crisp.
export const maxDpr = () => Math.min(window.devicePixelRatio || 1, 2);

// Side of the loading circle's canvas in CSS pixels; the ink opening starts from it.
export const ensoSize = (width, height) => Math.min(380, Math.min(width, height) * 0.62);

// "high" | "medium" | "low": decides page texture size and dust.
// Chosen once at load; frame-rate dips only lower the canvas resolution.
export const initialQuality = () => {
  if (isMobile()) return "medium";
  const cores = navigator.hardwareConcurrency ?? 4;
  if (cores <= 2) return "low";
  return "high";
};

// Pages are drawn at the largest size they can appear on this screen (reading
// pose, fully zoomed in); anything beyond that only costs upload time and memory.
export const pageTextureHeight = (cap) => {
  const { width: w, height: h } = window.screen;
  const onScreen = Math.min(h / 1.3, w * (w < h ? 1.4 : 0.7));
  const wanted = Math.ceil((onScreen * maxDpr() * 1.6) / 256) * 256;
  return Math.min(cap, Math.max(1024, wanted));
};

export const QUALITY_ORDER = ["low", "medium", "high"];

export const qualitySettings = (tier) =>
  ({
    high: { pageTexture: 2048, dust: 700 },
    medium: { pageTexture: 1536, dust: 450 },
    low: { pageTexture: 1536, dust: 200 }
  })[tier];

export const storage = {
  get(key, fallback) {
    try {
      const value = window.localStorage.getItem(key);
      return value === null ? fallback : JSON.parse(value);
    } catch {
      return fallback;
    }
  },
  set(key, value) {
    try {
      window.localStorage.setItem(key, JSON.stringify(value));
    } catch {
      /* private mode: preferences simply do not persist */
    }
  }
};
