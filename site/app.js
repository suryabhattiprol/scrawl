import { INK, SAMPLES, fit, frames, layout, penColour, drawArrays, drawTrace, drawLetter, drawHero } from "./draw.js?v=9";
import { buildWall, updateWall, drawWall, showChart, showNotes } from "./views.js?v=9";
import { initTips } from "./tips.js?v=9";
import { buildStory } from "./story.js?v=9";

const $ = (id) => document.getElementById(id);
const GLYPH = { greaterThan: ">", comma: ",", apostrophe: "'", tilde: "~", questionMark: "?" };
const LEVELS = [0, 25, 50, 75, 85, 95];
const MODES = ["broken", "masked", "relearned"];
const STEPS = [["intro", "Start"], ["signals", "Signals"], ["write", "Writing"], ["damage", "Damage"],
  ["tell", "Warn it"], ["retrain", "Relearn"], ["wall", "All letters"], ["evidence", "Results"], ["method", "Method"], ["impact", "Impact"]];
const HINTS = {
  intro: "Use the arrow keys or the Next button",
  signals: "Point at or tap any sensor to see its signal",
  write: "Drag the slider to replay the letter slowly",
  damage: "Try breaking more or fewer sensors",
  tell: "Click the choices to compare",
  retrain: "Click the choices to compare",
  wall: "Click a drawing to open it",
  evidence: "Point at the chart to read a value",
  method: "Point at or tap a card for the technical detail",
  impact: "Each figure links to its source",
};
const SAMPLE_MS = 34, HOLD_MS = 1400;

const still = matchMedia("(prefers-reduced-motion: reduce)");
const query = new URLSearchParams(location.search);
const data = {};
const common = {};   // per loss level: what the untold decoder answers most
let fr, start = 0, silencedAt = 0, timer = 0, paused = null;
const state = { step: 0, letter: "c", from: 0, loss: 0, mode: "masked", pick: 0 };
const step = () => STEPS[state.step][0];

const load = (f) => fetch(`data/${f}.json`).then((r) => {
  if (!r.ok) throw new Error(`${f}.json: ${r.status}`);
  return r.json();
});

async function init() {
  const [meta, states, activity, evidence] = await Promise.all(["meta", "states", "activity", "evidence"].map(load));
  Object.assign(data, { meta, states, evidence, vmax: activity.vmax });
  data.activity = Object.fromEntries(Object.entries(activity.letters).map(
    ([c, b]) => [c, Uint8Array.from(atob(b), (x) => x.charCodeAt(0))]));
  fr = frames(data);
  for (const l of LEVELS) {
    const sum = {};
    for (const st of Object.values(states))
      for (const [i, c] of st.levels[l].broken.guesses) sum[i] = (sum[i] || 0) + c;
    const [i, top] = Object.entries(sum).sort((p, q) => q[1] - p[1])[0];
    if (top * 2 > meta.letters.length * meta.attempts_per_character) common[l] = +i;
  }
  state.letter = meta.letters.includes(query.get("letter")) ? query.get("letter") : meta.demo_order[0];
  state.pick = loudest(state.letter);

  for (const c of meta.letters) {
    const b = document.createElement("button");
    b.textContent = c;
    b.dataset.c = c;
    if (!states[c].levels["0"].masked.stroke.readable) {
      b.className = "faint";
      b.title = "Drawing not readable, even with all electrodes";
    }
    b.onclick = () => set({ letter: c });
    $("letters").append(b);
  }
  STEPS.forEach(([, name], i) => {
    const b = document.createElement("button");
    b.innerHTML = `<i></i><span>${name}</span>`;
    b.setAttribute("aria-label", name);
    b.onclick = () => go(i);
    $("rail").append(b);
  });
  for (const id of ["levels", "walllevels"]) for (const l of LEVELS) {
    const b = document.createElement("button");
    b.textContent = `${l}%`;
    b.dataset.loss = l;
    b.onclick = () => { clearTimeout(timer); set({ loss: l }); };
    $(id).append(b);
  }
  for (const b of document.querySelectorAll("[data-mode]")) b.onclick = () => { clearTimeout(timer); set({ mode: b.dataset.mode }); };
  buildWall(data, (c) => { const { loss, mode } = state; go(5); set({ letter: c, loss, mode }); clearTimeout(timer); });
  showNotes(data);
  buildStory(data);
  initTips(() => ({ data, state, step: step(), n: +$("time").value }));
  await document.fonts.ready;
  const at = STEPS.findIndex(([k]) => k === query.get("step"));
  go(Math.max(0, at));
  if (query.has("loss") || query.has("mode")) {
    clearTimeout(timer);
    set({ loss: LEVELS.includes(+query.get("loss")) ? +query.get("loss") : state.loss,
      mode: MODES.includes(query.get("mode")) ? query.get("mode") : state.mode });
  }
  requestAnimationFrame(tick);
}

/** Move to a step, with the small demonstration each one opens on. */
function go(i) {
  clearTimeout(timer);
  state.step = Math.max(0, Math.min(STEPS.length - 1, i));
  paused = null;
  const key = step(), later = (ms, change) => { timer = setTimeout(() => set(change), ms); };
  const lost = state.loss || 75;
  if (key === "signals" || key === "write" || key === "intro") set({ loss: 0, mode: "masked" });
  else if (key === "damage") { set({ loss: 0, mode: "broken" }); later(1100, { loss: 75 }); }
  else if (key === "tell") { set({ loss: lost, mode: "broken" }); later(1900, { mode: "masked" }); }
  else if (key === "retrain") { set({ loss: lost, mode: "masked" }); later(1900, { mode: "relearned" }); }
  else if (key === "wall") { set({ loss: lost, mode: "broken" }); later(2200, { mode: "relearned" }); }
  else set({});
  $("hint").textContent = HINTS[key];
  document.querySelector(".say").classList.remove("swap");
  void document.body.offsetWidth;
  document.querySelector(".say").classList.add("swap");
  if (key === "evidence") showChart(data, !still.matches);
  scrollTo(0, 0);
}

function set(change) {
  if (change.loss !== undefined && change.loss !== state.loss) {
    silencedAt = performance.now();
    state.from = state.loss;   // electrodes already dead here do not flash again
  }
  Object.assign(state, change);
  if (step() === "signals" && change.letter) state.pick = loudest(state.letter);
  start = performance.now();
  render();
}

const loudest = (letter) => {
  const a = data.activity[letter];
  let best = 0, top = -1;
  for (let e = 0; e < 192; e++) {
    let lo = 255, hi = 0;
    for (let i = 0; i <= SAMPLES; i++) { lo = Math.min(lo, a[i * 192 + e]); hi = Math.max(hi, a[i * 192 + e]); }
    if (hi - lo > top) { top = hi - lo; best = e; }
  }
  return best;
};

function copy() {
  const { letter, loss, mode } = state, ev = data.evidence, total = data.meta.electrodes.length;
  const lost = ev.channels_lost[ev.levels_percent.indexOf(loss)];
  const pct = (m) => Math.round(ev.accuracy[m][loss].mean * 100);
  const full = Math.round(ev.accuracy.masked[0].mean * 100);
  const n = data.meta.attempts_per_character;
  const med = (m) => ev.readable.by_condition[m][loss].readable_letters_median;
  // only claim it when retraining adds more readable drawings than telling does
  const drawsMore = () => med("relearned") - med("masked") > med("masked") - med("broken");
  switch (step()) {
    case "intro": return ["This is T5. He writes with his brain.",
      "A spinal cord injury in 2007 took almost all movement below his neck. Sensors in his brain let a computer read what he tries to do with his hand. What if some of them break?"];
    case "signals": return [`T5 tries to write “${letter}”. ${total} sensors listen.`,
      "Each sensor (an electrode) picks up nearby brain cells firing. A bigger dot means more firing."];
    case "write": return ["Software turns those signals into pen strokes.",
      "The dotted line is the shape T5 was asked to write. The solid line is what the software read from his brain."];
    case "damage": {
      if (!loss) return ["Now break some sensors.", "Real sensors can fail over time. Here we switch them off ourselves."];
      const all = data.states[letter].levels[loss].broken.guesses;
      const truth = data.meta.characters.indexOf(letter), same = common[loss];
      return [`${lost} of ${total} sensors break, and the software doesn’t know.`,
        same === undefined ? "It still listens to the broken ones, which now send nothing."
          : same === truth ? `Whatever the letter, it mostly answers “${letter}”, so getting ${all.find(([i]) => i === truth)?.[1]} of ${n} right here is not skill.`
          : `It still listens to the broken ones. Whatever the letter, it mostly answers “${data.meta.characters[same]}”.`];
    }
    case "tell":
      if (!loss) return ["Nothing is broken yet.", "Choose how many sensors to break."];
      if (mode === "broken") return ["What if the software knew which sensors broke?", "Same damage, same software."];
      if (mode === "masked") return [`Just telling it raises correct letters from ${pct("broken")}% to ${pct("masked")}%.`,
        `It ignores the broken sensors and learns nothing new. With no damage it scored ${full}%.`];
      return [`After relearning: ${pct("relearned")}% correct.`, "It practised again using only the working sensors."];
    case "retrain":
      if (!loss) return ["Nothing is broken yet.", "Choose how many sensors to break."];
      if (mode === "relearned") return [`Relearning raises correct letters to ${pct("relearned")}%${drawsMore() ? ", and helps the drawing far more" : ""}.`,
        "The catch: it needs new practice where the intended letter is known."];
      return ["Now let the software relearn.", `It practises again using the ${total - lost} sensors that still work.`];
    case "wall": return ["Which letters can still be read?", "A highlighted box means the drawing is clear enough to tell apart from other characters."];
    case "method": return ["How we did it", "Six stages, from the recordings to the two scores."];
    case "impact": return ["Why it matters", "If brain implants are to help people for years, they have to cope with losing sensors."];
    default: return ["Knowing what broke recovers most of the guessing. Clear drawings mostly need relearning.",
      "Letters guessed correctly as more sensors break. Higher is better."];
  }
}

function render() {
  const { letter, loss, mode } = state, key = step();
  document.body.dataset.step = key;
  const view = ["intro", "wall", "evidence", "method", "impact"].includes(key) ? key : "lab";
  for (const id of ["intro", "lab", "wall", "evidence", "method", "impact"]) $(id).hidden = id !== view;

  const [head, sub] = copy();
  $("headline").textContent = head;
  $("sub").textContent = sub;
  $("stepno").textContent = `Step ${state.step + 1} of ${STEPS.length}`;
  [...$("rail").children].forEach((b, i) => {
    b.classList.toggle("done", i < state.step);
    if (i === state.step) b.setAttribute("aria-current", "step"); else b.removeAttribute("aria-current");
  });
  $("prev").disabled = state.step === 0;
  $("next").disabled = state.step === STEPS.length - 1;
  $("nextname").textContent = STEPS[state.step + 1]?.[1] ?? "End";
  for (const b of document.querySelectorAll("[data-loss]")) b.setAttribute("aria-pressed", +b.dataset.loss === loss);
  for (const b of document.querySelectorAll("[data-mode]")) b.setAttribute("aria-pressed", !!loss && b.dataset.mode === mode);
  if (view === "wall") return updateWall(data, state);
  if (view !== "lab") return;

  for (const b of $("letters").children) b.setAttribute("aria-current", b.dataset.c === letter);
  $("arraycap").textContent = !loss ? "Bigger dot: more brain activity right now"
    : mode === "broken" ? "Red rings: broken, but the software still listens"
    : mode === "masked" ? "Yellow crosses: broken and ignored" : "Green dots: the working sensors it relearned from";
  const swatch = (colour, text, style = "solid") => `<span><i style="border-top:3px ${style} ${colour}"></i>${text}</span>`;
  const names = { broken: "software unaware", masked: "software told", relearned: "after relearning" };
  let legend = swatch(penColour(state), loss ? names[mode] : "read from his brain");
  if (loss && mode !== "broken") {
    const g = mode === "masked" ? "broken" : "masked";
    legend += swatch(INK[g] + "66", names[g]);
  }
  $("papertitle").textContent = key === "signals" ? "One sensor over time" : "What the software draws";
  $("legend").innerHTML = key === "signals" ? "Averaged over 27 tries, starting when he was told to write"
    : legend + swatch(INK.muted, "shape he was asked to write", "dotted");

  const n = data.meta.attempts_per_character, truth = data.meta.characters.indexOf(letter);
  const all = data.states[letter].levels[loss][mode].guesses;
  const shown = all.slice(0, 3);
  if (!shown.some(([i]) => i === truth)) shown[shown.length < 3 ? shown.length : 2] = all.find(([i]) => i === truth) || [truth, 0];
  $("guesses").innerHTML = shown.map(([i, count]) => {
    const ch = data.meta.characters[i];
    return `<li class="${i === truth ? "right" : ""}" aria-label="${ch}: ${count} of ${n}"><i style="height:${count / n * 100}%"></i><b>${GLYPH[ch] ?? ch}</b><span>${count}</span></li>`;
  }).join("");
  renderScore(loss, mode);
}

function renderScore(loss, mode) {
  const ev = data.evidence, pct = (m, l) => Math.round(ev.accuracy[m][l].mean * 100);
  const full = pct("masked", 0), rows = $("rows");
  const names = ["Software unaware", "Software told", "After relearning"];
  if (!rows.children.length) rows.innerHTML = MODES.map((m) =>
    `<div class="row"><span></span><div class="track"><i style="background:${INK[m]};width:0"></i><em></em></div><output></output></div>`).join("");
  [...rows.children].forEach((row, k) => {
    const on = loss ? k <= MODES.indexOf(mode) : k === 0;
    const v = loss ? pct(MODES[k], loss) : full;
    row.hidden = !loss && k > 0;
    row.querySelector("span").textContent = loss ? names[k] : "All sensors working";
    row.className = `row${on ? "" : " off"}${k === MODES.indexOf(mode) || !loss ? " now" : ""}`;
    const bar = row.querySelector("i");
    bar.style.background = loss ? INK[MODES[k]] : INK.signal;
    bar.style.width = on ? `${v}%` : "0";
    row.querySelector("em").style.left = `${full}%`;
    row.querySelector("output").textContent = on ? `${v}%` : "?";
    row.setAttribute("aria-label", loss ? `${names[k]}: ${on ? v + "%" : "not shown yet"}` : `all sensors: ${v}%`);
  });
}

function tick(now) {
  requestAnimationFrame(tick);
  const key = step();
  // a frame's timestamp can be slightly older than the start it follows
  const since = Math.max(0, now - start);
  const looping = (since % (SAMPLES * SAMPLE_MS + HOLD_MS)) / SAMPLE_MS;
  const n = still.matches ? SAMPLES : paused ?? Math.min(SAMPLES, looping);
  const out = still.matches ? 1 : Math.max(0, Math.min(1, (now - silencedAt) / 900));
  if (key === "intro") {
    // the hero cycles through the letters it draws best
    const span = SAMPLES * SAMPLE_MS + HOLD_MS, k = still.matches ? 0 : Math.floor(since / span);
    drawHero(...fit($("hero")), data, fr, data.meta.demo_order[k % 5], n, now, !still.matches);
  } else if (key === "wall") drawWall(data, fr, state, n);
  else if (!["evidence", "method", "impact"].includes(key)) {
    drawArrays(...fit($("arrays")), data, state, n, out, key === "signals" ? state.pick : null, still.matches ? 0 : now);
    const [g, w, h] = fit($("ink"));
    if (key === "signals") drawTrace(g, w, h, data, state.letter, state.pick, n);
    else drawLetter(g, [0, 0, w, h], data, fr, state, n);
    $("time").value = Math.floor(n);
    $("timeout").textContent = `${(Math.floor(n) * 0.02).toFixed(2)} s`;
  }
  $("play").innerHTML = paused === null ? "&#10073;&#10073;" : "&#9654;";
  $("play").setAttribute("aria-label", paused === null ? "Pause" : "Play");
}

function inspect(e) {
  if (step() !== "signals") return;
  const box = $("arrays").getBoundingClientRect();
  const { pos, pitch } = layout(data, box.width, box.height);
  const px = e.clientX - box.left, py = e.clientY - box.top;
  let best = null, dist = pitch;
  pos.forEach(([x, y], i) => {
    const d = Math.hypot(x - px, y - py);
    if (d < dist) { dist = d; best = i; }
  });
  if (best !== null) state.pick = best;
}

$("arrays").onpointermove = $("arrays").onpointerdown = inspect;
$("time").oninput = () => { paused = +$("time").value; };
$("play").onclick = () => {
  if (paused === null) paused = +$("time").value;
  else { start = performance.now() - (paused % SAMPLES) * SAMPLE_MS; paused = null; }
};
$("ink").onclick = () => { paused = null; start = performance.now(); };
$("prev").onclick = () => go(state.step - 1);
$("next").onclick = $("start").onclick = () => go(state.step + 1);
$("home").onclick = () => go(0);

addEventListener("keydown", (e) => {
  if (e.metaKey || e.ctrlKey || e.altKey || !fr) return;
  const k = e.key.toLowerCase(), key = step();
  if (e.target.type === "range" && k.startsWith("arrow")) return;
  const loss = (d) => {
    if (!["damage", "tell", "retrain", "wall"].includes(key)) return;
    clearTimeout(timer);
    set({ loss: LEVELS[Math.max(0, Math.min(LEVELS.length - 1, LEVELS.indexOf(state.loss) + d))] });
  };
  const act = { arrowright: () => go(state.step + 1), arrowleft: () => go(state.step - 1),
    arrowup: () => loss(1), arrowdown: () => loss(-1) }[k]
    || (/^[a-z]$/.test(k) && ["signals", "write", "damage", "tell", "retrain"].includes(key) && (() => set({ letter: k })));
  if (act) { e.preventDefault(); act(); }
});
addEventListener("resize", () => fr && step() === "evidence" && showChart(data, false));

init().catch((err) => {
  $("headline").textContent = "The recording did not load.";
  $("sub").textContent = `${err.message}. Serve this folder over HTTP, for example: python3 -m http.server`;
});
