import { DataTexture, LinearFilter, Mesh, PlaneGeometry, RepeatWrapping, RGBAFormat, ShaderMaterial, Vector2 } from "three";

// The opening: paper over the whole view, with ink bleeding out of the loading
// circle. The ink is the dark of the library, which clears behind the front.

const NOISE = 256;

// Tileable fractal noise: r = broad blots, g = paper fibre.
export const noiseTexture = () => {
  const fractal = (cells, octaves) => {
    const out = new Float32Array(NOISE * NOISE);
    let weight = 0.5;
    for (let o = 0; o < octaves; o += 1) {
      const n = cells << o;
      const grid = Float32Array.from({ length: n * n }, Math.random);
      for (let y = 0; y < NOISE; y += 1) {
        const gy = (y / NOISE) * n;
        const y0 = Math.floor(gy);
        const v = (gy - y0) ** 2 * (3 - 2 * (gy - y0));
        const row = y0 * n;
        const below = ((y0 + 1) % n) * n;
        for (let x = 0; x < NOISE; x += 1) {
          const gx = (x / NOISE) * n;
          const x0 = Math.floor(gx);
          const u = (gx - x0) ** 2 * (3 - 2 * (gx - x0));
          const x1 = (x0 + 1) % n;
          const top = grid[row + x0] + (grid[row + x1] - grid[row + x0]) * u;
          const low = grid[below + x0] + (grid[below + x1] - grid[below + x0]) * u;
          out[y * NOISE + x] += (top + (low - top) * v) * weight;
        }
      }
      weight /= 2;
    }
    return out;
  };
  const broad = fractal(4, 5);
  const fibre = fractal(16, 4);
  const data = new Uint8Array(NOISE * NOISE * 4);
  broad.forEach((value, i) => data.set([value * 255, fibre[i] * 255, 0, 255], i * 4));
  const texture = new DataTexture(data, NOISE, NOISE, RGBAFormat);
  texture.wrapS = RepeatWrapping;
  texture.wrapT = RepeatWrapping;
  texture.magFilter = LinearFilter;
  texture.minFilter = LinearFilter;
  texture.needsUpdate = true;
  return texture;
};

const VERTEX = /* glsl */ `
  varying vec2 vNdc;
  void main() {
    vNdc = position.xy;
    gl_Position = vec4(position.xy, 0.0, 1.0);
  }
`;

const FRAGMENT = /* glsl */ `
  uniform sampler2D uNoise;
  uniform vec2 uSize; // view size in units of its shorter side
  uniform float uRing; // radius of the loading circle, same units
  uniform float uOpen; // 0 = paper, 1 = library
  varying vec2 vNdc;

  void main() {
    vec2 p = vNdc * 0.5 * uSize;
    float r = length(p);
    float blot = texture2D(uNoise, p * 0.45 + 0.13).r - 0.48;
    vec2 q = mat2(0.8, 0.6, -0.6, 0.8) * p + blot * 0.35; // turned and warped, or the noise grid shows
    float fibre = texture2D(uNoise, q * 0.9 + 0.37).g - 0.47;
    float grit = texture2D(uNoise, q * 3.1).g - 0.47;

    // distance behind the ink's edge, which travels both ways from the circle
    float travel = uOpen * (length(uSize) * 0.5 + 1.0);
    float rough = min(1.0, 0.2 + travel * 2.0);
    float edge = rough * (blot * 0.5 + fibre * 0.16 + grit * 0.05);
    float depth = min(uRing - 0.05 + travel - r, r - uRing - 0.05 + travel * 1.4) + edge;

    float ink = smoothstep(0.0, 0.008, depth);
    float wash = smoothstep(-0.12, 0.01, depth + fibre * 0.08 + grit * 0.03) * min(1.0, travel * 8.0);
    float clear = smoothstep(0.12, 0.62, depth + blot * 0.4);

    vec3 paper = mix(vec3(0.949, 0.929, 0.886), vec3(0.52, 0.48, 0.43), wash * wash * 0.6);
    gl_FragColor = vec4(mix(paper, vec3(0.039, 0.031, 0.027), ink), 1.0 - ink * clear);
  }
`;

export const createInk = () => {
  const mesh = new Mesh(
    new PlaneGeometry(2, 2),
    new ShaderMaterial({
      uniforms: { uNoise: { value: noiseTexture() }, uSize: { value: new Vector2(1, 1) }, uRing: { value: 0.15 }, uOpen: { value: 0 } },
      vertexShader: VERTEX,
      fragmentShader: FRAGMENT,
      transparent: true,
      depthTest: false,
      depthWrite: false
    })
  );
  mesh.frustumCulled = false;
  return mesh;
};
