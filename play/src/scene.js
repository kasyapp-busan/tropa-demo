// Renderer, oblique orthographic camera, bot-card lighting and fog.
import * as THREE from '../vendor/three.module.min.js';
import { PALETTE } from './palette.js';

export const CAMERA = {
  // Offset from the follow target (world units = lane cells). Camera sits behind-right and above,
  // so forward (−z) runs up the screen and lanes read as near-horizontal bands.
  offset: new THREE.Vector3(1.8, 8.4, 9.0),
  viewWidth: 6.6,      // cells visible across a portrait phone
  minViewHeight: 11.0, // keep enough look-ahead on short screens
};

export function createScene(canvas) {
  // MSAA everywhere: on Apple's tile-based GPUs (iPhone/iPad) 4× MSAA is nearly free and keeps voxel edges,
  // ropes and ladder rungs smooth instead of stair-stepped. Native density up to 2×.
  const dpr = window.devicePixelRatio || 1;
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true, powerPreference: 'high-performance' });
  renderer.setPixelRatio(Math.min(dpr, 2));
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFShadowMap;
  renderer.setClearColor(0x000000, 0); // CSS gradient sky shows through

  const scene = new THREE.Scene();
  scene.fog = new THREE.Fog(new THREE.Color(PALETTE.day.skyHorizon), 15.0, 17.9);

  const camera = new THREE.OrthographicCamera(-5, 5, 5, -5, 0.1, 120);

  // Light: neutral-warm ambient + key light from the upper left (ART-BIBLE §3)
  const ambient = new THREE.HemisphereLight(0xF6F1F0, 0xC5D5E8, 2.1);
  scene.add(ambient);
  const sun = new THREE.DirectionalLight(0xFFFDFB, 2.4);
  sun.castShadow = true;
  // big screens (iPad, desktop) show cells ~1.5× larger: a 2048 shadow map keeps shadow edges crisp there
  const bigScreen = Math.min(window.screen?.width || 0, window.screen?.height || 0) >= 700;
  sun.shadow.mapSize.set(bigScreen ? 2048 : 1024, bigScreen ? 2048 : 1024);
  const sc = sun.shadow.camera;
  sc.left = -11; sc.right = 11; sc.top = 11; sc.bottom = -11; sc.near = 1; sc.far = 60;
  sun.shadow.bias = -0.0008;
  sun.shadow.normalBias = 0.02;
  
  scene.add(sun, sun.target);

  let zoom = 1, baseHalfW = CAMERA.viewWidth / 2;
  function resize() {
    const w = window.innerWidth, h = window.innerHeight;
    renderer.setSize(w, h, false);
    const aspect = w / h;
    let viewW = CAMERA.viewWidth;
    let viewH = viewW / aspect;
    if (viewH < CAMERA.minViewHeight) { viewH = CAMERA.minViewHeight; viewW = viewH * aspect; }
    baseHalfW = viewW / 2;
    // shadow frustum covers the whole visible area (wide iPad landscape sees ~16 cells across)
    const ext = Math.max(11, baseHalfW + 4);
    if (sc.right !== ext) { sc.left = -ext; sc.right = ext; sc.top = ext; sc.bottom = -ext; sc.updateProjectionMatrix(); }
    viewW /= zoom; viewH /= zoom;
    camera.left = -viewW / 2; camera.right = viewW / 2;
    camera.top = viewH / 2; camera.bottom = -viewH / 2;
    camera.updateProjectionMatrix();
  }
  resize();
  window.addEventListener('resize', resize);

  const target = new THREE.Vector3();
  function follow(x, z, lerp = 1) {
    // Track the player loosely sideways, firmly forwards (look-ahead up the screen)
    target.x += (x * 0.55 - target.x) * lerp;
    target.z += (z - 1.6 - target.z) * lerp;
    camera.position.set(target.x + CAMERA.offset.x, CAMERA.offset.y, target.z + CAMERA.offset.z);
    camera.lookAt(target.x, 0, target.z);
    sun.position.set(target.x - 7, 14, target.z + 5);
    sun.target.position.set(target.x, 0, target.z);
  }
  follow(0, 0, 1);

  // Light moods per time of day (keeps hazards readable even at night)
  const MOODS = {
    day:     { amb: 2.1, sky: 0xF6F1F0, gnd: 0xC5D5E8, sun: 2.4, sunC: 0xFFFDFB },
    dawn:    { amb: 1.9, sky: 0xF7E6EC, gnd: 0xB9C6E0, sun: 2.0, sunC: 0xFFE3D6 },
    late:    { amb: 1.9, sky: 0xF7EEE6, gnd: 0xC2CBE0, sun: 2.1, sunC: 0xFFEBD8 },
    dusk:    { amb: 1.6, sky: 0xE7D3E3, gnd: 0x8E97C0, sun: 1.5, sunC: 0xF7C9C8 },
    night:   { amb: 1.15, sky: 0x9FB2DD, gnd: 0x3B4A78, sun: 0.65, sunC: 0xB8C8F0 },
    sunrise: { amb: 1.9, sky: 0xFBE3DA, gnd: 0xB8B4D6, sun: 2.3, sunC: 0xFFD7B8 },
  };
  function mood(key, horizonHex) {
    const m = MOODS[key] || MOODS.day;
    ambient.intensity = m.amb; ambient.color.setHex(m.sky); ambient.groundColor.setHex(m.gnd);
    sun.intensity = m.sun; sun.color.setHex(m.sunC);
    if (horizonHex) scene.fog.color.set(horizonHex);
  }

  function setZoom(z) { if (Math.abs(z - zoom) < 0.001) return; zoom = z; resize(); }
  // half-width (cells) of the world that can ever be on screen at play zoom: camera half-width + sideways follow + tilt margin
  const worldSpan = () => baseHalfW + 2.2 + 2.5;
  return { renderer, scene, camera, sun, follow, resize, mood, setZoom, worldSpan, get zoom() { return zoom; } };
}
