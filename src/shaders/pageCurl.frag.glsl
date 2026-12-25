// Two-sided leaf shading: front face shows `map`, back face shows `uBackMap`
// mirrored. Adds gutter occlusion, subtle reverse-side ink translucency,
// turning leaf shadow, and crisp editorial hover highlights.

uniform sampler2D uBackMap;
uniform vec4 uHighlightFront; // x, y (from top), w, h in page space; w = 0 disables
uniform vec4 uHighlightBack;
uniform vec3 uHighlightColor;
uniform float uHighlightAmount;
uniform vec4 uTurnShadow;     // x: side (-1 left, +1 right), y: edge (0..1 from spine), z: strength, w: softness
uniform float uRestSide;      // side this page rests on, 0 while it is in the air
uniform vec2 uInked;          // how far the front and back page have inked in, 0..1
uniform vec3 uPaper;
uniform vec4 uLiftedFront;    // place of the card that has risen off the page, as the highlights
uniform vec4 uLiftedBack;
uniform float uLift;
varying float vLeafU;

float inkHash(vec2 p) {
  return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453);
}

float inkNoise(vec2 p) {
  vec2 i = floor(p);
  vec2 f = fract(p);
  f *= f * (3.0 - 2.0 * f);
  return mix(mix(inkHash(i), inkHash(i + vec2(1.0, 0.0)), f.x), mix(inkHash(i + vec2(0.0, 1.0)), inkHash(i + 1.0), f.x), f.y);
}

float inkPass(float t, float start, float order) {
  return smoothstep(0.0, 0.22, (t - start) / 0.5 * 1.22 - order);
}

// A finished page taken back to how it was made: line work, then shading, then
// colour, each laid down in reading order (from the top right).
// `soft` is the same page blurred; what is darker than its surroundings is a line.
vec3 inkIn(vec3 page, vec3 soft, vec2 uv, float t) {
  const vec3 LUMA = vec3(0.2126, 0.7152, 0.0722);
  float order = (1.0 - uv.y) * 0.62 + (1.0 - uv.x) * 0.2 + inkNoise(uv * vec2(7.0, 10.0)) * 0.12 + inkNoise(uv * vec2(38.0, 56.0)) * 0.06;
  float tone = dot(page, LUMA);
  float line = smoothstep(0.03, 0.26, dot(soft, LUMA) - tone);
  vec3 color = uPaper * (1.0 - 0.94 * line * inkPass(t, 0.0, order));
  vec3 gray = uPaper * min(1.0, tone / dot(uPaper, LUMA));
  color = mix(color, gray, inkPass(t, 0.27, order * 0.8 + 0.2 * tone)); // darkest tones first
  return mix(color, page, inkPass(t, 0.5, order));
}

float rectDistance(vec2 pageUv, vec4 rect) {
  vec2 halfSize = rect.zw * 0.5;
  vec2 d = abs(pageUv - (rect.xy + halfSize)) - halfSize;
  return length(max(d, 0.0)) + min(max(d.x, d.y), 0.0);
}

float highlightMask(vec2 pageUv, vec4 rect) {
  if (rect.z <= 0.0) return 0.0;
  float d = rectDistance(pageUv, rect);
  float fill = (1.0 - step(0.0, d)) * 0.06;
  float ring = 1.0 - smoothstep(0.0012, 0.0046, abs(d - 0.004));
  return fill + ring * 0.78;
}

// The bare paper a lifted card leaves behind.
vec3 liftOff(vec3 page, vec2 pageUv, vec4 rect) {
  if (uLift <= 0.0 || rect.z <= 0.0) return page;
  float d = rectDistance(pageUv, rect);
  float shade = mix(0.8, 0.92, smoothstep(0.0, 0.03, -d));
  return mix(page, uPaper * shade, uLift * (1.0 - smoothstep(-0.001, 0.001, d)));
}

float turnShadow() {
  if (uRestSide == 0.0 || uRestSide != uTurnShadow.x || uTurnShadow.z <= 0.0) return 0.0;
  float cover = 1.0 - smoothstep(uTurnShadow.y - uTurnShadow.w, uTurnShadow.y + uTurnShadow.w, vLeafU);
  return cover * uTurnShadow.z * (0.55 + 0.45 * (1.0 - vLeafU));
}
