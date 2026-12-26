# Developer Chronicles, Vol. 01

An interactive 3D portfolio for **Mohith Sai Vulisi**, built as a manga volume (tankōbon) on a library shelf. Take the glowing green book, open it, and read it right to left.

Vite · React 18 · React Three Fiber · drei · GSAP · Zustand · Tailwind. No backend; every page, cover and sound is generated in code from the content file and the pictures in `public/assets`.

## Run it

```bash
npm install
npm run dev        # http://localhost:5173
npm run build      # production bundle in dist/
npm run preview    # serve dist/ locally
```

Node 18+.

## Deploy

- **Vercel:** import the repo; it detects Vite. Build `npm run build`, output `dist`.
- **Netlify:** build command `npm run build`, publish directory `dist`.
- Any static host works: upload the contents of `dist/`.

## Add to the book (edit `src/content/portfolio.js` only)

1. **Project:** add `{ title: "Name", note: "optional" }` to the right year's `projects`.
2. **Hackathon:** add `{ name: "Event", note: "optional" }` to `hackathons`. With `images`, its card opens a popup.
3. **Certificate:** add `{ name: "Course", issuer: "optional", certificateUrl: "optional" }` to `certificates`.
4. **New year:** push `{ label: "3rd year", projects: [ ... ] }` onto `years`; the "to be continued" page at the end moves on to the next year by itself.
5. Optional per item: `description`, `line` (the sentence printed on its page), `stack: []`, `repoUrl`, `liveUrl`, `images: []`, `crop` (which part of the picture to print) and `story` (its own pages; see Kavach). Each story beat names a drawing in `ART` (`src/textures/pageRenderer.js`) and a picture of it for the Quick view, `public/assets/story/<art>.webp`. Pages, table of contents, page numbers and page count all re-flow on their own.

The résumé is `public/Mohith-Sai-Vulisi-Resume.pdf`, linked from `links.resume`; `award` sets the line on the cover.

Photos and the cover reel live in `public/assets` and are listed under `media` in the same file. Remove any entry and that panel falls back to procedural ink art.

## Reading controls

| | Mouse / trackpad | Touch | Keyboard |
|---|---|---|---|
| Take the book | click the glowing spine | tap | Enter |
| Open | click the cover | tap | Enter |
| Next page | click the left page, or drag its edge right (hovering the edge lifts the corner) | swipe right | ← |
| Previous page | click the right page | swipe left | → |
| Jump | a chapter in the contents, or click/drag the fore-edge strip at the bottom | tap | Tab to it, Enter; arrows on the strip |
| Step back | | | Esc |

Reading progresses right to left like a printed manga: the right-hand page comes first, and each leaf lifts from the left stack and lands on the right. Portrait screens show one page at a time and pan right → left before turning.

"Quick view" (top right) shows the same content as an editorial monograph index. Browsers without WebGL get it automatically.

## How it is put together

```
src/content/portfolio.js   the only file to edit
src/content/layout.js      turns the arrays into pages, spreads and the table of contents
src/store/useStore.js      finite state machine (illegal transitions are ignored) + animated values
src/scene/director.js      every GSAP timeline: dolly, open, turns, log-staggered jumps, rewind
src/scene/HeroBook.jsx     covers, leaves, paper blocks, picking, drag/swipe/pinch, glow, reel
src/scene/Leaf.jsx         page material: curl shader spliced into MeshStandardMaterial
src/shaders/pageCurl.*     exact arc-length curl (no stretching, no self-intersection)
src/scene/CameraRig.jsx    P(s) = lerp + arc·sin(πs), T(s) = lerp; lookAt, never Euler tweens
src/scene/Bookshelf.jsx    puts the library and its dust in the scene
src/scene/library/         the library: geometry.js models it, lights.js lights it, material.js draws the surfaces, spines.js letters the books
tools/bake/                path-traces the library's light map (see "Baked light")
src/scene/Effects.jsx      the render pipeline: cached room, reprojection, focus pull, adaptive resolution
src/textures/              canvas manga renderer, cover/spine art, sliding-window texture cache
src/audio/sfx.js           Web Audio foley (paper, cover, stamps) with panning and room reverb
src/ui/                    HUD, fore-edge navigator, plain version, cursor
```

### Why it runs at 60 fps on integrated graphics

The library never changes, so it is not redrawn. On load it is rendered once per viewpoint (on the shelf, and in front of it) into a colour + depth texture, with a surface shader that would be far too expensive to run every frame. Each frame paints that capture on a single quad, reprojected through the plane of the shelf so mouse sway, page pans and pinch zoom stay correct, and writes its depth so the live book and dust are still hidden behind the shelf where they should be. Only the book, its glow and the dust are drawn for real. While the camera flies between the two viewpoints, both captures are projected onto the shelf's real geometry without any lighting, so the flight runs at full resolution.

Depth of field is a blurred copy of the near capture, so the focus pull on arrival is a crossfade. The glow around the spine is an additive halo rather than a bloom pass, tone mapping (AgX) happens in the renderer, and grain and vignette are CSS layers. Measured on integrated graphics at 2000×1125: 71 ms per frame before, about 8 ms on the shelf and 12 ms while reading after.

Photos are inked and the first spreads uploaded behind the loader; later pages render in idle time and wait while a page is turning, so a turn never stalls. If the frame rate drops, only the canvas resolution adapts; textures are never rebuilt.

The opening is one brush stroke and one shader. The loading circle is painted bristle by bristle in a worker (`src/ui/enso.js`), because the main thread is busy drawing pages; then `src/scene/ink.js` bleeds ink out of it across the paper until the library shows through. It only draws while the ink is moving.

Pages ink themselves the first time they are read: line work, then shading, then colour. The leaf shader (`src/shaders/pageCurl.frag.glsl`) works all three out from the finished page texture, so nothing is drawn twice, and `motion.inked` holds each page's progress.

Opening a project lifts its printed card off the page. `src/ui/lift.js` cuts the card out of the page texture and unfolds it into the detail panel in one GSAP timeline; closing plays it backwards. The page shows bare paper where the card was, and the 3D scene stops redrawing until it returns.

The spine's pulse follows `I(t) = 1.8 + 2.4(1 + sin ωt)/2`, with ω easing between 3.2 and 6.4 rad/s on hover.

### Baked light

Sunlight through the window bars, soft shadows and the colour that bounces between the books are traced ahead of time by a small path tracer and saved as `public/assets/library-light.webp`. Changing the shape, place or colour of anything in `geometry.js`, or anything in `lights.js`, needs a new bake, or shadows fall where things used to be:

```bash
node tools/bake/bake.mjs      # needs gcc and ffmpeg; about 6 minutes on a 4-core laptop. "bake.mjs 4" gives a rough one in 90 seconds
```

## Known limitations

- The leaves are modelled as thick slabs so the volume has a believable spine; with a small page count each turn moves a visible step of paper.
- Clicks and hovers are resolved on the resting page planes, so a page cannot be clicked while it is mid-turn.
- Pages render on the client the first time a spread comes near; on a slow phone a far jump can show plain paper for a moment before the ink lands.
- The cached room only holds what each viewpoint could see. The flight to and from the shelf is covered by the two captures; a new, larger camera move would need its own capture.
- The live hero book is not in the room captures or the light map, so on the shelf it does not shade its neighbours.
- Page art uses Google Fonts. Offline, the canvas falls back to system fonts.
- Turning very fast lets several curling leaves overlap briefly in the air.
