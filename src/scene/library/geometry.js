// The library, modelled as one mesh: shelves with moulded edges, about seventy
// hardcovers with rounded spines, overhanging boards and recessed page blocks, a
// trailing plant, a vase, a paper lantern, and Chimtu as a vinyl figure. It stands
// in water, so there is nothing below that.
//
// Every surface is a grid ("patch"), so every surface owns one rectangle of the
// light map. tools/bake traces that map from this same geometry: if anything here
// changes shape or place, bake again (node tools/bake/bake.mjs).

import { BufferAttribute, BufferGeometry, Color, Quaternion, Vector3 } from "three";
import { seeded } from "../../textures/pageRenderer";
import { BOOK, SHELF, WATER } from "../metrics";
import figure from "./figure.json";
import { LANTERN } from "./lights";

export const LIGHTMAP_SIZE = 2048;
export const LIGHTMAP_WHITE = 6; // the light a full-white texel stands for
export const SURFACE = { wood: 0, cloth: 1, leather: 2, paper: 3, brass: 4, glaze: 5, wall: 6, vinyl: 7, leaf: 8, soil: 9, lantern: 10 };
// base colour of each surface, in the order above; a vertex tint multiplies it
export const ALBEDO = [[0.15, 0.07, 0.031], [1, 1, 1], [1, 1, 1], [1, 1, 1], [1, 1, 1], [1, 1, 1], [1, 1, 1], [1, 1, 1], [1, 1, 1], [0.03, 0.02, 0.014], [1, 1, 1]];

const DEPTH = 1.65;
const BOARD = 0.13;
const SIDE = 0.22;
const TOP = 5.05;
const BOTTOM = WATER - 0.3;
const BACK = SHELF.front - DEPTH;
const HERO_GAP = [SHELF.heroSlot[0] - BOOK.totalT / 2 - 0.014, SHELF.heroSlot[0] + BOOK.totalT / 2 + 0.014];

const lerp = (a, b, t) => a + (b - a) * t;
const range = (n, fn) => Array.from({ length: n }, (_, i) => fn(i));
const linear = (hex) => {
  const c = new Color(hex);
  return [c.r, c.g, c.b];
};

// ── mesher ──────────────────────────────────────────────────────────────────

const createMesher = () => {
  const out = { position: [], normal: [], art: [], local: [], tint: [], surface: [], index: [] };
  const charts = [];

  // A grid of cols x rows points. `at(i, j)` places a point; u x v must point
  // outwards (or pass flip). us / vs say where each column / row lies in the
  // chart, `size` is the chart in world units and `density` its texels per unit.
  const patch = ({ cols, rows, at, us, vs, size, density = 60, material, tint = [1, 1, 1], seed = 0, art, local, closed = false, flip = false }) => {
    const first = out.position.length / 3;
    const p = range(rows, (j) => range(cols, (i) => at(i, j)));
    const n = p.map((row) => row.map(() => [0, 0, 0]));
    const facing = flip ? -1 : 1;
    const face = (ai, aj, bi, bj, ci, cj) => {
      const A = p[aj][ai];
      const B = p[bj][bi];
      const C = p[cj][ci];
      const [ex, ey, ez] = [B[0] - A[0], B[1] - A[1], B[2] - A[2]];
      const [fx, fy, fz] = [C[0] - A[0], C[1] - A[1], C[2] - A[2]];
      const x = (ey * fz - ez * fy) * facing;
      const y = (ez * fx - ex * fz) * facing;
      const z = (ex * fy - ey * fx) * facing;
      // weighted by area, so the large flat face wins over the small round edge beside it
      for (const m of [n[aj][ai], n[bj][bi], n[cj][ci]]) {
        m[0] += x;
        m[1] += y;
        m[2] += z;
      }
      const [ia, ib, ic] = [first + aj * cols + ai, first + bj * cols + bi, first + cj * cols + ci];
      out.index.push(ia, flip ? ic : ib, flip ? ib : ic);
    };
    for (let j = 0; j < rows - 1; j += 1) {
      for (let i = 0; i < cols - 1; i += 1) {
        face(i, j, i + 1, j, i, j + 1);
        face(i + 1, j, i + 1, j + 1, i, j + 1);
      }
    }
    if (closed) n.forEach((row) => row[0].forEach((v, k) => (row[0][k] = row[cols - 1][k] = v + row[cols - 1][k])));
    for (let j = 0; j < rows; j += 1) {
      for (let i = 0; i < cols; i += 1) {
        const q = p[j][i];
        const m = n[j][i];
        const length = Math.hypot(m[0], m[1], m[2]) || 1;
        const a = art ? art(i, j) : [0, 0];
        const l = local ? local(i, j) : q;
        out.position.push(q[0], q[1], q[2]);
        out.normal.push(m[0] / length, m[1] / length, m[2] / length);
        out.art.push(a[0], a[1]);
        out.local.push(l[0], l[1], l[2]);
        out.tint.push(tint[0], tint[1], tint[2]);
        out.surface.push(material, seed);
      }
    }
    charts.push({ first, cols, rows, us: us ?? range(cols, (i) => i / (cols - 1)), vs: vs ?? range(rows, (j) => j / (rows - 1)), w: Math.max(6, Math.round(size[0] * density)), h: Math.max(6, Math.round(size[1] * density)) });
  };

  const finish = () => {
    // shelf packing, tallest first, two texels of margin round every chart
    const light = new Float32Array((out.position.length / 3) * 2);
    const order = charts.map((_, i) => i).sort((a, b) => charts[b].h - charts[a].h || a - b);
    let x = 0;
    let y = 0;
    let row = 0;
    order.forEach((id) => {
      const c = charts[id];
      if (x + c.w + 4 > LIGHTMAP_SIZE) {
        x = 0;
        y += row;
        row = 0;
      }
      row = Math.max(row, c.h + 4);
      if (y + row > LIGHTMAP_SIZE) throw new Error(`light map is full: lower a density (${Math.round(charts.reduce((a, c) => a + c.w * c.h, 0) / 1e4) / 100} M texels)`);
      for (let j = 0; j < c.rows; j += 1) {
        for (let i = 0; i < c.cols; i += 1) {
          const o = (c.first + j * c.cols + i) * 2;
          light[o] = (x + 2 + c.us[i] * c.w) / LIGHTMAP_SIZE;
          light[o + 1] = (y + 2 + c.vs[j] * c.h) / LIGHTMAP_SIZE;
        }
      }
      x += c.w + 4;
    });
    const g = new BufferGeometry();
    const attribute = (name, array, size) => g.setAttribute(name, new BufferAttribute(array, size));
    attribute("position", new Float32Array(out.position), 3);
    attribute("normal", new Float32Array(out.normal), 3);
    attribute("aArt", new Float32Array(out.art), 2);
    attribute("aLight", light, 2);
    attribute("aLocal", new Float32Array(out.local), 3);
    attribute("aTint", new Float32Array(out.tint), 3);
    attribute("aSurface", new Float32Array(out.surface), 2);
    g.setIndex(new BufferAttribute(new Uint32Array(out.index), 1));
    g.computeBoundingSphere();
    return g;
  };
  return { patch, finish };
};

const along = (points) => {
  const s = [0];
  for (let i = 1; i < points.length; i += 1) s.push(s[i - 1] + Math.hypot(...points[i].map((v, k) => v - points[i - 1][k])));
  return s;
};

// A profile drawn in the plane, pulled along a straight line.
const extrude = (mesher, { profile, from, to, place, ...rest }) => {
  const s = along(profile);
  const total = s[s.length - 1];
  mesher.patch({
    cols: profile.length,
    rows: 2,
    at: (i, j) => place(profile[i][0], profile[i][1], j ? to : from),
    us: s.map((v) => v / total),
    size: [total, Math.abs(to - from)],
    ...rest
  });
};

const roundCorner = (cx, cy, r, a0, a1, n = 4) => range(n + 1, (k) => [cx + r * Math.cos(lerp(a0, a1, k / n)), cy + r * Math.sin(lerp(a0, a1, k / n))]);

// ── books ───────────────────────────────────────────────────────────────────

// no greens: the only green book on the shelves is the portfolio
const COLOURS = ["#54201b", "#22394a", "#8a6a34", "#46505c", "#c9b68f", "#3a2c40", "#74382a", "#1d232b", "#58422f", "#7d8a86", "#5f201d", "#d9ccb0", "#41586b", "#6a6158", "#2e211c", "#b98a4a"];

const layoutBooks = () => {
  const rand = seeded(4242);
  const books = [];
  let last = -1;
  const add = (x, y, t, h, d, { tilt = 0, flat = false, open = false, like = null } = {}) => {
    let colour = last;
    while (colour === last) colour = Math.floor(rand() * COLOURS.length);
    last = colour;
    const kind = rand();
    if (like) {
      books.push({ ...like, id: books.length, x, volume: like.volume + 1, push: rand() * 0.02 });
      return books[books.length - 1];
    }
    books.push({
      id: books.length,
      x, y, t, h, d, tilt, flat, open,
      push: rand() * 0.075,
      colour: COLOURS[colour],
      binding: kind < 0.24 ? "leather" : kind < 0.4 ? "soft" : "cloth",
      seed: rand(),
      volume: 0 // counts up through a set of matching books
    });
    return books[books.length - 1];
  };
  SHELF.boardTops.forEach((boardTop, row) => {
    SHELF.bays.forEach(([x0, x1], bay) => {
      const heroRow = row === 1 && bay === 1;
      let x = x0 + 0.04 + (heroRow ? 0 : rand() * 0.3);
      const runEnd = heroRow ? 2.86 : [[4.2, 4.1], [3.3, 0], [3.7, 3.1]][row][bay] + x0;
      let base = 1.75 + rand() * 0.2;
      while (x < runEnd) {
        const t = 0.13 + rand() ** 1.6 * 0.24;
        if (heroRow && x + t > HERO_GAP[0] && x < HERO_GAP[1]) {
          x = HERO_GAP[1];
          continue;
        }
        if (rand() > 0.72) base = 1.56 + rand() * 0.52; // sets of a similar height, then a break
        const h = base + (rand() - 0.5) * 0.12;
        let b = add(x + t / 2, boardTop, t, h, 1.1 + rand() * 0.24);
        x += t + 0.003 + (rand() > 0.88 ? 0.012 : 0);
        if (heroRow || t > 0.24 || rand() < 0.76) continue;
        b.volume = 1;
        for (let left = 2 + Math.floor(rand() * 3); left && x + t < runEnd; left -= 1) {
          b = add(x + t / 2, boardTop, t, h, b.d, { like: b });
          x += t + 0.003;
        }
      }
      books[books.length - 1].open = true;
      if (!heroRow && rand() > 0.2) {
        const t = 0.17 + rand() * 0.06;
        const h = 1.55 + rand() * 0.25;
        const tilt = 0.13 + rand() * 0.09;
        add(x + (h / 2) * Math.sin(tilt) + (t / 2) * Math.cos(tilt) + 0.006, boardTop, t, h, 1.16, { tilt, open: true });
      }
    });
  });
  // the pile Chimtu stands on
  let y = SHELF.boardTops[1];
  [
    [3.93, 0.2, 1.5],
    [3.98, 0.14, 1.42],
    [3.9, 0.17, 1.3]
  ].forEach(([x, t, h]) => {
    add(x, y, t, h, 1.12, { flat: true, open: true }).binding = "cloth";
    y += t;
  });
  // drawn for all three shelves, or the seed would deal every book anew; the lowest
  // is under water, and the lantern stands where the middle left row ends
  const kept = books.filter((b) => b.y > WATER && !(b.y === SHELF.boardTops[1] && b.x < SHELF.bays[0][1] && b.x > LANTERN.base[0] - LANTERN.radius - 0.35));
  kept.filter((b) => b.y === SHELF.boardTops[1] && b.x < SHELF.bays[0][1]).at(-1).open = true;
  return { books: kept, pileTop: y };
};

// Where each spine's artwork sits on the sheet, in world units.
const SHEET_W = 8.6;
const SHEET_ROW = 2.32;
const KANJI = 0.64; // the character painted on the lantern
const packSpines = (books) => {
  let x = 0;
  let row = 0;
  books.forEach((b) => {
    if (x + b.t + 0.02 > SHEET_W) {
      x = 0;
      row += 1;
    }
    b.art = { x, y: row * SHEET_ROW, w: b.t, h: b.h };
    x += b.t + 0.02;
  });
  if (x + KANJI > SHEET_W) {
    x = 0;
    row += 1;
  }
  return { w: SHEET_W, h: (row + 1) * SHEET_ROW, kanji: { x, y: row * SHEET_ROW, w: KANJI, h: KANJI } };
};

const addBook = (mesher, b, sheet) => {
  const { t, h, d } = b;
  const soft = b.binding === "soft";
  const X = t / 2;
  const Y = h / 2;
  const Z = d / 2;
  const board = soft ? 0.007 : 0.021;
  const over = soft ? 0.002 : 0.026; // how far the boards stand proud of the pages
  const r = board * 0.48;
  const bulge = soft ? 0.004 : Math.min(0.3 * t, 0.062);
  const shoulder = Z - bulge;

  // the case, seen from above: spine centre, over the shoulder, along the board, round its edge
  const half = [];
  const point = (x, z, weight = 1, spine = null) => half.push({ x, z, weight, spine });
  for (let k = 0; k <= 5; k += 1) point((k / 5) * (X - 0.003), Z - bulge * (k / 5) ** 2, 1, k / 5);
  if (soft) point(X, shoulder - 0.012);
  else {
    point(X - 0.002, shoulder - 0.012);
    point(X - 0.013, shoulder - 0.034);
    point(X - 0.011, shoulder - 0.05);
    point(X - 0.001, shoulder - 0.068);
  }
  point(X, shoulder - 0.1);
  point(X, -Z + 0.1);
  point(X, -Z + r);
  point(X - r * 0.3, -Z + r * 0.3, 0.7);
  point(X - r, -Z, 0.3);
  point(X - board, -Z + r * 0.5, 0);
  point(X - board, -Z + over + 0.02, 0);
  const profile = [...half.slice(1).reverse().map((q) => ({ ...q, x: -q.x, spine: q.spine === null ? null : -q.spine })), ...half];
  const s = along(profile.map((q) => [q.x, q.z]));
  const inward = profile.map((q, i) => {
    const a = profile[Math.max(0, i - 1)];
    const c = profile[Math.min(profile.length - 1, i + 1)];
    const length = Math.hypot(c.x - a.x, c.z - a.z) || 1;
    return [(c.z - a.z) / length, -(c.x - a.x) / length];
  });
  // the sides mostly touch their neighbours: few texels there, plenty on the spine
  const weight = profile.map((q, i) => (i ? Math.max(0.02, (s[i] - s[i - 1]) * (s[i] - s[i - 1] > 0.3 && !b.open ? 0.3 : 1)) : 0));
  const us = weight.reduce((acc, w) => [...acc, (acc[acc.length - 1] ?? 0) + w], []);

  // rows from tail to head: tuck under the board, round its edge, up the spine, over the raised bands
  const rows = [
    { y: -Y + over + 0.012, inset: board },
    { y: -Y + 0.003, inset: board },
    { y: -Y, inset: board - 0.002 },
    { y: -Y, inset: r },
    { y: -Y + r * 0.3, inset: r * 0.3 },
    { y: -Y + r, inset: 0 }
  ];
  const body = [0.25, 0.5, 0.75].map((f) => ({ y: lerp(-Y, Y, f), inset: 0 }));
  b.bands = b.binding === "leather" ? [0.16, 0.36, 0.56, 0.76].map((f) => lerp(-Y, Y, f)) : [];
  b.bands.forEach((y) => [[-0.026, 0], [-0.014, -0.013], [0.014, -0.013], [0.026, 0]].forEach(([dy, raise]) => body.push({ y: y + dy, inset: 0, raise })));
  body.sort((a, c) => a.y - c.y);
  const all = [...rows, ...body, ...rows.map((q) => ({ ...q, y: -q.y })).reverse()];
  const height = all.map((q, j) => (j ? Math.max(0.035, Math.abs(q.y - all[j - 1].y)) : 0)).reduce((acc, v) => [...acc, (acc[acc.length - 1] ?? 0) + v], []);

  const cos = Math.cos(b.flat ? Math.PI / 2 : b.tilt);
  const sin = Math.sin(b.flat ? Math.PI / 2 : b.tilt);
  const cx = b.x;
  const cy = b.flat ? b.y + t / 2 : b.y + Y * cos + X * Math.abs(sin);
  const cz = SHELF.front - 0.035 - b.push - Z;
  const place = (x, y, z) => [cx + x * cos - y * sin, cy + x * sin + y * cos, cz + z];

  const { art } = b;
  const material = b.binding === "leather" ? SURFACE.leather : SURFACE.cloth;
  const cover = linear(b.colour);
  mesher.patch({
    cols: profile.length,
    rows: all.length,
    at: (i, j) => {
      const q = profile[i];
      const raise = q.spine === null ? 0 : (all[j].raise ?? 0) * (1 - Math.abs(q.spine) ** 4 * 0.7);
      const inset = all[j].inset * q.weight + raise;
      return place(q.x + inward[i][0] * -inset, all[j].y, q.z + inward[i][1] * -inset);
    },
    us: us.map((v) => v / us[us.length - 1]),
    vs: height.map((v) => v / height[height.length - 1]),
    size: [us[us.length - 1], height[height.length - 1]],
    material,
    tint: cover,
    seed: b.seed,
    art: (i, j) => {
      const u = profile[i].spine === null ? (profile[i].x < 0 ? 0 : 1) : (profile[i].spine + 1) / 2;
      return [(art.x + lerp(0.006, art.w - 0.006, u)) / sheet.w, (art.y + lerp(0.006, art.h - 0.006, 0.5 - all[j].y / h)) / sheet.h];
    },
    local: (i, j) => [s[i], all[j].y, Y - Math.abs(all[j].y)]
  });

  const page = (side) =>
    mesher.patch({
      cols: 5,
      rows: 6,
      at: (i, j) => {
        const x = lerp(-1, 1, i / 4) * (X - board);
        const front = Z - board * 1.1 - bulge * (x / X) ** 2;
        return place(x, side * (Y - over), lerp(front, -Z + over, j / 5));
      },
      size: [t, d * 0.8],
      material: SURFACE.paper,
      tint: b.seed > 0.5 ? [0.72, 0.62, 0.45] : [0.78, 0.7, 0.55],
      seed: b.seed,
      local: (i, j) => [lerp(-X, X, i / 4) + b.seed * 9, j / 5, 0],
      flip: side < 0
    });
  page(1);
  if (b.flat) page(-1);
};

// ── joinery ─────────────────────────────────────────────────────────────────

const addShelves = (mesher) => {
  const wood = (seed, tint = [1, 1, 1]) => ({ material: SURFACE.wood, seed, tint });
  const front = SHELF.front;

  // boards with a rounded nose and a small bead under it
  const nose = [
    [BACK, -BOARD],
    [front - 0.09, -BOARD],
    ...roundCorner(front - 0.03, -BOARD + 0.02, 0.02, -Math.PI / 2, 0, 3),
    [front - 0.018, -BOARD + 0.034],
    ...roundCorner(front - 0.045, -0.045, 0.045, -0.7, Math.PI / 2, 7),
    [BACK, 0]
  ];
  [...SHELF.boardTops, TOP].map((y, k) => [y, k + 1]).slice(1).forEach(([y, row]) =>
    SHELF.bays.forEach(([x0, x1], bay) =>
      extrude(mesher, {
        profile: nose,
        from: x0 - 0.02,
        to: x1 + 0.02,
        place: (z, dy, x) => [x, y + dy, z],
        local: (i, j) => [j ? x1 : x0, nose[i][1] + row * 3.1 + bay * 1.7, nose[i][0]],
        flip: true,
        ...wood(row * 0.13 + bay * 0.31)
      })
    )
  );

  // uprights with two flutes down the face
  const face = front + 0.035;
  const flute = (x) => range(5, (k) => [x - 0.02 + k * 0.01, face - 0.013 * Math.sin((k / 4) * Math.PI)]);
  const post = [
    [-SIDE / 2, BACK],
    ...roundCorner(-SIDE / 2 + 0.02, face - 0.02, 0.02, Math.PI, Math.PI / 2, 4),
    ...flute(-0.035),
    ...flute(0.035),
    ...roundCorner(SIDE / 2 - 0.02, face - 0.02, 0.02, Math.PI / 2, 0, 4),
    [SIDE / 2, BACK]
  ];
  [SHELF.bays[0][0] - SIDE / 2, (SHELF.bays[0][1] + SHELF.bays[1][0]) / 2, SHELF.bays[1][1] + SIDE / 2].forEach((x, k) =>
    extrude(mesher, {
      profile: post,
      from: BOTTOM,
      to: TOP + 0.02,
      place: (dx, z, y) => [x + dx * (k === 1 ? 0.92 : 1), y, z],
      local: (i, j) => [j ? TOP : BOTTOM, post[i][0] + k * 2.3 + 11, post[i][1]],
      ...wood(0.5 + k * 0.17)
    })
  );

  // tongue-and-groove back
  const [left, right] = [SHELF.bays[0][0] - SIDE, SHELF.bays[1][1] + SIDE];
  const planks = 23;
  const plank = (right - left) / planks;
  const back = range(planks, (k) => [
    [left + k * plank, BACK - 0.014],
    [left + k * plank + 0.014, BACK],
    [left + (k + 1) * plank - 0.014, BACK]
  ]).flat();
  back.push([right, BACK - 0.014]);
  extrude(mesher, {
    profile: back,
    from: BOTTOM,
    to: TOP,
    place: (x, z, y) => [x, y, z],
    local: (i, j) => [j ? TOP : BOTTOM, back[i][0] + Math.floor(i / 3) * 1.9, Math.floor(i / 3) * 0.7],
    density: 34,
    ...wood(0.9, [0.62, 0.58, 0.56])
  });

  // cornice
  const crown = [
    [face, TOP - 0.02],
    [face, TOP + 0.03],
    [face + 0.03, TOP + 0.04],
    ...range(7, (k) => [face + 0.03 + 0.14 * (1 - Math.cos((k / 6) * (Math.PI / 2))), TOP + 0.06 + 0.16 * Math.sin((k / 6) * (Math.PI / 2))]),
    [face + 0.21, TOP + 0.22],
    [face + 0.21, TOP + 0.3],
    [BACK, TOP + 0.32]
  ];
  extrude(mesher, {
    profile: crown,
    from: left - 0.12,
    to: right + 0.12,
    place: (z, y, x) => [x, y, z],
    local: (i, j) => [j ? right : left, crown[i][1] + 21, crown[i][0]],
    density: 40,
    flip: true,
    ...wood(0.7)
  });

  // the room behind
  [
    [-16, left],
    [right, 16]
  ].forEach(([x0, x1], k) =>
    mesher.patch({
      cols: 2,
      rows: 2,
      at: (i, j) => [i ? x1 : x0, j ? 11 : BOTTOM, BACK - 0.14],
      size: [x1 - x0, 11 - BOTTOM],
      density: 20,
      material: SURFACE.wall,
      tint: linear("#3b4a44"),
      seed: k
    })
  );
};

// ── things on the shelves ───────────────────────────────────────────────────

const lathe = (mesher, profile, [x, y, z], { segments = 40, density = 90, ...rest }) => {
  const s = along(profile);
  const widest = Math.max(...profile.map((q) => q[0]));
  mesher.patch({
    cols: segments + 1,
    rows: profile.length,
    at: (i, j) => {
      const a = (i / segments) * Math.PI * 2 + Math.PI; // the seam faces the wall
      return [x + profile[j][0] * Math.sin(a), y + profile[j][1], z + profile[j][0] * Math.cos(a)];
    },
    vs: s.map((v) => v / s[s.length - 1]),
    size: [widest * Math.PI * 2, s[s.length - 1]],
    density,
    closed: true,
    local: (i, j) => [(i / segments) * widest * 6.28, profile[j][1], profile[j][0]],
    ...rest
  });
};

// smooth curve through a few hand-placed points
const curve = (points, n) =>
  range(n, (k) => {
    const f = (k / (n - 1)) * (points.length - 1);
    const i = Math.min(points.length - 2, Math.floor(f));
    const t = f - i;
    const at = (q) => points[Math.max(0, Math.min(points.length - 1, q))];
    return [0, 1, 2].map((a) => {
      const [p0, p1, p2, p3] = [at(i - 1)[a], at(i)[a], at(i + 1)[a], at(i + 2)[a]];
      return 0.5 * (2 * p1 + (p2 - p0) * t + (2 * p0 - 5 * p1 + 4 * p2 - p3) * t * t + (3 * p1 - p0 - 3 * p2 + p3) * t * t * t);
    });
  });

const tube = (mesher, points, radius, { sides = 6, taper = 0.5, density = 90, ...rest }) => {
  const s = along(points);
  const dir = new Vector3();
  const side = new Vector3();
  const up = new Vector3();
  const frames = points.map((p, k) => {
    const a = points[Math.max(0, k - 1)];
    const b = points[Math.min(points.length - 1, k + 1)];
    dir.set(b[0] - a[0], b[1] - a[1], b[2] - a[2]).normalize();
    side.set(0.31, 0.2, 0.93).cross(dir).normalize();
    up.crossVectors(dir, side);
    return [side.toArray(), up.toArray()];
  });
  mesher.patch({
    cols: sides + 1,
    rows: points.length,
    at: (i, j) => {
      const a = (i / sides) * Math.PI * 2;
      const r = radius * lerp(1, taper, j / (points.length - 1));
      return [0, 1, 2].map((k) => points[j][k] + r * (Math.cos(a) * frames[j][0][k] + Math.sin(a) * frames[j][1][k]));
    },
    vs: s.map((v) => v / s[s.length - 1]),
    size: [radius * 6.28, s[s.length - 1]],
    density,
    closed: true,
    ...rest
  });
};

// a heart-shaped leaf, folded along its rib and drooping at the tip
const leaf = (mesher, [x, y, z], size, turn, droop, rand) => {
  const cols = 7;
  const rows = 9;
  const q = new Quaternion();
  const v = new Vector3();
  const yaw = new Quaternion().setFromAxisAngle(new Vector3(0, 1, 0), turn);
  q.copy(yaw).multiply(new Quaternion().setFromAxisAngle(new Vector3(1, 0, 0), droop)).multiply(new Quaternion().setFromAxisAngle(new Vector3(0, 0, 1), (rand() - 0.5) * 0.7));
  const green = rand();
  mesher.patch({
    cols,
    rows,
    at: (i, j) => {
      const a = (i / (cols - 1)) * 2 - 1;
      const t = j / (rows - 1);
      const width = 0.47 * Math.sin(Math.PI * Math.min(1, t * 0.93 + 0.07) ** 0.72) ** 0.8 * (1 - t * 0.12);
      const lobe = t < 0.2 ? (0.2 - t) * Math.abs(a) * 0.9 : 0;
      v.set(a * width, Math.abs(a) * width * 0.34 - t * t * 0.34 + Math.sin(t * 7 + a * 2) * 0.012, t - lobe).multiplyScalar(size).applyQuaternion(q);
      return [x + v.x, y + v.y, z + v.z];
    },
    size: [size * 0.9, size],
    density: 80,
    material: SURFACE.leaf,
    tint: [lerp(0.05, 0.16, green), lerp(0.17, 0.3, green), lerp(0.045, 0.07, green)],
    seed: green,
    local: (i, j) => [(i / (cols - 1)) * 2 - 1, j / (rows - 1), green],
    flip: true
  });
};

const addPlant = (mesher) => {
  const rand = seeded(77);
  const [x, y, z] = [3.95, SHELF.boardTops[2], SHELF.front - 0.5];
  const pot = [[0, 0], [0.2, 0], [0.225, 0.02], [0.3, 0.36], [0.305, 0.4], [0.33, 0.405], [0.335, 0.47], [0.32, 0.485], [0.3, 0.47], [0.29, 0.42]];
  lathe(mesher, pot, [x, y, z], { material: SURFACE.glaze, tint: linear("#b4664a"), seed: 0.2 });
  lathe(mesher, [[0.295, 0.425], [0.15, 0.45], [0, 0.44]], [x, y, z], { material: SURFACE.soil, density: 40 });
  const lip = SHELF.front + 0.07;
  const vines = [
    [[0, 0.44, 0], [-0.22, 0.68, 0.2], [-0.42, 0.4, 0.5], [-0.5, -0.1, lip - z], [-0.64, -0.8, lip - z + 0.03], [-0.56, -1.45, lip - z]],
    [[0, 0.44, 0], [0.14, 0.66, 0.26], [0.22, 0.32, 0.52], [0.2, -0.2, lip - z + 0.04], [0.27, -0.55, lip - z + 0.05], [0.2, -0.82, lip - z + 0.02]],
    [[0, 0.44, 0], [0.24, 0.72, 0.05], [0.5, 0.5, 0.35], [0.56, 0.05, lip - z], [0.55, -0.6, lip - z + 0.02], [0.5, -1.15, lip - z]],
    [[0, 0.44, 0], [-0.1, 0.78, -0.05], [-0.42, 0.84, 0.05], [-0.68, 0.62, 0.2]],
    [[0, 0.44, 0], [0.04, 0.85, 0.12], [0.2, 1.05, 0.26], [0.34, 0.98, 0.42]]
  ];
  vines.forEach((points, k) => {
    const line = curve(points.map(([a, b, c]) => [x + a, y + b, z + c]), 26);
    tube(mesher, line, 0.012, { material: SURFACE.leaf, tint: [0.16, 0.2, 0.07], seed: 0.5, local: () => [0.5, 0.5, 0] });
    for (let i = 4 + (k % 2); i < line.length; i += 2 + Math.floor(rand() * 2)) {
      const hanging = line[i][1] < y;
      const turn = (rand() - 0.5) * 2.6 + (i % 4 < 2 ? -0.7 : 0.7);
      leaf(mesher, line[i], 0.17 + rand() * 0.13, turn, hanging ? 0.75 + rand() * 0.6 : 0.1 + rand() * 0.6, rand);
    }
  });
};

const addVase = (mesher) => {
  const profile = curve([[0, 0, 0], [0.13, 0, 0], [0.2, 0.08, 0], [0.215, 0.26, 0], [0.15, 0.48, 0], [0.065, 0.62, 0], [0.055, 0.78, 0], [0.085, 0.86, 0], [0.07, 0.862, 0], [0.045, 0.76, 0]], 40).map(([r, y]) => [Math.max(0, r), Math.max(0, y)]);
  const at = [-0.68, SHELF.boardTops[1], SHELF.front - 0.42];
  lathe(mesher, profile, at, { material: SURFACE.glaze, tint: linear("#d8cdb8"), seed: 0.8 });
  // three dried stems
  const rand = seeded(5);
  [[-0.16, 0.05], [0.07, -0.06], [0.0, 0.14]].forEach(([dx, dz], k) => {
    const top = 0.52 + k * 0.1;
    const line = curve([[0, 0.7, 0], [dx * 0.3, 1.0, dz * 0.3], [dx, 0.86 + top, dz]].map(([a, b, c]) => [at[0] + a, at[1] + b, at[2] + c]), 12);
    tube(mesher, line, 0.007, { material: SURFACE.leaf, tint: [0.3, 0.21, 0.1], seed: 0.4, local: () => [0.5, 0.5, 0] });
    for (let i = 5; i < 12; i += 1) {
      const a = rand() * 6;
      const p = line[i];
      const grain = curve([p, [p[0] + Math.cos(a) * 0.03, p[1] + 0.05, p[2] + Math.sin(a) * 0.03], [p[0] + Math.cos(a) * 0.035, p[1] + 0.1, p[2] + Math.sin(a) * 0.035]], 6);
      tube(mesher, grain, 0.014, { taper: 0.15, sides: 5, material: SURFACE.leaf, tint: [0.52, 0.37, 0.17], seed: 0.4, local: () => [0.5, 0.5, 0] });
    }
  });
};

// A paper lantern: lacquered caps, and paper over bamboo rings
const addLantern = (mesher, sheet) => {
  const { base, radius, height } = LANTERN;
  const cap = { material: SURFACE.vinyl, tint: [0.012, 0.009, 0.008], density: 60 };
  const neck = 0.24;
  const paper = [0.11, height - 0.11];
  lathe(mesher, [[0, 0], [0.24, 0], [0.265, 0.02], [0.265, 0.1], [0.25, 0.12], [0, 0.12]], base, cap);
  lathe(mesher, [[0, height - 0.12], [0.25, height - 0.12], [0.265, height - 0.1], [0.265, height - 0.02], [0.24, height], [0.1, height], [0.09, height + 0.035], [0, height + 0.035]], base, cap);
  const rings = 11;
  const segments = 64;
  const rows = rings * 6 + 1;
  const profile = range(rows, (j) => {
    const f = j / (rows - 1);
    const sag = Math.abs(Math.sin(f * rings * Math.PI)) * 0.007; // the paper dips between the rings
    return [neck + (radius - neck) * Math.sin(f * Math.PI) ** 0.62 - sag, lerp(paper[0], paper[1], f)];
  });
  const turn = 0.5 / (2 * Math.PI) + 0.5; // the character looks at the reader
  const { kanji } = sheet;
  const inside = (v) => Math.min(0.99, Math.max(0.01, v));
  lathe(mesher, profile, base, {
    segments,
    density: 30,
    material: SURFACE.lantern,
    art: (i, j) => {
      const u = inside((((i / segments - turn) * 2 * Math.PI * radius) / 0.6) + 0.5);
      const v = inside(0.5 - (profile[j][1] - height / 2) / 0.6);
      return [(kanji.x + u * kanji.w) / sheet.w, (kanji.y + v * kanji.h) / sheet.h];
    },
    local: (i, j) => [i / segments, j / (rows - 1), rings]
  });
};

// Chimtu, part by part (exported from his own model), each part a rounded box
const addFigure = (mesher, floor) => {
  const scale = 0.62;
  const turn = new Quaternion().setFromAxisAngle(new Vector3(0, 1, 0), 0.32);
  const v = new Vector3();
  const q = new Quaternion();
  const n = 3;
  const lat = [-1, 1].flatMap((side) => range(n + 1, (k) => ({ a: (side < 0 ? k / n - 1 : k / n) * (Math.PI / 2), side })));
  const lon = [[1, 1], [-1, 1], [-1, -1], [1, -1]].flatMap(([sx, sz], quadrant) => range(n + 1, (k) => ({ a: ((quadrant + k / n) * Math.PI) / 2, sx, sz })));
  lon.push(lon[0]);
  figure.forEach(([w, h, d, x, y, z, qx, qy, qz, qw, colour]) => {
    const least = Math.min(w, h, d);
    const r = least * (least > 0.12 ? 0.34 : 0.45);
    mesher.patch({
      cols: lon.length,
      rows: lat.length + 2,
      at: (i, j) => {
        if (j === 0 || j === lat.length + 1) v.set(0, (j ? h : -h) / 2, 0);
        else {
          const { a, side } = lat[j - 1];
          const { a: b, sx, sz } = lon[i];
          v.set(sx * (w / 2 - r) + r * Math.cos(a) * Math.cos(b), side * (h / 2 - r) + r * Math.sin(a), sz * (d / 2 - r) + r * Math.cos(a) * Math.sin(b));
        }
        v.applyQuaternion(q.set(qx, qy, qz, qw)).add(new Vector3(x, y - 0.057, z)).multiplyScalar(scale).applyQuaternion(turn);
        return [3.95 + v.x, floor + v.y, SHELF.front - 0.48 + v.z];
      },
      size: [(w + d) * 2 * scale, (h + least) * scale],
      density: 80,
      material: SURFACE.vinyl,
      tint: linear(colour),
      closed: true,
      flip: true
    });
  });
};

export const createLibrary = () => {
  const mesher = createMesher();
  const { books, pileTop } = layoutBooks();
  const sheet = packSpines(books);
  addShelves(mesher);
  books.forEach((b) => addBook(mesher, b, sheet));
  addPlant(mesher);
  addVase(mesher);
  addLantern(mesher, sheet);
  addFigure(mesher, pileTop);
  return { geometry: mesher.finish(), books, sheet };
};
