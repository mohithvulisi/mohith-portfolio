import { useEffect, useMemo, useRef } from "react";
import { useFrame, useThree } from "@react-three/fiber";
import {
  AdditiveBlending,
  BoxGeometry,
  CanvasTexture,
  Color,
  CylinderGeometry,
  DoubleSide,
  Euler,
  FrontSide,
  LinearFilter,
  LinearMipmapLinearFilter,
  Matrix4,
  MeshLambertMaterial,
  MeshPhysicalMaterial,
  MeshStandardMaterial,
  PlaneGeometry,
  Plane,
  Quaternion,
  Ray,
  ShaderMaterial,
  SRGBColorSpace,
  Vector2,
  Vector3,
  Vector4,
  VideoTexture
} from "three";
import { RoundedBoxGeometry } from "three/examples/jsm/geometries/RoundedBoxGeometry.js";
import { book, hitElements, motion, PHASE, useStore } from "../store/useStore";
import { leafBackPage, leafFrontPage } from "../content/layout";
import { portfolio } from "../content/portfolio";
import { BOOK } from "./metrics";
import { createLeafGeometry, createPageMaterial, GUTTER_BULGE, Leaf } from "./Leaf";
import { activateHit, attachTextures, beginDrag, cardOf, director, dragTo, endDrag, isInking, isTurning, peel, settlePeel, SHELF_SLIDE } from "./director";
import { LAYER } from "./registry";
import { TextureManager } from "../textures/TextureManager";
import { COVER_WINDOW, renderBackCoverArt, renderCoverArt, renderSpineArt } from "../textures/proceduralArt";
import { pageTextureHeight, qualitySettings } from "../utils/device";
import { sfx } from "../audio/sfx";

const GLOW = new Color(0.14, 0.96, 0.56);
const W = BOOK.pageW;
const H = BOOK.pageH;
const LEAF_T = BOOK.blockT / Math.max(book.leafCount, 1);

const ITEM_T = [BOOK.coverT, ...Array.from({ length: book.leafCount }, () => LEAF_T), BOOK.coverT];
const BOTTOM_LEFT = ITEM_T.map((_, j) => ITEM_T.slice(j + 1).reduce((a, b) => a + b, 0));
const BOTTOM_RIGHT = ITEM_T.map((_, j) => ITEM_T.slice(0, j).reduce((a, b) => a + b, 0));

const hingeCentre = (j, p) => {
  const left = BOTTOM_LEFT[j] + ITEM_T[j] / 2;
  const right = BOTTOM_RIGHT[j] + ITEM_T[j] / 2;
  const top = Math.max(left, right) + 0.004;
  return p < 0.5 ? left + (top - left) * p * 2 : top + (right - top) * (p * 2 - 1);
};

const smoothstep = (a, b, x) => {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
};

const textureFrom = (canvas, srgb) => {
  const texture = new CanvasTexture(canvas);
  if (srgb) texture.colorSpace = SRGBColorSpace;
  texture.anisotropy = 16;
  texture.generateMipmaps = true;
  texture.minFilter = LinearMipmapLinearFilter;
  texture.magFilter = LinearFilter;
  texture.needsUpdate = true;
  return texture;
};

// R = spot varnish (clearcoat), G = roughness, B = metalness.
// Warm metallic glint sweeps cleanly across the gold foil mask without tinting it green.
const physicalFrom = (art, glint) => {
  const orm = textureFrom(art.orm, false);
  const material = new MeshPhysicalMaterial({
    map: textureFrom(art.color, true),
    normalMap: textureFrom(art.normal, false),
    roughnessMap: orm,
    metalnessMap: orm,
    clearcoatMap: orm,
    emissiveMap: textureFrom(art.emissive, true),
    roughness: 1,
    metalness: 1,
    envMapIntensity: 2.8,
    clearcoat: 1,
    clearcoatRoughness: 0.14,
    emissive: GLOW,
    emissiveIntensity: 0,
    toneMapped: false
  });
  material.onBeforeCompile = (shader) => {
    shader.uniforms.uGlint = glint;
    shader.fragmentShader = shader.fragmentShader
      .replace("#include <common>", "#include <common>\nuniform float uGlint;")
      .replace(
        "#include <emissivemap_fragment>",
        `#include <emissivemap_fragment>
         #ifdef USE_EMISSIVEMAP
           float foil = texture2D( emissiveMap, vEmissiveMapUv ).r;
           float sweep = ( vEmissiveMapUv.x * 0.55 + ( 1.0 - vEmissiveMapUv.y ) ) * 0.66;
           float band = 1.0 - smoothstep( 0.0, 0.085, abs( sweep - uGlint ) );
           totalEmissiveRadiance += vec3( 1.0, 0.85, 0.52 ) * foil * band * 2.2;
         #endif`
      );
  };
  material.customProgramCacheKey = () => "foil-cover-v2";
  return material;
};

const HALO_VERTEX = /* glsl */ `
  varying vec2 vUv;
  void main() {
    vUv = uv;
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  }
`;

const HALO_FRAGMENT = /* glsl */ `
  uniform float uIntensity;
  uniform vec3 uColor;
  uniform vec2 uHalf;
  uniform vec2 uCore;
  varying vec2 vUv;
  void main() {
    vec2 p = (vUv - 0.5) * 2.0 * uHalf;
    vec2 d = abs(p) - uCore;
    float dist = length(max(d, 0.0)) + min(max(d.x, d.y), 0.0);
    float outside = smoothstep(-0.012, 0.022, dist);
    float r = max(dist, 0.0);
    float glow = exp(-r * 5.0) * 0.62 + exp(-r * 22.0) * 0.7;
    gl_FragColor = vec4(uColor, glow * outside * uIntensity);
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
  }
`;

const makeBlockMaterial = () => {
  const uniforms = { uStripes: { value: 60 } };
  const material = new MeshLambertMaterial({ color: "#eee5d2" });
  material.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, uniforms);
    shader.vertexShader = shader.vertexShader
      .replace("#include <common>", "#include <common>\nvarying float vBlockZ;\nvarying vec3 vBlockPos;")
      .replace("#include <begin_vertex>", "#include <begin_vertex>\nvBlockZ = position.z;\nvBlockPos = position;");
    shader.fragmentShader = shader.fragmentShader
      .replace("#include <common>", "#include <common>\nvarying float vBlockZ;\nvarying vec3 vBlockPos;\nuniform float uStripes;")
      .replace(
        "#include <color_fragment>",
        "#include <color_fragment>\nfloat stripe = fract((vBlockZ + 0.5) * uStripes);\nfloat edgeShade = 0.92 + 0.08 * smoothstep(-0.5, 0.4, vBlockPos.z);\ndiffuseColor.rgb *= edgeShade * (0.83 + 0.17 * smoothstep(0.12, 0.48, stripe));"
      );
  };
  material.customProgramCacheKey = () => "page-block-v2";
  material.userData.uniforms = uniforms;
  return material;
};

const REEL_VERTEX = /* glsl */ `
  varying vec2 vUv;
  void main() {
    vUv = uv;
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  }
`;

// Clean high-contrast editorial black-and-white film reel with subtle warm highlights.
const REEL_FRAGMENT = /* glsl */ `
  uniform sampler2D uVideo;
  uniform float uHasVideo;
  uniform float uTime;
  uniform float uAspect;
  uniform vec4 uCrop;
  uniform float uBrightness;
  varying vec2 vUv;

  vec3 procedural(vec2 uv) {
    vec2 c = uv - 0.5;
    c.x *= uAspect;
    float rad = length(c);
    float ring = 0.5 + 0.5 * sin(rad * 10.0 - uTime * 1.1);
    return vec3(mix(0.25, 0.85, ring) * smoothstep(0.95, 0.08, rad));
  }

  void main() {
    vec2 sampleUv = clamp(vUv, 0.0, 1.0);
    vec3 src = uHasVideo > 0.5 ? texture2D(uVideo, uCrop.zw + sampleUv * uCrop.xy).rgb : procedural(sampleUv);
    float l = dot(src, vec3(0.2126, 0.7152, 0.0722));
    l = smoothstep(0.04, 0.92, pow(clamp(l, 0.0, 1.0), 0.85));
    vec3 shadow = vec3(0.055, 0.052, 0.048);
    vec3 paper = vec3(0.95, 0.92, 0.86);
    vec3 col = mix(shadow, paper, l);
    vec2 e = min(vUv, 1.0 - vUv);
    col *= 0.86 + 0.14 * smoothstep(0.0, 0.06, min(e.x / uAspect * 2.0, e.y));
    gl_FragColor = vec4(col * col * uBrightness, 1.0);
    #include <colorspace_fragment>
  }
`;

// Slightly curved spine geometry + matching curved label plane so they hug flush.
const createRoundedSpineGeometry = () => {
  const g = new BoxGeometry(BOOK.spineT, BOOK.coverH, 1, 1, 1, 12);
  const pos = g.attributes.position;
  for (let i = 0; i < pos.count; i += 1) {
    const x = pos.getX(i);
    const z = pos.getZ(i);
    if (x > 0) {
      const arch = Math.cos(z * Math.PI) * 0.012;
      pos.setX(i, x + arch);
    }
  }
  g.computeVertexNormals();
  return g;
};

const createRoundedSpinePlane = () => {
  const g = new PlaneGeometry(1, BOOK.coverH, 12, 1);
  const pos = g.attributes.position;
  for (let i = 0; i < pos.count; i += 1) {
    const x = pos.getX(i); // -0.5 .. 0.5 (maps to -Z..+Z after PI/2 Y-rotation)
    pos.setZ(i, Math.cos(x * Math.PI) * 0.012);
  }
  g.computeVertexNormals();
  return g;
};

// A cover board's printed face: flat, then rolling over the board's rounded edge.
const EDGE = 0.009;
const createBoardFace = () => {
  const roll = 5;
  const g = new PlaneGeometry(BOOK.coverW, BOOK.coverH, roll * 2 + 1, roll * 2 + 1);
  const { position, normal, uv } = g.attributes;
  // step k of a side: how far in from the edge, how far down, and which way it leans
  const side = (k) => {
    const a = (Math.min(k, roll * 2 + 1 - k) / roll) * (Math.PI / 2);
    return a >= Math.PI / 2 ? [EDGE, 0, 0] : [EDGE * (1 - Math.cos(a)) ** 0.98, EDGE * (1 - Math.sin(a)), Math.cos(a)];
  };
  const n = new Vector3();
  for (let i = 0; i < position.count; i += 1) {
    const col = i % (roll * 2 + 2);
    const row = Math.floor(i / (roll * 2 + 2));
    const [inX, downX, leanX] = side(col);
    const [inY, downY, leanY] = side(row);
    const sx = col > roll ? 1 : -1;
    const sy = row > roll ? -1 : 1;
    const x = sx * (BOOK.coverW / 2 - inX);
    const y = sy * (BOOK.coverH / 2 - inY);
    position.setXYZ(i, x, y, -Math.max(downX, downY));
    n.set(sx * leanX, sy * leanY, 1 - Math.max(leanX, leanY) * 0.9).normalize();
    normal.setXYZ(i, n.x, n.y, n.z);
    uv.setXY(i, x / BOOK.coverW + 0.5, y / BOOK.coverH + 0.5);
  }
  return g;
};

// Not while the camera flies: decoding and uploading frames costs the flight its smoothness.
const VIDEO_PHASES = new Set([PHASE.COVER_INSPECT, PHASE.BOOK_OPEN]);

export function HeroBook() {
  const { gl, camera, raycaster } = useThree();
  const quality = useStore((s) => s.quality);
  const pageHeight = pageTextureHeight(qualitySettings(quality).pageTexture);

  const root = useRef();
  const body = useRef();
  const frontCover = useRef();
  const seal = useRef();
  const backCover = useRef();
  const leftBlock = useRef();
  const rightBlock = useRef();
  const spine = useRef();
  const ribbon = useRef();
  const halo = useRef();

  useEffect(() => {
    // the boards and the block cast the book's shadow; the leaves lie on them, and shade each other in their own shader
    root.current.traverse((o) => {
      o.castShadow = o.isMesh && o.frustumCulled;
    });
  }, []);

  const manager = useMemo(
    () =>
      new TextureManager(book, {
        pageHeight,
        renderer: gl,
        canWork: () => !useStore.getState().busy && !isTurning() && !isInking()
      }),
    [gl] // eslint-disable-line react-hooks/exhaustive-deps
  );

  const art = useMemo(() => {
    const height = 2048;
    const back = renderBackCoverArt(height);
    return { cover: renderCoverArt(height), spine: renderSpineArt(height), back };
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    manager.setPageHeight(pageHeight);
  }, [manager, pageHeight]);

  const parts = useMemo(() => {
    const leafGeometry = createLeafGeometry();
    const leaves = Array.from({ length: book.leafCount }, () => createPageMaterial(manager.blank));
    const frontInner = createPageMaterial(manager.blank, { bulge: -GUTTER_BULGE });
    const backInner = createPageMaterial(manager.blank);
    const turnShadow = new Vector4(0, 0, 0, 0.08);
    [...leaves, frontInner, backInner].forEach((m) => {
      m.userData.uniforms.uTurnShadow.value = turnShadow;
    });
    const cloth = new MeshStandardMaterial({ color: "#083a2b", roughness: 0.84, emissive: GLOW, emissiveIntensity: 0 });
    const headbandMat = new MeshStandardMaterial({ color: "#c9a24a", roughness: 0.5, metalness: 0.35 });
    const ribbonMat = new MeshStandardMaterial({ color: "#0e5a43", roughness: 0.45, metalness: 0.12, side: DoubleSide });
    const ribbonTipMat = new MeshStandardMaterial({ color: "#d4ae58", roughness: 0.25, metalness: 0.85, side: DoubleSide });
    const glint = { value: -1 };
    const coverOuter = physicalFrom(art.cover, glint);
    const spineMat = physicalFrom(art.spine, glint);
    spineMat.emissive.set("#ffc65c"); // gold, so the title reads against the green cloth and halo
    const backOuter = physicalFrom(art.back, glint);
    const haloUniforms = {
      uIntensity: { value: 0 },
      uColor: { value: new Color(0.16, 0.96, 0.56) },
      uHalf: { value: new Vector2(1.2, 2) },
      uCore: { value: new Vector2(BOOK.totalT / 2 - 0.02, BOOK.coverH / 2 - 0.02) }
    };
    const halo = new ShaderMaterial({
      uniforms: haloUniforms,
      vertexShader: HALO_VERTEX,
      fragmentShader: HALO_FRAGMENT,
      transparent: true,
      depthWrite: false,
      depthTest: false, // the glow lies over the neighbouring spines; tested, it would slice into them
      blending: AdditiveBlending
    });
    const winAspect = (COVER_WINDOW.w * BOOK.coverW) / (COVER_WINDOW.h * BOOK.coverH);
    const reelUniforms = {
      uVideo: { value: null },
      uHasVideo: { value: 0 },
      uTime: { value: 0 },
      uAspect: { value: winAspect },
      uCrop: { value: new Vector4(1, 1, 0, 0) },
      uBrightness: { value: 0.96 }
    };
    const reel = new ShaderMaterial({ uniforms: reelUniforms, vertexShader: REEL_VERTEX, fragmentShader: REEL_FRAGMENT, side: FrontSide });
    const coverLayer = ({ canvas, rect: [x, y, w, h] }) => ({
      geometry: new PlaneGeometry(w * BOOK.coverW, h * BOOK.coverH),
      material: new MeshStandardMaterial({ map: textureFrom(canvas, true), transparent: true, alphaTest: 0.02, roughness: 0.4 }),
      position: [-BOOK.coverW + (x + w / 2) * BOOK.coverW, BOOK.coverH / 2 - (y + h / 2) * BOOK.coverH]
    });
    const balloon = coverLayer(art.cover.balloon);
    const seal = art.cover.seal && coverLayer(art.cover.seal);
    return {
      balloon,
      seal,
      leafGeometry,
      leaves,
      frontInner,
      backInner,
      allPages: [...leaves, frontInner, backInner],
      turnShadow,
      glint,
      halo,
      haloUniforms,
      haloPlane: new PlaneGeometry(2.4, 4),
      cloth,
      headbandMat,
      ribbonMat,
      ribbonTipMat,
      coverGeometry: new RoundedBoxGeometry(BOOK.coverW, BOOK.coverH, BOOK.coverT, 4, EDGE),
      facePlane: createBoardFace(),
      spinePlane: createRoundedSpinePlane(),
      spineGeometry: createRoundedSpineGeometry(),
      headbandGeo: new CylinderGeometry(0.012, 0.012, BOOK.blockT, 12),
      ribbonGeo: new PlaneGeometry(0.04, 0.2, 1, 6),
      ribbonTipGeo: new PlaneGeometry(0.04, 0.028),
      unitBox: new BoxGeometry(1, 1, 1),
      reelPlane: new PlaneGeometry(COVER_WINDOW.w * BOOK.coverW, COVER_WINDOW.h * BOOK.coverH),
      coverOuter,
      spineMat,
      backOuter,
      reel,
      reelUniforms,
      winAspect,
      blockLeft: makeBlockMaterial(),
      blockRight: makeBlockMaterial()
    };
  }, [art, manager]);

  useEffect(() => {
    attachTextures(manager);
    const apply = () => {
      parts.leaves.forEach((material, j) => {
        material.map = manager.get(leafFrontPage(j));
        material.userData.uniforms.uBackMap.value = manager.get(leafBackPage(j));
      });
      parts.frontInner.userData.uniforms.uBackMap.value = manager.get(0);
      parts.backInner.map = manager.get(book.pageCount - 1);
    };
    const off = manager.onChange(apply);
    const { spread } = useStore.getState();
    manager.pagesAround(spread).forEach((page) => manager.renderNow(page)); // behind the loader
    manager.setWindow(spread);
    apply();
    return () => {
      off();
      manager.dispose();
    };
  }, [manager, parts]);

  useEffect(() => manager.setPageHeight(pageHeight), [manager, pageHeight]);

  useEffect(() => {
    const src = portfolio.media?.reel;
    if (!src) return undefined;
    let cancelled = false;
    let video = null;
    let texture = null;
    const sync = (phase, lastEvent) => {
      if (!video) return;
      if (VIDEO_PHASES.has(phase)) video.play().catch(() => {});
      else video.pause();
      if (phase === PHASE.CAMERA_DOLLY && lastEvent === "SELECT") video.currentTime = 0;
    };
    fetch(src, { method: "HEAD" })
      .then((res) => {
        const type = res.headers.get("content-type") ?? "";
        if (cancelled || !res.ok || !type.includes("video")) return;
        video = document.createElement("video");
        video.src = src;
        video.muted = true;
        video.loop = true;
        video.playsInline = true;
        video.setAttribute("playsinline", "");
        video.crossOrigin = "anonymous";
        video.preload = "auto";
        video.addEventListener("loadedmetadata", () => {
          const videoAspect = video.videoWidth / video.videoHeight;
          const scaleX = Math.min(1, parts.winAspect / videoAspect);
          const scaleY = Math.min(1, videoAspect / parts.winAspect);
          parts.reelUniforms.uCrop.value.set(scaleX, scaleY, (1 - scaleX) / 2, (1 - scaleY) / 2);
        });
        texture = new VideoTexture(video);
        texture.colorSpace = SRGBColorSpace;
        texture.generateMipmaps = false;
        texture.minFilter = LinearFilter;
        texture.magFilter = LinearFilter;
        parts.reelUniforms.uVideo.value = texture;
        const showFrame = () => {
          texture.needsUpdate = true;
          parts.reelUniforms.uHasVideo.value = 1;
        };
        ["loadeddata", "seeked", "playing"].forEach((event) => video.addEventListener(event, showFrame)); // a paused reel still shows its frame
        const { phase, lastEvent } = useStore.getState();
        sync(phase, lastEvent);
      })
      .catch(() => {});
    const unsubscribe = useStore.subscribe((state, prev) => {
      if (state.phase !== prev.phase) sync(state.phase, state.lastEvent);
    });
    return () => {
      cancelled = true;
      unsubscribe();
      if (video) {
        video.pause();
        video.removeAttribute("src");
        video.load();
      }
      texture?.dispose();
    };
  }, [parts]);

  const scratch = useMemo(
    () => ({
      ndc: new Vector2(),
      inverse: new Matrix4(),
      ray: new Ray(),
      plane: new Plane(new Vector3(0, 0, 1), 0),
      hit: new Vector3(),
      corner: new Vector3()
    }),
    []
  );

  const stackTops = () => {
    let left = 0;
    let right = 0;
    motion.leaves.forEach((leaf) => {
      left += LEAF_T * (1 - leaf.progress);
      right += LEAF_T * leaf.progress;
    });
    return { left: BOOK.coverT + left, right: BOOK.coverT + right };
  };

  const rayInBody = (clientX, clientY) => {
    const rect = gl.domElement.getBoundingClientRect();
    scratch.ndc.set(((clientX - rect.left) / rect.width) * 2 - 1, -((clientY - rect.top) / rect.height) * 2 + 1);
    raycaster.setFromCamera(scratch.ndc, camera);
    scratch.inverse.copy(body.current.matrixWorld).invert();
    scratch.ray.copy(raycaster.ray).applyMatrix4(scratch.inverse);
    return scratch.ray;
  };

  const planeX = (ray, z) => {
    scratch.plane.constant = -z;
    return ray.intersectPlane(scratch.plane, scratch.hit) ? scratch.hit : null;
  };

  const pick = (clientX, clientY) => {
    const { phase, spread } = useStore.getState();
    if (!body.current) return null;
    const ray = rayInBody(clientX, clientY);
    if (phase === PHASE.BOOK_CLOSE) {
      const p = planeX(ray, BOOK.totalT + 0.002);
      if (!p || p.x < 0 || p.x > BOOK.coverW || Math.abs(p.y) > BOOK.coverH / 2) return null;
      return { side: "back", u: p.x / BOOK.coverW, v: (BOOK.coverH / 2 - p.y) / BOOK.coverH, x: p.x };
    }
    const tops = stackTops();
    for (const side of ["left", "right"]) {
      const p = planeX(ray, side === "left" ? tops.left : tops.right);
      if (!p || Math.abs(p.y) > H / 2) continue;
      if (side === "left" && p.x >= -W && p.x <= 0) {
        return { side, page: 2 * (spread - 1) + 1, u: (p.x + W) / W, v: (H / 2 - p.y) / H, x: p.x };
      }
      if (side === "right" && p.x >= 0 && p.x <= W) {
        return { side, page: 2 * (spread - 1), u: p.x / W, v: (H / 2 - p.y) / H, x: p.x };
      }
    }
    return null;
  };

  const inside = (rect, u, v) => u >= rect[0] && u <= rect[0] + rect[2] && v >= rect[1] && v <= rect[1] + rect[3];

  const hitAt = (spot) => {
    if (!spot) return null;
    if (spot.side === "back") {
      const index = art.back.seals.findIndex((seal) => inside(seal.rect, spot.u, spot.v));
      if (index < 0) return null;
      const seal = art.back.seals[index];
      return { key: `seal:${index}`, page: -1, rect: seal.rect, action: { type: "link", href: seal.href } };
    }
    const blocks = book.pages[spot.page]?.blocks ?? [];
    const index = blocks.findIndex((block) => block.action && inside(block.rect, spot.u, spot.v));
    if (index < 0) return null;
    return { key: `${spot.page}:${index}`, page: spot.page, rect: blocks[index].rect, action: blocks[index].action };
  };

  useEffect(() => {
    const el = gl.domElement;
    const pointers = new Map();
    let gesture = null;
    let pinch = null;

    const setCursor = (cursor) => {
      if (useStore.getState().cursor !== cursor) useStore.setState({ cursor });
    };

    const hover = (e) => {
      const { phase, spread, hoveredHit, busy } = useStore.getState();
      if (phase !== PHASE.READING && phase !== PHASE.BOOK_CLOSE) return;
      const spot = pick(e.clientX, e.clientY);
      const hit = hitAt(spot);
      if ((hit?.key ?? null) !== (hoveredHit?.key ?? null)) {
        useStore.setState({ hoveredHit: hit });
        if (hit) sfx.hover();
      }
      const nearEdge =
        !busy &&
        e.pointerType === "mouse" &&
        phase === PHASE.READING &&
        spot &&
        !hit &&
        ((spot.side === "left" && spot.u < 0.15 && spread < book.spreadCount) || (spot.side === "right" && spot.u > 0.85 && spread > 1));
      if (nearEdge) peel(spot.side);
      else settlePeel();

      if (hit) setCursor("link");
      else if (nearEdge) setCursor("grab");
      else if (!spot || phase === PHASE.BOOK_CLOSE) setCursor("default");
      else if (spot.side === "left") setCursor(spread >= book.spreadCount ? "close" : "next");
      else setCursor(spread > 1 ? "prev" : "default");
    };

    const down = (e) => {
      pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
      if (pointers.size === 2) {
        const [a, b] = [...pointers.values()];
        pinch = { distance: Math.hypot(a.x - b.x, a.y - b.y), start: motion.camera.pinch };
        if (gesture?.drag) endDrag(gesture.drag, 0);
        gesture = null;
        return;
      }
      const { phase } = useStore.getState();
      if (phase !== PHASE.READING && phase !== PHASE.BOOK_CLOSE) return;
      const spot = pick(e.clientX, e.clientY);
      gesture = { id: e.pointerId, x0: e.clientX, y0: e.clientY, last: e.clientX, lastT: performance.now(), velocity: 0, spot, moved: false, drag: null };
    };

    const move = (e) => {
      if (pointers.has(e.pointerId)) pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
      if (pinch && pointers.size === 2) {
        const [a, b] = [...pointers.values()];
        const d = Math.hypot(a.x - b.x, a.y - b.y);
        motion.camera.pinch = Math.min(1.2, Math.max(0.62, (pinch.start * pinch.distance) / Math.max(d, 1)));
        return;
      }
      if (!gesture || gesture.id !== e.pointerId) return hover(e);
      const now = performance.now();
      const dt = Math.max(1, now - gesture.lastT) / 1000;
      gesture.velocity = gesture.velocity * 0.6 + (((e.clientX - gesture.last) / window.innerWidth) / dt) * 0.4;
      gesture.last = e.clientX;
      gesture.lastT = now;
      const dx = e.clientX - gesture.x0;
      if (!gesture.moved && Math.hypot(dx, e.clientY - gesture.y0) > 8) {
        gesture.moved = true;
        const { phase, singlePage, pageSide } = useStore.getState();
        const side = gesture.spot?.side;
        const swipeOnly = singlePage && pageSide === "right";
        if (phase === PHASE.READING && side && !swipeOnly) {
          if (side === "left" && dx > 0) gesture.drag = beginDrag("left");
          if (side === "right" && dx < 0) gesture.drag = beginDrag("right");
          if (gesture.drag) {
            gesture.angle0 = Math.acos(Math.min(1, Math.max(-1, -gesture.spot.x / W)));
            setCursor("grabbing");
          }
        }
      }
      if (gesture.drag) {
        const tops = stackTops();
        const p = planeX(rayInBody(e.clientX, e.clientY), (tops.left + tops.right) / 2);
        if (p) {
          const angle = Math.acos(Math.min(1, Math.max(-1, -p.x / W)));
          dragTo(gesture.drag, gesture.drag.start + (angle - gesture.angle0) / Math.PI);
        }
      }
    };

    const up = (e) => {
      pointers.delete(e.pointerId);
      if (pointers.size < 2) pinch = null;
      if (!gesture || gesture.id !== e.pointerId) return;
      const g = gesture;
      gesture = null;
      if (g.drag) {
        endDrag(g.drag, g.velocity);
        hover(e);
        return;
      }
      const dx = e.clientX - g.x0;
      if (!g.moved) {
        const hit = hitAt(g.spot);
        if (hit) return activateHit(hit.action);
        if (!g.spot || g.spot.side === "back") return;
        if (g.spot.side === "left") director.next();
        else director.prev();
        return;
      }
      if (Math.abs(dx) > 40 && useStore.getState().phase === PHASE.READING) {
        if (dx > 0) director.next();
        else director.prev();
      }
    };

    const leave = () => {
      settlePeel();
      if (useStore.getState().hoveredHit) useStore.setState({ hoveredHit: null });
    };

    const wheel = (e) => {
      if (useStore.getState().phase !== PHASE.READING) return;
      motion.camera.pinch = Math.min(1.2, Math.max(0.62, motion.camera.pinch * (1 + e.deltaY * 0.0008)));
    };

    el.addEventListener("pointerdown", down);
    window.addEventListener("pointermove", move);
    window.addEventListener("pointerup", up);
    window.addEventListener("pointercancel", up);
    el.addEventListener("pointerleave", leave);
    el.addEventListener("wheel", wheel, { passive: true });
    return () => {
      el.removeEventListener("pointerdown", down);
      window.removeEventListener("pointermove", move);
      window.removeEventListener("pointerup", up);
      window.removeEventListener("pointercancel", up);
      el.removeEventListener("pointerleave", leave);
      el.removeEventListener("wheel", wheel);
    };
  }, [gl, camera, raycaster]); // eslint-disable-line react-hooks/exhaustive-deps

  const frame = useMemo(
    () => ({
      position: new Vector3(),
      quaternion: new Quaternion(),
      wobble: new Quaternion(),
      euler: new Euler(),
      tiltX: 0,
      tiltY: 0,
      float: 0,
      pulsePhase: 0,
      pulseSpeed: 3.2,
      highlightKey: null,
      highlightTarget: null,
      detail: null,
      lifted: null,
      projected: new Vector3()
    }),
    []
  );

  const facesForPage = (page) => {
    if (page === 0) return { material: parts.frontInner, uniform: "uHighlightBack" };
    if (page === book.pageCount - 1) return { material: parts.backInner, uniform: "uHighlightFront" };
    if (page % 2 === 1) return { material: parts.leaves[(page - 1) / 2], uniform: "uHighlightFront" };
    return { material: parts.leaves[(page - 2) / 2], uniform: "uHighlightBack" };
  };

  const projectHit = (key, el, tops) => {
    const [first, second] = key.split(":");
    let rect;
    let toBody;
    if (first === "seal") {
      rect = art.back.seals[Number(second)]?.rect;
      toBody = (u, v) => scratch.corner.set(u * BOOK.coverW, BOOK.coverH / 2 - v * BOOK.coverH, BOOK.totalT);
    } else {
      const page = Number(first);
      rect = book.pages[page]?.blocks[Number(second)]?.rect;
      const right = page % 2 === 0;
      toBody = (u, v) => scratch.corner.set(right ? u * W : -W + u * W, H / 2 - v * H, right ? tops.right : tops.left);
    }
    if (!rect) return;
    let minX = Infinity;
    let minY = Infinity;
    let maxX = -Infinity;
    let maxY = -Infinity;
    const w = gl.domElement.clientWidth;
    const h = gl.domElement.clientHeight;
    [
      [rect[0], rect[1]],
      [rect[0] + rect[2], rect[1]],
      [rect[0], rect[1] + rect[3]],
      [rect[0] + rect[2], rect[1] + rect[3]]
    ].forEach(([u, v]) => {
      const p = toBody(u, v).applyMatrix4(body.current.matrixWorld).project(camera);
      const x = (p.x * 0.5 + 0.5) * w;
      const y = (-p.y * 0.5 + 0.5) * h;
      minX = Math.min(minX, x);
      minY = Math.min(minY, y);
      maxX = Math.max(maxX, x);
      maxY = Math.max(maxY, y);
    });
    el.style.transform = `translate(${minX.toFixed(1)}px, ${minY.toFixed(1)}px)`;
    el.style.width = `${(maxX - minX).toFixed(1)}px`;
    el.style.height = `${(maxY - minY).toFixed(1)}px`;
  };

  useFrame((state, delta) => {
    if (!root.current) return;
    const dt = Math.min(delta, 0.05);
    const st = useStore.getState();
    const time = state.clock.elapsedTime;

    const b = motion.book;
    const s = b.s;
    frame.position.lerpVectors(b.from.position, b.to.position, s).addScaledVector(b.arc, Math.sin(Math.PI * s));
    if (b.fromShelf) frame.position.z += SHELF_SLIDE * motion.hoverSlide * (1 - s);
    frame.quaternion.slerpQuaternions(b.from.quaternion, b.to.quaternion, smoothstep(b.rotWindow[0], b.rotWindow[1], s));
    b.current.position.copy(frame.position);
    b.current.quaternion.copy(frame.quaternion);

    const holding = !st.reducedMotion && (st.phase === PHASE.COVER_INSPECT || st.phase === PHASE.BOOK_CLOSE);
    const k = 1 - Math.exp(-dt * 3);
    frame.tiltX += ((holding ? -state.pointer.y * 0.09 : 0) - frame.tiltX) * k;
    frame.tiltY += ((holding ? state.pointer.x * 0.16 : 0) - frame.tiltY) * k;
    frame.float += ((holding ? 1 : 0) - frame.float) * k;
    frame.position.y += Math.sin(time * 1.1) * 0.012 * frame.float;
    frame.wobble.setFromEuler(frame.euler.set(frame.tiltX, frame.tiltY + Math.sin(time * 0.7) * 0.02 * frame.float, 0));
    frame.quaternion.multiply(frame.wobble);
    root.current.position.copy(frame.position);
    root.current.quaternion.copy(frame.quaternion);

    const fc = motion.frontCover;
    const bc = motion.backCover;
    const openness = Math.min(fc, 1 - bc);
    body.current.position.x = (BOOK.coverW / 2) * (1 - fc) - (BOOK.coverW / 2) * bc;
    body.current.position.z = (-BOOK.totalT / 2) * (1 - openness);

    frontCover.current.position.z = hingeCentre(0, fc);
    frontCover.current.rotation.y = fc * Math.PI;
    const last = ITEM_T.length - 1;
    backCover.current.position.z = hingeCentre(last, bc);
    backCover.current.rotation.y = bc * Math.PI;

    let leftT = 0;
    let rightT = 0;
    let shadowStrength = 0;
    const casting = (progress, bend) => {
      if (progress <= 0.002 || progress >= 0.998) return;
      const theta = progress * Math.PI;
      const edgeAngle = Math.min(Math.PI, Math.max(0, theta + bend * 0.5));
      const strength = 0.42 * Math.pow(Math.abs(Math.cos(theta)), 0.6);
      if (strength <= shadowStrength) return;
      shadowStrength = strength;
      parts.turnShadow.set(edgeAngle < Math.PI / 2 ? -1 : 1, Math.abs(Math.cos(edgeAngle)), strength, 0.04 + 0.22 * Math.sin(theta));
    };
    // a shut book shows no pages; open, only the top resting leaf of each stack
    const shut = fc < 0.001 || bc > 0.999;
    const leftTop = motion.leaves.findIndex((leaf) => leaf.progress < 0.001);
    const rightTop = motion.leaves.findLastIndex((leaf) => leaf.progress > 0.999);
    const inked = (page) => (st.reducedMotion ? 1 : motion.inked[page]);
    parts.frontInner.userData.uniforms.uInked.value.y = inked(0);
    parts.backInner.userData.uniforms.uInked.value.x = inked(book.pageCount - 1);
    parts.frontInner.visible = !shut && rightTop < 0;
    parts.backInner.visible = !shut && leftTop < 0;
    motion.leaves.forEach((leaf, j) => {
      const resting = leaf.progress < 0.001 || leaf.progress > 0.999;
      parts.leaves[j].visible = !shut && (!resting || j === leftTop || j === rightTop);
      const u = parts.leaves[j].userData.uniforms;
      u.uInked.value.set(inked(leafFrontPage(j)), inked(leafBackPage(j)));
      u.uProgress.value = leaf.progress;
      u.uBend.value = leaf.bend;
      u.uPivotZ.value = hingeCentre(j + 1, leaf.progress) + LEAF_T / 2;
      u.uRestSide.value = leaf.progress < 0.001 ? -1 : leaf.progress > 0.999 ? 1 : 0;
      if (leaf.progress < 0.001) leftT += LEAF_T;
      else if (leaf.progress > 0.999) rightT += LEAF_T;
      casting(leaf.progress, leaf.bend);
    });
    casting(fc, 0);
    casting(bc, 0);
    if (!shadowStrength) parts.turnShadow.z = 0;
    parts.frontInner.userData.uniforms.uRestSide.value = fc > 0.999 ? 1 : 0;
    parts.backInner.userData.uniforms.uRestSide.value = bc < 0.001 ? -1 : 0;
    const placeBlock = (mesh, material, thickness, sign) => {
      mesh.visible = thickness > 0.004;
      mesh.scale.set(W - 0.004, H - 0.004, Math.max(thickness - 0.003, 0.0001));
      mesh.position.set((sign * W) / 2, 0, BOOK.coverT + thickness / 2 - 0.0015);
      material.userData.uniforms.uStripes.value = Math.max(4, thickness / 0.0022);
    };
    placeBlock(leftBlock.current, parts.blockLeft, leftT, -1);
    placeBlock(rightBlock.current, parts.blockRight, rightT, 1);

    const depth = BOOK.totalT * (1 - 0.86 * openness);
    spine.current.position.set((BOOK.spineT / 2) * (1 - 2 * bc), 0, depth / 2);
    spine.current.rotation.y = bc * Math.PI;
    spine.current.scale.set(1, 1, depth);

    // 3D satin bookmark ribbon hanging softly below the open gutter
    if (ribbon.current) {
      ribbon.current.visible = openness > 0.15;
      ribbon.current.scale.y = Math.min(1, openness);
      ribbon.current.rotation.z = Math.sin(time * 1.4) * 0.05 + (st.spread - 1) * 0.015;
      ribbon.current.rotation.x = 0.08 + Math.cos(time * 1.1) * 0.03;
    }

    // Shelf-only beacon glow: drops cleanly to 0 in hand so gold foil stays warm 24k gold!
    const targetSpeed = st.phase === PHASE.BOOK_HOVER ? 5.4 : 2.9;
    frame.pulseSpeed += (targetSpeed - frame.pulseSpeed) * (1 - Math.exp(-dt * 2.5));
    frame.pulsePhase += frame.pulseSpeed * dt;
    const intensity = st.reducedMotion ? 2.1 : 1.35 + (1.8 * (1 + Math.sin(frame.pulsePhase))) / 2;
    const onShelf = Math.pow(1 - s, 3) * (b.fromShelf ? 1 : 0);
    const shelfGlow = intensity * motion.glow * onShelf;
    parts.spineMat.emissiveIntensity = shelfGlow * 0.24;
    parts.coverOuter.emissiveIntensity = shelfGlow * 0.14;
    parts.backOuter.emissiveIntensity = shelfGlow * 0.04;
    parts.cloth.emissiveIntensity = shelfGlow * 0.025;

    if (halo.current) {
      const hover = 1 + motion.hoverSlide * 0.35;
      parts.haloUniforms.uIntensity.value = (0.8 + 0.6 * ((intensity - 1.35) / 1.8)) * onShelf * motion.glow * hover;
      halo.current.visible = parts.haloUniforms.uIntensity.value > 0.002;
      halo.current.position.set(frame.position.x, frame.position.y, frame.position.z + BOOK.coverW / 2 + BOOK.spineT + 0.012);
      halo.current.quaternion.copy(state.camera.quaternion);
    }
    parts.glint.value = motion.glint;
    if (seal.current) {
      seal.current.visible = motion.seal > 0;
      seal.current.scale.setScalar(1 + (1 - motion.seal) * 1.4);
      parts.seal.material.opacity = Math.min(1, motion.seal * 2);
    }

    if (st.detail !== frame.detail) {
      frame.lifted?.set(0, 0, 0, 0);
      frame.detail = st.detail;
      const card = st.detail && cardOf(st.detail.item);
      const face = card && facesForPage(card.page);
      frame.lifted = face && face.material.userData.uniforms[face.uniform.replace("uHighlight", "uLifted")].value.set(...card.rect);
    }

    const target = st.detail ? null : st.focusedHit ?? st.hoveredHit;
    if ((target?.key ?? null) !== frame.highlightKey) {
      if (frame.highlightTarget) frame.highlightTarget.material.userData.uniforms[frame.highlightTarget.uniform].value.set(0, 0, 0, 0);
      frame.highlightKey = target?.key ?? null;
      frame.highlightTarget = target && target.page >= 0 ? facesForPage(target.page) : null;
      if (frame.highlightTarget) {
        const [x, y, w, h] = target.rect;
        frame.highlightTarget.material.userData.uniforms[frame.highlightTarget.uniform].value.set(x, y, w, h);
      }
      motion.highlight = Math.min(motion.highlight, 0.2);
    }
    const wanted = target ? 1 : 0;
    motion.highlight += (wanted - motion.highlight) * (1 - Math.exp(-dt * (motion.highlight > 1 ? 4 : 10)));
    parts.allPages.forEach((m) => {
      m.userData.uniforms.uHighlightAmount.value = 0;
      m.userData.uniforms.uLift.value = motion.lift;
    });
    if (frame.highlightTarget) frame.highlightTarget.material.userData.uniforms.uHighlightAmount.value = motion.highlight;

    parts.reelUniforms.uTime.value = time;

    if (hitElements.size && (st.phase === PHASE.READING || st.phase === PHASE.BOOK_CLOSE)) {
      const tops = stackTops();
      hitElements.forEach((el, key) => projectHit(key, el, tops));
    }
  });

  const onOver = (e) => {
    e.stopPropagation();
    const { phase } = useStore.getState();
    if (phase === PHASE.SHELF_AMBIENT) {
      director.hoverOn();
      useStore.setState({ cursor: "book" });
    } else if (phase === PHASE.COVER_INSPECT) useStore.setState({ cursor: "open" });
  };
  const onOut = () => {
    const { phase } = useStore.getState();
    if (phase === PHASE.BOOK_HOVER) director.hoverOff();
    if (phase === PHASE.BOOK_HOVER || phase === PHASE.SHELF_AMBIENT || phase === PHASE.COVER_INSPECT) useStore.setState({ cursor: "default" });
  };
  const onClick = (e) => {
    const { phase } = useStore.getState();
    if (phase === PHASE.SHELF_AMBIENT || phase === PHASE.BOOK_HOVER) {
      e.stopPropagation();
      director.select();
    } else if (phase === PHASE.COVER_INSPECT) {
      e.stopPropagation();
      director.open();
    }
  };

  const half = BOOK.coverT / 2 + 0.0012;
  const win = COVER_WINDOW;

  return (
    <>
      <mesh ref={halo} geometry={parts.haloPlane} material={parts.halo} layers={LAYER.halo} renderOrder={10} frustumCulled={false} />
      <group ref={root} onPointerEnter={onOver} onPointerLeave={onOut} onClick={onClick}>
        <group ref={body}>
          {/* front cover */}
          <group ref={frontCover}>
            <mesh geometry={parts.coverGeometry} material={parts.cloth} position={[-BOOK.coverW / 2, 0, 0]} />
            <mesh geometry={parts.facePlane} material={parts.coverOuter} position={[-BOOK.coverW / 2, 0, half]} />
            <mesh
              geometry={parts.reelPlane}
              material={parts.reel}
              position={[-BOOK.coverW + (win.x + win.w / 2) * BOOK.coverW, BOOK.coverH / 2 - (win.y + win.h / 2) * BOOK.coverH, half + 0.0008]}
            />
            <mesh geometry={parts.balloon.geometry} material={parts.balloon.material} position={[...parts.balloon.position, half + 0.0018]} />
            {parts.seal && <mesh ref={seal} visible={false} geometry={parts.seal.geometry} material={parts.seal.material} position={[...parts.seal.position, half + 0.0024]} />}
            <Leaf geometry={parts.leafGeometry} material={parts.frontInner} position={[0, 0, -half]} />
          </group>

          {parts.leaves.map((material, j) => (
            <Leaf key={j} geometry={parts.leafGeometry} material={material} />
          ))}

          <mesh ref={leftBlock} geometry={parts.unitBox} material={parts.blockLeft} />
          <mesh ref={rightBlock} geometry={parts.unitBox} material={parts.blockRight} />

          {/* back cover */}
          <group ref={backCover}>
            <mesh geometry={parts.coverGeometry} material={parts.cloth} position={[-BOOK.coverW / 2, 0, 0]} />
            <Leaf geometry={parts.leafGeometry} material={parts.backInner} position={[0, 0, half]} />
            <mesh geometry={parts.facePlane} material={parts.backOuter} position={[-BOOK.coverW / 2, 0, -half]} rotation={[0, Math.PI, 0]} />
          </group>

          {/* rounded spine + woven cloth headbands */}
          <group ref={spine}>
            <mesh geometry={parts.spineGeometry} material={parts.cloth} />
            <mesh geometry={parts.spinePlane} material={parts.spineMat} position={[BOOK.spineT / 2 + 0.0008, 0, 0]} rotation={[0, Math.PI / 2, 0]} />
            <mesh geometry={parts.headbandGeo} material={parts.headbandMat} position={[-0.002, BOOK.pageH / 2 - 0.008, 0]} rotation={[Math.PI / 2, 0, 0]} />
            <mesh geometry={parts.headbandGeo} material={parts.headbandMat} position={[-0.002, -BOOK.pageH / 2 + 0.008, 0]} rotation={[Math.PI / 2, 0, 0]} />
          </group>

          {/* 3D satin bookmark ribbon (栞) emerging from the bottom gutter when open */}
          <group ref={ribbon} position={[0.02, -BOOK.pageH / 2, 0.03]}>
            <mesh geometry={parts.ribbonGeo} material={parts.ribbonMat} position={[0, -0.09, 0]} />
            <mesh geometry={parts.ribbonTipGeo} material={parts.ribbonTipMat} position={[0, -0.195, 0.001]} />
          </group>
        </group>
      </group>
    </>
  );
}
