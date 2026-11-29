// Procedural Web Audio: crunchy steps, yak bells, ladder clank, wind by altitude, chimes, UI.
// Created/unlocked only after the first user gesture (iOS rule). No audio files.
export function createAudio() {
  let ctx = null, master = null, windGain = null, windFilter = null, enabled = true, noiseBuf = null;

  function ensure() {
    if (ctx) { if (ctx.state === 'suspended') ctx.resume(); return true; }
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return false;
    ctx = new AC();
    master = ctx.createGain(); master.gain.value = enabled ? 0.8 : 0; master.connect(ctx.destination);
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
    s.connect(f); f.connect(g); g.connect(master); s.start(t, Math.random()); s.stop(t + dur + 0.05);
  }
  function tone(freq, dur, { type = 'sine', gain = 0.15, attack = 0.005, slide = 0, delay = 0 } = {}) {
    if (!ctx) return;
    const t = ctx.currentTime + delay;
    const o = ctx.createOscillator(); o.type = type; o.frequency.setValueAtTime(freq, t);
    if (slide) o.frequency.exponentialRampToValueAtTime(Math.max(40, freq * slide), t + dur);
    const g = ctx.createGain(); g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(gain, t + attack); g.gain.exponentialRampToValueAtTime(0.0008, t + dur);
    o.connect(g); g.connect(master); o.start(t); o.stop(t + dur + 0.05);
  }
  const bell = (f = 1320, g = 0.06) => { tone(f, 0.6, { type: 'triangle', gain: g }); tone(f * 2.76, 0.35, { type: 'sine', gain: g * 0.4 }); };

  const sounds = {
    step: (ground) => {
      const p = 0.85 + Math.random() * 0.3;
      if (ground === 'ice' || ground === 'blueice') { noise(0.07, { freq: 3200 * p, q: 2, gain: 0.16 }); tone(1800 * p, 0.05, { type: 'triangle', gain: 0.02 }); }
      else if (ground === 'moraine' || ground === 'scree' || ground === 'yellowrock') noise(0.08, { freq: 900 * p, q: 1.2, gain: 0.22 });
      else noise(0.1, { freq: 1500 * p, q: 0.9, gain: 0.22, type: 'bandpass' }); // crunchy snow
    },
    ladder: () => { tone(620, 0.12, { type: 'square', gain: 0.025 }); tone(930, 0.1, { type: 'square', gain: 0.015, delay: 0.02 }); },
    bump: () => tone(140, 0.08, { type: 'sine', gain: 0.12, slide: 0.7 }),
    token: () => { tone(1046, 0.12, { type: 'triangle', gain: 0.07 }); tone(1568, 0.16, { type: 'triangle', gain: 0.06, delay: 0.06 }); },
    tea: () => { tone(523, 0.3, { type: 'sine', gain: 0.08 }); tone(784, 0.4, { type: 'sine', gain: 0.07, delay: 0.1 }); },
    litter: () => noise(0.12, { freq: 4000, q: 3, gain: 0.08 }),
    shield: () => { noise(0.25, { freq: 2400, q: 1, gain: 0.12 }); tone(392, 0.3, { type: 'triangle', gain: 0.08 }); },
    hit: () => { noise(0.35, { freq: 300, q: 0.7, gain: 0.5, type: 'lowpass' }); tone(110, 0.3, { type: 'sine', gain: 0.25, slide: 0.5 }); },
    fall: () => { tone(500, 0.7, { type: 'triangle', gain: 0.1, slide: 0.25 }); noise(0.5, { freq: 700, q: 0.6, gain: 0.12, decay: 0.5 }); },
    splash: () => { noise(0.45, { freq: 1800, q: 0.5, gain: 0.3 }); noise(0.25, { freq: 500, q: 0.8, gain: 0.2 }); },
    serac_warn: () => { noise(1.1, { freq: 90, q: 0.5, gain: 0.35, type: 'lowpass', attack: 0.3, decay: 1.1 }); },
    avalanche: () => noise(1.0, { freq: 220, q: 0.4, gain: 0.5, type: 'lowpass', attack: 0.05, decay: 1.0 }),
    gust: () => noise(0.9, { freq: 600, q: 0.5, gain: 0.25, attack: 0.15, decay: 0.9 }),
    vulture: () => { tone(1800, 0.25, { type: 'sawtooth', gain: 0.03, slide: 0.6 }); tone(1500, 0.3, { type: 'sawtooth', gain: 0.03, slide: 0.5, delay: 0.25 }); },
    camp: () => { bell(880, 0.05); bell(1320, 0.04); },
    summit: () => [523, 659, 784, 1046].forEach((f, i) => tone(f, 0.8, { type: 'triangle', gain: 0.08, delay: i * 0.14 })),
    ui: () => tone(880, 0.05, { type: 'triangle', gain: 0.05 }),
    unlock: () => [659, 880, 1175].forEach((f, i) => tone(f, 0.25, { type: 'triangle', gain: 0.07, delay: i * 0.08 })),
    egg: () => [784, 988, 1175, 1568].forEach((f, i) => { tone(f, 0.3, { type: 'triangle', gain: 0.06, delay: i * 0.07 }); bell(f * 2, 0.012); }),
    bark: () => { tone(520, 0.09, { type: 'square', gain: 0.05, slide: 0.6 }); tone(560, 0.1, { type: 'square', gain: 0.05, slide: 0.55, delay: 0.16 }); },
    yakbell: () => bell(1240 + Math.random() * 200, 0.035),
    gate: () => { tone(330, 0.4, { type: 'sine', gain: 0.08 }); tone(262, 0.5, { type: 'sine', gain: 0.07, delay: 0.2 }); },
  };

  return {
    unlock: ensure,
    play(name, arg) { if (!enabled || !ctx) return; sounds[name]?.(arg); },
    setEnabled(on) { enabled = on; if (master) master.gain.value = on ? 0.8 : 0; },
    setWind(level) { if (windGain && ctx) windGain.gain.setTargetAtTime(enabled ? level : 0, ctx.currentTime, 0.6); if (windFilter && ctx) windFilter.frequency.setTargetAtTime(380 + level * 900, ctx.currentTime, 0.8); },
  };
}
