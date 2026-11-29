// Sky band behind the world: gradient, faceted Everest massif (bot-card style), stars at night,
// summit plume. The world fades into horizon mist at the top so the mountain sits above the trail.
const SKY = {
  day:     { top: '#89BCE8', mid: '#CBE0F5', hor: '#F7DEE6', snow: '#FFFBF5', snowB: '#DFEAF5', rock: '#87A1C1', shadow: '#557199', far: '#9EB9D6' },
  dawn:    { top: '#6D9FD3', mid: '#D8C7DE', hor: '#FAE4DE', snow: '#FFF9F2', snowB: '#D9E2F0', rock: '#7487AC', shadow: '#455B84', far: '#89A1C2' },
  late:    { top: '#6D9FD3', mid: '#D8C7DE', hor: '#FAE4DE', snow: '#FFF9F2', snowB: '#D9E2F0', rock: '#7487AC', shadow: '#455B84', far: '#89A1C2' },
  dusk:    { top: '#39578B', mid: '#8883B0', hor: '#EDC8D5', snow: '#FCEFE9', snowB: '#C7CDE1', rock: '#5E6690', shadow: '#2E3D67', far: '#526492' },
  night:   { top: '#0D1933', mid: '#1C3159', hor: '#484C78', snow: '#E3ECF8', snowB: '#8BA0C4', rock: '#2B3E66', shadow: '#142343', far: '#172747' },
  sunrise: { top: '#39578B', mid: '#C9A9C9', hor: '#FAD7C4', snow: '#FFF3EC', snowB: '#E9C9CF', rock: '#7A6E96', shadow: '#3E3F6E', far: '#6E6A93' },
  glacier: { top: '#5AA2D8', mid: '#A8D8F0', hor: '#E2F3FB', snow: '#F7FCFF', snowB: '#C7E5F5', rock: '#5E8AB5', shadow: '#3B6390', far: '#85B6D9' },
  ridge:   { top: '#4A5B82', mid: '#9299B5', hor: '#E6D6DE', snow: '#F4F3F8', snowB: '#B8BFD4', rock: '#4B526E', shadow: '#2B324C', far: '#6B7391' },
  golden:  { top: '#5D87C2', mid: '#D4B6CE', hor: '#FCE2CC', snow: '#FFF9F0', snowB: '#E8D4CC', rock: '#8C7A8E', shadow: '#544B6E', far: '#A996A8' },
  k2_day:  { top: '#4E7BB5', mid: '#9AC0E5', hor: '#E7E4F2', snow: '#F8FBFF', snowB: '#CBDCEF', rock: '#4E5B78', shadow: '#2B3A5C', far: '#7C93B8' },
  k2_dusk: { top: '#263864', mid: '#6E6698', hor: '#DFB6C9', snow: '#F5ECF2', snowB: '#B2B5D1', rock: '#3B4263', shadow: '#1B2444', far: '#4C537D' },
  // Theme override palettes
  after_dark: { top: '#070E1F', mid: '#122245', hor: '#273963', snow: '#CFDDF5', snowB: '#738BB8', rock: '#223359', shadow: '#0E1A36', far: '#142345' },
  alpenglow:  { top: '#3B3063', mid: '#A85C7E', hor: '#F5B59B', snow: '#FFF0E6', snowB: '#E6B9BF', rock: '#6B4E75', shadow: '#35264F', far: '#7D577E' },
  aurora:     { top: '#061424', mid: '#10354A', hor: '#1F4B62', snow: '#D5F2EC', snowB: '#6DA8B0', rock: '#1D4257', shadow: '#0C2133', far: '#143347' },
};
export const SKY_COLORS = SKY;

// K2 (Chogori) from Godwin-Austen glacier: steep unmistakable triangular granite pyramid + Abruzzi Spur (right) + Shoulder.
function k2MassifSVG(c) {
  return `<svg viewBox="0 0 400 220" preserveAspectRatio="xMidYMax slice" xmlns="http://www.w3.org/2000/svg">
  <defs><linearGradient id="mistk2" x1="0" y1="0" x2="0" y2="1"><stop offset="0.55" stop-color="${c.hor}" stop-opacity="0"/><stop offset="1" stop-color="${c.hor}" stop-opacity="1"/></linearGradient></defs>
  <polygon points="0,175 45,126 92,152 130,130 155,165 0,220" fill="${c.far}" opacity=".85"/>
  <polygon points="270,155 318,108 355,134 400,114 400,220 250,220" fill="${c.far}" opacity=".85"/>
  <!-- K2 steep pyramid -->
  <polygon points="96,192 172,78 202,22 240,86 308,188 200,220" fill="${c.snow}"/>
  <!-- Dark granite East/SE face & Black Pyramid -->
  <polygon points="202,22 240,86 286,154 308,188 232,168 214,96" fill="${c.shadow}"/>
  <polygon points="202,22 222,74 236,126 206,154 188,108" fill="${c.rock}" opacity=".78"/>
  <!-- Abruzzi Spur rib -->
  <polygon points="236,102 276,138 318,194 264,194" fill="${c.rock}" opacity=".6"/>
  <!-- West snow shoulder -->
  <polygon points="116,184 166,108 188,128 156,190" fill="${c.snowB}"/>
  <!-- High summit spindrift -->
  <path d="M202,22 C226,18 258,16 296,24 C264,29 236,30 205,29 Z" fill="#FFFFFF" opacity=".6"/>
  <rect x="0" y="0" width="400" height="220" fill="url(#mistk2)"/>
</svg>`;
}

// Everest from the Khumbu side: Nuptse ridge (left), Everest pyramid with SW face, Lhotse (right).
function massifSVG(c) {
  return `<svg viewBox="0 0 400 220" preserveAspectRatio="xMidYMax slice" xmlns="http://www.w3.org/2000/svg">
  <defs><linearGradient id="mist" x1="0" y1="0" x2="0" y2="1"><stop offset="0.55" stop-color="${c.hor}" stop-opacity="0"/><stop offset="1" stop-color="${c.hor}" stop-opacity="1"/></linearGradient></defs>
  <polygon points="0,170 40,132 78,150 120,118 150,140 170,130 190,150 0,220" fill="${c.far}" opacity=".8"/>
  <polygon points="260,150 300,112 330,130 360,104 400,128 400,220 240,220" fill="${c.far}" opacity=".8"/>
  <!-- Lhotse -->
  <polygon points="250,160 300,72 322,96 350,140 380,170 250,200" fill="${c.snowB}"/>
  <polygon points="300,72 322,96 350,140 316,130" fill="${c.shadow}" opacity=".85"/>
  <!-- Everest -->
  <polygon points="140,170 214,34 300,160 260,190 150,200" fill="${c.snow}"/>
  <polygon points="214,34 240,80 262,120 300,160 268,150 244,104" fill="${c.shadow}"/>
  <polygon points="214,34 228,58 222,92 206,120 198,96" fill="${c.rock}" opacity=".55"/>
  <polygon points="170,150 196,112 206,130 186,160" fill="${c.snowB}"/>
  <!-- summit plume -->
  <path d="M214,34 C236,30 262,26 300,30 C268,36 244,38 216,40 Z" fill="#FFFFFF" opacity=".55"/>
  <!-- Nuptse ridge in front -->
  <polygon points="40,190 92,128 120,146 150,122 182,152 212,150 240,176 200,220 30,220" fill="${c.snow}"/>
  <polygon points="92,128 120,146 150,122 140,150 110,160" fill="${c.snowB}"/>
  <polygon points="150,122 182,152 212,150 180,170" fill="${c.rock}" opacity=".7"/>
  <rect x="0" y="0" width="400" height="220" fill="url(#mist)"/>
</svg>`;
}

export function createSky() {
  const layer = document.createElement('div');
  layer.id = 'sky';
  layer.innerHTML = `<div class="sky-grad"></div><div class="aurora"></div><div class="stars"></div><div class="massif"></div>`;
  document.body.prepend(layer);
  const grad = layer.querySelector('.sky-grad');
  const aurora = layer.querySelector('.aurora');
  const massif = layer.querySelector('.massif');
  const stars = layer.querySelector('.stars');
  // procedural stars
  let starHtml = '';
  for (let i = 0; i < 85; i++) starHtml += `<i style="left:${(i * 53.7) % 100}%;top:${(i * 29.3) % 34}%;opacity:${0.45 + (i % 5) / 8}"></i>`;
  stars.innerHTML = starHtml;
  let key = null, mountain = 'everest', theme = 'alpine';
  function resolvePalette(k) {
    if (theme === 'after_dark') return SKY.after_dark;
    if (theme === 'aurora') return SKY.aurora;
    if (theme === 'alpenglow') return k === 'night' ? SKY.dusk : SKY.alpenglow;
    return SKY[k] || SKY.day;
  }
  function set(k, force = false) {
    if (!force && k === key) return; key = k;
    const c = resolvePalette(k);
    grad.style.background = `linear-gradient(180deg, ${c.top} 0%, ${c.mid} 14%, ${c.hor} 26%, ${c.hor} 100%)`;
    massif.innerHTML = mountain === 'k2' ? k2MassifSVG(c) : massifSVG(c);
    const showStars = theme === 'after_dark' || theme === 'aurora' || k === 'night';
    stars.style.opacity = showStars ? 1 : (theme === 'alpenglow' || k === 'dusk' || k === 'k2_dusk') ? 0.45 : 0;
    aurora.classList.toggle('on', theme === 'aurora');
    document.body.style.background = c.hor;
  }
  function setMountain(m) {
    if (m === mountain) return;
    mountain = m;
    if (key) set(key, true);
  }
  function setTheme(t) {
    if (t === theme) return;
    theme = t || 'alpine';
    if (key) set(key, true);
  }
  let lastP = -1;
  function progress(p) {
    if (Math.abs(p - lastP) < 0.002) return; lastP = p;
    // the massif grows and sinks a little as you climb (you are getting closer / higher)
    const s = 1 + p * 0.55;
    massif.style.transform = `translateX(-50%) scale(${s.toFixed(3)})`;
  }
  return { set, setMountain, setTheme, progress, colors: (k) => resolvePalette(k) };
}
