import { INK } from "./draw.js";

const $ = (id) => document.getElementById(id);
const SERIES = [
  { key: "broken", name: "Not told", colour: INK.broken, band: true },
  { key: "masked", name: "Told which are dead", colour: INK.masked, band: true },
  { key: "relearned", name: "Retrained", colour: INK.relearned, band: true },
  { key: "dropout_zero_broken", name: "Dropout-trained (zeros), not told", colour: INK.soft, dash: "7 4" },
  { key: "dropout_mean_masked", name: "Dropout-trained (mean), told", colour: INK.soft, dash: "2 3" },
];
const pc = (v) => Math.round(v * 100);
let tableOn = false;

export function showEvidence(data) {
  const ev = data.evidence, levels = ev.levels_percent, acc = ev.accuracy;
  $("tablebtn").onclick = () => { tableOn = !tableOn; showEvidence(data); };
  $("tablebtn").textContent = tableOn ? "Show chart" : "Show table";
  $("plot").hidden = tableOn;
  $("table").hidden = !tableOn;
  notes(ev, data.meta);

  $("table").innerHTML = `<table><tr><th>Mean accuracy</th>${levels.map((l) => `<th>${l}% lost</th>`).join("")}</tr>${SERIES.map(
    (s) => `<tr><td>${s.name}</td>${levels.map((l) => `<td>${pc(acc[s.key][l].mean)}%</td>`).join("")}</tr>`).join("")}</table>`;
  if (tableOn) return;

  const box = $("plot"), w = box.clientWidth, h = box.clientHeight;
  if (!w || !h) return;
  const fs = parseFloat(getComputedStyle(box).fontSize);
  // legend rows first, so the plot starts below them
  const places = [];
  let lx = 0, ly = fs;
  for (const c of SERIES) {
    const need = 30 + c.name.length * fs * 0.5 + 16;
    if (lx + need > w && lx) { lx = 0; ly += fs * 1.25; }
    places.push([lx, ly]);
    lx += need;
  }
  const m = { l: 42, r: 12, t: ly + fs * 1.2, b: 38 };
  const x = (l) => m.l + (l / 95) * (w - m.l - m.r);
  const y = (v) => m.t + (1 - v) * (h - m.t - m.b);
  const line = (key, stat) => levels.map((l, i) => `${i ? "L" : "M"}${x(l)} ${y(acc[key][l][stat])}`).join("");
  const text = (tx, ty, str, extra = "") => `<text x="${tx}" y="${ty}" fill="${INK.soft}" ${extra}>${str}</text>`;
  const rule = (v, str, dash) => `<line x1="${m.l}" x2="${w - m.r}" y1="${y(v)}" y2="${y(v)}" stroke="${INK.pencil}" stroke-dasharray="${dash}"/>${text(m.l + 6, y(v) - 4, str, 'font-size=".92em"')}`;

  let s = "";
  for (const v of [0, 0.25, 0.5, 0.75, 1])
    s += `<line x1="${m.l}" x2="${w - m.r}" y1="${y(v)}" y2="${y(v)}" stroke="${INK.rule}"/>${text(m.l - 6, y(v) + 4, `${v * 100}%`, 'text-anchor="end"')}`;
  for (const l of levels) s += text(x(l), h - m.b + 17, `${l}%`, 'text-anchor="middle"');
  s += text((w + m.l) / 2, h - 5, "electrodes silenced", 'text-anchor="middle"');
  s += rule(ev.preparatory_activity.value, `Before the go cue: ${pc(ev.preparatory_activity.value)}% (not chance)`, "1 5");
  s += rule(ev.shuffled.mean, `Shuffled labels: ${(ev.shuffled.mean * 100).toFixed(1)}%`, "none");
  for (const c of SERIES.filter((c) => c.band))
    s += `<path d="${line(c.key, "p90")}${[...levels].reverse().map((l) => `L${x(l)} ${y(acc[c.key][l].p10)}`).join("")}Z" fill="${c.colour}" opacity=".12"/>`;
  for (const c of SERIES) {
    s += `<path d="${line(c.key, "mean")}" fill="none" stroke="${c.colour}" stroke-width="${c.band ? 2.5 : 1.6}" stroke-dasharray="${c.dash || "none"}" stroke-linejoin="round"/>`;
    if (c.band) for (const l of levels) s += `<circle cx="${x(l)}" cy="${y(acc[c.key][l].mean)}" r="4" fill="${c.colour}" stroke="${INK.paper}" stroke-width="2"/>`;
  }
  SERIES.forEach((c, i) => {
    const [px, py] = places[i];
    s += `<line x1="${px}" x2="${px + 24}" y1="${py - 4}" y2="${py - 4}" stroke="${c.colour}" stroke-width="3" stroke-dasharray="${c.dash || "none"}"/>${text(px + 30, py, c.name)}`;
  });
  s += `<line id="cross" y1="${m.t}" y2="${h - m.b}" stroke="${INK.ink}" opacity="0"/>`;
  box.innerHTML = `<svg viewBox="0 0 ${w} ${h}" role="img" aria-label="Accuracy against electrodes silenced">${s}</svg>`;

  const svg = box.firstChild;
  svg.onpointermove = svg.onpointerdown = (e) => {
    const px = e.clientX - svg.getBoundingClientRect().left;
    const l = levels.reduce((a, b) => (Math.abs(x(b) - px) < Math.abs(x(a) - px) ? b : a));
    const cross = svg.querySelector("#cross");
    cross.setAttribute("x1", x(l)); cross.setAttribute("x2", x(l));
    cross.setAttribute("opacity", ".4");
    $("readout").textContent = `${l}% silenced: ${SERIES.map((c) => `${c.name} ${pc(acc[c.key][l].mean)}%`).join(", ")}`;
  };
}

function notes(ev, meta) {
  const a = ev.accuracy, at = (k) => pc(a[k][75].mean);
  const gain = a.relearned_minus_masked[75];
  const points = (v) => Math.round(v * 100);
  const med = (m) => ev.readable.by_condition[m][75].readable_letters_median;
  const tenth = (v) => (v * 100).toFixed(1);
  const sh = ev.shuffled, rule = ev.readable.rule;
  const link = (href, text) => `<a href="${href}" target="_blank" rel="noopener">${text}</a>`;
  $("notes").innerHTML = [
    `<p><b>Naming, at 75% lost.</b> Being told which electrodes died takes accuracy from ${at("broken")}% to ${at("masked")}%. Retraining takes it to ${at("relearned")}%: ${points(gain.mean)} points more (${points(gain.min)} to ${points(gain.max)} across 30 losses). The pass mark set for that gain was 10 points and it came in at ${(gain.mean * 100).toFixed(1)}.</p>`,
    `<p><b>Retraining is not the only remedy.</b> A decoder trained to expect random dropouts, never retrained afterwards, holds ${at("dropout_zero_broken")}% without being told (dropouts as zeros) and ${at("dropout_mean_masked")}% when told (dropouts as averages).</p>`,
    `<p><b>Drawings.</b> ${meta.readable_letters_all_channels} of 26 are readable with all electrodes. At 75% lost, the median count over 30 losses is ${med("broken")} not told, ${med("masked")} told, ${med("relearned")} retrained, so drawings mostly need retraining. Readable: its own template ranks in the top ${rule.max_rank} of 31 and shape correlation is at least ${rule.min_r.toFixed(2)}.</p>`,
    `<p><b>A check missed.</b> Shuffled labels gave ${tenth(sh.mean)}%, below the preset ${tenth(sh.interval_low)} to ${tenth(sh.interval_high)}%. Shuffling across all attempts unbalances the folds.</p>`,
    `<p><b>Limits.</b> One participant. Electrode loss is simulated and decoding is offline. No claim about how long implants last or about clinical benefit. Drawings follow templates traced by someone else with a mouse. The screen shows one typical random loss (number ${meta.shown_draw.draw + 1} of ${meta.shown_draw.of}).</p>`,
    `<p>Data: ${link("https://zenodo.org/records/4695519", "Willett and colleagues")} (CC0), from ${link("https://pmc.ncbi.nlm.nih.gov/articles/PMC8163299/", "their 2021 Nature paper")}. Related work on lost channels: ${link("https://doi.org/10.3389/fnins.2022.858377", "Vasko and colleagues")}, ${link("https://www.nature.com/articles/s41586-023-06377-x", "Willett 2023")}.</p>`,
  ].join("");
}
