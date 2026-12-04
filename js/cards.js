// 원카드 클래식 — 카드 그림 (SVG·CSS, 이미지 파일 없음)
import { parse, isNumber } from './engine.js';

const CNAME = { g: 'green', b: 'blue', y: 'yellow', r: 'red', w: 'wild' };
const V = (c, k) => `var(--${c}-${k})`;

// 접힌 면 표현용 클립 경로 (문서에 한 번만 넣는다)
export function installDefs() {
  if (document.getElementById('oc-defs')) return;
  const d = document.createElement('div');
  d.innerHTML = `<svg id="oc-defs" width="0" height="0" style="position:absolute" aria-hidden="true"><defs>
    <clipPath id="foldA" clipPathUnits="objectBoundingBox"><polygon points="0,0 1,0 1,.28 0,.56"/></clipPath>
    <clipPath id="foldB" clipPathUnits="objectBoundingBox"><polygon points="0,.62 1,.4 1,.52 0,.74"/></clipPath>
  </defs></svg>`;
  document.body.appendChild(d.firstElementChild);
}

function foldText(t, c, size = 108, y = 62) {
  const base = `x="50" y="${y}" text-anchor="middle" dominant-baseline="central" font-family="Black Han Sans" font-size="${size}" letter-spacing="-4"`;
  return `<text ${base} transform="translate(5,6)" fill="${V(c, 'dark')}" stroke="${V(c, 'dark')}" stroke-width="10" stroke-linejoin="round">${t}</text>
    <text ${base} fill="${V(c, 'main')}" stroke="#fff" stroke-width="7" stroke-linejoin="round" paint-order="stroke">${t}</text>
    <text ${base} fill="${V(c, 'light')}" clip-path="url(#foldA)" opacity=".85">${t}</text>
    <text ${base} fill="${V(c, 'dark')}" clip-path="url(#foldB)" opacity=".35">${t}</text>`;
}
const plane = c => `
  <path d="M78 34C70 14 52 6 38 8" fill="none" stroke="#fff" stroke-width="11" stroke-linecap="round"/>
  <path d="M78 34C70 14 52 6 38 8" fill="none" stroke="${V(c, 'main')}" stroke-width="6" stroke-linecap="round"/>
  <path d="M84 50C82 30 70 18 56 14" fill="none" stroke="#fff" stroke-width="7" stroke-linecap="round" opacity=".9"/>
  <path d="M84 50C82 30 70 18 56 14" fill="none" stroke="${V(c, 'light')}" stroke-width="3.5" stroke-linecap="round"/>
  <g transform="translate(4,5)"><polygon points="6,104 82,42 54,112" fill="${V(c, 'dark')}"/></g>
  <g stroke="#fff" stroke-width="4" stroke-linejoin="round">
    <polygon points="6,104 82,42 46,96" fill="${V(c, 'main')}"/>
    <polygon points="46,96 82,42 54,112" fill="${V(c, 'dark')}"/>
    <polygon points="6,104 46,96 34,110" fill="${V(c, 'light')}"/>
  </g>`;
const lock = c => `
  <path d="M33 56V38a17 17 0 0 1 34 0v18" fill="none" stroke="${V(c, 'dark')}" stroke-width="15" transform="translate(4,4)"/>
  <path d="M33 56V38a17 17 0 0 1 34 0v18" fill="none" stroke="#fff" stroke-width="15"/>
  <path d="M33 56V38a17 17 0 0 1 34 0v18" fill="none" stroke="${V(c, 'main')}" stroke-width="9"/>
  <rect x="20" y="52" width="66" height="58" rx="6" fill="${V(c, 'dark')}" transform="translate(4,5)"/>
  <rect x="20" y="52" width="66" height="58" rx="6" fill="${V(c, 'main')}" stroke="#fff" stroke-width="4"/>
  <polygon points="20,52 86,52 86,62 20,74" fill="${V(c, 'light')}" opacity=".8"/>
  <polygon points="66,52 86,52 86,110 72,110" fill="${V(c, 'dark')}" opacity=".35"/>
  <rect x="48" y="66" width="10" height="26" rx="3" fill="#fff"/><circle cx="53" cy="100" r="5.5" fill="#fff"/>`;
export function pinwheel(scale = 1, stroke = true) {
  const cols = ['red', 'yellow', 'green', 'blue'];
  const blade = (c, i) => `<g transform="rotate(${i * 90} 50 60)">
      <path d="M50 60V14Q80 12 86 40Z" fill="${V(c, 'main')}" ${stroke ? 'stroke="#fff" stroke-width="3" stroke-linejoin="round"' : ''}/>
      <path d="M50 60V14Q62 14 68 18Z" fill="${V(c, 'light')}" opacity=".8"/>
      <path d="M50 60L80 30Q85 34 86 40Z" fill="${V(c, 'dark')}" opacity=".4"/></g>`;
  return `<g transform="translate(50 60) scale(${scale}) translate(-50 -60)">
    ${stroke ? `<g transform="translate(4,5)" opacity=".5">${cols.map((c, i) => `<polygon transform="rotate(${i * 90} 50 60)" points="50,60 50,14 86,40" fill="#111"/>`).join('')}</g>` : ''}
    ${cols.map(blade).join('')}<circle cx="50" cy="60" r="3.5" fill="#fff"/></g>`;
}
const svg = (cls, inner) => `<svg class="${cls}" viewBox="0 0 100 120">${inner}</svg>`;

const IDX_AGAIN = c => `<svg viewBox="0 0 24 24" fill="none" stroke="${V(c, 'main')}" stroke-width="3.4" stroke-linecap="round" stroke-linejoin="round"><path d="M19 12a7 7 0 1 1-2.6-5.4"/><path d="M19 3.5V8h-4.5"/></svg>`;
const IDX_LOCK = c => `<svg viewBox="0 0 24 24"><path d="M8 11V8a4 4 0 0 1 8 0v3" fill="none" stroke="${V(c, 'main')}" stroke-width="2.8"/><rect x="5" y="10" width="14" height="11" rx="2" fill="${V(c, 'main')}"/><rect x="11" y="12.5" width="2" height="4.5" fill="#fff"/><circle cx="12" cy="18.6" r="1" fill="#fff"/></svg>`;

// 앞면 그림은 카드 종류마다 같으므로 기억해 둔다
const artCache = new Map();
function faceInner(color, kind) {
  const key = color + kind;
  if (artCache.has(key)) return artCache.get(key);
  let big, idx;
  if (kind === 'p') { big = foldText('+2', color, 82, 60); idx = '<span>+2</span>'; }
  else if (kind === 'a') { big = plane(color); idx = IDX_AGAIN(color); }
  else if (kind === 's') { big = lock(color); idx = IDX_LOCK(color); }
  else if (kind === 'w') { big = pinwheel(0.95); idx = svg('', pinwheel(1.15, false)); }
  else { big = foldText(kind, color); idx = `<span class="${kind === '6' || kind === '9' ? 'u' : ''}">${kind}</span>`; }
  const html = `<div class="face">${svg('art', big)}</div><div class="tab tl">${idx}</div><div class="tab br">${idx}</div>`;
  artCache.set(key, html);
  return html;
}

// 카드 한 장의 HTML. opt: { cls, style, attrs }
export function cardHTML(id, opt = {}) {
  const c = parse(id);
  const color = CNAME[c.color];
  return `<div class="card c-${color} ${opt.cls || ''}" data-card="${id}"${opt.style ? ` style="${opt.style}"` : ''}${opt.attrs || ''}>${faceInner(color, c.kind)}</div>`;
}

export function backHTML(opt = {}) {
  return `<div class="card back ${opt.cls || ''}"${opt.style ? ` style="${opt.style}"` : ''}><div class="face"><div class="logo">${svg('', pinwheel(1.15, false))}<b>원카드</b><small>CLASSIC</small></div></div></div>`;
}

export const COLOR_VAR = { g: 'var(--green-main)', b: 'var(--blue-main)', y: 'var(--yellow-main)', r: 'var(--red-main)' };
export { isNumber };
