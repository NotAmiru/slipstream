// Original icons on a 24 grid: solid shapes for places, lines for actions. icon(name) returns an SVG element, hidden from assistive tech.
const solid = d => `<path fill="currentColor" stroke="none" fill-rule="evenodd" d="${d}"/>`;
const P = {
  overview: solid('M3 3h8.4v18H3zM13.6 3H21v7.4h-7.4zM13.6 12.6H21V21h-7.4z'),
  gym: solid('M5.6 5h3.3v5.7h6.2V5h3.3v14h-3.3v-5.7H8.9V19H5.6zM1.6 8h2.7v8H1.6zM19.7 8h2.7v8h-2.7z'),
  home: solid('M12 2.2 22 10.8l-2 2.3-.7-.6V21h-5.6v-6.2h-3.4V21H4.7v-8.5l-.7.6-2-2.3z'),
  food: solid('M4 2.5h2v5h1.3v-5h2v5h1.3v-5h2v6.2c0 1.7-1 3-2.7 3.5V21.5H6.7v-9.3C5 11.7 4 10.4 4 8.7zM20.5 2.5v19h-3.2v-6.3h-2.5c0-6 1.7-11.2 5.7-12.7z'),
  body: solid('M12 1.8a2.9 2.9 0 1 1 0 5.8 2.9 2.9 0 0 1 0-5.8zM4.6 8.8h14.8v3h-3.7v10.4h-3V16.4h-1.4v5.8h-3V11.8H4.6z'),
  history: solid('M12 2.5a9.5 9.5 0 1 1 0 19 9.5 9.5 0 0 1 0-19zm-1.4 4v6.3l4.5 2.8 1.5-2.4-3.2-2V6.5z'),
  progress: solid('M3.4 13.5h4.4V21H3.4zM9.8 8.5h4.4V21H9.8zM16.2 3h4.4v18h-4.4z'),
  search: '<circle cx="10.8" cy="10.8" r="6.3"/><path d="m15.4 15.4 5 5"/>',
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
  streak: '<path d="M12 3.5c.6 3.6 5.5 5.2 5.5 10.2a5.5 5.5 0 0 1-11 0c0-2 .9-3.4 2.2-4.6.2 1.6.8 2.4 1.7 2.8C10 8.6 10.5 5.8 12 3.5z"/>',
  warn: '<path d="M12 4 21 19.5H3zM12 10v4.5M12 16.9v.2"/>',
  trophy: '<path d="M8 4.5h8V11a4 4 0 0 1-8 0zM8 6.5H4.5c0 3 1.2 4.5 3.7 4.7M16 6.5h3.5c0 3-1.2 4.5-3.7 4.7M12 15v3M8.5 19.5h7"/>',
  clock: '<circle cx="12" cy="12" r="8.300"/><path d="M12 7.3V12l3.2 2"/>',
  more: '<path d="M5.5 12h.01M12 12h.01M18.5 12h.01" stroke-width="3"/>',
  offline: '<path d="M4 4l16 16M8.6 15.2a4.8 4.8 0 0 1 6.8 0M5.5 12a9.2 9.2 0 0 1 4-2.3M14 9.6a9.2 9.2 0 0 1 4.5 2.4M12 18.6v.1"/>'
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
