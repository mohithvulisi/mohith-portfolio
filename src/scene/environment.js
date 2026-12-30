// The room around the reader, drawn once into a cube map. It lights the book
// (image-based lighting) and is what the library's glossy surfaces mirror.

import { BackSide, Color, CubeCamera, DoubleSide, HalfFloatType, LinearMipmapLinearFilter, Mesh, MeshBasicMaterial, PlaneGeometry, Scene, ShaderMaterial, SphereGeometry, WebGLCubeRenderTarget } from "three";
import { LANTERN, MOON } from "./library/lights";

const NIGHT = /* glsl */ `
  varying vec3 vDir;
  void main() {
    vec3 d = normalize(vDir);
    vec3 sky = mix(vec3(0.05, 0.075, 0.13), vec3(0.012, 0.02, 0.045), smoothstep(0.0, 0.8, d.y));
    vec3 pool = vec3(0.004, 0.006, 0.01);
    vec3 colour = mix(pool, sky, smoothstep(-0.06, 0.05, d.y));
    colour += vec3(0.16, 0.075, 0.025) * exp(-abs(d.y - 0.02) * 9.0) * smoothstep(0.2, -0.9, d.x); // lamplight along the left wall
    gl_FragColor = vec4(colour, 1.0);
  }
`;

const WINDOW = /* glsl */ `
  uniform vec3 uColour;
  varying vec2 vUv;
  void main() {
    vec2 c = abs(fract(vUv * vec2(2.0, 3.0)) - 0.5);
    vec2 bars = 1.0 - smoothstep(0.42, 0.46, c);
    float cloud = 0.7 + 0.3 * sin(vUv.x * 5.0 + sin(vUv.y * 7.0) * 1.4);
    gl_FragColor = vec4(uColour * bars.x * bars.y * cloud, 1.0);
  }
`;

export const createEnvironment = (gl, size) => {
  const scene = new Scene();
  scene.add(
    new Mesh(
      new SphereGeometry(20, 32, 24),
      new ShaderMaterial({ side: BackSide, vertexShader: "varying vec3 vDir; void main() { vDir = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }", fragmentShader: NIGHT })
    )
  );
  const panel = (material, position, w, h) => {
    const mesh = new Mesh(new PlaneGeometry(w, h), material);
    mesh.position.set(...position);
    mesh.lookAt(0, 0, 0);
    scene.add(mesh);
  };
  const glow = (r, g, b) => new MeshBasicMaterial({ color: new Color(r, g, b), side: DoubleSide, toneMapped: false });
  panel(
    new ShaderMaterial({
      uniforms: { uColour: { value: new Color(...MOON.colour).multiplyScalar(1.5) } },
      vertexShader: "varying vec2 vUv; void main() { vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }",
      fragmentShader: WINDOW,
      side: DoubleSide
    }),
    MOON.direction.map((x) => x * 9),
    4.4,
    5.6
  );
  panel(glow(...LANTERN.colour.map((x) => x * 0.35)), [-6, 0.4, 1.4], 1.6, 2.4);
  panel(glow(2.2, 2.0, 1.75), [0, 5, 4], 8, 2);
  // in front of the cover, so its gold foil has something bright to mirror
  panel(glow(0.95, 0.88, 0.76), [-4, 0, 8], 14, 7);
  panel(glow(4, 3.7, 3.2), [-3, 3.2, 7.8], 12, 0.9);

  const target = new WebGLCubeRenderTarget(size, { type: HalfFloatType, generateMipmaps: true, minFilter: LinearMipmapLinearFilter });
  new CubeCamera(0.1, 50, target).update(gl, scene);
  scene.traverse((o) => {
    o.geometry?.dispose();
    o.material?.dispose();
  });
  return target;
};
