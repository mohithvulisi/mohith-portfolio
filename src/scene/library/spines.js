// Titles for the library's spines, on one sheet. Three inks, one per colour
// channel: red is gold foil, green a pasted label, blue dark ink. The material
// turns them into metal, paper and print (see material.js).

import { FONT, makeCanvas, seeded } from "../../textures/pageRenderer";

const FOIL = "#f00";
const LABEL = "#0f0";
const INK = "#00f";

const NOVELS = [
  "The Night Mail", "Monsoon Letters", "Salt Roads", "Paper Boats", "A Field Guide to Rain", "The Tea Clerk", "Small Machines", "Kites in June",
  "The Quiet Engine", "River Towns", "Lamp Oil", "The Long Monday", "Deccan Stone", "Distant Signals", "Borrowed Weather", "The Last Tram",
  "Two Umbrellas", "The Map Room", "Cold Harbour", "Mango Season", "An Ordinary Ghost", "The Glass Orchard", "Station Road", "Half a Lantern",
  "The Clockmaker", "Dust and Marigold", "Letters Home", "The Blue Ledger", "Seven Bridges", "After the Fair"
];
const SUBJECTS = [
  "Graphs", "Signals", "Kernel", "Queues", "Vectors", "Maps", "Colour", "Proof", "Systems", "Noise", "Letterforms", "Tides", "Optics", "Bridges",
  "Orbits", "Grammar", "Clay", "Birds", "Timber", "Ink", "Weather", "Sorting", "Knots", "Harmony", "Chance", "Rivers",
  "Looms", "Harbours", "Logic", "Salt", "Kites", "Lenses", "Moss", "Trains", "Shadows", "Glass", "Honey", "Echoes", "Paper", "Compilers"
];
const JAPANESE = ["夜汽車", "海図", "回路", "雨音", "星の庭", "言葉", "風の町"];
const NAMES = ["Rao", "Marsh", "Iyer", "Lindqvist", "Okafor", "Sen", "Hale", "Moreau", "Tanaka", "Reddy", "Voss", "Aldous"];

export const renderSpineSheet = (books, sheet, width) => {
  const canvas = makeCanvas(width, (width * sheet.h) / sheet.w);
  const ctx = canvas.getContext("2d");
  const scale = width / sheet.w; // pixels per world unit
  ctx.fillStyle = "#000";
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  let set = null;
  // dealt out in turn, so no two books share a title
  const deal = (list) => {
    let next = 0;
    return () => list[next++ % list.length];
  };
  const [novel, subject, japanese] = [NOVELS, SUBJECTS, JAPANESE].map(deal);

  books.forEach((b) => {
    const rand = seeded(Math.floor(b.seed * 1e6) + 7);
    const pick = (list) => list[Math.floor(rand() * list.length)];
    const dark = parseInt(b.colour.slice(1, 3), 16) < 150;
    const main = dark ? FOIL : INK;
    const w = b.t * scale;
    const h = b.h * scale;
    const inner = w - 0.034 * scale;
    ctx.save();
    ctx.translate((b.art.x + b.t / 2) * scale, b.art.y * scale); // x = 0 down the middle of the spine

    const rule = (y, thickness = 0.006) => ctx.fillRect(-inner / 2, y * h - (thickness * scale) / 2, inner, thickness * scale);
    const rules = (ys, thickness) => {
      ctx.fillStyle = main;
      ys.forEach((y) => rule(y, thickness));
    };
    // down the spine, as English books are read
    const down = (text, family, weight, size, from, to, colour) => {
      ctx.save();
      ctx.translate(0, ((from + to) / 2) * h);
      ctx.rotate(Math.PI / 2);
      ctx.fillStyle = colour;
      ctx.font = `${weight} ${size}px ${FONT[family]}`;
      const room = (to - from) * h;
      const wide = ctx.measureText(text).width;
      if (wide > room) ctx.scale(room / wide, room / wide);
      ctx.fillText(text, 0, size * 0.04);
      ctx.restore();
    };
    const across = (text, family, weight, size, y, colour) => {
      ctx.fillStyle = colour;
      ctx.font = `${weight} ${size}px ${FONT[family]}`;
      const wide = ctx.measureText(text).width;
      ctx.font = `${weight} ${Math.min(size, (size * inner * 0.92) / wide)}px ${FONT[family]}`;
      ctx.fillText(text, 0, y * h);
    };

    if (b.volume > 1) ({ title: b.title, name: b.name } = set);
    else {
      b.title = b.binding === "leather" || (b.binding === "cloth" && rand() > 0.5) ? novel() : subject();
      b.name = pick(NAMES);
      if (b.volume) set = b;
    }
    const style = b.volume > 1 ? set.style : rand();
    b.style = style;

    if (b.binding === "leather") {
      // the four raised bands leave five panels; the title sits in the second, as binders do it
      const bands = b.bands.map((y) => 0.5 - y / b.h).sort((x, y) => x - y);
      ctx.fillStyle = main;
      bands.forEach((y) => [-0.021, 0.021].forEach((d) => rule(y + d, 0.004)));
      rules([0.022, 0.03, 0.97, 0.978], 0.004);
      const [top, bottom] = [bands[0] + 0.035, bands[1] - 0.035];
      ctx.fillStyle = LABEL;
      ctx.fillRect(-inner / 2, top * h, inner, (bottom - top) * h);
      const words = b.title.replace(/^(The|A) /, "").split(" ");
      const size = Math.min(inner * 0.3, ((bottom - top) * h) / (words.length + 1));
      words.forEach((word, i) => across(word, "editorial", 400, size, (top + bottom) / 2 + ((i - (words.length - 1) / 2) * size * 1.08) / h, FOIL));
      if (b.volume) across(String(b.volume), "editorial", 400, inner * 0.44, (bands[1] + bands[2]) / 2, main);
      else {
        // a small lozenge stamped in the empty panels
        [(bands[1] + bands[2]) / 2, (bands[2] + bands[3]) / 2].forEach((y) => {
          ctx.save();
          ctx.translate(0, y * h);
          ctx.rotate(Math.PI / 4);
          ctx.strokeStyle = main;
          ctx.lineWidth = 0.005 * scale;
          const r = inner * 0.17;
          ctx.strokeRect(-r / 2, -r / 2, r, r);
          ctx.fillStyle = main;
          ctx.fillRect(-r * 0.18, -r * 0.18, r * 0.36, r * 0.36);
          ctx.restore();
        });
      }
      across(b.name, "editorial", 400, inner * 0.2, (bands[3] + 0.97) / 2, main);
    } else if (style < 0.2 && b.t < 0.26) {
      // a Japanese title slip, pasted on, lettered top to bottom
      const title = japanese();
      const size = Math.min(inner * 0.62, 0.13 * scale);
      const slip = size * 1.5;
      const length = size * (title.length * 1.12 + 1.3);
      ctx.fillStyle = LABEL;
      ctx.fillRect(-slip / 2, 0.07 * h, slip, length);
      ctx.fillStyle = INK;
      ctx.font = `700 ${size}px ${FONT.ui}`;
      [...title].forEach((c, i) => ctx.fillText(c, 0, 0.07 * h + size * (1.2 + i * 1.12)));
      across(b.name, "ui", 700, size * 0.36, 0.93, main);
    } else if (style < 0.5) {
      down(b.title, "ui", 800, inner * 0.62, 0.08, 0.7, main);
      if (!b.volume) down(b.name, "ui", 500, Math.min(inner * 0.3, 0.05 * scale), 0.76, 0.92, main);
      if (style < 0.35) rules([0.045, 0.73, 0.955], 0.008);
    } else if (style < 0.8) {
      rules([0.05, 0.062, 0.938, 0.95], 0.004);
      down(b.title, "editorial", 400, inner * 0.74, 0.1, 0.72, main);
      if (!b.volume) across(b.name, "editorial", 400, inner * 0.24, 0.86, main);
    } else {
      // a pasted paper label with the title across it
      const words = b.title.split(" ");
      const size = Math.min(inner * 0.25, 0.062 * scale);
      const height = size * (words.length + 1.6);
      ctx.fillStyle = LABEL;
      ctx.fillRect(-inner * 0.47, 0.1 * h, inner * 0.94, height);
      words.forEach((word, i) => across(word, "editorial", 400, size, 0.1 + (size * (1.3 + i)) / h, INK));
    }
    if (b.volume && b.binding !== "leather") across(String(b.volume), "ui", 700, inner * 0.5, 0.85, main);
    // a shelf mark from the library, on some of them
    if (!b.volume && rand() > 0.72) {
      const size = Math.min(inner * 0.24, 0.036 * scale);
      const top = b.binding === "leather" ? 0.87 * h - size : 0.755 * h; // stuck over the author's name, so none of it peeks out
      ctx.fillStyle = "#000";
      ctx.fillRect(-inner * 0.45, top, inner * 0.9, 0.87 * h + size * 3 - top);
      ctx.fillStyle = LABEL;
      ctx.fillRect(-inner * 0.42, 0.87 * h, inner * 0.84, size * 2.7);
      across((rand() * 900 + 10).toFixed(1), "ui", 500, size, 0.87 + (size * 0.85) / h, INK);
      across(b.name.slice(0, 3).toUpperCase(), "ui", 500, size, 0.87 + (size * 1.95) / h, INK);
    }
    ctx.restore();
  });

  // "book", brushed on the lantern
  const { x, y, w, h } = sheet.kanji;
  ctx.fillStyle = INK;
  ctx.font = `400 ${w * 0.8 * scale}px ${FONT.kanji}`;
  ctx.fillText("本", (x + w / 2) * scale, (y + h / 2) * scale);
  return canvas;
};
