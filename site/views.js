// The last two steps: all 26 drawings at once, and the evidence.
import { INK, SAMPLES, fit, drawLetter } from "./draw.js?v=6";

const $ = (id) => document.getElementById(id);
const pc = (v) => Math.round(v * 100);

export function buildWall(data, pick) {
  for (const c of data.meta.letters) {
    const b = document.createElement("button");
    b.dataset.c = c;
    b.innerHTML = `<span>${c}</span><canvas></canvas>`;
    b.onclick = () => pick(c);
    $("tiles").append(b);
  }
}

/** Marks which drawings are readable and writes the count. */
export function updateWall(data, s) {
  let ok = 0;
  for (const b of $("tiles").children) {
    const readable = data.states[b.dataset.c].levels[s.loss][s.mode].stroke.readable;
    ok += readable;
    b.classList.toggle("ok", readable);
    b.style.setProperty("--c", s.loss ? INK[s.mode] : INK.signal);
    b.setAttribute("aria-label", `${b.dataset.c}: ${readable ? "readable" : "not readable"}. Open this letter.`);
  }
  const median = s.loss ? data.evidence.readable.by_condition[s.mode][s.loss].readable_letters_median : null;
  $("count").innerHTML = `<b>${ok} of 26</b> readable`
    + (median === null ? "" : `<br>median of 30 random losses: ${median}`);
}

export function drawWall(data, fr, s, n) {
  for (const b of $("tiles").children) {
    const [g, w, h] = fit(b.lastElementChild);
    const letter = b.dataset.c;
    drawLetter(g, [0, 0, w, h], data, fr, { ...s, letter }, n,
      { template: false, ghost: false, width: Math.max(2, h * 0.035), dim: !b.classList.contains("ok") });
  }
}

const SERIES = [
  { key: "broken", name: "Software unaware", colour: INK.broken, band: true },
  { key: "masked", name: "Software told", colour: INK.masked, band: true },
  { key: "relearned", name: "After relearning", colour: INK.relearned, band: true },
  { key: "dropout_zero_broken", name: "Trained for dropouts, unaware", colour: INK.muted, dash: "8 5", extra: true },
  { key: "dropout_mean_masked", name: "Trained for dropouts, told", colour: "#ffffff", dash: "2 4", extra: true },
];
let dropout = false;

export function showChart(data, animate) {
  const ev = data.evidence, levels = ev.levels_percent, acc = ev.accuracy;
  $("dropbtn").onclick = () => { dropout = !dropout; showChart(data, false); };
  $("dropbtn").setAttribute("aria-pressed", dropout);
  const box = $("plot"), w = box.clientWidth, h = box.clientHeight;
  if (!w || !h) return;
  const series = SERIES.filter((c) => dropout || !c.extra);
  const m = { l: 44, r: 14, t: 16 + 20 * Math.ceil(series.length / (w > 560 ? 3 : 1)), b: 40 };
  const x = (l) => m.l + (l / 95) * (w - m.l - m.r);
  const y = (v) => m.t + (1 - v) * (h - m.t - m.b);
  const line = (key, stat) => levels.map((l, i) => `${i ? "L" : "M"}${x(l)} ${y(acc[key][l][stat])}`).join("");
  const text = (tx, ty, str, extra = "") => `<text x="${tx}" y="${ty}" fill="${INK.muted}" ${extra}>${str}</text>`;
  let s = "";
  for (const v of [0, 0.25, 0.5, 0.75, 1])
    s += `<line x1="${m.l}" x2="${w - m.r}" y1="${y(v)}" y2="${y(v)}" stroke="${INK.line}"/>${text(m.l - 8, y(v) + 4, `${v * 100}%`, 'text-anchor="end"')}`;
  for (const l of levels) s += text(x(l), h - m.b + 18, `${l}%`, 'text-anchor="middle"');
  s += text((w + m.l) / 2, h - 5, "sensors broken", 'text-anchor="middle"');
  s += `<line x1="${m.l}" x2="${w - m.r}" y1="${y(ev.chance)}" y2="${y(ev.chance)}" stroke="${INK.muted}" stroke-dasharray="2 5"/>${text(m.l + 8, y(ev.chance) - 6, "guessing, 3%")}`;
  for (const c of series.filter((c) => c.band))
    s += `<path d="${line(c.key, "p90")}${[...levels].reverse().map((l) => `L${x(l)} ${y(acc[c.key][l].p10)}`).join("")}Z" fill="${c.colour}" opacity=".13"/>`;
  series.forEach((c, i) => {
    s += `<path ${animate && c.band ? 'class="grow" pathLength="1"' : ""} d="${line(c.key, "mean")}" fill="none" stroke="${c.colour}" stroke-width="${c.band ? 3.5 : 2}" stroke-dasharray="${c.dash || "none"}" stroke-linejoin="round"/>`;
    if (c.band) for (const l of levels) s += `<circle cx="${x(l)}" cy="${y(acc[c.key][l].mean)}" r="4.5" fill="${c.colour}" stroke="${INK.bg}" stroke-width="2"/>`;
    const cols = w > 560 ? 3 : 1;
    const px = m.l + (i % cols) * ((w - m.l) / cols), py = 16 + 20 * Math.floor(i / cols);
    s += `<line x1="${px}" x2="${px + 24}" y1="${py - 4}" y2="${py - 4}" stroke="${c.colour}" stroke-width="3" stroke-dasharray="${c.dash || "none"}"/>${text(px + 31, py, c.name)}`;
  });
  s += `<line id="cross" y1="${m.t}" y2="${h - m.b}" stroke="${INK.text}" opacity="0"/>`;
  box.innerHTML = `<svg width="${w}" height="${h}" viewBox="0 0 ${w} ${h}" role="img" aria-label="Single attempts named correctly against electrodes lost">
    <style>.grow{stroke-dasharray:1;stroke-dashoffset:1;animation:grow 1.4s ease forwards}@keyframes grow{to{stroke-dashoffset:0}}</style>${s}</svg>`;

  const svg = box.firstElementChild;
  svg.onpointermove = svg.onpointerdown = (e) => {
    const px = e.clientX - svg.getBoundingClientRect().left;
    const l = levels.reduce((a, b) => (Math.abs(x(b) - px) < Math.abs(x(a) - px) ? b : a));
    const cross = svg.querySelector("#cross");
    cross.setAttribute("x1", x(l)); cross.setAttribute("x2", x(l));
    cross.setAttribute("opacity", ".5");
    $("readout").textContent = `${l}% broken: ${series.map((c) => `${c.name} ${pc(acc[c.key][l].mean)}%`).join(", ")}`;
  };
}

export function showNotes(data) {
  const ev = data.evidence, a = ev.accuracy, meta = data.meta;
  const at = (k) => pc(a[k][75].mean), gain = a.relearned_minus_masked[75];
  const med = (m) => ev.readable.by_condition[m][75].readable_letters_median;
  const tenth = (v) => (v * 100).toFixed(1);
  const sh = ev.shuffled, rule = ev.readable.rule;
  const link = (href, text) => `<a href="${href}" target="_blank" rel="noopener">${text}</a>`;
  const item = (title, body, open) => `<details name="note" ${open ? "open" : ""}><summary>${title}</summary><p>${body}</p></details>`;
  $("notes").innerHTML = [
    item("With 75% of sensors broken", `Letters guessed correctly: ${at("broken")}% if the software is unaware, ${at("masked")}% if it is told, ${at("relearned")}% after relearning. Letters with clear drawings, out of 26: ${med("broken")}, ${med("masked")}, ${med("relearned")} (middle value over 30 trials). Telling it recovers most of the guessing; drawing mostly needs relearning.`, true),
    item("How this was done", `Public recordings, 31 characters, 27 attempts each. A ridge classifier names single attempts. A linear decoder draws from the average of all 27. Electrodes are silenced at random, 30 times. A drawing is readable if its own template ranks in the top ${rule.max_rank} of 31 and shape correlation is at least ${rule.min_r.toFixed(2)}.`),
    item("What this does not show", `One participant. Electrode loss is simulated and decoding is offline. No claim about how long implants last or about clinical benefit. Retraining needs attempts where the intended letter is known. Drawings follow templates traced by someone else with a mouse. The site shows one typical random loss (number ${meta.shown_draw.draw + 1} of ${meta.shown_draw.of}).`),
    item("Tests we did not pass", `Retraining had to add 10 points over telling to pass; it added ${(gain.mean * 100).toFixed(1)} (${pc(gain.min)} to ${pc(gain.max)} across losses), and we went on anyway. Shuffled labels gave ${tenth(sh.mean)}%, below the preset ${tenth(sh.interval_low)} to ${tenth(sh.interval_high)}%, because shuffling across all attempts unbalances the folds.`),
    item("Another way to protect it", `A decoder trained to expect random dropouts, and never retrained, holds ${at("dropout_zero_broken")}% not told (dropouts as zeros) and ${at("dropout_mean_masked")}% told (dropouts as averages).`),
    item("Data and prior work", `${link("https://zenodo.org/records/4695519", "Willett and colleagues' recordings")} (CC0) and ${link("https://pmc.ncbi.nlm.nih.gov/articles/PMC8163299/", "their 2021 Nature paper")}. Photo of T5: ${link("https://doi.org/10.1371/journal.pone.0204566", "Nuyujukian and colleagues, 2018")} (CC0). On lost channels: ${link("https://doi.org/10.3389/fnins.2022.858377", "Vasko and colleagues")}, ${link("https://www.nature.com/articles/s41586-023-06377-x", "Willett 2023")}.`),
  ].join("");
}
