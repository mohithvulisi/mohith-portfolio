import { useEffect, useMemo } from "react";
import { useFrame, useThree } from "@react-three/fiber";
import { AdditiveBlending, BufferAttribute, BufferGeometry, GLSL3, HalfFloatType, Matrix3, Matrix4, Mesh, NearestFilter, NoBlending, PlaneGeometry, ShaderMaterial, Vector3, WebGLRenderTarget } from "three";
import { motion, useStore } from "../store/useStore";
import { qualitySettings } from "../utils/device";
import { seeded } from "../textures/pageRenderer";
import { BOOK, WATER } from "./metrics";
import { float } from "./library/lights";

// Embers that rise off the glowing book. Position and speed live in two textures
// and are moved by a shader, so the CPU never sees them; the pointer stirs them.

const MOVE = /* glsl */ `
  layout(location = 0) out vec4 outPlace; // xyz, seconds left
  layout(location = 1) out vec4 outSpeed; // xyz, seconds it was given
  uniform sampler2D uPlace;
  uniform sampler2D uSpeed;
  uniform float uTime;
  uniform float uDelta;
  uniform float uGlow; // how strongly the book glows, 0 = nothing new rises
  uniform vec3 uBook;
  uniform mat3 uTurn; // the book's own axes
  uniform vec3 uFinger;
  uniform vec3 uFlick; // how fast it moves
  in vec2 vUv;

  vec3 hash(vec3 p) {
    p = fract(p * vec3(0.1031, 0.1030, 0.0973));
    p += dot(p, p.yxz + 33.33);
    return fract((p.xxy + p.yxx) * p.zyx);
  }
  // the curl of a field of sines: it swirls and never bunches up
  vec3 swirl(vec3 p) {
    return vec3(cos(p.y * 1.7 + p.z) - sin(p.z * 1.3 - p.x), cos(p.z * 1.9 + p.x) - sin(p.x * 1.5 - p.y), cos(p.x * 1.6 + p.y) - sin(p.y * 1.4 - p.z));
  }

  void main() {
    vec4 place = texture(uPlace, vUv);
    vec4 speed = texture(uSpeed, vUv);
    if (place.w > 0.0) {
      vec3 wind = swirl(place.xyz * 1.7 + uTime * 0.23) * 0.2 + swirl(place.xyz * 4.3 - uTime * 0.4) * 0.07 + vec3(-0.03, 0.17, 0.05);
      vec3 d = place.xyz - uFinger;
      wind += uFlick * 0.9 * exp(-dot(d, d) * 5.0);
      speed.xyz += (wind - speed.xyz) * min(1.0, uDelta * 1.9);
      place.xyz += speed.xyz * uDelta;
      place.w -= uDelta;
      if (place.y < ${float(WATER + 0.02)}) place.w = 0.0; // it went out in the pool
    } else {
      vec3 r = hash(vec3(vUv * 913.0, fract(uTime) * 517.0));
      place.w = 0.0;
      if (r.x < uGlow * uDelta * 0.055) {
        vec3 q = hash(vec3(vUv * 331.0, fract(uTime * 0.7) * 811.0));
        // along the edges of the spine, a hair in front of it
        vec3 local = vec3(${float(BOOK.coverW / 2 + 0.03)}, (q.x - 0.5) * ${float(BOOK.coverH)}, (q.y > 0.5 ? 0.5 : -0.5) * ${float(BOOK.totalT)});
        speed.w = mix(2.2, 5.5, q.z * q.z);
        place = vec4(uBook + uTurn * local, speed.w);
        speed.xyz = uTurn * vec3(0.3, 0.0, sign(local.z) * 0.45) * (0.4 + q.y);
      }
    }
    outPlace = place;
    outSpeed = speed;
  }
`;

const VERTEX = /* glsl */ `
  uniform sampler2D uPlace;
  uniform sampler2D uSpeed;
  uniform float uSize;
  attribute vec2 aTexel;
  varying vec3 vColour;
  void main() {
    vec4 place = texture2D(uPlace, aTexel);
    float given = max(texture2D(uSpeed, aTexel).w, 0.1);
    float left = place.w / given; // 1 = just born, 0 = out
    float seed = fract(aTexel.x * 57.0 + aTexel.y * 131.0);
    vec4 mv = viewMatrix * vec4(place.xyz, 1.0);
    gl_Position = place.w > 0.0 ? projectionMatrix * mv : vec4(9.0, 9.0, 9.0, 1.0);
    gl_PointSize = max(1.5, uSize * mix(0.55, 1.5, seed * seed) * (0.45 + 0.55 * left) / -mv.z);
    float flicker = 0.75 + 0.25 * sin(place.w * mix(9.0, 21.0, seed));
    vec3 hot = vec3(0.7, 2.0, 1.1), green = vec3(0.12, 1.5, 0.75), gold = vec3(1.7, 0.95, 0.24);
    vec3 body = mix(green, gold, step(0.72, seed));
    vColour = mix(body, hot, smoothstep(0.8, 1.0, left)) * smoothstep(0.0, 0.35, left) * flicker;
  }
`;
const FRAGMENT = /* glsl */ `
  uniform float uAmount;
  varying vec3 vColour;
  void main() {
    vec2 q = gl_PointCoord * 2.0 - 1.0;
    float d = dot(q, q);
    float a = exp(-d * 9.0) * 1.5 + exp(-d * 2.6) * 0.16 * (1.0 - smoothstep(0.7, 1.0, d));
    gl_FragColor = vec4(vColour * a * uAmount, 1.0);
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
  }
`;

export function Sparks() {
  const { gl, camera } = useThree();
  const width = qualitySettings(useStore((s) => s.quality)).sparks;
  const sim = useMemo(() => {
    const target = () => new WebGLRenderTarget(width, width, { count: 2, type: HalfFloatType, depthBuffer: false, minFilter: NearestFilter, magFilter: NearestFilter });
    const move = new Mesh(
      new PlaneGeometry(2, 2),
      new ShaderMaterial({
        glslVersion: GLSL3,
        uniforms: {
          uPlace: { value: null },
          uSpeed: { value: null },
          uTime: { value: 0 },
          uDelta: { value: 0 },
          uGlow: { value: 0 },
          uBook: { value: new Vector3() },
          uTurn: { value: new Matrix3() },
          uFinger: { value: new Vector3(0, -50, 0) },
          uFlick: { value: new Vector3() }
        },
        vertexShader: "out vec2 vUv; void main() { vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }",
        fragmentShader: MOVE,
        blending: NoBlending,
        depthTest: false,
        depthWrite: false
      })
    );
    move.frustumCulled = false;
    const texels = new Float32Array(width * width * 2);
    for (let i = 0; i < width * width; i += 1) texels.set([((i % width) + 0.5) / width, (Math.floor(i / width) + 0.5) / width], i * 2);
    // shuffled, so a texel's neighbour in the texture is not its neighbour in the air
    const rand = seeded(8);
    for (let i = width * width - 1; i > 0; i -= 1) {
      const j = Math.floor(rand() * (i + 1));
      [0, 1].forEach((k) => ([texels[i * 2 + k], texels[j * 2 + k]] = [texels[j * 2 + k], texels[i * 2 + k]]));
    }
    const geometry = new BufferGeometry();
    geometry.setAttribute("position", new BufferAttribute(new Float32Array(width * width * 3), 3));
    geometry.setAttribute("aTexel", new BufferAttribute(texels, 2));
    const material = new ShaderMaterial({
      uniforms: { uPlace: { value: null }, uSpeed: { value: null }, uSize: { value: 1 }, uAmount: { value: 1 } },
      vertexShader: VERTEX,
      fragmentShader: FRAGMENT,
      transparent: true,
      depthWrite: false,
      blending: AdditiveBlending
    });
    return { now: target(), next: target(), move, geometry, material, ray: new Vector3(), finger: new Vector3(), turn: new Matrix4(), idle: 0 };
  }, [width]);

  useEffect(() => {
    const targets = [sim.now, sim.next];
    targets.forEach((t) => {
      gl.setRenderTarget(t);
      gl.clear();
    });
    gl.setRenderTarget(null);
    return () => targets.forEach((t) => t.dispose());
  }, [sim, gl]);

  useFrame(({ pointer, clock, size }, delta) => {
    if (motion.lift === 1) return;
    const { reducedMotion } = useStore.getState();
    const u = sim.move.material.uniforms;
    const step = Math.min(delta, 0.05);
    const { position, quaternion } = motion.book.current;
    const glow = reducedMotion ? 0 : motion.glow * (1 - motion.lamp) + motion.hoverSlide * 0.6 * (1 - motion.lamp);
    sim.idle = glow > 0.01 ? 0 : sim.idle + step;
    sim.material.visible = sim.idle < 6; // the last one is out by then
    if (!sim.material.visible) return;

    // the pointer, on the plane just in front of the shelf
    sim.ray.set(pointer.x, pointer.y, 0.5).unproject(camera).sub(camera.position);
    sim.finger.copy(camera.position).addScaledVector(sim.ray, (-0.3 - camera.position.z) / Math.min(sim.ray.z, -1e-3));
    u.uFlick.value.subVectors(sim.finger, u.uFinger.value).divideScalar(Math.max(step, 1e-3)).clampLength(0, 5);
    u.uFinger.value.copy(sim.finger);
    u.uTime.value = clock.elapsedTime;
    u.uDelta.value = step;
    u.uGlow.value = glow;
    u.uBook.value.copy(position);
    u.uTurn.value.setFromMatrix4(sim.turn.makeRotationFromQuaternion(quaternion));
    u.uPlace.value = sim.now.textures[0];
    u.uSpeed.value = sim.now.textures[1];
    gl.setRenderTarget(sim.next);
    gl.render(sim.move, camera);
    gl.setRenderTarget(null);
    [sim.now, sim.next] = [sim.next, sim.now];
    const d = sim.material.uniforms;
    d.uPlace.value = sim.now.textures[0];
    d.uSpeed.value = sim.now.textures[1];
    d.uAmount.value = 1 - motion.lamp; // none over an open page
    d.uSize.value = 0.03 * ((size.height * gl.getPixelRatio()) / (2 * Math.tan((camera.fov * Math.PI) / 360)));
  });

  return <points geometry={sim.geometry} material={sim.material} frustumCulled={false} renderOrder={12} raycast={() => null} />;
}
