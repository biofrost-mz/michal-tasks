// Piktogramy mobilní navigace: mřížka 24 × 24, tah 1,9, kulaté konce, měkké rohy.
// `line` je klidový stav, `solid` aktivní (plný tvar se stejnou siluetou).
// Prvek je [značka, atributy]; `fill: "currentColor"` = plocha bez obrysu.
const area = (d, extra) => ["path", { d, fill: "currentColor", stroke: "none", ...extra }];
const dot = (cx, cy, r) => ["circle", { cx, cy, r, fill: "currentColor", stroke: "none" }];
const line = (d, extra) => ["path", { d, ...extra }];
const ring = (cx, cy, r) => ["circle", { cx, cy, r }];
const box = (x, y, width, height, rx) => ["rect", { x, y, width, height, rx }];
const block = (x, y, width, height, rx) => ["rect", { x, y, width, height, rx, fill: "currentColor", stroke: "none" }];

const quad = (fn, start, step, size, rx) =>
  [[0, 0], [1, 0], [0, 1], [1, 1]].map(([c, r]) => fn(start + c * step, start + r * step, size, size, rx));

export const NAV_GLYPHS = {
  "layout-grid": {
    line: quad(box, 3.7, 9.9, 6.7, 2.3),
    solid: quad(block, 2.75, 9.9, 8.6, 3.1),
  },
  "list-checks": {
    line: [line("M3.4 7.3 5.4 9.3 9 5.4"), line("M13 7.4h7.6"), ring(6.2, 16.7, 2.5), line("M13 16.7h7.6")],
    solid: [line("M3.4 7.3 5.4 9.3 9 5.4", { strokeWidth: 2.6 }), line("M13 7.4h7.6", { strokeWidth: 2.6 }), dot(6.2, 16.7, 3.5), line("M13 16.7h7.6", { strokeWidth: 2.6 })],
  },
  "calendar-days": {
    line: [box(3.5, 4.9, 17, 15.6, 4.4), line("M3.5 9.9h17M8 2.9v3.4M16 2.9v3.4"), dot(15.7, 15.2, 1.45)],
    solid: [
      area("M2.55 9.2v-.1A5.15 5.15 0 0 1 7.7 3.95h8.6a5.15 5.15 0 0 1 5.15 5.15v.1z"),
      area("M2.55 10.9h18.9v5.4a5.15 5.15 0 0 1-5.15 5.15H7.7a5.15 5.15 0 0 1-5.15-5.15zM15.7 14a1.7 1.7 0 1 0 0 3.4 1.7 1.7 0 0 0 0-3.4z", { fillRule: "evenodd" }),
      line("M8 2.9v2M16 2.9v2"),
    ],
  },
  ellipsis: {
    line: [dot(5, 12, 1.65), dot(12, 12, 1.65), dot(19, 12, 1.65)],
    solid: [dot(5, 12, 2.15), dot(12, 12, 2.15), dot(19, 12, 2.15)],
  },
  plus: { line: [line("M12 5.2v13.6M5.2 12h13.6", { strokeWidth: 2.1 })] },
  zap: { line: [line("M12.9 3.4 5.3 13a.75.75 0 0 0 .6 1.2h5.4l-.9 6.3 7.8-9.6a.75.75 0 0 0-.6-1.2h-5.3z")] },
  layers: { line: [line("m12.9 3.9 6.6 3.4a.9.9 0 0 1 0 1.6l-6.6 3.4a2 2 0 0 1-1.8 0L4.5 8.9a.9.9 0 0 1 0-1.6l6.6-3.4a2 2 0 0 1 1.8 0z"), line("m4 14.9 7.1 3.7a2 2 0 0 0 1.8 0l7.1-3.7")] },
  tags: { line: [line("M3.8 6.2v4.7c0 .8.3 1.5.8 2l6.5 6.5a2.8 2.8 0 0 0 4 0l4.3-4.3a2.8 2.8 0 0 0 0-4l-6.5-6.5a2.8 2.8 0 0 0-2-.8H6.2a2.4 2.4 0 0 0-2.4 2.4z"), dot(8.5, 8.5, 1.4)] },
  "notebook-pen": { line: [box(4.5, 3.5, 15, 17, 4.2), line("M8.8 9.3h6.4M8.8 13.7h3.8")] },
  bell: { line: [line("M6 10.1a6 6 0 0 1 12 0c0 3.2.9 4.7 1.8 5.8.5.6.1 1.5-.7 1.5H4.9c-.8 0-1.2-.9-.7-1.5.9-1.1 1.8-2.6 1.8-5.8z"), line("M10 20.4c.5.4 1.2.6 2 .6s1.5-.2 2-.6")] },
  users: { line: [ring(9, 8.1, 3.5), line("M2.9 19.4c.5-3.2 2.9-4.9 6.1-4.9s5.6 1.7 6.1 4.9M16 4.8a3.5 3.5 0 0 1 0 6.6M18 14.9c1.7.8 2.8 2.3 3.1 4.5")] },
  settings: { line: [line("M3.8 7.8h6.9M16.9 7.8h3.3M3.8 16.2h3.3M13.3 16.2h6.9"), ring(13.8, 7.8, 2.7), ring(10.2, 16.2, 2.7)] },
  user: { line: [ring(12, 8.1, 4), line("M4.6 20c.7-3.7 3.6-5.6 7.4-5.6s6.7 1.9 7.4 5.6")] },
  shield: { line: [line("m12.7 3.6 5.8 2.1c.7.2 1.1.9 1.1 1.6v4.4c0 4.2-2.8 7.1-7 8.7a1.7 1.7 0 0 1-1.2 0c-4.2-1.6-7-4.5-7-8.7V7.3c0-.7.4-1.4 1.1-1.6l5.8-2.1a2 2 0 0 1 1.4 0z"), line("m8.9 11.9 2.2 2.2 4.1-4.3")] },
};
