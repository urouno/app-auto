// Iconografía e ilustraciones (SVG en línea, sin dependencias externas).

const svg = (d, extra = '') =>
  `<svg class="i" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"${extra}>${d}</svg>`;

const P = {
  home: '<path d="M3.5 10.5 12 3.5l8.5 7V19a1.5 1.5 0 0 1-1.5 1.5h-4v-6h-6v6H5A1.5 1.5 0 0 1 3.5 19z"/>',
  tire: '<circle cx="12" cy="12" r="8.5"/><circle cx="12" cy="12" r="3.5"/><path d="M12 3.5v5M12 15.5v5M3.5 12h5M15.5 12h5"/>',
  log: '<rect x="5" y="3" width="14" height="18" rx="2.5"/><path d="M9 8h6M9 12h6M9 16h3"/>',
  drop: '<path d="M12 3.2s6.5 6.5 6.5 11.1a6.5 6.5 0 0 1-13 0C5.5 9.7 12 3.2 12 3.2z"/>',
  car: '<path d="M4 16.5v-4l1.9-4.7a2 2 0 0 1 1.9-1.3h8.4a2 2 0 0 1 1.9 1.3l1.9 4.7v4"/><path d="M4 12.5h16M4 16.5h2.2M9.8 16.5h4.4M17.8 16.5H20"/><circle cx="8" cy="16.8" r="1.8"/><circle cx="16" cy="16.8" r="1.8"/>',
  gauge: '<path d="M4.6 18.5a8.5 8.5 0 1 1 14.8 0"/><path d="m12 13.5 4.2-4.2"/><circle cx="12" cy="13.5" r="1.4"/><path d="M7 11h.01M12 7.5h.01M17 11h.01"/>',
  plus: '<path d="M12 5v14M5 12h14"/>',
  minus: '<path d="M5 12h14"/>',
  edit: '<path d="M4 20h4L19 9a2.8 2.8 0 0 0-4-4L4 16z"/><path d="m13.5 6.5 4 4"/>',
  check: '<path d="m5 12.5 4.5 4.5L19 7.5"/>',
  alert: '<path d="M10.3 4.3 2.9 17.5a2 2 0 0 0 1.7 3h14.8a2 2 0 0 0 1.7-3L13.7 4.3a2 2 0 0 0-3.4 0z"/><path d="M12 9.5v4M12 16.8h.01"/>',
  clock: '<circle cx="12" cy="12" r="8.5"/><path d="M12 7.5V12l3 2"/>',
  calendar: '<rect x="3.5" y="5" width="17" height="15.5" rx="2.5"/><path d="M3.5 10h17M8 3v4M16 3v4"/>',
  wrench: '<path d="M14.7 6.3a1 1 0 0 0 0 1.4l1.6 1.6a1 1 0 0 0 1.4 0l3.8-3.8a6 6 0 0 1-7.9 7.9l-6.9 6.9a2.1 2.1 0 0 1-3-3l6.9-6.9a6 6 0 0 1 7.9-7.9z"/>',
  filter: '<rect x="3.5" y="6" width="17" height="12" rx="2"/><path d="M7.5 6v12M11.5 6v12M15.5 6v12"/>',
  oilFilter: '<rect x="6.5" y="6" width="11" height="14.5" rx="2"/><path d="M6.5 10h11M6.5 16.5h11M10 3.5h4V6h-4z"/>',
  wind: '<path d="M3 8h10.5a2.5 2.5 0 1 0-2.5-2.5M3 12h15a2.5 2.5 0 1 1-2.5 2.5M3 16h7.5"/>',
  battery: '<rect x="3" y="7" width="18" height="13" rx="2.5"/><path d="M7 7V5h3v2M14 7V5h3v2M6.5 13.5h3M15 12v3M13.5 13.5h3"/>',
  thermo: '<path d="M14 14.6V5a2 2 0 0 0-4 0v9.6a4 4 0 1 0 4 0z"/><path d="M12 10.5v6.5"/>',
  zap: '<path d="M13 2.5 4.5 13.5H12l-1 8 8.5-11H12z"/>',
  disc: '<circle cx="12" cy="12" r="8.5"/><circle cx="12" cy="12" r="2.5"/><path d="M16.5 4.8a8.5 8.5 0 0 1 2.7 2.8M9.5 8.5h.01M14.5 15.5h.01M8.5 14.5h.01M15.5 9.5h.01"/>',
  wiper: '<path d="M3.5 18.5a10 10 0 0 1 17 0"/><path d="M12 18.5 6 8.5"/><circle cx="12" cy="18.5" r="1.4"/>',
  rotate: '<path d="M20 11a8 8 0 0 0-14.3-4.4L4 8"/><path d="M4 3.5V8h4.5"/><path d="M4 13a8 8 0 0 0 14.3 4.4L20 16"/><path d="M20 20.5V16h-4.5"/>',
  oil: '<path d="M3 10h8.5l3-2 5 2-6 7.5H4a1 1 0 0 1-1-1z"/><path d="M7.5 10V7M5.5 7h4"/><path d="M20.5 13.5s1.2 1.5 1.2 2.3a1.2 1.2 0 0 1-2.4 0c0-.8 1.2-2.3 1.2-2.3z"/>',
  gear: '<circle cx="12" cy="12" r="3"/><circle cx="12" cy="12" r="7"/><path d="M12 2.5V5M12 19v2.5M2.5 12H5M19 12h2.5M5.3 5.3 7 7M17 17l1.7 1.7M5.3 18.7 7 17M17 7l1.7-1.7"/>',
  chevron: '<path d="m9 6 6 6-6 6"/>',
  x: '<path d="M6 6l12 12M18 6 6 18"/>',
  sun: '<circle cx="12" cy="12" r="4"/><path d="M12 2.5v2M12 19.5v2M2.5 12h2M19.5 12h2M5.3 5.3l1.4 1.4M17.3 17.3l1.4 1.4M5.3 18.7l1.4-1.4M17.3 6.7l1.4-1.4"/>',
  moon: '<path d="M20 14.5A8 8 0 0 1 9.5 4a8 8 0 1 0 10.5 10.5z"/>',
  contrast: '<circle cx="12" cy="12" r="8.5"/><path d="M12 3.5v17a8.5 8.5 0 0 0 0-17z" fill="currentColor"/>',
  download: '<path d="M12 4v11M7 10l5 5 5-5M5 20h14"/>',
  upload: '<path d="M12 15V4M7 9l5-5 5 5M5 20h14"/>',
  refresh: '<path d="M20 12a8 8 0 1 1-2.3-5.7L20 8.5"/><path d="M20 3.5v5h-5"/>',
  info: '<circle cx="12" cy="12" r="8.5"/><path d="M12 11v5.5M12 7.8h.01"/>',
  cloud: '<path d="M7.2 18.5a4.4 4.4 0 0 1-.7-8.75 5.8 5.8 0 0 1 11.2.55 4.15 4.15 0 0 1-.7 8.2z"/>',
  shield: '<path d="M12 3 4.5 6v5.5c0 4.6 3.2 8.3 7.5 9.5 4.3-1.2 7.5-4.9 7.5-9.5V6z"/><path d="m8.8 12 2.2 2.2 4.3-4.4"/>',
  fuel: '<path d="M4 21V5a2 2 0 0 1 2-2h7a2 2 0 0 1 2 2v16M3 21h13M7 8h5"/><path d="M15 11h2a2 2 0 0 1 2 2v4a1.5 1.5 0 0 0 3 0V9l-3-3"/>',
  trash: '<path d="M4 7h16M9 7V4.5h6V7M6.5 7l1 13h9l1-13M10 11v5M14 11v5"/>',
  receipt: '<path d="M6 3h12v18l-3-2-3 2-3-2-3 2z"/><path d="M9 8h6M9 12h6"/>',
  sparkles: '<path d="M11 3.5l1.8 4.7 4.7 1.8-4.7 1.8L11 16.5l-1.8-4.7L4.5 10l4.7-1.8z"/><path d="M18.5 14.5l.8 2 2 .8-2 .8-.8 2-.8-2-2-.8 2-.8z"/>',
  engine: '<path d="M6 8h3V6h5v2h3l2 2.5h2v5h-2L17 18H9l-3-3H4v-5h2z"/>',
  bolt: '<path d="M13 2.5 4.5 13.5H12l-1 8 8.5-11H12z"/>',
  torque: '<path d="M20 12a8 8 0 1 1-8-8"/><path d="M16 3.5 20 4l-.5 4"/><circle cx="12" cy="12" r="2"/>',
  weight: '<path d="M6.5 8h11l2.5 12.5H4z"/><circle cx="12" cy="5.5" r="2.5"/>',
  box: '<path d="M3.5 7.5 12 3.5l8.5 4v9L12 20.5l-8.5-4z"/><path d="M3.5 7.5 12 11.5l8.5-4M12 11.5v9"/>',
  ruler: '<path d="M3 16 16 3l5 5L8 21z"/><path d="m7 12 2 2M10 9l2 2M13 6l2 2"/>',
  flag: '<path d="M5 21V4M5 4h11l-2 4 2 4H5"/>',
  trend: '<path d="m3 17 6-6 4 4 8-8"/><path d="M15 7h6v6"/>',
  sliders: '<path d="M4 7h9M17 7h3M4 17h3M11 17h9"/><circle cx="15" cy="7" r="2"/><circle cx="9" cy="17" r="2"/>',
  pin: '<path d="M12 21s7-6.1 7-11.5A7 7 0 0 0 5 9.5C5 14.9 12 21 12 21z"/><circle cx="12" cy="9.5" r="2.5"/>',
  user: '<circle cx="12" cy="8" r="4"/><path d="M4.5 20.5a7.5 7.5 0 0 1 15 0"/>',
  hood: '<path d="M3 14h18l-2-6H5z"/><path d="M6 14v4M18 14v4M9 11h6"/>',
};

/** I.nombre → SVG del icono. */
export const I = Object.fromEntries(Object.entries(P).map(([k, d]) => [k, svg(d)]));

const lower = (s) => String(s || '').toLowerCase();

/** Icono según el nombre del consumible. El orden importa (lo más específico primero). */
export function consIcon(name) {
  const n = lower(name);
  const rules = [
    ['cvt', 'gear'], ['filtro de aceite', 'oilFilter'], ['aceite', 'oil'], ['filtro de aire', 'filter'], ['cabina', 'wind'],
    ['bujía', 'zap'], ['bujia', 'zap'], ['líquido de frenos', 'drop'], ['balata', 'disc'], ['pastilla', 'disc'], ['freno', 'disc'],
    ['anticongelante', 'thermo'], ['refrigerante', 'thermo'], ['batería', 'battery'], ['bateria', 'battery'],
    ['rotación', 'rotate'], ['llanta', 'tire'], ['pluma', 'wiper'], ['limpia', 'wiper'],
  ];
  const hit = rules.find(([k]) => n.includes(k));
  return I[hit ? hit[1] : 'wrench'];
}

export function serviceIcon(type) {
  const t = lower(type);
  if (t.startsWith('reemplazo:')) return consIcon(t.slice(10));
  const rules = [
    ['cvt', 'gear'], ['aceite', 'oil'], ['verificación', 'shield'], ['alineación', 'tire'], ['rotación', 'rotate'], ['llanta', 'tire'],
    ['freno', 'disc'], ['batería', 'battery'], ['lavado', 'sparkles'], ['detallado', 'sparkles'], ['suspensión', 'car'],
  ];
  const hit = rules.find(([k]) => t.includes(k));
  return I[hit ? hit[1] : 'wrench'];
}

/** Silueta lateral de un crossover compacto tipo Ignis (rieles, molduras, pilar C con ranuras). */
export const CAR_SIDE = `<svg class="car-side" viewBox="0 0 300 150" aria-hidden="true">
  <ellipse class="cs-shadow" cx="150" cy="143" rx="132" ry="7"/>
  <path class="cs-rail" d="M128 19.5 240 18.5M140 20v-3M228 19v-3"/>
  <path class="cs-body" d="M24 112c-2-14 0-26 8-30l48-10c12-20 24-40 38-47 4-2 8-3 14-3l106-1c14 0 22 5 26 13l8 36c4 6 6 14 6 26v22c0 4-2 6-6 6h-19a25 25 0 0 0-50 0H97a25 25 0 0 0-50 0H28c-3 0-4-2-4-6z"/>
  <path class="cs-shine" d="M36 84 80 74c12-20 24-38 40-47l116-3"/>
  <path class="cs-glass" d="M100 70l22-38c2-3 5-4 9-4l37-1v43z"/>
  <path class="cs-glass" d="M174 70V27l42-1 6 41z"/>
  <path class="cs-pillar" d="M233 34l-5 14M241 34l-5 14M249 35l-5 14"/>
  <path class="cs-line" d="M171 29v89M58 85l212-5"/>
  <path class="cs-handle" d="M146 89h12M206 88h12"/>
  <path class="cs-mirror" d="M97 63h10l2 7H99z"/>
  <path class="cs-clad" d="M41 124a31 31 0 0 1 62 0zM197 124a31 31 0 0 1 62 0zM103 124h94v-6h-94zM24 108h22l6 9H26zM264 110h14v9h-16z"/>
  <path class="cs-light-f" d="M28 87c3-6 10-9 20-10l4 8-23 6z"/>
  <path class="cs-light-r" d="M265 36l8 30-5 1-8-29z"/>
  <g class="cs-wheel"><circle cx="72" cy="121" r="21"/><circle class="cs-rim" cx="72" cy="121" r="12.5"/><circle class="cs-hub" cx="72" cy="121" r="3.5"/></g>
  <g class="cs-wheel"><circle cx="228" cy="121" r="21"/><circle class="cs-rim" cx="228" cy="121" r="12.5"/><circle class="cs-hub" cx="228" cy="121" r="3.5"/></g>
</svg>`;

/** Colores de carrocería (opcionales, sólo para las ilustraciones). */
export const PAINTS = [
  ['blanco', 'Blanco', '#eef2f5'], ['plata', 'Plata', '#c2cad1'], ['gris', 'Gris', '#6e7781'], ['negro', 'Negro', '#2a2f35'],
  ['rojo', 'Rojo', '#c8202f'], ['azul', 'Azul', '#2563c9'], ['naranja', 'Naranja', '#ee6a1f'], ['beige', 'Arena', '#d9c7a3'],
];

/** Vista superior del auto; `st` da el estado de cada llanta (ok/warn/bad/unknown). */
export function carTop(st = {}) {
  const tire = (k, x, y) => `<rect class="ct-tire ${st[k] || 'unknown'}" x="${x}" y="${y}" width="15" height="38" rx="6"/>`;
  return `<svg class="car-top" viewBox="0 0 120 232" aria-hidden="true">
    ${tire('fl', 9, 42)}${tire('fr', 96, 42)}${tire('rl', 9, 160)}${tire('rr', 96, 160)}
    <rect class="ct-body" x="17" y="10" width="86" height="212" rx="34"/>
    <path class="ct-hood" d="M34 22q26-8 52 0M30 46q30 6 60 0"/>
    <path class="ct-glass" d="M28 80q32-12 64 0l-5 26q-27-7-54 0z"/>
    <rect class="ct-roof" x="31" y="110" width="58" height="60" rx="10"/>
    <path class="ct-glass" d="M31 176q29 6 58 0l2 18q-31 9-62 0z"/>
    <ellipse class="ct-mirror" cx="14" cy="94" rx="5" ry="3.5"/><ellipse class="ct-mirror" cx="106" cy="94" rx="5" ry="3.5"/>
    <path class="ct-head" d="M26 24q6-8 16-10M94 24q-6-8-16-10"/>
    <path class="ct-tail" d="M26 210q6 7 14 8M94 210q-6 7-14 8"/>
  </svg>`;
}
