import { CanvasTexture, Color, DoubleSide, MeshLambertMaterial, PlaneGeometry, RepeatWrapping, Vector2, Vector4 } from "three";
import curlVertex from "../shaders/pageCurl.vert.glsl?raw";
import curlFragment from "../shaders/pageCurl.frag.glsl?raw";
import { makeCanvas, PAPER, seeded } from "../textures/pageRenderer";
import { heightToNormal } from "../textures/proceduralArt";
import { BOOK } from "./metrics";

export const createLeafGeometry = () => {
  const geometry = new PlaneGeometry(BOOK.pageW, BOOK.pageH, 72, 6);
  geometry.translate(-BOOK.pageW / 2, 0, 0);
  return geometry;
};

const HIGHLIGHT = new Color("#d4ae58");
const BARE_PAPER = new Color(PAPER);
export const GUTTER_BULGE = 0.24;

let paperGrain = null;
const createPaperGrain = () => {
  const size = 256;
  const canvas = makeCanvas(size, size);
  const ctx = canvas.getContext("2d", { willReadFrequently: true });
  const rand = seeded(311);
  ctx.fillStyle = "#808080";
  ctx.fillRect(0, 0, size, size);
  for (let i = 0; i < 8000; i += 1) {
    ctx.fillStyle = `rgba(${rand() > 0.5 ? "255,255,255" : "0,0,0"},${0.03 + rand() * 0.05})`;
    ctx.fillRect(rand() * size, rand() * size, 1, 1);
  }
  ctx.lineCap = "round";
  for (let i = 0; i < 360; i += 1) {
    const x = rand() * size;
    const y = rand() * size;
    const a = rand() * Math.PI;
    const len = 4 + rand() * 13;
    ctx.strokeStyle = `rgba(${rand() > 0.4 ? "255,255,255" : "0,0,0"},${0.07 + rand() * 0.08})`;
    ctx.lineWidth = 0.6 + rand() * 0.7;
    [-size, 0, size].forEach((ox) =>
      [-size, 0, size].forEach((oy) => {
        ctx.beginPath();
        ctx.moveTo(x + ox, y + oy);
        ctx.lineTo(x + ox + Math.cos(a) * len, y + oy + Math.sin(a) * len);
        ctx.stroke();
      })
    );
  }
  const texture = new CanvasTexture(heightToNormal(canvas, 1.25));
  texture.wrapS = RepeatWrapping;
  texture.wrapT = RepeatWrapping;
  texture.repeat.set(4, 6);
  return texture;
};

export const createPageMaterial = (blank, { bulge = GUTTER_BULGE } = {}) => {
  paperGrain ??= createPaperGrain();
  const uniforms = {
    uProgress: { value: 0 },
    uBend: { value: 0 },
    uRadius: { value: 0.32 },
    uCurlStart: { value: BOOK.pageW * 0.18 },
    uWidth: { value: BOOK.pageW },
    uHeight: { value: BOOK.pageH },
    uTwist: { value: 0.16 },
    uPivotZ: { value: 0 },
    uBulge: { value: bulge },
    uBackMap: { value: blank },
    uHighlightFront: { value: new Vector4(0, 0, 0, 0) },
    uHighlightBack: { value: new Vector4(0, 0, 0, 0) },
    uHighlightColor: { value: HIGHLIGHT },
    uHighlightAmount: { value: 0 },
    uTurnShadow: { value: new Vector4(0, 0, 0, 0.08) },
    uRestSide: { value: 0 },
    uInked: { value: new Vector2(1, 1) },
    uPaper: { value: BARE_PAPER },
    uLiftedFront: { value: new Vector4(0, 0, 0, 0) },
    uLiftedBack: { value: new Vector4(0, 0, 0, 0) },
    uLift: { value: 0 }
  };
  const material = new MeshLambertMaterial({
    map: blank,
    side: DoubleSide,
    normalMap: paperGrain,
    normalScale: new Vector2(0.18, 0.18),
    toneMapped: false // the pages keep the exact colours they were printed in
  });
  material.userData.uniforms = uniforms;
  material.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, uniforms);
    shader.vertexShader = shader.vertexShader
      .replace("#include <common>", `#include <common>\n${curlVertex}`)
      .replace(
        "#include <beginnormal_vertex>",
        `vec3 curledPosition;
         vec3 curledNormal;
         pageCurl(position, curledPosition, curledNormal);
         vec3 objectNormal = curledNormal;`
      )
      .replace("#include <begin_vertex>", "vec3 transformed = curledPosition;");
    shader.fragmentShader = shader.fragmentShader
      .replace("#include <common>", `#include <common>\n${curlFragment}`)
      .replace(
        "#include <map_fragment>",
        `#ifdef USE_MAP
           vec4 frontTexel = texture2D( map, vMapUv );
           vec2 backUv = vec2( 1.0 - vMapUv.x, vMapUv.y );
           vec4 backTexel = texture2D( uBackMap, backUv );
           if ( uInked.x < 1.0 ) frontTexel.rgb = inkIn( frontTexel.rgb, texture2D( map, vMapUv, 3.5 ).rgb, vMapUv, uInked.x );
           if ( uInked.y < 1.0 ) backTexel.rgb = inkIn( backTexel.rgb, texture2D( uBackMap, backUv, 3.5 ).rgb, backUv, uInked.y );
           frontTexel.rgb = liftOff( frontTexel.rgb, vec2( vMapUv.x, 1.0 - vMapUv.y ), uLiftedFront );
           backTexel.rgb = liftOff( backTexel.rgb, vec2( backUv.x, 1.0 - backUv.y ), uLiftedBack );
           vec3 reverseInk = gl_FrontFacing ? backTexel.rgb : frontTexel.rgb;
           diffuseColor *= gl_FrontFacing ? frontTexel : backTexel;
           // subtle reverse-page ink show-through without muddying typography
           diffuseColor.rgb *= 1.0 - ( 1.0 - dot( reverseInk, vec3( 0.299, 0.587, 0.114 ) ) ) * 0.022;
         #endif
         float gutterShade = mix( 0.64, 1.0, smoothstep( 0.0, 0.17, vLeafU ) );
         float foreEdge = mix( 0.91, 1.0, smoothstep( 1.0, 0.97, vLeafU ) );
         diffuseColor.rgb *= gutterShade * foreEdge * ( 1.0 - turnShadow() );`
      )
      .replace(
        "#include <emissivemap_fragment>",
        `#include <emissivemap_fragment>
         #ifdef USE_MAP
           vec2 frontPage = vec2( vMapUv.x, 1.0 - vMapUv.y );
           vec2 backPage = vec2( 1.0 - vMapUv.x, 1.0 - vMapUv.y );
           float glow = gl_FrontFacing ? highlightMask( frontPage, uHighlightFront ) : highlightMask( backPage, uHighlightBack );
           totalEmissiveRadiance += uHighlightColor * glow * uHighlightAmount;
         #endif`
      );
  };
  material.customProgramCacheKey = () => "manga-page-curl-v5";
  return material;
};

export const Leaf = ({ geometry, material, position }) => (
  <mesh geometry={geometry} material={material} position={position} frustumCulled={false} />
);
