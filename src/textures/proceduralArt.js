// Cover, spine, back cover and library textures, all drawn in code.
// Each material layer (colour, height → normal, clearcoat/roughness/metal,
// emissive) is painted from the same shapes so foil, varnish and glow line up.

import { portfolio } from "../content/portfolio";
import { BOOK } from "../scene/metrics";
import { PAPER, INK, font, fitSize, makeCanvas, seeded, wrapText, inkPhoto, getImage } from "./pageRenderer";

const EMERALD = "#0b4936";
const EMERALD_DEEP = "#052319";
const GOLD = ["#fbeab4", "#dfc06d", "#b38b39", "#f2d88a"];
const OBI_PAPER = "#efe6d3";
const OBI_ACCENT = "#b93824";
const SHU = "#b93824";

export const COVER_ASPECT = BOOK.coverW / BOOK.coverH;

// The reel window on the front cover, in cover UV space (origin top-left).
export const COVER_WINDOW = { x: 0.082, y: 0.285, w: 0.836, h: 0.836 * (COVER_ASPECT / 2.2) };

// Where the collector's obi belly-band wraps across both front cover and spine.
const OBI_Y = 0.725;
const OBI_H = 0.235;

const goldGradient = (ctx, x0, y0, x1, y1) => {
  const g = ctx.createLinearGradient(x0, y0, x1, y1);
  g.addColorStop(0, GOLD[0]);
  g.addColorStop(0.32, GOLD[1]);
  g.addColorStop(0.54, GOLD[2]);
  g.addColorStop(0.76, GOLD[3]);
  g.addColorStop(1, GOLD[1]);
  return g;
};

const layered = (w, h) => {
  const make = () => {
    const canvas = makeCanvas(w, h);
    return { canvas, ctx: canvas.getContext("2d", { willReadFrequently: true }) };
  };
  return { color: make(), height: make(), orm: make(), emissive: make() };
};

// Cached seamless buckram cloth weave tile (256x256) so linen fills run in < 5 ms.
const makeLinenTile = (base, rand) => {
  const s = 256;
  const col = makeCanvas(s, s);
  const hgt = makeCanvas(s, s);
  const cctx = col.getContext("2d");
  const hctx = hgt.getContext("2d");

  cctx.fillStyle = base;
  cctx.fillRect(0, 0, s, s);
  hctx.fillStyle = "#808080";
  hctx.fillRect(0, 0, s, s);

  const pitch = 4;
  for (let y = 0; y < s; y += pitch) {
    const a = rand();
    cctx.fillStyle = `rgba(${a > 0.5 ? "255,255,255" : "0,0,0"},${0.025 + rand() * 0.035})`;
    cctx.fillRect(0, y, s, 2);
    hctx.fillStyle = `rgba(255,255,255,${0.12 + rand() * 0.14})`;
    hctx.fillRect(0, y, s, 2);
  }
  for (let x = 0; x < s; x += pitch) {
    const a = rand();
    cctx.fillStyle = `rgba(${a > 0.5 ? "255,255,255" : "0,0,0"},${0.02 + rand() * 0.035})`;
    cctx.fillRect(x, 0, 2, s);
    hctx.fillStyle = `rgba(0,0,0,${0.08 + rand() * 0.12})`;
    hctx.fillRect(x, 0, 2, s);
  }
  // subtle cloth slubs
  for (let i = 0; i < 36; i += 1) {
    const x = rand() * s;
    const y = rand() * s;
    const len = 12 + rand() * 48;
    cctx.fillStyle = "rgba(255,255,255,0.035)";
    cctx.fillRect(x, y, len, 2);
    hctx.fillStyle = "rgba(255,255,255,0.18)";
    hctx.fillRect(x, y, len, 2);
  }
  return { col, hgt };
};

const linen = (L, w, h, base, rand) => {
  const { color, height, orm, emissive } = L;
  const tile = makeLinenTile(base, rand);
  color.ctx.fillStyle = color.ctx.createPattern(tile.col, "repeat");
  color.ctx.fillRect(0, 0, w, h);
  height.ctx.fillStyle = height.ctx.createPattern(tile.hgt, "repeat");
  height.ctx.fillRect(0, 0, w, h);
  orm.ctx.fillStyle = "rgb(0, 218, 0)";
  orm.ctx.fillRect(0, 0, w, h);
  emissive.ctx.fillStyle = "#000";
  emissive.ctx.fillRect(0, 0, w, h);
};

const foil = (L, paint, bounds) => {
  const { color, height, orm, emissive } = L;
  color.ctx.save();
  color.ctx.fillStyle = goldGradient(color.ctx, bounds.x, bounds.y, bounds.x + bounds.w, bounds.y + bounds.h);
  color.ctx.strokeStyle = color.ctx.fillStyle;
  paint(color.ctx, "color");
  color.ctx.restore();

  height.ctx.save();
  height.ctx.fillStyle = height.ctx.strokeStyle = "#363636";
  paint(height.ctx, "height");
  height.ctx.restore();

  orm.ctx.save();
  orm.ctx.fillStyle = orm.ctx.strokeStyle = "rgb(255, 62, 255)";
  paint(orm.ctx, "orm");
  orm.ctx.restore();

  emissive.ctx.save();
  emissive.ctx.fillStyle = emissive.ctx.strokeStyle = "#fff";
  paint(emissive.ctx, "emissive");
  emissive.ctx.restore();
};

const varnish = (L, paint) => {
  L.orm.ctx.save();
  L.orm.ctx.fillStyle = L.orm.ctx.strokeStyle = "rgb(255, 85, 0)";
  paint(L.orm.ctx);
  L.orm.ctx.restore();
  L.height.ctx.save();
  L.height.ctx.fillStyle = L.height.ctx.strokeStyle = "rgba(255,255,255,0.32)";
  paint(L.height.ctx);
  L.height.ctx.restore();
};

// Fast typed-array Sobel height-to-normal conversion.
export const heightToNormal = (source, strength = 2.2) => {
  const w = source.width;
  const h = source.height;
  const src = source.getContext("2d", { willReadFrequently: true }).getImageData(0, 0, w, h).data;
  const out = makeCanvas(w, h);
  const octx = out.getContext("2d");
  const img = octx.createImageData(w, h);
  const dst = img.data;
  const inv255 = strength / 255;

  for (let y = 0; y < h; y += 1) {
    const ym = y > 0 ? y - 1 : 0;
    const yp = y < h - 1 ? y + 1 : h - 1;
    const row = y * w;
    const rowM = ym * w;
    const rowP = yp * w;
    for (let x = 0; x < w; x += 1) {
      const xm = x > 0 ? x - 1 : 0;
      const xp = x < w - 1 ? x + 1 : w - 1;
      const dx = (src[(row + xp) << 2] - src[(row + xm) << 2]) * inv255;
      const dy = (src[(rowP + x) << 2] - src[(rowM + x) << 2]) * inv255;
      const invLen = 1 / Math.sqrt(dx * dx + dy * dy + 1);
      const o = (row + x) << 2;
      dst[o] = ((-dx * invLen) * 0.5 + 0.5) * 255;
      dst[o + 1] = ((dy * invLen) * 0.5 + 0.5) * 255;
      dst[o + 2] = (invLen * 0.5 + 0.5) * 255;
      dst[o + 3] = 255;
    }
  }
  octx.putImageData(img, 0, 0);
  return out;
};

const finish = (L, { normalStrength = 2.0 } = {}) => ({
  color: L.color.canvas,
  normal: heightToNormal(L.height.canvas, normalStrength),
  orm: L.orm.canvas,
  emissive: L.emissive.canvas
});

const clothTone = (ctx, x, y, w, h, spacing, coverageAt, color = EMERALD_DEEP) => {
  ctx.save();
  ctx.beginPath();
  ctx.rect(x, y, w, h);
  ctx.clip();
  ctx.fillStyle = color;
  ctx.beginPath();
  const c = Math.SQRT1_2;
  const cx = x + w / 2;
  const cy = y + h / 2;
  const reach = Math.hypot(w, h) / 2 + spacing;
  for (let a = -reach; a <= reach; a += spacing) {
    for (let b = -reach; b <= reach; b += spacing) {
      const px = cx + (a - b) * c;
      const py = cy + (a + b) * c;
      if (px < x - spacing || px > x + w + spacing || py < y - spacing || py > y + h + spacing) continue;
      const cov = Math.min(0.85, Math.max(0, coverageAt((px - x) / w, (py - y) / h)));
      if (cov < 0.03) continue;
      const r = Math.sqrt(cov / Math.PI) * spacing;
      ctx.moveTo(px + r, py);
      ctx.arc(px, py, r, 0, Math.PI * 2);
    }
  }
  ctx.fill();
  ctx.restore();
};

const drawCropMark = (ctx, x, y, size, dx, dy) => {
  ctx.beginPath();
  ctx.moveTo(x, y);
  ctx.lineTo(x + dx * size, y);
  ctx.moveTo(x, y);
  ctx.lineTo(x, y + dy * size);
  ctx.stroke();
};

const drawObiPaper = (L, x, y, w, h, u, rand) => {
  const { color, height, orm, emissive } = L;
  color.ctx.save();
  color.ctx.fillStyle = OBI_PAPER;
  color.ctx.fillRect(x, y, w, h);
  // Subtle cream fibre speckle
  for (let i = 0; i < 600; i += 1) {
    color.ctx.fillStyle = rand() > 0.5 ? "rgba(130,105,65,0.06)" : "rgba(255,255,255,0.22)";
    color.ctx.fillRect(x + rand() * w, y + rand() * h, 2 * u, 1.5 * u);
  }
  // Top & bottom subtle drop shadow onto the cloth
  const topEdge = color.ctx.createLinearGradient(0, y - 8 * u, 0, y);
  topEdge.addColorStop(0, "rgba(0,0,0,0)");
  topEdge.addColorStop(1, "rgba(0,0,0,0.42)");
  color.ctx.fillStyle = topEdge;
  color.ctx.fillRect(x, y - 8 * u, w, 8 * u);
  color.ctx.fillStyle = "rgba(0,0,0,0.25)";
  color.ctx.fillRect(x, y + h, w, 4 * u);
  color.ctx.restore();

  // Obi stands slightly proud of the buckram board and is matte paper
  height.ctx.save();
  height.ctx.fillStyle = "#b8b8b8";
  height.ctx.fillRect(x, y, w, h);
  height.ctx.fillStyle = "#3a3a3a";
  height.ctx.fillRect(x, y - 2 * u, w, 2 * u);
  height.ctx.fillRect(x, y + h, w, 2 * u);
  height.ctx.restore();

  orm.ctx.save();
  orm.ctx.fillStyle = "rgb(0, 235, 0)";
  orm.ctx.fillRect(x, y, w, h);
  orm.ctx.restore();

  emissive.ctx.save();
  emissive.ctx.fillStyle = "#000";
  emissive.ctx.fillRect(x, y, w, h);
  emissive.ctx.restore();
};

// ── front cover ─────────────────────────────────────────────────────────────

// Award seal: its own layer, so it can be stamped onto the cover on arrival.
const renderSeal = ([big, small], size, W, H, centre) => {
  const canvas = makeCanvas(size, size);
  const c = canvas.getContext("2d");
  const r = canvas.width / 2;
  c.translate(r, r);
  c.rotate(-0.21);
  c.fillStyle = OBI_ACCENT;
  c.beginPath();
  c.arc(0, 0, r * 0.96, 0, Math.PI * 2);
  c.fill();
  c.strokeStyle = OBI_PAPER;
  c.lineWidth = r * 0.035;
  c.beginPath();
  c.arc(0, 0, r * 0.83, 0, Math.PI * 2);
  c.stroke();
  c.fillStyle = OBI_PAPER;
  c.textAlign = "center";
  c.font = font(fitSize(c, big, r * 1.3, r * 0.66, "display", "800"), "display", "800");
  c.fillText(big, 0, r * 0.14);
  c.font = font(r * 0.32, "ui", "700");
  c.fillText(small, 0, r * 0.48);
  return { canvas, rect: [(centre.x - size / 2) / W, (centre.y - size / 2) / H, size / W, size / H] };
};

export const renderCoverArt = (height = 1600) => {
  const H = Math.round(height);
  const W = Math.round(H * COVER_ASPECT);
  const u = H / 1000;
  const rand = seeded(2025);
  const L = layered(W, H);
  linen(L, W, H, EMERALD, rand);
  const { ctx } = L.color;

  // Fine screentone halo centered behind the reel window
  const win = { x: COVER_WINDOW.x * W, y: COVER_WINDOW.y * H, w: COVER_WINDOW.w * W, h: COVER_WINDOW.h * H };
  clothTone(ctx, 0, 0, W, H * OBI_Y, 12 * u, (nx, ny) => {
    const d = Math.hypot(nx - 0.5, (ny - 0.42) * 1.45);
    return d > 0.58 ? 0 : 0.48 * (1 - d / 0.58);
  });

  // Subtle French hinge crease near the spine edge (right edge in R-to-L manga)
  const hingeGrad = ctx.createLinearGradient(W * 0.94, 0, W, 0);
  hingeGrad.addColorStop(0, "rgba(0,0,0,0)");
  hingeGrad.addColorStop(0.55, "rgba(0,0,0,0.28)");
  hingeGrad.addColorStop(0.85, "rgba(255,255,255,0.06)");
  hingeGrad.addColorStop(1, "rgba(0,0,0,0.22)");
  ctx.fillStyle = hingeGrad;
  ctx.fillRect(W * 0.94, 0, W * 0.06, H);

  // Edition telemetry + foil framing rules
  foil(
    L,
    (c) => {
      c.fillRect(W * 0.082, 34 * u, W * 0.836, 2.2 * u);
      c.font = font(17 * u, "label", "600");
      c.textAlign = "left";
      c.fillText("Developer portfolio", W * 0.082, 58 * u);
      c.textAlign = "right";
      c.fillText("第一巻", W * 0.918, 58 * u);
      c.fillRect(W * 0.082, 70 * u, W * 0.836, 1.5 * u);
    },
    { x: W * 0.08, y: 30 * u, w: W * 0.84, h: 50 * u }
  );

  // Title lockup in Syne + subtitle
  const titleLines = ["DEVELOPER", "CHRONICLES"];
  const titleSize = Math.min(...titleLines.map((l) => fitSize(ctx, l, W * 0.836, 86 * u, "display", "800")));
  const titleY = [88 * u + titleSize * 0.9, 88 * u + titleSize * 1.88];
  foil(
    L,
    (c) => {
      c.font = font(titleSize, "display", "800");
      c.textAlign = "left";
      titleLines.forEach((line, i) => c.fillText(line, W * 0.082, titleY[i]));
    },
    { x: W * 0.08, y: 76 * u, w: W * 0.84, h: titleSize * 2 }
  );

  ctx.save();
  ctx.font = font(22 * u, "ui", "600");
  ctx.fillStyle = "rgba(242, 237, 226, 0.92)";
  ctx.textAlign = "left";
  ctx.fillText("Engineering and design projects, read right to left", W * 0.084, titleY[1] + 29 * u);
  ctx.restore();

  foil(
    L,
    (c) => {
      c.fillRect(W * 0.082, titleY[1] + 42 * u, W * 0.836, 2 * u);
    },
    { x: W * 0.08, y: titleY[1] + 40 * u, w: W * 0.84, h: 8 * u }
  );

  // Reel window frame with registration corner marks
  ctx.save();
  ctx.fillStyle = INK;
  ctx.fillRect(win.x - 10 * u, win.y - 10 * u, win.w + 20 * u, win.h + 20 * u);
  ctx.fillStyle = "#080d0a";
  ctx.fillRect(win.x, win.y, win.w, win.h);
  ctx.restore();

  foil(
    L,
    (c) => {
      c.lineWidth = 2.4 * u;
      c.strokeRect(win.x - 5 * u, win.y - 5 * u, win.w + 10 * u, win.h + 10 * u);
      const m = 14 * u;
      const o = 16 * u;
      drawCropMark(c, win.x - o, win.y - o, m, 1, 1);
      drawCropMark(c, win.x + win.w + o, win.y - o, m, -1, 1);
      drawCropMark(c, win.x - o, win.y + win.h + o, m, 1, -1);
      drawCropMark(c, win.x + win.w + o, win.y + win.h + o, m, -1, -1);
    },
    win
  );

  // Subtle foil colophon caption just beneath the reel window (above the obi)
  const midY = win.y + win.h + 36 * u;
  ctx.save();
  ctx.font = font(16 * u, "label", "500");
  ctx.fillStyle = "rgba(242, 237, 226, 0.85)";
  ctx.textAlign = "right";
  ctx.fillText("MLRIT · Hyderabad", win.x + win.w, midY);
  ctx.restore();

  if (portfolio.award) {
    foil(
      L,
      (c) => {
        c.font = font(fitSize(c, portfolio.award.title, W * 0.836, 38 * u, "display", "800"), "display", "800");
        c.textAlign = "left";
        c.fillText(portfolio.award.title, W * 0.082, midY + 60 * u);
      },
      { x: W * 0.08, y: midY + 20 * u, w: W * 0.84, h: 50 * u }
    );
    ctx.save();
    ctx.font = font(20 * u, "ui", "600");
    ctx.fillStyle = "rgba(242, 237, 226, 0.92)";
    ctx.textAlign = "left";
    ctx.fillText(portfolio.award.note, W * 0.084, midY + 90 * u);
    ctx.restore();
  }

  // Editorial corner plate breaking cleanly over the upper-right of the reel window
  const tagW = 224 * u;
  const tagH = 54 * u;
  const tagX = win.x + win.w - tagW * 0.92;
  const tagY = win.y - 24 * u;
  const pad = 8 * u;
  const box = { x: tagX - pad, y: tagY - pad, w: tagW + pad * 2, h: tagH + pad * 2 };
  const bubbleCanvas = makeCanvas(box.w, box.h);
  const bctx = bubbleCanvas.getContext("2d");
  bctx.translate(-box.x, -box.y);
  bctx.fillStyle = OBI_PAPER;
  bctx.fillRect(tagX, tagY, tagW, tagH);
  bctx.strokeStyle = INK;
  bctx.lineWidth = 3 * u;
  bctx.strokeRect(tagX, tagY, tagW, tagH);
  // Crimson index square on left
  bctx.fillStyle = OBI_ACCENT;
  bctx.fillRect(tagX + 6 * u, tagY + 6 * u, 38 * u, tagH - 12 * u);
  bctx.fillStyle = OBI_PAPER;
  bctx.font = font(18 * u, "kanji");
  bctx.textAlign = "center";
  bctx.textBaseline = "middle";
  bctx.fillText("問", tagX + 25 * u, tagY + tagH / 2 + 1 * u);
  bctx.fillStyle = INK;
  bctx.font = font(21 * u, "ui", "700");
  bctx.textAlign = "left";
  bctx.fillText(`“${portfolio.tagline}”`, tagX + 52 * u, tagY + tagH / 2 + 1 * u);

  // ── Collector's Japanese Obi Belly-Band (帯) ──────────────────────────────
  const obiTop = H * OBI_Y;
  const obiHeight = H * OBI_H;
  drawObiPaper(L, 0, obiTop, W, obiHeight, u, rand);

  ctx.save();
  // Top crimson rule + editorial ribbon strip
  ctx.fillStyle = OBI_ACCENT;
  ctx.fillRect(0, obiTop, W, 6 * u);
  ctx.fillStyle = INK;
  ctx.fillRect(W * 0.082, obiTop + obiHeight - 36 * u, W * 0.836, 1.5 * u);

  // Author name
  const nameSize = fitSize(ctx, portfolio.name, W * 0.62, 50 * u, "display", "800");
  ctx.font = font(nameSize, "display", "800");
  ctx.fillStyle = INK;
  ctx.textAlign = "left";
  ctx.fillText(portfolio.name, W * 0.082, obiTop + 62 * u);

  // Role lines in Zen Kaku + hand-lettered labels
  ctx.font = font(19.5 * u, "ui", "700");
  ctx.fillStyle = "#2b241f";
  wrapText(ctx, portfolio.role, W * 0.6).forEach((line, i) => ctx.fillText(line, W * 0.082, obiTop + 94 * u + i * 26 * u));

  // Bottom obi colophon bar
  ctx.font = font(15 * u, "label", "600");
  ctx.fillStyle = INK;
  ctx.fillText("◀ Reads right to left · 右から左へ", W * 0.082, obiTop + obiHeight - 13 * u);
  ctx.textAlign = "right";
  ctx.fillText(`${portfolio.college.name} · ${portfolio.college.branch}`, W * 0.918, obiTop + obiHeight - 13 * u);

  // Right-side Hankō & VOL.01 badge on the Obi
  const rx = W * 0.83;
  const ry = obiTop + obiHeight * 0.42;
  const rr = 54 * u;
  ctx.strokeStyle = INK;
  ctx.lineWidth = 2.6 * u;
  ctx.beginPath();
  ctx.arc(rx, ry, rr, 0, Math.PI * 2);
  ctx.stroke();
  ctx.lineWidth = 1.2 * u;
  ctx.beginPath();
  ctx.arc(rx, ry, rr - 7 * u, 0, Math.PI * 2);
  ctx.stroke();
  ctx.fillStyle = OBI_ACCENT;
  ctx.font = font(15 * u, "label", "600");
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.fillText("VOL.", rx, ry - 20 * u);
  ctx.fillStyle = INK;
  ctx.font = font(42 * u, "display", "800");
  ctx.fillText("01", rx, ry + 12 * u);
  ctx.restore();

  // Spot varnish on author name inside the obi
  varnish(L, (c) => {
    c.font = font(nameSize, "display", "800");
    c.fillText(portfolio.name, W * 0.082, obiTop + 62 * u);
  });

  return {
    ...finish(L),
    window: COVER_WINDOW,
    seal: portfolio.award?.seal && renderSeal(portfolio.award.seal, 172 * u, W, H, { x: W * 0.2, y: win.y + win.h - 34 * u }),
    balloon: { canvas: bubbleCanvas, rect: [box.x / W, box.y / H, box.w / W, box.h / H] }
  };
};

// ── spine ───────────────────────────────────────────────────────────────────

export const renderSpineArt = (height = 1600) => {
  const H = Math.round(height);
  const W = Math.max(72, Math.round((H * BOOK.totalT) / BOOK.coverH));
  const u = H / 1000;
  const rand = seeded(77);
  const L = layered(W, H);
  linen(L, W, H, EMERALD, rand);
  const { ctx } = L.color;

  // Rounded-spine cylindrical shading
  const shade = ctx.createLinearGradient(0, 0, W, 0);
  shade.addColorStop(0, "rgba(0,0,0,0.44)");
  shade.addColorStop(0.22, "rgba(0,0,0,0.08)");
  shade.addColorStop(0.5, "rgba(255,255,255,0.07)");
  shade.addColorStop(0.78, "rgba(0,0,0,0.08)");
  shade.addColorStop(1, "rgba(0,0,0,0.44)");
  ctx.fillStyle = shade;
  ctx.fillRect(0, 0, W, H);

  // Top & middle foil elements (kept clearly above the Obi at OBI_Y)
  foil(
    L,
    (c) => {
      c.fillRect(W * 0.08, 24 * u, W * 0.84, 3 * u);
      c.fillRect(W * 0.08, 32 * u, W * 0.84, 1.8 * u);
      c.beginPath();
      c.arc(W / 2, 78 * u, W * 0.34, 0, Math.PI * 2);
      c.lineWidth = 2.6 * u;
      c.stroke();
      c.font = font(W * 0.34, "display", "800");
      c.textAlign = "center";
      c.textBaseline = "middle";
      c.fillText("01", W / 2, 80 * u);

      // Vertical Japanese title with safe spacing (stops cleanly above author name)
      const jpChars = [..."開発者クロニクル"];
      const jpSize = W * 0.4;
      c.font = font(jpSize, "kanji");
      jpChars.forEach((ch, i) => c.fillText(ch, W / 2, 148 * u + i * jpSize * 1.06));
      c.fillRect(W * 0.22, 148 * u + jpChars.length * jpSize * 1.06 + 6 * u, W * 0.56, 2.2 * u);
    },
    { x: 0, y: 0, w: W, h: H * 0.52 }
  );

  // Rotated Latin author name centered strictly between Japanese title and Obi top
  const nameZoneTop = H * 0.47;
  const nameZoneBottom = H * OBI_Y - 18 * u;
  ctx.save();
  ctx.translate(W / 2, (nameZoneTop + nameZoneBottom) / 2);
  ctx.rotate(Math.PI / 2);
  const nameSize = fitSize(ctx, portfolio.name.toUpperCase(), nameZoneBottom - nameZoneTop, W * 0.3, "label", "600");
  ctx.font = font(nameSize, "label", "600");
  ctx.fillStyle = OBI_PAPER;
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.fillText(portfolio.name.toUpperCase(), 0, 0);
  ctx.restore();

  // Matching Obi wrap around the spine
  const obiTop = H * OBI_Y;
  const obiHeight = H * OBI_H;
  drawObiPaper(L, 0, obiTop, W, obiHeight, u, rand);
  ctx.save();
  ctx.fillStyle = OBI_ACCENT;
  ctx.fillRect(0, obiTop, W, 6 * u);
  ctx.fillStyle = OBI_ACCENT;
  const sealS = W * 0.52;
  ctx.fillRect((W - sealS) / 2, obiTop + 36 * u, sealS, sealS);
  ctx.fillStyle = OBI_PAPER;
  ctx.font = font(sealS * 0.55, "kanji");
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.fillText("壱", W / 2, obiTop + 36 * u + sealS / 2 + 1 * u);
  ctx.fillStyle = INK;
  ctx.font = font(W * 0.2, "label", "600");
  ctx.fillText("VOL.1", W / 2, obiTop + obiHeight - 24 * u);
  ctx.restore();

  // Bottom foil rule below obi
  foil(
    L,
    (c) => {
      c.fillRect(W * 0.08, H - 28 * u, W * 0.84, 2.5 * u);
    },
    { x: 0, y: H - 40 * u, w: W, h: 40 * u }
  );

  return finish(L, { normalStrength: 1.5 });
};

// ── back cover ──────────────────────────────────────────────────────────────

export const BACK_SEALS = [
  { key: "github", kanji: "開拓", label: "GitHub", href: portfolio.links.github },
  { key: "linkedin", kanji: "接続", label: "LinkedIn", href: portfolio.links.linkedin },
  { key: "leetcode", kanji: "挑戦", label: "LeetCode", href: portfolio.links.leetcode },
  { key: "email", kanji: "伝令", label: "Email", href: portfolio.links.email }
].filter((seal) => seal.href);

export const renderBackCoverArt = (height = 1600) => {
  const H = Math.round(height);
  const W = Math.round(H * COVER_ASPECT);
  const u = H / 1000;
  const rand = seeded(404);
  const L = layered(W, H);
  linen(L, W, H, EMERALD, rand);
  const { ctx } = L.color;
  clothTone(ctx, 0, 0, W, H * 0.52, 10 * u, (nx, ny) => Math.max(0, 0.38 - ny * 0.38));

  // Author plate in clean archival black-and-white
  const plate = { x: W * 0.21, y: 74 * u, w: W * 0.58, h: H * 0.36 };
  ctx.save();
  ctx.fillStyle = PAPER;
  ctx.fillRect(plate.x, plate.y, plate.w, plate.h);
  const portrait = portfolio.media?.photos?.portrait;
  const inked = portrait && getImage(portrait) ? inkPhoto(portrait, plate.w, plate.h, { focus: [0.5, 0.35], tone: "normal", ink: [18, 16, 15], paper: [242, 237, 226] }) : null;
  if (inked) ctx.drawImage(inked, plate.x, plate.y, plate.w, plate.h);
  ctx.restore();

  foil(
    L,
    (c) => {
      c.lineWidth = 3.2 * u;
      c.strokeRect(plate.x - 8 * u, plate.y - 8 * u, plate.w + 16 * u, plate.h + 16 * u);
      const m = 12 * u;
      const o = 15 * u;
      drawCropMark(c, plate.x - o, plate.y - o, m, 1, 1);
      drawCropMark(c, plate.x + plate.w + o, plate.y - o, m, -1, 1);
      drawCropMark(c, plate.x - o, plate.y + plate.h + o, m, 1, -1);
      drawCropMark(c, plate.x + plate.w + o, plate.y + plate.h + o, m, -1, -1);
    },
    plate
  );

  // Title line, author & technical colophon
  const titleY = plate.y + plate.h + 72 * u;
  const title = "Developer Chronicles · Vol. 1";
  const titleSize = fitSize(ctx, title, W * 0.84, 24 * u, "label", "600");
  foil(
    L,
    (c) => {
      c.font = font(titleSize, "label", "600");
      c.textAlign = "center";
      c.fillText(title, W / 2, titleY);
    },
    { x: 0, y: titleY - 30 * u, w: W, h: 42 * u }
  );

  ctx.save();
  const nameSize = fitSize(ctx, portfolio.name, W * 0.82, 44 * u, "display", "800");
  ctx.font = font(nameSize, "display", "800");
  ctx.fillStyle = OBI_PAPER;
  ctx.textAlign = "center";
  ctx.fillText(portfolio.name, W / 2, titleY + 54 * u);
  ctx.font = font(17 * u, "label", "500");
  ctx.fillStyle = "rgba(239, 230, 211, 0.92)";
  ctx.fillText("Data analytics · Agentic AI · WebGL", W / 2, titleY + 88 * u);
  ctx.restore();

  // Four vermilion Hankō seals with authentic paper wear
  const sealSize = 114 * u;
  const gap = (W * 0.82 - sealSize * BACK_SEALS.length) / Math.max(1, BACK_SEALS.length - 1);
  const sealY = H * 0.72;
  const seals = BACK_SEALS.map((seal, i) => {
    const x = W * 0.09 + i * (sealSize + gap);
    const tilt = (rand() - 0.5) * 0.08;
    ctx.save();
    ctx.translate(x + sealSize / 2, sealY + sealSize / 2);
    ctx.rotate(tilt);
    ctx.fillStyle = SHU;
    ctx.fillRect(-sealSize / 2, -sealSize / 2, sealSize, sealSize);
    ctx.strokeStyle = "#f4ebda";
    ctx.lineWidth = 2.6 * u;
    ctx.strokeRect(-sealSize / 2 + 8 * u, -sealSize / 2 + 8 * u, sealSize - 16 * u, sealSize - 16 * u);
    ctx.fillStyle = "#f7f0e3";
    ctx.font = font(sealSize * 0.34, "kanji");
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    const [a, b] = [...seal.kanji];
    ctx.fillText(a, 0, -sealSize * 0.19);
    ctx.fillText(b, 0, sealSize * 0.2);
    // Subtle carved stamp grain (warm paper flecks, never dark green blocks)
    ctx.fillStyle = "rgba(244, 235, 218, 0.22)";
    for (let k = 0; k < 65; k += 1) {
      ctx.fillRect((rand() - 0.5) * sealSize, (rand() - 0.5) * sealSize, (1 + rand() * 2) * u, (1 + rand() * 1.5) * u);
    }
    ctx.restore();

    ctx.save();
    ctx.font = font(18.5 * u, "label", "600");
    ctx.fillStyle = OBI_PAPER;
    ctx.textAlign = "center";
    ctx.fillText(seal.label, x + sealSize / 2, sealY + sealSize + 30 * u);
    ctx.restore();
    varnish(L, (c) => c.fillRect(x, sealY, sealSize, sealSize));
    return { ...seal, rect: [x / W, sealY / H, sealSize / W, (sealSize + 44 * u) / H] };
  });

  return { ...finish(L), seals };
};

// ── page block edges ────────────────────────────────────────────────────────

export const renderPageEdges = () => {
  const canvas = makeCanvas(64, 512);
  const ctx = canvas.getContext("2d");
  const rand = seeded(9);
  ctx.fillStyle = "#ebe3d0";
  ctx.fillRect(0, 0, 64, 512);
  for (let y = 0; y < 512; y += 2) {
    ctx.fillStyle = `rgba(90,70,40,${0.05 + rand() * 0.14})`;
    ctx.fillRect(0, y, 64, 1);
  }
  return canvas;
};

// ── library atlas (24 bespoke cloth & leather spines) ───────────────────────

const SPINE_COLORS = [
  "#5a1f1f", "#1d2a44", "#7e6127", "#343e48", "#26221f", "#8c6d49",
  "#3d2536", "#284042", "#6e341e", "#c9ba99", "#181514", "#44412c",
  "#3c4c60", "#491c28", "#a98e62", "#5e4c3b", "#2a4437", "#675442",
  "#342e3b", "#8a462b", "#1e323c", "#b8a382", "#472e21", "#2c3329"
];
export const ATLAS_CELLS = SPINE_COLORS.length;
export const atlasColor = (i) => SPINE_COLORS[i % SPINE_COLORS.length];

export const renderShelfAtlas = () => {
  const cellW = 128;
  const H = 1024;
  const canvas = makeCanvas(cellW * ATLAS_CELLS, H);
  const ctx = canvas.getContext("2d");
  const rand = seeded(1337);
  SPINE_COLORS.forEach((base, i) => {
    const x0 = i * cellW;
    ctx.fillStyle = base;
    ctx.fillRect(x0, 0, cellW, H);
    // Fine horizontal cloth weave
    for (let y = 0; y < H; y += 3) {
      ctx.fillStyle = `rgba(${rand() > 0.5 ? "255,255,255" : "0,0,0"},${0.02 + rand() * 0.04})`;
      ctx.fillRect(x0, y, cellW, 1);
    }
    const light = parseInt(base.slice(1, 3), 16) > 150;
    const accent = light ? "#271d15" : rand() > 0.4 ? "#c9a55c" : "#dfd3b8";

    // Raised binding hubs (bands) across the spine
    const hubCount = 3 + Math.floor(rand() * 3);
    for (let h = 0; h < hubCount; h += 1) {
      const hy = 90 + h * (740 / hubCount);
      ctx.fillStyle = "rgba(0,0,0,0.34)";
      ctx.fillRect(x0, hy + 8, cellW, 8);
      ctx.fillStyle = "rgba(255,255,255,0.1)";
      ctx.fillRect(x0, hy, cellW, 5);
      ctx.fillStyle = accent;
      ctx.fillRect(x0 + 8, hy + 2, cellW - 16, 2);
    }

    // Leather title label plate on upper spine
    const style = i % 4;
    if (style === 0 || style === 2) {
      ctx.fillStyle = light ? "rgba(25,18,14,0.14)" : "rgba(10,8,7,0.38)";
      ctx.fillRect(x0 + 16, 150, cellW - 32, 230);
      ctx.strokeStyle = accent;
      ctx.lineWidth = 2.5;
      ctx.strokeRect(x0 + 16, 150, cellW - 32, 230);
      ctx.fillStyle = accent;
      for (let t = 0; t < 3; t += 1) {
        const w = 36 + rand() * 32;
        ctx.fillRect(x0 + cellW / 2 - w / 2, 200 + t * 44, w, 10);
      }
    } else if (style === 1) {
      // Japanese-style vertical title slip (題簽)
      ctx.fillStyle = "#e8dec6";
      ctx.fillRect(x0 + cellW / 2 - 20, 120, 40, 340);
      ctx.strokeStyle = "#221a14";
      ctx.lineWidth = 2;
      ctx.strokeRect(x0 + cellW / 2 - 17, 124, 34, 332);
      ctx.fillStyle = "#1f1914";
      for (let t = 0; t < 6; t += 1) {
        ctx.fillRect(x0 + cellW / 2 - 8, 160 + t * 42, 16, 22);
      }
    } else {
      ctx.strokeStyle = accent;
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.arc(x0 + cellW / 2, 240, 30, 0, Math.PI * 2);
      ctx.stroke();
      ctx.fillStyle = accent;
      ctx.fillRect(x0 + 22, 300, cellW - 44, 4);
    }

    // Tail catalog tag
    ctx.fillStyle = "#e6dcc5";
    ctx.fillRect(x0 + cellW / 2 - 22, H - 155, 44, 52);
    ctx.fillStyle = "#251e18";
    ctx.fillRect(x0 + cellW / 2 - 14, H - 134, 28, 6);
    ctx.fillRect(x0 + cellW / 2 - 10, H - 122, 20, 5);

    // Cylindrical wrap-around spine shadow
    const shade = ctx.createLinearGradient(x0, 0, x0 + cellW, 0);
    shade.addColorStop(0, "rgba(0,0,0,0.52)");
    shade.addColorStop(0.22, "rgba(0,0,0,0.06)");
    shade.addColorStop(0.5, "rgba(255,255,255,0.06)");
    shade.addColorStop(0.78, "rgba(0,0,0,0.06)");
    shade.addColorStop(1, "rgba(0,0,0,0.55)");
    ctx.fillStyle = shade;
    ctx.fillRect(x0, 0, cellW, H);
  });
  return canvas;
};

export const renderWood = (w = 1024, h = 256, seed = 3) => {
  const canvas = makeCanvas(w, h);
  const ctx = canvas.getContext("2d");
  const rand = seeded(seed);
  ctx.fillStyle = "#331e12";
  ctx.fillRect(0, 0, w, h);
  for (let i = 0; i < 160; i += 1) {
    const y0 = rand() * h;
    const amp = 2 + rand() * 7;
    const freq = 0.002 + rand() * 0.006;
    const phase = rand() * Math.PI * 2;
    ctx.strokeStyle = rand() > 0.48 ? `rgba(14,7,3,${0.18 + rand() * 0.28})` : `rgba(115,74,40,${0.07 + rand() * 0.14})`;
    ctx.lineWidth = 0.6 + rand() * 2.2;
    ctx.beginPath();
    for (let x = 0; x <= w; x += 8) {
      const y = y0 + Math.sin(x * freq + phase) * amp + Math.sin(x * freq * 3.1) * amp * 0.25;
      if (x === 0) ctx.moveTo(x, y);
      else ctx.lineTo(x, y);
    }
    ctx.stroke();
  }
  return canvas;
};

export const renderWall = () => {
  const canvas = makeCanvas(512, 512);
  const ctx = canvas.getContext("2d");
  const rand = seeded(88);
  ctx.fillStyle = "#19130f";
  ctx.fillRect(0, 0, 512, 512);
  for (let i = 0; i < 700; i += 1) {
    ctx.fillStyle = `rgba(${rand() > 0.5 ? "255,228,195" : "0,0,0"},${0.008 + rand() * 0.015})`;
    const r = 4 + rand() * 28;
    ctx.beginPath();
    ctx.arc(rand() * 512, rand() * 512, r, 0, Math.PI * 2);
    ctx.fill();
  }
  // Subtle dark fluted wood paneling
  for (let x = 0; x < 512; x += 48) {
    ctx.fillStyle = "rgba(0,0,0,0.18)";
    ctx.fillRect(x, 0, 3, 512);
    ctx.fillStyle = "rgba(255,220,170,0.03)";
    ctx.fillRect(x + 3, 0, 2, 512);
  }
  return canvas;
};

export const renderDustSprite = () => {
  const canvas = makeCanvas(64, 64);
  const ctx = canvas.getContext("2d");
  const g = ctx.createRadialGradient(32, 32, 0, 32, 32, 32);
  g.addColorStop(0, "rgba(255,236,205,0.95)");
  g.addColorStop(0.35, "rgba(255,224,185,0.35)");
  g.addColorStop(1, "rgba(255,220,180,0)");
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, 64, 64);
  return canvas;
};
