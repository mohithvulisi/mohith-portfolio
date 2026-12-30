// The book's shadow, read from three.js's own shadow map by the shaders that are
// not three.js materials: the captured library and the mist.

import { Matrix4 } from "three";
import { sceneParts } from "./registry";

const uniforms = { uShadowMap: { value: null }, uShadowMatrix: { value: new Matrix4() } };
export const shadowUniforms = uniforms;

// call once the shadow map of this frame is drawn
export const readShadow = () => {
  const shadow = sceneParts.moon?.shadow;
  if (!shadow?.map) return;
  uniforms.uShadowMap.value = shadow.map.texture;
  uniforms.uShadowMatrix.value = shadow.matrix;
};

export const SHADOW_GLSL = /* glsl */ `
  #include <packing>
  uniform sampler2D uShadowMap;
  uniform mat4 uShadowMatrix;
  float shadowTap(vec3 c) {
    return step(unpackRGBAToDepth(texture2D(uShadowMap, c.xy)) + 0.004, c.z);
  }
  vec3 shadowPlace(vec3 p) {
    vec4 c = uShadowMatrix * vec4(p, 1.0);
    return c.xyz / c.w;
  }
  // 1 = in the book's shadow
  float inShadow(vec3 p) {
    vec3 c = shadowPlace(p);
    if (any(lessThan(c.xy, vec2(0.01))) || any(greaterThan(c.xy, vec2(0.99)))) return 0.0;
    const float R = 0.0035;
    return (shadowTap(c) + shadowTap(c + vec3(R, 0.4 * R, 0.0)) + shadowTap(c + vec3(-0.4 * R, R, 0.0)) + shadowTap(c + vec3(-R, -0.4 * R, 0.0)) + shadowTap(c + vec3(0.4 * R, -R, 0.0))) * 0.2;
  }
`;
