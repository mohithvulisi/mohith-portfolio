import { useEffect, useMemo, useRef } from "react";
import { useFrame, useThree } from "@react-three/fiber";
import { KawaseBlurPass, KernelSize, MipmapBlurPass } from "postprocessing";
import {
  AlwaysDepth,
  CustomBlending,
  DepthTexture,
  DoubleSide,
  HalfFloatType,
  LinearFilter,
  LinearMipmapLinearFilter,
  Matrix3,
  Matrix4,
  Mesh,
  OneFactor,
  OneMinusSrcColorFactor,
  PerspectiveCamera,
  PlaneGeometry,
  ShaderMaterial,
  Vector2,
  Vector3,
  Vector4,
  WebGLRenderTarget
} from "three";
import { motion, useStore } from "../store/useStore";
import { cameraPose } from "./director";
import { createInk } from "./ink";
import { LAYER, sceneParts } from "./registry";
import { ensoSize, maxDpr, qualitySettings } from "../utils/device";
import { float, LANTERN_GLSL, MOON_GLSL } from "./library/lights";
import { WATER } from "./metrics";
import { readShadow, SHADOW_GLSL, shadowUniforms } from "./shadow";

// The library never changes, so it is rendered once per viewpoint ("shelf"
// and "near") into a colour + depth texture. Every frame draws one capture
// on one full-screen quad, reprojected through the plane of the shelf so small
// camera moves (mouse sway, page pans, pinch) stay correct, and writes its
// depth so the live things are still occluded properly. While the camera flies
// between viewpoints, both captures are projected onto the shelf's real geometry.
//
// Each viewpoint is also captured from under the pool, where its reflection is
// seen from. A frame is then, in order:
//   shadow map   the book, from the moon
//   reflection   the captured library, book, leaves and sparks from under the pool,
//                on every other frame, and in between:
//   glow         book and sparks at a quarter size, blurred into bloom
//   mist         light scattered towards the eye, marched through the shadow map
//   the picture  library (blurred along its motion in flight), pool, book, rain,
//                with bloom and mist laid over it
// The library's own bloom goes into its capture, depth of field is a blurred copy
// of the near one, and the colour grade is part of the tone curve (grade.js).

const SHELF_PLANE_Z = -0.75; // spines sit at ~-0.62, back panel at ~-2.2
const SHORE = -0.56; // the foremost thing that stands in the pool: the shelf's uprights
const OVERSCAN = 1.25; // how much wider than the picture the reflection is seen
const MAX_CAPTURE_PIXELS = 7.5e6;
const CAPTURE_NEAR = 0.05;
const CAPTURE_FAR = 80;

const QUAD_VERTEX = /* glsl */ `
  varying vec2 vNdc;
  void main() {
    vNdc = position.xy;
    gl_Position = vec4(position.xy, 1.0, 1.0);
  }
`;

// The step from this screen to the shelf plane to the capture is one projective
// map, so the corners carry it and each pixel only divides.
const BACKDROP_VERTEX = /* glsl */ `
  uniform mat3 uLookup;
  uniform float uFrom; // the pool hides everything under this height of the screen
  varying vec3 vLookup;
  void main() {
    vec2 at = vec2(position.x, max(position.y, uFrom));
    vLookup = uLookup * vec3(at, 1.0);
    gl_Position = vec4(at, 1.0, 1.0);
  }
`;

// uSharp and uBlurred are already graded for the screen (see `develop`), except
// in the view from under the pool (HDR), which the water still has to darken.
const BACKDROP_FRAGMENT = /* glsl */ `
  uniform sampler2D uSharp;
  uniform sampler2D uBlurred;
  uniform sampler2D uDepth;
  uniform mat4 uCaptureInv;
  uniform vec4 uDepthRow; // the two rows of capture -> camera that make a depth
  uniform vec4 uScaleRow;
  uniform float uBlur;
  uniform float uDim;
  uniform float uShade;
  uniform vec3 uEye; // where the capture was taken from
  const float PLANE_Z = ${float(SHELF_PLANE_Z)};
  varying vec3 vLookup;
  ${MOON_GLSL}
  ${SHADOW_GLSL}

  void main() {
    vec2 uv = clamp(vLookup.xy / vLookup.z, 0.0005, 0.9995);
    vec4 captured = vec4(vec3(uv, texture2D(uDepth, uv).r) * 2.0 - 1.0, 1.0);
    gl_FragDepth = clamp(dot(uDepthRow, captured) / dot(uScaleRow, captured) * 0.5 + 0.5, 0.0, 1.0);
    #ifdef DEPTH_ONLY
      gl_FragColor = vec4(0.0, 0.0, 0.0, 1.0);
    #else
      vec3 color = vec3(0.0);
      if (uBlur < 1.0) color = texture2D(uSharp, uv).rgb;
      if (uBlur > 0.0) color = mix(color, texture2D(uBlurred, uv).rgb, uBlur);
      float dim = uDim;
      if (uShade > 0.0) {
        vec4 world = uCaptureInv * captured;
        world.xyz /= world.w;
        // out of focus, the shadow lies on the plane of the shelf: true depths would cut its soft edge
        vec3 onPlane = uEye + (world.xyz - uEye) * ((PLANE_Z - uEye.z) / (world.z - uEye.z));
        world.xyz = mix(world.xyz, onPlane, uBlur);
        dim *= 1.0 - uShade * inShadow(world.xyz) * (0.35 + 0.65 * inMoon(world.xyz, 0.06));
      }
      #ifndef HDR
        dim = pow(dim, 0.6); // what the tone curve would have made of it
      #endif
      gl_FragColor = vec4(color * dim, 1.0);
    #endif
  }
`;

// A capture, graded for the screen once instead of at every pixel of every frame.
const DEVELOP_FRAGMENT = /* glsl */ `
  #include <tonemapping_pars_fragment>
  uniform sampler2D uColor;
  varying vec2 vNdc;
  void main() {
    gl_FragColor = sRGBTransferOETF(vec4(CustomToneMapping(texture2D(uColor, vNdc * 0.5 + 0.5).rgb), 1.0));
  }
`;

// In flight the shelf's real geometry is drawn, unlit: each surface looks itself
// up in whichever capture can see it. Exact outlines and parallax, no lighting.
const FLIGHT_VERTEX = /* glsl */ `
  invariant gl_Position;
  varying vec3 vWorld;
  varying vec3 vFacing;
  void main() {
    vWorld = position;
    vFacing = normal;
    gl_Position = projectionMatrix * viewMatrix * vec4(position, 1.0);
  }
`;

const FLIGHT_FRAGMENT = /* glsl */ `
  const float NEAR = ${CAPTURE_NEAR.toFixed(2)};
  const float FAR = ${CAPTURE_FAR.toFixed(2)};
  uniform sampler2D uShelf;
  uniform sampler2D uShelfDepth;
  uniform mat4 uShelfViewProj;
  uniform vec3 uShelfEye;
  uniform sampler2D uNear;
  uniform sampler2D uNearDepth;
  uniform sampler2D uNearSoft; // the same, out of focus
  uniform mat4 uNearViewProj;
  uniform vec3 uNearEye;
  uniform float uNearMix; // 0 = prefer the shelf capture, 1 = prefer the near one
  uniform float uDim;
  uniform float uShade;
  varying vec3 vWorld;
  varying vec3 vFacing;
  ${MOON_GLSL}
  ${SHADOW_GLSL}

  // rgb: captured colour, a: how surely this very surface is what was captured
  vec4 look(mat4 viewProj, vec3 eye, sampler2D colorMap, sampler2D depthMap) {
    vec4 clip = viewProj * vec4(vWorld, 1.0);
    vec2 uv = clip.xy / clip.w * 0.5 + 0.5;
    vec2 border = smoothstep(vec2(0.0), vec2(0.04), uv) * smoothstep(vec2(0.0), vec2(0.04), 1.0 - uv);
    uv = clamp(uv, 0.0005, 0.9995);
    float captured = NEAR * FAR / (FAR - texture2D(depthMap, uv).r * (FAR - NEAR)); // depth buffer to distance
    // a surface turned away from the capture would pick up what is in front of it, like a cover its own spine
    float facing = smoothstep(0.0, 0.05, dot(normalize(vFacing) * (gl_FrontFacing ? 1.0 : -1.0), normalize(eye - vWorld)));
    return vec4(texture2D(colorMap, uv).rgb, border.x * border.y * facing * (1.0 - smoothstep(0.03, 0.09, clip.w - captured)));
  }

  void main() {
    vec4 shelf = look(uShelfViewProj, uShelfEye, uShelf, uShelfDepth);
    vec4 near = look(uNearViewProj, uNearEye, uNear, uNearDepth);
    // never quite zero, so a surface only one of them saw is still drawn from that one
    shelf.a *= max(1.0 - uNearMix, 0.002);
    near.a *= max(uNearMix, 0.002);
    // a surface neither capture saw is behind something: the colour around it, in its shade
    float unseen = 0.0001;
    vec4 clip = uNearViewProj * vec4(vWorld, 1.0);
    vec3 guess = texture2D(uNearSoft, clamp(clip.xy / clip.w * 0.5 + 0.5, 0.0005, 0.9995)).rgb * 0.3;
    vec3 color = (shelf.rgb * shelf.a + near.rgb * near.a + guess * unseen) / (shelf.a + near.a + unseen);
    color *= 1.0 - uShade * inShadow(vWorld) * (0.35 + 0.65 * inMoon(vWorld, 0.06));
    gl_FragColor = vec4(color * uDim, 1.0);
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
  }
`;

const COPY_FRAGMENT = /* glsl */ `
  uniform sampler2D uColor;
  uniform sampler2D uDepth;
  uniform sampler2D uBloom;
  varying vec2 vNdc;
  void main() {
    vec2 uv = vNdc * 0.5 + 0.5;
    gl_FragColor = vec4(texture2D(uColor, uv).rgb + texture2D(uBloom, uv).rgb * 0.9, 1.0);
    gl_FragDepth = texture2D(uDepth, uv).r;
  }
`;

// Motion blur: how far each point of the room has moved on the screen since the
// last frame, and an average along that line. The book is what the camera
// follows, so it is drawn afterwards and stays sharp.
const SMEAR_FRAGMENT = /* glsl */ `
  uniform sampler2D uColor;
  uniform sampler2D uDepth;
  uniform mat4 uInvViewProj;
  uniform mat4 uLastViewProj;
  uniform float uShutter;
  varying vec2 vNdc;
  void main() {
    vec2 uv = vNdc * 0.5 + 0.5;
    float depth = texture2D(uDepth, uv).r;
    vec4 world = uInvViewProj * vec4(vNdc, depth * 2.0 - 1.0, 1.0);
    vec4 last = uLastViewProj * (world / world.w);
    vec2 travel = (vNdc - last.xy / last.w) * 0.5 * uShutter;
    travel *= min(1.0, 0.09 / max(length(travel), 1e-5));
    float jitter = fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715))));
    vec3 color = vec3(0.0);
    for (int i = 0; i < 10; i++) color += texture2D(uColor, clamp(uv + travel * ((float(i) + jitter) / 10.0 - 0.5), 0.001, 0.999)).rgb;
    gl_FragColor = vec4(color / 10.0, 1.0);
    gl_FragDepth = depth;
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
  }
`;

// What is brighter than paper can show: only that blooms.
const BRIGHT_FRAGMENT = /* glsl */ `
  uniform sampler2D uColor;
  uniform float uThreshold;
  varying vec2 vNdc;
  void main() {
    vec3 c = min(texture2D(uColor, vNdc * 0.5 + 0.5).rgb, 12.0);
    float l = max(c.r, max(c.g, c.b));
    gl_FragColor = vec4(c * smoothstep(0.0, uThreshold, l - uThreshold), 1.0);
  }
`;

// Volumetric light: walks from the eye into the scene and adds up the light the
// mist sends back, from the moonbeams (cut by the book's shadow) and the lantern.
const MIST_FRAGMENT = /* glsl */ `
  uniform sampler2D uDepth;
  uniform sampler2D uNoise;
  uniform mat4 uInvViewProj;
  uniform vec3 uEye;
  uniform float uTime;
  varying vec2 vNdc;
  ${MOON_GLSL}
  ${LANTERN_GLSL}
  ${SHADOW_GLSL}
  void main() {
    vec4 end = uInvViewProj * vec4(vNdc, texture2D(uDepth, vNdc * 0.5 + 0.5).r * 2.0 - 1.0, 1.0);
    vec3 dir = end.xyz / end.w - uEye;
    float far = length(dir);
    dir /= far;
    if (dir.y < 0.0) far = min(far, (${float(WATER)} - uEye.y) / dir.y); // the pool is not in that depth
    const float START = 1.2;
    float stride = max(min(far, 14.0) - START, 0.0) / float(STEPS);
    float jitter = fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715))));
    float moon = 0.0, lantern = 0.0;
    for (int i = 0; i < STEPS; i++) {
      vec3 p = uEye + dir * (START + stride * (float(i) + jitter));
      float drift = texture2D(uNoise, p.xz * 0.055 + vec2(p.y * 0.06 - uTime * 0.006, uTime * 0.004)).r;
      float mist = (0.3 + 0.9 * exp(-(p.y - ${float(WATER)}) * 0.8)) * smoothstep(0.22, 0.78, drift);
      float beam = inMoon(p, 0.07);
      if (beam > 0.0) moon += beam * mist * smoothstep(1.5, 6.0, distance(p, uEye)) * (1.0 - shadowTap(shadowPlace(p)));
      vec3 d = p - LANTERN;
      lantern += (0.35 + mist) / (0.12 + dot(d, d));
    }
    gl_FragColor = vec4((MOON_COLOUR * moon * 0.013 + LANTERN_COLOUR * lantern * 0.0013) * stride, 1.0);
  }
`;

// Bloom and mist, added up at a quarter size, so the picture only has to lay
// one small texture over itself.
const LIGHT_FRAGMENT = /* glsl */ `
  uniform sampler2D uBloom;
  uniform sampler2D uMist;
  uniform vec2 uTexel;
  uniform float uAmount;
  varying vec2 vNdc;
  void main() {
    vec2 uv = vNdc * 0.5 + 0.5;
    vec4 o = vec4(uTexel, -uTexel) * 0.5;
    vec3 mist = 0.25 * (texture2D(uMist, uv + o.xy).rgb + texture2D(uMist, uv + o.zy).rgb + texture2D(uMist, uv + o.xw).rgb + texture2D(uMist, uv + o.zw).rgb);
    vec3 light = 1.0 - exp(-(texture2D(uBloom, uv).rgb * 0.6 + mist) * uAmount);
    gl_FragColor = sRGBTransferOETF(vec4(light, 0.0));
  }
`;
const OVERLAY_FRAGMENT = /* glsl */ `
  uniform sampler2D uLight;
  varying vec2 vNdc;
  void main() {
    gl_FragColor = vec4(texture2D(uLight, vNdc * 0.5 + 0.5).rgb, 0.0);
  }
`;

const fullScreenQuad = (uniforms, fragmentShader, options) => {
  const quad = new Mesh(new PlaneGeometry(2, 2), new ShaderMaterial({ uniforms, vertexShader: QUAD_VERTEX, fragmentShader, depthFunc: AlwaysDepth, depthWrite: true, ...options }));
  quad.frustumCulled = false;
  return quad;
};
const FLAT = { depthTest: false, depthWrite: false }; // for passes that only make colour

const captureTarget = (w, h, samples = 0) => {
  const target = new WebGLRenderTarget(w, h, { type: HalfFloatType, depthTexture: new DepthTexture(w, h), samples });
  target.texture.minFilter = LinearFilter;
  target.texture.generateMipmaps = false;
  return target;
};

const screenTarget = (w, h) => new WebGLRenderTarget(w, h, { depthBuffer: false });

const smoothstep = (a, b, x) => {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
};

const createContext = (view, { blurred = false, mirrored = false } = {}) => ({
  view,
  target: null, // colour + depth, HDR
  blurTarget: null,
  sharp: null, // the same two, graded for the screen
  soft: null,
  blurred,
  mirrored, // seen from under the pool
  camera: new PerspectiveCamera(),
  viewProj: new Matrix4(),
  invViewProj: new Matrix4(),
  valid: false
});

const L = LAYER;
const mask = (...layers) => layers.reduce((m, layer) => m | (1 << layer), 0);
const underWater = (v) => v.setY(2 * WATER - v.y);

// Viewpoints each capture has to serve; the capture frustum is fitted to all of
// their footprints on the shelf plane.
const viewpointsFor = (view) =>
  view === "shelf"
    ? [
        { pose: "shelf", sway: [0, 0] },
        { pose: "shelf", sway: [1, 1] },
        { pose: "shelf", sway: [-1, -1] },
        { pose: "shelf", sway: [1, -1] },
        { pose: "shelf", sway: [-1, 1] },
        { pose: "shelf", zoom: 1.07 }
      ]
    : [
        { pose: "inspect" },
        { pose: "reading", singlePage: false },
        { pose: "reading", singlePage: false, zoom: 1.24 },
        { pose: "reading", singlePage: true, pageSide: "right", zoom: 1.24 },
        { pose: "reading", singlePage: true, pageSide: "left", zoom: 1.24 }
      ];

const scratch = {
  pose: { p: new Vector3(), t: new Vector3() },
  camera: new PerspectiveCamera(),
  v: new Vector3(),
  dir: new Vector3(),
  axis: new Vector3(),
  forward: new Vector3(),
  pointOnPlane: new Vector4(),
  m: new Matrix4(),
  inverse: new Matrix4(),
  lookup: new Matrix3(),
  corners: [
    [0, 0, new Vector3()],
    [1, 0, new Vector3()],
    [0, 1, new Vector3()]
  ]
};

// Fits an asymmetric frustum, seen from the first viewpoint, around everything
// the listed viewpoints can see of the shelf plane.
const fitCapture = (ctx, fov, aspect) => {
  const corners = [];
  // a tilted wave looks past the edge of the flat mirror's view; its lower half never reaches the pool
  const [low, edge] = ctx.mirrored ? [-0.15, OVERSCAN] : [-1, 1];
  viewpointsFor(ctx.view).forEach((view, index) => {
    cameraPose(view.pose, scratch.pose, view);
    const zoom = view.zoom ?? 1;
    const cam = scratch.camera;
    cam.fov = fov;
    cam.aspect = aspect;
    cam.near = CAPTURE_NEAR;
    cam.far = CAPTURE_FAR;
    cam.updateProjectionMatrix();
    cam.position.copy(scratch.pose.p).sub(scratch.pose.t).multiplyScalar(zoom).add(scratch.pose.t);
    if (view.sway) {
      cam.position.x += view.sway[0] * 0.3;
      cam.position.y += view.sway[1] * 0.18;
    }
    if (ctx.mirrored) {
      underWater(cam.position);
      underWater(scratch.pose.t);
    }
    cam.lookAt(scratch.pose.t);
    cam.updateMatrixWorld();
    if (index === 0) {
      ctx.camera.position.copy(cam.position);
      ctx.camera.quaternion.copy(cam.quaternion);
      ctx.camera.updateMatrixWorld();
    }
    [
      [-edge, low],
      [edge, low],
      [-edge, edge],
      [edge, edge]
    ].forEach(([x, y]) => {
      const v = scratch.v.set(x, y, 0.5).unproject(cam);
      const dir = scratch.dir.subVectors(v, cam.position);
      const t = (SHELF_PLANE_Z - cam.position.z) / Math.min(dir.z, -1e-4);
      corners.push(cam.position.clone().addScaledVector(dir, t));
    });
  });
  let minX = Infinity;
  let maxX = -Infinity;
  let minY = Infinity;
  let maxY = -Infinity;
  corners.forEach((p) => {
    const v = p.applyMatrix4(ctx.camera.matrixWorldInverse);
    const tx = v.x / -v.z;
    const ty = v.y / -v.z;
    minX = Math.min(minX, tx);
    maxX = Math.max(maxX, tx);
    minY = Math.min(minY, ty);
    maxY = Math.max(maxY, ty);
  });
  const padX = (maxX - minX) * 0.03;
  const padY = (maxY - minY) * 0.03;
  const near = CAPTURE_NEAR;
  const far = CAPTURE_FAR;
  const cam = ctx.camera;
  cam.near = near;
  cam.far = far;
  cam.projectionMatrix.makePerspective((minX - padX) * near, (maxX + padX) * near, (maxY + padY) * near, (minY - padY) * near, near, far);
  cam.projectionMatrixInverse.copy(cam.projectionMatrix).invert();
  return { spanX: maxX - minX + padX * 2, spanY: maxY - minY + padY * 2 };
};

const createTargets = () => {
  const colour = () => new WebGLRenderTarget(1, 1, { type: HalfFloatType, depthBuffer: false });
  const mirror = new WebGLRenderTarget(1, 1, { type: HalfFloatType, generateMipmaps: true, minFilter: LinearMipmapLinearFilter });
  return { mirror, moving: captureTarget(1, 1), glow: captureTarget(1, 1), bright: colour(), mist: colour(), light: screenTarget(1, 1) };
};

export function Effects() {
  const { gl, scene, camera, size, setDpr } = useThree();
  const settings = qualitySettings(useStore((s) => s.quality));
  const state = useRef({ frames: 0, needsCapture: true, baseDpr: maxDpr(), resizeTimer: 0, buffer: new Vector2(), held: { detail: null, size: null, at: new Vector3() } });

  const pipeline = useMemo(() => {
    const value = (v) => ({ value: v });
    const uInvViewProj = value(new Matrix4());
    // the captured room on a quad: for the screen, for the reflection, and only its depth for the glow
    const [backdrop, under, silhouette] = [
      [L.backdrop, {}],
      [L.under, { HDR: 1 }],
      [L.silhouette, { DEPTH_ONLY: 1 }]
    ].map(([layer, defines]) => {
      const quad = fullScreenQuad(
        {
          ...shadowUniforms,
          uSharp: value(null),
          uBlurred: value(null),
          uDepth: value(null),
          uLookup: value(new Matrix3()),
          uFrom: value(-1),
          uCaptureInv: value(new Matrix4()),
          uDepthRow: value(new Vector4()),
          uScaleRow: value(new Vector4()),
          uBlur: value(0),
          uDim: value(1),
          uShade: value(0),
          uEye: value(new Vector3())
        },
        BACKDROP_FRAGMENT,
        { vertexShader: BACKDROP_VERTEX, defines }
      );
      quad.renderOrder = -1000;
      quad.layers.set(layer);
      return quad;
    });
    // Depth alone first, so the lookups run once per pixel instead of once per layer of books.
    // Made before `flight`: three draws materials of one mesh in the order they were created.
    const solid = new ShaderMaterial({ side: DoubleSide, colorWrite: false, vertexShader: FLIGHT_VERTEX, fragmentShader: "void main() {}" });
    const flight = new ShaderMaterial({
      uniforms: {
        ...shadowUniforms,
        uShelf: value(null),
        uShelfDepth: value(null),
        uShelfViewProj: value(new Matrix4()),
        uShelfEye: value(new Vector3()),
        uNear: value(null),
        uNearDepth: value(null),
        uNearSoft: value(null),
        uNearViewProj: value(new Matrix4()),
        uNearEye: value(new Vector3()),
        uNearMix: value(0),
        uDim: value(1),
        uShade: value(0)
      },
      vertexShader: FLIGHT_VERTEX,
      fragmentShader: FLIGHT_FRAGMENT,
      side: DoubleSide
    });
    const smear = fullScreenQuad({ uColor: value(null), uDepth: value(null), uInvViewProj, uLastViewProj: value(new Matrix4()), uShutter: value(1) }, SMEAR_FRAGMENT);
    smear.renderOrder = -1000;
    smear.layers.set(L.smear);
    const sum = fullScreenQuad({ uBloom: value(null), uMist: value(null), uTexel: value(new Vector2()), uAmount: value(1) }, LIGHT_FRAGMENT, FLAT);
    const light = fullScreenQuad({ uLight: value(null) }, OVERLAY_FRAGMENT, {
      ...FLAT,
      transparent: true,
      blending: CustomBlending, // screen: light on light never burns out
      blendSrc: OneFactor,
      blendDst: OneMinusSrcColorFactor
    });
    light.renderOrder = 1000;
    light.layers.set(L.light);
    const develop = fullScreenQuad({ uColor: value(null), toneMappingExposure: value(gl.toneMappingExposure) }, DEVELOP_FRAGMENT, FLAT);
    const copy = fullScreenQuad({ uColor: value(null), uDepth: value(null), uBloom: value(null) }, COPY_FRAGMENT);
    const bright = fullScreenQuad({ uColor: value(null), uThreshold: value(1) }, BRIGHT_FRAGMENT, FLAT);
    const ink = createInk();
    const mist = fullScreenQuad(
      { ...shadowUniforms, uDepth: value(null), uNoise: ink.material.uniforms.uNoise, uInvViewProj: value(new Matrix4()), uEye: value(new Vector3()), uTime: value(0) },
      MIST_FRAGMENT,
      { ...FLAT, defines: { STEPS: settings.mist } }
    );
    const bloom = () => {
      const pass = new MipmapBlurPass();
      pass.levels = 6;
      pass.radius = 0.72;
      pass.initialize(gl, false, HalfFloatType);
      return pass;
    };
    return {
      uInvViewProj,
      backdrop,
      under,
      silhouette,
      solid,
      flight,
      smear,
      sum,
      light,
      develop,
      copy,
      bright,
      mist,
      ink,
      bloom: bloom(),
      captureBloom: bloom(),
      blur: new KawaseBlurPass({ kernelSize: KernelSize.HUGE, resolutionScale: 0.25 }),
      targets: createTargets(),
      diver: new PerspectiveCamera(), // looks up at the room from under the pool
      lastViewProj: new Matrix4(),
      viewProj: new Matrix4(),
      contexts: {
        shelf: createContext("shelf"),
        near: createContext("near", { blurred: true }),
        shelfUnder: createContext("shelf", { mirrored: true }),
        nearUnder: createContext("near", { mirrored: true })
      }
    };
  }, [gl]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    const quads = [pipeline.backdrop, pipeline.under, pipeline.silhouette, pipeline.smear, pipeline.light];
    scene.add(...quads);
    gl.shadowMap.autoUpdate = false; // once per frame, not once per pass
    return () => {
      scene.remove(...quads);
      Object.values(pipeline.contexts).forEach((ctx) => {
        [ctx.target, ctx.blurTarget, ctx.sharp, ctx.soft].forEach((target) => target?.dispose());
      });
      Object.values(pipeline.targets).forEach((target) => target.dispose());
      [pipeline.blur, pipeline.bloom, pipeline.captureBloom].forEach((pass) => pass.dispose());
    };
  }, [scene, pipeline, gl]);

  // a new viewport needs new captures; debounce so dragging a window edge is cheap
  useEffect(() => {
    const s = state.current;
    clearTimeout(s.resizeTimer);
    s.resizeTimer = setTimeout(() => {
      s.needsCapture = true;
    }, s.frames ? 250 : 0);
    return () => clearTimeout(s.resizeTimer);
  }, [size.width, size.height]);

  // adaptive resolution: sustained frame-time changes move the resting DPR
  // between 0.75 and the device maximum (textures are never rebuilt)
  useEffect(() => {
    const adjust = (factor) => () => {
      const s = state.current;
      s.baseDpr = Math.min(maxDpr(), Math.max(0.75, s.baseDpr * factor));
      setDpr(s.baseDpr);
    };
    const onDecline = adjust(0.85);
    const onIncline = adjust(1.12);
    window.addEventListener("chronicles:perf-decline", onDecline);
    window.addEventListener("chronicles:perf-incline", onIncline);
    return () => {
      window.removeEventListener("chronicles:perf-decline", onDecline);
      window.removeEventListener("chronicles:perf-incline", onIncline);
    };
  }, [setDpr]);

  const drawQuad = (quad, target) => {
    gl.setRenderTarget(target);
    gl.render(quad, pipeline.diver); // any camera that sees layer 0
  };
  const drawScene = (target, cam, layers) => {
    cam.layers.mask = layers;
    gl.setRenderTarget(target);
    gl.render(scene, cam);
  };

  const captureContext = (name) => {
    const ctx = pipeline.contexts[name];
    const captureDpr = Math.min(window.devicePixelRatio || 1, 1.5) * (ctx.mirrored ? settings.reflection : 1);
    const { spanX, spanY } = fitCapture(ctx, camera.fov, size.width / size.height);
    const pxPerTan = (size.height * captureDpr) / (2 * Math.tan((camera.fov * Math.PI) / 360));
    let w = spanX * pxPerTan;
    let h = spanY * pxPerTan;
    const limit = Math.min(gl.capabilities.maxTextureSize, 4096);
    const scale = Math.min(1, limit / w, limit / h, Math.sqrt(MAX_CAPTURE_PIXELS / (w * h)));
    w = Math.max(64, Math.round(w * scale));
    h = Math.max(64, Math.round(h * scale));

    if (!ctx.target || ctx.target.width !== w || ctx.target.height !== h) {
      [ctx.target, ctx.blurTarget, ctx.sharp, ctx.soft].forEach((target) => target?.dispose());
      ctx.target = captureTarget(w, h);
      if (!ctx.mirrored) ctx.sharp = screenTarget(w, h);
      if (ctx.blurred) {
        ctx.blurTarget = new WebGLRenderTarget(Math.round(w / 2), Math.round(h / 2), { type: HalfFloatType, depthBuffer: false });
        ctx.soft = screenTarget(Math.round(w / 2), Math.round(h / 2));
      }
    }

    // Multisampled for smooth edges, then copied out with its bloom, so the large
    // multisampled buffers can be freed straight away.
    const { copy, bright, captureBloom, blur, develop } = pipeline;
    const smooth = captureTarget(w, h, w * h > 4e6 ? 2 : 4);
    const floor = sceneParts.room.userData.own.uniforms.uFloor;
    floor.value = ctx.mirrored ? WATER : -100;
    drawScene(smooth, ctx.camera, mask(L.room));
    floor.value = -100;
    const small = new WebGLRenderTarget(Math.round(w / 4), Math.round(h / 4), { type: HalfFloatType, depthBuffer: false });
    bright.material.uniforms.uColor.value = smooth.texture;
    bright.material.uniforms.uThreshold.value = 0.9;
    drawQuad(bright, small);
    captureBloom.setSize(small.width, small.height);
    captureBloom.render(gl, small, null);
    copy.material.uniforms.uColor.value = smooth.texture;
    copy.material.uniforms.uDepth.value = smooth.depthTexture;
    copy.material.uniforms.uBloom.value = captureBloom.texture;
    drawQuad(copy, ctx.target);
    small.dispose();
    smooth.depthTexture.dispose();
    smooth.dispose();
    if (ctx.blurred) {
      blur.setSize(w, h);
      blur.render(gl, ctx.target, ctx.blurTarget);
    }
    [[ctx.target, ctx.sharp], [ctx.blurTarget, ctx.soft]].forEach(([from, to]) => {
      if (!to) return;
      develop.material.uniforms.uColor.value = from.texture;
      drawQuad(develop, to);
    });
    gl.setRenderTarget(null);

    ctx.viewProj.multiplyMatrices(ctx.camera.projectionMatrix, ctx.camera.matrixWorldInverse);
    ctx.invViewProj.copy(ctx.viewProj).invert();
    ctx.valid = true;
    if (ctx.mirrored) return;
    const u = pipeline.flight.uniforms;
    const prefix = name === "shelf" ? "uShelf" : "uNear";
    u[prefix].value = ctx.target.texture;
    u[`${prefix}Depth`].value = ctx.target.depthTexture;
    u[`${prefix}ViewProj`].value.copy(ctx.viewProj);
    u[`${prefix}Eye`].value.copy(ctx.camera.position);
    if (ctx.blurred) u.uNearSoft.value = ctx.blurTarget.texture;
  };

  // swaps the room between its real materials (captures) and the flight material
  const dressForFlight = (room, on) => {
    room.userData.own ??= room.material;
    if (on === Boolean(room.userData.inFlight)) return;
    room.userData.inFlight = on;
    if (!room.geometry.groups.length) [0, 1].forEach((i) => room.geometry.addGroup(0, Infinity, i));
    room.material = on ? [pipeline.solid, pipeline.flight] : room.userData.own;
  };

  // points a quad that stands in for the room at one capture, as seen by one camera
  const aim = (quad, ctx, cam, from, { blur = 0, dim = 1, shade = 0 } = {}) => {
    const { m, inverse, corners, lookup } = scratch;
    const u = quad.material.uniforms;
    m.multiplyMatrices(cam.projectionMatrix, cam.matrixWorldInverse);
    inverse.copy(m).invert();
    const rows = m.multiply(ctx.invViewProj).elements;
    u.uDepthRow.value.set(rows[2], rows[6], rows[10], rows[14]);
    u.uScaleRow.value.set(rows[3], rows[7], rows[11], rows[15]);
    u.uCaptureInv.value.copy(ctx.invViewProj);
    // where three points of the screen land in the capture, before the divide: that fixes the map
    corners.forEach(([x, y, out]) => {
      const at = scratch.v.set(x, y, 0.5).applyMatrix4(inverse);
      const dir = scratch.dir.subVectors(at, cam.position);
      const e = scratch.pointOnPlane.set(cam.position.x * dir.z + dir.x * (SHELF_PLANE_Z - cam.position.z), cam.position.y * dir.z + dir.y * (SHELF_PLANE_Z - cam.position.z), SHELF_PLANE_Z * dir.z, dir.z).applyMatrix4(ctx.viewProj);
      const depth = scratch.axis.copy(dir).dot(cam.getWorldDirection(scratch.forward)); // undo unproject's own divide
      out.set((e.x + e.w) / 2, (e.y + e.w) / 2, e.w).divideScalar(depth);
    });
    const [o, a, b] = corners.map((c) => c[2]);
    a.sub(o);
    b.sub(o);
    u.uLookup.value.copy(lookup.set(a.x, b.x, o.x, a.y, b.y, o.y, a.z, b.z, o.z));
    u.uFrom.value = from;
    u.uSharp.value = (ctx.sharp ?? ctx.target).texture;
    u.uBlurred.value = (ctx.soft ?? ctx.sharp ?? ctx.target).texture;
    u.uDepth.value = ctx.target.depthTexture;
    u.uBlur.value = ctx.blurred ? blur : 0;
    u.uDim.value = dim;
    u.uShade.value = shade;
    u.uEye.value.copy(ctx.camera.position);
  };

  // the lowest height on the screen where the library still meets the pool
  const shoreline = () => {
    const right = scratch.axis.setFromMatrixColumn(camera.matrixWorld, 0);
    const up = scratch.v.setFromMatrixColumn(camera.matrixWorld, 1);
    const ahead = camera.getWorldDirection(scratch.forward);
    const tall = Math.tan((camera.fov * Math.PI) / 360);
    const down = WATER - camera.position.y;
    const deep = SHORE - camera.position.z;
    const at = (x) => {
      const wide = x * tall * camera.aspect;
      return (deep * (ahead.y + wide * right.y) - down * (ahead.z + wide * right.z)) / ((down * up.z - deep * up.y) * tall);
    };
    return Math.min(1, Math.max(-1, Math.min(at(-1), at(1)) - 0.03));
  };

  const fitTargets = () => {
    const { x: w, y: h } = gl.getDrawingBufferSize(state.current.buffer);
    const { mirror, moving, glow, bright, mist, light } = pipeline.targets;
    if (moving.width === w && moving.height === h) return false;
    moving.setSize(w, h);
    mirror.setSize(Math.round(w * settings.reflection), Math.round(h * settings.reflection));
    [glow, bright, mist, light].forEach((t) => t.setSize(Math.round(w / 4), Math.round(h / 4)));
    pipeline.bloom.setSize(Math.round(w / 4), Math.round(h / 4));
    pipeline.sum.material.uniforms.uTexel.value.set(4 / w, 4 / h);
    return true;
  };

  const drawReflection = (near, shore) => {
    const { water } = sceneParts;
    const { targets, contexts, diver } = pipeline;
    diver.projectionMatrix.copy(camera.projectionMatrix);
    diver.projectionMatrix.elements[0] /= OVERSCAN;
    diver.projectionMatrix.elements[5] /= OVERSCAN;
    diver.projectionMatrixInverse.copy(diver.projectionMatrix).invert();
    underWater(diver.position.copy(camera.position));
    camera.getWorldDirection(scratch.dir);
    diver.lookAt(scratch.v.set(scratch.dir.x, -scratch.dir.y, scratch.dir.z).add(diver.position));
    diver.updateMatrixWorld();
    aim(pipeline.under, contexts[near ? "nearUnder" : "shelfUnder"], diver, Math.max(-1, -shore / OVERSCAN - 0.4), { dim: motion.room.dim });
    drawScene(targets.mirror, diver, mask(L.live, L.halo, L.under));
    water.uniforms.uMirror.value = targets.mirror.texture;
    water.uniforms.uMirrorViewProj.value.multiplyMatrices(diver.projectionMatrix, diver.matrixWorldInverse);
  };

  const drawLight = (ctx, shore, time, amount) => {
    const { targets, bright, bloom, mist, sum, light } = pipeline;
    aim(pipeline.silhouette, ctx, camera, shore);
    drawScene(targets.glow, camera, mask(L.live, L.silhouette));
    const b = bright.material.uniforms;
    b.uColor.value = targets.glow.texture;
    b.uThreshold.value = 0.45 + motion.lamp; // in the hand the cover itself must not glow
    drawQuad(bright, targets.bright);
    bloom.render(gl, targets.bright, null);
    const m = mist.material.uniforms;
    m.uDepth.value = targets.glow.depthTexture;
    m.uInvViewProj.value.copy(pipeline.uInvViewProj.value);
    m.uEye.value.copy(camera.position);
    m.uTime.value = time;
    drawQuad(mist, targets.mist);
    const s = sum.material.uniforms;
    s.uBloom.value = bloom.texture;
    s.uMist.value = targets.mist.texture;
    s.uAmount.value = amount;
    drawQuad(sum, targets.light);
    light.material.uniforms.uLight.value = targets.light.texture;
  };

  const drawFrame = (time, { inFlight, smeared, first }) => {
    const { room, water } = sceneParts;
    const { targets, contexts, viewProj, lastViewProj, smear } = pipeline;
    const r = motion.room;
    const b = motion.book;
    const near = r.flight === 1 ? motion.camera.s > 0.5 : r.context === "near";
    const ctx = contexts[near ? "near" : "shelf"];
    const shade = 0.72 * (b.fromShelf ? Math.min(1, b.s * 6) : 1); // in its slot the book shades nothing new
    const lit = 1 - motion.lamp * motion.lamp; // bloom and mist are gone by the time a page is read
    const all = fitTargets() || first; // a new size starts empty, so nothing may skip its turn
    camera.updateMatrixWorld();
    viewProj.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse);
    pipeline.uInvViewProj.value.copy(viewProj).invert();
    const shore = shoreline();
    water.uniforms.uDim.value = r.dim;
    water.uniforms.uBlur.value = r.context === "near" ? r.blur : 0;

    // the reflection and the light take turns: neither shows being a frame old
    const turn = state.current.frames % 2;
    gl.shadowMap.needsUpdate = all || inFlight || (turn === 1 && shade > 0); // unchanged while the book is in its slot
    if (all || turn) drawReflection(near, shore);
    readShadow();
    if (all || (!turn && lit > 0.01)) drawLight(ctx, shore, time, lit);

    let behind = L.backdrop;
    dressForFlight(room, inFlight);
    if (inFlight) {
      const u = pipeline.flight.uniforms;
      // the camera's own progress (0 = shelf, 1 = near) sets the blend
      u.uNearMix.value = smoothstep(0.15, 0.85, motion.camera.s);
      u.uDim.value = r.dim;
      u.uShade.value = shade;
      behind = L.room;
      if (smeared) {
        drawScene(targets.moving, camera, mask(L.room));
        const v = smear.material.uniforms;
        v.uColor.value = targets.moving.texture;
        v.uDepth.value = targets.moving.depthTexture;
        v.uLastViewProj.value.copy(lastViewProj);
        behind = L.smear;
      }
    } else aim(pipeline.backdrop, ctx, camera, shore, { blur: r.blur, dim: r.dim, shade });

    drawScene(null, camera, mask(L.live, L.front, L.halo, behind) | (lit > 0.01 ? mask(L.light) : 0));
    lastViewProj.copy(viewProj);
  };

  useFrame(({ clock }, delta) => {
    const s = state.current;
    s.frames += 1;
    const { room } = sceneParts;
    if (!room) return;

    // The library's shader takes a moment to build: let the driver do it in the
    // background, for the kind of target the captures use, while the pictures load.
    if (!s.compiling) {
      s.compiling = true;
      const like = new WebGLRenderTarget(1, 1, { type: HalfFloatType });
      gl.setRenderTarget(like);
      gl.compileAsync(room, camera, scene).then(() => {
        s.compiled = true;
        like.dispose();
      });
      gl.setRenderTarget(null);
    }

    if (s.needsCapture && s.compiled && room.userData.painted) {
      dressForFlight(room, false);
      Object.keys(pipeline.contexts).forEach(captureContext);
      s.needsCapture = false;
      if (!useStore.getState().sceneReady) {
        // every pass once, those of the flight too, so the first pull-out does not hitch
        drawFrame(0, { inFlight: true, smeared: true, first: true });
        setTimeout(() => useStore.setState({ sceneReady: true }), 60);
      }
    }
    if (!pipeline.contexts.nearUnder.valid) return;

    // Nothing moves behind an open project, so its last frame stays up and the panel gets the time.
    const { held } = s;
    const { detail, reducedMotion } = useStore.getState();
    if (motion.lift === 1 && held.detail === detail && held.size === size && held.at.distanceToSquared(camera.position) < 1e-8) return;
    held.detail = motion.lift === 1 ? detail : null;
    held.size = size;
    const speed = held.at.distanceTo(camera.position) / Math.max(delta, 1e-3);
    held.at.copy(camera.position);

    pipeline.smear.material.uniforms.uShutter.value = Math.min(1.4, 0.014 / Math.max(delta, 1e-3)); // the same streak at any frame rate
    drawFrame(clock.elapsedTime, { inFlight: motion.room.flight === 1, smeared: speed > 0.7 && !reducedMotion });
    if (motion.ink < 1) {
      const u = pipeline.ink.material.uniforms;
      const short = Math.min(size.width, size.height);
      u.uSize.value.set(size.width / short, size.height / short);
      u.uRing.value = (ensoSize(size.width, size.height) * 0.36) / short;
      u.uOpen.value = motion.ink;
      gl.autoClear = false;
      gl.render(pipeline.ink, camera);
      gl.autoClear = true;
    }
  }, 1);

  return null;
}
