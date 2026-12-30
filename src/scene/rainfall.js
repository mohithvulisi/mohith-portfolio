// Where each drop of rain is. Every drop falls again and again, somewhere new
// each time, worked out from its seed and the clock alone: the streaks, their
// splashes and the rings on the pool all ask the same function, so they agree.

import { WATER } from "./metrics";
import { float, vec } from "./library/lights";

export const POOL = { x: -7, z: -0.72, w: 16, d: 8 }; // the part of the water that moves

export const RAIN_GLSL = /* glsl */ `
  const float WATER = ${float(WATER)};
  const vec4 POOL = ${vec([POOL.x, POOL.z, POOL.w, POOL.d])};
  const float FALL = 0.5; // seconds from the top of the view to the pool
  const vec3 RAIN_SPEED = vec3(-1.1, -15.0, 0.4);
  vec2 rainHash(vec2 p) {
    vec3 q = fract(vec3(p.xyx) * vec3(0.1031, 0.1030, 0.0973));
    q += dot(q, q.yzx + 33.33);
    return fract((q.xx + q.yz) * q.zy);
  }
  // where this drop lands; age = seconds since it did, negative while it falls
  vec3 rainLanding(vec2 seed, float time, out float age) {
    float period = mix(1.2, 2.2, seed.x);
    float t = time / period + seed.y * 31.0;
    float turn = floor(t);
    age = (t - turn) * period - FALL;
    vec2 at = rainHash(seed * 917.0 + mod(turn, 512.0));
    return vec3(POOL.x + at.x * POOL.z, WATER, POOL.y + 0.3 + at.y * (POOL.w - 1.9));
  }
`;
