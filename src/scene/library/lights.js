// The light in the library. The baker (tools/bake) traces it into the light map
// and the material uses the same numbers for its highlights, so they always agree.

const normalize = (v) => v.map((x) => x / Math.hypot(...v));
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];

// Late sun through a tall window behind the reader's right shoulder. The window
// is a flat stencil: `half` is the opening, `panes` how the bars divide it.
const direction = normalize([0.6, 0.52, 0.78]); // from the shelf towards the sun
const right = normalize(cross([0, 1, 0], direction));
const target = [1.55, 0.95, -0.6]; // where the middle of the window lands

export const SUN = {
  direction,
  right,
  up: cross(direction, right),
  centre: target,
  half: [1.75, 2.35],
  panes: [2, 3],
  bar: 0.085,
  blur: 0.06,
  colour: [5.3, 3.75, 2.2]
};

const facing = (position, aim, halfW, halfH, colour) => {
  const normal = normalize(aim.map((v, i) => v - position[i]));
  const u = normalize(cross([0, 1, 0], normal));
  const v = cross(normal, u);
  return { position, normal, u: u.map((x) => x * halfW), v: v.map((x) => x * halfH), colour };
};

export const AREA_LIGHTS = [
  facing([7.5, 6.6, 8], [0.5, 0.2, -1], 2.2, 2.8, [2.6, 2.75, 3.0]), // the sky in that window
  facing([-6.4, 2.9, 3.6], [-1.5, 0, -1], 0.7, 0.7, [11, 5.6, 2.3]) // a reading lamp, out of frame to the left
];

export const AMBIENT = { above: [0.1, 0.1, 0.115], below: [0.05, 0.036, 0.026] };
