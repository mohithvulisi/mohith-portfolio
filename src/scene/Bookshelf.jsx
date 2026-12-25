import { useEffect, useMemo, useRef } from "react";
import { useFrame, useThree } from "@react-three/fiber";
import { AdditiveBlending, BufferAttribute, BufferGeometry, CanvasTexture, Vector3 } from "three";
import { motion, useStore } from "../store/useStore";
import { qualitySettings } from "../utils/device";
import { getImage, seeded } from "../textures/pageRenderer";
import { renderDustSprite } from "../textures/proceduralArt";
import { LIBRARY_LIGHT } from "../textures/TextureManager";
import { createLibrary } from "./library/geometry";
import { SUN } from "./library/lights";
import { createLibraryMaterial, paintLibrary } from "./library/material";
import { renderSpineSheet } from "./library/spines";
import { sceneParts } from "./registry";

const DUST_VERTEX = `
  uniform float uTime;
  uniform float uSize;
  attribute float aSeed;
  varying float vAlpha;
  void main() {
    vec3 p = position;
    float t = uTime * (0.035 + aSeed * 0.045);
    p.x += sin(t * 6.2831 + aSeed * 40.0) * 0.16;
    p.y += mod(-t * 0.55 + aSeed * 8.0, 1.0) * 0.55 - 0.28;
    p.z += cos(t * 4.5 + aSeed * 23.0) * 0.12;
    vec4 mv = modelViewMatrix * vec4(p, 1.0);
    gl_Position = projectionMatrix * mv;
    gl_PointSize = uSize * (0.35 + aSeed * 0.85) / -mv.z;
    vAlpha = 0.3 + 0.7 * fract(aSeed * 13.7);
  }
`;

const DUST_FRAGMENT = `
  uniform sampler2D uSprite;
  uniform float uOpacity;
  varying float vAlpha;
  void main() {
    vec4 s = texture2D(uSprite, gl_PointCoord);
    float a = s.a * vAlpha * uOpacity;
    gl_FragColor = vec4(s.rgb * a, a);
  }
`;

// Motes drifting in the sunbeam
const Dust = ({ count }) => {
  const { geometry, uniforms } = useMemo(() => {
    const rand = seeded(99);
    const positions = new Float32Array(count * 3);
    const seeds = new Float32Array(count);
    const [direction, right, up, centre] = [SUN.direction, SUN.right, SUN.up, SUN.centre].map((v) => new Vector3(...v));
    for (let i = 0; i < count; i += 1) {
      const p = centre
        .clone()
        .addScaledVector(right, (rand() * 2 - 1) * SUN.half[0])
        .addScaledVector(up, (rand() * 2 - 1) * SUN.half[1])
        .addScaledVector(direction, 0.2 + rand() * 6);
      positions.set([p.x, p.y, p.z], i * 3);
      seeds[i] = rand();
    }
    const g = new BufferGeometry();
    g.setAttribute("position", new BufferAttribute(positions, 3));
    g.setAttribute("aSeed", new BufferAttribute(seeds, 1));
    const sprite = new CanvasTexture(renderDustSprite());
    return {
      geometry: g,
      uniforms: { uTime: { value: 0 }, uSize: { value: 30 }, uSprite: { value: sprite }, uOpacity: { value: 0.42 } }
    };
  }, [count]);

  useFrame((state) => {
    uniforms.uTime.value = state.clock.elapsedTime;
    // Fade motes smoothly while reading so crisp washi pages stay clean
    uniforms.uOpacity.value = 0.42 * (1 - 0.76 * motion.lamp);
  });

  const points = useRef();
  useEffect(() => {
    sceneParts.dust = points.current;
    return () => {
      sceneParts.dust = null;
    };
  }, []);

  return (
    <points ref={points} geometry={geometry} frustumCulled={false}>
      <shaderMaterial
        uniforms={uniforms}
        vertexShader={DUST_VERTEX}
        fragmentShader={DUST_FRAGMENT}
        transparent
        depthWrite={false}
        blending={AdditiveBlending}
      />
    </points>
  );
};

export function Bookshelf() {
  const { gl } = useThree();
  const ready = useStore((s) => s.ready);
  const quality = useStore((s) => s.quality);
  const room = useRef();
  const library = useMemo(createLibrary, []); // modelled while the fonts and pictures are still loading
  const material = useMemo(createLibraryMaterial, []);

  useEffect(() => {
    sceneParts.room = room.current;
    return () => {
      sceneParts.room = null;
    };
  }, []);

  useEffect(() => {
    if (!ready) return;
    paintLibrary(material, getImage(LIBRARY_LIGHT), renderSpineSheet(library.books, library.sheet, 2560), gl.capabilities.getMaxAnisotropy());
    room.current.userData.painted = true; // now it can be captured
  }, [ready, material, library, gl]);

  return (
    <group>
      <mesh ref={room} geometry={library.geometry} material={material} />
      <Dust count={qualitySettings(quality).dust} />
    </group>
  );
}
