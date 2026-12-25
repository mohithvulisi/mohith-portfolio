// The loading circle: one brush stroke, laid down bristle by bristle as the
// site loads. Runs in a worker where it can (see enso.worker.js).

const INK = "#0a0807"; // the room's own black, so the stroke melts into the ink opening
const BRISTLES = 96;
const START = 2.05; // radians, lower left
const SWEEP = 6.02; // just short of a full turn: an enso stays open
const STEP = 0.0016; // of the whole stroke

const seeded = (seed) => () => {
  seed = (seed * 16807) % 2147483647;
  return seed / 2147483647;
};

const smooth = (a, b, x) => {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
};

const createStroke = (canvas) => {
  const g = canvas.getContext("2d");
  const size = canvas.width;
  const random = seeded(41);
  const bristles = Array.from({ length: BRISTLES }, (_, i) => {
    const across = (i / (BRISTLES - 1)) * 2 - 1;
    return {
      across: across + (random() - 0.5) * 0.05,
      width: 0.6 + random() * 1.5,
      from: 0.012 * across * across + random() * 0.006, // rounded where the brush lands
      to: 1 - random() * 0.07 - Math.abs(across) * 0.02, // ragged where it lifts
      dry: 0.55 * random() + 0.45 * (0.5 + 0.5 * Math.sin(i * 0.55) * Math.sin(i * 0.23 + 1)), // how early it runs out; clumped
      phase: random() * 6.28,
      x: null,
      y: null
    };
  });
  // a few drops flicked off as the brush passes
  const drops = [
    [0.03, 1.17, 0.011],
    [0.045, 1.24, 0.005],
    [0.47, 1.16, 0.006],
    [0.49, 1.21, 0.0035],
    [0.86, 1.19, 0.008],
    [0.88, 0.82, 0.004]
  ];
  let drawn = 0;

  const at = (t, reach) => {
    const angle = START + SWEEP * t;
    const radius = size * 0.36 * (1 + 0.014 * Math.sin(angle * 2 + 0.6) - 0.02 * t);
    return [size / 2 + Math.cos(angle) * radius * reach, size / 2 + Math.sin(angle) * radius * reach];
  };

  return (progress) => {
    g.strokeStyle = INK;
    g.fillStyle = INK;
    g.lineCap = "round";
    for (; drawn < progress; drawn += STEP) {
      const t = drawn;
      const pressure = 0.72 + 0.45 * smooth(0, 0.05, t) - 0.3 * smooth(0.08, 0.4, t) + 0.16 * smooth(0.4, 0.62, t) - 0.42 * smooth(0.7, 1, t);
      const ink = 1.25 - 0.92 * smooth(0.12, 1, t);
      bristles.forEach((b) => {
        const wet = b.dry + 0.16 * Math.sin(t * 34 + b.phase) + 0.1 * Math.sin(t * 91 + b.phase * 3) < ink;
        if (t < b.from || t > b.to || !wet) {
          b.x = null;
          return;
        }
        const [x, y] = at(t, 1 + (b.across + 0.03 * Math.sin(t * 23 + b.phase)) * 0.15 * pressure);
        if (b.x !== null) {
          g.lineWidth = b.width * size * 0.0021;
          g.beginPath();
          g.moveTo(b.x, b.y);
          g.lineTo(x, y);
          g.stroke();
        }
        b.x = x;
        b.y = y;
      });
      while (drops.length && drops[0][0] <= t) {
        const [when, reach, r] = drops.shift();
        g.beginPath();
        g.arc(...at(when, reach), r * size, 0, 7);
        g.fill();
      }
    }
  };
};

// Returns a setter: how far the stroke may go (0..1). Reaching 1 closes it briskly.
// `still` (reduced motion) shows each stage at once instead of painting towards it.
export const runEnso = (canvas, still) => {
  const paint = createStroke(canvas);
  if (still) return paint;
  let head = 0;
  let target = 0;
  let last = performance.now();
  const tick = (now) => {
    const dt = Math.min(0.05, Math.max(0, now - last) / 1000);
    last = now;
    head = target >= 1 ? Math.min(1, head + dt * Math.max(0.6, (1 - head) * 9)) : head + (target - head) * (1 - Math.exp(-dt * 1.3));
    paint(head);
    if (head < 1) requestAnimationFrame(tick);
  };
  requestAnimationFrame(tick);
  return (next) => {
    target = next;
  };
};
