/**
 * Virtual Smooth Scroll Engine (inspired by Santioni / Hydra Scroll controller).
 *
 * - Page itself has overflow: hidden.
 * - Captures wheel, touch drag, keyboard, and custom scrollbar drag.
 * - Frame-rate-normalized lerp: desktop ~0.08 (cinematic glide), mobile ~0.85 (responsive).
 * - Decaying inertia (*= 0.9) + anti-jitter trackpad direction-flip guard.
 * - Respects prefers-reduced-motion.
 */
export class VirtualScroll {
  constructor({ onUpdate } = {}) {
    this.onUpdate = onUpdate || (() => {});
    this.y = 0;
    this.targetY = 0;
    this.maxY = 0;
    this.inertia = 0;
    this.velocity = 0;
    this.lastY = 0;

    this.isMobile = /Mobi|Android|iPhone|iPad/i.test(navigator.userAgent) || window.innerWidth < 768;
    this.reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    this.lerpAlpha = this.reducedMotion ? 1 : (this.isMobile ? 0.85 : 0.08);

    // Anti-jitter trackpad direction flip guard
    this._lastSign = 0;
    this._flipCount = 0;
    this._blockUntil = 0;

    // Touch / pointer drag state
    this._touchActive = false;
    this._touchLastY = 0;

    this._lastTime = performance.now();
    this._rafId = null;

    this._bindEvents();
  }

  setMaxY(maxY) {
    this.maxY = Math.max(0, maxY);
    this.targetY = this._clamp(this.targetY);
    this.y = this._clamp(this.y);
  }

  scrollTo(y, instant = false) {
    this.targetY = this._clamp(y);
    this.inertia = 0;
    if (instant || this.reducedMotion) {
      this.y = this.targetY;
    }
  }

  start() {
    if (this._rafId) return;
    this._lastTime = performance.now();
    const tick = (now) => {
      const dt = Math.min(0.05, (now - this._lastTime) / 1000);
      this._lastTime = now;

      // Apply decaying inertia
      if (Math.abs(this.inertia) > 0.05) {
        this.targetY = this._clamp(this.targetY + this.inertia);
        this.inertia *= 0.9;
      } else {
        this.inertia = 0;
      }

      // Frame-rate normalized lerp (normalized to 60Hz baseline)
      const frameMultiplier = dt * 60;
      const alpha = this.lerpAlpha >= 1
        ? 1
        : 1 - Math.exp(Math.log(1 - this.lerpAlpha) * frameMultiplier);

      this.lastY = this.y;
      this.y += (this.targetY - this.y) * alpha;
      if (Math.abs(this.targetY - this.y) < 0.05) {
        this.y = this.targetY;
      }

      this.velocity = this.y - this.lastY;
      this.onUpdate(this.y, this.velocity, this.maxY);

      this._rafId = requestAnimationFrame(tick);
    };
    this._rafId = requestAnimationFrame(tick);
  }

  destroy() {
    if (this._rafId) cancelAnimationFrame(this._rafId);
    this._rafId = null;
  }

  _clamp(val) {
    return Math.max(0, Math.min(this.maxY, val));
  }

  _scaleWheelDelta(e) {
    let delta = e.deltaY;
    if (e.deltaMode === 1) delta *= 32; // line mode
    else if (e.deltaMode === 2) delta *= window.innerHeight; // page mode

    const ua = navigator.userAgent;
    const isMac = /Mac/i.test(navigator.platform);
    const isFirefox = /Firefox/i.test(ua);
    if (isMac && !isFirefox) delta *= 0.75;
    else if (!isMac && !isFirefox) delta *= 0.85;

    return delta;
  }

  _bindEvents() {
    window.addEventListener('wheel', (e) => {
      e.preventDefault();
      const now = performance.now();
      if (now < this._blockUntil) return;

      const delta = this._scaleWheelDelta(e);
      const sign = Math.sign(delta);
      if (sign !== 0 && this._lastSign !== 0 && sign !== this._lastSign && Math.abs(delta) < 12) {
        this._flipCount++;
        if (this._flipCount > 3) {
          this._blockUntil = now + 80;
          this._flipCount = 0;
          return;
        }
      } else {
        this._flipCount = 0;
      }
      if (sign !== 0) this._lastSign = sign;

      this.targetY = this._clamp(this.targetY + delta);
      this.inertia = delta * 0.14;
    }, { passive: false });

    window.addEventListener('touchstart', (e) => {
      if (e.touches.length !== 1) return;
      this._touchActive = true;
      this._touchLastY = e.touches[0].clientY;
      this.inertia = 0;
    }, { passive: true });

    window.addEventListener('touchmove', (e) => {
      if (!this._touchActive || e.touches.length !== 1) return;
      const cy = e.touches[0].clientY;
      const dy = (this._touchLastY - cy) * 1.35;
      this._touchLastY = cy;
      this.targetY = this._clamp(this.targetY + dy);
      this.inertia = dy * 0.25;
    }, { passive: true });

    window.addEventListener('touchend', () => {
      this._touchActive = false;
    }, { passive: true });

    window.addEventListener('keydown', (e) => {
      const step = window.innerHeight * 0.45;
      if (e.key === 'ArrowDown' || e.key === 'PageDown' || e.key === ' ') {
        e.preventDefault();
        this.targetY = this._clamp(this.targetY + (e.key === ' ' ? step * 1.2 : step));
      } else if (e.key === 'ArrowUp' || e.key === 'PageUp') {
        e.preventDefault();
        this.targetY = this._clamp(this.targetY - step);
      } else if (e.key === 'Home') {
        e.preventDefault();
        this.scrollTo(0);
      } else if (e.key === 'End') {
        e.preventDefault();
        this.scrollTo(this.maxY);
      }
    });

    window.addEventListener('resize', () => {
      this.isMobile = window.innerWidth < 768;
      if (!this.reducedMotion) {
        this.lerpAlpha = this.isMobile ? 0.85 : 0.08;
      }
    });
  }
}
