// Procedural Web Audio: MQ-9 turboprop, UAP proximity crackle, UI/event sounds.
import { prefs } from './state.js';

const MASTER_LEVEL = 0.22;

// copies); every mix change is done here in code. Loaded + decoded once, lazily, from init() (which only
// runs after unlock() inside a user gesture and with audio enabled), downmixed to mono, then played
// through this.master so the Audio toggle / MASTER_LEVEL / quiet() scenes apply as for the procedural sounds.
//  - radar:  detune -700 c (a fifth down: 1.32 kHz -> ~0.88 kHz) so it no longer shares the 1,320 Hz
//            pitch of the CIVNET ping (playSocialPing) nor sits a semitone off its 1,046 Hz minor ping.
//  - static: the file peaks at -29 dBFS; gain 10 (+20 dB) -> ~-9 dBFS peak; only the first 3 s are used.
//  - helo:   the file clips (+1.46 dBFS = x1.18); gain 0.4 -> peak ~-6.5 dBFS, under the prop / rush;
//            high-passed at 220 Hz to stay out of the MQ-9 prop band (28-168 Hz) and ducked in POD view
//            and while the close-pass rush is loud.
const SAMPLE_DEFS = {
  radar: { file: 'unfa-radar-584179.ogg', gain: 0.3, detune: -700 },
  static: { file: 'tesseract31246-radio-static-766954.ogg', gain: 10, detune: 0, dur: 3, fadeIn: 0.2, fadeOut: 0.25 },
  helo: { file: 'qubodup-helicopter-loop-187678.ogg', gain: 0.4, detune: 0, fade: 0.25, highpass: 220 }
};
const RADAR_MIN_GAP_MS = 1500;
const SAMPLE_STOP_FADE = 0.12;

function sampleUrl(file) {
  try { return new URL('../assets/audio/' + file, import.meta.url).href; } catch (e) { return 'assets/audio/' + file; }
}

// Average all channels into a fresh 1-channel buffer; the multi-channel original is not kept.
function downmixMono(ctx, buf) {
  if (buf.numberOfChannels === 1) return buf;
  const len = buf.length;
  const mono = ctx.createBuffer(1, len, buf.sampleRate);
  const out = mono.getChannelData(0);
  const n = buf.numberOfChannels;
  for (let c = 0; c < n; c++) {
    const d = buf.getChannelData(c);
    for (let i = 0; i < len; i++) out[i] += d[i];
  }
  const k = 1 / n;
  for (let i = 0; i < len; i++) out[i] *= k;
  return mono;
}

function bufferPeak(buf) {
  const d = buf.getChannelData(0);
  let p = 0;
  for (let i = 0; i < d.length; i++) { const a = d[i] < 0 ? -d[i] : d[i]; if (a > p) p = a; }
  return p;
}

// decodeAudioData: promise form where supported, callback form for older (webkit) Safari.
function decode(ctx, ab) {
  return new Promise((resolve, reject) => {
    let settled = false;
    const ok = (b) => { if (!settled) { settled = true; b ? resolve(b) : reject(new Error('empty decode')); } };
    const bad = (e) => { if (!settled) { settled = true; reject(e || new Error('decode failed')); } };
    try {
      const p = ctx.decodeAudioData(ab, ok, bad);
      if (p && typeof p.then === 'function') p.then(ok, bad);
    } catch (e) { bad(e); }
  });
}

function noiseBuffer(ctx, secs) {
  const len = Math.floor(ctx.sampleRate * secs);
  const buf = ctx.createBuffer(1, len, ctx.sampleRate);
  const d = buf.getChannelData(0);
  for (let i = 0; i < len; i++) d[i] = Math.random() * 2 - 1;
  return buf;
}

function distCurve(amount) {
  const n = 256;
  const c = new Float32Array(n);
  for (let i = 0; i < n; i++) {
    const x = (i / (n - 1)) * 2 - 1;
    c[i] = Math.tanh(x * amount);
  }
  return c;
}

export const audio = {
  ctx: null,
  master: null,
  servoGain: null,
  servoOsc: null,
  propGain: null,
  propRate: null,
  hum: null,
  initialized: false,
  // Browsers block AudioContext start/resume without a user gesture. Nothing may construct or
  // resume a context until unlock() succeeds from inside a real gesture handler.
  unlocked: false,
  propTarget: 0,
  scene: 'silent',

  quiet() {
    return this.scene === 'silent' || this.scene === 'theater' || this.scene === 'briefing' ||
      this.scene === 'debrief' || this.scene === 'gameover';
  },

  themeScene() {
    return this.scene === 'theater' || this.scene === 'briefing';
  },

  startTheme() {
    if (!prefs.audioEnabled || prefs.musicEnabled === false) return;
    if (!this.initialized) this.init();
    if (!this.ctx) return;
    this._beginTheme();
  },

  _beginTheme() {
    if (prefs.musicEnabled === false || !this.ctx) return;
    this._buildTheme();
    const th = this.theme;
    if (this.ctx.state === 'suspended') this.ctx.resume();
    if (th.on) return;
    th.on = true;
    th.bus.gain.setTargetAtTime(0.35, this.ctx.currentTime, 0.6);
    this._themeNote();
  },

  stopTheme() {
    const th = this.theme;
    if (!th) return;
    th.on = false;
    if (th.timer) { clearTimeout(th.timer); th.timer = null; }
    th.bus.gain.setTargetAtTime(0, this.ctx.currentTime, 0.5);
  },

  refreshTheme() {
    if (this.themeScene() && prefs.audioEnabled && prefs.musicEnabled !== false) this.startTheme();
    else this.stopTheme();
  },

  _buildTheme() {
    if (this.theme) return;
    const ctx = this.ctx;
    const bus = ctx.createGain();
    bus.gain.value = 0;
    const lp = ctx.createBiquadFilter();
    lp.type = 'lowpass';
    lp.frequency.value = 1400;
    lp.Q.value = 0.4;
    bus.connect(lp);
    lp.connect(this.master);

    const pulse = ctx.createGain();
    pulse.gain.value = 0.75;
    pulse.connect(bus);
    const plfo = ctx.createOscillator();
    plfo.frequency.value = 0.11;
    const plg = ctx.createGain();
    plg.gain.value = 0.25;
    plfo.connect(plg);
    plg.connect(pulse.gain);
    plfo.start();

    // low drone around A
    [[55, 'sine', 0.5], [82.41, 'triangle', 0.14], [27.5, 'sine', 0.3]].forEach(([f, type, g]) => {
      const o = ctx.createOscillator();
      o.type = type;
      o.frequency.value = f;
      const og = ctx.createGain();
      og.gain.value = g;
      o.connect(og);
      og.connect(pulse);
      o.start();
    });

    // dark pad with slow filter sweep
    const padF = ctx.createBiquadFilter();
    padF.type = 'lowpass';
    padF.frequency.value = 500;
    padF.Q.value = 2;
    const padG = ctx.createGain();
    padG.gain.value = 0.07;
    padF.connect(padG);
    padG.connect(pulse);
    [[110, -6], [130.81, 4], [164.81, -3], [220, 7]].forEach(([f, det]) => {
      const o = ctx.createOscillator();
      o.type = 'sawtooth';
      o.frequency.value = f;
      o.detune.value = det;
      o.connect(padF);
      o.start();
    });
    const slfo = ctx.createOscillator();
    slfo.frequency.value = 0.06;
    const slg = ctx.createGain();
    slg.gain.value = 280;
    slfo.connect(slg);
    slg.connect(padF.frequency);
    slfo.start();

    // echoing note bus
    const noteIn = ctx.createGain();
    noteIn.gain.value = 1;
    const dl = ctx.createDelay(1.5);
    dl.delayTime.value = 0.52;
    const fb = ctx.createGain();
    fb.gain.value = 0.42;
    const dlp = ctx.createBiquadFilter();
    dlp.type = 'lowpass';
    dlp.frequency.value = 1600;
    noteIn.connect(bus);
    noteIn.connect(dl);
    dl.connect(dlp);
    dlp.connect(fb);
    fb.connect(dl);
    dlp.connect(bus);

    this.theme = { bus, noteIn, step: 0, timer: null, on: false };
  },

  _themeNote() {
    const th = this.theme;
    if (!th || !th.on || !this.ctx) return;
    const ctx = this.ctx;
    const seq = [0, 7, 10, 5, 3, 12, 8, 2];
    th.step++;
    if (Math.random() < 0.5) {
      const semi = seq[th.step % seq.length];
      const f = 440 * Math.pow(2, semi / 12);
      const now = ctx.currentTime + 0.05;
      const o = ctx.createOscillator();
      o.type = 'sine';
      o.frequency.value = f;
      const o2 = ctx.createOscillator();
      o2.type = 'triangle';
      o2.frequency.value = f * 1.003;
      const g = ctx.createGain();
      g.gain.setValueAtTime(0.0001, now);
      g.gain.linearRampToValueAtTime(0.06, now + 0.08);
      g.gain.exponentialRampToValueAtTime(0.0005, now + 2.4);
      o.connect(g);
      o2.connect(g);
      g.connect(th.noteIn);
      o.start(now);
      o2.start(now);
      o.stop(now + 2.5);
      o2.stop(now + 2.5);
    }
    th.timer = setTimeout(() => this._themeNote(), 1700 + Math.random() * 1800);
  },

  setScene(scene) {
    if (scene === this.scene) return;
    this.scene = scene;
    this.refreshTheme();
    if (!this.initialized) return;
    if (this.quiet()) {
      const t = this.ctx.currentTime;
      this.propGain.gain.setTargetAtTime(0, t, 0.05);
      this.hum.bus.gain.setTargetAtTime(0, t, 0.05);
      this.rush.gain.gain.setTargetAtTime(0, t, 0.05);
      this.servoGain.gain.setTargetAtTime(0, t, 0.05);
      this.stopSamples();
    }
  },

  // Call from a user-gesture handler. Returns true once audio may be started.
  unlock() {
    if (this.unlocked) return true;
    const ua = navigator.userActivation;
    if (ua && !ua.isActive) return false; // e.g. Escape keydown does not grant activation
    this.unlocked = true;
    return true;
  },

  init() {
    if (this.initialized || !this.unlocked) return;
    const AudioCtx = window.AudioContext || window.webkitAudioContext;
    if (!AudioCtx) return;
    const ctx = this.ctx = new AudioCtx();
    this.master = ctx.createGain();
    this.master.gain.value = prefs.audioEnabled ? MASTER_LEVEL : 0;
    this.master.connect(ctx.destination);

    // ---- Turboprop: filtered noise + blade-pass harmonics with roughness ----
    this.propGain = ctx.createGain();
    this.propGain.gain.value = 0;
    this.propGain.connect(this.master);

    const nz = ctx.createBufferSource();
    nz.buffer = noiseBuffer(ctx, 2);
    nz.loop = true;
    const bp = ctx.createBiquadFilter();
    bp.type = 'bandpass';
    bp.frequency.value = 140;
    bp.Q.value = 0.6;
    this.propBp = bp;
    const ng = ctx.createGain();
    ng.gain.value = 0.7;
    nz.connect(bp).connect(ng).connect(this.propGain);
    nz.start();

    const lp = ctx.createBiquadFilter();
    lp.type = 'lowpass';
    lp.frequency.value = 280;
    lp.connect(this.propGain);
    this.propOscs = [];
    [[56, 0.38, 'sine'], [112, 0.2, 'sine'], [168, 0.08, 'triangle'], [28, 0.26, 'sine'], [84, 0.1, 'sawtooth']].forEach(([f, g, t]) => {
      const o = ctx.createOscillator();
      o.type = t;
      o.frequency.value = f;
      const og = ctx.createGain();
      og.gain.value = g;
      o.connect(og).connect(lp);
      o.start();
      this.propOscs.push({ o, base: f });
    });
    // continuous engine/cabin hum under the prop
    const cab = ctx.createOscillator();
    cab.type = 'sine';
    cab.frequency.value = 38;
    const cabG = ctx.createGain();
    cabG.gain.value = 0.18;
    cab.connect(cabG).connect(this.propGain);
    cab.start();

    // close-pass air rush: lowpassed noise only
    const rn = ctx.createBufferSource();
    rn.buffer = noiseBuffer(ctx, 2);
    rn.loop = true;
    const rlp = ctx.createBiquadFilter();
    rlp.type = 'lowpass';
    rlp.frequency.value = 700;
    const rg = ctx.createGain();
    rg.gain.value = 0;
    rn.connect(rlp).connect(rg).connect(this.master);
    rn.start();
    this.rush = { gain: rg, lp: rlp };

    // ---- UAP proximity: detuned distorted pair + crackle ----
    const humBus = ctx.createGain();
    humBus.gain.value = 0;
    const shaper = ctx.createWaveShaper();
    shaper.curve = distCurve(6);
    const humLp = ctx.createBiquadFilter();
    humLp.type = 'lowpass';
    humLp.frequency.value = 800;
    shaper.connect(humLp).connect(humBus).connect(this.master);
    const a = ctx.createOscillator();
    a.type = 'sawtooth';
    a.frequency.value = 110;
    const b = ctx.createOscillator();
    b.type = 'sawtooth';
    b.frequency.value = 110 * 1.0125;
    const ag = ctx.createGain();
    ag.gain.value = 0.5;
    a.connect(ag).connect(shaper);
    b.connect(ag);
    a.start();
    b.start();
    const crk = ctx.createBufferSource();
    crk.buffer = noiseBuffer(ctx, 1.5);
    crk.loop = true;
    const crkHp = ctx.createBiquadFilter();
    crkHp.type = 'highpass';
    crkHp.frequency.value = 3000;
    const crkG = ctx.createGain();
    crkG.gain.value = 0.03;
    crk.connect(crkHp).connect(crkG).connect(shaper);
    crk.start();
    this.hum = { bus: humBus, a, b, crkG };

    this.servoOsc = ctx.createOscillator();
    this.servoOsc.type = 'triangle';
    this.servoOsc.frequency.value = 190;
    this.servoGain = ctx.createGain();
    this.servoGain.gain.value = 0;
    this.servoOsc.connect(this.servoGain).connect(this.master);
    this.servoOsc.start();

    this.initialized = true;
    this._loadSamples();
  },

  // samples[name] = { status: 'idle'|'loading'|'loaded'|'failed', buffer, peak, playing: Set<voice>, ... }
  samples: null,
  _rushLevel: 0,
  _lastRadarMs: -Infinity,
  _heloVoice: null,

  _sampleSlots() {
    if (!this.samples) {
      this.samples = {};
      for (const name of Object.keys(SAMPLE_DEFS)) {
        this.samples[name] = { status: 'idle', buffer: null, peak: 0, duration: 0, playing: new Set(), started: 0, skipped: 0, error: null };
      }
    }
    return this.samples;
  },

  _loadSamples() {
    if (!this.ctx) return;
    const slots = this._sampleSlots();
    for (const name of Object.keys(SAMPLE_DEFS)) {
      const s = slots[name];
      if (s.status !== 'idle') continue; // decode each file once
      s.status = 'loading';
      const url = sampleUrl(SAMPLE_DEFS[name].file);
      let p;
      try {
        p = fetch(url).then((r) => {
          if (!r.ok) throw new Error('HTTP ' + r.status);
          return r.arrayBuffer();
        }).then((ab) => decode(this.ctx, ab));
      } catch (e) { p = Promise.reject(e); }
      p.then((buf) => {
        const mono = downmixMono(this.ctx, buf);
        s.buffer = mono;
        s.peak = bufferPeak(mono);
        s.duration = mono.duration;
        s.status = 'loaded';
      }).catch((e) => {
        // Fallback = today's behaviour for this slot (silence). One warning per file at most.
        s.status = 'failed';
        s.error = String((e && e.message) || e || 'error');
        try { console.warn(`[audio] sample "${name}" unavailable (${s.error}); slot stays silent.`); } catch (_) { /* ignore */ }
      });
    }
  },

  _canPlaySample(name) {
    if (!this.initialized || !this.ctx || !prefs.audioEnabled || this.quiet()) return null;
    const s = this.samples && this.samples[name];
    if (!s || s.status !== 'loaded' || !s.buffer) return null;
    return s;
  },

  // One voice: BufferSource -> [highpass] -> own gain -> master.
  _startVoice(name, { loop = false, offset = 0, dur = null, fadeIn = 0.01, fadeOut = 0, level = 1 } = {}) {
    const s = this._canPlaySample(name);
    if (!s) return null;
    const def = SAMPLE_DEFS[name];
    const ctx = this.ctx;
    if (ctx.state === 'suspended') {
      const p = ctx.resume();
      if (p && typeof p.catch === 'function') p.catch(() => {});
    }
    const t = ctx.currentTime + 0.01;
    const src = ctx.createBufferSource();
    src.buffer = s.buffer;
    src.loop = loop;
    if (def.detune) {
      if (src.detune) src.detune.value = def.detune;
      else src.playbackRate.value = Math.pow(2, def.detune / 1200); // older engines without detune
    }
    const g = ctx.createGain();
    const peakGain = def.gain * level;
    // Anchor at near-silence immediately (a new GainNode defaults to 1.0), so a stop
    // landing before the scheduled start can never hold or ramp from full gain.
    g.gain.value = 0.0001;
    g.gain.setValueAtTime(0.0001, ctx.currentTime);
    g.gain.setValueAtTime(0.0001, t);
    g.gain.linearRampToValueAtTime(peakGain, t + Math.max(0.005, fadeIn));
    let node = src;
    if (def.highpass) {
      const hp = ctx.createBiquadFilter();
      hp.type = 'highpass';
      hp.frequency.value = def.highpass;
      hp.Q.value = 0.7;
      src.connect(hp);
      node = hp;
    }
    node.connect(g).connect(this.master);
    const voice = { name, src, gain: g, startedAt: t, stopping: false };
    if (dur != null) {
      const end = t + dur;
      if (fadeOut > 0) {
        g.gain.setValueAtTime(peakGain, Math.max(t + fadeIn, end - fadeOut));
        g.gain.linearRampToValueAtTime(0.0001, end);
      }
      src.start(t, offset, dur); // duration arg ends the source; no separate stop() needed
    } else {
      src.start(t, offset);
    }
    src.onended = () => {
      s.playing.delete(voice);
      if (this._heloVoice === voice) this._heloVoice = null;
      try { g.disconnect(); } catch (e) { /* ignore */ }
    };
    s.playing.add(voice);
    s.started++;
    return voice;
  },

  _stopVoice(voice, fade = SAMPLE_STOP_FADE) {
    if (!voice || voice.stopping || !this.ctx) return;
    voice.stopping = true;
    const t = this.ctx.currentTime;
    const g = voice.gain.gain;
    if (t < voice.startedAt) {
      // Stopped before its scheduled start: drop the fade-in, keep it silent, and end it
      // at the start time so it never sounds (no ramp from a held value).
      try {
        g.cancelScheduledValues(0);
        g.setValueAtTime(0.0001, t);
        voice.src.stop(voice.startedAt);
      } catch (e) {
        try { voice.src.stop(); } catch (_) { /* already stopped */ }
      }
      return;
    }
    try {
      if (g.cancelAndHoldAtTime) g.cancelAndHoldAtTime(t);
      else { g.cancelScheduledValues(t); g.setValueAtTime(g.value, t); }
      g.linearRampToValueAtTime(0.0001, t + fade);
      voice.src.stop(t + fade + 0.02);
    } catch (e) {
      try { voice.src.stop(); } catch (_) { /* already stopped */ }
    }
  },

  // Radar ping: radar-station identification and SAM launch. At most one per 1.5 s.
  playRadarPing() {
    if (!this._canPlaySample('radar')) return false;
    const now = performance.now();
    if (now - this._lastRadarMs < RADAR_MIN_GAP_MS) { this.samples.radar.skipped++; return false; }
    this._lastRadarMs = now;
    return Boolean(this._startVoice('radar', { fadeIn: 0.005 }));
  },

  // Radio static: ~3 s one-shot from the start of the file per EW burst.
  playStatic() {
    if (!this._canPlaySample('static')) return false;
    const def = SAMPLE_DEFS.static;
    for (const v of this.samples.static.playing) this._stopVoice(v, 0.08); // a new burst replaces the old one
    return Boolean(this._startVoice('static', { offset: 0, dur: Math.min(def.dur, this.samples.static.duration), fadeIn: def.fadeIn, fadeOut: def.fadeOut }));
  },

  // Helo loop: call every frame with whether the replacement helicopter is flying (and the night not frozen).
  // At most one instance; fades in/out; ducked in POD view (prop audible) and under the close-pass rush.
  updateHeloLoop(flying) {
    const want = Boolean(flying) && Boolean(this._canPlaySample('helo'));
    const v = this._heloVoice && !this._heloVoice.stopping ? this._heloVoice : null;
    if (!want) {
      if (v) this._stopVoice(v, SAMPLE_DEFS.helo.fade);
      this._heloVoice = null;
      return;
    }
    const duck = this._heloDuck();
    if (!v) {
      this._heloVoice = this._startVoice('helo', { loop: true, fadeIn: SAMPLE_DEFS.helo.fade, level: duck });
      return;
    }
    if (this.ctx.currentTime > v.startedAt + SAMPLE_DEFS.helo.fade) {
      v.gain.gain.setTargetAtTime(SAMPLE_DEFS.helo.gain * duck, this.ctx.currentTime, 0.15);
    }
  },

  _heloDuck() {
    const pod = this.scene === 'pod' ? 0.7 : 1; // MQ-9 prop runs in POD view
    const rush = Math.min(1, this._rushLevel / 0.32); // 0.32 = max close-pass rush level
    return pod * (1 - 0.6 * rush);
  },

  // Stop every sample voice (pause, night end, quiet scenes). Short fade to avoid clicks.
  stopSamples() {
    if (!this.samples) return;
    for (const s of Object.values(this.samples)) {
      for (const v of s.playing) this._stopVoice(v);
    }
    this._heloVoice = null;
  },

  sampleQa() {
    const slots = this._sampleSlots();
    const out = {};
    for (const [name, s] of Object.entries(slots)) {
      const def = SAMPLE_DEFS[name];
      const live = [...s.playing].filter((v) => !v.stopping);
      out[name] = {
        file: 'assets/audio/' + def.file,
        status: s.status,
        loaded: s.status === 'loaded',
        failed: s.status === 'failed',
        fallback: s.status === 'failed' ? 'silent' : null,
        error: s.error,
        channels: s.buffer ? s.buffer.numberOfChannels : 0,
        duration: s.duration,
        peak: s.peak,
        playing: live.length > 0,
        instances: live.length,
        started: s.started,
        skipped: s.skipped,
        gain: def.gain,
        detune: def.detune,
        currentGain: live.length ? live[0].gain.gain.value : 0
      };
    }
    out.helo.highpass = SAMPLE_DEFS.helo.highpass;
    out.helo.duck = this._heloDuck();
    out.static.segment = SAMPLE_DEFS.static.dur;
    out.radar.minGapMs = RADAR_MIN_GAP_MS;
    return out;
  },

  setEnabled(enabled) {
    if (enabled && !this.initialized) this.init();
    if (!this.ctx) return;
    if (enabled && this.ctx.state === 'suspended') this.ctx.resume();
    this.master.gain.setTargetAtTime(enabled ? MASTER_LEVEL : 0, this.ctx.currentTime, 0.06);
    this.refreshTheme();
  },

  ready() {
    if (!prefs.audioEnabled) return null;
    if (!this.initialized) this.init();
    return this.ctx;
  },

  updateProp({ flying, throttle = 0.6 }) {
    if (!this.initialized || !prefs.audioEnabled) return;
    const t = this.ctx.currentTime;
    const on = flying && this.scene === 'pod';
    const lvl = on ? 0.55 + throttle * 0.28 : 0;
    this.propGain.gain.setTargetAtTime(lvl, t, on ? 0.4 : 0.15);
    const k = 0.92 + throttle * 0.2;
    for (const p of this.propOscs) p.o.frequency.setTargetAtTime(p.base * k, t, 0.3);
    this.propBp.frequency.setTargetAtTime(110 + throttle * 90, t, 0.3);
  },

  updateUapProximity(info) {
    if (!this.initialized || !prefs.audioEnabled) return;
    const t = this.ctx.currentTime;
    let rush = 0;
    const live = this.scene === 'pod' || this.scene === 'map';
    const dist = info && live ? info.dist : null;
    if (dist != null && isFinite(dist) && dist < 20) {
      const k = (20 - dist) / 20;
      rush = k * k * 0.32;
      this.rush.lp.frequency.setTargetAtTime(420 + k * 1100, t, 0.08);
    }
    this.hum.bus.gain.setTargetAtTime(0, t, 0.2);
    this.rush.gain.gain.setTargetAtTime(rush, t, 0.12);
    this._rushLevel = rush;
  },

  updateServo(speed, inPod) {
    if (!this.initialized || !prefs.audioEnabled) return;
    const mag = inPod && this.scene !== 'silent' ? Math.min(1, speed / 420) : 0;
    const t = this.ctx.currentTime;
    this.servoGain.gain.setTargetAtTime(mag * 0.1, t, 0.05);
    this.servoOsc.frequency.setTargetAtTime(160 + mag * 140, t, 0.05);
  },

  tone({ type, f0, f1, gain, dur, delay = 0 }) {
    if (this.scene === 'silent') return;
    const ctx = this.ready();
    if (!ctx) return;
    const now = ctx.currentTime + delay;
    const osc = ctx.createOscillator();
    const g = ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(f0, now);
    if (f1) osc.frequency.exponentialRampToValueAtTime(f1, now + dur * 0.9);
    g.gain.setValueAtTime(gain, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + dur);
    osc.connect(g).connect(this.master);
    osc.start(now);
    osc.stop(now + dur + 0.01);
  },

  playShutter(isVideo) {
    this.tone(isVideo
      ? { type: 'sine', f0: 680, f1: 440, gain: 0.16, dur: 0.1 }
      : { type: 'square', f0: 920, f1: 210, gain: 0.14, dur: 0.1 });
  },

  playAlert(high) {
    this.tone({ type: 'sawtooth', f0: high ? 520 : 310, f1: high ? 390 : 240, gain: 0.13, dur: 0.26 });
  },

  playPaintSting() {
    this.tone({ type: 'sawtooth', f0: 880, f1: 220, gain: 0.2, dur: 0.45 });
    this.tone({ type: 'square', f0: 196, f1: 98, gain: 0.16, dur: 0.7, delay: 0.08 });
    this.noiseBurst({ cutoff: 700, gain: 0.22, dur: 0.35, delay: 0.05 });
    this.tone({ type: 'sawtooth', f0: 520, f1: 160, gain: 0.14, dur: 0.55, delay: 0.28 });
  },

  playSocialPing(major) {
    this.tone({ type: 'sine', f0: major ? 1320 : 1046, gain: 0.1, dur: 0.12 });
    this.tone({ type: 'sine', f0: major ? 1760 : 1396, gain: 0.1, dur: 0.18, delay: 0.1 });
    if (major) this.tone({ type: 'sawtooth', f0: 220, f1: 140, gain: 0.08, dur: 0.4, delay: 0.25 });
  },

  // other unknowns (decoys, foreign craft) = a single soft blip. At most one cue per 2.5 s.
  // tone() -> ready() -> init() never builds an AudioContext before unlock() and respects audioEnabled.
  lastContactCue: -Infinity,
  playContactCue(isUfo) {
    if (!prefs.audioEnabled || !this.unlocked || this.quiet()) return;
    const now = performance.now();
    if (now - this.lastContactCue < 2500) return;
    this.lastContactCue = now;
    if (isUfo) {
      this.tone({ type: 'triangle', f0: 660, f1: 990, gain: 0.1, dur: 0.14 });
      this.tone({ type: 'triangle', f0: 990, f1: 660, gain: 0.1, dur: 0.14, delay: 0.15 });
      this.tone({ type: 'triangle', f0: 660, f1: 1320, gain: 0.09, dur: 0.22, delay: 0.3 });
      this.tone({ type: 'sawtooth', f0: 140, f1: 70, gain: 0.05, dur: 0.6, delay: 0.05 });
    } else {
      this.tone({ type: 'sine', f0: 740, gain: 0.07, dur: 0.09 });
    }
  },

  playExposureTick(level) {
    this.tone({ type: 'square', f0: 300 + level * 500, gain: 0.035, dur: 0.05 });
  },

  noiseBurst({ cutoff, gain, dur, delay = 0 }) {
    if (this.scene === 'silent') return;
    const ctx = this.ready();
    if (!ctx) return;
    const now = ctx.currentTime + delay;
    const len = Math.floor(ctx.sampleRate * dur);
    const buf = ctx.createBuffer(1, len, ctx.sampleRate);
    const data = buf.getChannelData(0);
    for (let i = 0; i < len; i++) data[i] = (Math.random() * 2 - 1) * (1 - i / len) ** 2;
    const src = ctx.createBufferSource();
    src.buffer = buf;
    const lp = ctx.createBiquadFilter();
    lp.type = 'lowpass';
    lp.frequency.value = cutoff;
    const g = ctx.createGain();
    g.gain.value = gain;
    src.connect(lp).connect(g).connect(this.master);
    src.start(now);
  },

  playCannon(hit) {
    this.noiseBurst({ cutoff: 900, gain: 0.45, dur: 0.35 });
    this.tone({ type: 'sine', f0: 90, f1: 40, gain: 0.28, dur: 0.3 });
    if (hit) this.noiseBurst({ cutoff: 500, gain: 0.3, dur: 0.6, delay: 0.25 });
  },

  playImpact() {
    this.noiseBurst({ cutoff: 300, gain: 0.7, dur: 0.9 });
    this.tone({ type: 'sine', f0: 60, f1: 28, gain: 0.35, dur: 0.7 });
  },

  playGameOver() {
    for (let i = 0; i < 3; i++) {
      this.tone({ type: 'sawtooth', f0: 440, f1: 110, gain: 0.16, dur: 0.45, delay: i * 0.5 });
    }
  }
};
