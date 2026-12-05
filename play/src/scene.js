// Renderer, oblique orthographic camera, bot-card lighting and fog.
import * as THREE from '../vendor/three.module.min.js';
import { PALETTE } from './palette.js';

export const CAMERA = {
  // Offset from the follow target (world units = lane cells). Camera sits behind-right and above,
  // so forward (−z) runs up the screen and lanes read as near-horizontal bands.
  offset: new THREE.Vector3(1.8, 8.4, 9.0),
  viewWidth: 6.6,       // cells visible across a portrait phone
  minViewHeight: 11.4,  // portrait / tablet floor
  desktopViewHeight: 12.6, // taller look-ahead on MacBook / desktop widescreen
};

export function createScene(canvas) {
  // MSAA everywhere: on Apple Silicon / iPad tile GPUs 4× MSAA is fast and keeps voxel edges crisp.
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true, powerPreference: 'high-performance' });
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFShadowMap;
  renderer.setClearColor(0x000000, 0); // CSS gradient sky shows through

  const scene = new THREE.Scene();
  scene.fog = new THREE.Fog(new THREE.Color(PALETTE.day.skyHorizon), 22.0, 28.5);

  const camera = new THREE.OrthographicCamera(-5, 5, 5, -5, 0.1, 140);

  // Light: neutral-warm ambient + key light from the upper left (ART-BIBLE §3)
  const ambient = new THREE.HemisphereLight(0xF6F1F0, 0xC5D5E8, 2.1);
  scene.add(ambient);
  const sun = new THREE.DirectionalLight(0xFFFDFB, 2.4);
  sun.castShadow = true;
  // big screens (MacBook, iPad) show cells larger: a 2048 shadow map keeps shadow edges crisp there
  const bigScreen = Math.min(window.screen?.width || 0, window.screen?.height || 0) >= 700;
  sun.shadow.mapSize.set(bigScreen ? 2048 : 1024, bigScreen ? 2048 : 1024);
  const sc = sun.shadow.camera;
  sc.left = -13; sc.right = 13; sc.top = 15; sc.bottom = -13; sc.near = 1; sc.far = 70;
  sun.shadow.bias = -0.0008;
  sun.shadow.normalBias = 0.02;

  scene.add(sun, sun.target);

  // Aurora theme: a second, coloured light falling from the sky up the trail. Added to the scene only while aurora is on,
  // so other themes compile and shade a single directional light.
  const auroraLight = new THREE.DirectionalLight(0x8C7CF6, 0);
  let auroraOn = false;

  let zoom = 1, baseHalfW = CAMERA.viewWidth / 2, baseViewH = CAMERA.minViewHeight, isWide = false;
  function resize() {
    const w = window.innerWidth, h = window.innerHeight;
    // Cap effective pixel budget on huge Retina/4K displays so 60/120fps stays rock-solid with MSAA
    const dpr = window.devicePixelRatio || 1;
    const budgetDpr = Math.sqrt(5200000 / Math.max(1, w * h));
    renderer.setPixelRatio(Math.max(1.25, Math.min(dpr, 2, budgetDpr)));
    renderer.setSize(w, h, false);
    const aspect = w / h;
    isWide = aspect >= 1.2 && w >= 760;
    let viewW = CAMERA.viewWidth;
    let viewH = viewW / aspect;
    const minH = isWide ? CAMERA.desktopViewHeight : CAMERA.minViewHeight;
    if (viewH < minH) { viewH = minH; viewW = viewH * aspect; }
    baseHalfW = viewW / 2;
    baseViewH = viewH;
    // shadow frustum covers the whole visible area including extra ahead lanes on MacBook
    const extX = Math.max(12, baseHalfW + 4);
    const extY = Math.max(14, viewH * 1.15);
    if (sc.right !== extX || sc.top !== extY) {
      sc.left = -extX; sc.right = extX; sc.top = extY; sc.bottom = -extY;
      sc.updateProjectionMatrix();
    }
    viewW /= zoom; viewH /= zoom;
    camera.left = -viewW / 2; camera.right = viewW / 2;
    camera.top = viewH / 2; camera.bottom = -viewH / 2;
    camera.updateProjectionMatrix();
  }
  resize();
  window.addEventListener('resize', resize);

  const target = new THREE.Vector3();
  function follow(x, z, lerp = 1) {
    // Track the player loosely sideways, firmly forwards (more look-ahead on MacBook/desktop)
    const lead = isWide ? 2.5 : 1.9;
    target.x += (x * 0.55 - target.x) * lerp;
    target.z += (z - lead - target.z) * lerp;
    camera.position.set(target.x + CAMERA.offset.x, CAMERA.offset.y, target.z + CAMERA.offset.z);
    camera.lookAt(target.x, 0, target.z);
    sun.position.set(target.x - 7, 15, target.z + 5);
    sun.target.position.set(target.x, 0, target.z - 2);
    if (auroraOn) {
      auroraLight.position.set(target.x + 2, 14, target.z - 8);
      auroraLight.target.position.set(target.x, 0, target.z);
      animateAurora(performance.now() / 1000);
    }
  }
  follow(0, 0, 1);

  // Light moods per time of day (crisp Himalayan blue shadows against warm sunlit snow)
  const MOODS = {
    day:     { amb: 2.08, sky: 0xFFF7F2, gnd: 0xA8C3E2, sun: 2.48, sunC: 0xFFFDF8 },
    dawn:    { amb: 1.9, sky: 0xF7E6EC, gnd: 0xA9BCE0, sun: 2.08, sunC: 0xFFE3D6 },
    late:    { amb: 1.9, sky: 0xF7EEE6, gnd: 0xB2C2DE, sun: 2.18, sunC: 0xFFEBD8 },
    dusk:    { amb: 1.6, sky: 0xE7D3E3, gnd: 0x8290BE, sun: 1.55, sunC: 0xF7C9C8 },
    night:   { amb: 1.15, sky: 0x9FB2DD, gnd: 0x354676, sun: 0.68, sunC: 0xB8C8F0 },
    sunrise: { amb: 1.95, sky: 0xFCE0D2, gnd: 0xB0ACD6, sun: 2.4, sunC: 0xFFD2AD },
    glacier: { amb: 2.05, sky: 0xE8F5FD, gnd: 0x9BC6E6, sun: 2.35, sunC: 0xF2FAFF },
    ridge:   { amb: 1.75, sky: 0xE5DFEC, gnd: 0x8390AE, sun: 2.05, sunC: 0xFFE6CC },
    golden:  { amb: 2.05, sky: 0xFDE9D8, gnd: 0xC2B2C2, sun: 2.42, sunC: 0xFFD9B3 },
    k2_day:  { amb: 1.95, sky: 0xEBF2FB, gnd: 0x9BB7DB, sun: 2.35, sunC: 0xF5F8FF },
    k2_dusk: { amb: 1.5, sky: 0xD8CEE4, gnd: 0x727DAE, sun: 1.58, sunC: 0xF4C4D0 },
  };
  let activeTheme = 'alpine', lastMoodKey = 'day', moodTween = 0, moodReady = false;
  function mood(key, horizonHex) {
    lastMoodKey = key;
    let m = MOODS[key] || MOODS.day;
    if (activeTheme === 'after_dark') {
      m = key === 'night'
        ? { amb: 1.05, sky: 0x8CA6DB, gnd: 0x26355C, sun: 0.72, sunC: 0xAEC6F5 }
        : { amb: 1.28, sky: 0x99B2E3, gnd: 0x324472, sun: 1.05, sunC: 0xC2D7FF };
    } else if (activeTheme === 'aurora') {
      m = { amb: 0.95, sky: 0x6FE6C0, gnd: 0x1E2452, sun: 0.6, sunC: 0xC8D0FF };
    } else if (activeTheme === 'alpenglow') {
      m = key === 'night'
        ? { amb: 1.25, sky: 0xC79BB8, gnd: 0x3D355E, sun: 0.95, sunC: 0xF5B8A8 }
        : { amb: 1.95, sky: 0xFFE0D1, gnd: 0x8F7AA3, sun: 2.35, sunC: 0xFFC099 };
    }
    // light crossfade (~1.6 s) so a new biome or route washes in instead of snapping
    const from = { amb: ambient.intensity, sky: ambient.color.clone(), gnd: ambient.groundColor.clone(), sun: sun.intensity, sunC: sun.color.clone() };
    const to = { sky: new THREE.Color(m.sky), gnd: new THREE.Color(m.gnd), sunC: new THREE.Color(m.sunC) };
    const id = ++moodTween;
    const apply = (e) => {
      ambient.intensity = from.amb + (m.amb - from.amb) * e;
      ambient.color.copy(from.sky).lerp(to.sky, e); ambient.groundColor.copy(from.gnd).lerp(to.gnd, e);
      sun.intensity = from.sun + (m.sun - from.sun) * e; sun.color.copy(from.sunC).lerp(to.sunC, e);
    };
    if (!moodReady || typeof requestAnimationFrame !== 'function') { apply(1); moodReady = true; }
    else {
      const t0 = performance.now();
      const step = () => { if (id !== moodTween) return; const u = Math.min(1, (performance.now() - t0) / 1600); apply(u * u * (3 - 2 * u)); if (u < 1) requestAnimationFrame(step); };
      requestAnimationFrame(step);
    }
    if (horizonHex) scene.fog.color.set(horizonHex);
    const wantAurora = activeTheme === 'aurora';
    if (wantAurora !== auroraOn) {
      auroraOn = wantAurora;
      if (auroraOn) {
        scene.add(auroraLight, auroraLight.target);
        auroraLight.position.set(target.x + 2, 14, target.z - 8);
        auroraLight.target.position.set(target.x, 0, target.z);
        animateAurora(performance.now() / 1000);
      } else {
        scene.remove(auroraLight, auroraLight.target);
        auroraLight.intensity = 0;
      }
    }
  }
  function setTheme(theme, horizonHex) {
    activeTheme = theme || 'alpine';
    mood(lastMoodKey, horizonHex);
  }
  // Slow colour drift through the aurora's own palette: the sky-side ambient and the coloured light
  // sit half a cycle apart, so the snow always carries two hues that keep trading places.
  const AURORA = [0x5CE8B0, 0x4CCFE8, 0x8C7CF6, 0xE27CC6].map((h) => new THREE.Color(h));
  const _ca = new THREE.Color(), _cb = new THREE.Color();
  function auroraAt(phase, out) {
    const n = AURORA.length, p = ((phase % 1) + 1) % 1 * n, i = Math.floor(p), f = p - i;
    const s = f * f * (3 - 2 * f);
    return out.copy(AURORA[i]).lerp(AURORA[(i + 1) % n], s);
  }
  function animateAurora(t) {
    const phase = t / 30;
    ambient.color.copy(auroraAt(phase, _ca)).lerp(_cb.setHex(0xFFFFFF), 0.18);
    auroraLight.color.copy(auroraAt(phase + 0.5, _cb));
    auroraLight.intensity = 1.45 + 0.35 * Math.sin(t * 0.7) + 0.15 * Math.sin(t * 1.9);
  }

  function setZoom(z) { if (Math.abs(z - zoom) < 0.001) return; zoom = z; resize(); }
  // half-width (cells) of the world that can ever be on screen at play zoom: camera half-width + sideways follow + tilt margin
  const worldSpan = () => baseHalfW + 2.2 + 2.5;
  // how many rows ahead/behind to build so the upper horizon never cuts off on MacBook or mobile
  const lookAhead = () => Math.max(10, Math.ceil(baseViewH * 0.85) + (isWide ? 4 : 2));
  const fogRange = () => isWide ? [23.5, 30.5] : [19.0, 24.5];
  return { renderer, scene, camera, sun, follow, resize, mood, setTheme, setZoom, worldSpan, lookAhead, fogRange, get isWide() { return isWide; }, get zoom() { return zoom; } };
}
