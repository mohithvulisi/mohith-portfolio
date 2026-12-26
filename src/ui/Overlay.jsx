import { useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import gsap from "gsap";
import { book, hitElements, motion, PHASE, useStore } from "../store/useStore";
import { activateHit, director, registerVeil } from "../scene/director";
import { BACK_SEALS } from "../textures/proceduralArt";
import { portfolio } from "../content/portfolio";
import { ensoSize, isCoarsePointer, maxDpr, prefersReducedMotion } from "../utils/device";
import { runEnso } from "./enso";
import { lift } from "./lift";
import { Story } from "./Story";
import EnsoWorker from "./enso.worker.js?worker&inline"; // inline: a download could arrive after the main thread is already busy

const Icon = ({ name }) => {
  const paths = {
    sound: "M4 9v6h4l5 4V5L8 9H4zm12.5 3a4.5 4.5 0 0 0-2.5-4v8a4.5 4.5 0 0 0 2.5-4zM14 3.2v2.1a7 7 0 0 1 0 13.4v2.1a9 9 0 0 0 0-17.6z",
    muted: "M4 9v6h4l5 4V5L8 9H4zm16.6 3 2.2-2.2-1.4-1.4-2.2 2.2-2.2-2.2-1.4 1.4 2.2 2.2-2.2 2.2 1.4 1.4 2.2-2.2 2.2 2.2 1.4-1.4z",
    fullscreen: "M4 4h6v1.8H5.8V10H4V4zm10 0h6v6h-1.8V5.8H14V4zM4 14h1.8v4.2H10V20H4v-6zm14.2 0H20v6h-6v-1.8h4.2V14z",
    help: "M12 2a10 10 0 1 0 0 20 10 10 0 0 0 0-20zm.9 15.5h-1.8v-1.8h1.8v1.8zm1.5-6.2-.9.9c-.6.6-1 1.2-1 2.4h-1.8v-.4c0-1 .4-1.9 1.1-2.6l1.1-1.1a1.7 1.7 0 0 0 .5-1.2 1.8 1.8 0 0 0-3.6 0H8a3.6 3.6 0 0 1 7.2 0c0 .8-.3 1.5-.8 2z",
    close: "M18.3 5.7 16.9 4.3 12 9.2 7.1 4.3 5.7 5.7 10.6 10.6 5.7 15.5l1.4 1.4 4.9-4.9 4.9 4.9 1.4-1.4-4.9-4.9z",
    left: "M15.4 4.6 8 12l7.4 7.4 1.4-1.4L10.8 12l6-6z",
    right: "M8.6 4.6 7.2 6l6 6-6 6 1.4 1.4L16 12z"
  };
  return (
    <svg viewBox="0 0 24 24" width="16" height="16" aria-hidden="true" fill="currentColor">
      <path d={paths[name]} />
    </svg>
  );
};

const Loader = () => {
  const ready = useStore((s) => s.sceneReady);
  const assets = useStore((s) => s.ready);
  const loaded = useStore((s) => s.loadProgress);
  const [gone, setGone] = useState(ready); // back from Quick view: already open
  const [side] = useState(() => ensoSize(window.innerWidth, window.innerHeight));
  const host = useRef();
  const setTarget = useRef();

  useEffect(() => {
    if (gone) return undefined;
    const canvas = document.createElement("canvas"); // made here: a canvas can be handed to a worker only once
    canvas.width = canvas.height = Math.round(side * maxDpr());
    host.current.append(canvas);
    const still = prefersReducedMotion();
    let worker;
    if (canvas.transferControlToOffscreen) {
      worker = new EnsoWorker();
      const offscreen = canvas.transferControlToOffscreen();
      worker.postMessage({ canvas: offscreen, still }, [offscreen]);
      setTarget.current = (target) => worker.postMessage({ target });
    } else setTarget.current = runEnso(canvas, still);
    return () => {
      worker?.terminate();
      canvas.remove();
    };
  }, [gone, side]);

  useEffect(() => {
    if (!gone) setTarget.current(ready ? 1 : 0.2 + loaded * 0.7);
  }, [gone, ready, loaded]);

  useEffect(() => {
    if (!ready) return undefined;
    const id = setTimeout(() => setGone(true), 2000);
    return () => clearTimeout(id);
  }, [ready]);

  if (gone) return null;
  const pct = Math.round((loaded * 0.7 + (assets ? 0.2 : 0) + (ready ? 0.1 : 0)) * 100);
  return (
    <div className={`loader ${ready ? "loader--open" : ""}`} style={{ "--enso": `${side}px` }}>
      <div ref={host} className="loader__enso" aria-hidden="true" />
      <div className="loader__text">
        <p className="loader__title">Developer Chronicles</p>
        <p className="loader__label" role="status">Inking the pages, {pct}%</p>
        <button type="button" className="text-link" onClick={() => useStore.setState({ plain: true })}>
          Skip to Quick view
        </button>
      </div>
    </div>
  );
};

const HintToast = () => {
  const ready = useStore((s) => s.sceneReady);
  const phase = useStore((s) => s.phase);
  const hintSeen = useStore((s) => s.hintSeen);
  const [visible, setVisible] = useState(false);
  useEffect(() => {
    if (!ready || hintSeen) return undefined;
    const id = setTimeout(() => setVisible(true), 1600);
    return () => clearTimeout(id);
  }, [ready, hintSeen]);
  const onShelf = phase === PHASE.SHELF_AMBIENT || phase === PHASE.BOOK_HOVER;
  if (!visible || hintSeen || !onShelf) return null;
  return (
    <div className="shelf-cue" role="status">
      <span className="shelf-cue__kanji" aria-hidden="true">
        壱
      </span>
      <span className="shelf-cue__text">{isCoarsePointer() ? "Tap the glowing green book on the middle shelf" : "Pick the glowing green book on the middle shelf, or press Enter"}</span>
      <button type="button" className="shelf-cue__dismiss" onClick={() => useStore.getState().markHintSeen()} aria-label="Dismiss hint">
        <Icon name="close" />
      </button>
    </div>
  );
};

const StatusToast = () => {
  const toast = useStore((s) => s.toast);
  useEffect(() => {
    if (!toast) return undefined;
    const id = setTimeout(() => useStore.setState({ toast: null }), 2400);
    return () => clearTimeout(id);
  }, [toast]);
  if (!toast) return null;
  return (
    <div className="toast toast--status" role="status">
      {toast}
    </div>
  );
};

const HelpModal = () => {
  const open = useStore((s) => s.help);
  const dialog = useRef();
  useEffect(() => {
    if (open && !dialog.current.open) dialog.current.showModal();
  }, [open]);
  if (!open) return null;
  const close = () => dialog.current.close(); // closing before unmount hands focus back
  return (
    <dialog ref={dialog} className="modal" aria-labelledby="help-title" onClick={close} onClose={() => useStore.setState({ help: false })}>
      <div className="modal__panel" onClick={(e) => e.stopPropagation()}>
        <button type="button" className="modal__close" onClick={close} aria-label="Close help">
          <Icon name="close" />
        </button>
        <p className="modal__kanji" aria-hidden="true">
          右から左へ
        </p>
        <h2 id="help-title" className="modal__title">
          This book reads right to left
        </h2>
        <p className="modal__lead">It follows Japanese manga order: start with the right-hand page, then read the left.</p>
        <dl className="help-list">
          <dt>Turn forward</dt>
          <dd>Click the left page, drag its outer edge right, swipe right, or press ←</dd>
          <dt>Turn back</dt>
          <dd>Click the right page, swipe left, or press →</dd>
          <dt>Jump to a chapter</dt>
          <dd>Pick a row in the Contents, or drag the strip below the book</dd>
          <dt>Step back</dt>
          <dd>Esc closes the book, then puts it back on the shelf</dd>
          <dt>Keyboard</dt>
          <dd>Tab moves through the projects and links on the page</dd>
        </dl>
        <button type="button" className="text-link" onClick={() => useStore.setState({ help: false, plain: true })}>
          Open the Quick view instead →
        </button>
      </div>
    </dialog>
  );
};

const ALL_PROJECTS = portfolio.years.flatMap((year) => year.projects.map((item) => ({ type: "project", item, year: year.label })));

const DetailModal = () => {
  const detail = useStore((s) => s.detail);
  const dialog = useRef();
  const panel = useRef();
  const closeRef = useRef();
  const opening = useRef(null); // the running lift, or the fade when browsing
  const closing = useRef(false);
  useLayoutEffect(() => {
    if (!detail) return;
    const first = !dialog.current.open;
    if (first) dialog.current.showModal();
    closeRef.current.focus();
    opening.current?.progress(1);
    opening.current = null;
    if (useStore.getState().reducedMotion) return;
    const tl = first && lift(dialog.current, panel.current, detail.item);
    opening.current = tl || gsap.from(panel.current, { opacity: 0, y: 12, duration: 0.24, ease: "power2.out", clearProps: "all" });
    // opening a dialog is a slow frame: let it pass, or it swallows the lift-off
    if (tl) requestAnimationFrame(() => requestAnimationFrame(() => opening.current === tl && !closing.current && tl.play()));
  }, [detail]);
  if (!detail) return null;
  const { item, year } = detail;
  const title = item.title ?? item.name; // hackathons have a name, projects a title
  const close = () => {
    if (closing.current) return;
    if (useStore.getState().reducedMotion) return dialog.current.close();
    closing.current = true;
    const done = () => dialog.current?.close();
    const lifting = opening.current?.getChildren && opening.current.progress() < 1 && opening.current;
    const tl = lifting || lift(dialog.current, panel.current, item)?.progress(1, true);
    if (tl?.time() === 0) return done(); // closed before it left the page
    opening.current = tl
      ? tl.timeScale(1.8).eventCallback("onReverseComplete", done).reverse()
      : gsap.to(dialog.current, { opacity: 0, duration: 0.2, onComplete: done }); // browsed to a project printed on other pages
  };
  const closed = () => {
    opening.current?.kill();
    opening.current = null;
    closing.current = false;
    motion.lift = 0;
    useStore.setState({ detail: null });
  };
  const repo = item.repoUrl ?? portfolio.links.github;
  const index = ALL_PROJECTS.findIndex((p) => p.item === item);
  const go = (offset) => {
    const target = index >= 0 && ALL_PROJECTS[index + offset];
    if (target && !closing.current) useStore.setState({ detail: target });
  };
  return (
    <dialog ref={dialog} className="modal" aria-labelledby="detail-title" onClick={close} onCancel={(e) => (e.preventDefault(), close())} onClose={closed}>
      <div key={title} ref={panel} className="lift">
        <article
          className="modal__panel modal__panel--manga detail"
          onClick={(e) => e.stopPropagation()}
          onKeyDown={(e) => {
            if (e.key === "ArrowLeft") go(1);
            if (e.key === "ArrowRight") go(-1);
          }}
        >
          <div className="detail__topbar">
            <span className="detail__meta">
              {year ?? "Hackathon"}
            </span>
            <button ref={closeRef} type="button" className="detail__close" onClick={close} aria-label="Close details">
              <kbd>Esc</kbd>
              <Icon name="close" />
            </button>
          </div>

          <h2 id="detail-title" className="detail__title">
            {title}
          </h2>
          {item.note && <p className="detail__note">{item.note}</p>}

          {item.description && <p className="detail__body">{item.description}</p>}
          {item.story && <Story story={item.story} />}

          {item.stack?.length > 0 && (
            <div className="detail__section">
              <span className="detail__section-label">Built with</span>
              <ul className="detail__stack" aria-label="Stack">
                {item.stack.map((s) => (
                  <li key={s}>{s}</li>
                ))}
              </ul>
            </div>
          )}

          {item.images?.length > 0 && (
            <div className="detail__images">
              {item.images.map((src) => (
                <img key={src} src={src} alt={`${title} ${item.title ? "screenshot" : "team photo"}`} loading="lazy" />
              ))}
            </div>
          )}

          <div className="detail__links">
            <a className="seal-link" href={repo} target="_blank" rel="noopener noreferrer">
              <span aria-hidden="true">開拓</span>
              {item.repoUrl ? "Open repository" : "Open GitHub"}
            </a>
            {item.liveUrl && (
              <a className="seal-link seal-link--ghost" href={item.liveUrl} target="_blank" rel="noopener noreferrer">
                Open live project ↗
              </a>
            )}
          </div>

          {index >= 0 && ALL_PROJECTS.length > 1 && (
            <nav className="detail__browse" aria-label="Other projects">
              <button type="button" className="detail__nav-btn" onClick={() => go(1)} disabled={index >= ALL_PROJECTS.length - 1}>
                ← Next project
              </button>
              <span className="detail__count">
                {index + 1} of {ALL_PROJECTS.length}
              </span>
              <button type="button" className="detail__nav-btn" onClick={() => go(-1)} disabled={index <= 0}>
                Previous project →
              </button>
            </nav>
          )}
        </article>
        <canvas className="lift__card" aria-hidden="true" />
      </div>
    </dialog>
  );
};

const HitButtons = () => {
  const phase = useStore((s) => s.phase);
  const spread = useStore((s) => s.spread);
  const hits = useMemo(() => {
    if (phase === PHASE.READING) {
      const s = book.spreads[spread - 1];
      if (!s) return [];
      return [s.right, s.left].flatMap((page) =>
        (book.pages[page]?.blocks ?? [])
          .map((block, index) => ({ block, index }))
          .filter(({ block }) => block.action)
          .map(({ block, index }) => ({ key: `${page}:${index}`, page, rect: block.rect, label: block.label, action: block.action }))
      );
    }
    if (phase === PHASE.BOOK_CLOSE) {
      return BACK_SEALS.map((seal, i) => ({ key: `seal:${i}`, page: -1, rect: null, label: `${seal.label} (opens in a new tab)`, action: { type: "link", href: seal.href } }));
    }
    return [];
  }, [phase, spread]);

  return (
    <div className="hit-layer">
      {hits.map((hit) => (
        <button
          key={hit.key}
          type="button"
          className="hit-region"
          aria-label={hit.label}
          ref={(el) => {
            if (el) return hitElements.set(hit.key, el);
            hitElements.delete(hit.key);
            if (useStore.getState().focusedHit?.key === hit.key) useStore.setState({ focusedHit: null });
          }}
          onClick={() => activateHit(hit.action)}
          onFocus={() => useStore.setState({ focusedHit: hit.rect ? hit : null })}
          onBlur={() => useStore.setState({ focusedHit: null })}
        />
      ))}
    </div>
  );
};

const chapterOf = (page) => [...book.toc].reverse().find((entry) => entry.pageIndex <= page) ?? book.toc[0];
const CHAPTER_STARTS = new Set(book.toc.map((entry) => entry.pageIndex));

const ForeEdge = () => {
  const spread = useStore((s) => s.spread);
  const busy = useStore((s) => s.busy);
  const singlePage = useStore((s) => s.singlePage);
  const pageSide = useStore((s) => s.pageSide);
  const [preview, setPreview] = useState(null);
  const strip = useRef();
  const count = book.spreadCount;

  const spreadAt = (clientX) => {
    const rect = strip.current.getBoundingClientRect();
    const fromRight = (rect.right - clientX) / rect.width;
    return Math.min(count, Math.max(1, Math.floor(fromRight * count) + 1));
  };
  const onPointerDown = (e) => {
    strip.current.setPointerCapture(e.pointerId);
    setPreview(spreadAt(e.clientX));
  };
  const onPointerMove = (e) => {
    if (e.buttons) setPreview(spreadAt(e.clientX));
  };
  const onPointerUp = (e) => {
    const target = spreadAt(e.clientX);
    setPreview(null);
    if (target !== spread) director.jump(target);
  };
  const onKeyDown = (e) => {
    const step = { ArrowLeft: 1, ArrowUp: 1, ArrowRight: -1, ArrowDown: -1, Home: -count, End: count }[e.key];
    if (!step) return;
    e.preventDefault();
    e.stopPropagation();
    director.jump(Math.min(count, Math.max(1, spread + step)));
  };

  const shown = preview ?? spread;
  const s = book.spreads[shown - 1];
  // a jump lands on the right-hand page, so that is the one a drag previews
  const page = singlePage ? s[preview ? "right" : pageSide] : s.left;
  const chapter = chapterOf(page);
  const ribbonRight = `${((shown - 0.5) / count) * 100}%`;

  return (
    <div className="foredge">
      <div
        ref={strip}
        className={`foredge__strip ${busy ? "is-busy" : ""}`}
        role="slider"
        tabIndex={0}
        aria-label="Spread"
        aria-valuemin={1}
        aria-valuemax={count}
        aria-valuenow={spread}
        aria-valuetext={`${singlePage ? `Page ${page + 1}` : `Pages ${s.right + 1} and ${s.left + 1}`}, ${chapter.title}`}
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={onPointerUp}
        onKeyDown={onKeyDown}
      >
        {book.pages.map((page) => (
          <span
            key={page.index}
            className={`foredge__page ${CHAPTER_STARTS.has(page.index) ? "is-chapter" : ""} ${page.spread === shown ? "is-open" : ""}`}
          />
        ))}
        <span className="foredge__ribbon" style={{ right: ribbonRight }} aria-hidden="true" />
      </div>
      <p className="foredge__caption" aria-hidden="true">
        <span className="foredge__chapter">{chapter.title}</span>
        <span className="foredge__pages">
          {singlePage ? `Page ${page + 1}` : `Pages ${s.right + 1}–${s.left + 1}`} of {book.pageCount}
        </span>
      </p>
    </div>
  );
};

const PageIndicator = () => {
  const phase = useStore((s) => s.phase);
  const spread = useStore((s) => s.spread);
  const singlePage = useStore((s) => s.singlePage);
  const pageSide = useStore((s) => s.pageSide);
  if (phase !== PHASE.READING && phase !== PHASE.DIRECT_JUMP) return null;
  const s = book.spreads[spread - 1];
  const atEnd = spread >= book.spreadCount && (!singlePage || pageSide === "left");
  const atStart = spread <= 1 && (!singlePage || pageSide === "right");
  return (
    <nav className="pager" aria-label="Pages">
      <button type="button" className="pager__btn" onClick={director.next} aria-label={atEnd ? "Close the book" : "Next page"}>
        <Icon name="left" />
        <span>{atEnd ? "Close" : "Next"}</span>
      </button>
      <ForeEdge />
      <button type="button" className="pager__btn" onClick={director.prev} disabled={atStart} aria-label="Previous page">
        <span>Back</span>
        <Icon name="right" />
      </button>
      <p className="sr-only" aria-live="polite">
        {singlePage ? `Page ${pageSide === "right" ? s.right + 1 : s.left + 1}` : `Pages ${s.right + 1} and ${s.left + 1}`} of {book.pageCount}
      </p>
    </nav>
  );
};

const StagePrompts = () => {
  const phase = useStore((s) => s.phase);
  const busy = useStore((s) => s.busy);
  if (phase === PHASE.COVER_INSPECT && !busy) {
    return (
      <div className="stage-prompt">
        <button type="button" className="cta" onClick={director.open}>
          <span className="cta__kanji" aria-hidden="true">
            開く
          </span>
          <span>Open the book</span>
        </button>
        <button type="button" className="text-link" onClick={director.escape}>
          Put it back on the shelf
        </button>
      </div>
    );
  }
  if (phase === PHASE.BOOK_CLOSE && !busy) {
    return (
      <div className="stage-prompt">
        <button type="button" className="cta" onClick={director.returnToShelf}>
          <span className="cta__kanji" aria-hidden="true">
            戻す
          </span>
          <span>Return to shelf</span>
        </button>
        <button type="button" className="text-link" onClick={director.reopen}>
          Read again
        </button>
      </div>
    );
  }
  return null;
};

const Chrome = () => {
  const muted = useStore((s) => s.muted);
  const toggleMute = useStore((s) => s.toggleMute);
  const fullscreen = () => {
    if (document.fullscreenElement) document.exitFullscreen?.();
    else document.documentElement.requestFullscreen?.().catch(() => {});
  };
  return (
    <>
      <header className="brand">
        <span className="brand__title">Developer Chronicles</span>
        <span className="brand__sep" aria-hidden="true">/</span>
        <span className="brand__vol">Vol. 1</span>
      </header>
      <div className="controls">
        <button type="button" className="hud-btn hud-btn--index" onClick={() => useStore.setState({ plain: true })}>
          Quick view
        </button>
        {portfolio.links.resume && (
          <a className="hud-btn hud-btn--index" href={portfolio.links.resume} target="_blank" rel="noopener noreferrer">
            Résumé
          </a>
        )}
        <button type="button" className="hud-btn" onClick={toggleMute} aria-label={muted ? "Turn sound on" : "Mute sound"} aria-pressed={muted}>
          <Icon name={muted ? "muted" : "sound"} />
        </button>
        <button type="button" className="hud-btn hud-btn--fullscreen" onClick={fullscreen} aria-label="Toggle fullscreen">
          <Icon name="fullscreen" />
        </button>
        <button type="button" className="hud-btn" onClick={() => useStore.setState({ help: true })} aria-label="How to read this book">
          <Icon name="help" />
        </button>
      </div>
    </>
  );
};

const PhaseAnnouncer = () => {
  const phase = useStore((s) => s.phase);
  const text = {
    SHELF_AMBIENT: "A library shelf. The glowing green volume is the portfolio. Press Enter to take it.",
    COVER_INSPECT: `${portfolio.name}, Developer Chronicles volume 1. Press Enter to open.`,
    READING: "Book open. Left arrow turns forward, right arrow turns back.",
    BOOK_CLOSE: "Back cover. Links to GitHub, LinkedIn, LeetCode and email are available."
  }[phase];
  return (
    <p className="sr-only" aria-live="polite">
      {text ?? ""}
    </p>
  );
};

export function Overlay() {
  const veil = useRef();
  const opened = useStore((st) => st.sceneReady);
  useEffect(() => registerVeil(veil.current), []);
  return (
    <div className={`overlay ${opened ? "" : "overlay--inking"}`}>
      <div className="vignette" aria-hidden="true" />
      <div className="grain" aria-hidden="true" />
      <div ref={veil} className="veil" aria-hidden="true" />
      <HitButtons />
      <Chrome />
      <PageIndicator />
      <StagePrompts />
      <HintToast />
      <StatusToast />
      <HelpModal />
      <DetailModal />
      <PhaseAnnouncer />
      <Loader />
    </div>
  );
}
