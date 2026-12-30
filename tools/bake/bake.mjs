// Bakes public/assets/library-light.webp from the library's own geometry.
//   node tools/bake/bake.mjs [samples = 100]
// Needs gcc and ffmpeg. Run it again after any change to src/scene/library/
// geometry.js or lights.js, or shadows will fall where things used to be.

import { execFileSync } from "node:child_process";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { createServer } from "vite";

const here = dirname(fileURLToPath(import.meta.url));
const root = join(here, "../..");
const samples = process.argv[2] ?? "100";

// vite resolves the app's own imports, so the baker sees exactly what the site draws
const vite = await createServer({ root, configFile: false, appType: "custom", server: { middlewareMode: true, hmr: false, ws: false }, optimizeDeps: { noDiscovery: true } });
const { createLibrary, LIGHTMAP_SIZE, LIGHTMAP_WHITE, ALBEDO } = await vite.ssrLoadModule("/src/scene/library/geometry.js");
const { MOON, AREA_LIGHTS, AMBIENT } = await vite.ssrLoadModule("/src/scene/library/lights.js");
const { geometry } = createLibrary();
await vite.close();

const { position, normal, aTint, aSurface, aLight } = geometry.attributes;
const albedo = new Float32Array(position.count * 3);
for (let i = 0; i < position.count; i += 1) {
  for (let k = 0; k < 3; k += 1) albedo[i * 3 + k] = aTint.array[i * 3 + k] * ALBEDO[aSurface.array[i * 2]][k];
}
const floats = (...values) => new Float32Array(values.flat());
const moon = floats(MOON.direction, MOON.right, MOON.up, MOON.centre, MOON.half, MOON.panes, MOON.bar, MOON.blur, MOON.colour);
const areas = floats(...AREA_LIGHTS.map((l) => [l.position, l.normal, l.u, l.v, l.colour].flat()));
const parts = [new Uint32Array([position.count, geometry.index.count / 3, LIGHTMAP_SIZE, AREA_LIGHTS.length]), moon, floats(AMBIENT.above, AMBIENT.below), areas, position.array, normal.array, albedo, aLight.array, geometry.index.array];

const work = mkdtempSync(join(tmpdir(), "bake-"));
const run = (command, ...args) => execFileSync(command, args, { stdio: "inherit" });
try {
  writeFileSync(join(work, "scene.bin"), Buffer.concat(parts.map((a) => Buffer.from(a.buffer, a.byteOffset, a.byteLength))));
  run("gcc", "-O3", "-march=native", "-ffast-math", "-fopenmp", join(here, "bake.c"), "-o", join(work, "bake"), "-lm");
  run(join(work, "bake"), join(work, "scene.bin"), join(work, "light.ppm"), samples, String(LIGHTMAP_WHITE));
  run("ffmpeg", "-loglevel", "error", "-y", "-i", join(work, "light.ppm"), "-c:v", "libwebp", "-quality", "82", "-preset", "picture", join(root, "public/assets/library-light.webp"));
} finally {
  rmSync(work, { recursive: true });
}
