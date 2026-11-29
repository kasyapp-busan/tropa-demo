// Visual layer: lanes, movers, props, player animation, effects, sky. Reads world + sim; never mutates them.
import * as THREE from '../vendor/three.module.min.js';
import { COLS, DECO, moverX, seracState, windState, isPlatformLane, FLAG_6650_LANE, SUMMIT_LANE, GATE_LANE } from './world.js';
import { HOP_TIME } from './sim.js';
import { makePropMesh, FACES_PLUS_X } from './props.js';
import { PALETTE } from './palette.js';

const AHEAD = 6, BEHIND = 6;

// Ground colour sets: [top colours…] (per-cell variation), side tint
const GROUNDS = {
  moraine: ['#B3AAA1', '#A49A90', '#9C948C', '#C2BAB0', '#FFFBF5', '#F1EEE9'],
  snow: ['#FFFBF5', '#F6F4F2', '#EEF2F7', '#FFFFFF', '#F1EEF4'],
  ice: ['#DDEBF6', '#CFE3F3', '#E6F1F9', '#C9DEEF', '#F2F8FC'],
  blueice: ['#CFE3F3', '#BCD6EC', '#DCEAF6', '#B6D2EA', '#E8F2FA'],
  yellowrock: ['#CDB98A', '#C2AC7B', '#D8C79C', '#FFFBF5', '#B9A274', '#F4EEE3'],
  scree: ['#9C948C', '#8C8279', '#A8A097', '#E3ECF8', '#857D76'],
  camp: ['#B9B2A8', '#AFA597', '#C9C1B4', '#FFFBF5'],
};
const SKIES = {
  day: ['#89BCE8', '#CBE0F5', '#F7DEE6'],
  dawn: ['#6D9FD3', '#D8C7DE', '#FAE4DE'],
  late: ['#6D9FD3', '#D8C7DE', '#FAE4DE'],
  dusk: ['#39578B', '#8883B0', '#EDC8D5'],
  night: ['#0D1933', '#1C3159', '#484C78'],
  sunrise: ['#39578B', '#C9A9C9', '#FAD7C4'],
};

function hash2(a, b) { let h = Math.imul(a * 73856093 ^ b * 19349663, 2654435761); h ^= h >>> 13; return ((h >>> 0) % 1000) / 1000; }

export function createView(scene, world, sim, opts = {}) {
  const reduced = opts.reducedMotion;
  const root = new THREE.Group();
  scene.add(root);
  const laneViews = new Map();
  const blockGeo = new THREE.BoxGeometry(1, 0.34, 1);
  const blockMat = new THREE.MeshLambertMaterial();
  const plainMat = new THREE.MeshLambertMaterial({ vertexColors: false });
  const c = new THREE.Color();
  const m4 = new THREE.Matrix4();

  // ---------- lane construction ----------
  function buildLane(n) {
    const lane = world.getLane(n);
    const g = new THREE.Group();
    g.position.z = -n;
    const view = { n, lane, group: g, movers: [], pickups: new Map(), extras: {} };
    const platform = isPlatformLane(lane.type);
    const pal = GROUNDS[lane.type === 'camp' ? 'camp' : lane.ground] || GROUNDS.snow;
    const cols = DECO * 2 + 1;
    const blocks = new THREE.InstancedMesh(blockGeo, blockMat, cols);
    blocks.receiveShadow = true;
    let i = 0;
    for (let x = -DECO; x <= DECO; x++) {
      let y = -0.17, hex;
      const r = hash2(n, x);
      if (platform) {
        if (lane.type === 'stream') { hex = r < 0.5 ? '#9CC6E4' : '#8FBDDF'; y = -0.32; }
        else { hex = r < 0.5 ? '#3E5F8F' : '#355585'; y = -0.95; }
      } else {
        hex = pal[Math.floor(r * pal.length)];
        if (Math.abs(x) > COLS) y += 0.04 + r * 0.08; // edges slightly raised, rugged
        if (lane.type === 'gate_closed') hex = '#E3ECF8';
      }
      c.set(hex).offsetHSL(0, 0, (hash2(x, n * 3) - 0.5) * 0.03);
      m4.makeTranslation(x, y, 0);
      blocks.setMatrixAt(i, m4); blocks.setColorAt(i, c); i++;
    }
    blocks.instanceMatrix.needsUpdate = true; blocks.instanceColor.needsUpdate = true;
    g.add(blocks);

    if (platform && lane.type !== 'stream') {
      // crevasse lips: snow edges hanging over the gap
      const lip = new THREE.Mesh(new THREE.BoxGeometry(DECO * 2 + 1, 0.1, 0.12), new THREE.MeshLambertMaterial({ color: '#E8F2FA' }));
      lip.position.set(0, -0.05, 0.46); g.add(lip);
      const lip2 = lip.clone(); lip2.position.z = -0.46; g.add(lip2);
    }
    if (lane.type === 'stream') {
      const shine = new THREE.Mesh(new THREE.BoxGeometry(DECO * 2 + 1, 0.02, 0.08), new THREE.MeshBasicMaterial({ color: '#E6F3FB', transparent: true, opacity: 0.7 }));
      shine.position.set(0, -0.14, 0.12); g.add(shine); view.extras.shine = shine;
    }
    if (lane.type === 'rope' || lane.type === 'rope_flag') {
      const rope = new THREE.Mesh(new THREE.BoxGeometry(DECO * 2 + 1, 0.035, 0.035), new THREE.MeshLambertMaterial({ color: n % 2 ? '#D4574E' : '#5B8FD0' }));
      rope.position.set(0, 0.07, -0.32); g.add(rope);
    }
    if (lane.type === 'serac') {
      const mk = (x) => { const pole = new THREE.Group(); const p = new THREE.Mesh(new THREE.BoxGeometry(0.06, 1.1, 0.06), new THREE.MeshLambertMaterial({ color: '#F4F1EA' })); p.position.y = 0.55; const f = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.2, 0.03), new THREE.MeshLambertMaterial({ color: '#F4F1EA' })); f.position.set(0.17 * Math.sign(-x), 0.98, 0); pole.add(p, f); pole.position.set(x, 0, -0.38); g.add(pole); return f; };
      view.extras.flags = [mk(-COLS - 0.75), mk(COLS + 0.75)];
      const avalanche = new THREE.Group();
      const core = makePropMesh('serac_tall'); if (core) { core.scale.set(1.1, 0.75, 0.9); avalanche.add(core); }
      for (let k = 0; k < 10; k++) { const p = new THREE.Mesh(new THREE.BoxGeometry(0.28, 0.28, 0.28), new THREE.MeshLambertMaterial({ color: '#FFFFFF' })); p.position.set((k % 5 - 2) * 0.3, 0.2 + (k > 4 ? 0.45 : 0), (k % 3 - 1) * 0.3); avalanche.add(p); }
      avalanche.visible = false; g.add(avalanche); view.extras.avalanche = avalanche;
    }
    if (lane.type === 'wind') {
      const streaks = [];
      for (let k = 0; k < 14; k++) { const s = new THREE.Mesh(new THREE.BoxGeometry(0.5, 0.03, 0.03), new THREE.MeshBasicMaterial({ color: '#FFFFFF', transparent: true, opacity: 0 })); s.position.set((k / 14) * 17 - 8.5, 0.2 + (k % 4) * 0.25, (k % 3 - 1) * 0.3); g.add(s); streaks.push(s); }
      view.extras.streaks = streaks;
    }

    // static props (obstacles + decoration)
    const place = (kind, x, scale = 1, rot = 0) => {
      const mesh = makePropMesh(kind); if (!mesh) return null;
      mesh.position.set(x, 0, 0); mesh.rotation.y = rot; mesh.scale.setScalar(scale);
      g.add(mesh); return mesh;
    };
    for (const [x, kind] of lane.obstacles) {
      if (kind === 'tent_mess_tail') continue;
      const rot = (hash2(n, x * 5) < 0.5 ? 0 : Math.PI / 2) * (kind.startsWith('tent') ? 1 : hash2(x, n));
      place(kind, kind === 'tent_mess' ? x + 0.5 : x, 1, kind === 'tent_mess' ? 0 : rot);
    }
    for (const d of lane.deco) {
      const s = 0.85 + hash2(d.x, n) * 0.35;
      place(d.kind, d.x + (hash2(n, d.x) - 0.5) * 0.3, s, hash2(d.x * 7, n) * Math.PI * 2);
    }
    for (const [x, kind] of lane.pickups) {
      const mesh = makePropMesh(kind); if (!mesh) continue;
      mesh.position.set(x, 0.12, 0); g.add(mesh); view.pickups.set(x, mesh);
    }
    if (lane.special === 'flag_6650') place('flag_6650', COLS + 0.8, 1.15);
    // ghost flags: her best, Kass's best, the bot's expedition today
    for (const f of (opts.getFlags?.() || [])) {
      if (f.lane !== n) continue;
      const flag = new THREE.Group();
      const pole = new THREE.Mesh(new THREE.BoxGeometry(0.05, 1.3, 0.05), new THREE.MeshLambertMaterial({ color: '#F4F1EA' })); pole.position.y = 0.65;
      const cloth = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.26, 0.03), new THREE.MeshLambertMaterial({ color: f.color })); cloth.position.set(0.23, 1.12, 0);
      flag.add(pole, cloth);
      const cv = document.createElement('canvas'); cv.width = 256; cv.height = 64;
      const cx = cv.getContext('2d'); cx.fillStyle = 'rgba(250,246,240,0.92)'; cx.beginPath(); cx.roundRect(2, 6, 252, 52, 14); cx.fill();
      cx.fillStyle = '#182744'; cx.font = '700 26px -apple-system, Segoe UI, sans-serif'; cx.textAlign = 'center'; cx.textBaseline = 'middle'; cx.fillText(f.label, 128, 33);
      const sp = new THREE.Sprite(new THREE.SpriteMaterial({ map: new THREE.CanvasTexture(cv), transparent: true }));
      sp.scale.set(1.5, 0.375, 1); sp.position.set(0.3, 1.65, 0); flag.add(sp);
      flag.position.set(f.side * (COLS + 0.85), 0, 0);
      g.add(flag);
    }
    if (lane.special === 'summit') place('summit_tripod', 0.5, 1.2);
    if (lane.special === 'dog') { const dog = place('dog', COLS + 0.9, 1, -Math.PI / 2); view.extras.dog = dog; }
    if (lane.special === 'gate') {
      const bar = new THREE.Mesh(new THREE.BoxGeometry(COLS * 2 + 2, 0.06, 0.06), new THREE.MeshLambertMaterial({ color: '#8F263F' }));
      bar.position.set(0, 0.55, 0.3); g.add(bar);
      for (let k = -COLS - 1; k <= COLS + 1; k++) { const f = new THREE.Mesh(new THREE.BoxGeometry(0.22, 0.24, 0.02), new THREE.MeshLambertMaterial({ color: PALETTE.prayerFlags[(k + 10) % 5] })); f.position.set(k, 0.42, 0.3); g.add(f); }
    }
    // prayer-flag strings: only over camp lanes and a few Base Camp lanes, on a visible cord between poles
    if ((n < -4 || n > 3) && ((lane.type === 'camp' && hash2(n, 99) < 0.6) || (lane.biome === 'base_camp' && lane.type === 'safe' && hash2(n, 99) < 0.22))) {
      const string = new THREE.Group();
      const y0 = 1.7, x0 = -DECO + 1.5, x1 = DECO - 1.5, N = 30;
      const pts = [];
      for (let k = 0; k <= N; k++) { const u = k / N; pts.push(new THREE.Vector3(x0 + (x1 - x0) * u, y0 - Math.sin(u * Math.PI) * 0.45, -0.45)); }
      const cord = new THREE.Mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), 40, 0.012, 4), new THREE.MeshLambertMaterial({ color: '#8C6A4A' }));
      string.add(cord);
      for (let k = 1; k < N; k++) {
        const f = new THREE.Mesh(new THREE.BoxGeometry(0.34, 0.3, 0.015), new THREE.MeshLambertMaterial({ color: PALETTE.prayerFlags[k % 5] }));
        f.geometry.translate(0, -0.15, 0);
        f.position.copy(pts[k]); string.add(f);
      }
      for (const px of [x0, x1]) { const pole = makePropMesh('prayer_pole'); if (pole) { pole.position.set(px, 0, -0.45); string.add(pole); } }
      g.add(string); view.extras.flagString = string;
    }

    // movers
    if (lane.movers) {
      for (const m of lane.movers) {
        const kind = m.kind;
        const mesh = makePropMesh(kind); if (!mesh) continue;
        const holder = new THREE.Group(); holder.add(mesh);
        if (FACES_PLUS_X.has(kind) && lane.dir < 0) mesh.rotation.y = Math.PI;
        // scale walkers so their length matches the lane spec
        if (kind.startsWith('ladder') || kind === 'ice_floe') { const sz = mesh.userData.size; if (sz && sz[0] > 0) mesh.scale.x = m.len / sz[0]; holder.position.y = kind === 'ice_floe' ? -0.18 : -0.02; }
        if (kind === 'climber_night') { const lamp = new THREE.PointLight('#FFF1C4', 1.2, 2.2, 1.6); lamp.position.set(lane.dir * 0.25, 1.1, 0); holder.add(lamp); }
        g.add(holder);
        view.movers.push({ m, holder, mesh, phase: hash2(n, Math.round(m.x0 * 10)) * 6.28 });
      }
    }
    root.add(g);
    laneViews.set(n, view);
    return view;
  }

  function disposeLane(view) {
    root.remove(view.group);
    view.group.traverse((o) => { if (o.isInstancedMesh) o.dispose(); if (o.geometry && o.geometry !== blockGeo && !o.material?.vertexColors) o.geometry.dispose?.(); });
    laneViews.delete(view.n);
  }

  // ---------- player ----------
  const player = opts.player; // { root, body }
  root.add(player.root);
  let facingAngle = Math.PI, landSquash = 0, deathAnim = null, bumpT = 0, bumpDir = null;
  const FACING = { up: Math.PI, down: 0, left: -Math.PI / 2, right: Math.PI / 2 };

  // ---------- effects ----------
  const fx = [];
  const fxGeo = new THREE.BoxGeometry(0.11, 0.11, 0.11);
  const fxMats = {};
  const fxMat = (hex) => fxMats[hex] || (fxMats[hex] = new THREE.MeshLambertMaterial({ color: hex }));
  function burst(x, y, z, hex, count, speed = 1.6, up = 1.8, life = 0.45, size = 1) {
    for (let k = 0; k < count; k++) {
      const p = new THREE.Mesh(fxGeo, fxMat(hex));
      p.scale.setScalar(size * (0.7 + Math.random() * 0.6));
      p.position.set(x, y, z);
      const a = Math.random() * Math.PI * 2;
      root.add(p);
      fx.push({ p, vx: Math.cos(a) * speed * (0.4 + Math.random()), vz: Math.sin(a) * speed * (0.4 + Math.random()), vy: up * (0.6 + Math.random() * 0.6), life, t: 0 });
    }
  }
  const prints = [];
  const printGeo = new THREE.BoxGeometry(0.1, 0.01, 0.14);
  const printMat = new THREE.MeshBasicMaterial({ color: '#B8C7DA', transparent: true, opacity: 0.55 });
  function footprint(x, z) {
    const p = new THREE.Mesh(printGeo, printMat.clone());
    p.position.set(x + (prints.length % 2 ? 0.08 : -0.08), 0.005, z + 0.1);
    root.add(p); prints.push({ p, t: 0 });
    if (prints.length > 40) { const o = prints.shift(); root.remove(o.p); }
  }

  // lammergeier (swoop on death by vulture, and a warning shadow)
  const bird = makePropMesh('lammergeier') || new THREE.Group();
  const birdHolder = new THREE.Group(); birdHolder.add(bird); birdHolder.visible = false; root.add(birdHolder);
  let birdAnim = null;

  // headlamp for night
  const headlamp = new THREE.SpotLight('#FFF3D6', 0, 7, 0.6, 0.6, 1.2);
  headlamp.position.set(0, 1.2, 0); player.root.add(headlamp); player.root.add(headlamp.target); headlamp.target.position.set(0, 0, -3);

  // ---------- events from sim ----------
  function onEvents(events) {
    const s = sim.state;
    for (const e of events) {
      if (e.type === 'land') {
        landSquash = 1;
        const z = -e.lane;
        const lane = world.getLane(e.lane);
        if (!e.riding) burst(e.x, 0.05, z, lane.ground === 'moraine' || lane.ground === 'scree' ? '#C9C1B4' : '#FFFFFF', reduced ? 2 : 5, 1.1, 1.2, 0.35, 0.8);
        if (['snow', 'ice', 'blueice'].includes(lane.ground) && !e.riding && !isPlatformLane(lane.type)) footprint(e.x, z);
      }
      if (e.type === 'bump') { bumpT = 0.12; bumpDir = e.dir; }
      if (e.type === 'pickup') {
        const v = laneViews.get(e.lane); const mesh = v && v.pickups.get(e.x);
        if (mesh) { mesh.visible = false; }
        const col = e.kind === 'token_flag' ? '#F2C872' : e.kind === 'tea_thermos' ? '#C84664' : '#9AA7B6';
        burst(e.x, 0.5, -e.lane, col, 8, 1.4, 2.4, 0.5, 0.9);
      }
      if (e.type === 'shield') burst(s.x, 0.6, -s.lane, '#C84664', 12, 2, 2.5, 0.6);
      if (e.type === 'death' && e.cause !== 'gate' && e.cause !== 'summit') startDeath(e.cause);
      if (e.type === 'summit') { for (let k = 0; k < 6; k++) setTimeout(() => burst(s.x + (Math.random() - 0.5) * 3, 1.2, -s.lane - Math.random() * 2, PALETTE.prayerFlags[k % 5], 14, 2.6, 4, 1.2, 1.4), k * 250); }
    }
  }

  function startDeath(cause) {
    const s = sim.state;
    deathAnim = { cause, t: 0 };
    shake(cause === 'serac' ? 0.35 : 0.18);
    if (cause.startsWith('hit') || cause === 'serac') burst(s.x, 0.4, -s.lane, '#FFFFFF', reduced ? 4 : 14, 2.4, 2.6, 0.6, 1.2);
    if (cause === 'stream') burst(s.x, 0.0, -s.lane, '#9CC6E4', 14, 1.6, 3.2, 0.7, 1.0);
    if (cause === 'vulture') { birdAnim = { t: 0, x: s.x, z: -s.lane }; birdHolder.visible = true; }
  }

  // ---------- camera shake ----------
  let shakeAmt = 0;
  function shake(a) { if (!reduced) shakeAmt = Math.max(shakeAmt, a); }

  // ---------- sky / palette (sky band + fog + light mood handled by callbacks) ----------
  let skyKey = null;
  function setSky(key) { if (key === skyKey) return; skyKey = key; opts.onSky?.(key); }

  // ---------- per-frame update ----------
  function update(dt, t) {
    const s = sim.state;
    const k = s.hop >= 0 ? Math.min(1, s.hop) : 1;
    const laneF = s.hop >= 0 ? s.fromLane + (s.toLane - s.fromLane) * k : s.lane;

    // stream lanes in/out of range
    const center = Math.round(laneF);
    for (let n = center - BEHIND; n <= center + AHEAD; n++) if (!laneViews.has(n)) buildLane(n);
    for (const v of [...laneViews.values()]) if (v.n < center - BEHIND - 1 || v.n > center + AHEAD + 1) disposeLane(v);

    // movers + lane extras
    for (const v of laneViews.values()) {
      const lane = v.lane;
      for (const mv of v.movers) {
        const mx = moverX(lane, mv.m, t);
        const cx = mx - lane.dir * mv.m.len / 2;
        mv.holder.position.x = cx;
        const visible = Math.abs(cx) < DECO + 3;
        mv.holder.visible = visible;
        if (FACES_PLUS_X.has(mv.m.kind)) { mv.mesh.position.y = Math.abs(Math.sin(t * 7 * lane.speed + mv.phase)) * 0.05; mv.mesh.rotation.z = Math.sin(t * 7 * lane.speed + mv.phase) * 0.04; }
        if (mv.m.kind === 'ice_floe') mv.mesh.position.y = Math.sin(t * 2 + mv.phase) * 0.02;
      }
      if (lane.type === 'serac') {
        const st = seracState(lane, t);
        for (const f of v.extras.flags) { f.material.color.set(st.warning || st.sweeping ? '#D4574E' : '#F4F1EA'); f.rotation.y = st.warning ? Math.sin(t * 30) * 0.5 : 0; }
        const av = v.extras.avalanche;
        av.visible = st.sweeping; if (st.sweeping) { av.position.x = st.x; av.rotation.z = Math.sin(t * 20) * 0.05; }
        if (st.warning && Math.abs(v.n - laneF) < 3) shake(0.04);
      }
      if (lane.type === 'wind') {
        const w = windState(lane, t);
        for (const [i, st] of v.extras.streaks.entries()) {
          const on = w.warning ? 0.35 : w.blowing ? 0.85 : 0;
          st.material.opacity += (on - st.material.opacity) * 0.2;
          st.position.x += w.dir * dt * (w.blowing ? 14 : 5) * (0.7 + (i % 3) * 0.2);
          if (st.position.x > 9) st.position.x = -9; if (st.position.x < -9) st.position.x = 9;
        }
      }
      if (v.extras.shine) v.extras.shine.position.x = Math.sin(t * 0.8 + v.n) * 0.6;
      if (v.extras.flagString) v.extras.flagString.children.forEach((f, i) => { if (i > 0 && f.geometry?.type === 'BoxGeometry') f.rotation.x = Math.sin(t * 3 + i * 0.7) * 0.35; });
      if (v.extras.dog) { v.extras.dog.rotation.y = -Math.PI / 2 + Math.sin(t * 0.7) * 0.3; }
      for (const [, pk] of v.pickups) { if (pk.visible) { pk.rotation.y = t * 2.2; pk.position.y = 0.14 + Math.sin(t * 3 + v.n) * 0.05; } }
    }

    // player transform
    const pr = player.root;
    pr.position.x = s.x;
    pr.position.z = -laneF;
    let y = 0, sy = 1;
    if (s.hop >= 0) { y = Math.sin(k * Math.PI) * 0.42; sy = 1 + Math.sin(k * Math.PI) * 0.14; }
    if (landSquash > 0) { sy *= 1 - landSquash * 0.16; landSquash = Math.max(0, landSquash - dt / 0.09); }
    if (s.riding) y += 0.06;
    if (bumpT > 0) { bumpT -= dt; const d = Math.sin((bumpT / 0.12) * Math.PI) * 0.12; const dir = { up: [0, -1], down: [0, 1], left: [-1, 0], right: [1, 0] }[bumpDir] || [0, 0]; pr.position.x += dir[0] * d; pr.position.z += dir[1] * d; }
    const target = FACING[s.facing] ?? Math.PI;
    let diff = target - facingAngle; diff = Math.atan2(Math.sin(diff), Math.cos(diff));
    facingAngle += diff * Math.min(1, dt * 28);
    pr.rotation.set(0, facingAngle, 0);
    player.body.position.y = y;
    const xz = 1 / Math.sqrt(sy);
    player.body.scale.set(xz, sy, xz);

    if (deathAnim) {
      deathAnim.t += dt;
      const d = deathAnim, tt = d.t;
      if (d.cause.startsWith('hit') || d.cause === 'serac') { player.body.scale.set(1.25, Math.max(0.12, 1 - tt * 8), 1.25); pr.rotation.z = 0; }
      else if (d.cause === 'crevasse' || d.cause === 'stream') { player.body.position.y = -tt * tt * 9; pr.rotation.z = tt * 2; }
      else if (d.cause === 'swept' || d.cause === 'wind') { player.body.position.y = -tt * tt * 6; pr.position.x += Math.sign(s.x) * tt * 2; }
    }
    if (birdAnim) {
      birdAnim.t += dt; const tt = birdAnim.t;
      const sx = birdAnim.x - 6 + tt * 9, sy2 = Math.max(0.9, 4 - tt * 6) + (tt > 0.65 ? (tt - 0.65) * 7 : 0);
      birdHolder.position.set(sx, sy2, birdAnim.z - 2 + Math.min(tt, 0.65) * 3);
      birdHolder.rotation.z = Math.sin(tt * 18) * 0.08;
      if (tt > 0.62) { pr.position.set(sx, sy2 - 0.9, birdHolder.position.z); }
      if (tt > 2.5) { birdAnim = null; birdHolder.visible = false; }
    }

    // fx
    for (let i = fx.length - 1; i >= 0; i--) {
      const f = fx[i]; f.t += dt;
      f.vy -= 9 * dt; f.p.position.x += f.vx * dt; f.p.position.y = Math.max(0.03, f.p.position.y + f.vy * dt); f.p.position.z += f.vz * dt;
      const life = 1 - f.t / f.life; f.p.scale.multiplyScalar(life > 0 ? 0.985 : 0);
      if (f.t >= f.life) { root.remove(f.p); fx.splice(i, 1); }
    }
    for (const fp of prints) { fp.t += dt; fp.p.material.opacity = Math.max(0, 0.55 - fp.t * 0.05); }

    // sky + night headlamp
    const lane = world.getLane(Math.max(0, Math.round(laneF)));
    setSky(lane.sky);
    headlamp.intensity = lane.sky === 'night' ? 30 : 0;

    // camera shake offset (returned to caller)
    const off = shakeAmt > 0.001 ? { x: (Math.random() - 0.5) * shakeAmt, z: (Math.random() - 0.5) * shakeAmt } : { x: 0, z: 0 };
    shakeAmt *= Math.pow(0.002, dt);
    return { laneF, x: s.x, shake: off };
  }

  function reset() {
    for (const v of [...laneViews.values()]) disposeLane(v);
    deathAnim = null; birdAnim = null; birdHolder.visible = false; landSquash = 0; facingAngle = Math.PI;
    for (const f of fx) root.remove(f.p); fx.length = 0;
    for (const p of prints) root.remove(p.p); prints.length = 0;
    player.root.rotation.set(0, Math.PI, 0); player.body.position.set(0, 0, 0); player.body.scale.set(1, 1, 1);
  }

  return { update, onEvents, reset, setWorld(w, si) { world = w; sim = si; }, laneViews, shake };
}
