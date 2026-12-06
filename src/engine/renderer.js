/**
 * Data-Driven 2.5D Manga Scene & Panel Renderer.
 *
 * Supports:
 *  - Pointer-driven 2.5D perspective tilt + depth parallax
 *  - Multi-layer Clip Studio Paint exports (layers[] with depth + loop anim)
 *  - Animated motion overlays (flares, breath, runBob, tremble)
 *  - Interactive Hold / Tap reader actions (Santioni-style)
 *  - Progressive word-highlighted caption boxes & SFX callouts
 */
const clamp01 = (v) => Math.max(0, Math.min(1, v));
const lerp = (a, b, t) => a + (b - a) * t;

export class SceneRenderer {
  constructor(worldEl, chapterData) {
    this.worldEl = worldEl;
    this.data = chapterData;
    this.scenes = [];
    this.activeSceneIndex = 0;
    this.isMobile = window.innerWidth < 768;

    window.addEventListener('resize', () => {
      const nowMobile = window.innerWidth < 768;
      if (nowMobile !== this.isMobile) {
        this.isMobile = nowMobile;
        this._build();
        this.measure();
      }
    });

    // Smoothed normalized pointer (-1..1) for 2.5D parallax
    this.pointer = { x: 0, y: 0, targetX: 0, targetY: 0 };
    window.addEventListener('pointermove', (e) => {
      this.pointer.targetX = (e.clientX / window.innerWidth) * 2 - 1;
      this.pointer.targetY = (e.clientY / window.innerHeight) * 2 - 1;
    }, { passive: true });

    this._build();
    this.measure();
  }

  _build() {
    this.worldEl.innerHTML = '';
    this.scenes = this.data.scenes.map((spec, index) => {
      const el = document.createElement('section');
      const alignClass = spec.align === 'left' ? ' align-left' : spec.align === 'right' ? ' align-right' : '';
      el.className = `scene ${spec.type === 'title' ? 'scene-title' : spec.type === 'end' ? 'scene-end' : 'scene-panel'}${alignClass}`;
      el.dataset.index = String(index);
      el.dataset.theme = spec.theme || 'dark';
      if (spec.fullBleed) {
        el.style.height = 'auto';
        el.style.minHeight = '100vh';
      } else {
        el.style.height = `${spec.heightVh || 120}vh`;
      }

      const refs = {
        spec,
        el,
        top: 0,
        height: 0,
        frame: null,
        img: null,
        layers: [],
        insets: [],
        captions: [],
        sfx: [],
        action: null,
        actionProgress: 0,
        actionHeld: false,
        actionCompleted: false,
        tapCount: 0,
        impactFired: false,
      };

      if (spec.type === 'title') {
        el.innerHTML = `
          <div class="title-kicker">${spec.kicker || ''}</div>
          <h1 class="title-main">${spec.title || ''}</h1>
          <p class="title-sub">${spec.subtitle || ''}</p>
        `;
      } else if (spec.type === 'end') {
        el.innerHTML = `
          <div class="end-badge">${spec.kicker || 'END OF PAGE 01'}</div>
          <h2 class="end-title">${spec.title || 'TO BE CONTINUED'}</h2>
          <button class="end-btn" data-action="top">${spec.cta || 'BACK TO TOP'}</button>
        `;
      } else {
        const stage = document.createElement('div');
        stage.className = `panel-stage${spec.fullBleed ? ' full-bleed' : ''}`;

        const frame = document.createElement('div');
        frame.className = `panel-frame${spec.noBox ? ' no-box' : ''}`;
        if (spec.maxWidthPx && !spec.fullBleed) {
          frame.style.maxWidth = `${spec.maxWidthPx}px`;
        }

        const fgContainer = document.createElement('div');
        fgContainer.className = 'panel-fg';
        if (spec.maxWidthPx) {
          fgContainer.style.maxWidth = `${spec.maxWidthPx}px`;
          fgContainer.style.margin = '0 auto';
        }
        let hasFrameBreak = false;

        const splitImgSrc = spec.mobileSrc || spec.src;
        const activeLayers = (this.isMobile && Array.isArray(spec.mobileLayers) && spec.mobileLayers.length > 0)
          ? spec.mobileLayers
          : spec.layers;

        if (this.isMobile && spec.mobileSplit && splitImgSrc && !activeLayers) {
          // On mobile, crop wide panels into 2 vertically stacked halves (RTL = right half first)
          frame.className = 'mobile-split-stack';
          frame.style.maxWidth = 'none';
          const order = spec.mobileSplit === 'ltr' ? ['half-left', 'half-right'] : ['half-right', 'half-left'];
          order.forEach((halfClass) => {
            const card = document.createElement('div');
            card.className = `mobile-split-card ${halfClass}`;
            const img = document.createElement('img');
            img.src = splitImgSrc;
            img.alt = spec.name || 'Manga panel';
            img.loading = index <= 2 ? 'eager' : 'lazy';
            card.appendChild(img);
            frame.appendChild(card);
          });
        } else if (Array.isArray(activeLayers) && activeLayers.length > 0) {
          activeLayers.forEach((layerSpec, li) => {
            const img = document.createElement('img');
            img.className = 'panel-img';
            img.src = layerSpec.src;
            img.alt = spec.name || 'Manga layer';
            img.loading = index <= 2 ? 'eager' : 'lazy';
            if (li > 0 && !layerSpec.frameBreak) {
              img.style.position = 'absolute';
              img.style.inset = '0';
              img.style.height = '100%';
              img.style.objectFit = 'cover';
            }
            if (layerSpec.style) {
              Object.assign(img.style, layerSpec.style);
            }
            if (layerSpec.frameBreak) {
              hasFrameBreak = true;
              fgContainer.appendChild(img);
            } else {
              frame.appendChild(img);
            }
            refs.layers.push({
              el: img,
              depth: layerSpec.depth ?? 0,
              z: layerSpec.z ?? 0,
              baseScale: layerSpec.scale ?? 1,
              offsetX: layerSpec.offsetX ?? 0,
              offsetY: layerSpec.offsetY ?? 0,
              rotate: layerSpec.rotate ?? 0,
              anim: layerSpec.anim || null,
            });
          });
        } else if (spec.src) {
          const img = document.createElement('img');
          img.className = 'panel-img';
          img.src = spec.src;
          img.alt = spec.name || 'Manga panel';
          img.loading = index <= 2 ? 'eager' : 'lazy';
          frame.appendChild(img);
          refs.img = img;
        }

        // Animated light flares (e.g. rooftop streetlamps)
        if (Array.isArray(spec.flares)) {
          spec.flares.forEach((f) => {
            const dot = document.createElement('div');
            dot.className = 'flare-dot';
            dot.style.left = f.x;
            dot.style.top = f.y;
            if (f.delay) dot.style.animationDelay = f.delay;
            frame.appendChild(dot);
          });
        }

        stage.appendChild(frame);
        if (hasFrameBreak) stage.appendChild(fgContainer);
        refs.frame = frame;
        refs.fg = hasFrameBreak ? fgContainer : null;

        // Overlapping inset panels
        if (Array.isArray(spec.insets)) {
          spec.insets.forEach((insetSpec) => {
            const box = document.createElement('div');
            box.className = 'inset-panel';
            Object.assign(box.style, insetSpec.style || {});
            const img = document.createElement('img');
            img.src = insetSpec.src;
            img.alt = insetSpec.alt || '';
            if (insetSpec.imgStyle) Object.assign(img.style, insetSpec.imgStyle);
            box.appendChild(img);
            stage.appendChild(box);
            refs.insets.push({ el: box, spec: insetSpec });
          });
        }

        // Caption boxes with word-level spans (*WORD* = crimson accent)
        if (Array.isArray(spec.captions)) {
          spec.captions.forEach((capSpec) => {
            const box = document.createElement('div');
            box.className = 'caption-box';
            Object.assign(box.style, capSpec.style || {});
            const words = capSpec.text.split(/\s+/).map((raw) => {
              const span = document.createElement('span');
              const isAccent = raw.startsWith('*') && raw.endsWith('*') && raw.length > 2;
              span.className = isAccent ? 'word accent' : 'word';
              span.textContent = isAccent ? raw.slice(1, -1) : raw;
              return span;
            });
            words.forEach((span, wi) => {
              box.appendChild(span);
              if (wi < words.length - 1) box.appendChild(document.createTextNode(' '));
            });
            stage.appendChild(box);
            refs.captions.push({ el: box, words, spec: capSpec });
          });
        }

        // Floating SFX callouts
        if (Array.isArray(spec.sfx)) {
          spec.sfx.forEach((sfxSpec) => {
            const elSfx = document.createElement('div');
            elSfx.className = 'sfx-callout';
            elSfx.textContent = sfxSpec.text;
            Object.assign(elSfx.style, sfxSpec.style || {});
            stage.appendChild(elSfx);
            refs.sfx.push({ el: elSfx, spec: sfxSpec });
          });
        }

        // Scattered black-ink marginalia around the panel
        if (Array.isArray(spec.inkNotes)) {
          spec.inkNotes.forEach((noteSpec) => {
            const elNote = document.createElement('div');
            elNote.className = 'ink-note';
            elNote.textContent = noteSpec.text;
            Object.assign(elNote.style, noteSpec.style || {});
            stage.appendChild(elNote);
            refs.sfx.push({ el: elNote, spec: noteSpec });
          });
        }

        // Interactive Hold / Tap Prompt
        if (spec.interaction) {
          const btn = document.createElement('button');
          btn.className = 'action-prompt';
          btn.type = 'button';
          btn.innerHTML = `
            <svg class="action-ring" viewBox="0 0 28 28" aria-hidden="true">
              <circle class="action-ring-bg" cx="14" cy="14" r="11"></circle>
              <circle class="action-ring-fg" cx="14" cy="14" r="11"></circle>
            </svg>
            <span class="action-label">${spec.interaction.label}</span>
          `;
          const ringFg = btn.querySelector('.action-ring-fg');
          const labelEl = btn.querySelector('.action-label');

          if (spec.interaction.type === 'hold') {
            const startHold = (e) => {
              e.stopPropagation();
              refs.actionHeld = true;
              btn.classList.add('active');
            };
            const endHold = () => {
              refs.actionHeld = false;
              btn.classList.remove('active');
            };
            btn.addEventListener('pointerdown', startHold);
            window.addEventListener('pointerup', endHold);
            window.addEventListener('pointercancel', endHold);
          } else if (spec.interaction.type === 'tap') {
            btn.addEventListener('click', (e) => {
              e.stopPropagation();
              const maxTaps = spec.interaction.taps || 3;
              refs.tapCount = Math.min(maxTaps, refs.tapCount + 1);
              refs.actionProgress = refs.tapCount / maxTaps;
              if (refs.tapCount >= maxTaps) {
                refs.actionCompleted = true;
                btn.classList.add('completed');
                labelEl.textContent = spec.interaction.completedLabel || 'DONE';
              }
              if (this._onTapCallback) this._onTapCallback();
            });
          }

          stage.appendChild(btn);
          refs.action = { btn, ringFg, labelEl, spec: spec.interaction };
        }

        el.appendChild(stage);
      }

      this.worldEl.appendChild(el);
      return refs;
    });
  }

  measure() {
    let y = 0;
    for (const s of this.scenes) {
      s.top = y;
      s.height = s.el.offsetHeight;
      y += s.height;
    }
    return Math.max(0, y - window.innerHeight);
  }

  update(scrollY, timeMs = 0, { onSceneChange, onImpact, onInteractionBoost } = {}) {
    this._onTapCallback = onImpact;

    // Smooth pointer 2.5D tilt
    this.pointer.x += (this.pointer.targetX - this.pointer.x) * 0.08;
    this.pointer.y += (this.pointer.targetY - this.pointer.y) * 0.08;

    this.worldEl.style.transform = `translate3d(0, ${-scrollY}px, 0)`;

    const vh = window.innerHeight;
    const viewCenter = scrollY + vh * 0.5;
    let closestIdx = this.activeSceneIndex;

    for (let i = 0; i < this.scenes.length; i++) {
      const s = this.scenes[i];
      if (viewCenter >= s.top && viewCenter < s.top + s.height) {
        closestIdx = i;
      }

      const p = clamp01((scrollY + vh - s.top) / (s.height + vh));
      this._animateScene(s, p, timeMs, onImpact);
    }

    if (closestIdx !== this.activeSceneIndex) {
      this.activeSceneIndex = closestIdx;
      if (onSceneChange) onSceneChange(closestIdx, this.scenes[closestIdx].spec);
    }

    if (onInteractionBoost) {
      const activeScene = this.scenes[this.activeSceneIndex];
      onInteractionBoost(activeScene ? activeScene.actionProgress : 0);
    }
  }

  _animateScene(s, p, timeMs, onImpact) {
    const { spec, frame, img, layers, insets, captions, sfx, action } = s;
    if (!frame) return;

    // Update Hold interaction progress
    if (action && action.spec.type === 'hold') {
      if (s.actionHeld && !s.actionCompleted) {
        s.actionProgress = Math.min(1, s.actionProgress + 0.018);
        if (s.actionProgress >= 1) {
          s.actionCompleted = true;
          action.btn.classList.add('completed');
          action.labelEl.textContent = action.spec.completedLabel || 'COMPLETE';
          if (onImpact) onImpact();
        }
      } else if (!s.actionHeld && !s.actionCompleted) {
        s.actionProgress = Math.max(0, s.actionProgress - 0.012);
      }
    }

    if (action) {
      const circumference = 69.115;
      action.ringFg.style.strokeDashoffset = String(circumference * (1 - s.actionProgress));
    }

    // Panel wipe & 2.5D perspective tilt
    const enterBand = spec.fullBleed ? 0.16 : 0.25;
    const exitBand = spec.fullBleed ? 0.08 : 0.2;
    const enterT = clamp01(p / enterBand);
    const exitT = clamp01((1 - p) / exitBand);
    const vis = Math.min(enterT, exitT);
    frame.style.opacity = String(0.15 + 0.85 * vis);

    if (spec.wipe === 'split') {
      // Center-split curtain reveal (ideal for Intro dual dark/light splash)
      const insetX = (1 - enterT) * 48;
      const insetY = (1 - enterT) * 8;
      frame.style.clipPath = `inset(${insetY.toFixed(2)}% ${insetX.toFixed(2)}% ${insetY.toFixed(2)}% ${insetX.toFixed(2)}%)`;
    } else {
      const wipeBottom = (1 - enterT) * 18;
      frame.style.clipPath = `inset(0% 0% ${wipeBottom.toFixed(2)}% 0%)`;
    }

    const tiltX = -this.pointer.y * 4.2;
    const tiltY = this.pointer.x * 5.2;
    // Organic handheld camera sway (multi-sine)
    const hhX = spec.handheld ? Math.sin(timeMs * 0.0014) * 5 + Math.sin(timeMs * 0.0031) * 2.5 : 0;
    const hhY = spec.handheld ? Math.cos(timeMs * 0.0017) * 4 + Math.cos(timeMs * 0.0027) * 2 : 0;
    const hhRot = spec.handheld ? Math.sin(timeMs * 0.0011) * 0.55 : 0;

    const shakeX = s.actionHeld || s.actionProgress > 0.2 ? Math.sin(timeMs * 0.06) * (2.5 * s.actionProgress) : 0;
    const shakeY = s.actionHeld || s.actionProgress > 0.2 ? Math.cos(timeMs * 0.08) * (2 * s.actionProgress) : 0;
    const frameTransform = `rotateX(${tiltX.toFixed(2)}deg) rotateY(${tiltY.toFixed(2)}deg) rotateZ(${hhRot.toFixed(2)}deg) translate3d(${(hhX + shakeX).toFixed(1)}px, ${(hhY + shakeY).toFixed(1)}px, 0)`;
    frame.style.transform = frameTransform;
    if (s.fg) {
      s.fg.style.opacity = frame.style.opacity;
      s.fg.style.transform = frameTransform;
    }

    // Camera push-in / pan + loop animation (runBob, breathe, tremble)
    const cam = spec.camera || {};
    const boostZoom = s.actionProgress * 0.14;
    const zoom = lerp(cam.zoomFrom ?? 1.0, cam.zoomTo ?? 1.08, p) + boostZoom;
    const panX = lerp(cam.panXFrom ?? 0, cam.panXTo ?? 0, p) - this.pointer.x * 10;
    const panY = lerp(cam.panYFrom ?? 12, cam.panYTo ?? -12, p) - this.pointer.y * 8;

    let animY = 0;
    let animX = 0;
    if (spec.anim === 'runBob') {
      animY = Math.sin(timeMs * 0.009) * 3.5;
      animX = Math.cos(timeMs * 0.0045) * 2.5;
    } else if (spec.anim === 'breathe') {
      animY = Math.sin(timeMs * 0.0035) * 3.5;
    } else if (spec.anim === 'tremble') {
      animX = Math.sin(timeMs * 0.045) * 1.4;
      animY = Math.cos(timeMs * 0.05) * 1.1;
    }

    if (img) {
      img.style.transform = `translate3d(${panX + animX}px, ${panY + animY}px, 0) scale(${zoom})`;
    }
    for (const layer of layers) {
      const lp = (p - 0.5) * 55 * layer.depth;
      const px = this.pointer.x * 28 * layer.depth;
      const py = this.pointer.y * 20 * layer.depth;

      // Per-sticker slow character motion
      let lx = 0;
      let ly = 0;
      let lrot = 0;
      if (layer.anim === 'stalkerWalk') {
        lx = lerp(-10, 24, p) + Math.sin(timeMs * 0.0022) * 4;
        ly = Math.abs(Math.sin(timeMs * 0.0044)) * -4;
        lrot = Math.sin(timeMs * 0.0022) * 0.8;
      } else if (layer.anim === 'runnerStride') {
        lx = lerp(-16, 26, p) + Math.sin(timeMs * 0.0035) * 6;
        ly = Math.abs(Math.sin(timeMs * 0.007)) * -6;
        lrot = Math.sin(timeMs * 0.0035) * 1.1;
      } else if (layer.anim === 'breathe') {
        ly = Math.sin(timeMs * 0.003) * 3;
      }

      const lScale = zoom * (layer.baseScale || 1);
      const ox = layer.offsetX || 0;
      const oy = layer.offsetY || 0;
      const baseRot = layer.rotate || 0;
      layer.el.style.transform = `translate3d(${(panX + px + lx + ox).toFixed(1)}px, ${(lp + py + ly + oy).toFixed(1)}px, ${layer.z}px) rotateZ(${(baseRot + lrot).toFixed(2)}deg) scale(${lScale.toFixed(3)})`;
    }

    // Impact pulse
    if (spec.impactAt && p >= spec.impactAt && !s.impactFired) {
      s.impactFired = true;
      if (onImpact) onImpact();
    } else if (spec.impactAt && p < spec.impactAt - 0.1) {
      s.impactFired = false;
    }

    // Floating inset panels (with extra 2.5D pointer depth)
    for (const item of insets) {
      const start = item.spec.enterAt ?? 0.25;
      const end = item.spec.exitAt ?? 0.85;
      const t = clamp01((p - start) / 0.15);
      const out = p > end ? clamp01((1 - p) / (1 - end)) : 1;
      const alpha = Math.min(t, out);
      const dy = lerp(26, -20, p) - this.pointer.y * 14;
      const dx = -this.pointer.x * 16;
      item.el.style.opacity = String(alpha);
      item.el.style.transform = `translate3d(${dx}px, ${dy}px, 0) scale(${0.94 + 0.06 * alpha + s.actionProgress * 0.08})`;
    }

    // Caption boxes with word-by-word red highlighting
    for (const cap of captions) {
      const start = cap.spec.startAt ?? 0.22;
      const end = cap.spec.endAt ?? 0.78;
      const boxIn = clamp01((p - (start - 0.08)) / 0.1);
      const boxOut = p > end + 0.08 ? clamp01((end + 0.18 - p) / 0.1) : 1;
      const alpha = Math.min(boxIn, boxOut);
      const dy = lerp(16, -16, p) - this.pointer.y * 10;
      const dx = -this.pointer.x * 12;
      cap.el.style.opacity = String(alpha);
      cap.el.style.transform = `translate3d(${dx}px, ${dy}px, 0)`;

      const readP = clamp01((p - start) / Math.max(0.01, end - start));
      const litCount = Math.floor(readP * (cap.words.length + 0.99));
      cap.words.forEach((w, idx) => {
        w.classList.toggle('lit', idx < litCount);
      });
    }

    // Floating SFX callouts
    for (const item of sfx) {
      const start = item.spec.at ?? 0.35;
      const t = clamp01((p - start) / 0.12);
      const shake = (t > 0 && t < 1) || s.actionHeld ? Math.sin(timeMs * 0.08) * 3.5 : 0;
      const scale = lerp(0.8, 1.08, t) + s.actionProgress * 0.15;
      item.el.style.opacity = String(t * (p > 0.85 ? clamp01((1 - p) / 0.15) : 1));
      item.el.style.transform = `translate3d(${shake}px, ${lerp(18, -22, p)}px, 0) scale(${scale})`;
    }
  }
}
