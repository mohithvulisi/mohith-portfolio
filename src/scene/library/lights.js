// The light in the library. The baker (tools/bake) traces it into the light map
// and the shaders use the same numbers, so highlights, beams and shadows agree.

import { SHELF } from "../metrics";

const normalize = (v) => v.map((x) => x / Math.hypot(...v));
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];

// The moon through a tall window behind the reader's right shoulder. The window
// is a flat stencil: `half` is the opening, `panes` how the bars divide it.
const direction = normalize([0.6, 0.52, 0.78]); // from the shelf towards the moon
const right = normalize(cross([0, 1, 0], direction));
const target = [1.55, 0.95, -0.6]; // where the middle of the window lands

export const MOON = {
  direction,
  right,
  up: cross(direction, right),
  centre: target,
  half: [1.75, 2.35],
  panes: [2, 3],
  bar: 0.085,
  blur: 0.06,
  colour: [1.5, 2.05, 3.0]
};

// The paper lantern among the books on the left.
export const LANTERN = { base: [-1.62, SHELF.boardTops[1], SHELF.front - 0.5], radius: 0.36, height: 1.14, colour: [13, 6, 1.9] };

const facing = (position, aim, halfW, halfH, colour) => {
  const normal = normalize(aim.map((v, i) => v - position[i]));
  const u = normalize(cross([0, 1, 0], normal));
  const v = cross(normal, u);
  return { position, normal, u: u.map((x) => x * halfW), v: v.map((x) => x * halfH), colour };
};

const [lx, ly, lz] = [LANTERN.base[0], LANTERN.base[1] + LANTERN.height / 2, LANTERN.base[2]];
export const AREA_LIGHTS = [
  facing([7.5, 6.6, 8], [0.5, 0.2, -1], 2.2, 2.8, [0.85, 1.12, 1.6]), // the sky in that window
  facing([-6.4, 2.9, 3.6], [-1.5, 0, -1], 0.7, 0.7, [5, 2.5, 0.95]), // a reading lamp, out of frame to the left
  // the lantern, one light for each side of it
  ...[[1, 0], [-1, 0], [0, 1], [0, -1]].map(([x, z]) => {
    const r = LANTERN.radius + 0.012;
    return facing([lx + x * r, ly, lz + z * r], [lx + x * 9, ly, lz + z * 9], 0.27, 0.42, LANTERN.colour);
  })
];

export const AMBIENT = { above: [0.045, 0.06, 0.095], below: [0.018, 0.02, 0.03] };

// ── the same numbers for the shaders ────────────────────────────────────────

export const float = (x) => (Number.isInteger(x) ? `${x}.0` : String(x));
export const vec = (v) => `vec${v.length}(${v.map(float).join(", ")})`;

// inMoon(p, soft): is this point in the beams the window lets through?
export const MOON_GLSL = /* glsl */ `
  const vec3 MOON = ${vec(MOON.direction)};
  const vec3 MOON_RIGHT = ${vec(MOON.right)};
  const vec3 MOON_UP = ${vec(MOON.up)};
  const vec3 MOON_COLOUR = ${vec(MOON.colour)};
  float inMoon(vec3 p, float soft) {
    vec3 q = p - ${vec(MOON.centre)};
    vec2 st = vec2(dot(q, MOON_RIGHT), dot(q, MOON_UP)) / ${vec(MOON.half)};
    vec2 edge = 1.0 - smoothstep(1.0 - soft, 1.0 + soft, abs(st));
    vec2 c = abs(fract((st * 0.5 + 0.5) * ${vec(MOON.panes)}) - 0.5);
    vec2 bar = ${vec(MOON.panes.map((n, i) => (MOON.bar * n) / (4 * MOON.half[i])))};
    vec2 cell = 1.0 - smoothstep(0.5 - bar - soft, 0.5 - bar + soft, c);
    return edge.x * edge.y * cell.x * cell.y;
  }
`;
export const LANTERN_GLSL = /* glsl */ `
  const vec3 LANTERN = ${vec([lx, ly, lz])};
  const vec3 LANTERN_COLOUR = ${vec(LANTERN.colour)};
`;
