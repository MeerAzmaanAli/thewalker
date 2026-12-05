/**
 * Procedural FX & Post-Processing Canvas Engine.
 *
 * - Background layer: drifting ash/mist, passing pursuit streaks, radial speedlines.
 * - Foreground overlay: animated film grain, vignette, breath mist, ink-cloud wipe.
 */
export class FXEngine {
  constructor(bgCanvas, overlayCanvas) {
    this.bg = bgCanvas;
    this.bgCtx = bgCanvas.getContext('2d');
    this.ov = overlayCanvas;
    this.ovCtx = overlayCanvas.getContext('2d');

    this.width = window.innerWidth;
    this.height = window.innerHeight;
    this.dpr = Math.min(window.devicePixelRatio || 1, 2);

    this.particles = Array.from({ length: 56 }, () => this._spawnParticle());
    this.streaks = Array.from({ length: 24 }, () => this._spawnStreak());
    this.grainPattern = this._createGrainCanvas();

    this.speedlineIntensity = 0;
    this.targetSpeedline = 0;
    this.interactionBoost = 0;
    this.darkTheme = true;
    this.fxMode = 'void';

    // Ink-cloud transition wipe state
    this.wipeProgress = 1;
    this.wipeColor = '#f2f0eb';
    this.wipeBlobs = Array.from({ length: 14 }, (_, i) => ({
      x: (i / 13) * 1.1 - 0.05,
      r: 0.14 + Math.random() * 0.14,
      speed: 0.8 + Math.random() * 0.5,
    }));

    this.resize();
    window.addEventListener('resize', () => this.resize());
  }

  resize() {
    this.width = window.innerWidth;
    this.height = window.innerHeight;
    this.dpr = Math.min(window.devicePixelRatio || 1, 2);

    for (const c of [this.bg, this.ov]) {
      c.width = Math.floor(this.width * this.dpr);
      c.height = Math.floor(this.height * this.dpr);
      c.style.width = `${this.width}px`;
      c.style.height = `${this.height}px`;
    }
  }

  setSceneState({ speedlines = 0, darkTheme = true, fxMode = 'void' } = {}) {
    if (this.darkTheme !== darkTheme) {
      this.wipeProgress = 0;
      this.wipeColor = darkTheme ? '#111113' : '#f2f0eb';
    }
    this.targetSpeedline = speedlines;
    this.darkTheme = darkTheme;
    this.fxMode = fxMode;
  }

  setInteractionBoost(boost) {
    this.interactionBoost = Math.max(0, Math.min(1, boost));
  }

  render(scrollVelocity = 0, timeMs = 0) {
    const targetSL = Math.min(1, this.targetSpeedline + this.interactionBoost * 0.75);
    this.speedlineIntensity += (targetSL - this.speedlineIntensity) * 0.1;

    if (this.wipeProgress < 1) {
      this.wipeProgress = Math.min(1, this.wipeProgress + 0.032);
    }

    this._renderBg(scrollVelocity, timeMs);
    this._renderOverlay(timeMs);
  }

  _spawnParticle() {
    return {
      x: Math.random() * window.innerWidth,
      y: Math.random() * window.innerHeight,
      r: 0.8 + Math.random() * 2.4,
      vx: (Math.random() - 0.5) * 0.4,
      vy: -0.3 - Math.random() * 0.6,
      alpha: 0.15 + Math.random() * 0.45,
    };
  }

  _spawnStreak() {
    return {
      x: Math.random() * window.innerWidth,
      y: Math.random() * window.innerHeight,
      len: 40 + Math.random() * 140,
      speed: 8 + Math.random() * 14,
      alpha: 0.08 + Math.random() * 0.18,
    };
  }

  _createGrainCanvas() {
    const size = 128;
    const c = document.createElement('canvas');
    c.width = size;
    c.height = size;
    const ctx = c.getContext('2d');
    const img = ctx.createImageData(size, size);
    for (let i = 0; i < img.data.length; i += 4) {
      const v = Math.random() * 255;
      img.data[i] = v;
      img.data[i + 1] = v;
      img.data[i + 2] = v;
      img.data[i + 3] = 18;
    }
    ctx.putImageData(img, 0, 0);
    return c;
  }

  _renderBg(velocity, timeMs) {
    const ctx = this.bgCtx;
    ctx.save();
    ctx.scale(this.dpr, this.dpr);
    ctx.clearRect(0, 0, this.width, this.height);

    const color = this.darkTheme ? '255, 255, 255' : '20, 20, 24';

    // Drifting ash / mist particles
    for (const p of this.particles) {
      p.x += p.vx;
      p.y += p.vy - velocity * 0.25;
      if (p.y < -10) p.y = this.height + 10;
      if (p.y > this.height + 10) p.y = -10;
      if (p.x < -10) p.x = this.width + 10;
      if (p.x > this.width + 10) p.x = -10;

      ctx.fillStyle = `rgba(${color}, ${p.alpha})`;
      ctx.beginPath();
      ctx.arc(p.x, p.y, p.r, 0, Math.PI * 2);
      ctx.fill();
    }

    // Passing rooftop wind/pursuit streaks
    if (this.fxMode === 'pursuit' || this.fxMode === 'alley') {
      ctx.strokeStyle = `rgba(${color}, 0.14)`;
      ctx.lineWidth = 1.2;
      for (const s of this.streaks) {
        s.x -= s.speed * (1 + Math.abs(velocity) * 0.08);
        if (s.x + s.len < 0) {
          s.x = this.width + Math.random() * 120;
          s.y = Math.random() * this.height;
        }
        ctx.beginPath();
        ctx.moveTo(s.x, s.y);
        ctx.lineTo(s.x + s.len, s.y + (this.fxMode === 'alley' ? 18 : 0));
        ctx.stroke();
      }
    }

    // Procedural manga radial speedlines
    if (this.speedlineIntensity > 0.02) {
      const cx = this.width * 0.5;
      const cy = this.height * 0.5;
      const maxR = Math.hypot(cx, cy) * 1.1;
      const count = 64;
      const jitter = Math.floor(timeMs / 75);
      ctx.strokeStyle = this.darkTheme
        ? `rgba(255, 255, 255, ${0.18 * this.speedlineIntensity})`
        : `rgba(17, 17, 19, ${0.16 * this.speedlineIntensity})`;

      for (let i = 0; i < count; i++) {
        const angle = (i / count) * Math.PI * 2 + ((i * 17 + jitter) % 7) * 0.008;
        const innerR = maxR * (0.32 + ((i * 13 + jitter) % 5) * 0.04);
        ctx.lineWidth = 1 + ((i + jitter) % 2);
        ctx.beginPath();
        ctx.moveTo(cx + Math.cos(angle) * innerR, cy + Math.sin(angle) * innerR);
        ctx.lineTo(cx + Math.cos(angle) * maxR, cy + Math.sin(angle) * maxR);
        ctx.stroke();
      }
    }

    ctx.restore();
  }

  _renderOverlay(timeMs) {
    const ctx = this.ovCtx;
    ctx.save();
    ctx.scale(this.dpr, this.dpr);
    ctx.clearRect(0, 0, this.width, this.height);

    // Animated film grain
    const ox = (timeMs * 0.08) % 128;
    const oy = (timeMs * 0.06) % 128;
    const pat = ctx.createPattern(this.grainPattern, 'repeat');
    if (pat) {
      ctx.translate(-ox, -oy);
      ctx.fillStyle = pat;
      ctx.fillRect(ox, oy, this.width + 128, this.height + 128);
      ctx.translate(ox, oy);
    }

    // Edge vignette + red tension pulse during reader interaction
    const redAlpha = this.interactionBoost * 0.34;
    const grad = ctx.createRadialGradient(
      this.width * 0.5,
      this.height * 0.5,
      Math.min(this.width, this.height) * (0.34 - this.interactionBoost * 0.08),
      this.width * 0.5,
      this.height * 0.5,
      Math.hypot(this.width, this.height) * 0.58
    );
    grad.addColorStop(0, 'rgba(0,0,0,0)');
    grad.addColorStop(
      1,
      redAlpha > 0.02
        ? `rgba(140, 18, 16, ${0.35 + redAlpha})`
        : (this.darkTheme ? 'rgba(0,0,0,0.48)' : 'rgba(0,0,0,0.16)')
    );
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, this.width, this.height);

    // Organic ink-cloud transition wipe on theme shift
    if (this.wipeProgress < 1) {
      const p = this.wipeProgress;
      const fade = p < 0.5 ? p * 2 : (1 - p) * 2;
      ctx.fillStyle = this.wipeColor;
      ctx.globalAlpha = Math.min(0.85, fade * 0.85);
      for (const b of this.wipeBlobs) {
        const bx = b.x * this.width;
        const by = this.height * (1.15 - p * 1.3 * b.speed);
        const br = b.r * Math.max(this.width, this.height) * (0.6 + fade * 0.6);
        ctx.beginPath();
        ctx.arc(bx, by, br, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.globalAlpha = 1;
    }

    ctx.restore();
  }
}
