// Graphics for the Method and Impact pages. The Method ones are drawn from the real data.
import { INK, SAMPLES } from "./draw.js?v=11";

const svg = (w, h, body, extra = "") => `<svg viewBox="0 0 ${w} ${h}" aria-hidden="true" ${extra}>${body}</svg>`;
const late = (i, step) => `style="animation-delay:${(i * step).toFixed(3)}s"`;
const pts = (list) => list.map(([x, y], i) => `${i ? "L" : "M"}${x.toFixed(1)} ${y.toFixed(1)}`).join("");

function method(data) {
  const { meta, evidence } = data, a = data.activity.c, art = {};

  // every fourth sensor, over time: the recording as a heat map
  let cells = "";
  for (let t = 0; t <= SAMPLES; t += 2) {
    let col = "";
    for (let r = 0; r < 48; r++) {
      const v = Math.sqrt(a[t * 192 + r * 4] / 255);
      if (v > 0.12) col += `<rect x="${t / 2}" y="${r}" width="1.02" height="1.02" opacity="${Math.min(1, v * 1.3).toFixed(2)}"/>`;
    }
    cells += `<g class="fade" ${late(t, 0.012)}>${col}</g>`;
  }
  art.data = svg(38, 48, `<g fill="${INK.signal}">${cells}</g>`, 'preserveAspectRatio="none"');

  // the liveliest sensor, with the window we keep
  let best = 0, top = -1;
  for (let e = 0; e < 192; e++) {
    let lo = 255, hi = 0;
    for (let t = 0; t <= SAMPLES; t++) { lo = Math.min(lo, a[t * 192 + e]); hi = Math.max(hi, a[t * 192 + e]); }
    if (hi - lo > top) { top = hi - lo; best = e; }
  }
  const trace = Array.from({ length: SAMPLES + 1 }, (_, t) => [10 + t * 180 / SAMPLES, 72 - a[t * 192 + best] / 255 * 62]);
  art.prep = svg(200, 90, `<rect class="wipe" x="10" y="6" width="180" height="70" fill="${INK.signal}" opacity=".09"/>
    <path class="draw" pathLength="1" d="${pts(trace)}" fill="none" stroke="${INK.signal}" stroke-width="2.5" stroke-linejoin="round"/>
    <text x="10" y="88">told to write</text><text x="190" y="88" text-anchor="end">1.5 s later</text>`);

  // the two arrays, losing three quarters of their sensors
  const dead = new Set(meta.silenced[75]);
  let order = 0;
  art.break = svg(230, 100, meta.electrodes.map(([arr, x, y], e) => {
    const cx = 8 + arr * 120 + x / 3.6 * 90, cy = 95 - y / 3.6 * 90;
    return dead.has(e)
      ? `<circle class="die" ${late(order++, 0.012)} cx="${cx.toFixed(1)}" cy="${cy.toFixed(1)}" r="3.4" fill="none" stroke="${INK.broken}" stroke-width="1.6"/>`
      : `<circle cx="${cx.toFixed(1)}" cy="${cy.toFixed(1)}" r="3.6" fill="${INK.signal}"/>`;
  }).join(""));

  // the three situations and what each one scored
  art.three = svg(200, 100, [["broken", "unaware"], ["masked", "told"], ["relearned", "relearned"]].map(([k, name], i) => {
    const v = evidence.accuracy[k][75].mean, h = v * 70, x = 18 + i * 62;
    return `<rect class="rise" ${late(i, 0.25)} x="${x}" y="${84 - h}" width="40" height="${h}" rx="3" fill="${INK[k]}"/>
      <text class="big" x="${x + 20}" y="${80 - h}" text-anchor="middle">${Math.round(v * 100)}%</text>
      <text x="${x + 20}" y="97" text-anchor="middle">${name}</text>`;
  }).join(""));

  // what the relearned software answered for "c" with 75% of sensors broken
  const n = meta.attempts_per_character;
  art.name = svg(200, 104, data.states.c.levels["75"].relearned.guesses.slice(0, 3).map(([i, count], k) => {
    const ch = meta.characters[i], label = ch.length === 1 ? ch : "?", y = 8 + k * 28;
    return `<text class="big" x="14" y="${y + 15}" text-anchor="middle">${label}</text>
      <rect x="30" y="${y + 3}" width="130" height="14" rx="3" fill="${INK.line}"/>
      <rect class="grow" ${late(k, 0.2)} x="30" y="${y + 3}" width="${Math.max(4, count / n * 130)}" height="14" rx="3" fill="${k ? INK.muted : INK.signal}"/>
      <text x="168" y="${y + 15}">${count}/${n}</text>`;
  }).join("") + `<text x="100" y="101" text-anchor="middle">guesses for “c”, 75% broken</text>`);

  // the decoded stroke for "c", over the shape that was asked for
  const s = data.states.c, got = s.levels["0"].masked.stroke.p, all = [...s.template, ...got];
  const xs = all.map((p) => p[0]), ys = all.map((p) => p[1]);
  const lo = [Math.min(...xs), Math.min(...ys)], span = [Math.max(...xs) - lo[0], Math.max(...ys) - lo[1]];
  const k = Math.min(170 / span[0], 80 / span[1]);
  const map = (p) => [100 + (p[0] - lo[0] - span[0] / 2) * k, 50 - (p[1] - lo[1] - span[1] / 2) * k];
  art.draw = svg(200, 100, `<path d="${pts(s.template.map(map))}" fill="none" stroke="${INK.muted}" stroke-width="2" stroke-dasharray="2 6" stroke-linecap="round"/>
    <path class="draw loop" pathLength="1" d="${pts(got.map(map))}" fill="none" stroke="${INK.signal}" stroke-width="6" stroke-linecap="round" stroke-linejoin="round"/>`);
  return art;
}

const PERSON = "M6 0a3.2 3.2 0 1 1 0 6.4a3.2 3.2 0 1 1 0-6.4M2 8h8q2 0 2 2v7h-2.5v8h-7v-8H0v-7q0-2 2-2";
const people = svg(200, 72, Array.from({ length: 15 }, (_, i) =>
  `<path class="pop" ${late(i, 0.07)} d="${PERSON}" transform="translate(${8 + (i % 8) * 24} ${4 + Math.floor(i / 8) * 36})" fill="${INK.signal}"/>`).join(""));
const waffle = (lit, colour) => svg(200, 72, Array.from({ length: 100 }, (_, i) =>
  `<rect x="${(i % 20) * 10}" y="${Math.floor(i / 20) * 14 + 2}" width="8" height="11" rx="2" fill="${INK.line}"/>`
  + (i < lit ? `<rect class="pop" ${late(i, 0.012)} x="${(i % 20) * 10}" y="${Math.floor(i / 20) * 14 + 2}" width="8" height="11" rx="2" fill="${colour}"/>` : "")).join(""));
const icon = (d) => svg(32, 32, `<path d="${d}" fill="none" stroke="${INK.signal}" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/>`);
const ICONS = {
  fix: "M21 5a7 7 0 0 0-8 9L5 22a3 3 0 0 0 5 5l8-8a7 7 0 0 0 9-8l-5 4l-5-5z",
  fair: "M16 5v22M8 27h16M5 9h22M5 9l-4 9h8zM27 9l-4 9h8z",
  teach: "M2 12l14-6l14 6l-14 6zM8 15v8q8 6 16 0v-8M30 12v9",
};

export function buildStory(data) {
  const art = { ...method(data), people, quiet: waffle(36, INK.signal), loose: waffle(85, INK.broken) };
  for (const el of document.querySelectorAll("[data-art]")) el.innerHTML = art[el.dataset.art];
  for (const el of document.querySelectorAll("[data-icon]")) el.innerHTML = icon(ICONS[el.dataset.icon]);
}
