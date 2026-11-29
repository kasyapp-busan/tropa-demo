// Sky band behind the world: gradient, faceted Everest massif (bot-card style), stars at night,
// summit plume. The world fades into horizon mist at the top so the mountain sits above the trail.
const SKY = {
  day:     { top: '#89BCE8', mid: '#CBE0F5', hor: '#F7DEE6', snow: '#FFFBF5', snowB: '#DFEAF5', rock: '#87A1C1', shadow: '#557199', far: '#9EB9D6' },
  dawn:    { top: '#6D9FD3', mid: '#D8C7DE', hor: '#FAE4DE', snow: '#FFF9F2', snowB: '#D9E2F0', rock: '#7487AC', shadow: '#455B84', far: '#89A1C2' },
  late:    { top: '#6D9FD3', mid: '#D8C7DE', hor: '#FAE4DE', snow: '#FFF9F2', snowB: '#D9E2F0', rock: '#7487AC', shadow: '#455B84', far: '#89A1C2' },
  dusk:    { top: '#39578B', mid: '#8883B0', hor: '#EDC8D5', snow: '#FCEFE9', snowB: '#C7CDE1', rock: '#5E6690', shadow: '#2E3D67', far: '#526492' },
  night:   { top: '#0D1933', mid: '#1C3159', hor: '#484C78', snow: '#E3ECF8', snowB: '#8BA0C4', rock: '#2B3E66', shadow: '#142343', far: '#172747' },
  sunrise: { top: '#39578B', mid: '#C9A9C9', hor: '#FAD7C4', snow: '#FFF3EC', snowB: '#E9C9CF', rock: '#7A6E96', shadow: '#3E3F6E', far: '#6E6A93' },
};
export const SKY_COLORS = SKY;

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
  layer.innerHTML = `<div class="sky-grad"></div><div class="stars"></div><div class="massif"></div>`;
  document.body.prepend(layer);
  const grad = layer.querySelector('.sky-grad');
  const massif = layer.querySelector('.massif');
  const stars = layer.querySelector('.stars');
  // procedural stars
  let starHtml = '';
  for (let i = 0; i < 60; i++) starHtml += `<i style="left:${(i * 53.7) % 100}%;top:${(i * 29.3) % 30}%;opacity:${0.4 + (i % 5) / 8}"></i>`;
  stars.innerHTML = starHtml;
  let key = null;
  function set(k) {
    if (k === key) return; key = k;
    const c = SKY[k] || SKY.day;
    grad.style.background = `linear-gradient(180deg, ${c.top} 0%, ${c.mid} 14%, ${c.hor} 26%, ${c.hor} 100%)`;
    massif.innerHTML = massifSVG(c);
    stars.style.opacity = k === 'night' ? 1 : k === 'dusk' ? 0.35 : 0;
    document.body.style.background = c.hor;
  }
  let lastP = -1;
  function progress(p) {
    if (Math.abs(p - lastP) < 0.002) return; lastP = p;
    // the massif grows and sinks a little as you climb (you are getting closer / higher)
    const s = 1 + p * 0.55;
    massif.style.transform = `translateX(-50%) scale(${s.toFixed(3)})`;
  }
  return { set, progress, colors: (k) => SKY[k] || SKY.day };
}
