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

const panelClip = (g, r, fn) => {
  const { ctx } = g;
  ctx.save();
  ctx.beginPath();
  ctx.rect(r.x, r.y, r.w, r.h);
  ctx.clip();
  fn();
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

const dotTone = (g, r, spacing, coverage, color = INK) => {
  const { ctx, u } = g;
  const step = spacing * u;
  const radius = Math.sqrt(clamp(coverage, 0, 0.85) / Math.PI) * step;
  ctx.save();
  ctx.beginPath();
  ctx.rect(r.x, r.y, r.w, r.h);
  ctx.clip();
  ctx.translate(r.x + r.w / 2, r.y + r.h / 2);
  ctx.rotate(Math.PI / 4);
  const reach = Math.hypot(r.w, r.h) / 2 + step;
  ctx.fillStyle = color;
  ctx.beginPath();
  for (let y = -reach; y <= reach; y += step) {
    for (let x = -reach; x <= reach; x += step) {
      ctx.moveTo(x + radius, y);
      ctx.arc(x, y, radius, 0, Math.PI * 2);
    }
  }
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
  ctx.strokeText(text, x, y);
  ctx.fillStyle = fill;
  ctx.fillText(text, x, y);
  ctx.restore();
};

const monoTag = (g, text, x, y, size, { bg = INK, fg = PAPER, border = null, padX = 0.65, align = "left" } = {}) => {
  const { ctx, u } = g;
  ctx.save();
  ctx.font = font(size, "label", "600");
  const w = ctx.measureText(text).width + size * padX * 2;
  const h = size * 1.68;
  const left = align === "right" ? x - w : x;
  ctx.fillStyle = bg;
  ctx.fillRect(left, y, w, h);
  if (border) {
    ctx.strokeStyle = border;
    ctx.lineWidth = 1.4 * u;
    ctx.strokeRect(left, y, w, h);
  }
  ctx.fillStyle = fg;
  ctx.textAlign = "left";
  ctx.textBaseline = "middle";
  ctx.fillText(text, left + size * padX, y + h / 2 + size * 0.04);
  ctx.restore();
  return { w, h };
};

// ── photographs → clean continuous-tone archival black-and-white ──────────────

const photoCache = new Map();

export const inkPhoto = (src, width, height, { focus = [0.5, 0.5], tone = "normal", zoom = 1, ink = INK_RGB, paper = PAPER_RGB, transparentPaper = false } = {}) => {
  const img = images.get(src);
  if (!img) return null;
  const w = Math.max(8, Math.round(width));
  const h = Math.max(8, Math.round(height));
  const key = `${src}|${w}|${h}|${tone}|${zoom}|${focus.join(",")}|${ink.join(",")}|${paper.join(",")}|${transparentPaper}`;
  if (photoCache.has(key)) return photoCache.get(key);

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
    if (transparentPaper) {
      px[o] = ink[0];
      px[o + 1] = ink[1];
      px[o + 2] = ink[2];
      px[o + 3] = inkAmount * 255;
    } else {
      px[o] = paper[0] + (ink[0] - paper[0]) * inkAmount;
      px[o + 1] = paper[1] + (ink[1] - paper[1]) * inkAmount;
      px[o + 2] = paper[2] + (ink[2] - paper[2]) * inkAmount;
      px[o + 3] = 255;
    }
  }
  ctx.putImageData(image, 0, 0);
  photoCache.set(key, canvas);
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
  const { ctx, W, H, u, page } = g;
  ctx.save();
  ctx.font = font(17.5 * u, "label", "600");
  ctx.fillStyle = "#3a322b";
  ctx.textBaseline = "middle";
  const y = H - 28 * u;
    if (page.side === "right") {
    ctx.textAlign = "right";
    ctx.fillText(page.number, W - 40 * u, y);
  } else {
    ctx.textAlign = "left";
    ctx.fillText(page.number, 40 * u, y);
  }
  ctx.restore();
};

// ── bespoke project technical vector-ink schematics ─────────────────────────

const drawProjectFigure = (g, fig, figureKey, inverted) => {
  const { ctx, u } = g;
  const stroke = inverted ? PAPER : INK;
  const muted = inverted ? "rgba(242,237,226,0.35)" : "rgba(20,17,15,0.28)";
  const accent = SHU;
  const bg = inverted ? "rgba(242,237,226,0.04)" : "rgba(20,17,15,0.035)";

  ctx.save();
  ctx.fillStyle = bg;
  ctx.fillRect(fig.x, fig.y, fig.w, fig.h);
  ctx.strokeStyle = muted;
  ctx.lineWidth = 1.4 * u;
  ctx.strokeRect(fig.x, fig.y, fig.w, fig.h);

  // Micro calibration grid inside schematic box
  ctx.strokeStyle = muted;
  ctx.lineWidth = 0.6 * u;
  for (let gx = 0.25; gx < 1; gx += 0.25) {
    ctx.beginPath();
    ctx.moveTo(fig.x + fig.w * gx, fig.y);
    ctx.lineTo(fig.x + fig.w * gx, fig.y + fig.h);
    ctx.stroke();
  }
  for (let gy = 0.25; gy < 1; gy += 0.25) {
    ctx.beginPath();
    ctx.moveTo(fig.x, fig.y + fig.h * gy);
    ctx.lineTo(fig.x + fig.w, fig.y + fig.h * gy);
    ctx.stroke();
  }

  const cx = fig.x + fig.w / 2;
  const cy = fig.y + fig.h * 0.48;
  const s = Math.min(fig.w, fig.h);

  ctx.strokeStyle = stroke;
  ctx.fillStyle = stroke;
  ctx.lineWidth = 1.8 * u;

  switch (figureKey) {
    case "iris": {
      // Multi-turn conversational state graph + waveform
      const nodes = [
        [cx - s * 0.24, cy - s * 0.18],
        [cx + s * 0.24, cy - s * 0.22],
        [cx, cy + s * 0.02],
        [cx - s * 0.22, cy + s * 0.24],
        [cx + s * 0.24, cy + s * 0.22]
      ];
      ctx.beginPath();
      [
        [0, 2], [1, 2], [2, 3], [2, 4], [0, 1]
      ].forEach(([a, b]) => {
        ctx.moveTo(nodes[a][0], nodes[a][1]);
        ctx.lineTo(nodes[b][0], nodes[b][1]);
      });
      ctx.stroke();
      nodes.forEach(([nx, ny], idx) => {
        ctx.fillStyle = idx === 2 ? accent : inverted ? INK : PAPER;
        ctx.beginPath();
        ctx.arc(nx, ny, idx === 2 ? s * 0.085 : s * 0.058, 0, Math.PI * 2);
        ctx.fill();
        ctx.strokeStyle = stroke;
        ctx.stroke();
      });
      break;
    }
    case "resume": {
      // Document AST blocks + radial ATS arc gauge
      const docW = fig.w * 0.42;
      const docH = fig.h * 0.56;
      const dx = fig.x + fig.w * 0.12;
      const dy = fig.y + fig.h * 0.16;
      ctx.strokeRect(dx, dy, docW, docH);
      for (let i = 0; i < 4; i += 1) {
        ctx.fillRect(dx + docW * 0.15, dy + docH * (0.2 + i * 0.18), docW * (i === 0 ? 0.5 : 0.7), 2.5 * u);
      }
      const gx = fig.x + fig.w * 0.75;
      const gy = cy;
      const gr = s * 0.19;
      ctx.beginPath();
      ctx.arc(gx, gy, gr, 0, Math.PI * 2);
      ctx.strokeStyle = muted;
      ctx.stroke();
      ctx.beginPath();
      ctx.arc(gx, gy, gr, -Math.PI / 2, Math.PI * 0.92);
      ctx.strokeStyle = accent;
      ctx.lineWidth = 4 * u;
      ctx.stroke();
      break;
    }
    case "roomsync": {
      // Dual peer nodes + synchronized phase wave
      const r1 = [fig.x + fig.w * 0.2, cy - s * 0.18];
      const r2 = [fig.x + fig.w * 0.8, cy - s * 0.18];
      ctx.strokeRect(r1[0] - 12 * u, r1[1] - 10 * u, 24 * u, 20 * u);
      ctx.strokeRect(r2[0] - 12 * u, r2[1] - 10 * u, 24 * u, 20 * u);
      ctx.beginPath();
      ctx.setLineDash([4 * u, 4 * u]);
      ctx.moveTo(r1[0] + 14 * u, r1[1]);
      ctx.lineTo(r2[0] - 14 * u, r2[1]);
      ctx.stroke();
      ctx.setLineDash([]);
      ctx.beginPath();
      for (let t = 0; t <= 40; t += 1) {
        const px = fig.x + fig.w * 0.12 + (t / 40) * fig.w * 0.76;
        const py = cy + s * 0.16 + Math.sin((t / 40) * Math.PI * 4) * s * 0.11;
        if (t === 0) ctx.moveTo(px, py);
        else ctx.lineTo(px, py);
      }
      ctx.strokeStyle = accent;
      ctx.stroke();
      break;
    }
    case "treeman": {
      // Accessible hub-bridge diamond + branch graph
      ctx.beginPath();
      ctx.moveTo(cx, cy - s * 0.24);
      ctx.lineTo(cx + s * 0.24, cy);
      ctx.lineTo(cx, cy + s * 0.24);
      ctx.lineTo(cx - s * 0.24, cy);
      ctx.closePath();
      ctx.stroke();
      ctx.beginPath();
      ctx.arc(cx, cy, s * 0.08, 0, Math.PI * 2);
      ctx.fillStyle = accent;
      ctx.fill();
      [[-0.24, 0], [0.24, 0], [0, -0.24], [0, 0.24]].forEach(([ox, oy]) => {
        ctx.beginPath();
        ctx.arc(cx + ox * s, cy + oy * s, s * 0.036, 0, Math.PI * 2);
        ctx.fillStyle = stroke;
        ctx.fill();
      });
      break;
    }
    case "star98": {
      // Box-whisker & district distribution histogram
      const baseLine = fig.y + fig.h * 0.72;
      ctx.beginPath();
      ctx.moveTo(fig.x + fig.w * 0.12, baseLine);
      ctx.lineTo(fig.x + fig.w * 0.88, baseLine);
      ctx.moveTo(fig.x + fig.w * 0.16, fig.y + fig.h * 0.16);
      ctx.lineTo(fig.x + fig.w * 0.16, baseLine);
      ctx.stroke();
      const heights = [0.28, 0.52, 0.74, 0.62, 0.44, 0.34];
      const bw = (fig.w * 0.64) / heights.length;
      heights.forEach((hv, i) => {
        const bh = fig.h * 0.52 * hv;
        const bx = fig.x + fig.w * 0.2 + i * bw;
        ctx.fillStyle = i === 2 ? accent : stroke;
        ctx.fillRect(bx, baseLine - bh, bw * 0.68, bh);
      });
      break;
    }
    case "placement": {
      // Relational SQL join blocks
      const boxes = [
        [fig.x + fig.w * 0.14, fig.y + fig.h * 0.18],
        [fig.x + fig.w * 0.54, fig.y + fig.h * 0.18],
        [fig.x + fig.w * 0.34, fig.y + fig.h * 0.52]
      ];
      boxes.forEach(([bx, by], i) => {
        ctx.strokeStyle = i === 2 ? accent : stroke;
        ctx.strokeRect(bx, by, fig.w * 0.32, fig.h * 0.22);
        ctx.fillStyle = i === 2 ? accent : stroke;
        ctx.fillRect(bx, by, fig.w * 0.32, fig.h * 0.06);
      });
      ctx.strokeStyle = stroke;
      ctx.beginPath();
      ctx.moveTo(fig.x + fig.w * 0.3, fig.y + fig.h * 0.4);
      ctx.lineTo(fig.x + fig.w * 0.44, fig.y + fig.h * 0.52);
      ctx.moveTo(fig.x + fig.w * 0.7, fig.y + fig.h * 0.4);
      ctx.lineTo(fig.x + fig.w * 0.56, fig.y + fig.h * 0.52);
      ctx.stroke();
      break;
    }
    case "predictor": {
      // Scatter cloud + fitted multivariate regression line
      const axX = fig.x + fig.w * 0.15;
      const axY = fig.y + fig.h * 0.72;
      ctx.beginPath();
      ctx.moveTo(axX, fig.y + fig.h * 0.16);
      ctx.lineTo(axX, axY);
      ctx.lineTo(fig.x + fig.w * 0.88, axY);
      ctx.stroke();
      const pts = [[0.2, 0.62], [0.32, 0.54], [0.42, 0.58], [0.54, 0.41], [0.66, 0.36], [0.78, 0.25]];
      pts.forEach(([px, py]) => {
        ctx.beginPath();
        ctx.arc(fig.x + fig.w * px, fig.y + fig.h * py, 3 * u, 0, Math.PI * 2);
        ctx.fill();
      });
      ctx.strokeStyle = accent;
      ctx.lineWidth = 2.4 * u;
      ctx.beginPath();
      ctx.moveTo(fig.x + fig.w * 0.18, fig.y + fig.h * 0.66);
      ctx.lineTo(fig.x + fig.w * 0.84, fig.y + fig.h * 0.21);
      ctx.stroke();
      break;
    }
    case "zoet": {
      // 2x2 WebRTC tiles + OpenCV gaze target reticle
      const gw = fig.w * 0.34;
      const gh = fig.h * 0.26;
      const gx = fig.x + fig.w * 0.14;
      const gy = fig.y + fig.h * 0.16;
      [
        [gx, gy],
        [gx + gw + 8 * u, gy],
        [gx, gy + gh + 8 * u],
        [gx + gw + 8 * u, gy + gh + 8 * u]
      ].forEach(([tx, ty], i) => {
        ctx.strokeStyle = i === 0 ? accent : stroke;
        ctx.strokeRect(tx, ty, gw, gh);
      });
      // Reticle in frame 0
      const rx = gx + gw / 2;
      const ry = gy + gh / 2;
      ctx.strokeStyle = accent;
      ctx.beginPath();
      ctx.arc(rx, ry, gh * 0.28, 0, Math.PI * 2);
      ctx.moveTo(rx - gh * 0.38, ry);
      ctx.lineTo(rx + gh * 0.38, ry);
      ctx.moveTo(rx, ry - gh * 0.38);
      ctx.lineTo(rx, ry + gh * 0.38);
      ctx.stroke();
      break;
    }
    case "chimtu": {
      // 3D voxel desktop pet + window titlebar climb schematic
      const floorY = fig.y + fig.h * 0.78;
      ctx.strokeStyle = stroke;
      ctx.beginPath();
      ctx.moveTo(fig.x + fig.w * 0.12, floorY);
      ctx.lineTo(fig.x + fig.w * 0.88, floorY);
      ctx.stroke();

      // Target desktop window frame with titlebar
      const wx = fig.x + fig.w * 0.48;
      const wy = fig.y + fig.h * 0.22;
      const ww = fig.w * 0.36;
      const wh = fig.h * 0.4;
      ctx.strokeStyle = stroke;
      ctx.strokeRect(wx, wy, ww, wh);
      ctx.fillStyle = stroke;
      ctx.fillRect(wx, wy, ww, fig.h * 0.08);

      // Dashed parkour jump arc from floor to window edge
      ctx.save();
      ctx.strokeStyle = accent;
      ctx.setLineDash([4 * u, 4 * u]);
      ctx.beginPath();
      ctx.moveTo(fig.x + fig.w * 0.3, floorY - s * 0.16);
      ctx.quadraticCurveTo(fig.x + fig.w * 0.4, fig.y + fig.h * 0.16, wx, wy + wh * 0.35);
      ctx.stroke();
      ctx.restore();

      // Voxel pet silhouette (head, torso, limbs + accent core)
      const vx = fig.x + fig.w * 0.27;
      const headS = s * 0.14;
      const bodyW = s * 0.16;
      const bodyH = s * 0.18;
      const headY = floorY - s * 0.44;
      const bodyY = headY + headS + 2 * u;
      ctx.fillStyle = inverted ? INK : PAPER;
      ctx.strokeStyle = stroke;
      ctx.strokeRect(vx - headS / 2, headY, headS, headS);
      ctx.fillRect(vx - bodyW / 2, bodyY, bodyW, bodyH);
      ctx.strokeRect(vx - bodyW / 2, bodyY, bodyW, bodyH);
      // Accent chest / visor voxel
      ctx.fillStyle = accent;
      ctx.fillRect(vx - bodyW * 0.24, bodyY + bodyH * 0.22, bodyW * 0.48, bodyH * 0.32);
      // Legs to floor
      ctx.strokeStyle = stroke;
      ctx.beginPath();
      ctx.moveTo(vx - bodyW * 0.25, bodyY + bodyH);
      ctx.lineTo(vx - bodyW * 0.25, floorY);
      ctx.moveTo(vx + bodyW * 0.25, bodyY + bodyH);
      ctx.lineTo(vx + bodyW * 0.25, floorY);
      ctx.stroke();
      break;
    }
    case "kavach": {
      // Shield over a masked record: one value shown, the rest barred
      const sw = s * 0.34;
      const top = cy - s * 0.36;
      ctx.beginPath();
      ctx.moveTo(cx, top);
      ctx.lineTo(cx + sw, top + s * 0.12);
      ctx.quadraticCurveTo(cx + sw, cy + s * 0.22, cx, cy + s * 0.4);
      ctx.quadraticCurveTo(cx - sw, cy + s * 0.22, cx - sw, top + s * 0.12);
      ctx.closePath();
      ctx.stroke();
      [0.4, 0.4, 0.26].forEach((w, i) => {
        ctx.fillStyle = i === 1 ? accent : stroke;
        ctx.fillRect(cx - (s * w) / 2, cy - s * 0.14 + i * s * 0.13, s * w, s * 0.065);
      });
      break;
    }
    default: {
      // IoT Tracker exploded orthographic bearing rings & housing
      [0.28, 0.19, 0.1].forEach((rr, idx) => {
        ctx.strokeStyle = idx === 2 ? accent : stroke;
        ctx.beginPath();
        ctx.arc(cx, cy, s * rr, 0, Math.PI * 2);
        ctx.stroke();
      });
      ctx.strokeStyle = stroke;
      ctx.beginPath();
      ctx.moveTo(cx - s * 0.34, cy);
      ctx.lineTo(cx + s * 0.34, cy);
      ctx.moveTo(cx, cy - s * 0.34);
      ctx.lineTo(cx, cy + s * 0.34);
      ctx.stroke();
      break;
    }
  }

  ctx.restore();
};

// ── block drawers ───────────────────────────────────────────────────────────

const CLOSING_INK = { focus: [0.5, 0.72], zoom: 1.48, tone: "soft", cellScale: 0.95 };
const CLOSING_PANEL = 0.8;

export const warmPagePhotos = (page, height) => {
  const H = Math.round(height);
  const W = Math.round(H * PAGE_ASPECT);
  page.blocks.forEach(({ kind, rect, data }) => {
    if (!data?.src) return;
    const w = rect[2] * W;
    const h = rect[3] * H;
    if (kind === "photoPanel") inkPhoto(data.src, w, h, { focus: data.focus, tone: data.tone });
    if (kind === "closing") inkPhoto(data.src, w, h * CLOSING_PANEL, CLOSING_INK);
  });
};

const DRAW = {
  header(g, { data }, r) {
    const { ctx, u } = g;
    const tagSize = data.compact ? 14.5 * u : 16 * u;
    const tagBox = monoTag(g, data.label, r.x, r.y, tagSize);
    const jpSize = data.compact ? 22 * u : 28 * u;
    const jpCol = data.jp ? jpSize * 1.5 : 0;
    if (data.compact) {
      const startX = r.x + tagBox.w + 16 * u;
      const availW = r.w - (startX - r.x) - jpCol - 10 * u;
      const size = fitSize(ctx, data.title, availW, 30 * u, "display", "800");
      ctx.save();
      ctx.font = font(size, "display", "800");
      ctx.fillStyle = INK;
      ctx.textBaseline = "middle";
      ctx.textAlign = "left";
      ctx.fillText(data.title, startX, r.y + tagBox.h * 0.5);
      if (data.jp) {
        ctx.font = font(jpSize * 0.8, "ui", "700");
        ctx.textAlign = "right";
        ctx.fillText(data.jp, r.x + r.w, r.y + tagBox.h * 0.5);
      }
      ctx.restore();
      brushStroke(g, r.x, r.y + r.h - 5 * u, r.x + r.w, r.y + r.h - 7 * u, 4 * u);
      return;
    }
    const maxTitle = Math.min(data.big ? 78 * u : 62 * u, r.h - tagSize * 1.8 - 16 * u);
    const glyphs = [...(data.jp ?? "")].length;
    const fitJp = glyphs ? Math.min(jpSize, (r.h - 4 * u) / (glyphs * 1.04 + 0.4)) : 0;
    const titleSize = fitSize(ctx, data.title, r.w - (glyphs ? fitJp * 1.65 : 0) - 8 * u, maxTitle, "display", "800");
    const baseline = r.y + tagSize * 1.7 + titleSize * 0.94;
    ctx.save();
    ctx.font = font(titleSize, "display", "800");
    ctx.fillStyle = INK;
    ctx.textAlign = "left";
    ctx.fillText(data.title, r.x, baseline);
    ctx.restore();
    brushStroke(g, r.x - 2 * u, baseline + 12 * u, r.x + r.w * 0.84, baseline + 9 * u, 6.5 * u);
    if (glyphs) {
      const jx = r.x + r.w - fitJp * 0.6;
      const height = glyphs * fitJp * 1.04;
      gradientTone(g, { x: jx - fitJp * 0.7, y: r.y, w: fitJp * 1.4, h: height + fitJp * 0.35 }, 7, () => 0.16);
      verticalText(g, data.jp, jx, r.y + fitJp * 0.14, fitJp, { outline: 5 * u });
    }
  },

  tocHeader(g, { data }, r) {
    const { ctx, u } = g;
    const kanjiSize = 112 * u;
    const kx = r.x + r.w - kanjiSize * 0.6;
    gradientTone(g, { x: r.x + r.w - kanjiSize * 1.32, y: r.y - 6 * u, w: kanjiSize * 1.38, h: r.h + 4 * u }, 8, (nx, ny) => 0.05 + ny * 0.38);
    verticalText(g, data.jp, kx, r.y + 4 * u, kanjiSize * 0.74, { outline: 9 * u });
    monoTag(g, data.label, r.x, r.y, 16 * u);
    const size = fitSize(ctx, data.title, r.w - kanjiSize * 1.45, 68 * u, "display", "800");
    ctx.font = font(size, "display", "800");
    ctx.fillStyle = INK;
    ctx.fillText(data.title, r.x, r.y + 32 * u + size);
    brushStroke(g, r.x - 2 * u, r.y + 52 * u + size, r.x + r.w - kanjiSize * 1.4, r.y + 49 * u + size, 6.5 * u);
    ctx.font = font(21 * u, "ui", "600");
    ctx.fillStyle = "#2b241f";
    ctx.fillText("Select a chapter to jump to it", r.x, r.y + 88 * u + size);
  },

  tocEntry(g, { data }, r) {
    const { ctx, u } = g;
    const mid = r.y + r.h / 2;
    const numberSize = Math.min(26 * u, r.h * 0.45);
    const folio = String(data.pageNumber);
    ctx.save();
    ctx.textBaseline = "middle";
    ctx.font = font(numberSize, "label", "600");
    ctx.textAlign = "right";
    ctx.fillStyle = SHU;
    ctx.fillText(folio, r.x + r.w, mid + 2 * u);
    const numberW = ctx.measureText(folio).width;

    ctx.textAlign = "left";
    const labelSize = Math.min(16 * u, r.h * 0.25);
    ctx.font = font(labelSize, "label", "600");
    ctx.fillStyle = "#3e3730";
    const labelText = data.label ? `${data.label}  ·  ${data.jp}` : data.jp;
    ctx.fillText(labelText, r.x, r.y + labelSize * 0.9);

    const titleSize = fitSize(ctx, data.title, r.w - numberW - 76 * u, Math.min(31 * u, r.h * 0.46), "display", "700");
    ctx.font = font(titleSize, "display", "700");
    ctx.fillStyle = INK;
    const titleY = r.y + labelSize * 1.85 + titleSize * 0.48;
    ctx.fillText(data.title, r.x, titleY);
    const titleW = ctx.measureText(data.title).width;

    // Fine editorial leader rule
    ctx.strokeStyle = "rgba(20,17,15,0.28)";
    ctx.lineWidth = 1.2 * u;
    ctx.setLineDash([2 * u, 6 * u]);
    ctx.beginPath();
    ctx.moveTo(r.x + titleW + 14 * u, titleY + 3 * u);
    ctx.lineTo(r.x + r.w - numberW - 14 * u, titleY + 3 * u);
    ctx.stroke();
    ctx.setLineDash([]);
    ctx.restore();

    ctx.save();
    ctx.strokeStyle = "rgba(20,17,15,0.22)";
    ctx.lineWidth = 1.1 * u;
    ctx.beginPath();
    ctx.moveTo(r.x, r.y + r.h);
    ctx.lineTo(r.x + r.w, r.y + r.h);
    ctx.stroke();
    ctx.restore();
  },

  tocFooter(g, _block, r) {
    const { ctx, u } = g;
    dotTone(g, r, 7, 0.12);
    inkRect(g, r.x, r.y, r.w, r.h, 2.2);
    const cx = r.x + r.w * 0.5;
    const cy = r.y + r.h * 0.5;
    ctx.save();
    ctx.fillStyle = PAPER;
    ctx.fillRect(cx - r.w * 0.44, cy - 24 * u, r.w * 0.88, 48 * u);
    ctx.strokeStyle = INK;
    ctx.lineWidth = 1.6 * u;
    ctx.strokeRect(cx - r.w * 0.44, cy - 24 * u, r.w * 0.88, 48 * u);
    ctx.font = font(16.5 * u, "label", "600");
    ctx.fillStyle = INK;
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillText("◀  Reads right to left  ·  右から左へ", cx, cy + 1 * u);
    ctx.restore();
  },

  photoPanel(g, { data }, r) {
    const { ctx, u } = g;
    const photo = data.src ? inkPhoto(data.src, r.w, r.h, { focus: data.focus, tone: data.tone }) : null;
    if (photo) ctx.drawImage(photo, r.x, r.y, r.w, r.h);
    else
      panelClip(g, r, () => {
        gradientTone(g, r, 8, (nx, ny) => 0.1 + ny * 0.42);
        focusLines(g, r, r.x + r.w / 2, r.y + r.h / 2, { count: 90, inner: 0.38 });
      });

    if (data.sfx) {
      ctx.save();
      ctx.translate(r.x + r.w * 0.83, r.y + r.h * 0.19);
      ctx.rotate(-0.14);
      outlinedText(g, data.sfx, 0, 0, 50 * u, { fill: INK, stroke: PAPER, strokeWidth: 0.22, family: "kanji", align: "center", baseline: "middle" });
      ctx.restore();
    }
    inkRect(g, r.x, r.y, r.w, r.h, 3.2);


    // Editorial architectural callout box (replaces Comic Neue balloon)
    if (data.callout) {
      const boxW = r.w * 0.44;
      const boxH = 56 * u;
      const bx = r.x + 14 * u;
      const by = r.y + 14 * u;
      ctx.save();
      ctx.fillStyle = PAPER;
      ctx.fillRect(bx, by, boxW, boxH);
      ctx.strokeStyle = INK;
      ctx.lineWidth = 2.4 * u;
      ctx.strokeRect(bx, by, boxW, boxH);
      ctx.fillStyle = SHU;
      ctx.fillRect(bx + 5 * u, by + 5 * u, 32 * u, boxH - 10 * u);
      ctx.fillStyle = PAPER;
      ctx.font = font(16 * u, "kanji");
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      ctx.fillText(data.callout.jp[0], bx + 21 * u, by + boxH / 2);
      ctx.fillStyle = INK;
      ctx.font = font(21 * u, "ui", "700");
      ctx.textAlign = "left";
      ctx.fillText(`“${data.callout.text}”`, bx + 46 * u, by + boxH / 2 + 1 * u);
      ctx.restore();
    }
  },

  // Clean non-overlapping profile bio plate
  nameCard(g, { data }, r) {
    const { ctx, u } = g;
    const titleZoneH = r.h * 0.35;
    panelClip(g, { x: r.x, y: r.y, w: r.w, h: titleZoneH }, () =>
      speedLines(g, { x: r.x, y: r.y, w: r.w, h: titleZoneH }, 0, { count: 28, fade: 0.85, alpha: 0.32 })
    );
    const nameFit = fitWrapped(ctx, data.name, r.w * 0.96, titleZoneH, 60 * u, "display", "800", 2, 1.02);
    let y = r.y + nameFit.size * 0.92;
    nameFit.lines.forEach((line) => {
      outlinedText(g, line, r.x, y, nameFit.size, { fill: INK, stroke: PAPER, strokeWidth: 0.18, family: "display", weight: "800" });
      y += nameFit.size * 1.02;
    });

    // Hairline divider cleanly separates name from role block
    const boxY = Math.max(y + 6 * u, r.y + titleZoneH + 6 * u);
    ctx.save();
    ctx.strokeStyle = INK;
    ctx.lineWidth = 1.6 * u;
    ctx.beginPath();
    ctx.moveTo(r.x, boxY);
    ctx.lineTo(r.x + r.w, boxY);
    ctx.stroke();

    // Role in crisp Zen Kaku Gothic
    const roleSize = fitSize(ctx, data.role, r.w * 1.75, 20 * u, "ui", "700", 16 * u);
    ctx.font = font(roleSize, "ui", "700");
    ctx.fillStyle = INK;
    const roleLines = wrapText(ctx, data.role, r.w - 8 * u).slice(0, 2);
    roleLines.forEach((line, i) => ctx.fillText(line, r.x, boxY + 28 * u + i * 27 * u));

    const metaY = boxY + 28 * u + roleLines.length * 27 * u + 10 * u;
    monoTag(g, data.college, r.x, metaY, 15.5 * u, { bg: INK, fg: PAPER });
    if (data.location) {
      monoTag(g, data.location, r.x + r.w, metaY, 15.5 * u, { bg: PAPER, fg: INK, border: INK, align: "right" });
    }
    ctx.restore();
  },

  badge(g, { data }, r) {
    const { ctx, u } = g;
    ctx.save();
    ctx.strokeStyle = INK;
    ctx.lineWidth = 2.2 * u;
    ctx.strokeRect(r.x, r.y + 4 * u, r.w, r.h - 8 * u);
    ctx.fillStyle = SHU;
    ctx.fillRect(r.x + 8 * u, r.y + 12 * u, 10 * u, r.h - 24 * u);
    ctx.fillStyle = INK;
    ctx.font = font(22 * u, "ui", "700");
    ctx.textBaseline = "middle";
    ctx.textAlign = "left";
    ctx.fillText(data.text, r.x + 30 * u, r.y + r.h / 2 + 1 * u);
    if (data.colophon) {
      ctx.font = font(14 * u, "label", "600");
      ctx.fillStyle = "#3e3730";
      ctx.textAlign = "right";
      ctx.fillText(data.colophon, r.x + r.w - 14 * u, r.y + r.h / 2 + 1 * u);
    }
    ctx.restore();
  },

  certCard(g, { data }, r) {
    const { ctx, u } = g;
    const flip = data.index % 2 === 1;
    const sealW = r.w * 0.25;
    const sealRect = { x: flip ? r.x + r.w - sealW : r.x, y: r.y, w: sealW, h: r.h };
    gradientTone(g, sealRect, 7, (nx, ny) => 0.1 + (flip ? nx : 1 - nx) * 0.2 + ny * 0.18);
    const sx = sealRect.x + sealW / 2;
    const sy = r.y + r.h / 2;
    const sr = Math.min(sealW, r.h) * 0.33;
    ctx.save();
    ctx.fillStyle = PAPER;
    ctx.strokeStyle = INK;
    ctx.lineWidth = 2.4 * u;
    ctx.beginPath();
    ctx.arc(sx, sy, sr, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    ctx.strokeStyle = SHU;
    ctx.lineWidth = 1.4 * u;
    ctx.beginPath();
    ctx.arc(sx, sy, sr - 6 * u, 0, Math.PI * 2);
    ctx.stroke();
    ctx.restore();
    verticalText(g, "修了", sx, sy - sr * 0.78, sr * 0.7, { color: SHU });
    inkRect(g, r.x, r.y, r.w, r.h, 2.8);

    const textX = flip ? r.x + 22 * u : r.x + sealW + 22 * u;
    const textW = r.w - sealW - 44 * u;
    monoTag(g, `No. ${data.index + 1}`, textX, r.y + 18 * u, 14.5 * u, { bg: PAPER, fg: SHU, border: SHU });
    if (data.certificateUrl) {
      monoTag(g, data.certificateUrl.startsWith("http") ? "Verify ↗" : "View ↗", textX + textW, r.y + 18 * u, 13.5 * u, { bg: SHU, fg: PAPER, align: "right" });
    }
    const nameFit = fitWrapped(ctx, data.name, textW, r.h * 0.44, 34 * u, "display", "700", 2);
    ctx.save();
    ctx.fillStyle = INK;
    ctx.font = font(nameFit.size, "display", "700");
    let y = r.y + 62 * u + nameFit.size * 0.72;
    nameFit.lines.forEach((line) => {
      ctx.fillText(line, textX, y);
      y += nameFit.size * 1.06;
    });
    if (data.issuer) {
      ctx.font = font(18.5 * u, "ui", "600");
      ctx.fillStyle = "#2b241f";
      const meta = data.issued ? `Issued by ${data.issuer} · ${data.issued}` : `Issued by ${data.issuer}`;
      ctx.fillText(meta, textX, r.y + r.h - 22 * u);
    }
    ctx.restore();
  },

  hackCard(g, { data }, r) {
    const { ctx, u } = g;
    panelClip(g, r, () => {
      gradientTone(g, { x: r.x + r.w * 0.8, y: r.y, w: r.w * 0.2, h: r.h }, 8, (nx) => nx * 0.24);
    });
    inkRect(g, r.x, r.y, r.w, r.h, 2.6);
    const idxTag = `No. ${data.index + 1}`;
    const tagBox = monoTag(g, idxTag, r.x + 14 * u, r.y + 14 * u, 14.5 * u, { bg: INK, fg: PAPER });
    if (data.images?.length) monoTag(g, "Open", r.x + r.w - 14 * u, r.y + 14 * u, 13.5 * u, { bg: INK, fg: PAPER, align: "right" });
    const nameFit = fitWrapped(ctx, data.name, r.w * 0.74 - tagBox.w, Math.min(r.h * 0.56, r.h - 50 * u), 28 * u, "display", "700", 2);
    ctx.save();
    ctx.fillStyle = INK;
    ctx.font = font(nameFit.size, "display", "700");
    const textX = r.x + tagBox.w + 26 * u;
    let y = r.y + 14 * u + nameFit.size * 0.85;
    nameFit.lines.forEach((line) => {
      ctx.fillText(line, textX, y);
      y += nameFit.size * 1.05;
    });
    if (data.note) {
      ctx.font = font(18.5 * u, "ui", "600");
      ctx.fillStyle = SHU;
      ctx.fillText(data.note, textX, r.y + r.h - 14 * u);
    }
    ctx.restore();
  },

  splash(g, { data }, r) {
    const { ctx, u } = g;
    panelClip(g, r, () => {
      ctx.fillStyle = PAPER;
      ctx.fillRect(r.x, r.y, r.w, r.h);
      gradientTone(g, r, 8, (nx, ny) => 0.48 - ny * 0.44 + (1 - nx) * 0.08);
    });
    inkRect(g, r.x, r.y, r.w, r.h, 3.4);
    monoTag(g, data.label, r.x + 18 * u, r.y + 18 * u, 16 * u, { bg: INK, fg: PAPER });

    // Kanji chapter cartouche on top right
    const kanjiSize = 46 * u;
    const kh = [...data.kanji].length * kanjiSize * 1.04 + kanjiSize * 0.28;
    ctx.save();
    ctx.fillStyle = PAPER;
    ctx.fillRect(r.x + r.w - kanjiSize * 1.48, r.y + 14 * u, kanjiSize * 1.24, kh);
    ctx.restore();
    inkRect(g, r.x + r.w - kanjiSize * 1.48, r.y + 14 * u, kanjiSize * 1.24, kh, 2.2);
    verticalText(g, data.kanji, r.x + r.w - kanjiSize * 0.86, r.y + 14 * u + kanjiSize * 0.1, kanjiSize);

    const titleSize = fitSize(ctx, data.title, r.w * 0.72, 102 * u, "display", "800");
    outlinedText(g, data.title, r.x + 20 * u, r.y + r.h * 0.62, titleSize, { fill: PAPER, stroke: INK, strokeWidth: 0.18, family: "display", weight: "800" });

    ctx.save();
    if (data.arcTitle) {
      ctx.font = font(22 * u, "ui", "700");
      const arcW = ctx.measureText(data.arcTitle).width;
      const ay = r.y + r.h * 0.62 + 34 * u;
      ctx.fillStyle = PAPER;
      ctx.fillRect(r.x + 16 * u, ay - 22 * u, arcW + 20 * u, 30 * u);
      ctx.strokeStyle = INK;
      ctx.lineWidth = 1.6 * u;
      ctx.strokeRect(r.x + 16 * u, ay - 22 * u, arcW + 20 * u, 30 * u);
      ctx.fillStyle = INK;
      ctx.fillText(data.arcTitle, r.x + 26 * u, ay);
    }
    const countText = `${data.count} ${data.count === 1 ? "project" : "projects"}`;
    monoTag(g, countText, r.x + r.w - 18 * u, r.y + r.h - 42 * u, 14.5 * u, { bg: PAPER, fg: INK, border: INK, align: "right" });
    if (data.jp) monoTag(g, data.jp, r.x + 20 * u, r.y + r.h - 42 * u, 14.5 * u, { bg: SHU, fg: PAPER });
    ctx.restore();
  },

  // Zero-collision two-column manga dossier card + bespoke vector-ink schematic!
  projectPanel(g, { data }, r) {
    const { ctx, u } = g;
    const inverted = data.variant === 2;
    const bg = inverted ? INK : PAPER;
    const fg = inverted ? PAPER : INK;
    const subFg = inverted ? "rgba(242,237,226,0.9)" : "#241e19";

    panelClip(g, r, () => {
      ctx.fillStyle = bg;
      ctx.fillRect(r.x, r.y, r.w, r.h);
      // Halftone accent strictly in the right graphic zone so typography stays razor-sharp
      if (data.variant === 1) {
        gradientTone(g, { x: r.x + r.w * 0.68, y: r.y, w: r.w * 0.32, h: r.h }, 7, (nx, ny) => Math.max(0, nx * 0.22 - ny * 0.14));
      } else if (data.variant === 3) {
        gradientTone(g, { x: r.x + r.w * 0.68, y: r.y, w: r.w * 0.32, h: r.h }, 7, (nx, ny) => nx * ny * 0.24);
      }
    });
    inkRect(g, r.x, r.y, r.w, r.h, 3.2, fg);

    const pad = 14 * u;
    const figW = Math.min(r.w * 0.3, r.h * 0.88);
    const leftW = r.w - figW - pad * 3;
    const lx = r.x + pad;

    // 1. Top metadata row: [NO.01] + crisp editorial note badge
    const idxStr = `No. ${data.number}`;
    const idxTag = monoTag(g, idxStr, lx, r.y + pad, 14 * u, { bg: inverted ? SHU : INK, fg: PAPER });
    if (data.note) {
      ctx.save();
      ctx.font = font(17 * u, "ui", "600");
      ctx.fillStyle = inverted ? "#e7c877" : SHU;
      ctx.textBaseline = "middle";
      const noteText = wrapText(ctx, data.note, leftW - idxTag.w - 14 * u)[0] ?? "";
      ctx.fillText(noteText, lx + idxTag.w + 10 * u, r.y + pad + idxTag.h / 2);
      ctx.restore();
    }

    // 2. Title strictly bounded below top row
    const titleTop = r.y + pad + idxTag.h + 7 * u;
    const maxTitleH = data.description ? r.h * 0.28 : r.h * 0.44;
    const fit = fitWrapped(ctx, data.title, leftW, maxTitleH, 32 * u, "display", "800", 2, 1.04);
    ctx.save();
    ctx.fillStyle = fg;
    ctx.font = font(fit.size, "display", "800");
    let ty = titleTop + fit.size * 0.84;
    fit.lines.forEach((line) => {
      ctx.fillText(line, lx, ty);
      ty += fit.size * 1.04;
    });
    ctx.restore();

    // 3. Description cleanly bounded between title and stack pills
    const stackRowH = 26 * u;
    const descTop = ty + 3 * u;
    const descBottom = r.y + r.h - pad - (data.stack?.length ? stackRowH + 8 * u : 0);
    if (data.description && descBottom - descTop > 20 * u) {
      ctx.save();
      ctx.font = font(15.2 * u, "ui", "500");
      ctx.fillStyle = subFg;
      ctx.textBaseline = "top";
      const lines = wrapText(ctx, data.description, leftW);
      const lineH = 19 * u;
      const maxLines = Math.max(1, Math.floor((descBottom - descTop) / lineH));
      lines.slice(0, maxLines).forEach((line, i) => {
        const out = i === maxLines - 1 && lines.length > maxLines ? `${line.slice(0, -3)}…` : line;
        ctx.fillText(out, lx, descTop + i * lineH);
      });
      ctx.restore();
    }

    // 4. High-contrast tech stack pills at bottom-left
    if (data.stack?.length) {
      let sx = lx;
      const sy = r.y + r.h - pad - 22 * u;
      for (const item of data.stack.slice(0, 4)) {
        ctx.font = font(13 * u, "label", "600");
        const estW = ctx.measureText(item).width + 14 * u;
        if (sx + estW > lx + leftW + 4 * u) break;
        const t = monoTag(g, item, sx, sy, 13 * u, {
          bg: inverted ? "rgba(242,237,226,0.14)" : PAPER,
          fg,
          border: inverted ? "rgba(242,237,226,0.5)" : "rgba(20,17,15,0.45)",
          padX: 0.45
        });
        sx += t.w + 6 * u;
      }
    }

    // 5. Right-hand bespoke vector-ink technical schematic + open affordance
    const figRect = {
      x: r.x + r.w - figW - pad,
      y: r.y + pad,
      w: figW,
      h: r.h - pad * 2 - 28 * u
    };
    drawProjectFigure(g, figRect, data.figure, inverted);

    // Inspect dossier tag at bottom-right
    monoTag(g, "Open", r.x + r.w - pad, r.y + r.h - pad - 22 * u, 13.5 * u, {
      bg: inverted ? PAPER : INK,
      fg: inverted ? INK : PAPER,
      align: "right",
      padX: 0.55
    });
  },

  teaser(g, { data }, r) {
    const { ctx, u } = g;
    panelClip(g, r, () => {
      ctx.fillStyle = INK;
      ctx.fillRect(r.x, r.y, r.w, r.h);
      // Clean architectural dot-grid blueprint
      ctx.fillStyle = "rgba(242, 237, 226, 0.14)";
      const step = 22 * u;
      for (let y = r.y + step; y < r.y + r.h; y += step) {
        for (let x = r.x + step; x < r.x + r.w; x += step) {
          ctx.fillRect(x, y, 1.5 * u, 1.5 * u);
        }
      }
      gradientTone(g, { x: r.x, y: r.y + r.h * 0.68, w: r.w, h: r.h * 0.32 }, 9, (nx, ny) => ny * 0.35, "rgba(242,237,226,0.16)");
    });
    inkRect(g, r.x, r.y, r.w, r.h, 3.4);

    const pad = 28 * u;
    monoTag(g, data.arc?.label ?? "Next volume", r.x + pad, r.y + pad, 16 * u, { bg: SHU, fg: PAPER });

    // Vertical Japanese "続く" seal box
    const ts = 66 * u;
    ctx.save();
    ctx.fillStyle = PAPER;
    ctx.fillRect(r.x + r.w - ts * 1.45, r.y + pad, ts * 1.15, ts * 2.35);
    ctx.restore();
    verticalText(g, "続く", r.x + r.w - ts * 0.87, r.y + pad + ts * 0.1, ts);

    const size = fitSize(ctx, data.title, r.w * 0.68, 92 * u, "display", "800");
    outlinedText(g, data.title, r.x + pad, r.y + r.h * 0.42, size, { fill: PAPER, stroke: INK, strokeWidth: 0.14, family: "display", weight: "800" });

    ctx.save();
    if (data.arc?.subtitle) {
      ctx.font = font(29 * u, "ui", "700");
      ctx.fillStyle = "#d4ae58";
      ctx.fillText(data.arc.subtitle, r.x + pad, r.y + r.h * 0.42 + 44 * u);
    }

    // Horizon milestone ledger
    const notes = data.arc?.notes ?? [];
    notes.forEach((n, i) => {
      const ny = r.y + r.h * 0.62 + i * 42 * u;
      ctx.strokeStyle = "rgba(242,237,226,0.22)";
      ctx.lineWidth = 1 * u;
      ctx.beginPath();
      ctx.moveTo(r.x + pad, ny + 18 * u);
      ctx.lineTo(r.x + r.w - pad, ny + 18 * u);
      ctx.stroke();
      ctx.font = font(15.5 * u, "label", "600");
      ctx.fillStyle = "#d4ae58";
      ctx.fillText(i + 1, r.x + pad, ny);
      ctx.font = font(20 * u, "ui", "600");
      ctx.fillStyle = PAPER;
      ctx.fillText(n, r.x + pad + 32 * u, ny);
    });

    monoTag(g, `${data.jp} · In progress`, r.x + pad, r.y + r.h - pad - 28 * u, 15 * u, { bg: PAPER, fg: INK });
    ctx.restore();
  },

  interlude(g, { data }, r) {
    const rand = g.rand;
    const split = 0.36 + rand() * 0.08;
    const a = { x: r.x, y: r.y, w: r.w, h: r.h * split - 9 * g.u };
    const b = { x: r.x, y: r.y + r.h * split + 9 * g.u, w: r.w * 0.48, h: r.h * (1 - split) - 9 * g.u };
    const c = { x: r.x + r.w * 0.52, y: b.y, w: r.w * 0.48, h: b.h };
    panelClip(g, a, () => speedLines(g, a, data.seed % 2 ? 0.18 : -0.18, { count: 48, alpha: 0.7 }));
    panelClip(g, b, () => gradientTone(g, b, 7, (nx, ny) => ny * 0.6));
    panelClip(g, c, () => {
      g.ctx.fillStyle = INK;
      g.ctx.fillRect(c.x, c.y, c.w, c.h);
      focusLines(g, c, c.x + c.w / 2, c.y + c.h / 2, { count: 64, inner: 0.32, color: PAPER, width: 0.6 });
    });
    [a, b, c].forEach((p) => inkRect(g, p.x, p.y, p.w, p.h, 3));
  },

  contactRow(g, { data }, r) {
    const { ctx, u } = g;
    inkRect(g, r.x, r.y, r.w, r.h, 2.2);
    const s = r.h * 0.78;
    const sx = r.x + (r.h - s) / 2;
    const sy = r.y + (r.h - s) / 2;
    ctx.save();
    ctx.fillStyle = INK;
    ctx.fillRect(sx, sy, s, s);
    ctx.fillStyle = PAPER;
    ctx.font = font(s * 0.4, "kanji");
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    const [a, b] = [...data.jp];
    ctx.fillText(a, sx + s / 2, sy + s * 0.29);
    if (b) ctx.fillText(b, sx + s / 2, sy + s * 0.72);

    const tx = sx + s + 18 * u;
    ctx.fillStyle = SHU;
    ctx.textAlign = "left";
    ctx.font = font(15 * u, "label", "600");
    ctx.textBaseline = "alphabetic";
    ctx.fillText(data.label, tx, r.y + r.h * 0.36);

    ctx.fillStyle = INK;
    const valueSize = fitSize(ctx, data.value, r.x + r.w - tx - 48 * u, 22.5 * u, "ui", "700");
    ctx.font = font(valueSize, "ui", "700");
    ctx.fillText(data.value, tx, r.y + r.h * 0.77);

    const ax = r.x + r.w - 28 * u;
    const ay = r.y + r.h / 2;
    ctx.strokeStyle = INK;
    ctx.lineWidth = 2.6 * u;
    ctx.beginPath();
    ctx.moveTo(ax - 8 * u, ay + 8 * u);
    ctx.lineTo(ax + 8 * u, ay - 8 * u);
    ctx.moveTo(ax - 3 * u, ay - 8 * u);
    ctx.lineTo(ax + 8 * u, ay - 8 * u);
    ctx.lineTo(ax + 8 * u, ay + 3 * u);
    ctx.stroke();
    ctx.restore();
  },

  closing(g, { data }, r) {
    const { ctx, u } = g;
    const panel = { x: r.x, y: r.y, w: r.w, h: r.h * CLOSING_PANEL };
    const photo = data.src ? inkPhoto(data.src, panel.w, panel.h, CLOSING_INK) : null;
    if (photo) ctx.drawImage(photo, panel.x, panel.y, panel.w, panel.h);
    else
      panelClip(g, panel, () => {
        gradientTone(g, panel, 7, (nx, ny) => 0.1 + ny * 0.35);
        focusLines(g, panel, panel.x + panel.w / 2, panel.y + panel.h * 0.45, { count: 90, inner: 0.35 });
      });
    inkRect(g, panel.x, panel.y, panel.w, panel.h, 3.4);

    const cy = r.y + r.h * 0.895;
    const cx = r.x + r.w / 2;
    const cr = 38 * u;
    ctx.save();
    ctx.strokeStyle = SHU;
    ctx.lineWidth = 3.2 * u;
    ctx.beginPath();
    ctx.arc(cx, cy, cr, 0, Math.PI * 2);
    ctx.stroke();
    ctx.font = font(42 * u, "kanji");
    ctx.fillStyle = SHU;
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillText("完", cx, cy + 2 * u);

    ctx.font = font(15 * u, "label", "600");
    ctx.fillStyle = "#3a322b";
    ctx.fillText(`${data.name ?? ""}  ·  Vol. 1`, cx, r.y + r.h - 3 * u);
    ctx.restore();

    brushStroke(g, r.x + r.w * 0.06, cy, cx - cr - 18 * u, cy - 2 * u, 5 * u);
    brushStroke(g, cx + cr + 18 * u, cy - 2 * u, r.x + r.w * 0.94, cy, 5 * u);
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
  const g = { ctx, W, H, u: H / 1000, rand: seeded(page.index * 7919 + 101), page };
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
    if (block.kind === "tocEntry" || block.kind === "contactRow") {
      ctx.fillStyle = INK;
      ctx.fillRect(r.x, r.y + r.h * 0.45, r.w * 0.6, Math.max(2, r.h * 0.12));
    } else if (block.kind === "header" || block.kind === "tocHeader") {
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
