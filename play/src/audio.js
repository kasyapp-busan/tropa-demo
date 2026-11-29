// Audio: recorded sound effects (Kenney packs, CC0) + music loops (OpenGameArt, CC0) — see assets/audio/CREDITS.md.
// Procedural Web Audio covers what the packs don't have (wind bed, avalanche rumble, splash, lammergeier,
// dog bark, yak bells) and stands in for any sample until it has loaded.
// Created/unlocked only after the first user gesture (iOS rule).
const SFX = {
  step_snow: 5, step_rock: 5, ladder: 3, bump: 3, hit: 3, token: 3, litter: 4,
  tea: 1, shield: 1, thud: 1, camp: 1, ui: 1, unlock: 1, summit: 1, egg: 1, record: 1,
};
const MUSIC = { menu: 'menu.mp3', trail: 'trail.mp3', heights: 'heights.mp3' };
const MUSIC_VOL = 0.34;

export function createAudio(base = './assets/audio/') {
  let ctx = null, master = null, sfxBus = null, musicBus = null, windGain = null, windFilter = null, enabled = true, noiseBuf = null;
  let musicOn = true;
  const buffers = new Map();       // 'step_snow_2' → AudioBuffer
  const musicBufs = new Map();     // 'trail' → Promise<AudioBuffer>
  let current = null;              // { key, src, gain }
  let wantKey = null;

  // Safari < 14.1 only has the callback form of decodeAudioData
  const decode = (ab) => new Promise((res, rej) => { const p = ctx.decodeAudioData(ab, res, rej); if (p && p.then) p.then(res, rej); });
  const load = (url) => fetch(url).then((r) => { if (!r.ok) throw new Error(url); return r.arrayBuffer(); }).then(decode);
  function loadSfx() {
    for (const [name, n] of Object.entries(SFX)) for (let i = 0; i < n; i++) {
      const key = n > 1 ? `${name}_${i}` : name;
      load(`${base}sfx/${key}.mp3`).then((b) => buffers.set(key, b)).catch(() => {});
    }
  }
  // play a recorded sample (random variant); returns false if not loaded yet (caller falls back)
  function sample(name, gain = 0.5, { rate = 1, jitter = 0, delay = 0 } = {}) {
    if (!ctx) return false;
    const n = SFX[name] || 1;
    const buf = buffers.get(n > 1 ? `${name}_${Math.floor(Math.random() * n)}` : name);
    if (!buf) return false;
    const s = ctx.createBufferSource(); s.buffer = buf;
    s.playbackRate.value = rate * (1 + (Math.random() * 2 - 1) * jitter);
    const g = ctx.createGain(); g.gain.value = gain;
    s.connect(g); g.connect(sfxBus); s.start(ctx.currentTime + delay);
    return true;
  }

  function ensure() {
    if (ctx) { if (ctx.state === 'suspended') ctx.resume(); return true; }
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return false;
    ctx = new AC();
    master = ctx.createGain(); master.gain.value = enabled ? 0.8 : 0; master.connect(ctx.destination);
    sfxBus = ctx.createGain(); sfxBus.connect(master);
    musicBus = ctx.createGain(); musicBus.gain.value = 1; musicBus.connect(master);
    loadSfx();
    if (wantKey) setTimeout(() => setMusic(wantKey, true), 0);
    // white noise buffer reused by steps, wind, avalanche
    noiseBuf = ctx.createBuffer(1, ctx.sampleRate * 2, ctx.sampleRate);
    const d = noiseBuf.getChannelData(0); for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
    // continuous wind bed
    const src = ctx.createBufferSource(); src.buffer = noiseBuf; src.loop = true;
    windFilter = ctx.createBiquadFilter(); windFilter.type = 'bandpass'; windFilter.frequency.value = 420; windFilter.Q.value = 0.6;
    windGain = ctx.createGain(); windGain.gain.value = 0.0;
    src.connect(windFilter); windFilter.connect(windGain); windGain.connect(master); src.start();
    return true;
  }

  function noise(dur, { freq = 1200, q = 0.8, type = 'bandpass', gain = 0.3, attack = 0.004, decay = dur } = {}) {
    if (!ctx) return;
    const t = ctx.currentTime;
    const s = ctx.createBufferSource(); s.buffer = noiseBuf;
    const f = ctx.createBiquadFilter(); f.type = type; f.frequency.value = freq; f.Q.value = q;
    const g = ctx.createGain(); g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(gain, t + attack); g.gain.exponentialRampToValueAtTime(0.0008, t + decay);
    s.connect(f); f.connect(g); g.connect(sfxBus); s.start(t, Math.random()); s.stop(t + dur + 0.05);
  }
  function tone(freq, dur, { type = 'sine', gain = 0.15, attack = 0.005, slide = 0, delay = 0 } = {}) {
    if (!ctx) return;
    const t = ctx.currentTime + delay;
    const o = ctx.createOscillator(); o.type = type; o.frequency.setValueAtTime(freq, t);
    if (slide) o.frequency.exponentialRampToValueAtTime(Math.max(40, freq * slide), t + dur);
    const g = ctx.createGain(); g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(gain, t + attack); g.gain.exponentialRampToValueAtTime(0.0008, t + dur);
    o.connect(g); g.connect(sfxBus); o.start(t); o.stop(t + dur + 0.05);
  }
  const bell = (f = 1320, g = 0.06) => { tone(f, 0.6, { type: 'triangle', gain: g }); tone(f * 2.76, 0.35, { type: 'sine', gain: g * 0.4 }); };

  // music: gapless loop of the decoded buffer (encoder padding trimmed), 1.6 s crossfade between tracks
  function trimmed(buf) {
    const d = buf.getChannelData(0), lim = Math.floor(buf.sampleRate * 0.12), eps = 1e-4;
    let a = 0; while (a < lim && Math.abs(d[a]) < eps) a++;
    let b = d.length - 1; while (d.length - 1 - b < lim && Math.abs(d[b]) < eps) b--;
    return [a / buf.sampleRate, (b + 1) / buf.sampleRate];
  }
  function getMusic(key) {
    if (!musicBufs.has(key)) musicBufs.set(key, load(base + 'music/' + MUSIC[key]).catch(() => null));
    return musicBufs.get(key);
  }
  function setMusic(key, force = false) {
    wantKey = key;
    if (!ctx || !musicOn || !enabled) return;
    if (!force && current?.key === key) return;
    getMusic(key).then((buf) => {
      if (!buf || wantKey !== key || (current?.key === key)) return;
      const t = ctx.currentTime, XF = 1.6;
      if (current) { const old = current; old.gain.gain.cancelScheduledValues(t); old.gain.gain.setValueAtTime(old.gain.gain.value, t); old.gain.gain.linearRampToValueAtTime(0, t + XF); old.src.stop(t + XF + 0.1); }
      const src = ctx.createBufferSource(); src.buffer = buf; src.loop = true;
      const [a, b] = trimmed(buf); src.loopStart = a; src.loopEnd = b;
      const gain = ctx.createGain(); gain.gain.setValueAtTime(0, t); gain.gain.linearRampToValueAtTime(MUSIC_VOL, t + XF);
      src.connect(gain); gain.connect(musicBus); src.start(t, a);
      current = { key, src, gain };
    });
  }
  function stopMusic() {
    if (!current || !ctx) return;
    const t = ctx.currentTime, old = current; current = null;
    old.gain.gain.cancelScheduledValues(t); old.gain.gain.setValueAtTime(old.gain.gain.value, t); old.gain.gain.linearRampToValueAtTime(0, t + 0.8); old.src.stop(t + 0.9);
  }
  // dip the music under a jingle
  function duck(sec = 2) {
    if (!ctx) return; const t = ctx.currentTime, g = musicBus.gain;
    g.cancelScheduledValues(t); g.setValueAtTime(g.value, t); g.linearRampToValueAtTime(0.25, t + 0.15); g.setValueAtTime(0.25, t + sec); g.linearRampToValueAtTime(1, t + sec + 0.8);
  }

  const synth = {
    step: (ground) => {
      const p = 0.85 + Math.random() * 0.3;
      if (ground === 'ice' || ground === 'blueice') { noise(0.07, { freq: 3200 * p, q: 2, gain: 0.16 }); tone(1800 * p, 0.05, { type: 'triangle', gain: 0.02 }); }
      else if (ground === 'moraine' || ground === 'scree' || ground === 'yellowrock') noise(0.08, { freq: 900 * p, q: 1.2, gain: 0.22 });
      else noise(0.1, { freq: 1500 * p, q: 0.9, gain: 0.22, type: 'bandpass' });
    },
    ladder: () => { tone(620, 0.12, { type: 'square', gain: 0.025 }); tone(930, 0.1, { type: 'square', gain: 0.015, delay: 0.02 }); },
    bump: () => tone(140, 0.08, { type: 'sine', gain: 0.12, slide: 0.7 }),
    token: () => { tone(1046, 0.12, { type: 'triangle', gain: 0.07 }); tone(1568, 0.16, { type: 'triangle', gain: 0.06, delay: 0.06 }); },
    tea: () => { tone(523, 0.3, { type: 'sine', gain: 0.08 }); tone(784, 0.4, { type: 'sine', gain: 0.07, delay: 0.1 }); },
    litter: () => noise(0.12, { freq: 4000, q: 3, gain: 0.08 }),
    shield: () => { noise(0.25, { freq: 2400, q: 1, gain: 0.12 }); tone(392, 0.3, { type: 'triangle', gain: 0.08 }); },
    hit: () => { noise(0.35, { freq: 300, q: 0.7, gain: 0.5, type: 'lowpass' }); tone(110, 0.3, { type: 'sine', gain: 0.25, slide: 0.5 }); },
    camp: () => { bell(880, 0.05); bell(1320, 0.04); },
    summit: () => [523, 659, 784, 1046].forEach((f, i) => tone(f, 0.8, { type: 'triangle', gain: 0.08, delay: i * 0.14 })),
    ui: () => tone(880, 0.05, { type: 'triangle', gain: 0.05 }),
    unlock: () => [659, 880, 1175].forEach((f, i) => tone(f, 0.25, { type: 'triangle', gain: 0.07, delay: i * 0.08 })),
    egg: () => [784, 988, 1175, 1568].forEach((f, i) => { tone(f, 0.3, { type: 'triangle', gain: 0.06, delay: i * 0.07 }); bell(f * 2, 0.012); }),
  };
  const rocky = (g) => g === 'moraine' || g === 'scree' || g === 'yellowrock';
  const sounds = {
    // recorded first, procedural fallback
    step: (ground) => sample(rocky(ground) ? 'step_rock' : 'step_snow', rocky(ground) ? 0.4 : 0.5, { jitter: 0.08 }) || synth.step(ground),
    ladder: () => sample('ladder', 0.22, { jitter: 0.1 }) || synth.ladder(),
    bump: () => sample('bump', 0.4, { jitter: 0.06 }) || synth.bump(),
    token: () => sample('token', 0.45, { jitter: 0.04 }) || synth.token(),
    tea: () => sample('tea', 0.5) || synth.tea(),
    litter: () => sample('litter', 0.8, { jitter: 0.05 }) || synth.litter(),
    shield: () => sample('shield', 0.55) || synth.shield(),
    hit: () => sample('hit', 0.55, { jitter: 0.05 }) || synth.hit(),
    camp: () => sample('camp', 0.5) || synth.camp(),
    summit: () => { duck(2.4); sample('summit', 0.6) || synth.summit(); },
    record: () => { duck(1.6); sample('record', 0.5) || synth.unlock(); },
    ui: () => sample('ui', 0.32) || synth.ui(),
    unlock: () => { duck(1.2); sample('unlock', 0.5) || synth.unlock(); },
    egg: () => { duck(1.8); sample('egg', 0.55) || synth.egg(); },
    // procedural only (nothing fitting in the packs)
    fall: () => { tone(500, 0.7, { type: 'triangle', gain: 0.1, slide: 0.25 }); noise(0.5, { freq: 700, q: 0.6, gain: 0.12, decay: 0.5 }); sample('thud', 0.45, { delay: 0.5 }); },
    splash: () => { noise(0.45, { freq: 1800, q: 0.5, gain: 0.3 }); noise(0.25, { freq: 500, q: 0.8, gain: 0.2 }); },
    serac_warn: () => { noise(1.1, { freq: 90, q: 0.5, gain: 0.35, type: 'lowpass', attack: 0.3, decay: 1.1 }); },
    avalanche: () => noise(1.0, { freq: 220, q: 0.4, gain: 0.5, type: 'lowpass', attack: 0.05, decay: 1.0 }),
    gust: () => noise(0.9, { freq: 600, q: 0.5, gain: 0.25, attack: 0.15, decay: 0.9 }),
    vulture: () => { tone(1800, 0.25, { type: 'sawtooth', gain: 0.03, slide: 0.6 }); tone(1500, 0.3, { type: 'sawtooth', gain: 0.03, slide: 0.5, delay: 0.25 }); },
    bark: () => { tone(520, 0.09, { type: 'square', gain: 0.05, slide: 0.6 }); tone(560, 0.1, { type: 'square', gain: 0.05, slide: 0.55, delay: 0.16 }); },
    yakbell: () => bell(1240 + Math.random() * 200, 0.035),
    rumble: (k = 1) => { noise(0.95, { freq: 140, q: 0.4, gain: 0.34 * k, type: 'lowpass', attack: 0.25, decay: 0.95 }); noise(0.6, { freq: 420, q: 0.5, gain: 0.08 * k, attack: 0.2, decay: 0.6 }); },
    slide: () => { noise(0.35, { freq: 3400, q: 2.5, gain: 0.1, attack: 0.03, decay: 0.35 }); tone(1900, 0.3, { type: 'sine', gain: 0.025, slide: 1.3 }); },
    oxygen: () => { noise(0.28, { freq: 5200, q: 1.2, gain: 0.12, attack: 0.02, decay: 0.28 }); tone(660, 0.18, { type: 'triangle', gain: 0.06, delay: 0.05 }); tone(990, 0.22, { type: 'triangle', gain: 0.05, delay: 0.12 }); },
    crampons: () => { tone(2093, 0.12, { type: 'square', gain: 0.025 }); tone(2637, 0.14, { type: 'square', gain: 0.02, delay: 0.07 }); sample('unlock', 0.3) || synth.unlock(); },
    rope: () => { noise(0.2, { freq: 900, q: 1.5, gain: 0.1 }); tone(523, 0.25, { type: 'triangle', gain: 0.06, delay: 0.05 }); tone(784, 0.3, { type: 'triangle', gain: 0.06, delay: 0.14 }); },
    beep: () => { tone(880, 0.12, { type: 'square', gain: 0.035 }); tone(880, 0.12, { type: 'square', gain: 0.035, delay: 0.2 }); },
    gasp: () => { noise(0.6, { freq: 1600, q: 0.7, gain: 0.08, attack: 0.1, decay: 0.6 }); tone(330, 0.9, { type: 'sine', gain: 0.06, slide: 0.5, delay: 0.2 }); },
    gate: () => { tone(330, 0.4, { type: 'sine', gain: 0.08 }); tone(262, 0.5, { type: 'sine', gain: 0.07, delay: 0.2 }); },
  };

  return {
    unlock: ensure,
    play(name, arg) { if (!enabled || !ctx) return; sounds[name]?.(arg); },
    setEnabled(on) { enabled = on; if (master) master.gain.value = on ? 0.8 : 0; if (on && wantKey) setMusic(wantKey, true); if (!on) stopMusic(); },
    setMusicEnabled(on) { musicOn = on; if (!on) stopMusic(); else if (wantKey) setMusic(wantKey, true); },
    music: (key) => setMusic(key),
    stats: () => ({ sfx: buffers.size, current: current?.key || null, state: ctx?.state || 'none', loopEnd: current?.src.loopEnd, dur: current?.src.buffer.duration }),
    suspend(hidden) { if (!ctx) return; if (hidden) ctx.suspend?.(); else ctx.resume?.(); },
    setWind(level) { if (windGain && ctx) windGain.gain.setTargetAtTime(enabled ? level : 0, ctx.currentTime, 0.6); if (windFilter && ctx) windFilter.frequency.setTargetAtTime(380 + level * 900, ctx.currentTime, 0.8); },
  };
}
