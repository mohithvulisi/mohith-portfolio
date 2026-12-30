import { useEffect, useMemo, useRef } from "react";
import { useFrame } from "@react-three/fiber";
import { CanvasTexture, Color, DoubleSide, MathUtils, MeshStandardMaterial, Object3D, PlaneGeometry, SRGBColorSpace } from "three";
import { motion, useStore } from "../store/useStore";
import { makeCanvas, seeded } from "../textures/pageRenderer";
import { heightToNormal } from "../textures/proceduralArt";
import { qualitySettings } from "../utils/device";
import { WATER } from "./metrics";

// Maple leaves: a flat card cut out by its alpha map, with the veins in a normal
// map, instanced. Most lie on the pool; a few are still coming down.

const LOBES = [[-128, 0.42], [-84, 0.72], [-42, 0.93], [0, 1], [42, 0.93], [84, 0.72], [128, 0.42]];
const SIZE = 256;

const renderLeaf = () => {
  const [colour, alpha, height] = [0, 0, 0].map(() => makeCanvas(SIZE, SIZE));
  const origin = [SIZE / 2, SIZE * 0.6];
  const at = (degrees, r) => {
    const a = MathUtils.degToRad(degrees - 90);
    return [origin[0] + Math.cos(a) * r * SIZE * 0.54, origin[1] + Math.sin(a) * r * SIZE * 0.54];
  };
  const outline = (ctx) => {
    ctx.beginPath();
    ctx.moveTo(...at(180, 0.1));
    LOBES.forEach(([a, r], i) => {
      // a slender, toothed lobe: out along one side, back along the other
      const teeth = [0.42, 0.56, 0.7, 0.84];
      const width = (f) => 15 * Math.sin(Math.min(1, (1 - f) * 1.7) * 1.5) * (0.9 / (f + 0.35));
      const side = (s) => teeth.map((f) => [at(a + s * width(f), r * f), at(a + s * width(f) * 0.72, r * (f + 0.035))]);
      side(-1).forEach(([tip, notch]) => {
        ctx.lineTo(...tip);
        ctx.lineTo(...notch);
      });
      ctx.lineTo(...at(a, r));
      side(1).reverse().forEach(([tip, notch]) => {
        ctx.lineTo(...notch);
        ctx.lineTo(...tip);
      });
      const next = LOBES[i + 1];
      if (next) ctx.lineTo(...at((a + next[0]) / 2, 0.26));
    });
    ctx.closePath();
  };
  const stem = (ctx, style, width) => {
    ctx.strokeStyle = style;
    ctx.lineWidth = width;
    ctx.lineCap = "round";
    ctx.beginPath();
    ctx.moveTo(...origin);
    ctx.quadraticCurveTo(SIZE * 0.5, SIZE * 0.8, SIZE * 0.56, SIZE * 0.97);
    ctx.stroke();
  };
  const veins = (ctx, style, scale) => {
    ctx.strokeStyle = style;
    LOBES.forEach(([a, r]) => {
      ctx.lineWidth = 3 * scale;
      ctx.beginPath();
      ctx.moveTo(...origin);
      ctx.lineTo(...at(a, r * 0.95));
      ctx.stroke();
      ctx.lineWidth = 1.3 * scale;
      [0.42, 0.58, 0.74].forEach((f) =>
        [-1, 1].forEach((s) => {
          ctx.beginPath();
          ctx.moveTo(...at(a, r * f));
          ctx.lineTo(...at(a + s * 9, r * (f + 0.13)));
          ctx.stroke();
        })
      );
    });
  };

  const a = alpha.getContext("2d");
  a.fillStyle = "#000";
  a.fillRect(0, 0, SIZE, SIZE);
  a.fillStyle = "#fff";
  outline(a);
  a.fill();
  stem(a, "#fff", 5);

  const c = colour.getContext("2d");
  const wash = c.createRadialGradient(...origin, 6, ...origin, SIZE * 0.56);
  wash.addColorStop(0, "#d8702a");
  wash.addColorStop(0.35, "#c33a1e");
  wash.addColorStop(1, "#7d1414");
  c.fillStyle = wash;
  c.fillRect(0, 0, SIZE, SIZE);
  veins(c, "rgba(246,170,92,0.5)", 0.8);
  stem(c, "#5a1a12", 5);

  const h = height.getContext("2d");
  h.fillStyle = "#808080";
  h.fillRect(0, 0, SIZE, SIZE);
  h.filter = "blur(1.5px)";
  veins(h, "#e8e8e8", 1.5);
  return { colour, alpha, height };
};

const createLeaf = () => {
  const { colour, alpha, height } = renderLeaf();
  const map = new CanvasTexture(colour);
  map.colorSpace = SRGBColorSpace;
  const geometry = new PlaneGeometry(1, 1, 6, 6);
  const { position } = geometry.attributes;
  for (let i = 0; i < position.count; i += 1) {
    const [x, y] = [position.getX(i), position.getY(i)];
    position.setZ(i, x * x * 0.55 - (y - 0.1) ** 2 * 0.3); // cupped, with the tips turned down
  }
  geometry.computeVertexNormals();
  return {
    geometry,
    material: new MeshStandardMaterial({
      map,
      alphaMap: new CanvasTexture(alpha),
      alphaTest: 0.5,
      normalMap: new CanvasTexture(heightToNormal(height, 2.4)),
      roughness: 0.38, // wet
      side: DoubleSide
    })
  };
};

const FALL_TIME = 11;
const dummy = new Object3D();

export function Maple() {
  const count = qualitySettings(useStore((s) => s.quality)).leaves;
  const mesh = useRef();
  const { geometry, material } = useMemo(createLeaf, []);
  const leaves = useMemo(() => {
    const rand = seeded(1031);
    return Array.from({ length: count }, (_, i) => ({
      falling: i % 5 === 0,
      x: -4.6 + rand() * 11,
      z: -0.25 + rand() ** 1.2 * 3.6,
      size: 0.16 + rand() * 0.13,
      turn: rand() * Math.PI * 2,
      phase: rand(),
      sway: 0.3 + rand() * 0.5
    }));
  }, [count]);

  useEffect(() => {
    const rand = seeded(12);
    leaves.forEach((_, i) => mesh.current.setColorAt(i, new Color().setHSL(0.02 + rand() * 0.05, 0.25 + rand() * 0.3, 0.62 + rand() * 0.25)));
    mesh.current.instanceColor.needsUpdate = true;
  }, [leaves]);

  useFrame(({ clock }) => {
    if (motion.lift === 1) return;
    const still = useStore.getState().reducedMotion;
    const time = still ? 0 : clock.elapsedTime;
    const airborne = still ? 0 : 1 - MathUtils.smoothstep(motion.lamp, 0.45, 0.9); // none across an open page
    leaves.forEach((leaf, i) => {
      const { x, z, size, turn, phase, sway } = leaf;
      if (leaf.falling) {
        const t = (time / FALL_TIME + phase) % 1;
        const swing = Math.sin(t * 19 + phase * 9) * sway;
        dummy.position.set(x - t * 1.6 + swing * 0.5, WATER + (1 - t) * 6, z + Math.cos(t * 13) * 0.2);
        dummy.rotation.set(-1.2 + swing * 1.1, turn + t * 7, swing * 0.9);
        dummy.scale.setScalar(size * airborne * MathUtils.smoothstep(1 - t, 0, 0.03));
      } else {
        const drift = Math.sin(time * 0.05 + phase * 20) * 0.35;
        dummy.position.set(x + drift, WATER + 0.012 + Math.sin(time * 1.3 + phase * 30) * 0.004, z + Math.cos(time * 0.04 + phase * 11) * 0.12);
        dummy.rotation.set(-Math.PI / 2 + Math.sin(time * 1.1 + phase * 8) * 0.05, 0, turn + drift * 0.8);
        dummy.scale.setScalar(size);
      }
      dummy.updateMatrix();
      mesh.current.setMatrixAt(i, dummy.matrix);
    });
    mesh.current.instanceMatrix.needsUpdate = true;
  });

  return <instancedMesh key={count} ref={mesh} args={[geometry, material, count]} frustumCulled={false} castShadow receiveShadow raycast={() => null} />;
}
