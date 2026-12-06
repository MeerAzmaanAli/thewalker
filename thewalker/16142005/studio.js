const PASSKEY = '9131';
const DRAFT_KEY = 'walkers_chapter_draft';
const UPLOAD_CACHE_KEY = 'walkers_upload_cache';
const GH_CFG_KEY = 'walkers_gh_config';
const UNLOCK_KEY = 'walkers_studio_unlocked';

const gateEl = document.getElementById('passkey-gate');
const gateForm = document.getElementById('gate-form');
const passInput = document.getElementById('passkey-input');
const gateError = document.getElementById('gate-error');
const studioApp = document.getElementById('studio-app');

const sceneItemsEl = document.getElementById('scene-items');
const sceneCountEl = document.getElementById('scene-count');
const inspectorEl = document.getElementById('inspector');
const draftStatusEl = document.getElementById('draft-status');
const previewStageEl = document.getElementById('preview-stage');
const previewFrameEl = document.getElementById('preview-frame');
const ghModalEl = document.getElementById('gh-modal');

let chapter = null;
let selectedIdx = 0;
let activeTab = 'layers';
let previewTimer = null;
let uploadCache = {};

try {
  uploadCache = JSON.parse(localStorage.getItem(UPLOAD_CACHE_KEY) || '{}');
} catch (_) {
  uploadCache = {};
}

function unlock() {
  sessionStorage.setItem(UNLOCK_KEY, '1');
  gateEl.classList.add('hidden');
  studioApp.classList.remove('hidden');
  initStudio();
}

if (sessionStorage.getItem(UNLOCK_KEY) === '1') {
  unlock();
} else {
  gateForm.addEventListener('submit', (e) => {
    e.preventDefault();
    if (passInput.value.trim() === PASSKEY) unlock();
    else {
      gateError.textContent = 'Invalid passkey.';
      passInput.value = '';
      passInput.focus();
    }
  });
}

async function initStudio() {
  const saved = localStorage.getItem(DRAFT_KEY);
  if (saved) {
    try {
      chapter = JSON.parse(saved);
      draftStatusEl.textContent = 'LOCAL DRAFT';
    } catch (_) {
      chapter = null;
    }
  }
  if (!chapter) {
    const res = await fetch('../../data/chapter-01.json');
    chapter = await res.json();
    draftStatusEl.textContent = 'LIVE JSON';
  }

  bindTopbar();
  bindTabs();
  bindGitHubModal();
  renderSidebar();
  renderInspector();
  fitPreviewFrame();
  if (typeof ResizeObserver !== 'undefined') {
    new ResizeObserver(fitPreviewFrame).observe(previewStageEl);
  }
  refreshPreview(true);
}

function fitPreviewFrame() {
  if (!previewStageEl || !previewFrameEl) return;
  const isMob = previewStageEl.classList.contains('mobile');
  const targetW = isMob ? 390 : 1280;
  const targetH = isMob ? 693 : 720;
  const availW = Math.max(120, previewStageEl.clientWidth - 28);
  const availH = Math.max(120, previewStageEl.clientHeight - 28);
  const scale = Math.min(availW / targetW, availH / targetH, 1);
  previewFrameEl.style.transform = `scale(${scale.toFixed(4)})`;
}

function refreshPreview(immediate = false) {
  if (!previewFrameEl || !chapter) return;
  const run = () => {
    const s = chapter.scenes[selectedIdx];
    const q = s ? `&scene=${encodeURIComponent(s.id)}` : '';
    previewFrameEl.src = `../../index.html?preview=draft${q}&_t=${Date.now()}`;
  };
  clearTimeout(previewTimer);
  if (immediate) run();
  else previewTimer = setTimeout(run, 350);
}

function saveDraft() {
  localStorage.setItem(DRAFT_KEY, JSON.stringify(chapter, null, 2));
  try {
    localStorage.setItem(UPLOAD_CACHE_KEY, JSON.stringify(uploadCache));
  } catch (_) {}
  draftStatusEl.textContent = 'UNPUBLISHED DRAFT';
  refreshPreview(false);
}

function bindTabs() {
  document.querySelectorAll('#inspector-tabs .tab').forEach((btn) => {
    btn.onclick = () => {
      activeTab = btn.dataset.tab;
      document.querySelectorAll('#inspector-tabs .tab').forEach((b) => b.classList.toggle('active', b === btn));
      renderInspector();
    };
  });
}

function bindTopbar() {
  document.getElementById('btn-add-panel').onclick = () => addScene('panel');
  document.getElementById('btn-add-title').onclick = () => addScene('title');
  document.getElementById('btn-add-end').onclick = () => addScene('end');

  document.getElementById('btn-reset').onclick = async () => {
    if (!confirm('Discard local draft and reload data/chapter-01.json?')) return;
    localStorage.removeItem(DRAFT_KEY);
    localStorage.removeItem(UPLOAD_CACHE_KEY);
    uploadCache = {};
    const res = await fetch('../../data/chapter-01.json');
    chapter = await res.json();
    selectedIdx = 0;
    draftStatusEl.textContent = 'LIVE JSON';
    renderSidebar();
    renderInspector();
    refreshPreview(true);
  };

  document.getElementById('btn-preview').onclick = () => {
    saveDraft();
    const s = chapter.scenes[selectedIdx];
    const q = s ? `&scene=${encodeURIComponent(s.id)}` : '';
    window.open(`../../index.html?preview=draft${q}`, '_blank');
  };

  document.getElementById('btn-download').onclick = () => {
    const blob = new Blob([JSON.stringify(chapter, null, 2) + '\n'], { type: 'application/json' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = 'chapter-01.json';
    a.click();
    URL.revokeObjectURL(a.href);
    draftStatusEl.textContent = 'EXPORTED JSON';
  };

  document.getElementById('btn-sync-live').onclick = syncToGitHubLive;

  const vpDesk = document.getElementById('btn-vp-desktop');
  const vpMob = document.getElementById('btn-vp-mobile');
  vpDesk.onclick = () => {
    previewStageEl.classList.remove('mobile');
    vpDesk.classList.add('primary');
    vpMob.classList.remove('primary');
    fitPreviewFrame();
    refreshPreview(true);
  };
  vpMob.onclick = () => {
    previewStageEl.classList.add('mobile');
    vpMob.classList.add('primary');
    vpDesk.classList.remove('primary');
    fitPreviewFrame();
    refreshPreview(true);
  };
  document.getElementById('btn-vp-refresh').onclick = () => refreshPreview(true);
}

function bindGitHubModal() {
  const form = document.getElementById('gh-form');
  const repoEl = document.getElementById('gh-repo');
  const branchEl = document.getElementById('gh-branch');
  const tokenEl = document.getElementById('gh-token');

  document.getElementById('btn-gh-settings').onclick = () => {
    try {
      const cfg = JSON.parse(localStorage.getItem(GH_CFG_KEY) || '{}');
      if (cfg.repo) repoEl.value = cfg.repo;
      if (cfg.branch) branchEl.value = cfg.branch;
      if (cfg.token) tokenEl.value = cfg.token;
    } catch (_) {}
    ghModalEl.classList.remove('hidden');
  };
  document.getElementById('btn-gh-cancel').onclick = () => ghModalEl.classList.add('hidden');
  form.onsubmit = (e) => {
    e.preventDefault();
    localStorage.setItem(GH_CFG_KEY, JSON.stringify({
      repo: repoEl.value.trim(),
      branch: branchEl.value.trim() || 'main',
      token: tokenEl.value.trim(),
    }));
    ghModalEl.classList.add('hidden');
    draftStatusEl.textContent = 'GITHUB CONFIGURED';
  };
}

async function syncToGitHubLive() {
  let cfg = {};
  try {
    cfg = JSON.parse(localStorage.getItem(GH_CFG_KEY) || '{}');
  } catch (_) {}
  if (!cfg.repo || !cfg.token) {
    document.getElementById('btn-gh-settings').click();
    return;
  }

  const btn = document.getElementById('btn-sync-live');
  btn.disabled = true;
  btn.textContent = 'SYNCING...';
  draftStatusEl.textContent = 'PUSHING TO GITHUB...';

  try {
    // 1. Push any newly uploaded images referenced in chapter-01.json
    const usedPaths = new Set();
    const walk = (o) => {
      if (Array.isArray(o)) o.forEach(walk);
      else if (o && typeof o === 'object') {
        for (const [k, v] of Object.entries(o)) {
          if ((k === 'src' || k === 'mobileSrc') && typeof v === 'string' && uploadCache[v]) usedPaths.add(v);
          else walk(v);
        }
      }
    };
    walk(chapter);

    for (const relPath of usedPaths) {
      const repoPath = relPath.replace(/^\.\//, '');
      const b64 = uploadCache[relPath].split(',')[1];
      await ghPutFile(cfg, repoPath, b64, `Upload asset ${repoPath} from Director Studio`);
    }

    // 2. Push data/chapter-01.json
    const jsonStr = JSON.stringify(chapter, null, 2) + '\n';
    const jsonB64 = btoa(unescape(encodeURIComponent(jsonStr)));
    await ghPutFile(cfg, 'data/chapter-01.json', jsonB64, 'Update chapter-01.json from Director Studio');

    draftStatusEl.textContent = 'SYNCED TO LIVE ✓';
  } catch (err) {
    alert(`Sync failed: ${err.message}`);
    draftStatusEl.textContent = 'SYNC FAILED';
  } finally {
    btn.disabled = false;
    btn.textContent = 'SYNC TO LIVE';
  }
}

async function ghPutFile({ repo, branch, token }, path, base64Content, message) {
  const apiUrl = `https://api.github.com/repos/${repo}/contents/${path}`;
  const headers = {
    Authorization: `Bearer ${token}`,
    Accept: 'application/vnd.github+json',
    'Content-Type': 'application/json',
  };
  let sha = null;
  const getRes = await fetch(`${apiUrl}?ref=${encodeURIComponent(branch)}`, { headers });
  if (getRes.ok) {
    const meta = await getRes.json();
    sha = meta.sha;
  }
  const putRes = await fetch(apiUrl, {
    method: 'PUT',
    headers,
    body: JSON.stringify({ message, content: base64Content, branch, ...(sha ? { sha } : {}) }),
  });
  if (!putRes.ok) {
    const err = await putRes.json().catch(() => ({}));
    throw new Error(err.message || `HTTP ${putRes.status} on ${path}`);
  }
}

function addScene(type) {
  const n = chapter.scenes.length + 1;
  const base = type === 'title'
    ? {
        id: `title-${n}`,
        name: `Title ${n}`,
        type: 'title',
        heightVh: 100,
        theme: 'dark',
        audioMood: 'void',
        fxMode: 'void',
        speedlines: 0,
        kicker: 'CHAPTER — SECTION',
        title: 'THE WALKERS',
        subtitle: 'SCROLL TO CONTINUE',
      }
    : type === 'end'
      ? {
          id: `end-${n}`,
          name: `End ${n}`,
          type: 'end',
          heightVh: 90,
          theme: 'dark',
          audioMood: 'void',
          fxMode: 'void',
          speedlines: 0,
          kicker: 'END OF SECTION',
          title: 'TO BE CONTINUED',
          cta: 'REPLAY FROM TOP',
        }
      : {
          id: `panel-${n}`,
          name: `${String(n).padStart(2, '0')}. New Panel`,
          type: 'panel',
          heightVh: 130,
          theme: 'paper',
          audioMood: 'void',
          fxMode: 'void',
          speedlines: 0,
          handheld: true,
          maxWidthPx: 720,
          layers: [],
          camera: { zoomFrom: 1.0, zoomTo: 1.08, panXFrom: 0, panXTo: 0, panYFrom: 8, panYTo: -8 },
        };
  chapter.scenes.push(base);
  selectedIdx = chapter.scenes.length - 1;
  saveDraft();
  renderSidebar();
  renderInspector();
  refreshPreview(true);
}

function renderSidebar() {
  sceneCountEl.textContent = String(chapter.scenes.length);
  sceneItemsEl.innerHTML = '';

  chapter.scenes.forEach((s, i) => {
    const li = document.createElement('li');
    li.className = `scene-item${i === selectedIdx ? ' active' : ''}`;
    li.innerHTML = `
      <div class="scene-item-info">
        <div class="scene-item-name">${escapeHtml(s.name || s.id)}</div>
        <div class="scene-item-meta">${s.type.toUpperCase()} · ${s.theme || 'dark'} · ${s.layers ? `${s.layers.length} layers` : 'single'}</div>
      </div>
      <div class="scene-item-btns">
        <button class="btn sm" data-mv="-1" title="Move Up">▲</button>
        <button class="btn sm" data-mv="1" title="Move Down">▼</button>
        <button class="btn sm" data-dup="1" title="Duplicate">⧉</button>
        <button class="btn sm danger" data-del="1" title="Delete">✕</button>
      </div>
    `;
    li.addEventListener('click', (e) => {
      if (e.target.closest('button')) return;
      selectedIdx = i;
      renderSidebar();
      renderInspector();
      refreshPreview(true);
    });
    li.querySelector('[data-mv="-1"]').onclick = () => moveScene(i, -1);
    li.querySelector('[data-mv="1"]').onclick = () => moveScene(i, 1);
    li.querySelector('[data-dup]').onclick = () => duplicateScene(i);
    li.querySelector('[data-del]').onclick = () => deleteScene(i);
    sceneItemsEl.appendChild(li);
  });
}

function moveScene(i, dir) {
  const j = i + dir;
  if (j < 0 || j >= chapter.scenes.length) return;
  const [item] = chapter.scenes.splice(i, 1);
  chapter.scenes.splice(j, 0, item);
  selectedIdx = j;
  saveDraft();
  renderSidebar();
  renderInspector();
}

function duplicateScene(i) {
  const copy = JSON.parse(JSON.stringify(chapter.scenes[i]));
  copy.id = `${copy.id}-copy`;
  copy.name = `${copy.name} (Copy)`;
  chapter.scenes.splice(i + 1, 0, copy);
  selectedIdx = i + 1;
  saveDraft();
  renderSidebar();
  renderInspector();
}

function deleteScene(i) {
  if (chapter.scenes.length <= 1) return alert('At least one scene is required.');
  chapter.scenes.splice(i, 1);
  selectedIdx = Math.max(0, Math.min(selectedIdx, chapter.scenes.length - 1));
  saveDraft();
  renderSidebar();
  renderInspector();
}

function renderInspector() {
  const s = chapter.scenes[selectedIdx];
  if (!s) { inspectorEl.innerHTML = ''; return; }
  inspectorEl.innerHTML = '';

  if (activeTab === 'layers') {
    inspectorEl.appendChild(buildCard('Scene Framing', [
      field('Display Name', 'text', s.name, (v) => { s.name = v; renderSidebar(); }),
      selectField('Alignment', s.align || 'center', ['center', 'left', 'right'], (v) => {
        if (v === 'center') delete s.align; else s.align = v;
      }),
      field('Height (vh)', 'number', s.heightVh ?? 130, (v) => { s.heightVh = Number(v); }),
      field('Max Width (px)', 'number', s.maxWidthPx ?? 720, (v) => {
        if (v === '') delete s.maxWidthPx; else s.maxWidthPx = Number(v);
      }),
      checkField('Full Bleed (100vw)', !!s.fullBleed, (v) => { if (v) s.fullBleed = true; else delete s.fullBleed; }),
      checkField('No Border Box', !!s.noBox, (v) => { if (v) s.noBox = true; else delete s.noBox; }),
    ]));

    if (s.type === 'title' || s.type === 'end') {
      inspectorEl.appendChild(buildCard('Title / End Copy', [
        field('Kicker', 'text', s.kicker || '', (v) => { s.kicker = v; }),
        field('Title', 'text', s.title || '', (v) => { s.title = v; }),
        field(s.type === 'title' ? 'Subtitle' : 'CTA Button', 'text', (s.type === 'title' ? s.subtitle : s.cta) || '', (v) => {
          if (s.type === 'title') s.subtitle = v; else s.cta = v;
        }),
      ]));
      return;
    }

    inspectorEl.appendChild(buildLayersCard('Desktop Layers (BG / Character / FX)', s, 'layers', false));
    inspectorEl.appendChild(buildLayersCard('Mobile 2.5D Layers (optional)', s, 'mobileLayers', true));
    inspectorEl.appendChild(buildCard('Mobile Split Fallback', [
      selectField('Mobile Split', s.mobileSplit || 'none', ['none', 'rtl', 'ltr'], (v) => {
        if (v === 'none') delete s.mobileSplit; else s.mobileSplit = v;
      }),
      imageField('Mobile Split Image', s.id, s.mobileSrc || '', (v) => {
        if (v.trim()) s.mobileSrc = v.trim(); else delete s.mobileSrc;
      }),
    ]));
  } else if (activeTab === 'camera') {
    inspectorEl.appendChild(buildCard('Page Background, Transition & FX', [
      selectField('Base Theme', s.theme || 'dark', ['dark', 'paper'], (v) => { s.theme = v; renderSidebar(); }),
      colorField('Page BG Color Override', s.bgColor || (s.theme === 'paper' ? '#f2f0eb' : '#111113'), (v) => {
        s.bgColor = v;
      }, () => { delete s.bgColor; saveDraft(); renderInspector(); }),
      selectField('Transition Wipe', s.wipe || 'bottom', ['bottom', 'split'], (v) => {
        if (v === 'bottom') delete s.wipe; else s.wipe = v;
      }),
      selectField('FX Mode', s.fxMode || 'void', ['void', 'pursuit', 'alley', 'whistle', 'dread', 'impact'], (v) => { s.fxMode = v; }),
      selectField('Audio Mood', s.audioMood || 'void', ['void', 'pursuit', 'whistle', 'dread', 'impact'], (v) => { s.audioMood = v; }),
      field('Speedlines (0..1)', 'number', s.speedlines ?? 0, (v) => { s.speedlines = Number(v); }, '', '0.05'),
      selectField('Scene Anim', s.anim || 'none', ['none', 'runBob', 'breathe', 'tremble'], (v) => {
        if (v === 'none') delete s.anim; else s.anim = v;
      }),
      checkField('Handheld Camera', !!s.handheld, (v) => { if (v) s.handheld = true; else delete s.handheld; }),
    ]));

    s.camera = s.camera || { zoomFrom: 1, zoomTo: 1.08, panXFrom: 0, panXTo: 0, panYFrom: 8, panYTo: -8 };
    inspectorEl.appendChild(buildCard('Camera Keyframes', [
      field('Zoom Start', 'number', s.camera.zoomFrom ?? 1, (v) => { s.camera.zoomFrom = Number(v); }, '', '0.01'),
      field('Zoom End', 'number', s.camera.zoomTo ?? 1.08, (v) => { s.camera.zoomTo = Number(v); }, '', '0.01'),
      field('Pan X Start (px)', 'number', s.camera.panXFrom ?? 0, (v) => { s.camera.panXFrom = Number(v); }),
      field('Pan X End (px)', 'number', s.camera.panXTo ?? 0, (v) => { s.camera.panXTo = Number(v); }),
      field('Pan Y Start (px)', 'number', s.camera.panYFrom ?? 0, (v) => { s.camera.panYFrom = Number(v); }),
      field('Pan Y End (px)', 'number', s.camera.panYTo ?? 0, (v) => { s.camera.panYTo = Number(v); }),
    ]));
  } else {
    inspectorEl.appendChild(buildListCard('Captions / Callouts (*WORD* = red)', s, 'captions', () => ({
      text: 'NEW *CALLOUT* TEXT',
      startAt: 0.25,
      endAt: 0.75,
      style: { bottom: '-20px', left: '20px' },
    }), (item, idx, remove) => {
      item.style = item.style || {};
      return subBox(`Callout #${idx + 1}`, remove, [
        field('Text (*WORD* = red)', 'text', item.text || '', (v) => { item.text = v; }),
        field('Start At (0..1)', 'number', item.startAt ?? 0.25, (v) => { item.startAt = Number(v); }, '', '0.02'),
        field('End At (0..1)', 'number', item.endAt ?? 0.75, (v) => { item.endAt = Number(v); }, '', '0.02'),
        field('Bottom', 'text', item.style.bottom || '', (v) => setOptStyle(item.style, 'bottom', v)),
        field('Left', 'text', item.style.left || '', (v) => setOptStyle(item.style, 'left', v)),
        field('Right', 'text', item.style.right || '', (v) => setOptStyle(item.style, 'right', v)),
      ]);
    }));

    inspectorEl.appendChild(buildListCard('SFX Callouts', s, 'sfx', () => ({
      text: 'WHOOSH!!',
      at: 0.35,
      style: { top: '20%', left: '-12px', fontSize: 'clamp(18px, 2.4vw, 28px)' },
    }), (item, idx, remove) => {
      item.style = item.style || {};
      return subBox(`SFX #${idx + 1}`, remove, [
        field('Text', 'text', item.text || '', (v) => { item.text = v; }),
        field('Trigger At (0..1)', 'number', item.at ?? 0.35, (v) => { item.at = Number(v); }, '', '0.02'),
        field('Top', 'text', item.style.top || '', (v) => setOptStyle(item.style, 'top', v)),
        field('Left', 'text', item.style.left || '', (v) => setOptStyle(item.style, 'left', v)),
        field('Right', 'text', item.style.right || '', (v) => setOptStyle(item.style, 'right', v)),
        field('Transform', 'text', item.style.transform || '', (v) => setOptStyle(item.style, 'transform', v)),
      ]);
    }));

    inspectorEl.appendChild(buildListCard('Scattered Ink Notes', s, 'inkNotes', () => ({
      text: 'INK NOTE',
      at: 0.3,
      style: { top: '25%', right: '-140px', fontSize: 'clamp(16px, 2vw, 24px)', transform: 'rotate(-8deg)' },
    }), (item, idx, remove) => {
      item.style = item.style || {};
      return subBox(`Ink Note #${idx + 1}`, remove, [
        field('Text', 'text', item.text || '', (v) => { item.text = v; }),
        field('Top', 'text', item.style.top || '', (v) => setOptStyle(item.style, 'top', v)),
        field('Left', 'text', item.style.left || '', (v) => setOptStyle(item.style, 'left', v)),
        field('Right', 'text', item.style.right || '', (v) => setOptStyle(item.style, 'right', v)),
        field('Transform', 'text', item.style.transform || '', (v) => setOptStyle(item.style, 'transform', v)),
      ]);
    }));

    const interType = s.interaction?.type || 'none';
    inspectorEl.appendChild(buildCard('Reader Interaction (Hold / Tap)', [
      selectField('Type', interType, ['none', 'hold', 'tap'], (v) => {
        if (v === 'none') delete s.interaction;
        else s.interaction = { type: v, label: 'HOLD TO ACT', completedLabel: 'DONE', ...(v === 'tap' ? { taps: 3 } : {}) };
        renderInspector();
      }),
      ...(s.interaction ? [
        field('Prompt Label', 'text', s.interaction.label || '', (v) => { s.interaction.label = v; }),
        field('Completed Label', 'text', s.interaction.completedLabel || '', (v) => { s.interaction.completedLabel = v; }),
        ...(s.interaction.type === 'tap' ? [field('Required Taps', 'number', s.interaction.taps ?? 3, (v) => { s.interaction.taps = Number(v); })] : []),
      ] : []),
    ]));
  }
}

function buildLayersCard(title, scene, key, isMobile) {
  const card = document.createElement('section');
  card.className = 'card';
  const list = scene[key] || [];

  const head = document.createElement('div');
  head.className = 'card-head';
  head.innerHTML = `
    <span class="card-title">${title} (${list.length})</span>
    <div class="row-actions">
      <button class="btn sm" data-preset="bg">+ BG</button>
      <button class="btn sm primary" data-preset="char">+ CHARACTER</button>
      <button class="btn sm" data-preset="fx">+ FX</button>
    </div>
  `;
  const addPreset = (kind) => {
    scene[key] = scene[key] || [];
    const preset = kind === 'bg'
      ? { src: '', depth: -0.35, z: -90, scale: 1.08 }
      : kind === 'fx'
        ? { src: '', depth: 0.1, z: -30, scale: 1.04, anim: 'tremble' }
        : {
            src: '',
            depth: 0.85,
            z: 75,
            scale: 1.0,
            anim: 'breathe',
            frameBreak: true,
            ...(isMobile ? { style: { position: 'absolute', width: '75%', height: 'auto', left: '15%', top: '40%', right: 'auto', bottom: 'auto', objectFit: 'contain' } } : {}),
          };
    scene[key].push(preset);
    saveDraft();
    renderSidebar();
    renderInspector();
  };
  head.querySelector('[data-preset="bg"]').onclick = () => addPreset('bg');
  head.querySelector('[data-preset="char"]').onclick = () => addPreset('char');
  head.querySelector('[data-preset="fx"]').onclick = () => addPreset('fx');
  card.appendChild(head);

  if (!isMobile && !list.length) {
    card.appendChild(imageField('Single Image (or add BG / Character layers above)', scene.id, scene.src || '', (v) => {
      if (v.trim()) scene.src = v.trim(); else delete scene.src;
    }));
  }

  list.forEach((layer, idx) => {
    const box = document.createElement('div');
    box.className = 'layer-card';
    const top = document.createElement('div');
    top.className = 'layer-top';

    const thumb = document.createElement('img');
    thumb.className = 'layer-thumb';
    thumb.src = resolveThumbSrc(layer.src);
    thumb.alt = `Layer ${idx + 1}`;

    const controls = document.createElement('div');
    controls.style.flex = '1';
    controls.style.display = 'flex';
    controls.style.flexDirection = 'column';
    controls.style.gap = '6px';

    const rowHead = document.createElement('div');
    rowHead.className = 'sub-item-head';
    rowHead.innerHTML = `<span class="sub-item-title">Layer #${idx + 1} (Z: ${layer.z ?? 0})</span>`;
    const delBtn = document.createElement('button');
    delBtn.className = 'btn sm danger';
    delBtn.textContent = 'REMOVE';
    delBtn.onclick = () => {
      scene[key].splice(idx, 1);
      if (!scene[key].length && isMobile) delete scene[key];
      saveDraft();
      renderSidebar();
      renderInspector();
    };
    rowHead.appendChild(delBtn);

    const upRow = createUploadRow(scene.id, layer.src, (newSrc, dataUrl) => {
      layer.src = newSrc;
      thumb.src = dataUrl || resolveThumbSrc(newSrc);
      saveDraft();
    });

    controls.append(rowHead, upRow);
    top.append(thumb, controls);
    box.appendChild(top);

    const grid = document.createElement('div');
    grid.className = 'grid';
    grid.append(
      field('Offset X (px)', 'number', layer.offsetX ?? 0, (v) => {
        const n = Number(v);
        if (n === 0 || v === '') delete layer.offsetX; else layer.offsetX = n;
      }, '0', '2'),
      field('Offset Y (px)', 'number', layer.offsetY ?? 0, (v) => {
        const n = Number(v);
        if (n === 0 || v === '') delete layer.offsetY; else layer.offsetY = n;
      }, '0', '2'),
      field('Rotate (deg)', 'number', layer.rotate ?? 0, (v) => {
        const n = Number(v);
        if (n === 0 || v === '') delete layer.rotate; else layer.rotate = n;
      }, '0', '0.5'),
      field('Scale', 'number', layer.scale ?? 1, (v) => { layer.scale = Number(v); }, '', '0.02'),
      field('Parallax Depth', 'number', layer.depth ?? 0, (v) => { layer.depth = Number(v); }, '', '0.05'),
      field('Z-Depth (px)', 'number', layer.z ?? 0, (v) => { layer.z = Number(v); }),
      selectField('Motion Loop', layer.anim || 'none', ['none', 'stalkerWalk', 'runnerStride', 'breathe', 'tremble'], (v) => {
        if (v === 'none') delete layer.anim; else layer.anim = v;
      }),
      checkField('Break Panel Border', !!layer.frameBreak, (v) => { if (v) layer.frameBreak = true; else delete layer.frameBreak; }),
    );
    if (isMobile) {
      layer.style = layer.style || {};
      grid.append(
        field('Width', 'text', layer.style.width || '', (v) => setOptStyle(layer.style, 'width', v)),
        field('Left', 'text', layer.style.left || '', (v) => setOptStyle(layer.style, 'left', v)),
        field('Top', 'text', layer.style.top || '', (v) => setOptStyle(layer.style, 'top', v)),
        field('Bottom', 'text', layer.style.bottom || '', (v) => setOptStyle(layer.style, 'bottom', v)),
      );
    }
    box.appendChild(grid);
    card.appendChild(box);
  });

  return card;
}

function createUploadRow(sceneId, currentSrc, onUpdate) {
  const row = document.createElement('div');
  row.className = 'layer-upload-row';

  const pathInput = document.createElement('input');
  pathInput.type = 'text';
  pathInput.value = currentSrc || '';
  pathInput.placeholder = './assets/pages/... or upload';
  pathInput.style.flex = '1';
  pathInput.style.minWidth = '140px';
  pathInput.style.background = '#0b0b0e';
  pathInput.style.border = '1px solid var(--border)';
  pathInput.style.color = 'var(--text)';
  pathInput.style.padding = '6px 8px';
  pathInput.style.fontSize = '11px';
  pathInput.addEventListener('input', () => onUpdate(pathInput.value, null));

  const upLabel = document.createElement('label');
  upLabel.className = 'btn sm primary upload-btn';
  upLabel.textContent = 'UPLOAD IMAGE';
  const fileIn = document.createElement('input');
  fileIn.type = 'file';
  fileIn.accept = 'image/*';
  fileIn.onchange = async () => {
    const file = fileIn.files?.[0];
    fileIn.value = '';
    if (!file) return;
    const dataUrl = await openCropModal(file);
    if (!dataUrl) return;
    const cleanName = file.name.replace(/\.[^.]+$/, '').replace(/[^a-zA-Z0-9_-]/g, '_');
    const relPath = `./assets/uploads/${sceneId}_${cleanName}.webp`;
    uploadCache[relPath] = dataUrl;
    pathInput.value = relPath;
    onUpdate(relPath, dataUrl);
  };
  upLabel.appendChild(fileIn);

  row.append(pathInput, upLabel);
  return row;
}

function imageField(label, sceneId, value, onChange) {
  const wrap = document.createElement('div');
  wrap.className = 'field';
  const lbl = document.createElement('label');
  lbl.textContent = label;
  const row = createUploadRow(sceneId, value, (newSrc) => {
    onChange(newSrc);
    saveDraft();
  });
  wrap.append(lbl, row);
  return wrap;
}

function resolveThumbSrc(src) {
  if (!src) return '';
  if (uploadCache[src]) return uploadCache[src];
  if (src.startsWith('./')) return `../../${src.slice(2)}`;
  return src;
}

function openCropModal(file) {
  return new Promise((resolve) => {
    const modal = document.getElementById('crop-modal');
    const canvas = document.getElementById('crop-canvas');
    const stage = document.getElementById('crop-stage');
    const dimsEl = document.getElementById('crop-dims');
    const trimEl = document.getElementById('crop-trim-3px');
    const ctx = canvas.getContext('2d');

    const img = new Image();
    const objUrl = URL.createObjectURL(file);

    let crop = { x: 0, y: 0, w: 0, h: 0 };
    let aspect = null;
    let dispScale = 1;
    let dragMode = null;
    let startPt = null;
    let startCrop = null;

    const cleanup = () => {
      modal.classList.add('hidden');
      URL.revokeObjectURL(objUrl);
      canvas.onpointerdown = null;
      window.onpointermove = null;
      window.onpointerup = null;
    };

    const clampCrop = (c) => {
      c.w = Math.max(20, Math.min(img.width, c.w));
      c.h = Math.max(20, Math.min(img.height, c.h));
      c.x = Math.max(0, Math.min(img.width - c.w, c.x));
      c.y = Math.max(0, Math.min(img.height - c.h, c.y));
      return c;
    };

    const draw = () => {
      const cw = canvas.width;
      const ch = canvas.height;
      ctx.clearRect(0, 0, cw, ch);
      ctx.drawImage(img, 0, 0, cw, ch);

      const rx = crop.x * dispScale;
      const ry = crop.y * dispScale;
      const rw = crop.w * dispScale;
      const rh = crop.h * dispScale;

      ctx.fillStyle = 'rgba(0, 0, 0, 0.58)';
      ctx.fillRect(0, 0, cw, ry);
      ctx.fillRect(0, ry + rh, cw, ch - (ry + rh));
      ctx.fillRect(0, ry, rx, rh);
      ctx.fillRect(rx + rw, ry, cw - (rx + rw), rh);

      ctx.strokeStyle = '#c82924';
      ctx.lineWidth = 2;
      ctx.strokeRect(rx, ry, rw, rh);

      // Corner handles
      ctx.fillStyle = '#fff';
      const hs = 8;
      [[rx, ry], [rx + rw, ry], [rx, ry + rh], [rx + rw, ry + rh]].forEach(([hx, hy]) => {
        ctx.fillRect(hx - hs / 2, hy - hs / 2, hs, hs);
      });

      const trim = trimEl.checked ? 6 : 0;
      dimsEl.textContent = `${Math.max(1, Math.round(crop.w) - trim)} × ${Math.max(1, Math.round(crop.h) - trim)}`;
    };

    const toImgPt = (e) => {
      const r = canvas.getBoundingClientRect();
      return {
        x: Math.max(0, Math.min(img.width, (e.clientX - r.left) / dispScale)),
        y: Math.max(0, Math.min(img.height, (e.clientY - r.top) / dispScale)),
      };
    };

    img.onload = () => {
      modal.classList.remove('hidden');
      const maxW = stage.clientWidth - 16;
      const maxH = stage.clientHeight - 16;
      dispScale = Math.min(maxW / img.width, maxH / img.height, 1);
      canvas.width = Math.round(img.width * dispScale);
      canvas.height = Math.round(img.height * dispScale);
      crop = { x: 0, y: 0, w: img.width, h: img.height };
      draw();
    };
    img.src = objUrl;

    document.querySelectorAll('[data-aspect]').forEach((btn) => {
      btn.onclick = () => {
        document.querySelectorAll('[data-aspect]').forEach((b) => b.classList.toggle('primary', b === btn));
        const val = btn.dataset.aspect;
        aspect = val === 'free' ? null : Number(val);
        if (aspect) {
          let w = crop.w;
          let h = w / aspect;
          if (h > img.height) { h = img.height; w = h * aspect; }
          crop = clampCrop({ x: crop.x, y: crop.y, w, h });
          draw();
        }
      };
    });

    document.getElementById('btn-crop-reset').onclick = () => {
      crop = { x: 0, y: 0, w: img.width, h: img.height };
      draw();
    };
    trimEl.onchange = draw;

    canvas.onpointerdown = (e) => {
      const pt = toImgPt(e);
      startPt = pt;
      startCrop = { ...crop };
      const tol = 18 / dispScale;
      const near = (ax, ay) => Math.hypot(pt.x - ax, pt.y - ay) < tol;

      if (near(crop.x + crop.w, crop.y + crop.h)) dragMode = 'br';
      else if (near(crop.x, crop.y)) dragMode = 'tl';
      else if (near(crop.x + crop.w, crop.y)) dragMode = 'tr';
      else if (near(crop.x, crop.y + crop.h)) dragMode = 'bl';
      else if (pt.x >= crop.x && pt.x <= crop.x + crop.w && pt.y >= crop.y && pt.y <= crop.y + crop.h) dragMode = 'move';
      else dragMode = 'new';
    };

    window.onpointermove = (e) => {
      if (!dragMode) return;
      const pt = toImgPt(e);
      const dx = pt.x - startPt.x;
      const dy = pt.y - startPt.y;

      if (dragMode === 'move') {
        crop = clampCrop({ ...startCrop, x: startCrop.x + dx, y: startCrop.y + dy });
      } else if (dragMode === 'br') {
        let w = Math.max(20, startCrop.w + dx);
        let h = aspect ? w / aspect : Math.max(20, startCrop.h + dy);
        crop = clampCrop({ x: startCrop.x, y: startCrop.y, w, h });
      } else if (dragMode === 'tl') {
        let w = Math.max(20, startCrop.w - dx);
        let h = aspect ? w / aspect : Math.max(20, startCrop.h - dy);
        crop = clampCrop({ x: startCrop.x + startCrop.w - w, y: startCrop.y + startCrop.h - h, w, h });
      } else if (dragMode === 'tr') {
        let w = Math.max(20, startCrop.w + dx);
        let h = aspect ? w / aspect : Math.max(20, startCrop.h - dy);
        crop = clampCrop({ x: startCrop.x, y: startCrop.y + startCrop.h - h, w, h });
      } else if (dragMode === 'bl') {
        let w = Math.max(20, startCrop.w - dx);
        let h = aspect ? w / aspect : Math.max(20, startCrop.h + dy);
        crop = clampCrop({ x: startCrop.x + startCrop.w - w, y: startCrop.y, w, h });
      } else if (dragMode === 'new') {
        const x = Math.min(startPt.x, pt.x);
        const y = Math.min(startPt.y, pt.y);
        const w = Math.max(20, Math.abs(dx));
        const h = aspect ? w / aspect : Math.max(20, Math.abs(dy));
        crop = clampCrop({ x, y, w, h });
      }
      draw();
    };

    window.onpointerup = () => { dragMode = null; };

    document.getElementById('btn-crop-cancel').onclick = () => { cleanup(); resolve(null); };
    document.getElementById('btn-crop-apply').onclick = () => {
      const trim = trimEl.checked ? 3 : 0;
      const sx = Math.round(crop.x) + trim;
      const sy = Math.round(crop.y) + trim;
      const sw = Math.max(1, Math.round(crop.w) - trim * 2);
      const sh = Math.max(1, Math.round(crop.h) - trim * 2);

      const maxW = 1800;
      const scale = sw > maxW ? maxW / sw : 1;
      const out = document.createElement('canvas');
      out.width = Math.round(sw * scale);
      out.height = Math.round(sh * scale);
      out.getContext('2d').drawImage(img, sx, sy, sw, sh, 0, 0, out.width, out.height);
      const dataUrl = out.toDataURL('image/webp', 0.92);
      cleanup();
      resolve(dataUrl);
    };
  });
}

function colorField(label, value, onChange, onClear) {
  const wrap = document.createElement('div');
  wrap.className = 'field';
  const lbl = document.createElement('label');
  lbl.textContent = label;
  const row = document.createElement('div');
  row.className = 'row-actions';
  const picker = document.createElement('input');
  picker.type = 'color';
  picker.value = /^#[0-9a-f]{6}$/i.test(value) ? value : '#111113';
  picker.style.width = '48px';
  picker.addEventListener('input', () => { onChange(picker.value); saveDraft(); });
  const clr = document.createElement('button');
  clr.type = 'button';
  clr.className = 'btn sm';
  clr.textContent = 'AUTO';
  clr.onclick = onClear;
  row.append(picker, clr);
  wrap.append(lbl, row);
  return wrap;
}

function buildListCard(title, scene, key, factory, renderItem) {
  const card = document.createElement('section');
  card.className = 'card';
  const list = scene[key] || [];
  const head = document.createElement('div');
  head.className = 'card-head';
  head.innerHTML = `<span class="card-title">${title} (${list.length})</span><button class="btn sm primary">+ ADD</button>`;
  head.querySelector('button').onclick = () => {
    scene[key] = scene[key] || [];
    scene[key].push(factory());
    saveDraft();
    renderInspector();
  };
  card.appendChild(head);
  list.forEach((item, idx) => {
    const remove = () => {
      scene[key].splice(idx, 1);
      if (!scene[key].length) delete scene[key];
      saveDraft();
      renderInspector();
    };
    card.appendChild(renderItem(item, idx, remove));
  });
  return card;
}

function buildCard(title, fields) {
  const card = document.createElement('section');
  card.className = 'card';
  card.innerHTML = `<div class="card-head"><span class="card-title">${title}</span></div>`;
  const grid = document.createElement('div');
  grid.className = 'grid';
  fields.forEach((f) => grid.appendChild(f));
  card.appendChild(grid);
  return card;
}

function subBox(title, onRemove, fields) {
  const box = document.createElement('div');
  box.className = 'sub-item';
  const head = document.createElement('div');
  head.className = 'sub-item-head';
  head.innerHTML = `<span class="sub-item-title">${title}</span><button class="btn sm danger">REMOVE</button>`;
  head.querySelector('button').onclick = onRemove;
  box.appendChild(head);
  const grid = document.createElement('div');
  grid.className = 'grid';
  fields.forEach((f) => grid.appendChild(f));
  box.appendChild(grid);
  return box;
}

function field(label, type, value, onChange, placeholder = '', step = 'any') {
  const wrap = document.createElement('div');
  wrap.className = 'field';
  const lbl = document.createElement('label');
  lbl.textContent = label;
  const input = document.createElement('input');
  input.type = type;
  input.value = value ?? '';
  if (placeholder) input.placeholder = placeholder;
  if (type === 'number') input.step = step;
  input.addEventListener('input', () => { onChange(input.value); saveDraft(); });
  wrap.append(lbl, input);
  return wrap;
}

function selectField(label, value, options, onChange) {
  const wrap = document.createElement('div');
  wrap.className = 'field';
  const lbl = document.createElement('label');
  lbl.textContent = label;
  const sel = document.createElement('select');
  options.forEach((opt) => {
    const o = document.createElement('option');
    o.value = opt;
    o.textContent = opt;
    if (opt === value) o.selected = true;
    sel.appendChild(o);
  });
  sel.addEventListener('change', () => { onChange(sel.value); saveDraft(); });
  wrap.append(lbl, sel);
  return wrap;
}

function checkField(label, checked, onChange) {
  const wrap = document.createElement('label');
  wrap.className = 'field-check';
  const input = document.createElement('input');
  input.type = 'checkbox';
  input.checked = checked;
  input.addEventListener('change', () => { onChange(input.checked); saveDraft(); });
  const span = document.createElement('span');
  span.textContent = label;
  wrap.append(input, span);
  return wrap;
}

function setOptStyle(obj, prop, val) {
  if (val.trim()) obj[prop] = val.trim();
  else delete obj[prop];
}

function escapeHtml(str) {
  return String(str).replace(/[&<>"']/g, (m) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[m]));
}
