import { VirtualScroll } from './engine/scroll.js';
import { SceneRenderer } from './engine/renderer.js';
import { FXEngine } from './engine/fx.js';
import { AudioEngine } from './engine/audio.js';

async function boot() {
  const params = new URLSearchParams(window.location.search);
  let chapter = null;
  if (params.get('preview') === 'draft') {
    try {
      const raw = localStorage.getItem('walkers_chapter_draft');
      if (raw) chapter = JSON.parse(raw);
      const upRaw = localStorage.getItem('walkers_upload_cache');
      if (chapter && upRaw) {
        const upMap = JSON.parse(upRaw);
        const swap = (obj) => {
          if (Array.isArray(obj)) obj.forEach(swap);
          else if (obj && typeof obj === 'object') {
            for (const [k, v] of Object.entries(obj)) {
              if ((k === 'src' || k === 'mobileSrc') && typeof v === 'string' && upMap[v]) {
                obj[k] = upMap[v];
              } else swap(v);
            }
          }
        };
        swap(chapter);
      }
    } catch (_) {}
  }
  if (!chapter) {
    const res = await fetch('./data/chapter-01.json');
    chapter = await res.json();
  }

  const stageEl = document.getElementById('stage');
  const worldEl = document.getElementById('world');
  const fxCanvas = document.getElementById('fx-canvas');
  const overlayCanvas = document.getElementById('overlay-canvas');
  const scrollHint = document.getElementById('scroll-hint');
  const trackEl = document.getElementById('scrollbar-track');
  const thumbEl = document.getElementById('scrollbar-thumb');
  const audioBtn = document.getElementById('audio-toggle');
  const audioLabel = document.getElementById('audio-label');
  const sceneDrawer = document.getElementById('scene-drawer');
  const sceneListEl = document.getElementById('scene-list');
  const sceneMenuBtn = document.getElementById('scene-menu-btn');

  const fx = new FXEngine(fxCanvas, overlayCanvas);
  const audio = new AudioEngine();
  const renderer = new SceneRenderer(worldEl, chapter);

  // Populate Scene Jump Drawer
  renderer.scenes.forEach((s, idx) => {
    const li = document.createElement('li');
    const btn = document.createElement('button');
    btn.innerHTML = `<span>${s.spec.name}</span><span class="scene-num">${String(idx).padStart(2, '0')}</span>`;
    btn.addEventListener('click', () => {
      scroll.scrollTo(s.top);
      sceneDrawer.classList.remove('open');
      sceneDrawer.setAttribute('aria-hidden', 'true');
    });
    li.appendChild(btn);
    sceneListEl.appendChild(li);
  });

  const drawerButtons = Array.from(sceneListEl.querySelectorAll('button'));

  const scroll = new VirtualScroll({
    onUpdate: (y, velocity, maxY) => {
      const timeMs = performance.now();

      renderer.update(y, timeMs, {
        onSceneChange: (idx, spec) => {
          const isPaper = spec.theme === 'paper';
          stageEl.classList.toggle('theme-paper', isPaper);
          document.body.classList.toggle('theme-paper', isPaper);
          stageEl.style.backgroundColor = spec.bgColor || '';
          fx.setSceneState({
            speedlines: spec.speedlines || 0,
            darkTheme: !isPaper,
            fxMode: spec.fxMode || 'void',
          });
          audio.setMood(spec.audioMood || 'void');
          drawerButtons.forEach((b, bi) => b.classList.toggle('current', bi === idx));
        },
        onImpact: () => {
          audio.playImpact();
        },
        onInteractionBoost: (boost) => {
          fx.setInteractionBoost(boost);
        },
      });

      fx.render(velocity, timeMs);

      // Update custom red scrollbar thumb
      const progress = maxY > 0 ? y / maxY : 0;
      const trackH = trackEl.clientHeight;
      const thumbH = thumbEl.offsetHeight;
      thumbEl.style.transform = `translate3d(0, ${progress * Math.max(0, trackH - thumbH)}px, 0)`;
      trackEl.setAttribute('aria-valuenow', String(Math.round(progress * 100)));

      // Hide scroll hint after user starts scrolling
      scrollHint.classList.toggle('hidden', y > 40);
    },
  });

  const syncDimensions = () => {
    const maxY = renderer.measure();
    scroll.setMaxY(maxY);
  };
  syncDimensions();
  window.addEventListener('resize', syncDimensions);
  window.addEventListener('load', syncDimensions);
  if (typeof ResizeObserver !== 'undefined') {
    new ResizeObserver(syncDimensions).observe(worldEl);
  }

  // Custom scrollbar click & drag
  let draggingTrack = false;
  const scrubFromPointer = (clientY) => {
    const rect = trackEl.getBoundingClientRect();
    const ratio = Math.max(0, Math.min(1, (clientY - rect.top) / rect.height));
    scroll.scrollTo(ratio * scroll.maxY);
  };
  trackEl.addEventListener('pointerdown', (e) => {
    draggingTrack = true;
    trackEl.setPointerCapture(e.pointerId);
    scrubFromPointer(e.clientY);
  });
  trackEl.addEventListener('pointermove', (e) => {
    if (draggingTrack) scrubFromPointer(e.clientY);
  });
  trackEl.addEventListener('pointerup', () => {
    draggingTrack = false;
  });

  // HUD controls
  document.addEventListener('click', (e) => {
    const target = e.target.closest('[data-action]');
    if (!target) return;
    const action = target.dataset.action;
    if (action === 'top') {
      scroll.scrollTo(0);
      sceneDrawer.classList.remove('open');
    } else if (action === 'scenes') {
      const open = sceneDrawer.classList.toggle('open');
      sceneDrawer.setAttribute('aria-hidden', String(!open));
      sceneMenuBtn.classList.toggle('active', open);
    }
  });

  document.getElementById('brand-mark').addEventListener('click', () => {
    scroll.scrollTo(0);
  });

  audioBtn.addEventListener('click', () => {
    const on = audio.toggle();
    audioBtn.classList.toggle('active', on);
    audioLabel.textContent = on ? 'SOUND ON' : 'SOUND OFF';
    if (on) {
      const currentSpec = renderer.scenes[renderer.activeSceneIndex]?.spec;
      audio.setMood(currentSpec?.audioMood || 'void');
    }
  });

  scroll.start();

  const jumpId = params.get('scene');
  if (jumpId) {
    const targetScene = renderer.scenes.find((s) => s.spec.id === jumpId);
    if (targetScene) {
      requestAnimationFrame(() => scroll.scrollTo(targetScene.top, true));
    }
  }
}

boot();
