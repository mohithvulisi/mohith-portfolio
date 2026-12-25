import { useEffect, useMemo, useRef } from "react";
import { useFrame, useThree } from "@react-three/fiber";
import { KawaseBlurPass, KernelSize } from "postprocessing";
import {
  AlwaysDepth,
  DepthTexture,
  DoubleSide,
  HalfFloatType,
  LinearFilter,
  Matrix4,
  Mesh,
  PerspectiveCamera,
  PlaneGeometry,
  ShaderMaterial,
  Vector3,
  WebGLRenderTarget
} from "three";
import { motion, useStore } from "../store/useStore";
import { cameraPose } from "./director";
import { createInk } from "./ink";
import { sceneParts } from "./registry";
import { ensoSize, maxDpr } from "../utils/device";

// The library never changes, so it is rendered once per viewpoint ("shelf"
// and "near") into a colour + depth texture. Every frame draws one capture
// on one full-screen quad, reprojected through the plane of the shelf so small
// camera moves (mouse sway, page pans, pinch) stay correct, and writes its
// depth so the live book and dust are still occluded properly. Only the book,
// its glow and the dust render for real. While the camera flies between
// viewpoints, both captures are projected onto the shelf's real geometry.
//
// Depth of field becomes a blurred copy of the near capture (a focus pull is a
// crossfade); bloom becomes a halo mesh; tone mapping runs in the renderer.

const SHELF_PLANE_Z = -0.75; // spines sit at ~-0.62, back panel at ~-2.2
const MAX_CAPTURE_PIXELS = 7.5e6;
const CAPTURE_NEAR = 0.05;
const CAPTURE_FAR = 80;

const BACKDROP_VERTEX = /* glsl */ `
  varying vec2 vNdc;
  void main() {
    vNdc = position.xy;
    gl_Position = vec4(position.xy, 1.0, 1.0);
  }
`;

const BACKDROP_FRAGMENT = /* glsl */ `
  uniform sampler2D uSharp;
  uniform sampler2D uBlurred;
  uniform sampler2D uDepth;
  uniform mat4 uInvViewProj;
  uniform mat4 uCaptureViewProj;
  uniform float uPlaneZ;
  uniform float uBlur;
  uniform float uDim;
  varying vec2 vNdc;

  void main() {
    // ray through this pixel, hit the shelf plane, look it up in the capture
    vec4 nearP = uInvViewProj * vec4(vNdc, -1.0, 1.0);
    vec4 farP = uInvViewProj * vec4(vNdc, 1.0, 1.0);
    nearP /= nearP.w;
    farP /= farP.w;
    vec3 dir = farP.xyz - nearP.xyz;
    float t = (uPlaneZ - nearP.z) / min(dir.z, -1e-4);
    vec4 clip = uCaptureViewProj * vec4(nearP.xyz + dir * t, 1.0);
    vec2 uv = clamp(clip.xy / clip.w * 0.5 + 0.5, 0.0005, 0.9995);
    vec3 color = vec3(0.0);
    if (uBlur < 1.0) color = texture2D(uSharp, uv).rgb;
    if (uBlur > 0.0) color = mix(color, texture2D(uBlurred, uv).rgb, uBlur);
    gl_FragColor = vec4(color * uDim, 1.0);
    gl_FragDepth = texture2D(uDepth, uv).r;
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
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
  uniform mat4 uNearViewProj;
  uniform vec3 uNearEye;
  uniform float uNearMix; // 0 = prefer the shelf capture, 1 = prefer the near one
  uniform float uDim;
  varying vec3 vWorld;
  varying vec3 vFacing;

  // rgb: captured colour, a: how surely this very surface is what was captured
  vec4 look(mat4 viewProj, vec3 eye, sampler2D colorMap, sampler2D depthMap) {
    vec4 clip = viewProj * vec4(vWorld, 1.0);
    vec2 uv = clip.xy / clip.w * 0.5 + 0.5;
    vec2 border = smoothstep(vec2(0.0), vec2(0.04), uv) * smoothstep(vec2(0.0), vec2(0.04), 1.0 - uv);
    uv = clamp(uv, 0.0005, 0.9995);
    float captured = NEAR * FAR / (FAR - texture2D(depthMap, uv).r * (FAR - NEAR)); // depth buffer to distance
    // a surface turned away from the capture would pick up what is in front of it, like a cover its own spine
    float facing = smoothstep(0.0, 0.1, dot(normalize(vFacing) * (gl_FrontFacing ? 1.0 : -1.0), normalize(eye - vWorld)));
    return vec4(texture2D(colorMap, uv).rgb, border.x * border.y * facing * (1.0 - smoothstep(0.03, 0.09, clip.w - captured)));
  }

  void main() {
    vec4 shelf = look(uShelfViewProj, uShelfEye, uShelf, uShelfDepth);
    vec4 near = look(uNearViewProj, uNearEye, uNear, uNearDepth);
    // never quite zero, so a surface only one of them saw is still drawn from that one
    shelf.a *= max(1.0 - uNearMix, 0.002);
    near.a *= max(uNearMix, 0.002);
    // surfaces neither capture saw are deep between the books: shadow
    float unseen = 0.0001;
    vec3 color = (shelf.rgb * shelf.a + near.rgb * near.a + vec3(0.008, 0.005, 0.003) * unseen) / (shelf.a + near.a + unseen);
    gl_FragColor = vec4(color * uDim, 1.0);
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
  }
`;

const COPY_FRAGMENT = /* glsl */ `
  uniform sampler2D uColor;
  uniform sampler2D uDepth;
  varying vec2 vNdc;
  void main() {
    vec2 uv = vNdc * 0.5 + 0.5;
    gl_FragColor = texture2D(uColor, uv);
    gl_FragDepth = texture2D(uDepth, uv).r;
  }
`;

const fullScreenQuad = (uniforms, fragmentShader) => {
  const quad = new Mesh(new PlaneGeometry(2, 2), new ShaderMaterial({ uniforms, vertexShader: BACKDROP_VERTEX, fragmentShader, depthFunc: AlwaysDepth, depthWrite: true }));
  quad.frustumCulled = false;
  return quad;
};

const captureTarget = (w, h, samples = 0) => {
  const target = new WebGLRenderTarget(w, h, { type: HalfFloatType, depthTexture: new DepthTexture(w, h), samples });
  target.texture.minFilter = LinearFilter;
  target.texture.generateMipmaps = false;
  return target;
};

const smoothstep = (a, b, x) => {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
};

const createContext = (blurred) => ({
  target: null,
  blurTarget: null,
  blurred,
  camera: new PerspectiveCamera(),
  viewProj: new Matrix4(),
  valid: false
});

// Viewpoints each capture has to serve; the capture frustum is fitted to all of
// their footprints on the shelf plane.
const viewpointsFor = (context) =>
  context === "shelf"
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

const scratch = { pose: { p: new Vector3(), t: new Vector3() }, camera: new PerspectiveCamera(), v: new Vector3(), dir: new Vector3() };

// Fits an asymmetric frustum, seen from the first viewpoint, around everything
// the listed viewpoints can see of the shelf plane.
const fitCapture = (context, fov, aspect, ctx) => {
  const corners = [];
  viewpointsFor(context).forEach((view, index) => {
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
    cam.lookAt(scratch.pose.t);
    cam.updateMatrixWorld();
    if (index === 0) {
      ctx.camera.position.copy(cam.position);
      ctx.camera.quaternion.copy(cam.quaternion);
      ctx.camera.updateMatrixWorld();
    }
    [
      [-1, -1],
      [1, -1],
      [-1, 1],
      [1, 1]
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

export function Effects() {
  const { gl, scene, camera, size, setDpr } = useThree();
  const state = useRef({ frames: 0, needsCapture: true, baseDpr: maxDpr(), resizeTimer: 0, held: { detail: null, size: null, at: new Vector3() } });

  const pipeline = useMemo(() => {
    const uniforms = {
      uSharp: { value: null },
      uBlurred: { value: null },
      uDepth: { value: null },
      uInvViewProj: { value: new Matrix4() },
      uCaptureViewProj: { value: new Matrix4() },
      uPlaneZ: { value: SHELF_PLANE_Z },
      uBlur: { value: 0 },
      uDim: { value: 1 }
    };
    const backdrop = fullScreenQuad(uniforms, BACKDROP_FRAGMENT);
    backdrop.renderOrder = -1000;
    backdrop.visible = false;
    // Depth alone first, so the lookups run once per pixel instead of once per layer of books.
    // Made before `flight`: three draws materials of one mesh in the order they were created.
    const solid = new ShaderMaterial({ side: DoubleSide, colorWrite: false, vertexShader: FLIGHT_VERTEX, fragmentShader: "void main() {}" });
    const flight = new ShaderMaterial({
      uniforms: {
        uShelf: { value: null },
        uShelfDepth: { value: null },
        uShelfViewProj: { value: new Matrix4() },
        uShelfEye: { value: new Vector3() },
        uNear: { value: null },
        uNearDepth: { value: null },
        uNearViewProj: { value: new Matrix4() },
        uNearEye: { value: new Vector3() },
        uNearMix: { value: 0 },
        uDim: { value: 1 }
      },
      vertexShader: FLIGHT_VERTEX,
      fragmentShader: FLIGHT_FRAGMENT,
      side: DoubleSide
    });
    const copy = fullScreenQuad({ uColor: { value: null }, uDepth: { value: null } }, COPY_FRAGMENT);
    const blur = new KawaseBlurPass({ kernelSize: KernelSize.HUGE, resolutionScale: 0.25 });
    return { uniforms, backdrop, solid, flight, copy, blur, ink: createInk(), contexts: { shelf: createContext(false), near: createContext(true) } };
  }, []);

  useEffect(() => {
    scene.add(pipeline.backdrop);
    return () => {
      scene.remove(pipeline.backdrop);
      Object.values(pipeline.contexts).forEach((ctx) => {
        ctx.target?.dispose();
        ctx.blurTarget?.dispose();
      });
      pipeline.blur.dispose();
    };
  }, [scene, pipeline]);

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

  const captureContext = (name) => {
    const ctx = pipeline.contexts[name];
    const captureDpr = Math.min(window.devicePixelRatio || 1, 1.5);
    const aspect = size.width / size.height;
    const { spanX, spanY } = fitCapture(name, camera.fov, aspect, ctx);
    const pxPerTan = (size.height * captureDpr) / (2 * Math.tan((camera.fov * Math.PI) / 360));
    let w = spanX * pxPerTan;
    let h = spanY * pxPerTan;
    const limit = Math.min(gl.capabilities.maxTextureSize, 4096);
    const scale = Math.min(1, limit / w, limit / h, Math.sqrt(MAX_CAPTURE_PIXELS / (w * h)));
    w = Math.max(64, Math.round(w * scale));
    h = Math.max(64, Math.round(h * scale));

    if (!ctx.target || ctx.target.width !== w || ctx.target.height !== h) {
      ctx.target?.dispose();
      ctx.target = captureTarget(w, h);
      if (ctx.blurred) {
        ctx.blurTarget?.dispose();
        ctx.blurTarget = new WebGLRenderTarget(Math.round(w / 2), Math.round(h / 2), { type: HalfFloatType, depthBuffer: false });
      }
    }

    const { room, hero, dust, halo } = sceneParts;
    const visibility = [room?.visible, hero?.visible, dust?.visible, halo?.visible];
    if (room) room.visible = true;
    if (hero) hero.visible = false;
    if (dust) dust.visible = false;
    if (halo) halo.visible = false;
    pipeline.backdrop.visible = false;

    // Multisampled for smooth edges, then copied out so the large multisampled
    // buffers can be freed straight away.
    const smooth = captureTarget(w, h, w * h > 4e6 ? 2 : 4);
    gl.setRenderTarget(smooth);
    gl.clear();
    gl.render(scene, ctx.camera);
    pipeline.copy.material.uniforms.uColor.value = smooth.texture;
    pipeline.copy.material.uniforms.uDepth.value = smooth.depthTexture;
    gl.setRenderTarget(ctx.target);
    gl.render(pipeline.copy, ctx.camera);
    smooth.depthTexture.dispose();
    smooth.dispose();
    if (ctx.blurred) {
      pipeline.blur.setSize(w, h);
      pipeline.blur.render(gl, ctx.target, ctx.blurTarget);
    }
    gl.setRenderTarget(null);

    [room, hero, dust, halo].forEach((part, i) => {
      if (part) part.visible = visibility[i];
    });
    ctx.viewProj.multiplyMatrices(ctx.camera.projectionMatrix, ctx.camera.matrixWorldInverse);
    const u = pipeline.flight.uniforms;
    const prefix = name === "shelf" ? "uShelf" : "uNear";
    u[prefix].value = ctx.target.texture;
    u[`${prefix}Depth`].value = ctx.target.depthTexture;
    u[`${prefix}ViewProj`].value.copy(ctx.viewProj);
    u[`${prefix}Eye`].value.copy(ctx.camera.position);
    ctx.valid = true;
  };

  // swaps the room between its real materials (captures) and the flight material
  const dressForFlight = (room, on) => {
    if (on === Boolean(room.userData.inFlight)) return;
    room.userData.inFlight = on;
    room.userData.own ??= room.material;
    if (!room.geometry.groups.length) [0, 1].forEach((i) => room.geometry.addGroup(0, Infinity, i));
    room.material = on ? [pipeline.solid, pipeline.flight] : room.userData.own;
  };

  useFrame(() => {
    const s = state.current;
    s.frames += 1;
    const { room } = sceneParts;
    if (!room) return gl.render(scene, camera);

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
      captureContext("shelf");
      captureContext("near");
      s.needsCapture = false;
      if (!useStore.getState().sceneReady) {
        dressForFlight(room, true); // the flight shader too, so the first pull-out does not hitch
        gl.compile(scene, camera);
        dressForFlight(room, false);
        setTimeout(() => useStore.setState({ sceneReady: true }), 60);
      }
    }

    // Nothing moves behind an open project, so its last frame stays up and the panel gets the time.
    const { held } = s;
    const { detail } = useStore.getState();
    if (motion.lift === 1 && held.detail === detail && held.size === size && held.at.distanceToSquared(camera.position) < 1e-8) return;
    held.detail = motion.lift === 1 ? detail : null;
    held.size = size;
    held.at.copy(camera.position);

    const r = motion.room;
    const ctx = pipeline.contexts[r.context];
    const inFlight = r.flight === 1 && ctx.valid;
    dressForFlight(room, inFlight);
    room.visible = inFlight;
    pipeline.backdrop.visible = !inFlight && ctx.valid;
    if (inFlight) {
      const u = pipeline.flight.uniforms;
      // the camera's own progress (0 = shelf, 1 = near) sets the blend
      u.uNearMix.value = smoothstep(0.15, 0.85, motion.camera.s);
      u.uDim.value = r.dim;
    } else if (ctx.valid) {
      const u = pipeline.uniforms;
      camera.updateMatrixWorld();
      u.uInvViewProj.value.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse).invert();
      u.uCaptureViewProj.value.copy(ctx.viewProj);
      u.uSharp.value = ctx.target.texture;
      u.uDepth.value = ctx.target.depthTexture;
      u.uBlurred.value = ctx.blurred ? ctx.blurTarget.texture : ctx.target.texture;
      u.uBlur.value = ctx.blurred ? r.blur : 0;
      u.uDim.value = r.dim;
    }
    gl.render(scene, camera);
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
