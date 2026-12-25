// Original line icons on a 24 grid. icon(name) returns an SVG element, hidden from assistive tech.
const P = {
  overview: '<path d="M4 13h6V4H4zM14 20h6v-9h-6zM4 20h6v-3H4zM14 7h6V4h-6z"/>',
  gym: '<path d="M2.5 12h2M19.5 12h2M7.5 12h9M4.5 9v6M7.5 6.5v11M16.5 6.5v11M19.5 9v6"/>',
  home: '<path d="M4 11.2 12 4.5l8 6.7V20h-5.5v-5.5h-5V20H4z"/>',
  food: '<path d="M7 3.5v17M4 3.5V8a3 3 0 0 0 6 0V3.5M17 20.5V3.5c-2.4 1.2-3.6 4.2-3.6 9H17"/>',
  body: '<path d="M4.5 4.5h15v15h-15z"/><path d="M8 10.2a5.4 5.4 0 0 1 8 0l-2.4 2h-3.2zM12 9.6l1.2-1.6"/>',
  history: '<path d="M4.2 9.5A8.2 8.2 0 1 1 4 13.6M4 5v4.6h4.6M12 8v4.6l3 1.8"/>',
  check: '<path d="m5 12.6 4.6 4.6L19.4 7"/>',
  plus: '<path d="M12 5v14M5 12h14"/>', minus: '<path d="M5 12h14"/>',
  close: '<path d="m6 6 12 12M18 6 6 18"/>',
  play: '<path d="M7.5 5v14l11-7z" fill="currentColor"/>',
  pause: '<path d="M8 5v14M16 5v14"/>',
  skip: '<path d="M6 5.5v13l9-6.5zM18 5.5v13"/>',
  swap: '<path d="M4 8.5h14.5M15 5l3.5 3.5L15 12M20 15.5H5.5M9 12l-3.5 3.5L9 19"/>',
  video: '<path d="M3.5 6h17v12h-17zM10.3 9.3v5.4l4.6-2.7z"/>',
  external: '<path d="M9 5H5v14h14v-4M13 5h6v6M19 5l-8.5 8.5"/>',
  info: '<circle cx="12" cy="12" r="8.3"/><path d="M12 11.2v5M12 7.8v.2"/>',
  edit: '<path d="M4.5 19.5 5.6 15 16 4.6l3.4 3.4L9 18.4z"/>',
  trash: '<path d="M4.5 7h15M9.5 7V4.5h5V7M6.5 7l1 12.5h9l1-12.5M10.3 10.5v5.5M13.7 10.5v5.5"/>',
  undo: '<path d="M8.5 5 4.5 9l4 4M4.5 9H14a5 5 0 0 1 0 10h-4"/>',
  left: '<path d="m14.5 5.5-6.5 6.5 6.5 6.5"/>', right: '<path d="m9.5 5.5 6.5 6.5-6.5 6.5"/>',
  down: '<path d="m5.5 9.5 6.5 6.5 6.5-6.5"/>', up: '<path d="m5.5 14.5 6.5-6.5 6.5 6.5"/>',
  filter: '<path d="M4 7h16M7 12h10M10 17h4"/>',
  stack: '<path d="M4 7h16M4 12h16M4 17h16"/>',
  sort: '<path d="M8 5v14M4.5 15.5 8 19l3.5-3.5M16 19V5M12.5 8.5 16 5l3.5 3.5"/>',
  bookmark: '<path d="M6.5 4h11v16L12 15.6 6.5 20z"/>',
  bookmarked: '<path d="M6.5 4h11v16L12 15.6 6.5 20z" fill="currentColor"/>',
  timer: '<circle cx="12" cy="13.5" r="7"/><path d="M12 13.5V9.7M9.5 3.5h5M12 3.5v3"/>',
  sound: '<path d="M4 9.5v5h3.5L12 18.5v-13L7.5 9.5zM15.5 9a4.3 4.3 0 0 1 0 6M18 6.5a7.8 7.8 0 0 1 0 11"/>',
  mute: '<path d="M4 9.5v5h3.5L12 18.5v-13L7.5 9.5zM16 9.5l5 5M21 9.5l-5 5"/>',
  calendar: '<path d="M4.5 6h15v13.5h-15zM4.5 10.5h15M8.5 3.5V8M15.5 3.5V8"/>',
  download: '<path d="M12 4v11M7.5 10.8 12 15.3l4.5-4.5M4.5 19.5h15"/>',
  upload: '<path d="M12 15.5v-11M7.5 8.7 12 4.2l4.5 4.5M4.5 19.5h15"/>',
  copy: '<path d="M8.5 8.5h11v11h-11zM15.5 8.5v-4h-11v11h4"/>',
  sliders: '<path d="M4 7.5h9M17.5 7.5H20M4 16.5h2.5M11 16.5h9"/><circle cx="15.2" cy="7.5" r="2.2"/><circle cx="8.8" cy="16.5" r="2.2"/>',
  streak: '<path d="M12 3.5c.6 3.6 5.5 5.2 5.5 10.2a5.5 5.5 0 0 1-11 0c0-2 .9-3.4 2.2-4.6.2 1.6.8 2.4 1.7 2.8C10 8.600 10.500 5.800 12 3.500z"/>',
  warn: '<path d="M12 4 21 19.500H3zM12 10v4.500M12 16.900v.200"/>',
  trophy: '<path d="M8 4.500h8V11a4 4 0 0 1-8 0zM8 6.500H4.500c0 3 1.200 4.500 3.700 4.700M16 6.500h3.500c0 3-1.200 4.500-3.700 4.700M12 15v3M8.500 19.500h7"/>',
  clock: '<circle cx="12" cy="12" r="8.300"/><path d="M12 7.300V12l3.200 2"/>',
  more: '<path d="M5.500 12h.010M12 12h.010M18.500 12h.010" stroke-width="3"/>',
  offline: '<path d="M4 4l16 16M8.600 15.200a4.800 4.800 0 0 1 6.800 0M5.500 12a9.200 9.200 0 0 1 4-2.300M14 9.600a9.200 9.200 0 0 1 4.500 2.400M12 18.600v.100"/>'
};
export const iconNames = Object.keys(P);
export function icon(name, size = 22) {
  const t = document.createElement('template');
  t.innerHTML = `<svg class="ico" width="${size}" height="${size}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="square" stroke-linejoin="miter" aria-hidden="true" focusable="false">${P[name] || P.info}</svg>`;
  return t.content.firstChild;
}
// The brand mark: always the white square with three black bars.
export function mark(size = 36) {
  const t = document.createElement('template');
  t.innerHTML = `<svg class="mark" width="${size}" height="${size}" viewBox="0 0 100 100" aria-hidden="true" focusable="false"><path fill="#fff" d="M0 0h100v100H0z"/><path fill="#000" d="M22 69L36 31H46L32 69Z M38 69L52 31H62L48 69Z M54 69L68 31H78L64 69Z"/></svg>`;
  return t.content.firstChild;
}
