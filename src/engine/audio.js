/**
 * Atmospheric Web Audio Engine.
 *
 * Synthesizes dark manga ambience (sub-bass drone + eerie alley wind/whistle)
 * that modulates with scene mood and scroll velocity, with zero external audio
 * dependencies required for prototyping.
 */
export class AudioEngine {
  constructor() {
    this.ctx = null;
    this.enabled = false;
    this.masterGain = null;
    this.droneOsc = null;
    this.droneFilter = null;
    this.whistleGain = null;
    this.whistleOsc = null;
    this.currentMood = 'void';
  }

  toggle() {
    if (!this.ctx) {
      this._init();
    }
    this.enabled = !this.enabled;
    if (this.ctx.state === 'suspended' && this.enabled) {
      this.ctx.resume();
    }
    const target = this.enabled ? 0.35 : 0.0001;
    this.masterGain.gain.setTargetAtTime(target, this.ctx.currentTime, 0.25);
    return this.enabled;
  }

  setMood(mood = 'void') {
    if (mood === this.currentMood) return;
    this.currentMood = mood;
    if (!this.ctx || !this.enabled) return;

    const now = this.ctx.currentTime;
    const freqMap = {
      void: { drone: 55, filter: 180, whistle: 0.0 },
      pursuit: { drone: 62, filter: 280, whistle: 0.01 },
      whistle: { drone: 58, filter: 240, whistle: 0.045 },
      dread: { drone: 49, filter: 360, whistle: 0.015 },
      impact: { drone: 44, filter: 480, whistle: 0.0 },
    };
    const cfg = freqMap[mood] || freqMap.void;
    this.droneOsc.frequency.setTargetAtTime(cfg.drone, now, 0.6);
    this.droneFilter.frequency.setTargetAtTime(cfg.filter, now, 0.5);
    this.whistleGain.gain.setTargetAtTime(cfg.whistle, now, 0.8);
  }

  playImpact() {
    if (!this.ctx || !this.enabled) return;
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(110, now);
    osc.frequency.exponentialRampToValueAtTime(34, now + 0.22);
    g.gain.setValueAtTime(0.45, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.24);
    osc.connect(g);
    g.connect(this.masterGain);
    osc.start(now);
    osc.stop(now + 0.25);
  }

  _init() {
    const AudioCtx = window.AudioContext || window.webkitAudioContext;
    this.ctx = new AudioCtx();

    this.masterGain = this.ctx.createGain();
    this.masterGain.gain.value = 0.0001;
    this.masterGain.connect(this.ctx.destination);

    // Sub-bass drone
    this.droneOsc = this.ctx.createOscillator();
    this.droneOsc.type = 'sawtooth';
    this.droneOsc.frequency.value = 55;

    this.droneFilter = this.ctx.createBiquadFilter();
    this.droneFilter.type = 'lowpass';
    this.droneFilter.frequency.value = 180;

    const droneGain = this.ctx.createGain();
    droneGain.gain.value = 0.45;

    this.droneOsc.connect(this.droneFilter);
    this.droneFilter.connect(droneGain);
    droneGain.connect(this.masterGain);
    this.droneOsc.start();

    // Eerie alley whistle (for "PHWEE / WHEE" panel)
    this.whistleOsc = this.ctx.createOscillator();
    this.whistleOsc.type = 'sine';
    this.whistleOsc.frequency.value = 880;

    const lfo = this.ctx.createOscillator();
    lfo.frequency.value = 2.4;
    const lfoGain = this.ctx.createGain();
    lfoGain.gain.value = 26;
    lfo.connect(lfoGain);
    lfoGain.connect(this.whistleOsc.frequency);

    this.whistleGain = this.ctx.createGain();
    this.whistleGain.gain.value = 0.0;

    this.whistleOsc.connect(this.whistleGain);
    this.whistleGain.connect(this.masterGain);
    this.whistleOsc.start();
    lfo.start();
  }
}
