// Audio: recorded sound effects (Kenney packs, CC0) + classical music (Musopen, CC0/PD) — see assets/audio/CREDITS.md.
// Procedural Web Audio covers what the packs don't have (avalanche rumble, splash, lammergeier,
// dog bark, yak bells) and stands in for any sample until it has loaded.
// Created/unlocked only after the first user gesture (iOS rule).
const SFX = {
  step_snow: 5, step_rock: 5, ladder: 3, bump: 3, hit: 3, token: 3, litter: 4,
  tea: 1, shield: 1, thud: 1, camp: 1, ui: 1, unlock: 1, summit: 1, egg: 1, record: 1,
};
// Stress-tiered classical playlists (all real human CC0/PD/Musopen recordings — see assets/audio/CREDITS.md).
// Level 0 (menu): calm & tender · Level 1 (low): flowing · Level 2 (mid): rising drive · Level 3 (high): relentless storm/pressure.
const MUSIC_TIERS = {
  menu: ['menu.mp3', 'menu_chopin.mp3', 'menu_moonlight1.mp3'],
  low:  ['trail.mp3', 'low_morning.mp3', 'low_spring.mp3'],
  mid:  ['heights.mp3', 'mid_beethoven5.mp3', 'mid_moonlight3.mp3'],
  high: ['high_summer.mp3', 'high_bald.mp3', 'high_mars.mp3'],
  summit: ['low_morning.mp3', 'menu.mp3', 'menu_chopin.mp3'], // Everest summit: Grieg's «Morning» at sunrise first
  // K2 fork routes: each route gets its own mood for its 60 rows
  route_cold:  ['menu_moonlight1.mp3', 'mid_moonlight3.mp3'], // blue ice: hushed, glassy
  route_bold:  ['high_mars.mp3', 'mid_beethoven5.mp3'],       // dark rock & gusts: driving
  route_warm:  ['low_spring.mp3', 'high_summer.mp3'],         // golden pass: bright
  route_night: ['high_bald.mp3', 'mid_moonlight3.mp3'],       // night shelf: eerie
};
const TIER_ALIAS = { trail: 'low', heights: 'mid' };
// Short names shown when the player skips to another piece (♪ button / M key)
const TRACK_NAMES = {
  'menu.mp3': 'Сати — Гимнопедия № 1', 'menu_chopin.mp3': 'Шопен — Ноктюрн ми-бемоль мажор', 'menu_moonlight1.mp3': 'Бетховен — «Лунная соната», I',
  'trail.mp3': 'Сметана — «Влтава»', 'low_morning.mp3': 'Григ — «Утро»', 'low_spring.mp3': 'Вивальди — «Весна»',
  'heights.mp3': 'Григ — «В пещере горного короля»', 'mid_beethoven5.mp3': 'Бетховен — Симфония № 5, III', 'mid_moonlight3.mp3': 'Бетховен — «Лунная соната», III',
  'high_summer.mp3': 'Вивальди — «Лето», Presto', 'high_bald.mp3': 'Мусоргский — «Ночь на Лысой горе»', 'high_mars.mp3': 'Холст — «Марс»',
};
const MUSIC_VOL = 0.36;

export function createAudio(base = './assets/audio/') {
  let ctx = null, master = null, sfxBus = null, musicBus = null, enabled = true, noiseBuf = null, pinkBuf = null;
  let musicOn = true;
  let score = null, pulseT = 0;
  const buffers = new Map();       // 'step_snow_2' → AudioBuffer
  const musicBufs = new Map();     // 'trail.mp3' → Promise<AudioBuffer>
  const tierDecks = new Map();     // tier → shuffled queue of remaining filenames
  const tierResume = new Map();    // tier → { file, offset } saved at death/tier-switch so music resumes where you left off
  let current = null;              // { tier, file, src, gain, startedAt, startOffset, dur, endTimer }
  let wantTier = null;
  let deathPaused = false;
  let playToken = 0;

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
    // Warm lowpass on SFX bus so chimes/glass/footsteps stay soft and never sound shrill
    const sfxWarm = ctx.createBiquadFilter(); sfxWarm.type = 'lowpass'; sfxWarm.frequency.value = 2600; sfxWarm.Q.value = 0.6;
    sfxWarm.connect(master);
    sfxBus = ctx.createGain(); sfxBus.connect(sfxWarm);
    musicBus = ctx.createGain(); musicBus.gain.value = 1; musicBus.connect(master);
    loadSfx();
    if (wantTier && !deathPaused) setTimeout(() => setMusic(wantTier, true), 0);
    // white noise buffer reused by one-shot effects (steps, gusts, avalanche, splash)
    noiseBuf = ctx.createBuffer(1, ctx.sampleRate * 2, ctx.sampleRate);
    const d = noiseBuf.getChannelData(0); for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
    // pink noise buffer (Paul Kellet filter) for warm alpine wind swells & gusts
    pinkBuf = ctx.createBuffer(1, ctx.sampleRate * 3, ctx.sampleRate);
    const p = pinkBuf.getChannelData(0);
    let b0 = 0, b1 = 0, b2 = 0, b3 = 0, b4 = 0, b5 = 0, b6 = 0;
    for (let i = 0; i < p.length; i++) {
      const w = Math.random() * 2 - 1;
      b0 = 0.99886 * b0 + w * 0.0555179;
      b1 = 0.99332 * b1 + w * 0.0750759;
      b2 = 0.96900 * b2 + w * 0.1538520;
      b3 = 0.86650 * b3 + w * 0.3104856;
      b4 = 0.55000 * b4 + w * 0.5329522;
      b5 = -0.7616 * b5 - w * 0.0168980;
      p[i] = Math.max(-1, Math.min(1, (b0 + b1 + b2 + b3 + b4 + b5 + b6 + w * 0.5362) * 0.11));
      b6 = w * 0.115926;
    }
    // Dramatic altitude harmonic score layer (pure low-passed synth chords — zero noise/hiss!)
    const lpf = ctx.createBiquadFilter(); lpf.type = 'lowpass'; lpf.frequency.value = 340; lpf.Q.value = 0.7;
    lpf.connect(musicBus);
    const mkDrone = (freq, type) => {
      const osc = ctx.createOscillator(); osc.type = type; osc.frequency.value = freq;
      const g = ctx.createGain(); g.gain.value = 0;
      osc.connect(g); g.connect(lpf); osc.start();
      return { osc, g };
    };
    score = {
      lpf,
      low: mkDrone(73.42, 'sine'),       // D2 deep orchestral cello root
      fifth: mkDrone(110.0, 'triangle'), // A2 alpine fifth
      hi: mkDrone(174.61, 'triangle'),   // F3 minor dramatic swell at high altitude
    };
    return true;
  }

  function noise(dur, { freq = 1200, freqTo = 0, q = 0.8, type = 'bandpass', gain = 0.3, attack = 0.004, decay = dur, delay = 0, pink = false } = {}) {
    if (!ctx) return;
    const t = ctx.currentTime + delay;
    const s = ctx.createBufferSource(); s.buffer = (pink && pinkBuf) ? pinkBuf : noiseBuf; s.loop = true;
    const f = ctx.createBiquadFilter(); f.type = type; f.frequency.setValueAtTime(freq, t); f.Q.value = q;
    if (freqTo > 0) f.frequency.exponentialRampToValueAtTime(Math.max(40, freqTo), t + dur);
    const g = ctx.createGain();
    const atk = Math.min(attack, Math.max(0.002, decay - 0.01));
    g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(gain, t + atk); g.gain.exponentialRampToValueAtTime(0.0008, t + decay);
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
  const bell = (f = 540, g = 0.045, delay = 0) => { tone(f, 0.55, { type: 'sine', gain: g, delay }); tone(f * 1.5, 0.3, { type: 'sine', gain: g * 0.28, delay }); };

  // music: 4 stress tiers × 3 classical pieces, non-repeating shuffled playlist per tier,
  // smooth crossfades between tracks & tiers, and exact playback resume from the death point.
  function trimmed(buf) {
    const d = buf.getChannelData(0), lim = Math.floor(buf.sampleRate * 0.12), eps = 1e-4;
    let a = 0; while (a < lim && Math.abs(d[a]) < eps) a++;
    let b = d.length - 1; while (d.length - 1 - b < lim && Math.abs(d[b]) < eps) b--;
    return [a / buf.sampleRate, (b + 1) / buf.sampleRate];
  }
  function normTier(key) {
    const t = TIER_ALIAS[key] || key;
    return MUSIC_TIERS[t] ? t : 'menu';
  }
  function nextFileFor(tier, avoid = null) {
    let deck = tierDecks.get(tier);
    if (!deck || !deck.length) {
      const list = [...MUSIC_TIERS[tier]];
      for (let i = list.length - 1; i > 0; i--) {
        const j = Math.floor(Math.random() * (i + 1));
        [list[i], list[j]] = [list[j], list[i]];
      }
      if (avoid && list.length > 1 && list[0] === avoid) [list[0], list[list.length - 1]] = [list[list.length - 1], list[0]];
      if (tier === 'summit' && !avoid) { list.splice(list.indexOf('low_morning.mp3'), 1); list.unshift('low_morning.mp3'); } // sunrise piece always opens the summit
      deck = list;
      tierDecks.set(tier, deck);
    }
    return deck.shift();
  }
  function peekNextFile(tier) {
    const deck = tierDecks.get(tier);
    if (deck && deck.length) return deck[0];
    return MUSIC_TIERS[tier]?.[0] || null;
  }
  function getMusicFile(file) {
    if (!musicBufs.has(file)) musicBufs.set(file, load(base + 'music/' + file).catch(() => null));
    return musicBufs.get(file);
  }
  function saveCurrentPos() {
    if (!current || !ctx) return;
    const elapsed = Math.max(0, ctx.currentTime - current.startedAt);
    const pos = current.startOffset + elapsed;
    // If near the very end (< 4 s left), advance to the next song on resume instead of playing 2 s of tail
    if (pos >= current.dur - 4) tierResume.delete(current.tier);
    else tierResume.set(current.tier, { file: current.file, offset: pos });
  }
  function fadeOutCurrent(xf = 1.6) {
    if (!current || !ctx) return;
    const old = current; current = null;
    if (old.endTimer) clearTimeout(old.endTimer);
    const t = ctx.currentTime;
    old.gain.gain.cancelScheduledValues(t);
    old.gain.gain.setValueAtTime(old.gain.gain.value, t);
    old.gain.gain.linearRampToValueAtTime(0, t + xf);
    try { old.src.stop(t + xf + 0.12); } catch { /* already stopped */ }
  }
  function startTrack(tier, file, offset = 0, xf = 1.6) {
    const tok = ++playToken;
    getMusicFile(file).then((buf) => {
      if (!buf || tok !== playToken || !ctx || !musicOn || !enabled || deathPaused || wantTier !== tier) return;
      fadeOutCurrent(xf);
      const [a, b] = trimmed(buf);
      const dur = Math.max(1, b - a);
      const safeOff = offset > 0.2 && offset < dur - 3 ? offset : 0;
      const t = ctx.currentTime;
      const src = ctx.createBufferSource(); src.buffer = buf; src.loop = false;
      const gain = ctx.createGain();
      gain.gain.setValueAtTime(0, t);
      gain.gain.linearRampToValueAtTime(MUSIC_VOL, t + xf);
      src.connect(gain); gain.connect(musicBus);
      src.start(t, a + safeOff);
      const remaining = Math.max(2, dur - safeOff);
      // Pre-warm next track in this stress tier shortly before transition
      const upcoming = peekNextFile(tier);
      if (upcoming) setTimeout(() => { if (current?.src === src) getMusicFile(upcoming); }, Math.max(1500, (remaining - 12) * 1000));
      const endTimer = setTimeout(() => {
        if (current?.src !== src || !ctx || !musicOn || !enabled || deathPaused || wantTier !== tier) return;
        tierResume.delete(tier);
        const nxt = nextFileFor(tier, file);
        if (nxt) startTrack(tier, nxt, 0, 2.0);
      }, Math.max(1000, (remaining - 2.2) * 1000));
      current = { tier, file, src, gain, startedAt: t, startOffset: safeOff, dur, endTimer };
    });
  }
  function setMusic(key, force = false) {
    const tier = normTier(key);
    wantTier = tier;
    if (deathPaused) return;
    if (!ctx || !musicOn || !enabled) return;
    if (!force && current?.tier === tier) return;
    if (current && current.tier !== tier) saveCurrentPos();
    const saved = tierResume.get(tier);
    const file = saved?.file || nextFileFor(tier, current?.file || null);
    const offset = saved?.offset || 0;
    const xf = offset > 0 ? 0.9 : 1.7;
    if (file) startTrack(tier, file, offset, xf);
  }
  // Freeze music cleanly at the exact moment of death so restarting resumes right from the death point
  function pauseAtDeath() {
    if (deathPaused) return;
    saveCurrentPos();
    deathPaused = true;
    playToken++;
    fadeOutCurrent(0.65);
  }
  function resumeFromDeath(key = null) {
    if (!deathPaused) { if (key) setMusic(key); return; }
    deathPaused = false;
    if (key) wantTier = normTier(key);
    if (wantTier) setMusic(wantTier, true);
  }
  // Skip to another piece of the same mood tier (crossfade). Returns its name, or null when music can't play now.
  let lastPick = null;
  function nextTrack() {
    if (!ctx || !musicOn || !enabled || deathPaused || !wantTier) return null;
    const tier = wantTier;
    tierResume.delete(tier);
    const nxt = nextFileFor(tier, lastPick || current?.file || null);
    if (!nxt) return null;
    lastPick = nxt;
    startTrack(tier, nxt, 0, 0.9);
    return TRACK_NAMES[nxt] || null;
  }
  function stopMusic() {
    saveCurrentPos();
    playToken++;
    fadeOutCurrent(0.8);
  }
  // dip the music under a jingle
  function duck(sec = 2) {
    if (!ctx) return; const t = ctx.currentTime, g = musicBus.gain;
    g.cancelScheduledValues(t); g.setValueAtTime(g.value, t); g.linearRampToValueAtTime(0.25, t + 0.15); g.setValueAtTime(0.25, t + sec); g.linearRampToValueAtTime(1, t + sec + 0.8);
  }

  const synth = {
    step: (ground) => {
      const p = 0.85 + Math.random() * 0.3;
      if (ground === 'ice' || ground === 'blueice') { noise(0.07, { freq: 1400 * p, q: 1.5, gain: 0.14 }); tone(520 * p, 0.05, { type: 'triangle', gain: 0.02 }); }
      else if (ground === 'moraine' || ground === 'scree' || ground === 'yellowrock') noise(0.08, { freq: 800 * p, q: 1.2, gain: 0.22 });
      else noise(0.1, { freq: 1200 * p, q: 0.9, gain: 0.22, type: 'bandpass' });
    },
    ladder: () => { tone(310, 0.11, { type: 'triangle', gain: 0.045 }); tone(420, 0.09, { type: 'triangle', gain: 0.03, delay: 0.02 }); },
    bump: () => tone(140, 0.08, { type: 'sine', gain: 0.12, slide: 0.7 }),
    token: () => { tone(523, 0.14, { type: 'triangle', gain: 0.06 }); tone(659, 0.18, { type: 'triangle', gain: 0.05, delay: 0.06 }); },
    tea: () => { tone(392, 0.3, { type: 'sine', gain: 0.08 }); tone(523, 0.4, { type: 'sine', gain: 0.07, delay: 0.1 }); },
    litter: () => noise(0.12, { freq: 1400, q: 2, gain: 0.08 }),
    shield: () => { noise(0.25, { freq: 1400, q: 1, gain: 0.1 }); tone(330, 0.3, { type: 'triangle', gain: 0.08 }); },
    hit: () => { noise(0.35, { freq: 280, q: 0.7, gain: 0.5, type: 'lowpass' }); tone(110, 0.3, { type: 'sine', gain: 0.25, slide: 0.5 }); },
    camp: () => { bell(440, 0.045); bell(587, 0.035); },
    summit: () => [330, 440, 523, 659].forEach((f, i) => tone(f, 0.8, { type: 'triangle', gain: 0.07, delay: i * 0.14 })),
    ui: () => tone(520, 0.05, { type: 'sine', gain: 0.045 }),
    unlock: () => [392, 494, 587].forEach((f, i) => tone(f, 0.28, { type: 'triangle', gain: 0.06, delay: i * 0.09 })),
    egg: () => [392, 494, 587, 784].forEach((f, i) => tone(f, 0.32, { type: 'sine', gain: 0.055, delay: i * 0.08 })),
  };
  const rocky = (g) => g === 'moraine' || g === 'scree' || g === 'yellowrock';
  const sounds = {
    // recorded first, procedural fallback (subtle lower playbackRate on bright chimes keeps them warm)
    step: (ground) => sample(rocky(ground) ? 'step_rock' : 'step_snow', rocky(ground) ? 0.4 : 0.5, { jitter: 0.08 }) || synth.step(ground),
    ladder: () => sample('ladder', 0.22, { rate: 0.88, jitter: 0.08 }) || synth.ladder(),
    bump: () => sample('bump', 0.4, { jitter: 0.06 }) || synth.bump(),
    token: () => sample('token', 0.36, { rate: 0.78, jitter: 0.04 }) || synth.token(),
    tea: () => sample('tea', 0.45, { rate: 0.86 }) || synth.tea(),
    litter: () => sample('litter', 0.75, { jitter: 0.05 }) || synth.litter(),
    shield: () => sample('shield', 0.5, { rate: 0.85 }) || synth.shield(),
    hit: () => sample('hit', 0.55, { jitter: 0.05 }) || synth.hit(),
    camp: () => sample('camp', 0.42, { rate: 0.82 }) || synth.camp(),
    summit: () => { duck(2.4); sample('summit', 0.52, { rate: 0.85 }) || synth.summit(); },
    record: () => { duck(1.6); sample('record', 0.44, { rate: 0.85 }) || synth.unlock(); },
    ui: () => sample('ui', 0.28, { rate: 0.82 }) || synth.ui(),
    unlock: () => { duck(1.2); sample('unlock', 0.44, { rate: 0.85 }) || synth.unlock(); },
    egg: () => { duck(1.8); sample('egg', 0.48, { rate: 0.85 }) || synth.egg(); },
    // procedural only (warm low/mid frequencies — no shrill tones)
    fall: () => { tone(360, 0.7, { type: 'triangle', gain: 0.1, slide: 0.25 }); noise(0.5, { freq: 600, q: 0.6, gain: 0.12, decay: 0.5 }); sample('thud', 0.45, { delay: 0.5 }); },
    splash: () => { noise(0.45, { freq: 1200, q: 0.6, gain: 0.28 }); noise(0.25, { freq: 460, q: 0.8, gain: 0.2 }); },
    serac_warn: () => { noise(1.1, { freq: 90, q: 0.5, gain: 0.35, type: 'lowpass', attack: 0.3, decay: 1.1 }); },
    avalanche: () => noise(1.0, { freq: 220, q: 0.4, gain: 0.5, type: 'lowpass', attack: 0.05, decay: 1.0 }),
    gust: () => noise(0.9, { freq: 520, q: 0.5, gain: 0.24, attack: 0.15, decay: 0.9 }),
    vulture: () => { tone(520, 0.26, { type: 'triangle', gain: 0.045, slide: 0.65 }); tone(440, 0.32, { type: 'triangle', gain: 0.04, slide: 0.6, delay: 0.25 }); noise(0.28, { freq: 420, q: 0.8, gain: 0.07 }); },
    bark: () => { tone(360, 0.09, { type: 'triangle', gain: 0.07, slide: 0.65 }); tone(390, 0.1, { type: 'triangle', gain: 0.07, slide: 0.6, delay: 0.16 }); },
    yakbell: () => bell(460 + Math.random() * 80, 0.028),
    rumble: (k = 1) => { noise(0.95, { freq: 140, q: 0.4, gain: 0.34 * k, type: 'lowpass', attack: 0.25, decay: 0.95 }); noise(0.6, { freq: 380, q: 0.5, gain: 0.08 * k, attack: 0.2, decay: 0.6 }); },
    slide: () => { noise(0.32, { freq: 950, q: 1.4, gain: 0.09, attack: 0.03, decay: 0.32 }); tone(360, 0.26, { type: 'sine', gain: 0.025, slide: 1.15 }); },
    oxygen: () => { noise(0.26, { freq: 1300, q: 1.0, gain: 0.1, attack: 0.02, decay: 0.26 }); tone(440, 0.18, { type: 'sine', gain: 0.05, delay: 0.05 }); tone(587, 0.22, { type: 'sine', gain: 0.045, delay: 0.12 }); },
    crampons: () => { tone(440, 0.12, { type: 'triangle', gain: 0.05 }); tone(554, 0.15, { type: 'triangle', gain: 0.045, delay: 0.07 }); noise(0.1, { freq: 1100, q: 1.5, gain: 0.08 }); },
    rope: () => { noise(0.2, { freq: 800, q: 1.5, gain: 0.1 }); tone(392, 0.25, { type: 'triangle', gain: 0.06, delay: 0.05 }); tone(523, 0.3, { type: 'triangle', gain: 0.055, delay: 0.14 }); },
    beep: () => { tone(62, 0.16, { type: 'sine', gain: 0.16, slide: 0.62 }); tone(58, 0.18, { type: 'sine', gain: 0.13, slide: 0.6, delay: 0.22 }); tone(370, 0.14, { type: 'sine', gain: 0.025, delay: 0.02 }); },
    gasp: () => { noise(0.55, { freq: 950, q: 0.7, gain: 0.08, attack: 0.1, decay: 0.55 }); tone(260, 0.8, { type: 'sine', gain: 0.06, slide: 0.55, delay: 0.2 }); },
    gate: () => { tone(330, 0.4, { type: 'sine', gain: 0.08 }); tone(262, 0.5, { type: 'sine', gain: 0.07, delay: 0.2 }); },
    anchor: () => sounds.brace_on(),
    radio: () => { noise(0.045, { freq: 1100, q: 1.4, gain: 0.05 }); tone(494, 0.06, { type: 'sine', gain: 0.035, delay: 0.04 }); tone(587, 0.07, { type: 'sine', gain: 0.03, delay: 0.11 }); },
    fork: () => { [392, 494, 587].forEach((f, i) => tone(f, 0.18, { type: 'sine', gain: 0.05, delay: i * 0.06 })); },
    crumble_crack: () => { noise(0.05, { freq: 950, q: 1.8, gain: 0.14 }); tone(380, 0.07, { type: 'triangle', gain: 0.06, slide: 0.45 }); },
    crumble_fall: () => { tone(280, 0.42, { type: 'sine', gain: 0.11, slide: 0.28 }); noise(0.35, { freq: 850, q: 1.0, gain: 0.14, decay: 0.35 }); },
    shelter: () => { noise(0.28, { freq: 260, q: 0.7, gain: 0.14, type: 'lowpass', attack: 0.04, decay: 0.28 }); },
    badge: () => { duck(1.3); [392, 494, 587, 784].forEach((f, i) => { tone(f, 0.32, { type: 'sine', gain: 0.055, delay: i * 0.08 }); }); },
    prayer_chime: () => { tone(396, 1.3, { type: 'sine', gain: 0.042, attack: 0.025 }); tone(594, 0.9, { type: 'sine', gain: 0.02, attack: 0.035 }); },
    near_miss: () => { tone(587, 0.14, { type: 'sine', gain: 0.065 }); tone(880, 0.22, { type: 'triangle', gain: 0.05, delay: 0.055 }); },
    restart: () => { noise(0.11, { freq: 950, q: 0.9, gain: 0.12 }); tone(440, 0.09, { type: 'sine', gain: 0.045, slide: 1.25 }); },
    starlight: (idx = 0) => { const notes = [523.25, 587.33, 659.25, 783.99, 880.0, 1046.5]; const f = notes[idx % notes.length]; tone(f, 0.65, { type: 'sine', gain: 0.06 }); tone(f * 1.5, 0.35, { type: 'triangle', gain: 0.022, delay: 0.04 }); },
    flare: () => { noise(0.65, { freq: 1400, q: 0.6, gain: 0.18, attack: 0.03, decay: 0.65 }); tone(280, 0.55, { type: 'triangle', gain: 0.07, slide: 2.6 }); },
    golden_yak: () => { bell(523, 0.055); bell(659, 0.05); tone(784, 0.45, { type: 'triangle', gain: 0.06, delay: 0.12 }); },
    gift: () => { [440, 554.37, 659.25, 880].forEach((f, i) => tone(f, 0.36, { type: 'sine', gain: 0.055, delay: i * 0.075 })); },
    campfire: () => { noise(0.18, { freq: 520, q: 1.1, gain: 0.1, attack: 0.02, decay: 0.18 }); tone(392, 0.28, { type: 'sine', gain: 0.05 }); tone(494, 0.32, { type: 'sine', gain: 0.045, delay: 0.09 }); },
    // K2 Phase 3 procedural SFX (warm low/mid WebAudio, zero AI audio)
    crate_bump: () => {
      noise(0.10, { freq: 420, q: 1.2, gain: 0.18, attack: 0.004, decay: 0.10 });
      tone(138, 0.11, { type: 'triangle', gain: 0.12, slide: 0.62 });
      tone(285, 0.06, { type: 'sine', gain: 0.045, slide: 0.78 });
    },
    crate_smash: (isCache = false) => {
      noise(0.24, { freq: 1650, q: 1.1, gain: 0.22, attack: 0.003, decay: 0.24 });
      noise(0.14, { freq: 480, q: 0.9, gain: 0.20, attack: 0.004, decay: 0.14 });
      tone(620, 0.12, { type: 'triangle', gain: 0.07, slide: 0.62 });
      tone(860, 0.14, { type: 'sine', gain: 0.055, slide: 0.72, delay: 0.025 });
      if (isCache) {
        [523.25, 659.25, 783.99, 1046.5].forEach((f, i) => tone(f, 0.38, { type: 'sine', gain: 0.052, delay: 0.04 + i * 0.055 }));
      }
    },
    pick_vault: () => {
      tone(780, 0.08, { type: 'triangle', gain: 0.068, slide: 1.15 });
      tone(1170, 0.11, { type: 'sine', gain: 0.042, delay: 0.022 });
      noise(0.18, { freq: 920, q: 0.9, gain: 0.12, attack: 0.02, decay: 0.18 });
    },
    platform_hook: () => {
      tone(660, 0.09, { type: 'triangle', gain: 0.07, slide: 1.22 });
      tone(990, 0.13, { type: 'sine', gain: 0.046, delay: 0.028 });
      noise(0.16, { freq: 1180, q: 1.1, gain: 0.11, attack: 0.015, decay: 0.16 });
    },
    alpine_flow_on: () => {
      [440, 554.37, 659.25, 880].forEach((f, i) => tone(f, 0.42, { type: 'sine', gain: 0.042, attack: 0.018, delay: i * 0.055 }));
    },
    boulder_shatter: () => {
      noise(0.32, { freq: 240, q: 0.65, type: 'lowpass', gain: 0.36, attack: 0.005, decay: 0.32 });
      tone(126, 0.22, { type: 'sine', gain: 0.18, slide: 0.48 });
      noise(0.22, { freq: 1550, q: 1.2, gain: 0.15, attack: 0.01, decay: 0.22 });
      tone(540, 0.10, { type: 'triangle', gain: 0.05, slide: 0.65, delay: 0.04 });
    },
    snow_shelf_clear: () => {
      noise(0.42, { freq: 1050, q: 0.75, gain: 0.22, attack: 0.04, decay: 0.42 });
      noise(0.30, { freq: 520, q: 0.8, gain: 0.12, attack: 0.02, decay: 0.30 });
      tone(440, 0.22, { type: 'sine', gain: 0.035, slide: 1.25, delay: 0.04 });
    },
    piton_save: () => {
      tone(840, 0.075, { type: 'triangle', gain: 0.072, slide: 0.85 });
      tone(520, 0.19, { type: 'sine', gain: 0.068, slide: 1.35, delay: 0.035 });
      noise(0.13, { freq: 1120, q: 1.3, gain: 0.14, attack: 0.005, decay: 0.13 });
    },
    k2_sunrise: () => {
      duck(1.6);
      [293.66, 369.99, 440, 587.33].forEach((f, i) => tone(f, 2.1, { type: 'sine', gain: 0.044, attack: 0.32, delay: i * 0.14 }));
    },
    sunrise_break: () => sounds.k2_sunrise(),
    // K2 redesigned tactical SFX (crisp, tactile, warm Web Audio — strictly short SFX, never music)
    wind_warn: () => {
      // Unmistakable rising alpine gale swell (~1.3s pink noise sweep 340 -> 980 Hz + hollow ridge whistle)
      noise(1.32, { pink: true, freq: 340, freqTo: 980, q: 1.4, type: 'bandpass', gain: 0.26, attack: 0.92, decay: 1.32 });
      noise(1.25, { pink: true, freq: 210, freqTo: 420, q: 0.7, type: 'lowpass', gain: 0.14, attack: 0.85, decay: 1.25 });
      tone(370, 1.22, { type: 'sine', gain: 0.032, attack: 0.75, slide: 1.75, delay: 0.08 });
      tone(555, 0.95, { type: 'sine', gain: 0.015, attack: 0.55, slide: 1.6, delay: 0.25 });
    },
    wind_gust: () => {
      // Heavy roaring mountain blast (~0.95s low-mid bandpass wind roar ~520 Hz + subtle sub rumble)
      noise(0.95, { pink: true, freq: 520, freqTo: 360, q: 0.65, type: 'bandpass', gain: 0.36, attack: 0.08, decay: 0.95 });
      noise(0.62, { freq: 1150, freqTo: 680, q: 0.9, type: 'bandpass', gain: 0.12, attack: 0.06, decay: 0.62 });
      noise(0.88, { pink: true, freq: 135, q: 0.55, type: 'lowpass', gain: 0.28, attack: 0.09, decay: 0.88 });
      tone(72, 0.68, { type: 'sine', gain: 0.085, attack: 0.06, slide: 0.68 });
    },
    brace_on: () => {
      // Crisp metallic ice-axe bite into rock/ice (short high metallic clink + solid snow crunch)
      tone(1480, 0.065, { type: 'triangle', gain: 0.052, attack: 0.002, slide: 0.88 });
      tone(2180, 0.048, { type: 'sine', gain: 0.032, attack: 0.002, slide: 0.94 });
      tone(460, 0.085, { type: 'triangle', gain: 0.055, attack: 0.003, slide: 0.62 });
      noise(0.11, { freq: 1450, freqTo: 820, q: 1.3, type: 'bandpass', gain: 0.17, attack: 0.003, decay: 0.11 });
      noise(0.08, { pink: true, freq: 520, q: 0.9, type: 'lowpass', gain: 0.16, attack: 0.004, decay: 0.08 });
    },
    anchor_on: () => sounds.brace_on(),
    perfect_brace: () => {
      // Celeste-style parry confirmation: crisp metallic axe bite + warm bright golden fifth chime
      noise(0.10, { freq: 1600, freqTo: 900, q: 1.4, type: 'bandpass', gain: 0.16, attack: 0.002, decay: 0.10 });
      tone(1620, 0.06, { type: 'triangle', gain: 0.055, attack: 0.002, slide: 0.92 });
      tone(494, 0.08, { type: 'triangle', gain: 0.058, attack: 0.003, slide: 0.72 });
      bell(740, 0.062, 0.015);
      bell(1110, 0.054, 0.055);
      tone(1480, 0.36, { type: 'sine', gain: 0.024, attack: 0.012, delay: 0.07 });
    },
    gap_leap: () => {
      // Snappy athletic whoosh + crisp boot push-off
      noise(0.075, { freq: 1150, freqTo: 1650, q: 1.2, type: 'bandpass', gain: 0.16, attack: 0.003, decay: 0.075 });
      tone(210, 0.075, { type: 'triangle', gain: 0.085, attack: 0.003, slide: 1.45 });
      noise(0.22, { pink: true, freq: 580, freqTo: 1450, q: 0.9, type: 'bandpass', gain: 0.17, attack: 0.035, decay: 0.22, delay: 0.015 });
      tone(380, 0.17, { type: 'sine', gain: 0.038, attack: 0.02, slide: 1.55, delay: 0.02 });
    },
    clean_leap: () => {
      // Light rewarding crystalline sparkle (warm subtle rising arpeggio)
      [587.33, 739.99, 880.0, 1174.66].forEach((f, i) => tone(f, 0.28, { type: 'sine', gain: 0.042 - i * 0.004, attack: 0.008, delay: i * 0.045 }));
      tone(1760, 0.22, { type: 'sine', gain: 0.016, attack: 0.01, delay: 0.14 });
      noise(0.14, { freq: 1700, freqTo: 2100, q: 1.6, type: 'bandpass', gain: 0.055, attack: 0.01, decay: 0.14 });
    },
    ice_brake: () => {
      // Sharp exhilarating skate/crampon ice-scrape stopping sound (1800 -> 700 Hz sweep + crisp tap)
      noise(0.24, { freq: 1800, freqTo: 700, q: 1.8, type: 'bandpass', gain: 0.22, attack: 0.008, decay: 0.24 });
      noise(0.18, { freq: 2200, freqTo: 1100, q: 2.2, type: 'bandpass', gain: 0.11, attack: 0.005, decay: 0.18 });
      tone(1320, 0.045, { type: 'sine', gain: 0.032, attack: 0.002, slide: 0.72 });
      tone(640, 0.06, { type: 'triangle', gain: 0.062, attack: 0.003, slide: 0.58, delay: 0.11 });
      noise(0.06, { pink: true, freq: 620, q: 1.0, type: 'lowpass', gain: 0.15, attack: 0.003, decay: 0.06, delay: 0.11 });
    },
    shove_arrest: () => {
      // Dramatic metallic scrape-catch!
      noise(0.28, { freq: 1950, freqTo: 840, q: 2.0, type: 'bandpass', gain: 0.24, attack: 0.005, decay: 0.28 });
      tone(1180, 0.16, { type: 'sawtooth', gain: 0.026, attack: 0.004, slide: 0.62 });
      tone(1560, 0.09, { type: 'triangle', gain: 0.048, attack: 0.003, slide: 0.78 });
      noise(0.14, { pink: true, freq: 420, q: 0.8, type: 'lowpass', gain: 0.24, attack: 0.004, decay: 0.14, delay: 0.11 });
      tone(185, 0.16, { type: 'sine', gain: 0.13, attack: 0.004, slide: 0.55, delay: 0.11 });
      tone(880, 0.24, { type: 'triangle', gain: 0.05, attack: 0.004, slide: 1.08, delay: 0.12 });
      tone(1320, 0.18, { type: 'sine', gain: 0.03, attack: 0.005, delay: 0.135 });
    },
    flow_on: () => {
      // Warm brief uplifting D-F#-A soft sine swell signaling Alpine Flow activation
      [293.66, 369.99, 440.0].forEach((f, i) => tone(f, 0.72, { type: 'sine', gain: 0.046, attack: 0.085, delay: i * 0.045 }));
      tone(587.33, 0.62, { type: 'sine', gain: 0.026, attack: 0.11, delay: 0.13 });
    },
    // «Вместе» (Climb Together) procedural SFX — soft sine/triangle chimes, no samples, no AI audio.
    // Chirp: a warm two-note call (root → fifth); the partner's answer sits a fifth higher so you can tell who called.
    chirp: (isPartner = false) => {
      const r = isPartner ? 587.33 : 392.0; // D5 partner / G4 you
      tone(r, 0.42, { type: 'sine', gain: 0.06, attack: 0.012 });
      tone(r * 2, 0.22, { type: 'sine', gain: 0.012, attack: 0.012 });
      tone(r * 1.5, 0.6, { type: 'sine', gain: 0.055, attack: 0.02, delay: 0.13 });
      tone(r * 0.5, 0.5, { type: 'triangle', gain: 0.018, attack: 0.03, delay: 0.13 });
    },
    // Touch-revive: radiant rising arpeggio with a soft air swell
    touch_revive: () => {
      duck(1.4);
      noise(0.7, { freq: 1300, q: 0.6, gain: 0.07, attack: 0.25, decay: 0.7 });
      [392, 493.88, 587.33, 783.99, 987.77].forEach((f, i) => tone(f, 0.55, { type: 'sine', gain: 0.052, attack: 0.015, delay: i * 0.07 }));
      tone(196, 1.1, { type: 'triangle', gain: 0.04, attack: 0.08, delay: 0.05 });
    },
    // Shared campfire: crackle + cozy major chord that blooms into a sixth
    shared_campfire: () => {
      duck(1.8);
      noise(0.22, { freq: 520, q: 1.1, gain: 0.1, attack: 0.02, decay: 0.22 });
      noise(0.16, { freq: 760, q: 1.4, gain: 0.06, attack: 0.01, decay: 0.16 });
      [261.63, 329.63, 392.0].forEach((f, i) => tone(f, 1.4, { type: 'sine', gain: 0.046, attack: 0.06, delay: 0.08 + i * 0.05 }));
      tone(440, 1.0, { type: 'triangle', gain: 0.03, attack: 0.08, delay: 0.42 });
      tone(523.25, 1.1, { type: 'sine', gain: 0.034, attack: 0.08, delay: 0.5 });
    },
  };

  // Cinematic low timpani pulse for high altitude & avalanche tension (no white noise!)
  function timpani(gain = 0.08, pitch = 58) {
    if (!ctx || !musicOn || !enabled) return;
    const t = ctx.currentTime;
    const o = ctx.createOscillator(); o.type = 'sine';
    o.frequency.setValueAtTime(pitch, t);
    o.frequency.exponentialRampToValueAtTime(pitch * 0.62, t + 0.26);
    const g = ctx.createGain();
    g.gain.setValueAtTime(0, t);
    g.gain.linearRampToValueAtTime(gain, t + 0.012);
    g.gain.exponentialRampToValueAtTime(0.0008, t + 0.32);
    o.connect(g); g.connect(musicBus); o.start(t); o.stop(t + 0.35);
  }

  function setIntensity(progress = 0, { avalanche = false, o2Low = false, inPlay = false, dt = 0.016 } = {}) {
    if (!ctx || !score) return;
    const t = ctx.currentTime;
    const active = inPlay && musicOn && enabled;
    const p = Math.max(0, Math.min(1, progress));
    const lowTarget = active ? Math.max(0, (p - 0.28) / 0.72) * 0.085 + (avalanche ? 0.045 : 0) : 0;
    const fifthTarget = active ? Math.max(0, (p - 0.42) / 0.58) * 0.048 + (avalanche ? 0.025 : 0) : 0;
    const hiTarget = active ? Math.max(0, (p - 0.64) / 0.36) * 0.036 + (avalanche ? 0.018 : 0) : 0;
    score.low.g.gain.setTargetAtTime(lowTarget, t, 0.45);
    score.fifth.g.gain.setTargetAtTime(fifthTarget, t, 0.55);
    score.hi.g.gain.setTargetAtTime(hiTarget, t, 0.65);
    score.lpf.frequency.setTargetAtTime(280 + p * 360 + (avalanche ? 180 : 0), t, 0.5);
    // Gently elevate base music track volume as the climb intensifies
    if (current && active) {
      current.gain.gain.setTargetAtTime(MUSIC_VOL * (0.94 + p * 0.32 + (avalanche ? 0.12 : 0)), t, 0.6);
    }
    // Rhythmic timpani / dramatic altitude pulse above 56%, or urgent pulse during avalanche
    if (active && (avalanche || p >= 0.56 || o2Low)) {
      pulseT -= dt;
      if (pulseT <= 0) {
        const period = avalanche ? 0.42 : p >= 0.86 ? 0.68 : 1.18 - (p - 0.56) * 1.1;
        pulseT = Math.max(0.38, period);
        timpani(avalanche ? 0.13 : 0.055 + p * 0.06, avalanche ? 66 : 56 + p * 6);
      }
    } else {
      pulseT = 0.2;
    }
  }

  const play = (name, arg) => { if (!enabled || !ctx) return; sounds[name]?.(arg); };
  return {
    unlock: ensure,
    play,
    crateBump: () => play('crate_bump'),
    crateSmash: (isCache = false) => play('crate_smash', isCache),
    pickVault: () => play('pick_vault'),
    platformHook: () => play('platform_hook'),
    alpineFlowOn: () => play('alpine_flow_on'),
    boulderShatter: () => play('boulder_shatter'),
    snowShelfClear: () => play('snow_shelf_clear'),
    pitonSave: () => play('piton_save'),
    k2Sunrise: () => play('k2_sunrise'),
    chirp: (isPartner = false) => play('chirp', !!isPartner),
    touchRevive: () => play('touch_revive'),
    campTogether: () => play('shared_campfire'),
    setEnabled(on) { enabled = on; if (master) master.gain.value = on ? 0.8 : 0; if (on && wantTier && !deathPaused) setMusic(wantTier, true); if (!on) stopMusic(); },
    setMusicEnabled(on) { musicOn = on; if (!on) stopMusic(); else if (wantTier && !deathPaused) setMusic(wantTier, true); },
    music: (key) => setMusic(key),
    nextTrack,
    get musicOn() { return musicOn && enabled; },
    pauseAtDeath,
    resumeFromDeath,
    stats: () => ({ sfx: buffers.size, current: current?.file || null, tier: current?.tier || null, state: ctx?.state || 'none', dur: current?.dur }),
    suspend(hidden) { if (!ctx) return; if (hidden) ctx.suspend?.(); else ctx.resume?.(); },
    setWind() {},
    setIntensity,
  };
}
