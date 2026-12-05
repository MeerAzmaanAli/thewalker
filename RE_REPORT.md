# Santioni Spirits — Reverse-Engineering Report

**Site:** https://santionispirits.com/ — "Cocktails to Indulge Now, Atone Later"
**Analysed:** 2026-12-04 (evening, IST) — passive analysis only
**Method:** REA 7.0.0 (`rea inspect-web-page`, `rea analyze-web-bundle`, `rea analyze-javascript-application`), direct `curl` inspection of the homepage, JS bundle and data files, and headless-Chromium observation via CDP.
**Deliverable folder:** `~/workspace/reverse-engineering/santionispirits/` (this file, plus the raw evidence files listed in §11)

> **Scope note.** No login, no form submission, no age-gate bypass, no attack. Everything below comes from publicly fetched files and from reading the site's own shipped code. `robots.txt` allows all crawlers (`User-agent: * / Allow: /`).

> **Status tags used throughout:** ✅ **Verified** = observed directly in a fetched file, header, or live DOM. 🔶 **Inferred** = strongly implied by code/data but not seen running. ❓ **Unknown** = could not be determined from the evidence available.

---

## 0. Executive summary

Santioni Spirits is a **single-page, WebGL-driven brand experience** — not a shop, not a CMS site. The entire site is one HTML shell, one 2 MB JavaScript bundle, and one 270 KB JSON data file. There are no product pages, no checkout, no blog: the whole site is a **vertical scroll-driven animated comic** (an 18-scene 3D story of a wandering saint discovering three bottles of liqueur), ending in a product carousel and a retailer list that is currently empty.

| Question | Answer |
|---|---|
| **Platform** | Hydrax 1.1.20 — Active Theory's own creative-web platform (Hydra framework). Not WordPress / Shopify / Next.js / React. |
| **Hosting / CDN** | Fastly CDN (`X-Served-By: cache-*`, `X-Cache: HIT`); `Cache-Control: max-age=3600`. Origin unknown. |
| **Rendering** | Custom WebGL engine (Hydra), **not Three.js**; custom shader/particle/fluid systems; MSAA post-processing composite ("NUKE"). |
| **The comic** | 18 scenes in a fixed full-screen canvas; the 3D camera travels vertically as you scroll; panels reveal via **shader clipping** driven by lerped scroll position. No GSAP, no Lenis, no ScrollTrigger-from-GSAP — Hydra's own scroll system. |
| **Content data** | `assets/data/uil.1782836328290.json` — 270 KB, 3,612 keys: every scene, mesh, texture, shader and text spec is data-driven. |
| **Assets** | 3D geometry (`.bin`/`.json` meshes), KTX2/Basis-compressed textures from a Google Cloud Storage bucket (`storage.googleapis.com/at-uil-assets/santioni`), self-hosted fonts. |
| **Audio** | Word-timed voiceover (18 segments, ~150 s) + ambient "drone" crossfades per scene + interaction sounds. Voiceover only, no music bed named. |
| **Analytics** | Google Analytics 4 (`G-L7LC5PPCFS`) via gtag.js; Active Theory geo-lookup Cloud Function for cookie consent. No Shopify/Klaviyo/Mailchimp/HubSpot. |
| **Age gate** | Client-side full-screen overlay (Yes/No GLUI buttons); the story root is `inert` until consent. **Not bypassed; observed from code/CSS only.** |
| **Compatibility** | Hard gate: WebGL + GPU blocklist + minimum browser versions. **SwiftShader/software GL is blocklisted** — which is why this VM's headless Chrome was redirected to `/unsupported` and the comic could not be observed running live here (see §1). |

---

## 1. Method and limitations

### What was done
- `curl` fetch of `/`, `/robots.txt`, `/sitemap.xml`, `/unsupported`, `/fallback`, the JS bundle, the UIL data file, the voiceover timestamps, and asset headers.
- REA `inspect-web-page` (evidence `rea-inspect-web-page-evidence.json`, 2.1 MB, 10 s observation, evidence_id `ev_33d23195…`): page loaded, 70 DOM nodes at attach, 3 scripts, 2 resources in-window.
- REA `analyze-web-bundle` twice (first run hit the 30 s per-script deadline on the 2 MB bundle; second run `--analysis-timeout-ms 180000`, evidence `rea-web-bundle-evidence-long.json`): 2 scripts observed/analysed, 0 routes/endpoints recovered.
- REA `analyze-javascript-application` on the downloaded `app.js` (evidence `rea-js-analysis-evidence.json`): completed with a resource constraint ("member-mutation analysis scheduled more than 524288 alias states"), 0 routes, coverage partial.
- Headless Chromium (Playwright build, Chrome/156) via CDP through a local forward proxy (this VM's egress needs an authenticated proxy; Chrome also needs `--ignore-certificate-errors` here). Live DOM captured at boot: 32 nodes (`BODY > NOSCRIPT + DIV#Stage > DIV.GLA11y`), no canvas yet.
- Static analysis of the downloaded `app.js` (2,086,900 bytes, minified, no source map) and `uil.json` with Python/regex — this is where most of the comic detail comes from.

### What could NOT be observed live — and why
✅ **Verified:** this VM's headless Chrome reports a SwiftShader software-GL renderer string (`ANGLE (Google, Vulkan 1.3.0 (SwiftShader Device (Subzero)…))`). The site's compatibility gate (`GPUBlocklist.match()` — see §9) blocklists "swiftshader", so after the boot sequence the page redirected to `/unsupported` (screenshot `live-screenshot.png` shows the Santioni logo + "YOUR BROWSER IS NOT SUPPORTED" on black). The page initially loads normally (app.js 368 KB transferred, uil.json 23 KB, VO timestamps 6 KB, `hydra-thread.js` × 4 Web Workers, gtag, geo lookup) — then the gate fires.

**Consequence:** the comic's panels were **never seen running live**. Everything in §5 about how the comic behaves in motion rests on static code + data (the bundle, the UIL JSON, the homepage CSS) plus the observed boot sequence — it is internally consistent and cross-checked in several places, but it is not a screen recording. A re-check on a machine with a real GPU would confirm the visual behaviour.

---

## 2. Tech stack and hosting

### 2.1 Platform — Hydrax 1.1.20 (Active Theory)
✅ **Verified** — the homepage inline script sets:
```js
window.CREATED_WITH_HYDRAX = "1.1.20"
window._CONFIG_ = '{"USE_CACHED_FILE":true,"ENABLE_UIL_CMS":false,"ENV":"production","PROD":true,"CACHE":1782836328290,"UIL_ID":"santioni","USE_PUBLISHED_UIL_FOR_ENVS":[]}'
```
`CACHE: 1782836328290` is a Unix-ms timestamp (~2026-06-30) used as a cache-buster in the asset filenames (`app.1782836328290.js`, `uil.1782836328290.json`). `ENABLE_UIL_CMS: false` means the content is baked into the shipped JSON, not fetched from a live CMS at runtime.

Hydrax is Active Theory's publishing platform, built on their internal JavaScript framework **Hydra**. Public corroboration: Active Theory told the Webby Awards their site is "built with WebGL using an internal JavaScript framework, Hydra" (webbyawards.com/crafted-with-code/active-theory). The bundle's own strings point the same way: `at-services` Cloud Functions, `at-uil-assets` GCS bucket, `activetheory` references, `UIL_ID: "santioni"`.

### 2.2 Hosting / CDN — Fastly
✅ **Verified** — response headers on `/` and on every asset:
```
X-Served-By: cache-bfi-krnt7300032-BFI   (homepage; other assets served from cache-mia-*, cache-dfw-*)
X-Cache: HIT
X-Timer: S...
alt-svc: h3
Cache-Control: max-age=3600
```
Homepage: 32,519 bytes, `Last-Modified: Tue, 30 Jun 2026 16:19:09 GMT`, ETag present. All assets carry `Cache-Control: max-age=3600` and ETags, and serve `Accept-Ranges: bytes`. The origin server is not identifiable from headers (Fastly hides it).

### 2.3 What it is NOT
✅ **Verified** (0 hits in the 2 MB bundle): no WordPress, Shopify, Next.js, React, Vue, Angular, GSAP, Lenis, Framer Motion, Three.js (`WebGLRenderer`, `ShaderMaterial`, `MeshStandardMaterial` all 0 hits; `window.THREE` is not a global). The bundle is one self-contained app: Hydra's own renderer, cameras, GLTF parsing (hand-rolled, 6 `GLTFLoader` hits), shader system, and particle/fluid/GPGPU subsystems.

### 2.4 Entry point
✅ **Verified** — `homepage.html` (32,519 bytes) is a thin shell: meta/OG tags, the `CREATED_WITH_HYDRAX`/`_CONFIG_` inline script, the `ssgCopy` JSON (see §7), and script tags loading the bundle. The app then fetches `assets/data/uil.1782836328290.json` and `assets/data/vo/all_timestamps.json`, and boots the `Story` fragment (`entryPointData: "Story"`, `loaderData: {fragment: "LoaderView", assets: "shaders"}`).

---

## 3. Site structure

✅ **Verified** — there is effectively **one page**.

- `/` — the whole experience (single-page app).
- `/sitemap.xml` — lists **only the homepage**.
- `/robots.txt` — `User-agent: * / Allow: /` (everything allowed).
- `/unsupported` — a separate static page (51,331 bytes, `live-screenshot.png` target; `<meta name="robots" content="noindex">`, title "Not Supported", dark `#121212` background, Charles Rosie font, Santioni logo + "YOUR BROWSER IS NOT SUPPORTED"). Served when the compatibility gate fails.
- `/unsupported.html` — 301 → `/unsupported`.
- `/fallback` — returns the **same 32,519-byte HTML shell as `/`** (byte-identical file, `fallback.html`). This is the second redirect target in the gate code (`./fallback`); the app shell is served for it and the app decides what to show. 🔶 Inferred: an SPA-style fallback route.
- No other routes were found in the bundle, the sitemap, or REA's analysis (0 routes in both REA evidence files). There is no `/products`, `/shop`, `/about`, or `/contact` route — the "pages" are **scenes inside the one scroll**, not URLs.

Navigation inside the experience is the fixed `HeaderMenu` (top-right) and a custom WebGL scrollbar (see §5.2). The footer scene (`FooterScene`, order 17) carries the privacy-policy link and Instagram link.

---

## 4. JavaScript bundles and libraries

| File | Size | Role |
|---|---|---|
| `assets/js/app.1782836328290.js` | 2,086,900 bytes | The entire app (Hydra runtime + site code, minified, **no source map** — no `sourceMappingURL`) |
| `assets/js/hydra-thread.js` | ~4 KB × 4 | Web Worker script, loaded 4× (parallel asset/texture work) |
| `assets/data/uil.1782836328290.json` | 270,255 bytes | All content: scenes, meshes, textures, shaders, text (the "UIL" data model) |
| `assets/data/vo/all_timestamps.json` | 102,900 bytes | Voiceover word timings |
| `gtag.js?id=G-L7LC5PPCFS` | external | Google Analytics 4 |

✅ **Verified** — libraries/frameworks actually present in the bundle:
- **Hydra** (own framework: `Hydra`, `HydraCSS`, `Frag3D`, `Element`, `XComponent`, `GLUI`, `GLUIElement`, `GLUIText`, `GLUIButton`, `XText`, `NukePass`, `Renderer`).
- **Proton** (particle engine): `proton.uilInput`, `proton.behavior`, `ProtonTube`, `ProtonAntimatter`, `DrawnParticles`, `DrinkBlobParticles`, `LeafParticles`.
- **Basis Universal / KTX2** (`BasisModule.KTX2File`) for GPU texture transcoding.
- **Firebase** — `Firebase.boot` exists but runs **only if `firebaseData` is present in the loader data**; none was observed. 🔶 Inferred: dormant / not used on this site.
- **Mouse Fluid** (`InteractiveWater`, `WaterHandShader`, `mousefluid`) — interactive fluid simulation following the pointer.
- **GPGPU** (`GPUCompute`).

✅ **Verified absent:** GSAP (0 hits), Lenis, Framer Motion, Three.js, jQuery, Lottie. The 17 `ScrollTrigger` hits in the bundle are **Hydra's own** per-component scroll-trigger system, not GSAP's plugin (see §5.4).

---

## 5. THE COMIC — the vertical animated scroll story (centrepiece)

### 5.1 What the comic is
✅ **Verified** — the site is one continuous scroll story, **18 scenes in a fixed order**, telling a saint/pilgrim fable that ends at the product. The voiceover (`vo/all_timestamps.json`, 18 segments, ~150 s total, word-level start/end times) narrates it:

| # | Scene (class) | Story beat (from VO segments) |
|---|---|---|
| 0 | `WanderScene` | Wandering in mist; whispers; a glimpse |
| 1 | `ProfileScene` | The saint removes his hood |
| 2 | `ApproachScene` | Determination; approaching the ominous structure |
| 3 | `NearScene` | The structure; the portal |
| 4 | `HandScene` | Hand reaches forward |
| 5 | `TargetScene` | The portal as target |
| 6 | `TransitionScene` | Stepping through |
| 7 | `CathedralScene` | Awakening in an exalted room |
| 8 | `DrinkSelectionScene` | The pedestal; **three Santioni bottles** |
| 9 | `DrinkPourScene` | Drinks one of three flavours — mint / orange / marshmallow (chocolate & cream) |
| 10 | `AntiGravityScene` | A beam of light lifts him; he floats |
| 11 | `PillarCrumbleScene` | Shattering stone; red sky |
| 12 | `ColosseumScene` | The arena under the red sky |
| 13 | `TasteScene` | Tasting notes |
| 14 | `CollectionScene` | The collection |
| 15 | `ProductsScene` | Product carousel — choose a flavour |
| 16 | `RetailScene` | Where to buy (retailer list — **currently empty**) |
| 17 | `FooterScene` | Footer / links |

✅ **Verified** — the order is explicit in code (`app.js` @1749098, the `Story` class): each scene is initialised with `AppState.createLocal({order: N})`, 0–17 exactly as above. The three flavours have their own geometry files (`mintChocolateAndCream-*.bin`, `orangeChocolateAndCream-*.bin`, `marshmellowCoffeeAndCream-*.bin` — note the "marshmellow" spelling in the filenames). VO segment 14 exists in **three variants** (mint default, orange, marshmallow), matching the flavour choice.

Also mounted in the Story: `Header` (fixed menu), a custom `Scrollbar`, `AudioToggleGl`, `CookieBannerRoot`, `RotatePrompt` (rotate-phone prompt), `HeaderMenu`.

### 5.2 DOM structure — how the comic sits on the page
✅ **Verified** (homepage inline CSS + live DOM at boot + bundle):

```html
<body>
  <noscript>…</noscript>
  <div id="Stage">                 <!-- the app root; fills the viewport -->
    <div class="GLA11y">…</div>    <!-- accessibility layer -->
    <!-- after boot: a WebGL <canvas> (the 3D world) + DOM overlays -->
  </div>
</body>
```

Key CSS facts (from the homepage's inline `<style>`):
- `html, body, #Stage { overflow: hidden; height: 100%; }` — **the page itself never scrolls natively.** The browser window is a fixed viewport; all scrolling is virtual (see §5.3).
- `.Story { position: fixed; top: 0; left: 0; }` — the story container is fixed to the viewport. Its children (the scene containers) get `height: var(--height, 100vh)` and `margin-top/bottom: var(--margin-top/bottom, 0vh)` — each scene is roughly one viewport tall by default, with per-scene height/margin overrides from the UIL data (e.g. `uSceneHeightWorld`: Cathedral = 1.0 viewport, Profile = 1.25 viewports).
- The 3D world is a **single WebGL canvas** (Hydra's `Renderer`: `Renderer.instance`, `Renderer.CLEAR=[0,0,0,1]`, antialias, `preserveDrawingBuffer`, `xrCompatible`, `setPixelRatio`/`setSize`). Everything visual — characters, bottles, cathedral, particles, the scrollbar thumb — is drawn in that canvas.
- **DOM overlays** sit on top of the canvas for text and UI: `XText` components (`.line` / `.word` / `.char` spans, `text-wrap: balance`), `HeaderMenu` (fixed top-right), `FooterUI`, `CookieBanner` (370 px, bottom-right, z-index 99), `AgeGate` (z-index 98, `100dvh`), `ProductsUI` (carousel with left/right text + mobile arrows), `CollectionUI`, `RetailUI`, `TasteUI`, `DrinkPourUI`, `EyesOpenUI`, `HandUI`, `AntiGravityUI`, `AudioToggle`, `Title`, `SelectionIcon`, `RotatePrompt` (`[data-show=true]{display:flex}`).
- The story root div carries the **`inert` attribute** until the age gate is consented (the `AgeGate/ageGateConsent` event removes it) — so the whole comic is inert/unfocusable behind the gate.
- `will-change` is set **dynamically** by HydraCSS to `transform, opacity` only while an element is animating (not left on permanently).
- There are also dev playground components in the bundle (`TextDOMPlayground`, `SplitTextPlayground`) — not visible in production.

**So the layering is:** fixed full-screen WebGL canvas (the world) + fixed DOM layer (text/UI) + a virtual scroll position that drives both. There are no `<img>` comic panels, no video, no SVG panels, no Lottie — the "panels" are 3D scenes in one continuous vertical world.

### 5.3 The scroll engine — custom, virtual, lerped (no GSAP/Lenis)
✅ **Verified** — Hydra's own `Scroll` class (`app.js` @1093944) and the `Story` render loop. This is the heart of the effect:

**1. Virtual scroll.** Wheel, keyboard, and pointer-drag input are captured (`__window.bind("wheel", scroll)`; IE uses body wheel; `Story.scrollToTop` exists) and fed into a `Scroll` object that keeps its own position — the browser's native scroll position is not used for the story (the page is `overflow:hidden`). The controller's state:
```js
this.x = 0, this.y = 0, this.max = {x:0, y:0}, this.delta = {x:0,y:0}, this.enabled = true
_scrollTarget = {x:0, y:0}, _scrollInertia = {x:0, y:0}
```
- **Inertia:** on wheel input the target advances by the wheel delta and an inertia vector is set; each frame the inertia decays `*= 0.9` and keeps adding to the target — the scroll keeps gliding after you stop wheeling.
- **Per-OS/browser delta scaling** (so the feel is consistent): Mac+Firefox line-mode ×4, Mac+Chrome/Safari ×0.33, Windows+Firefox line-mode ×10, Windows+Chrome ×0.25, IE ×1, default ×1.
- **Anti-jitter "block":** if the wheel delta direction flips more than 3 times in a row, scrolling is briefly blocked (`hardBlock`/`block` flags) — this stops trackpad noise from fighting the smoothing.
- **Drag-to-scroll:** pointer drag (`edgeScroll`/`down`/`drag`) moves the target by the pointer offset delta and sets inertia; elements with class `prevent_interactionScroll` opt out.
- The scroll range is `scroll.max.y = storyRoot.div.clientHeight - Stage.height` — the total story height minus one viewport.

**2. The lerp (smoothing).** Every frame the render loop does:
```js
_this.lerpedScrollY = Math.lerp(-scroll.y, _this.lerpedScrollY, _this.lerpDelta)
```
with `Math.lerp(target, value, alpha)` using a **frame-rate-normalised alpha** (`Math.framerateNormalizeLerpAlpha`: `1 - Math.exp(Math.log(1-t) * Render.FRAME_HZ_MULTIPLIER)`) so the smoothing feels the same at 30/60/120 Hz. The smoothing amount is `lerpDelta = Device.mobile ? .9 : .08` — **desktop 0.08 (heavy smoothing: the world lags behind your wheel and glides, the signature "floaty" feel), mobile 0.9 (nearly 1:1, responsive to touch)**. Then `finalScrollY = lerpedScrollY * unitsPerPixelY` converts pixels to 3D world units.

**3. The camera travels.** Instead of moving panels past a fixed camera, **the camera itself moves down the world**:
```js
camera.group.position.y = finalScrollY        // main camera (and the fixed camera too)
composite.uniforms.uScrollY.value = finalScrollY
```
The 18 scenes are stacked vertically in one 3D world; scrolling dollies the camera down past them. `unitsPerPixelY` is recomputed on resize from the camera FOV and distance (`getUnitsPerPixelY(fov, camera.position.z, Stage.width)`), so one screen pixel always maps to the same world distance.

**4. Panels reveal via shader clipping.** Each scene computes, per frame:
```js
scrollProgress = Math.range(-lerpedScrollY, worldBottom - screenHeightWorld - …)
visible = (-lerpedScrollY + screenHeightWorld + paddingBottom > worldBottom)
       && (-lerpedScrollY - paddingTop < worldTop)
```
and the scene's shaders clip geometry with scroll-driven discard uniforms:
```js
uDiscardTop    = (worldTop + scrollY) / screenHeightWorld
uDiscardBottom = (worldBottom + scrollY) / screenHeightWorld
```
As a scene leaves the viewport its fragments are **discarded in the shader** (e.g. the light-beam shader's `uDiscardTop`/`uDiscardBottom` are driven directly from the `Story/scrollY` binding). This is the "panel wipe" — geometry is clipped by the viewport edges in the fragment shader rather than by moving DOM elements.

**5. Per-component scroll triggers (Hydra's own, not GSAP).** Each UI fragment sets `useScrollTrigger = true`, `scrollTriggerOffsetIn = 0.25`, `scrollTriggerOffsetOut = 0.25`; entering the 25% band fires `onInView → animateIn()`, leaving fires `onOutView → animateOut()`, with `computeScrollBounds()` + `startRender(loop)`. Only **1** `IntersectionObserver` exists in the whole bundle — the trigger system is driven by the lerped scroll value, not by the observer.

**6. Text animation.** DOM copy uses the `XText` system: text is split into `.line` / `.word` / `.char` spans (`display:inline-block`, `perspective` on lines) and animated per character/word on in-view. 3D text in the world is data-driven in the UIL JSON (e.g. `font: PPNikkeiMaru-Ultrabold, size: 0.0224, color: #C82924, align: center`) and rendered with MSDF (signed-distance-field) textures (`_txtSDF` keys in UIL).

### 5.4 Animation mechanism — summary table
| Mechanism | Implementation |
|---|---|
| Scroll library | **None external.** Hydra's own `Scroll` class (virtual scroll + target + inertia + per-OS delta scaling) |
| Scrubbing / progress | `scrollProgress` per scene = linear remap of lerped scroll (`Math.range`/`Math.map`, optional clamp; `Math.smoothStep` helper) |
| Snap points | None found — continuous scrub, no snapping |
| Pinning | No DOM pinning; the **camera** is effectively pinned to the scroll (camera Y = scroll Y) |
| Canvas vs DOM | **Canvas (WebGL) for the world**; DOM for text/UI overlays; GLUI for in-canvas UI (buttons, scrollbar) |
| Panels | Not images — **3D scenes** (meshes + PBR shaders + particles) stacked vertically in one world |
| Panel transitions | Shader discard (`uDiscardTop`/`uDiscardBottom`) + per-scene `scrollProgress` driving object animation |
| Parallax | Inherent: the camera moves through a 3D world, so foreground/background layers move at different rates; plus per-scene `scrollProgress`-driven object motion |
| Text | `XText` split-text (line/word/char spans) for DOM; MSDF 3D text in-canvas |
| Post-processing | `World.NUKE` composite pass (MSAA samples, `blurFX`, `forceWebGL1`, `enableWorldNukeMSAA`) with grain textures: `tLines` (`assets/images/story/lines.jpg`), `tNoise` (`clouds_noise.png`), `tBlueNoise` (`bluenoise/bluenoise0.png`); uniforms `uAgeGate`, `uLoaderFinished`, `uMenuHover`, `uDPR`, `uScrollY` |
| Particles | Proton engine (`ProtonTube`, `ProtonAntimatter`, `DrawnParticles`, `DrinkBlobParticles`, `LeafParticles`) |
| Fluid | `Mouse Fluid` / `InteractiveWater` following the pointer (enabled via `Tests.useFluid()`) |
| GPGPU | `GPUCompute` |

### 5.5 Assets — what the comic is made of
✅ **Verified** (UIL JSON counts + asset headers + bundle strings):

- **Geometry:** `.bin` / `.json` meshes under `assets/geometry/` — bottle, glass, cathedral, colosseum, saint poses, steps, portal, moon, landscape, pillar fracture (fracture pieces for the crumbling scene). **521 `MESH_Element_` mesh instances** across the UIL data.
- **Textures:** 269 `.png`, 86 `.jpg`, 56 `.json`, 2 `.hdr` referenced in UIL. Served **two ways**: some from the site's own origin (`assets/images/...`), most via a **Google Cloud Storage bucket** — texture entries carry `prefix: 'https://storage.googleapis.com/at-uil-assets/santioni'` and a relative `src`. Textures are **KTX2 / Basis Universal** compressed: the bundle fetches `${data.path}/${fileName}-${ext}.ktx` and parses with `BasisModule.KTX2File` (UASTC/ETC1S) — i.e. GPU-compressed textures transcoded in the browser, not plain PNGs/JPGs at runtime.
- **Shaders:** GLSL source embedded as strings in the UIL JSON. Shader families (instance counts): StaticObjectBaseShader 178, ShadowShader 85, DrinkSelectionBottleShader 63, StaticCharacterBaseShader 46, PortalShader 23, PillarFractureShader 19, GlassPBR 18, LightBeamShader 17, TextAnimatedShader 17, CathedralFloorShader 15. **PBR pipeline**: `BottlePBR`, `GlassPBR`, `LabelPBR` with `_txtMRO` (metalness-roughness-occlusion), `_txtNormal` (normal maps), `_txtEnvDiffuse` / `_txtEnvSpecular` (image-based lighting env maps), `_txtLUT` (colour-grading lookups). One texture entry even carries `hotreload: true` — a dev artifact left in the production data.
- **Fonts (self-hosted, `assets/fonts/`):** Charles Rosie Regular, PPNikkeiMaru-Regular, PPNikkeiMaru-Ultrabold, GT-Era-Text-Light (woff2/woff/otf). Example: `CharlesRosie.woff2` = 31,960 bytes, `font/woff2`, Fastly HIT.
- **Images for UI/OG:** `assets/social/og.png` (57,020 bytes) is the social share image; `assets/images/story/lines.jpg` and `clouds_noise.png` are post-processing grain overlays.
- **Loading:** scenes preload their GPU resources when initialised — `_this.preload = async _ => { Global.loader.add(1); await Initializer3D.uploadAll(_this.group); await Initializer3D.uploadAll(_this.layout); Global.loader.trigger(1); }` — i.e. geometry/textures are **uploaded to the GPU up front per scene** (loader-counted), not lazily fetched mid-scroll. The boot loader starts with `loaderData: {fragment: "LoaderView", assets: "shaders"}`. 🔶 Inferred: textures/geometry are fetched early (the 2 MB bundle + 270 KB JSON + KTX2 assets load during the loader), and the scroll itself then only drives already-resident GPU resources — which is why the scroll can stay smooth.

### 5.6 Motion timing — how scroll maps to time
- There is **no timeline** in the GSAP sense and no fixed duration: the comic's "time" is the scroll position itself. Each scene's `scrollProgress` (0→1 across its world span) drives that scene's internal animation — object positions, shader uniforms, light beams, particle emission, and the `XText` in/out animations.
- Audio is the only true clock: the VO word timings (`all_timestamps.json`) are ~150 s of narration, and the ambient **drone crossfades are computed per scene from `scrollProgress`** (`AudioUtils.getMixForScene`; `DRONE_TRANSITION_CONFIG = {approach:{boundStart:0,boundEnd:1}, cathedral:{...}, antiGravity:{boundStart:-.5,boundEnd:.5}, taste:{boundStart:-.25,boundEnd:.5}}`). So the soundscape is also scroll-driven, not time-driven. 🔶 Inferred: the VO is probably triggered by scene visibility (scroll position), not by a playhead — the timestamps exist so the page can sync captions/highlights to the narration.
- Interaction sounds (`AudioConfig` paths): `interactions/antigravity/beam`, `.../speedUp`, `.../spawn`, `.../release`, `interactions/bottle/interact`, `interactions/bottle/levitate`, `one-shots/drinking`, `one-shots/uiClick`, `transitions/crack`.

### 5.7 Mobile / responsive / performance
✅ **Verified:**
- `isMobile = Stage.width < 768` branches everywhere (different `scrollTriggerOffsetIn`, different text alignment/width, `glassRootScale_desktop = 3` vs `glassRootScale_mobile = 2`, scene root `position.z = -1` on mobile). Touch-capable Linux is treated as mobile (`Device.mobile`).
- Touch scrolling uses the same `Scroll` controller via pointer-drag (`edgeScroll`) with `touchScale` instead of the wheel `scale`; `lerpDelta` is 0.9 on mobile (near-direct) vs 0.08 on desktop.
- `RotatePrompt` — a "rotate your phone" prompt (`[data-show=true]{display:flex}`).
- **Performance tiers:** the GPU renderer string is graded into desktop tiers **T0–T5** and mobile tiers **MT0–MT5** (`convert(tier)` → grades A++/A+/A/B/C/D/F; helpers `lt()`/`gt()`/`eq()`/`mobileEq()` gate features per tier). A `?performance` query param renders a results page (with `Mobile.allowNativeScroll()` and native scrolling re-enabled for that page). `Tests.getDPR()` caps pixel ratio; `World.NUKE` MSAA can be disabled per tier; fluid sim is gated by `Tests.useFluid()`.
- **Reduced motion:** ❌ **None found** — 0 hits for `prefers-reduced-motion` in the bundle. The experience does not appear to honour the OS reduced-motion setting.

### 5.8 Rebuild recipe — enough to recreate the effect
For someone rebuilding this effect with standard tools (the Hydra framework itself is proprietary; the pattern below reproduces the behaviour):

1. **One page, no native scroll.** `html,body { overflow:hidden; height:100% }`. A fixed full-screen container holds a WebGL canvas + a DOM overlay layer.
2. **Data-driven scenes.** Define the story as an ordered list of scenes (here 18) in a JSON file: each scene = a set of meshes, textures, shaders, text specs, and a world height (1–1.25 viewports). Load the JSON at boot; build the world from it.
3. **Custom virtual scroll.** Capture `wheel`/`touch`/`keydown`; keep `target` and `position`; each frame `position += (target - position) * alpha` with frame-rate-normalised alpha (desktop ~0.08 for glide, mobile ~0.9). Add decaying inertia (`inertia *= 0.9`) for the glide-after-release. Scale wheel deltas per OS/browser. Clamp `target` to `[0, storyHeight - viewportHeight]`.
4. **Camera travel, not panel movement.** Stack all scenes vertically in one 3D world. Each frame set `camera.position.y = lerpedScroll * unitsPerPixel`, where `unitsPerPixel` comes from the camera FOV and distance so 1 px = constant world units. (Three.js equivalent: a `PerspectiveCamera` on a vertical rail; `unitsPerPixel = 2 * dist * tan(fov/2) / viewportHeightPx`.)
5. **Per-scene progress.** For each scene compute `progress = clamp((scrollY - sceneTop) / sceneHeight)` and `visible` with a padding band; drive the scene's animation (object transforms, shader uniforms, particle rates, DOM text in/out) from that 0→1 value. Trigger text/UI in/out at 25% in/out offsets.
6. **Shader clipping for panel wipes.** Pass `uDiscardTop`/`uDiscardBottom` (viewport-relative scene edges) into the scene shaders and `discard` fragments outside the visible band — this gives the hard wipe as a scene enters/leaves, without moving any DOM.
7. **GPU-compressed textures.** Ship textures as KTX2/Basis (UASTC/ETC1S) and transcode in the browser (Basis Universal transcoder); upload each scene's GPU resources at init with a counted loader, so scrolling never waits on a fetch.
8. **Post-processing composite.** One full-screen pass (the "NUKE" pass): MSAA resolve + film grain (tiled line/noise/blue-noise textures) + scroll-driven uniforms. Add a pointer-following fluid sim if you want the interactive layer.
9. **Scroll-synced audio.** Crossfade ambient drones per scene from `scrollProgress`; trigger VO segments on scene visibility using a word-timing JSON.
10. **Text.** Split DOM copy into line/word/char spans for staggered in/out; render in-world 3D text with MSDF textures.
11. **Gates and fallbacks.** Detect WebGL + GPU (blocklist software renderers) + minimum browser versions; redirect failures to a static "not supported" page. Provide a custom (canvas-drawn) scrollbar and a rotate-phone prompt. Note: this site does **not** implement `prefers-reduced-motion` — add it if you rebuild.
12. **Stack it like they did:** one HTML shell + one JS bundle + one JSON data file, cache-busted by build timestamp, served behind a CDN with short (1 h) cache TTLs and ETags.

---

## 6. Key features and how they work

### 6.1 Age gate (client-side; observed from code/CSS only — NOT bypassed)
✅ **Verified:** a full-screen fixed overlay (`.AgeGate`, z-index 98, `100dvh`) with intro + denied states. On mount it creates Yes/No **GLUI buttons** (`button1 = createFragment(GLUIButton, {text:"Yes"})`). It is shown when `SHOW_AGE_GATE = !Hydra.LOCAL || (Hydra.LOCAL && Utils.query("showAgeGate"))` — i.e. **always on in production**, locally only with `?showAgeGate`. The story root div is `inert` until the `AgeGate/ageGateConsent` event removes it. After assets load, if the gate is needed it animates in; otherwise `Global/loaderFinished` fires. Debug query params seen in code: `noAudio`, `debugAudio`, `noVo`, `noDrones`, `noRetailers`, `showAgeGate`. 🔶 Inferred: consent is presumably stored (cookie/localStorage) on "Yes" — the storage was empty at the pre-gate boot stage observed here, so this was not confirmed.

### 6.2 Cookie / consent notice
✅ **Verified:** `CookieNotice` does a **geo lookup** via `https://us-central1-at-services.cloudfunctions.net/geo` (Active Theory Cloud Function, project `at-services`); on failure it logs `"[CookieNotice] geo lookup failed, treating as non-consent region"`. A live fetch from this VM returned `{}` (empty object). The banner itself is a DOM component (`.CookieBanner`, z-index 99, 370 px wide, bottom-right).

### 6.3 Product / flavour interaction
✅ **Verified:** `DrinkSelectionScene` (order 8) presents the three bottles; `DrinkPourScene` (9) pours the chosen flavour; `ProductsScene` (15) is a carousel (left/right text + mobile arrows, `ProductsUI`); `CollectionScene` (14) shows the collection. The flavour choice changes which VO segment-14 variant plays (mint/orange/marshmallow) and which bottle geometry is shown. There is **no cart, no price, no checkout** anywhere in the code or data.

### 6.4 Store locator / retailers
✅ **Verified:** `RetailUI` renders a retailer list from the data — but the shipped data says `"retailers":[]` (in the homepage's inline `ssgCopy` JSON) and the list is hidden when `data-retailers-length="0"`. So the retailer feature exists in code but has **no retailers configured** in the current build. 🔶 Inferred: the `?noRetailers` debug param forces this state.

### 6.5 Newsletter / contact forms
❌ **None found.** No form elements, no newsletter endpoint, no contact route in the bundle, the UIL data, or the DOM.

### 6.6 Header / footer
✅ **Verified:** `HeaderMenu` (fixed top-right) + `FooterUI` in the final scene with the privacy-policy link (hosted PDF, see §7) and the Instagram link.

---

## 7. APIs, backends, and third-party services

| Service | Evidence | Notes |
|---|---|---|
| **Google Analytics 4** | `gtag.js?id=G-L7LC5PPCFS`; inline `gtag('config', 'G-L7LC5PPCFS')`; `GoogleAnalytics.track("load_complete")` calls in the bundle | ✅ Verified. The only analytics. |
| **Active Theory geo lookup** | `https://us-central1-at-services.cloudfunctions.net/geo` (Cloud Function, project `at-services`) | ✅ Verified (code + live fetch returned `{}`). Drives cookie-consent region detection. |
| **Google Cloud Storage** | `https://storage.googleapis.com/at-uil-assets/santioni` (texture `prefix` in UIL) | ✅ Verified. Texture/geometry asset origin. |
| **Sanity.io CDN** | Privacy policy PDF: `https://cdn.sanity.io/files/nhqx6ogi/production/d2513cb86f7baedec1e90571f62be07acd158d56.pdf` | ✅ Verified (linked from `ssgCopy`). The privacy policy is a Sanity-hosted PDF — suggests the brand's content may live in Sanity, though the site itself does not fetch from Sanity at runtime. |
| **Instagram** | `https://www.instagram.com/santionispirits` (in `ssgCopy` + footer) | ✅ Verified. Outbound link only. |
| **Fastly** | CDN headers on all assets | ✅ Verified. |
| **Firebase** | `Firebase.boot` in code | 🔶 Dormant — runs only if `firebaseData` is present in loader data; none observed. |
| **REST/GraphQL APIs** | — | ❌ **None found.** No `fetch`/`XMLHttpRequest` calls to a first-party API; no GraphQL. The only network calls are asset loads, gtag, and the geo lookup. REA's bundle analysis also found 0 endpoints/routes. |
| **Shopify / Klaviyo / Mailchimp / HubSpot** | — | ❌ None in the bundle. |

Inline `ssgCopy` JSON (homepage): `{"retailers":[],"homePage":{"privacyPolicy":"https://cdn.sanity.io/…","instagramLink":"https://www.instagram.com/santionispirits"}}`.

---

## 8. Assets inventory (summary)

✅ **Verified** (from UIL JSON + headers):
- **Fonts:** Charles Rosie Regular, PPNikkeiMaru-Regular, PPNikkeiMaru-Ultrabold, GT-Era-Text-Light — self-hosted under `assets/fonts/` (woff2/woff/otf).
- **Geometry:** `assets/geometry/` — `.bin`/`.json` meshes (bottle, glass, cathedral, colosseum, saint poses, steps, portal, moon, landscape, pillar fracture).
- **Textures:** KTX2/Basis (`.ktx` fetched at runtime) + source `.png`/`.jpg` referenced in UIL; GCS bucket `at-uil-assets/santioni` + on-origin `assets/images/…`.
- **Data:** `assets/data/uil.1782836328290.json` (270,255 bytes, 3,612 keys), `assets/data/vo/all_timestamps.json` (102,900 bytes).
- **Workers:** `assets/js/hydra-thread.js` (×4 instances).
- **Social:** `assets/social/og.png` (57,020 bytes).
- **Caching:** everything `Cache-Control: max-age=3600`, ETag, Fastly HIT.

---

## 9. Security, compatibility, and hygiene

✅ **Verified:**
- **Security headers (homepage):** `Strict-Transport-Security: max-age=2592000; includeSubdomains`, `X-Content-Type-Options: nosniff`, `X-Frame-Options: DENY`, `X-Xss-Protection: 1; mode=block`. (No `Content-Security-Policy` header was observed.)
- **robots.txt:** allow all. **sitemap.xml:** homepage only.
- **Source maps:** ❌ none — the 2 MB bundle has no `sourceMappingURL`.
- **Compatibility gate** (`UnsupportedRedirect`, app.js ~1281532 and init ~2086022): bots exempt (googlebot, bingbot, facebookexternalhit, etc.); minimum versions **Chrome 55, Firefox 51, Safari 8, IE 13**; `requiresWebGL = true`; `unsupported()` is true if a custom test fails, or `!Device.graphics.webgl || GPU.BLOCKLIST`, or the browser is below minimum, or `?unsupported` is present. `GPUBlocklist.match()` returns true if there is no GPU string or the string matches a list including **"swiftshader"**, "basic render driver", "generic renderer", old Radeon/GeForce/Mali GPUs. On failure: `window.location.replace(window._UNSUPPORTED_PAGE_)` (`/unsupported`); a second redirect target is `./fallback`.
- **Comments in code:** the minified bundle retains some log strings (`"[CookieNotice] geo lookup failed…"`) but no developer comments of note; the UIL JSON retains a `hotreload: true` dev flag on one texture.

---

## 10. What could not be determined (unknowns)

- ❓ **Visual behaviour of the comic in motion** — blocked by the SwiftShader gate in this VM (see §1). The mechanism is documented from code, but frame-by-frame panel behaviour, exact VO/scroll sync, and the flavour-choice interaction were not seen running.
- ❓ **Whether "Yes" on the age gate sets a cookie/localStorage flag** — storage was empty at the pre-gate stage; the gate was not interacted with.
- ❓ **Origin server / backend** behind Fastly (no origin-identifying headers).
- ❓ **Whether Firebase is used at all** in production (code exists; no `firebaseData` observed).
- ❓ **Exact per-scene world heights** for all 18 scenes (only a few `uSceneHeightWorld` values were sampled: Cathedral 1.0, Profile 1.25 viewports).
- ❓ **The `?performance` results page** contents (code exists; not rendered here).
- ❓ **Real-user analytics** — GA is present but its data is not accessible from outside.

---

## 11. Evidence index (files in this folder)

| File | What it is |
|---|---|
| `REPORT.md` | This report |
| `homepage.html` | The fetched `/` shell (32,519 bytes) |
| `app.js` | The full JS bundle (2,086,900 bytes) — also in `js-export/app.js` |
| `uil.json` | The content data file (270,255 bytes, 3,612 keys) |
| `uil_summary.txt` | Key counts from the UIL JSON |
| `vo_timestamps.json` | Voiceover word timings (102,900 bytes, 18 segments) |
| `rea-inspect-web-page-evidence.json` | REA page-inspection evidence (2,136,704 bytes, id `ev_33d23195…`) |
| `rea-web-bundle-evidence.json` | REA bundle analysis, first run (8,002 bytes; per-script deadline hit) |
| `rea-web-bundle-evidence-long.json` | REA bundle analysis, 180 s timeout run (8,253 bytes; 2 scripts) |
| `rea-web-bundle-long.log` | Log of the long bundle run |
| `rea-js-analysis-evidence.json` | REA static JS analysis evidence (31,766 bytes; partial coverage, alias-state limit) |
| `scenario.json` | The REA scenario definition used |
| `live-screenshot.png` | Screenshot of the `/unsupported` fallback page (SwiftShader gate) |
| `unsupported-page.html` | The fetched `/unsupported` static page (51,331 bytes) |
| `unsupported.html` | The 301 redirect body for `/unsupported.html` |
| `fallback.html` | The fetched `/fallback` shell (32,519 bytes — identical to homepage) |
| `cdp_dom.txt` | Live DOM captured via CDP at boot (32 nodes) |
| `chrome-profile/` | Headless-Chrome user-data dir used for the live probe |
| `chrome.log`, `chrome2.log`, `chrome3.log` | Chrome launch logs from the probing sessions |

---

## 12. One-paragraph summary

Santioni Spirits is a single-page WebGL brand experience built on Active Theory's proprietary **Hydrax 1.1.20 / Hydra** platform and served through **Fastly**. Its centrepiece is an 18-scene vertical animated comic: a fixed full-screen canvas renders a 3D world of a wandering saint, and a custom virtual-scroll controller (lerped scroll position, inertia, per-OS wheel scaling) dollies the camera down through the scenes while fragment shaders clip each scene in and out of view — no GSAP, no Lenis, no video, no image panels. All content (meshes, KTX2/Basis textures from a GCS bucket, PBR shaders, MSDF text, word-timed voiceover) is data-driven from a single 270 KB JSON file. The only third parties are Google Analytics 4 and an Active Theory geo-lookup for cookie consent; there is no store, no API, and no form. A strict GPU/browser compatibility gate redirects software-GL browsers to a static "not supported" page — which is why the comic could be dissected from its code but not watched running on this VM.
