// Sliding-window texture manager. As many spreads around the open one as the
// memory budget allows keep full-size page textures; everything else is
// disposed. On most screens that is the whole book, inked behind the loader, so
// turning a page never has to draw anything.

import { CanvasTexture, LinearFilter, LinearMipmapLinearFilter, SRGBColorSpace } from "three";
import { PAGE_ASPECT } from "../content/layout";
import { portfolio } from "../content/portfolio";
import { makeCanvas, preloadImages, renderPage, renderSketchPage, PAPER } from "./pageRenderer";

const JAPANESE_GLYPHS =
  "目次続く開拓接続挑戦伝令修了完第一二三四五六七八九十零章年目序次巻予告連絡先電話ハッカソンクロニクル開発者ゴ" +
  "夜汽車海図回路雨音星庭言葉風町の"; // the last row is on the library's spines

export const loadFonts = async () => {
  if (!document.fonts?.load) return;
  const loads = [
    document.fonts.load('700 64px "Syne"', "DEVELOPER CHRONICLES ABCabc0123"),
    document.fonts.load('800 64px "Syne"', "DEVELOPER CHRONICLES ABCabc0123"),
    document.fonts.load('700 64px "Unbounded"', "0123456789"),
    document.fonts.load('800 64px "Unbounded"', "0123456789"),
    document.fonts.load('400 48px "Instrument Serif"', "What am I? Data Analyst"),
    document.fonts.load('500 24px "Shantell Sans"', "VOL. 01 1234567890 ₹ é"),
    document.fonts.load('600 24px "Shantell Sans"', "VOL. 01 1234567890 ₹ é"),
    document.fonts.load('400 64px "Dela Gothic One"', JAPANESE_GLYPHS),
    document.fonts.load('400 24px "Zen Kaku Gothic New"', "abc ABC 123"),
    document.fonts.load('500 24px "Zen Kaku Gothic New"', "abc ABC 123"),
    document.fonts.load('700 24px "Zen Kaku Gothic New"', `abc ABC 123 ${JAPANESE_GLYPHS}`)
  ];
  // offline or blocked: draw with fallbacks rather than wait forever
  await Promise.race([Promise.allSettled(loads), new Promise((resolve) => setTimeout(resolve, 3500))]);
};

const STORY_ART = [...["lift", "drop", "climb", "sit"].map((pose) => `/assets/story/chimtu-${pose}.webp`), "/assets/projects/kavach-catalog.webp"];

export const LIBRARY_LIGHT = "/assets/library-light.webp";

// every picture the pages print
export const photoSources = () => [
  ...new Set([
    ...Object.values(portfolio.media?.photos ?? {}),
    ...portfolio.certificates.map((c) => c.image),
    ...portfolio.years.flatMap((year) => year.projects.flatMap((p) => [p.crop?.src ?? p.images?.[0], p.featured && p.images?.[1]])),
    ...STORY_ART
  ])
].filter(Boolean);

const PAGE_BUDGET = 132e6; // bytes of page textures, mipmaps included

const idle = (fn) => (window.requestIdleCallback ? window.requestIdleCallback(fn, { timeout: 120 }) : setTimeout(fn, 16));

const toTexture = (canvas, renderer) => {
  const texture = new CanvasTexture(canvas);
  texture.colorSpace = SRGBColorSpace;
  const maxAniso = renderer?.capabilities?.getMaxAnisotropy?.() ?? 16;
  texture.anisotropy = Math.min(maxAniso, 16);
  texture.generateMipmaps = true;
  texture.minFilter = LinearMipmapLinearFilter;
  texture.magFilter = LinearFilter;
  texture.needsUpdate = true;
  return texture;
};

export class TextureManager {
  // canWork: background rendering waits while it returns false (a page is in
  // the air), so canvas work and uploads never compete with an animation.
  constructor(book, { pageHeight = 2048, renderer = null, canWork = () => true } = {}) {
    this.book = book;
    this.pageHeight = pageHeight;
    this.renderer = renderer;
    this.canWork = canWork;
    this.full = new Map();
    this.sketches = new Map();
    this.queue = [];
    this.pumping = false;
    this.listeners = new Set();
    this.blank = toTexture(this.paperCanvas(), renderer);
  }

  paperCanvas() {
    const canvas = makeCanvas(64, 98);
    const ctx = canvas.getContext("2d");
    ctx.fillStyle = PAPER;
    ctx.fillRect(0, 0, 64, 98);
    return canvas;
  }

  onChange(fn) {
    this.listeners.add(fn);
    return () => this.listeners.delete(fn);
  }

  emit(pageIndex) {
    this.listeners.forEach((fn) => fn(pageIndex));
  }

  get(pageIndex) {
    return this.full.get(pageIndex) ?? this.sketches.get(pageIndex) ?? this.blank;
  }

  pagesForSpread(spread) {
    const s = this.book.spreads[spread - 1];
    return s ? [s.right, s.left] : [];
  }

  isReady(spread) {
    return this.pagesForSpread(spread).every((page) => this.full.has(page));
  }

  renderNow(pageIndex) {
    if (this.full.has(pageIndex) || !this.book.pages[pageIndex]) return;
    const texture = toTexture(renderPage(this.book.pages[pageIndex], this.pageHeight), this.renderer);
    this.renderer?.initTexture?.(texture);
    this.full.set(pageIndex, texture);
    this.emit(pageIndex);
  }

  // nearest spreads first, next before previous; never fewer than three spreads
  pagesAround(spread) {
    const pageBytes = this.pageHeight * this.pageHeight * PAGE_ASPECT * 4 * (4 / 3);
    const limit = Math.max(6, Math.floor(PAGE_BUDGET / pageBytes));
    const order = this.pagesForSpread(spread);
    for (let d = 1; d < this.book.spreadCount; d += 1) order.push(...this.pagesForSpread(spread + d), ...this.pagesForSpread(spread - d));
    return order.slice(0, limit);
  }

  setWindow(spread) {
    const order = this.pagesAround(spread);
    const wanted = new Set(order);
    [...this.full.keys()].forEach((pageIndex) => {
      if (!wanted.has(pageIndex)) {
        this.full.get(pageIndex).dispose();
        this.full.delete(pageIndex);
        this.emit(pageIndex);
      }
    });
    this.queue = order.filter((p) => !this.full.has(p));
    this.pump();
  }

  pump() {
    if (this.pumping) return;
    this.pumping = true;
    const step = () => {
      if (!this.canWork()) {
        setTimeout(step, 140);
        return;
      }
      if (!this.queue.length) {
        this.pumping = false;
        this.releaseSketches(); // only now is every page in the window inked
        return;
      }
      this.renderNow(this.queue.shift());
      idle(step);
    };
    idle(step);
  }

  prepareSketches(pageIndices) {
    pageIndices.forEach((pageIndex) => {
      if (this.full.has(pageIndex) || this.sketches.has(pageIndex) || !this.book.pages[pageIndex]) return;
      const texture = toTexture(renderSketchPage(this.book.pages[pageIndex], 384), this.renderer);
      this.renderer?.initTexture?.(texture);
      this.sketches.set(pageIndex, texture);
      this.emit(pageIndex);
    });
  }

  releaseSketches() {
    this.sketches.forEach((texture, pageIndex) => {
      texture.dispose();
      this.sketches.delete(pageIndex);
      this.emit(pageIndex);
    });
  }

  setPageHeight(height) {
    if (height === this.pageHeight) return;
    this.pageHeight = height;
    const resident = [...this.full.keys()];
    resident.forEach((pageIndex) => {
      this.full.get(pageIndex).dispose();
      this.full.delete(pageIndex);
    });
    this.queue = resident;
    this.pump();
  }

  dispose() {
    this.full.forEach((t) => t.dispose());
    this.sketches.forEach((t) => t.dispose());
    this.blank.dispose();
    this.full.clear();
    this.sketches.clear();
    this.listeners.clear();
  }
}

export const preloadAssets = async (onProgress) => {
  const steps = [loadFonts(), preloadImages([...photoSources(), LIBRARY_LIGHT])];
  let done = 0;
  await Promise.all(
    steps.map((p) =>
      p.then(() => {
        done += 1;
        onProgress?.(done / steps.length);
      })
    )
  );
};
