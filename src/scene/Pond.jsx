import { useEffect, useMemo } from "react";
import { useFrame, useThree } from "@react-three/fiber";
import {
  AdditiveBlending,
  BufferAttribute,
  BufferGeometry,
  HalfFloatType,
  Matrix4,
  Mesh,
  NoBlending,
  PlaneGeometry,
  Points,
  Raycaster,
  ShaderMaterial,
  Vector2,
  Vector3,
  Vector4,
  WebGLRenderTarget
} from "three";
import { motion, useStore } from "../store/useStore";
import { qualitySettings } from "../utils/device";
import { float, LANTERN_GLSL, MOON_GLSL } from "./library/lights";
import { WATER } from "./metrics";
import { noiseTexture } from "./ink";
import { POOL, RAIN_GLSL } from "./rainfall";
import { seeds } from "./Rain";
import { LAYER, sceneParts } from "./registry";

// The pool of ink. Its surface is a small wave simulation on the GPU (red =
// height, green = speed); rain and the pointer push it down, and the slope of
// the result is the normal map the water is drawn with.

const QUAD_VERTEX = /* glsl */ `
  varying vec2 vUv;
  void main() {
    vUv = uv;
    gl_Position = vec4(position.xy, 0.0, 1.0);
  }
`;

const WAVES = /* glsl */ `
  uniform sampler2D uWaves;
  uniform sampler2D uNoise;
  uniform vec2 uTexel;
  uniform float uTime;
  uniform vec4 uPush; // the pointer on the pool: x, y, strength
  varying vec2 vUv;
  void main() {
    vec2 here = texture2D(uWaves, vUv).rg;
    float around = 0.25 * (texture2D(uWaves, vUv + vec2(uTexel.x, 0.0)).r + texture2D(uWaves, vUv - vec2(uTexel.x, 0.0)).r
      + texture2D(uWaves, vUv + vec2(0.0, uTexel.y)).r + texture2D(uWaves, vUv - vec2(0.0, uTexel.y)).r);
    float speed = (here.g + (around - here.r) * 0.62) * 0.985;
    float wind = texture2D(uNoise, vUv * vec2(1.4, 0.7) + uTime * vec2(0.021, 0.013)).r - texture2D(uNoise, vUv * vec2(1.4, 0.7) - uTime * vec2(0.017, -0.019) + 0.37).r;
    speed += wind * 0.00005;
    vec2 d = (vUv - uPush.xy) * vec2(${float(POOL.w / POOL.d)}, 1.0);
    speed -= uPush.z * exp(-dot(d, d) * 2600.0);
    gl_FragColor = vec4((here.r + speed) * 0.996, speed, 0.0, 1.0);
  }
`;

// The same drops as Rain.jsx; the ones landing in this step dent the surface.
const DROP_VERTEX = /* glsl */ `
  ${RAIN_GLSL}
  uniform float uTime;
  uniform float uStep;
  uniform float uSize;
  attribute vec2 aSeed;
  varying float vDepth;
  void main() {
    float age;
    vec3 p = rainLanding(aSeed, uTime, age);
    vec2 at = (p.xz - POOL.xy) / POOL.zw * 2.0 - 1.0;
    bool landing = age >= 0.0 && age < uStep;
    vDepth = mix(0.012, 0.036, aSeed.y);
    gl_Position = landing ? vec4(at, 0.0, 1.0) : vec4(9.0, 9.0, 9.0, 1.0);
    gl_PointSize = uSize;
  }
`;
const DROP_FRAGMENT = /* glsl */ `
  varying float vDepth;
  void main() {
    vec2 q = gl_PointCoord * 2.0 - 1.0;
    gl_FragColor = vec4(-vDepth * exp(-dot(q, q) * 3.5), 0.0, 0.0, 1.0);
  }
`;

const WATER_VERTEX = /* glsl */ `
  varying vec3 vWorld;
  void main() {
    vWorld = (modelMatrix * vec4(position, 1.0)).xyz;
    gl_Position = projectionMatrix * viewMatrix * vec4(vWorld, 1.0);
  }
`;
const WATER_FRAGMENT = /* glsl */ `
  ${RAIN_GLSL}
  ${MOON_GLSL}
  ${LANTERN_GLSL}
  uniform sampler2D uWaves;
  uniform vec2 uTexel;
  uniform sampler2D uMirror; // the scene seen from under the surface
  uniform mat4 uMirrorViewProj;
  uniform samplerCube uEnv;
  uniform float uDim;
  uniform float uBlur; // out of focus with the library, 0..1
  varying vec3 vWorld;
  void main() {
    vec2 st = (vWorld.xz - POOL.xy) / POOL.zw;
    vec2 e = uTexel;
    vec2 slope = vec2(texture2D(uWaves, st + vec2(e.x, 0.0)).r - texture2D(uWaves, st - vec2(e.x, 0.0)).r,
                      texture2D(uWaves, st + vec2(0.0, e.y)).r - texture2D(uWaves, st - vec2(0.0, e.y)).r) / (2.0 * e * POOL.zw);
    vec2 shore = smoothstep(vec2(0.0), vec2(0.06), st) * smoothstep(vec2(0.0), vec2(0.06), 1.0 - st);
    slope *= shore.x * max(shore.y, step(st.y, 0.5));
    vec3 n = normalize(vec3(-slope.x, 1.0, -slope.y));

    vec3 toEye = cameraPosition - vWorld;
    float far = length(toEye);
    vec3 view = toEye / far;
    vec3 r = reflect(-view, n);
    r.y = abs(r.y);
    // follow the reflected ray to the shelf, and find that point in the mirrored view
    float t = clamp((vWorld.z + 0.7) / max(-r.z, 0.12), 0.05, 7.0);
    vec4 clip = uMirrorViewProj * vec4(vWorld + r * t, 1.0);
    vec2 uv = clip.xy / clip.w * 0.5 + 0.5;
    vec2 seen = smoothstep(vec2(-0.02), vec2(0.03), uv) * smoothstep(vec2(-0.02), vec2(0.03), 1.0 - uv);
    vec3 mirrored = textureLod(uMirror, clamp(uv, 0.002, 0.998), min(0.25 + t * 0.45, 3.0) + uBlur * 1.6).rgb; // softer the farther it has come
    vec3 colour = mix(textureLod(uEnv, r, 3.0).rgb * 0.25, mirrored, seen.x * seen.y);

    float fresnel = 0.34 + 0.66 * pow(1.0 - max(dot(n, view), 0.0), 4.0); // ink, polished like lacquer
    colour = colour * fresnel * vec3(0.9, 0.97, 1.06);
    // crests catch the moon and the lantern
    vec3 h = normalize(MOON + view);
    colour += MOON_COLOUR * (0.0035 + 0.5 * pow(max(dot(n, h), 0.0), 60.0)) * (0.15 + inMoon(vWorld, 0.12));
    vec3 toLantern = LANTERN - vWorld;
    float d2 = dot(toLantern, toLantern);
    vec3 hl = normalize(toLantern / sqrt(d2) + view);
    colour += LANTERN_COLOUR * 0.5 * pow(max(dot(n, hl), 0.0), 220.0) / (0.5 + d2);
    // under the shelf it runs out into the dark, without a line
    gl_FragColor = vec4(colour * uDim, smoothstep(-1.15, -0.45, vWorld.z));
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
  }
`;

const STEP = 1 / 60;

export function Pond() {
  const { gl, camera } = useThree();
  const settings = qualitySettings(useStore((s) => s.quality));
  const { pool: width, rain } = settings;

  const pond = useMemo(() => {
    const target = () => new WebGLRenderTarget(width, width / 2, { type: HalfFloatType, depthBuffer: false });
    const texel = new Vector2(1 / width, 2 / width);
    const waves = new Mesh(
      new PlaneGeometry(2, 2),
      new ShaderMaterial({
        uniforms: { uWaves: { value: null }, uNoise: { value: noiseTexture() }, uTexel: { value: texel }, uTime: { value: 0 }, uPush: { value: new Vector4() } },
        vertexShader: QUAD_VERTEX,
        fragmentShader: WAVES,
        blending: NoBlending,
        depthTest: false,
        depthWrite: false
      })
    );
    waves.frustumCulled = false;
    const g = new BufferGeometry();
    g.setAttribute("position", new BufferAttribute(new Float32Array(rain * 3), 3));
    g.setAttribute("aSeed", new BufferAttribute(seeds(rain, 41), 2));
    const drops = new Points(
      g,
      new ShaderMaterial({
        uniforms: { uTime: { value: 0 }, uStep: { value: STEP }, uSize: { value: width / 64 } },
        vertexShader: DROP_VERTEX,
        fragmentShader: DROP_FRAGMENT,
        blending: AdditiveBlending,
        transparent: true,
        depthTest: false,
        depthWrite: false
      })
    );
    drops.frustumCulled = false;
    waves.add(drops);
    drops.renderOrder = 1;
    const plane = new PlaneGeometry(40, 16);
    plane.rotateX(-Math.PI / 2);
    const material = new ShaderMaterial({
      uniforms: { uWaves: { value: null }, uTexel: { value: texel }, uMirror: { value: null }, uMirrorViewProj: { value: new Matrix4() }, uEnv: { value: null }, uDim: { value: 1 }, uBlur: { value: 0 } },
      vertexShader: WATER_VERTEX,
      fragmentShader: WATER_FRAGMENT,
      transparent: true
    });
    return { now: target(), next: target(), waves, drops, plane, material, clock: 0, owed: 0, unseen: 0, ray: new Raycaster(), at: new Vector3(), last: new Vector2(), pushed: false };
  }, [width, rain]);

  useEffect(() => {
    sceneParts.water = pond.material;
    const [a, b] = [pond.now, pond.next];
    [a, b].forEach((t) => {
      gl.setRenderTarget(t);
      gl.clear();
    });
    gl.setRenderTarget(null);
    return () => {
      sceneParts.water = null;
      a.dispose();
      b.dispose();
    };
  }, [pond, gl]);

  useFrame(({ pointer, clock, scene }, delta) => {
    if (motion.lift === 1) return; // behind an open project nothing moves
    const { reducedMotion } = useStore.getState();
    const u = pond.waves.material.uniforms;
    pond.owed = Math.min(pond.owed + delta, STEP * 2);
    pond.unseen += delta;
    const drop = pond.drops.material.uniforms;

    // the pointer drags a finger through the ink
    pond.ray.setFromCamera(pointer, camera);
    const { origin, direction } = pond.ray.ray;
    const reach = (WATER - origin.y) / Math.min(direction.y, -1e-3);
    pond.at.copy(origin).addScaledVector(direction, reach);
    const x = (pond.at.x - POOL.x) / POOL.w;
    const y = (pond.at.z - POOL.z) / POOL.d;
    const inside = !reducedMotion && direction.y < 0 && x > 0 && x < 1 && y > 0 && y < 1;
    const moved = pond.pushed && inside ? Math.min(Math.hypot(x - pond.last.x, y - pond.last.y) * 60, 1) : 0;
    pond.pushed = inside;
    pond.last.set(x, y);
    u.uPush.value.set(x, y, moved * 0.02, 0);

    pond.drops.visible = !reducedMotion && motion.lamp < 1;
    drop.uTime.value = clock.elapsedTime;
    drop.uStep.value = pond.unseen; // every drop that landed since the last step, once
    while (pond.owed >= STEP * 0.98) {
      pond.owed -= STEP;
      pond.unseen = 0;
      pond.clock += STEP;
      u.uTime.value = pond.clock;
      u.uWaves.value = pond.now.texture;
      gl.setRenderTarget(pond.next);
      gl.render(pond.waves, camera);
      [pond.now, pond.next] = [pond.next, pond.now];
      u.uPush.value.z = 0;
      pond.drops.visible = false;
    }
    gl.setRenderTarget(null);
    const w = pond.material.uniforms;
    w.uWaves.value = pond.now.texture;
    w.uEnv.value = scene.environment;
  });

  return <mesh geometry={pond.plane} material={pond.material} position={[0, WATER, 5.4]} layers={LAYER.front} renderOrder={-10} raycast={() => null} />;
}
