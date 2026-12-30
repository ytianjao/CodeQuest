/* Vector Iconography, Brand Marks & Atmospheric Topographic Summit Backdrop */
const ICON_PATHS = {
  compass: 'M22 12a10 10 0 1 1-20 0 10 10 0 0 1 20 0ZM16.8 7.2l-2.9 6.7-6.7 2.9 2.9-6.7z',
  map: 'M3 5.5 9 3l6 2.5L21 3v15.5L15 21l-6-2.5L3 21z M9 3v15.5 M15 5.5V21',
  lab: 'M9 3h6m-5 0v7L4 19a1.4 1.4 0 0 0 1 2h14a1.4 1.4 0 0 0 1-2l-6-9V3 M7 14h10',
  journal: 'M6 3h12a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2H6a1 1 0 0 1-1-1V4a1 1 0 0 1 1-1Z M3 7h4M3 12h4M3 17h4M11 8h5M11 12h3',
  cpu: 'M7 7h10v10H7z M9 3v4M15 3v4M9 17v4M15 17v4M3 9h4M3 15h4M17 9h4M17 15h4',
  search: 'M18.5 10.5a8 8 0 1 1-16 0 8 8 0 0 1 16 0ZM16.4 16.4l5 5',
  settings: 'M9.6 3.5 10 2h4l.4 1.5.9 1.4 2 .8 1.8-.3 2 3.5-1.2 1.4-.3 1.7.3 1.7 1.2 1.4-2 3.5-1.8-.3-2 .8-.9 1.4L14 22h-4l-.4-1.5-.9-1.4-2-.8-1.8.3-2-3.5 1.2-1.4.3-1.7-.3-1.7-1.2-1.4 2-3.5 1.8.3 2-.8z M15.4 12a3.4 3.4 0 1 1-6.8 0 3.4 3.4 0 0 1 6.8 0',
  down: 'm6 9 6 6 6-6',
  right: 'm9 6 6 6-6 6',
  left: 'm15 6-6 6 6 6',
  route: 'M7 6a2.4 2.4 0 1 1-4.8 0A2.4 2.4 0 0 1 7 6zM22 18a2.4 2.4 0 1 1-4.8 0 2.4 2.4 0 0 1 4.8 0ZM7 6h10a3 3 0 0 1 0 6H7a3 3 0 0 0 0 6h10',
  flag: 'M5 21V4c5-4 9 4 15 0v10c-6 4-10-4-15 0',
  check: 'M5 12.5 10 17l9-10',
  done: 'M22 12A10 10 0 1 1 2 12a10 10 0 1 1 20 0ZM7.5 12l3.1 3L17 8.8',
  verified: 'm12 2 8 3v6c0 5-3 8-8 11-5-3-8-6-8-11V5z M8.5 11.7l2.5 2.5 4.5-5',
  panel: 'M3 5q0-2 2-2h14q2 0 2 2v14q0 2-2 2H5q-2 0-2-2z M10 3v18',
  code: 'm7 7-5 5 5 5m10-10 5 5-5 5M14 4l-4 16',
  bookmark: 'M6 4q0-1 1-1h10q1 0 1 1v17l-6-4-6 4z',
  idea: 'M9 17v-.9C9 14 5.5 13 5.5 8.5a6.5 6.5 0 0 1 13 0C18.5 13 15 14 15 16.1v.9z M10 20.5h4',
  close: 'M6 6l12 12M6 18 18 6',
  terminal: 'M5 6l6 6-6 6M13 18h7',
  redo: 'M3 4v6h6M3.5 9A9 9 0 1 1 4 16',
  warning: 'M11 4q1-2 2 0l9 15q.4 1.4-1.5 1.4h-17Q1.6 20.4 2 19z M12 9v5m0 3v.1',
  info: 'M22 12A10 10 0 1 1 2 12a10 10 0 0 1 20 0ZM12 11v5M12 7.5v.1',
  spark: 'M10 3Q9 11 2 12q7 1 8 9 1-8 8-9-7-1-8-9z M19 2v6m-3-3h6',
  note: 'M12 5H5q-2 0-2 2v12q0 2 2 2h12q2 0 2-2v-7M9 15l1-4 9-9 3 3-9 9z',
  pin: 'M9 3h6l1 7 3 3v2H5v-2l3-3z M12 15v7',
  clock: 'M22 12a10 10 0 1 1-20 0 10 10 0 0 1 20 0ZM12 6v6l4 2',
  layers: 'M2 7l10-5 10 5-10 5z M2 12l10 5 10-5M2 17l10 5 10-5',
  target: 'M21 12a9 9 0 1 1-18 0 9 9 0 0 1 18 0ZM17 12a5 5 0 1 1-10 0 5 5 0 0 1 10 0ZM12 12h.01',
  trash: 'M3 6h18M9 6V3h6v3 M5 6l1 15h12l1-15M10 10v7m4-7v7',
  file: 'M5 2h9l5 5v15H5zM14 2v6h5M9 12h6M9 16h5',
  play: 'M7 4l13 8-13 8z',
  branch: 'M5 3v12m3 3a3 3 0 1 1-6 0 3 3 0 1 1 6 0ZM21 6a3 3 0 1 1-6 0 3 3 0 1 1 6 0ZM18 9q0 9-10 9',
  eye: 'M2 12q10-16 20 0-10 16-20 0ZM15 12a3 3 0 1 1-6 0 3 3 0 1 1 6 0',
  eyeOff: 'M3 3l18 18M10.6 10.6a2 2 0 0 0 2.8 2.8M9.9 5.1A10.7 10.7 0 0 1 12 5c5.5 0 9.4 4.2 10 7-.4 1.6-1.5 3.6-3.3 5M6.2 6.2C4.1 7.7 2.6 9.8 2 12c.7 2.8 4.6 7 10 7 1.6 0 3.1-.4 4.4-1.1',
  sun: 'M12 7a5 5 0 1 0 0 10 5 5 0 0 0 0-10zM12 1v2m0 18v2M4.2 4.2l1.4 1.4m12.8 12.8 1.4 1.4M1 12h2m18 0h2M4.2 19.8l1.4-1.4M18.4 5.6l1.4-1.4',
  moon: 'M21 12.8A9 9 0 1 1 11.2 3 7 7 0 0 0 21 12.8z',
  copy: 'M9 9h11v12H9z M5 15H4a1 1 0 0 1-1-1V4a1 1 0 0 1 1-1h10a1 1 0 0 1 1 1v1',
  download: 'M12 3v12m0 0-4-4m4 4 4-4M4 17v2a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-2',
  lock: 'M6 11h12a2 2 0 0 1 2 2v7a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2v-7a2 2 0 0 1 2-2zm2 0V7a4 4 0 0 1 8 0v4'
};

function icon(name, size = 18) {
  const d = ICON_PATHS[name] || ICON_PATHS.compass;
  return `<svg aria-hidden="true" width="${size}" height="${size}" viewBox="0 0 24 24" stroke="currentColor" fill="none" stroke-width="1.85" stroke-linecap="round" stroke-linejoin="round"><path d="${d}"/></svg>`;
}

const BRAND_COMPASS_SVG = `<svg width="30" height="30" viewBox="0 0 32 32" fill="none" aria-hidden="true">
  <circle cx="16" cy="16" r="14" fill="#17302a" stroke="#7ee2b8" stroke-width="1.7"/>
  <circle cx="16" cy="16" r="10.2" stroke="#7ee2b8" stroke-opacity="0.28" stroke-dasharray="2 2"/>
  <path d="M21.8 10.2 18.2 18.2 10.2 21.8 13.8 13.8Z" fill="#7ee2b8" fill-opacity="0.22" stroke="#7ee2b8" stroke-width="1.5" stroke-linejoin="round"/>
  <path d="M21.8 10.2 16 16l2.2 2.2Z" fill="#7ee2b8"/>
  <circle cx="16" cy="16" r="1.7" fill="#ebf0f5"/>
</svg>`;

const REDIS_LOGO_SVG = `<svg viewBox="0 0 34 30" width="24" height="22" aria-hidden="true">${
  [12, 6, 0].map(y => `<g transform="translate(0 ${y})"><path d="M1 7v4l16 7 16-7V7Z" fill="#AA2328"/><path d="M1 7 17 .5 33 7 17 14Z" fill="#F0443B"/></g>`).join('')
}<path fill="white" d="m12 4 2.6.2L16 3l1.1 1.3 2.9.1-2.2 1 1.1 1.5-3.1-.8-2.8.6 1-1.4zM12.5 10l7-2-1.5 4zM20 6l4 1 3-1-3-1z"/><ellipse cx="10.5" cy="7.8" rx="3.1" ry="1.25" fill="white"/></svg>`;

const HERO_SUMMIT_SVG = `<svg viewBox="0 0 1200 260" preserveAspectRatio="xMidYMid slice" xmlns="http://www.w3.org/2000/svg" aria-hidden="true">
  <defs>
    <linearGradient id="skyG" x1="0" y1="0" x2="1" y2="1">
      <stop offset="0%" stop-color="#0b1822"/>
      <stop offset="55%" stop-color="#112733"/>
      <stop offset="100%" stop-color="#16353a"/>
    </linearGradient>
    <linearGradient id="ridgeA" x1="0" y1="0" x2="0" y2="1">
      <stop offset="0%" stop-color="#224a52" stop-opacity="0.72"/>
      <stop offset="100%" stop-color="#0e2028" stop-opacity="0.95"/>
    </linearGradient>
    <linearGradient id="ridgeB" x1="0" y1="0" x2="0" y2="1">
      <stop offset="0%" stop-color="#2d6363" stop-opacity="0.52"/>
      <stop offset="100%" stop-color="#0d1d24" stop-opacity="0.98"/>
    </linearGradient>
  </defs>
  <rect width="1200" height="260" fill="url(#skyG)"/>
  <g stroke="#7ee2b8" stroke-opacity="0.11" fill="none" stroke-width="1">
    <path d="M520 -20 C640 60, 790 45, 980 120 S1150 210, 1240 190"/>
    <path d="M580 -30 C690 42, 835 30, 1015 98 S1170 185, 1250 165"/>
    <path d="M650 -30 C760 28, 880 18, 1055 76 S1180 155, 1260 140"/>
    <circle cx="965" cy="84" r="68" stroke-dasharray="3 4"/>
    <circle cx="965" cy="84" r="112" stroke-opacity="0.07"/>
  </g>
  <path d="M470 260 L690 92 L785 148 L915 44 L1065 138 L1145 96 L1220 260 Z" fill="url(#ridgeB)"/>
  <path d="M610 260 L805 122 L895 174 L1010 88 L1135 172 L1220 132 L1220 260 Z" fill="url(#ridgeA)"/>
  <g stroke="#82e4bc" stroke-opacity="0.38" stroke-width="1.4" fill="none">
    <path d="M708 212 Q785 162 848 168 T965 84" stroke-dasharray="4 4"/>
    <circle cx="708" cy="212" r="4" fill="#82e4bc"/>
    <circle cx="848" cy="168" r="4" fill="#82e4bc"/>
    <circle cx="965" cy="84" r="5.5" fill="#e7bc70" stroke="#e7bc70"/>
  </g>
  <rect width="760" height="260" fill="url(#skyG)" fill-opacity="0.58"/>
</svg>`;
