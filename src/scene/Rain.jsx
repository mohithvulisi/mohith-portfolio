import { useMemo } from "react";
import { useFrame } from "@react-three/fiber";
import { AdditiveBlending, DoubleSide, InstancedBufferAttribute, InstancedBufferGeometry, PlaneGeometry, ShaderMaterial } from "three";
import { motion, useStore } from "../store/useStore";
import { qualitySettings } from "../utils/device";
import { seeded } from "../textures/pageRenderer";
import { LANTERN_GLSL, MOON_GLSL } from "./library/lights";
import { RAIN_GLSL } from "./rainfall";
import { LAYER } from "./registry";

// One quad per drop, instanced: a streak while it falls, its splash once it lands.
const VERTEX = /* glsl */ `
  ${RAIN_GLSL}
  ${MOON_GLSL}
  ${LANTERN_GLSL}
  uniform float uTime;
  uniform float uPixel; // size of a pixel at a distance of 1
  attribute vec2 aSeed;
  varying vec2 vAt;
  varying vec3 vColour;
  varying float vSplash; // 0 = falling, above that its age, 0..1
  void main() {
    float age;
    vec3 p = rainLanding(aSeed, uTime, age);
    vAt = uv;
    vSplash = 0.0;
    vec3 place;
    float strength;
    if (age < 0.0) {
      vec3 centre = p + RAIN_SPEED * age;
      float far = length(cameraPosition - centre);
      vec3 along = normalize(RAIN_SPEED);
      vec3 side = normalize(cross(along, cameraPosition - centre));
      float width = max(0.006, far * uPixel * 0.9);
      place = centre + side * position.x * width - along * (position.y + 0.5) * mix(0.35, 0.7, aSeed.y);
      place.y = max(place.y, WATER);
      strength = 0.006 / width * smoothstep(0.6, 2.4, far); // drops at the lens would be bars
      p = centre;
    } else {
      vSplash = age / 0.24;
      float size = vSplash < 1.0 ? mix(0.05, 0.1, aSeed.y) : 0.0;
      vec3 side = normalize(vec3(cameraPosition.z - p.z, 0.0, p.x - cameraPosition.x));
      place = p + (side * position.x * 1.6 + vec3(0.0, position.y + 0.5, 0.0)) * size;
      strength = 0.8 * (1.0 - vSplash);
    }
    vec3 toLantern = LANTERN - p;
    vec3 light = MOON_COLOUR * (0.11 + 0.5 * inMoon(p, 0.12)) + LANTERN_COLOUR * 0.12 / (0.6 + dot(toLantern, toLantern));
    vColour = light * strength;
    gl_Position = projectionMatrix * viewMatrix * vec4(place, 1.0);
  }
`;

const FRAGMENT = /* glsl */ `
  uniform float uAmount;
  varying vec2 vAt;
  varying vec3 vColour;
  varying float vSplash;
  void main() {
    float a;
    if (vSplash == 0.0) {
      a = (1.0 - abs(vAt.x * 2.0 - 1.0)) * smoothstep(0.0, 0.7, vAt.y) * smoothstep(1.0, 0.94, vAt.y);
    } else {
      // the pool throws up a thin jet, with one bead at its tip
      float tip = 0.8 * vSplash * (1.0 - vSplash) * 4.0;
      float x = (vAt.x - 0.5) * 1.6;
      a = exp(-x * x * mix(180.0, 60.0, vAt.y)) * smoothstep(tip, tip * 0.4, vAt.y) * 0.7;
      vec2 bead = vec2(x, vAt.y - tip);
      a += exp(-dot(bead, bead) * 220.0);
    }
    gl_FragColor = vec4(vColour * a * uAmount, 1.0);
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
  }
`;

export const seeds = (count, seed) => {
  const rand = seeded(seed);
  return Float32Array.from({ length: count * 2 }, rand);
};

export function Rain() {
  const count = qualitySettings(useStore((s) => s.quality)).rain;
  const { geometry, material } = useMemo(() => {
    const g = new InstancedBufferGeometry().copy(new PlaneGeometry(1, 1));
    g.instanceCount = count;
    g.setAttribute("aSeed", new InstancedBufferAttribute(seeds(count, 41), 2));
    return {
      geometry: g,
      material: new ShaderMaterial({
        uniforms: { uTime: { value: 0 }, uPixel: { value: 0.001 }, uAmount: { value: 1 } },
        vertexShader: VERTEX,
        fragmentShader: FRAGMENT,
        side: DoubleSide,
        transparent: true,
        depthWrite: false,
        blending: AdditiveBlending
      })
    };
  }, [count]);

  useFrame(({ clock, camera, size, gl }) => {
    const u = material.uniforms;
    u.uTime.value = clock.elapsedTime;
    u.uPixel.value = (2 * Math.tan((camera.fov * Math.PI) / 360)) / (size.height * gl.getPixelRatio());
    u.uAmount.value = 1 - motion.lamp; // it must not rain on the pages
  });
  const still = useStore((s) => s.reducedMotion);
  return <mesh geometry={geometry} material={material} layers={LAYER.front} renderOrder={20} frustumCulled={false} visible={!still} raycast={() => null} />;
}
