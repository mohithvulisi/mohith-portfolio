// Draws editorial manga pages onto canvases: ink borders, fine screentones,
// bespoke vector-ink project schematics, vertical Japanese and fine halftone photos.

import { PAGE_ASPECT } from "../content/layout";

export const INK = "#14110f";
export const PAPER = "#f2ede2";
const INK_RGB = [20, 17, 15];
const PAPER_RGB = [242, 237, 226];
const SHU = "#b93824";
const EMERALD = "#0b4936";

export const FONT = {
  display: '"Unbounded", "Syne", "Zen Kaku Gothic New", sans-serif',
  kanji: '"Dela Gothic One", "Zen Kaku Gothic New", sans-serif',
  editorial: '"Instrument Serif", Georgia, serif',
  ui: '"Zen Kaku Gothic New", system-ui, sans-serif',
  label: '"Shantell Sans", "Zen Kaku Gothic New", system-ui, sans-serif'
};

// ── shared utilities ────────────────────────────────────────────────────────

export const makeCanvas = (w, h) => {
  const canvas = document.createElement("canvas");
  canvas.width = Math.max(1, Math.round(w));
  canvas.height = Math.max(1, Math.round(h));
  return canvas;
};

export const seeded = (seed) => {
  let s = seed >>> 0;
  return () => {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = s;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
};

const clamp = (v, lo, hi) => (v < lo ? lo : v > hi ? hi : v);
const smoothstep = (a, b, x) => {
  const t = clamp((x - a) / (b - a), 0, 1);
  return t * t * (3 - 2 * t);
};

const images = new Map();

export const preloadImages = (sources) =>
  Promise.all(
    sources.filter(Boolean).map(
      (src) =>
        new Promise((resolve) => {
          if (images.has(src)) return resolve();
          const img = new Image();
          img.decoding = "async";
          img.onload = () => {
            images.set(src, img);
            resolve();
          };
          img.onerror = () => resolve();
          img.src = src;
        })
    )
  );

export const getImage = (src) => images.get(src);

export const font = (size, family = "display", weight = "") => `${weight} ${Math.round(size)}px ${FONT[family] ?? FONT.display}`.trim();

export const fitSize = (ctx, text, maxWidth, maxSize, family = "display", weight = "700", minSize = 8) => {
  let size = maxSize;
  ctx.font = font(size, family, weight);
  const width = ctx.measureText(text).width;
  if (width > maxWidth) size = Math.max(minSize, Math.floor((size * maxWidth) / width));
  return size;
};

export const wrapText = (ctx, text, maxWidth) => {
  const words = String(text).split(/\s+/);
  const lines = [];
  let line = "";
  words.forEach((word) => {
    const test = line ? `${line} ${word}` : word;
    if (ctx.measureText(test).width > maxWidth && line) {
      lines.push(line);
      line = word;
    } else line = test;
  });
  if (line) lines.push(line);
  return lines;
};

const fitWrapped = (ctx, text, maxWidth, maxHeight, maxSize, family, weight = "700", maxLines = 3, leading = 1.05) => {
  for (let size = maxSize; size > 10; size -= 1.5) {
    ctx.font = font(size, family, weight);
    const lines = wrapText(ctx, text, maxWidth);
    const widest = Math.max(...lines.map((l) => ctx.measureText(l).width));
    if (lines.length <= maxLines && widest <= maxWidth && lines.length * size * leading <= maxHeight) return { size, lines };
  }
  ctx.font = font(10, family, weight);
  return { size: 10, lines: wrapText(ctx, text, maxWidth) };
};

// ── ink primitives ──────────────────────────────────────────────────────────

const inkPath = (ctx, points, rand, amp) => {
  ctx.moveTo(points[0][0], points[0][1]);
  for (let i = 1; i < points.length; i += 1) {
    const [x0, y0] = points[i - 1];
    const [x1, y1] = points[i];
    const len = Math.hypot(x1 - x0, y1 - y0);
    const steps = Math.max(1, Math.round(len / 80));
    const nx = -(y1 - y0) / (len || 1);
    const ny = (x1 - x0) / (len || 1);
    for (let k = 1; k <= steps; k += 1) {
      const t = k / steps;
      const j = k === steps ? 0 : (rand() - 0.5) * amp;
      ctx.lineTo(x0 + (x1 - x0) * t + nx * j, y0 + (y1 - y0) * t + ny * j);
    }
  }
};

export const inkRect = (g, x, y, w, h, width = 3.0, color = INK) => {
  const { ctx, u, rand } = g;
  ctx.save();
  ctx.strokeStyle = color;
  ctx.lineWidth = width * u;
  ctx.lineJoin = "miter";
  ctx.beginPath();
  inkPath(ctx, [[x, y], [x + w, y], [x + w, y + h], [x, y + h], [x, y]], rand, 0.55 * u);
  ctx.closePath();
  ctx.stroke();
  ctx.restore();
};

const brushStroke = (g, x0, y0, x1, y1, thickness, color = INK) => {
  const { ctx, rand } = g;
  const steps = 28;
  const top = [];
  const bottom = [];
  for (let i = 0; i <= steps; i += 1) {
    const t = i / steps;
    const x = x0 + (x1 - x0) * t;
    const y = y0 + (y1 - y0) * t + Math.sin(t * Math.PI) * thickness * 0.22;
    const w = thickness * Math.pow(Math.sin(Math.min(1, t * 1.15) * Math.PI * 0.95 + 0.05), 0.6) * (0.88 + rand() * 0.12);
    top.push([x, y - w / 2]);
    bottom.push([x, y + w / 2]);
  }
  ctx.save();
  ctx.fillStyle = color;
  ctx.beginPath();
  top.forEach(([x, y], i) => (i ? ctx.lineTo(x, y) : ctx.moveTo(x, y)));
  bottom.reverse().forEach(([x, y]) => ctx.lineTo(x, y));
  ctx.closePath();
  ctx.fill();
  ctx.restore();
};

const gradientTone = (g, r, spacing, coverageAt, color = INK) => {
  const { ctx, u } = g;
  const step = spacing * u;
  ctx.save();
  ctx.beginPath();
  ctx.rect(r.x, r.y, r.w, r.h);
  ctx.clip();
  ctx.fillStyle = color;
  ctx.beginPath();
  const cx = r.x + r.w / 2;
  const cy = r.y + r.h / 2;
  const reach = Math.hypot(r.w, r.h) / 2 + step;
  const c = Math.SQRT1_2;
  for (let a = -reach; a <= reach; a += step) {
    for (let b = -reach; b <= reach; b += step) {
      const x = cx + (a - b) * c;
      const y = cy + (a + b) * c;
      if (x < r.x - step || x > r.x + r.w + step || y < r.y - step || y > r.y + r.h + step) continue;
      const cov = clamp(coverageAt((x - r.x) / r.w, (y - r.y) / r.h), 0, 0.85);
      if (cov < 0.025) continue;
      const radius = Math.sqrt(cov / Math.PI) * step;
      ctx.moveTo(x + radius, y);
      ctx.arc(x, y, radius, 0, Math.PI * 2);
    }
  }
  ctx.fill();
  ctx.restore();
};

export const focusLines = (g, r, cx, cy, { count = 90, inner = 0.34, color = INK, width = 0.7, alpha = 1 } = {}) => {
  const { ctx, rand } = g;
  const outer = Math.hypot(r.w, r.h);
  const core = inner * Math.min(r.w, r.h);
  ctx.save();
  ctx.beginPath();
  ctx.rect(r.x, r.y, r.w, r.h);
  ctx.clip();
  ctx.globalAlpha = alpha;
  ctx.fillStyle = color;
  ctx.beginPath();
  for (let i = 0; i < count; i += 1) {
    const angle = (i / count) * Math.PI * 2 + rand() * 0.03;
    const spread = (0.0028 + rand() * 0.007) * width;
    const stop = core * (0.8 + rand() * 0.65);
    const tipX = cx + Math.cos(angle) * stop;
    const tipY = cy + Math.sin(angle) * stop;
    ctx.moveTo(tipX, tipY);
    ctx.lineTo(cx + Math.cos(angle - spread) * outer, cy + Math.sin(angle - spread) * outer);
    ctx.lineTo(cx + Math.cos(angle + spread) * outer, cy + Math.sin(angle + spread) * outer);
    ctx.closePath();
  }
  ctx.fill();
  ctx.restore();
};

const speedLines = (g, r, angle, { count = 42, color = INK, fade = 0.55, alpha = 1 } = {}) => {
  const { ctx, rand, u } = g;
  ctx.save();
  ctx.beginPath();
  ctx.rect(r.x, r.y, r.w, r.h);
  ctx.clip();
  ctx.translate(r.x + r.w / 2, r.y + r.h / 2);
  ctx.rotate(angle);
  const reach = Math.hypot(r.w, r.h) / 2;
  ctx.globalAlpha = alpha;
  ctx.fillStyle = color;
  for (let i = 0; i < count; i += 1) {
    const y = (rand() * 2 - 1) * reach;
    const len = reach * (0.45 + rand() * 1.15);
    const start = reach - len * (1 - fade * rand());
    const thick = (0.6 + rand() * 1.9) * u;
    ctx.beginPath();
    ctx.moveTo(start, y);
    ctx.lineTo(reach + 10, y - thick / 2);
    ctx.lineTo(reach + 10, y + thick / 2);
    ctx.closePath();
    ctx.fill();
  }
  ctx.restore();
};

const SMALL_KANA = new Set("ッャュョァィゥェォっゃゅょぁぃぅぇぉ");
const ROTATE_IN_VERTICAL = new Set("ー〜…");

export const verticalText = (g, text, x, y, size, { family = "kanji", color = INK, outline = 0, outlineColor = PAPER } = {}) => {
  const { ctx } = g;
  ctx.save();
  ctx.font = font(size, family);
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  [...text].forEach((ch, i) => {
    let cx = x;
    let cy = y + size * 0.55 + i * size * 1.04;
    ctx.save();
    if (SMALL_KANA.has(ch)) {
      cx += size * 0.12;
      cy -= size * 0.12;
    }
    ctx.translate(cx, cy);
    if (ROTATE_IN_VERTICAL.has(ch)) ctx.rotate(Math.PI / 2);
    if (outline) {
      ctx.lineJoin = "round";
      ctx.lineWidth = outline;
      ctx.strokeStyle = outlineColor;
      ctx.strokeText(ch, 0, 0);
    }
    ctx.fillStyle = color;
    ctx.fillText(ch, 0, 0);
    ctx.restore();
  });
  ctx.restore();
  return [...text].length * size * 1.04;
};

const outlinedText = (g, text, x, y, size, { fill = PAPER, stroke = INK, strokeWidth = 0.14, family = "display", weight = "800", align = "left", baseline = "alphabetic" } = {}) => {
  const { ctx } = g;
  ctx.save();
  ctx.font = font(size, family, weight);
  ctx.textAlign = align;
  ctx.textBaseline = baseline;
  ctx.lineJoin = "round";
  ctx.miterLimit = 2;
  ctx.lineWidth = size * strokeWidth;
  ctx.strokeStyle = stroke;
  if (stroke) ctx.strokeText(text, x, y);
  ctx.fillStyle = fill;
  ctx.fillText(text, x, y);
  ctx.restore();
};

// ── photographs → clean continuous-tone archival black-and-white ──────────────

export const inkPhoto = (src, width, height, { focus = [0.5, 0.5], tone = "normal", zoom = 1, ink = INK_RGB, paper = PAPER_RGB } = {}) => {
  const img = images.get(src);
  if (!img) return null;
  const w = Math.max(8, Math.round(width));
  const h = Math.max(8, Math.round(height));

  const canvas = makeCanvas(w, h);
  const ctx = canvas.getContext("2d", { willReadFrequently: true });
  const scale = Math.max(w / img.naturalWidth, h / img.naturalHeight) * zoom;
  const dw = img.naturalWidth * scale;
  const dh = img.naturalHeight * scale;
  const dx = clamp(w / 2 - focus[0] * dw, w - dw, 0);
  const dy = clamp(h / 2 - focus[1] * dh, h - dh, 0);
  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = "high";
  ctx.drawImage(img, dx, dy, dw, dh);

  const image = ctx.getImageData(0, 0, w, h);
  const px = image.data;
  const n = w * h;
  const lum = new Float32Array(n);
  const hist = new Uint32Array(256);
  for (let i = 0; i < n; i += 1) {
    const o = i << 2;
    const l = 0.299 * px[o] + 0.587 * px[o + 1] + 0.114 * px[o + 2];
    lum[i] = l / 255;
    hist[l | 0] += 1;
  }
  const percentile = (p) => {
    let acc = 0;
    for (let v = 0; v < 256; v += 1) {
      acc += hist[v];
      if (acc >= n * p) return v / 255;
    }
    return 1;
  };
  const lo = percentile(0.015);
  const hi = Math.max(lo + 0.14, percentile(0.985));
  const gamma = tone === "soft" ? 0.86 : tone === "hard" ? 1.08 : 0.94;
  const invSpan = 1 / (hi - lo);

  for (let i = 0; i < n; i += 1) {
    const norm = Math.pow(clamp((lum[i] - lo) * invSpan, 0, 1), gamma);
    // Gentle silver-gelatin film S-curve: pure clean B&W tonal continuity
    const toneVal = norm * 0.65 + smoothstep(0.02, 0.98, norm) * 0.35;
    const inkAmount = 1 - toneVal;
    const o = i << 2;
    px[o] = paper[0] + (ink[0] - paper[0]) * inkAmount;
    px[o + 1] = paper[1] + (ink[1] - paper[1]) * inkAmount;
    px[o + 2] = paper[2] + (ink[2] - paper[2]) * inkAmount;
    px[o + 3] = 255;
  }
  ctx.putImageData(image, 0, 0);
  return canvas;
};

// ── cached washi paper grain ────────────────────────────────────────────────

let paperTile = null;
const getPaperTile = () => {
  if (paperTile) return paperTile;
  const s = 512;
  const canvas = makeCanvas(s, s);
  const ctx = canvas.getContext("2d");
  const rand = seeded(509);
  ctx.fillStyle = PAPER;
  ctx.fillRect(0, 0, s, s);
  for (let i = 0; i < 1600; i += 1) {
    ctx.globalAlpha = 0.028 + rand() * 0.04;
    ctx.fillStyle = rand() > 0.5 ? "#8b7d63" : "#ffffff";
    ctx.fillRect(rand() * s, rand() * s, 1 + rand() * 2, 1 + rand() * 1.4);
  }
  ctx.globalAlpha = 0.035;
  ctx.strokeStyle = "#918168";
  ctx.lineWidth = 0.8;
  for (let i = 0; i < 120; i += 1) {
    const x = rand() * s;
    const y = rand() * s;
    const a = rand() * Math.PI;
    const len = 6 + rand() * 16;
    ctx.beginPath();
    ctx.moveTo(x, y);
    ctx.lineTo(x + Math.cos(a) * len, y + Math.sin(a) * len);
    ctx.stroke();
  }
  paperTile = canvas;
  return paperTile;
};

const paper = (g) => {
  const { ctx, W, H, page } = g;
  ctx.fillStyle = ctx.createPattern(getPaperTile(), "repeat");
  ctx.fillRect(0, 0, W, H);
  // Soft deckle warmth toward outer edge
  const outerX = page.side === "right" ? W : 0;
  const grad = ctx.createLinearGradient(outerX, 0, page.side === "right" ? W * 0.84 : W * 0.16, 0);
  grad.addColorStop(0, "rgba(145,115,68,0.09)");
  grad.addColorStop(1, "rgba(145,115,68,0)");
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, W, H);
};

const pageNumber = (g) => {
  const { W, H, u, page } = g;
  const right = page.side === "right";
  outlinedText(g, page.number, right ? W - 22 * u : 22 * u, H - 18 * u, 20 * u, { fill: INK, stroke: PAPER, family: "label", weight: "600", strokeWidth: 0.32, align: right ? "right" : "left" });
};

// ── composition helpers ─────────────────────────────────────────────────────

const GOLD = "#d9a441";
const sx = (g, n) => n * g.u; // sheet units (650 x 1000) to canvas pixels
const type = (g, n) => n * g.u * g.k; // type sizes: larger in the phone edition
const margins = (g) => (g.page.side === "right" ? [54 * g.u, g.W - 40 * g.u] : [40 * g.u, g.W - 54 * g.u]);

// A panel with any outline: painted inside, then inked round the edge. Corners
// pushed past the paper bleed off it and lose their border, as in print.
const panel = (g, points, paint, width = 4.4) => {
  const { ctx, u, rand } = g;
  const xs = points.map((p) => p[0]);
  const ys = points.map((p) => p[1]);
  const box = { x: Math.min(...xs), y: Math.min(...ys) };
  box.w = Math.max(...xs) - box.x;
  box.h = Math.max(...ys) - box.y;
  ctx.save();
  ctx.beginPath();
  points.forEach(([x, y], i) => (i ? ctx.lineTo(x, y) : ctx.moveTo(x, y)));
  ctx.closePath();
  ctx.clip();
  paint(box);
  ctx.restore();
  if (!width) return;
  ctx.save();
  ctx.strokeStyle = INK;
  ctx.lineWidth = width * u;
  ctx.lineJoin = "miter";
  ctx.beginPath();
  inkPath(ctx, [...points, points[0]], rand, 1.4 * u);
  ctx.closePath();
  ctx.stroke();
  ctx.restore();
};

const fill = (g, box, color) => {
  g.ctx.fillStyle = color;
  g.ctx.fillRect(box.x, box.y, box.w, box.h);
};

const print = (g, src, box, options) => {
  const photo = src && inkPhoto(src, box.w, box.h, options);
  if (photo) g.ctx.drawImage(photo, box.x, box.y, box.w, box.h);
  return Boolean(photo);
};

// Wrapped text from the top edge `y`; returns where it ends.
const say = (g, text, x, y, width, size, { family = "ui", weight = "500", color = INK, leading = 1.34, max = 12 } = {}) => {
  const { ctx } = g;
  ctx.save();
  ctx.font = font(size, family, weight);
  ctx.fillStyle = color;
  ctx.textAlign = "left";
  ctx.textBaseline = "alphabetic";
  const lines = wrapText(ctx, text, width).slice(0, max);
  lines.forEach((line, i) => ctx.fillText(line, x, y + size * 0.86 + i * size * leading));
  ctx.restore();
  return y + lines.length * size * leading;
};

// Headline lettering with a paper edge, so it can sit across a panel border.
const headline = (g, text, x, baseline, width, size, { fill: ink = INK, stroke = PAPER, tilt = 0, lines = 1 } = {}) => {
  const { ctx } = g;
  const fit = fitWrapped(ctx, text, width, size * lines * 1.1, size, "display", "800", lines, 0.98);
  ctx.save();
  ctx.translate(x, baseline);
  ctx.rotate(tilt);
  fit.lines.forEach((line, i) => outlinedText(g, line, 0, (i - fit.lines.length + 1) * fit.size * 0.98, fit.size, { fill: ink, stroke, strokeWidth: 0.24 }));
  ctx.restore();
  return fit;
};

const handArrow = (g, x, y, length, color = SHU) => {
  const { ctx, u } = g;
  ctx.save();
  ctx.strokeStyle = color;
  ctx.lineWidth = 3 * u;
  ctx.lineCap = ctx.lineJoin = "round";
  ctx.beginPath();
  ctx.moveTo(x, y);
  ctx.quadraticCurveTo(x + length * 0.5, y + 9 * u, x + length, y - 5 * u);
  ctx.moveTo(x + length - 12 * u, y - 11 * u);
  ctx.lineTo(x + length, y - 5 * u);
  ctx.lineTo(x + length - 9 * u, y + 7 * u);
  ctx.stroke();
  ctx.restore();
};

const openCue = (g, right, baseline, color = SHU) => {
  const { ctx } = g;
  const size = type(g, 21);
  ctx.save();
  ctx.font = font(size, "label", "600");
  ctx.fillStyle = color;
  const width = ctx.measureText("Open").width;
  const left = right - width - sx(g, 46);
  ctx.fillText("Open", left, baseline);
  ctx.restore();
  handArrow(g, left + width + sx(g, 9), baseline - size * 0.28, sx(g, 34), color);
};

const roundRect = (ctx, x, y, w, h, r) => {
  ctx.beginPath();
  ctx.roundRect(x, y, w, h, r);
};

// ── drawn art ───────────────────────────────────────────────────────────────

// A tree grown branch by branch, for Treeman.
const inkTree = (g, box) => {
  const { ctx, rand } = g;
  fill(g, box, PAPER);
  gradientTone(g, box, 8, (nx, ny) => 0.05 + (1 - ny) * 0.2);
  const ground = box.y + box.h * 0.94;
  const leaves = [];
  ctx.save();
  ctx.strokeStyle = INK;
  ctx.lineCap = "round";
  const grow = (x, y, angle, length, width, depth) => {
    const bend = angle + (rand() - 0.5) * 0.3;
    const x1 = x + Math.cos(bend) * length;
    const y1 = y + Math.sin(bend) * length;
    ctx.lineWidth = width;
    ctx.beginPath();
    ctx.moveTo(x, y);
    ctx.quadraticCurveTo(x + Math.cos(angle) * length * 0.5, y + Math.sin(angle) * length * 0.5, x1, y1);
    ctx.stroke();
    if (depth === 0) return leaves.push([x1, y1]);
    const forks = depth > 5 ? 3 : 2;
    for (let i = 0; i < forks; i += 1) grow(x1, y1, bend + (i - (forks - 1) / 2) * (0.5 + rand() * 0.34), length * (0.74 + rand() * 0.12), width * 0.66, depth - 1);
  };
  grow(box.x + box.w * 0.56, ground, -Math.PI / 2 - 0.05, box.h * 0.19, box.h * 0.062, 7);
  ctx.restore();
  leaves.forEach(([x, y], i) => {
    ctx.fillStyle = i % 9 === 0 ? SHU : INK;
    ctx.beginPath();
    ctx.ellipse(x, y, box.h * (0.009 + rand() * 0.008), box.h * 0.006, rand() * 3, 0, Math.PI * 2);
    ctx.fill();
  });
  brushStroke(g, box.x - 10, ground, box.x + box.w + 10, ground - box.h * 0.01, box.h * 0.03);
};

// One song, always the same shape: [bar heights 0..1]
const SONG = (() => {
  const rand = seeded(1998);
  return Array.from({ length: 120 }, (_, i) => 0.16 + 0.84 * Math.abs(Math.sin(i * 0.21) * 0.55 + Math.sin(i * 0.67 + 1) * 0.3 + (rand() - 0.5) * 0.5));
})();

const wave = (g, x, y, w, h, { from = 0, bars = 24, color = INK } = {}) => {
  const { ctx } = g;
  const step = w / bars;
  ctx.save();
  ctx.strokeStyle = color;
  ctx.lineWidth = step * 0.56;
  ctx.lineCap = "round";
  ctx.beginPath();
  for (let i = 0; i < bars; i += 1) {
    const half = (h * SONG[(from + i) % SONG.length]) / 2;
    ctx.moveTo(x + (i + 0.5) * step, y - half);
    ctx.lineTo(x + (i + 0.5) * step, y + half);
  }
  ctx.stroke();
  ctx.restore();
};

const phone = (g, x, y, h, tilt, paint) => {
  const { ctx, u } = g;
  const w = h * 0.49;
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(tilt);
  roundRect(ctx, -w / 2 - 7 * u, -h / 2 - 7 * u, w + 14 * u, h + 14 * u, w * 0.17);
  ctx.fillStyle = PAPER;
  ctx.fill();
  roundRect(ctx, -w / 2, -h / 2, w, h, w * 0.15);
  ctx.fillStyle = INK;
  ctx.fill();
  roundRect(ctx, -w / 2 + w * 0.05, -h / 2 + w * 0.05, w * 0.9, h - w * 0.1, w * 0.11);
  ctx.clip();
  paint({ x: -w / 2 + w * 0.05, y: -h / 2 + w * 0.05, w: w * 0.9, h: h - w * 0.1 });
  ctx.restore();
};

const songScreen = (g, color = INK, from = 0) => (s) => {
  fill(g, s, PAPER);
  wave(g, s.x + s.w * 0.08, s.y + s.h * 0.46, s.w * 0.84, s.h * 0.3, { from, bars: 13, color });
  g.ctx.fillStyle = INK;
  g.ctx.beginPath();
  g.ctx.arc(s.x + s.w / 2, s.y + s.h * 0.8, s.w * 0.13, 0, Math.PI * 2);
  g.ctx.fill();
};

const rings = (g, cx, cy, from, to, count, color) => {
  const { ctx, rand, u } = g;
  ctx.save();
  ctx.strokeStyle = color;
  ctx.lineCap = "round";
  for (let i = 0; i < count; i += 1) {
    const radius = from + ((to - from) * i) / (count - 1);
    let a = rand() * 6;
    const end = a + Math.PI * 2;
    while (a < end) {
      const arc = 0.3 + rand() * 1.1;
      ctx.lineWidth = (1.2 + rand() * 3.4) * u * (1 - (i / count) * 0.5);
      ctx.beginPath();
      ctx.arc(cx, cy, radius + (rand() - 0.5) * 2 * u, a, Math.min(end, a + arc));
      ctx.stroke();
      a += arc + 0.05 + rand() * 0.16;
    }
  }
  ctx.restore();
};

const desktopWindow = (g, x, y, w, h, title, { tilt = 0, dark = false, rows = 0 } = {}) => {
  const { ctx, u } = g;
  const bar = Math.min(h * 0.2, 30 * u * g.k);
  ctx.save();
  ctx.translate(x + w / 2, y + h / 2);
  ctx.rotate(tilt);
  ctx.translate(-w / 2, -h / 2);
  roundRect(ctx, 0, 0, w, h, 12 * u);
  ctx.fillStyle = dark ? INK : PAPER;
  ctx.fill();
  ctx.save();
  ctx.clip();
  ctx.fillStyle = INK;
  ctx.fillRect(0, 0, w, bar);
  ctx.fillStyle = PAPER;
  [0, 1, 2].forEach((i) => {
    ctx.beginPath();
    ctx.arc(w - (16 + i * 16) * u, bar / 2, 4.4 * u, 0, Math.PI * 2);
    ctx.fill();
  });
  ctx.font = font(bar * 0.62, "label", "600");
  ctx.textBaseline = "middle";
  ctx.fillText(title, 13 * u, bar * 0.54);
  ctx.strokeStyle = dark ? "rgba(242,237,226,0.7)" : "rgba(20,17,15,0.5)";
  ctx.lineCap = "round";
  ctx.lineWidth = 5 * u;
  const rand = seeded(title.length * 97 + rows);
  for (let i = 0; i < rows; i += 1) {
    const ly = bar + ((h - bar) * (i + 0.8)) / (rows + 0.6);
    ctx.beginPath();
    ctx.moveTo((18 + (i % 3) * 16) * u, ly);
    ctx.lineTo(w * (0.36 + rand() * 0.5), ly);
    ctx.stroke();
  }
  ctx.restore();
  roundRect(ctx, 0, 0, w, h, 12 * u);
  ctx.strokeStyle = INK;
  ctx.lineWidth = 4 * u;
  ctx.stroke();
  ctx.restore();
};

const sprite = (g, name, cx, cy, h, tilt = 0) => {
  const img = images.get(`/assets/story/${name}.webp`);
  if (!img) return;
  const w = (h * img.naturalWidth) / img.naturalHeight;
  g.ctx.save();
  g.ctx.translate(cx, cy);
  g.ctx.rotate(tilt);
  g.ctx.drawImage(img, -w / 2, -h / 2, w, h);
  g.ctx.restore();
};

// Part of a project's screenshot, lying on the page like a card.
const screenshot = (g, name, [x, y, w, h], cx, cy, height, tilt) => {
  const img = images.get(`/assets/projects/${name}.webp`);
  if (!img) return;
  const { ctx } = g;
  const k = height / h;
  ctx.save();
  ctx.translate(cx, cy);
  ctx.rotate(tilt);
  roundRect(ctx, (-w * k) / 2, -height / 2, w * k, height, 17 * k);
  ctx.save();
  ctx.clip();
  ctx.drawImage(img, x, y, w, h, (-w * k) / 2, -height / 2, w * k, height);
  ctx.restore();
  ctx.strokeStyle = INK;
  ctx.lineWidth = 4.4 * g.u;
  ctx.stroke();
  ctx.restore();
};

// Panel art for the stories, painted to fill `b`. The quick view shows the beats'
// art as pictures: public/assets/story/<art>.webp.
const ART = {
  phones(g, b) {
    fill(g, b, INK);
    const cx = b.x + b.w * 0.5;
    const cy = b.y + b.h * 0.5;
    rings(g, cx, cy, b.h * 0.3, b.w * 0.85, 13, PAPER);
    const h = b.h * 0.62;
    const player = images.get("/assets/projects/roomsync-player.webp");
    phone(g, cx - b.w * 0.27, cy + b.h * 0.05, h * 0.84, -0.2, songScreen(g));
    phone(g, cx + b.w * 0.27, cy + b.h * 0.05, h * 0.84, 0.2, songScreen(g));
    phone(g, cx, cy, h, 0, (s) => {
      fill(g, s, INK);
      if (player) g.ctx.drawImage(player, 300, 24, 400, 835, s.x, s.y, s.w, s.h);
    });
  },
  stuck(g, b) {
    fill(g, b, PAPER);
    const cx = b.x + b.w * 0.66;
    const cy = b.y + b.h * 0.5;
    focusLines(g, b, cx, cy, { count: 110, inner: 0.42, width: 1.1 });
    phone(g, cx + b.w * 0.09, cy, b.h * 0.82, 0.07, (s) => fill(g, s, PAPER));
    // the whole song at once: far too big for the door
    const { ctx, u } = g;
    ctx.save();
    ctx.translate(b.x + b.w * 0.28, cy);
    ctx.rotate(-0.05);
    roundRect(ctx, -b.w * 0.34, -b.h * 0.37, b.w * 0.66, b.h * 0.74, 20 * u);
    ctx.fillStyle = SHU;
    ctx.fill();
    ctx.strokeStyle = INK;
    ctx.lineWidth = 5 * u;
    ctx.stroke();
    wave(g, -b.w * 0.3, 0, b.w * 0.58, b.h * 0.52, { bars: 22, color: PAPER });
    ctx.restore();
  },
  pieces(g, b) {
    fill(g, b, INK);
    const { ctx, u, rand } = g;
    const phoneX = b.x + b.w * 0.7;
    const phoneY = b.y + b.h * 0.68;
    const count = 15;
    for (let i = 0; i < count; i += 1) {
      const t = i / (count - 1);
      const x = b.x + b.w * (0.06 + t * 0.62);
      const y = b.y + b.h * (0.86 - Math.sin(t * Math.PI * 0.7 + 0.05) * 0.7);
      const size = b.h * (0.23 - t * 0.1);
      ctx.save();
      ctx.translate(x, y);
      ctx.rotate((rand() - 0.5) * 0.9 + t * 0.3);
      roundRect(ctx, -size * 0.34, -size / 2, size * 0.68, size, 6 * u);
      ctx.fillStyle = i % 5 === 2 ? SHU : PAPER;
      ctx.fill();
      wave(g, -size * 0.26, 0, size * 0.52, size * 0.72, { from: i * 4, bars: 4, color: i % 5 === 2 ? PAPER : INK });
      ctx.restore();
    }
    phone(g, phoneX, phoneY, b.h * 0.52, 0.08, songScreen(g, SHU));
  },
  inline(g, b) {
    fill(g, b, GOLD);
    const cy = b.y + b.h * 0.52;
    const h = Math.min(b.h * 0.72, b.w * 0.56);
    [0.2, 0.5, 0.8].forEach((t) => phone(g, b.x + b.w * t, cy, h, 0, songScreen(g)));
    // the same moment of the song, on every screen
    g.ctx.save();
    g.ctx.strokeStyle = SHU;
    g.ctx.lineWidth = 6 * g.u;
    g.ctx.lineCap = "round";
    g.ctx.beginPath();
    inkPath(g.ctx, [[b.x - 10, cy - h * 0.04], [b.x + b.w + 10, cy - h * 0.05]], g.rand, 3 * g.u);
    g.ctx.stroke();
    g.ctx.restore();
  },
  // the console's own cards: one customer, as each badge sees them
  badges(g, b) {
    fill(g, b, INK);
    const cy = b.y + b.h * 0.52;
    focusLines(g, b, b.x + b.w * 0.5, cy, { count: 90, inner: 0.5, color: PAPER, width: 1.6 });
    const h = Math.min(b.h * 0.92, b.w * 0.68);
    screenshot(g, "kavach-compare", [25, 126, 302, 592], b.x + b.w * 0.18, cy + b.h * 0.05, h * 0.86, -0.1);
    screenshot(g, "kavach-compare", [661, 126, 302, 592], b.x + b.w * 0.82, cy + b.h * 0.05, h * 0.86, 0.1);
    screenshot(g, "kavach-compare", [343, 126, 302, 592], b.x + b.w * 0.5, cy, h, 0);
  },
  console(g, b) {
    fill(g, b, SHU);
    gradientTone(g, b, 9, (nx, ny) => 0.04 + ny * 0.26);
    screenshot(g, "kavach-catalog", [0, 0, 1280, 800], b.x + b.w * 0.6, b.y + b.h * 0.5, b.h * 0.78, -0.07);
  },
  // a support ticket with every private word covered, except one
  leak(g, b) {
    fill(g, b, GOLD);
    const { ctx, u } = g;
    const w = Math.min(b.w * 0.74, b.h * 1.1);
    const h = b.h * 0.84;
    focusLines(g, b, b.x + b.w * 0.46, b.y + b.h * 0.5, { count: 80, inner: 0.7, width: 1.6 });
    ctx.save();
    ctx.translate(b.x + b.w * 0.46, b.y + b.h * 0.5);
    ctx.rotate(-0.05);
    roundRect(ctx, -w / 2, -h / 2, w, h, 12 * u);
    ctx.fillStyle = PAPER;
    ctx.fill();
    ctx.strokeStyle = INK;
    ctx.lineWidth = 4.4 * u;
    ctx.stroke();
    const line = h * 0.125;
    // [from, to, covered], across the ticket
    [
      [[0.08, 0.3], [0.34, 0.62, 1], [0.66, 0.9]],
      [[0.08, 0.5], [0.54, 0.9, 1]],
      [[0.08, 0.36, 1], [0.4, 0.78]],
      [[0.08, 0.24], [0.28, 0.58, 1]]
    ].forEach((row, i) =>
      row.forEach(([from, to, covered]) => {
        const thick = line * (covered ? 0.62 : 0.14);
        ctx.fillStyle = covered ? INK : "rgba(20,17,15,0.5)";
        ctx.fillRect(w * (from - 0.5), -h * 0.36 + i * line - thick / 2, w * (to - from), thick);
      })
    );
    const size = Math.min(h * 0.24, w * 0.2);
    outlinedText(g, "Harish!!!", 0, h * 0.27, size, { fill: SHU, stroke: PAPER, family: "label", weight: "600", align: "center", baseline: "middle" });
    ctx.strokeStyle = SHU;
    ctx.lineWidth = 4.4 * u;
    [0, 0.05].forEach((slip) => {
      ctx.beginPath();
      ctx.ellipse(0, h * 0.265, size * (2.15 + slip), size * (0.84 - slip), -0.03 - slip, 0.4, 6.5);
      ctx.stroke();
    });
    ctx.restore();
  },
  insiders(g, b) {
    fill(g, b, EMERALD);
    gradientTone(g, b, 9, (nx, ny) => 0.05 + ny * 0.3);
    const { ctx, u } = g;
    const h = Math.min(b.h * 0.66, b.w * 0.6);
    const w = h * 0.7;
    [
      ["Teller", GOLD, 0.34, 0.5, -0.07],
      ["Manager", SHU, 0.72, 0.6, 0.06]
    ].forEach(([title, color, x, y, tilt]) => {
      ctx.save();
      ctx.translate(b.x + b.w * x, b.y + b.h * y);
      ctx.rotate(tilt);
      ctx.strokeStyle = PAPER;
      ctx.lineWidth = 7 * u;
      ctx.beginPath();
      ctx.moveTo(-w * 0.34, -b.h);
      ctx.lineTo(0, -h * 0.46);
      ctx.lineTo(w * 0.34, -b.h);
      ctx.stroke();
      roundRect(ctx, -w / 2, -h / 2, w, h, 14 * u);
      ctx.fillStyle = PAPER;
      ctx.fill();
      ctx.save();
      ctx.clip();
      ctx.fillStyle = color;
      ctx.fillRect(-w / 2, -h / 2, w, h * 0.62);
      ctx.fillStyle = INK;
      ctx.beginPath();
      ctx.arc(0, -h * 0.17, h * 0.105, 0, Math.PI * 2);
      ctx.moveTo(-h * 0.22, h * 0.17);
      ctx.ellipse(0, h * 0.17, h * 0.22, h * 0.2, 0, Math.PI, 0);
      ctx.fill();
      ctx.fillRect(-w / 2, h * 0.12, w, 4 * u);
      ctx.fillStyle = PAPER;
      ctx.fillRect(-w / 2, h * 0.12 + 4 * u, w, h);
      ctx.restore();
      roundRect(ctx, -w / 2, -h / 2, w, h, 14 * u);
      ctx.strokeStyle = INK;
      ctx.lineWidth = 4.4 * u;
      ctx.stroke();
      roundRect(ctx, -w * 0.12, -h * 0.45, w * 0.24, h * 0.05, h * 0.025);
      ctx.fillStyle = INK;
      ctx.fill();
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      ctx.font = font(fitSize(ctx, title, w * 0.84, h * 0.15, "label", "600"), "label", "600");
      ctx.fillText(title, 0, h * 0.32);
      ctx.restore();
    });
  },
  // every possible number, one after another, and the armour (kavach) they stop at
  guess(g, b) {
    fill(g, b, INK);
    const { ctx, u } = g;
    const size = b.h * 0.062;
    ctx.save();
    ctx.font = font(size, "label", "500");
    ctx.textBaseline = "middle";
    const step = ctx.measureText("AAAAA0000A").width + size;
    for (let row = 0; row * size * 1.45 < b.h; row += 1) {
      for (let col = 0; col * step < b.w + step; col += 1) {
        const n = String(row * 7 + col + 1).padStart(4, "0");
        ctx.fillStyle = `rgba(242,237,226,${0.7 - (0.5 * col * step) / b.w})`;
        ctx.fillText(`AAAAA${n}A`, b.x + col * step - (row % 2) * step * 0.4 + size, b.y + (row + 0.6) * size * 1.45);
      }
    }
    const s = Math.min(b.h * 0.4, b.w * 0.34);
    ctx.translate(b.x + b.w * 0.56, b.y + b.h * 0.5);
    ctx.rotate(0.05);
    const shield = (k) => {
      ctx.beginPath();
      ctx.moveTo(0, -s * k);
      ctx.quadraticCurveTo(s * 0.45 * k, -s * 0.72 * k, s * 0.84 * k, -s * 0.7 * k);
      ctx.bezierCurveTo(s * 0.88 * k, s * 0.2 * k, s * 0.5 * k, s * 0.74 * k, 0, s * k);
      ctx.bezierCurveTo(-s * 0.5 * k, s * 0.74 * k, -s * 0.88 * k, s * 0.2 * k, -s * 0.84 * k, -s * 0.7 * k);
      ctx.quadraticCurveTo(-s * 0.45 * k, -s * 0.72 * k, 0, -s * k);
      ctx.closePath();
    };
    shield(1.06);
    ctx.fillStyle = INK;
    ctx.fill();
    shield(1);
    ctx.fillStyle = GOLD;
    ctx.fill();
    shield(0.84);
    ctx.strokeStyle = INK;
    ctx.lineWidth = 5 * u;
    ctx.stroke();
    ctx.fillStyle = INK;
    ctx.beginPath();
    ctx.arc(0, -s * 0.14, s * 0.17, 0, Math.PI * 2);
    ctx.moveTo(-s * 0.07, -s * 0.08);
    ctx.lineTo(s * 0.07, -s * 0.08);
    ctx.lineTo(s * 0.14, s * 0.34);
    ctx.lineTo(-s * 0.14, s * 0.34);
    ctx.fill();
    ctx.restore();
  },
  "chimtu-lift"(g, b) {
    fill(g, b, SHU);
    focusLines(g, b, b.x + b.w * 0.56, b.y + b.h * 0.42, { count: 74, inner: 0.5, width: 2.6 });
    sprite(g, "chimtu-lift", b.x + b.w * 0.52, b.y + b.h * 0.56, b.h * 1.04);
  },
  "chimtu-drop"(g, b) {
    fill(g, b, GOLD);
    speedLines(g, b, Math.PI / 2 + 0.08, { count: 54, fade: 0.9, alpha: 0.9 });
    sprite(g, "chimtu-drop", b.x + b.w * 0.5, b.y + b.h * 0.52, b.h * 1.02, 0.08);
  },
  "chimtu-climb"(g, b) {
    fill(g, b, EMERALD);
    gradientTone(g, b, 9, (nx, ny) => 0.05 + ny * 0.3);
    const side = b.x + b.w * 0.44;
    desktopWindow(g, side, b.y + b.h * 0.14, b.w * 0.72, b.h * 1.05, "main.js", { rows: 7 });
    sprite(g, "chimtu-climb", side - b.w * 0.05, b.y + b.h * 0.52, b.h * 0.92, 0.04);
  },
  clutter(g, b) {
    fill(g, b, INK);
    sprite(g, "chimtu-sit", b.x + b.w * 0.55, b.y + b.h * 0.62, b.h * 1.1);
    const w = b.w * 0.37;
    const h = b.h * 0.4;
    [
      ["Timer", 0.13, 0.05, -0.08, 2],
      ["Dashboard", 0.62, 0.06, 0.07, 2],
      ["Tasks", 0.6, 0.46, -0.06, 2],
      ["Notes", 0.05, 0.48, 0.08, 2],
      ["AI agent", 0.31, 0.62, -0.04, 2]
    ].forEach(([title, x, y, tilt, rows]) => desktopWindow(g, b.x + b.w * x, b.y + b.h * y, w, h, title, { tilt, rows }));
  },
  "chimtu-sit"(g, b) {
    fill(g, b, PAPER);
    const floor = b.y + b.h * 0.86;
    brushStroke(g, b.x - 10, floor, b.x + b.w + 10, floor - 4 * g.u, 7 * g.u);
    sprite(g, "chimtu-sit", b.x + b.w * 0.5, floor - b.h * 0.33, b.h * 0.76);
  }
};

const projectArt = (g, data, box) => {
  const src = data.crop?.src ?? data.images?.[0];
  const img = images.get(src);
  if (!img) return inkTree(g, box);
  // crops are set against the width of the picture, so a taller panel shows more, not a closer look
  const filled = Math.max(1, (box.h / box.w) * (img.naturalWidth / img.naturalHeight));
  print(g, src, box, { ...data.crop, zoom: Math.max(1, (data.crop?.zoom ?? 1) / filled) });
};

// ── blocks ──────────────────────────────────────────────────────────────────

const PROJECT = {
  // art across the top of the paper, words underneath
  over(g, data, r) {
    const [left, right] = margins(g);
    const fall = data.seed % 4 ? 34 : -34;
    const edge = r.y + r.h * 0.6;
    panel(g, [[-20, r.y - 20], [g.W + 20, r.y - 20], [g.W + 20, edge - sx(g, fall)], [-20, edge + sx(g, fall)]], (box) => projectArt(g, data, box));
    const long = data.title.length > 18;
    const base = edge + sx(g, (fall > 0 ? 44 : 20) + (long ? 38 : 0));
    headline(g, data.title, left, base, right - left, sx(g, long ? 48 : 58), { lines: long ? 2 : 1 });
    const end = say(g, data.line ?? data.description, left, base + sx(g, 20), right - left, type(g, 22));
    say(g, data.stack?.slice(0, 4).join(", ") ?? "", left, end + sx(g, 4), right - left - sx(g, 110), type(g, 17), { family: "label", color: "#5a5047", max: 1 });
    openCue(g, right, end + sx(g, 20));
  },
  // words first, art running off the foot of the page
  under(g, data, r) {
    const [left, right] = margins(g);
    const top = r.y + sx(g, 22);
    const lines = data.title.length > 18 ? 2 : 1;
    const size = sx(g, lines > 1 ? 46 : 50);
    const fit = fitWrapped(g.ctx, data.title, right - left, size * lines * 1.1, size, "display", "800", lines, 0.98);
    const base = top + fit.size * (fit.lines.length * 0.98);
    headline(g, data.title, left, base, right - left, fit.size, { stroke: null, lines });
    const end = say(g, data.line ?? data.description, left, base + sx(g, 16), right - left, type(g, 22));
    say(g, data.stack?.slice(0, 4).join(", ") ?? "", left, end + sx(g, 4), right - left - sx(g, 110), type(g, 17), { family: "label", color: "#5a5047", max: 1 });
    openCue(g, right, end + sx(g, 20));
    const edge = end + sx(g, 58);
    const fall = data.seed % 2 ? 26 : -26;
    const foot = Math.max(r.y + r.h, g.H) + 20;
    panel(g, [[-20, edge + sx(g, fall)], [g.W + 20, edge - sx(g, fall)], [g.W + 20, foot], [-20, foot]], (box) => projectArt(g, data, box));
  },
  // a page of its own
  solo(g, data, r) {
    const [left, right] = margins(g);
    const fall = data.seed % 2 ? 40 : -40;
    const edge = r.y + r.h * (!data.featured ? 0.67 : g.page.compact ? 0.58 : 0.66);
    panel(g, [[-20, -20], [g.W + 20, -20], [g.W + 20, edge - sx(g, fall)], [-20, edge + sx(g, fall)]], (box) => projectArt(g, data, box));
    const second = data.featured && data.images?.[1];
    if (second) {
      const y = r.y + r.h * 0.34;
      panel(g, [[g.W * 0.4, y + sx(g, 30)], [g.W + 20, y - sx(g, 12)], [g.W + 20, y + sx(g, 212)], [g.W * 0.36, y + sx(g, 236)]], (box) => print(g, second, box, { focus: [0.5, 0.42] }));
    }
    const base = edge + sx(g, fall > 0 ? 62 : 34);
    headline(g, data.title, left, base, right - left, sx(g, data.featured ? 104 : 74), { lines: data.title.length > 16 ? 2 : 1 });
    let y = base + sx(g, 24);
    if (data.featured && data.note) y = say(g, data.note, left, y, right - left, type(g, 25), { family: "label", weight: "600", color: SHU }) + sx(g, 6);
    y = say(g, data.line ?? data.description, left, y, right - left, type(g, g.page.compact ? 22 : 26));
    y = say(g, data.stack?.join(", ") ?? "", left, y + sx(g, 12), right - left, type(g, 18), { family: "label", color: "#5a5047", max: 2 });
    openCue(g, right, Math.min(y + sx(g, 34), r.y + r.h - sx(g, 4)));
  }
};

const DRAW = {
  heading(g, { data }, r) {
    headline(g, data.title, r.x, r.y + sx(g, 62), r.w, sx(g, 72), { stroke: null });
  },

  hand(g, { data }, r) {
    say(g, data.text, r.x, r.y, r.w, type(g, 20), { family: "label", weight: "600", color: SHU });
  },

  contents(g, { data }, r) {
    const edge = r.y + r.h - sx(g, 78);
    panel(g, [[-20, -20], [g.W + 20, -20], [g.W + 20, edge - sx(g, 44)], [-20, edge + sx(g, 30)]], (box) => print(g, data.src, box, { focus: [0.5, 0.31], zoom: 1.25, tone: "hard" }));
    headline(g, data.title, margins(g)[0], edge + sx(g, 34), r.w * 0.86, sx(g, 92), { tilt: -0.07 });
  },

  contentsRow(g, { data }, r) {
    const { ctx } = g;
    const mid = r.y + r.h * 0.6;
    const size = Math.min(sx(g, 42), r.h * 0.52);
    ctx.save();
    ctx.textBaseline = "alphabetic";
    ctx.fillStyle = INK;
    ctx.font = font(size, "display", "700");
    ctx.fillText(data.title, r.x, mid + size * 0.34);
    ctx.fillStyle = SHU;
    ctx.textAlign = "right";
    ctx.font = font(size * 0.94, "label", "600");
    ctx.fillText(data.page, r.x + r.w, mid + size * 0.34);
    ctx.restore();
  },

  prologue(g, { data }) {
    const { ctx, u } = g;
    const [left, right] = margins(g);
    const compact = g.page.compact;
    const edge = sx(g, compact ? 610 : 690);
    panel(g, [[-20, -20], [g.W + 20, -20], [g.W + 20, edge - sx(g, 46)], [-20, edge + sx(g, 46)]], (box) => print(g, data.src, box, { focus: [0.42, 0.44], zoom: 1.08 }));

    // the thought, drawn as one: a cloud, then two puffs down to him
    const cx = sx(g, 178);
    const cy = sx(g, 118);
    const lobes = [[-104, 8, 46], [-66, -34, 48], [-6, -48, 52], [58, -38, 48], [104, 2, 46], [62, 38, 46], [-4, 46, 50], [-64, 40, 46]];
    const puffs = [[70, 122, 20], [98, 164, 11]];
    const cloud = (grow) => {
      ctx.beginPath();
      [...lobes, ...puffs].forEach(([x, y, s]) => {
        ctx.moveTo(cx + (x + s) * u + grow, cy + y * u);
        ctx.arc(cx + x * u, cy + y * u, s * u + grow, 0, Math.PI * 2);
      });
      ctx.fill();
    };
    ctx.fillStyle = INK;
    cloud(4.5 * u);
    ctx.fillStyle = PAPER;
    cloud(0);
    ctx.fillRect(cx - 90 * u, cy - 40 * u, 180 * u, 78 * u);
    ctx.save();
    ctx.fillStyle = INK;
    ctx.font = font(sx(g, 40), "label", "600");
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillText(data.thought, cx, cy);
    ctx.restore();

    const [first, ...last] = data.name.split(" ");
    const size = sx(g, compact ? 88 : 92);
    const nameY = edge + sx(g, 40);
    headline(g, first, left, nameY, right - left, size, { tilt: -0.045 });
    headline(g, last.join(" "), left, nameY + size * 0.98, right - left, size, { tilt: -0.045 });
    let y = nameY + size * 0.98 + sx(g, 26);
    y = say(g, data.role, left, y, right - left, type(g, 28), { weight: "700" });
    data.facts.forEach((fact) => {
      y = say(g, fact, left, y + sx(g, 3), right - left, type(g, 20), { family: "label", color: "#4a4139" });
    });
  },

  paper(g, { data }, r) {
    const { ctx, u } = g;
    const img = images.get(data.image);
    const caption = sx(g, data.big ? 62 : 58) * g.k;
    const ratio = img ? img.naturalWidth / img.naturalHeight : 1.4;
    const h = Math.min(r.h - caption - sx(g, 22), (r.w * 0.93) / ratio);
    const w = h * ratio;
    const cx = r.x + r.w / 2;
    const cy = r.y + sx(g, 14) + h / 2;
    ctx.save();
    ctx.translate(cx, cy);
    ctx.rotate(data.turn);
    ctx.save();
    ctx.shadowColor = "rgba(20,17,15,0.42)";
    ctx.shadowBlur = 16 * u;
    ctx.shadowOffsetX = 5 * u;
    ctx.shadowOffsetY = 8 * u;
    ctx.fillStyle = "#fbf8f1";
    ctx.fillRect(-w / 2 - 8 * u, -h / 2 - 8 * u, w + 16 * u, h + 16 * u);
    ctx.restore();
    print(g, data.image, { x: -w / 2, y: -h / 2, w, h }, {});
    // held down with tape
    ctx.fillStyle = "rgba(217,196,140,0.72)";
    ctx.rotate(-0.05);
    ctx.fillRect(-sx(g, 44), -h / 2 - sx(g, 20), sx(g, 88), sx(g, 27));
    ctx.restore();
    const y = cy + h / 2 + sx(g, data.big ? 30 : 24);
    const size = type(g, data.big ? 27 : 23);
    const x = data.big ? cx - w * 0.46 : r.x + sx(g, 12);
    const end = say(g, data.name, x, y, r.w, size, { weight: "700", max: 1 });
    say(g, [data.big && data.issuer, data.issued].filter(Boolean).join(", ") || data.issuer, x, end - size * 0.12, r.w, type(g, 18), { family: "label", color: "#4a4139", max: 1 });
  },

  ledger(g, { data }, r) {
    if (!data.title) {
      let y = r.y;
      data.rows.forEach((row) => {
        const size = type(g, 20);
        say(g, row.name, r.x, y, r.w, size, { weight: "700", max: 1 });
        const { ctx } = g;
        ctx.font = font(size, "ui", "700");
        const w = ctx.measureText(row.name).width;
        say(g, row.note ?? "", r.x + w + sx(g, 12), y + size * 0.08, r.w - w, type(g, 17), { family: "label", color: "#4a4139", max: 1 });
        y += size * 1.42;
      });
      return;
    }
    const top = say(g, data.title, r.x, r.y, r.w, type(g, 25), { family: "label", weight: "600", color: SHU }) + sx(g, 6);
    const columns = g.page.compact ? 1 : 2;
    const perColumn = Math.ceil(data.rows.length / columns);
    const each = Math.min((r.y + r.h - top) / perColumn, type(g, 108));
    const width = r.w / columns - sx(g, columns > 1 ? 16 : 0);
    data.rows.forEach((row, i) => {
      const x = r.x + Math.floor(i / perColumn) * (width + sx(g, 28));
      const end = say(g, row.name, x, top + (i % perColumn) * each, width, type(g, 21), { weight: "700", leading: 1.15, max: 2 });
      say(g, row.note ?? "", x, end + sx(g, 2), width, type(g, 17), { family: "label", color: "#4a4139", leading: 1.2, max: 2 });
    });
  },

  prize(g, { data }, r) {
    const [left, right] = margins(g);
    const compact = g.page.compact;
    const edge = r.y + (compact ? sx(g, 400) : r.h * 0.54);
    panel(g, [[-20, r.y + sx(g, 24)], [g.W + 20, r.y - sx(g, 6)], [g.W + 20, edge - sx(g, 26)], [-20, edge + sx(g, 22)]], (box) => print(g, data.src, box, { focus: [0.5, 0.45], zoom: compact ? 1 : 1.02 }));
    const { ctx } = g;
    if (data.badge) {
      const size = sx(g, compact ? 220 : 170);
      ctx.save();
      ctx.translate(left - sx(g, 6), edge + size * 0.46);
      ctx.rotate(-0.1);
      outlinedText(g, data.badge, 0, 0, fitSize(ctx, data.badge, right - left, size, "display", "800"), { fill: SHU, stroke: PAPER, strokeWidth: 0.16 });
      ctx.restore();
    }
    const x = compact ? left : left + sx(g, 316);
    let y = edge + sx(g, compact ? 150 : 78);
    const width = right - x;
    const size = fitSize(ctx, data.name, width, sx(g, compact ? 66 : 50), "display", "800");
    y = say(g, data.name, x, y, width, size, { family: "display", weight: "800", leading: 1.12 });
    y = say(g, data.line ?? data.note ?? "", x, y + sx(g, 6), width, type(g, 20), {});
    openCue(g, right, y + sx(g, 24));
  },

  chapter(g, { data }, r) {
    const { ctx } = g;
    const edge = r.y + r.h - sx(g, 40);
    panel(g, [[-20, -20], [g.W + 20, -20], [g.W + 20, edge - sx(g, 62)], [-20, edge + sx(g, 30)]], (box) => {
      fill(g, box, INK);
      focusLines(g, box, g.W * 0.72, r.h * 0.36, { count: 96, inner: 0.5, color: PAPER, width: 1.1, alpha: 0.85 });
      if (data.jp) verticalText(g, data.jp, g.W - sx(g, 78), sx(g, 22), Math.min(sx(g, 98), r.h * 0.21), { color: SHU });
      const [first, ...rest] = data.title.split(" ");
      ctx.save();
      ctx.translate(sx(g, 26), r.h * 0.56);
      ctx.rotate(-0.09);
      const big = fitSize(ctx, first, g.W * 0.74, sx(g, 220), "display", "800");
      outlinedText(g, first, 0, 0, big, { fill: PAPER, stroke: INK, strokeWidth: 0.12 });
      outlinedText(g, rest.join(" "), sx(g, 8), big * 0.62, big * 0.58, { fill: PAPER, stroke: INK, strokeWidth: 0.16 });
      ctx.restore();
    });
  },

  project(g, { data }, r) {
    PROJECT[data.template](g, data, r);
  },

  storyCover(g, { data }, r) {
    const [left, right] = margins(g);
    const edge = r.y + r.h * (g.page.compact ? 0.7 : 0.74);
    panel(g, [[-20, -20], [g.W + 20, -20], [g.W + 20, edge - sx(g, 40)], [-20, edge + sx(g, 26)]], (box) => ART[data.art]?.(g, box));
    const base = edge + sx(g, 34);
    headline(g, data.title, left, base, (right - left) * 0.98, sx(g, 112), { tilt: -0.05 });
    const end = say(g, data.story.intro, left, base + sx(g, 26), right - left, type(g, 23), { family: "label", weight: "500", leading: 1.3 });
    openCue(g, right, Math.min(end + sx(g, 22), r.y + r.h - sx(g, 2)));
  },

  beat(g, { data }, r) {
    const [left, right] = margins(g);
    const words = (x, y, width) => {
      if (data.time) y = say(g, data.time, x, y, width, type(g, 20), { family: "label", weight: "600", color: SHU }) + sx(g, 4);
      say(g, data.text, x, y, width, type(g, 22), { family: "label", weight: "500", leading: 1.3 });
    };
    const top = r.y + sx(g, r.y < 1 ? -20 : 12);
    const foot = r.y + r.h - sx(g, 12);
    if (g.page.compact) {
      const edge = r.y + r.h * (r.h > g.H * 0.6 ? 0.74 : 0.57);
      const fall = sx(g, data.seed % 2 ? 22 : -22);
      panel(g, [[-20, top], [g.W + 20, top], [g.W + 20, edge - fall], [-20, edge + fall]], (box) => ART[data.art]?.(g, box));
      return words(left, edge + sx(g, 38), right - left);
    }
    // art and words trade sides down the page, with a slanted cut between them
    const artLeft = data.seed % 2 === 1;
    const cut = g.W * (artLeft ? 0.57 : 0.43);
    const lean = sx(g, 26);
    const points = artLeft ? [[-20, top], [cut + lean, top], [cut - lean, foot], [-20, foot]] : [[cut + lean, top], [g.W + 20, top], [g.W + 20, foot], [cut - lean, foot]];
    panel(g, points, (box) => ART[data.art]?.(g, box));
    const textX = artLeft ? cut + lean + sx(g, 18) : left;
    const textW = artLeft ? right - textX : cut - lean - sx(g, 16) - left;
    const { ctx } = g;
    ctx.font = font(type(g, 22), "label", "500");
    const height = wrapText(ctx, data.text, textW).length * type(g, 22) * 1.3 + (data.time ? type(g, 20) * 1.34 + sx(g, 4) : 0);
    words(textX, (r.y + r.y + r.h) / 2 - height / 2, textW);
  },

  // a pause between chapters
  interlude(g, { data }) {
    const { W, H } = g;
    const cut = H * (0.4 + g.rand() * 0.14);
    panel(g, [[-20, -20], [W + 20, -20], [W + 20, cut - H * 0.05], [-20, cut + H * 0.03]], (box) => {
      fill(g, box, INK);
      focusLines(g, box, W * (0.3 + 0.4 * (data.seed % 2)), cut * 0.5, { count: 110, inner: 0.4, color: PAPER, width: 1.4 });
    });
    panel(g, [[-20, cut + H * 0.045], [W + 20, cut - H * 0.035], [W + 20, H + 20], [-20, H + 20]], (box) => inkTree(g, box));
  },

  contactArt(g, { data }, r) {
    const edge = r.y + r.h - sx(g, 62);
    panel(g, [[-20, -20], [g.W + 20, -20], [g.W + 20, edge + sx(g, 26)], [-20, edge - sx(g, 40)]], (box) => print(g, data.src, box, { focus: [0.5, 0.27], zoom: 1.02, tone: "soft" }));
    headline(g, data.title, margins(g)[0], edge + sx(g, 26), r.w * 0.8, sx(g, 96), { tilt: 0.05 });
  },

  contactRow(g, { data }, r) {
    const { ctx } = g;
    const label = type(g, 18);
    const top = r.y + r.h * 0.5 - type(g, 24);
    say(g, data.label, r.x, top, r.w, label, { family: "label", weight: "600", color: SHU, max: 1 });
    const size = fitSize(ctx, data.value, r.w - sx(g, 58), type(g, 27), "ui", "700");
    say(g, data.value, r.x, top + label * 1.2, r.w, size, { weight: "700", max: 1 });
    handArrow(g, r.x + r.w - sx(g, 36), top + label * 1.2 + size * 0.55, sx(g, 34), INK);
  },

  closing(g, { data }) {
    const { W, H } = g;
    const box = { x: 0, y: 0, w: W, h: H };
    if (!print(g, data.src, box, { focus: [0.5, 0.62], zoom: 1.12, tone: "soft" })) inkTree(g, box);
    verticalText(g, "続く", W - sx(g, 104), sx(g, 46), sx(g, 134), { color: PAPER, outline: sx(g, 16), outlineColor: INK });
    headline(g, data.next, margins(g)[0], H - sx(g, 118), W * 0.86, sx(g, 104), { tilt: -0.05, fill: PAPER, stroke: INK });
    g.ctx.save();
    g.ctx.translate(margins(g)[0], H - sx(g, 62));
    g.ctx.rotate(-0.05);
    outlinedText(g, "to be continued", 0, 0, sx(g, 44), { family: "label", weight: "600", fill: PAPER, stroke: INK, strokeWidth: 0.26 });
    g.ctx.restore();
  }
};

// ── entry point ─────────────────────────────────────────────────────────────

export const renderPage = (page, height) => {
  const H = Math.round(height);
  const W = Math.round(H * PAGE_ASPECT);
  const canvas = makeCanvas(W, H);
  const ctx = canvas.getContext("2d");
  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = "high";
  const g = { ctx, W, H, u: H / 1000, k: page.compact ? 1.26 : 1, rand: seeded(page.index * 7919 + 101), page };
  paper(g);
  page.blocks.forEach((block) => {
    const [x, y, w, h] = block.rect;
    const draw = DRAW[block.kind];
    if (draw) draw(g, block, { x: x * W, y: y * H, w: w * W, h: h * H });
  });
  pageNumber(g);
  return canvas;
};

export const renderSketchPage = (page, height) => {
  const H = Math.round(height);
  const W = Math.round(H * PAGE_ASPECT);
  const canvas = makeCanvas(W, H);
  const ctx = canvas.getContext("2d");
  const g = { ctx, W, H, u: H / 1000, rand: seeded(page.index * 31 + 7), page };
  ctx.fillStyle = PAPER;
  ctx.fillRect(0, 0, W, H);
  page.blocks.forEach((block) => {
    const [x, y, w, h] = block.rect;
    const r = { x: x * W, y: y * H, w: w * W, h: h * H };
    if (block.kind === "contentsRow" || block.kind === "contactRow") {
      ctx.fillStyle = INK;
      ctx.fillRect(r.x, r.y + r.h * 0.45, r.w * 0.6, Math.max(2, r.h * 0.12));
    } else if (block.kind === "heading" || block.kind === "hand" || block.kind === "ledger") {
      ctx.fillStyle = INK;
      ctx.fillRect(r.x, r.y + r.h * 0.35, r.w * 0.7, r.h * 0.25);
    } else {
      gradientTone(g, r, 9, (nx, ny) => 0.1 + ny * 0.3);
      inkRect(g, r.x, r.y, r.w, r.h, 3);
    }
  });
  pageNumber(g);
  return canvas;
};
