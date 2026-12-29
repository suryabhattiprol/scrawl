import { drawArrays, drawInk, frames, penColour, INK } from "./draw.js";
import { showEvidence } from "./evidence.js";

const $ = (id) => document.getElementById(id);
const GLYPH = { greaterThan: ">", comma: ",", apostrophe: "'", tilde: "~", questionMark: "?" };
const LEVELS = [0, 25, 50, 75, 85, 95];
const MODES = ["broken", "masked", "relearned"];
const ROWS = [["broken", "Dead, not told"], ["masked", "Told which are dead"], ["relearned", "Retrained on the rest"]];
const SAMPLE_MS = 40;     // 20 ms of recording shown in 40 ms: half speed
const HOLD_MS = 1600;

const still = matchMedia("(prefers-reduced-motion: reduce)");
const query = new URLSearchParams(location.search);
const data = {};
const common = {};   // per loss level: what the untold decoder answers most
let fr, start = 0, silencedAt = 0;
let frozen = query.has("t") ? Math.max(0, Math.min(75, +query.get("t") / 0.02 || 0)) : null;
const state = { letter: "c", from: 0, loss: 0, mode: "masked", view: "stage" };

const load = (f) => fetch(`data/${f}.json`).then((r) => {
  if (!r.ok) throw new Error(`${f}.json: ${r.status}`);
  return r.json();
});

async function init() {
  const [meta, states, activity, evidence] = await Promise.all(["meta", "states", "activity", "evidence"].map(load));
  data.meta = meta; data.states = states; data.evidence = evidence;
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
  if (LEVELS.includes(+query.get("loss"))) state.loss = +query.get("loss");
  state.mode = MODES.includes(query.get("mode")) ? query.get("mode") : state.loss ? "broken" : "masked";
  if (query.get("view") === "evidence") state.view = "evidence";

  for (const c of meta.demo_order) {
    const b = document.createElement("button");
    b.textContent = c;
    b.dataset.c = c;
    if (!states[c].levels["0"].masked.stroke.readable) {
      b.className = "faint";
      b.title = "Drawing not readable, even with all electrodes";
    }
    b.onclick = () => set({ letter: c });
    $("alphabet").append(b);
  }
  await document.fonts.ready;
  set({});
  requestAnimationFrame(tick);
}

function set(change) {
  if (change.loss !== undefined && change.loss !== state.loss) {
    silencedAt = performance.now();
    state.from = state.loss;   // electrodes already dead here do not fade again
  }
  Object.assign(state, change);
  start = performance.now();
  if (Object.keys(change).length) frozen = null;
  render();
}

const loseTo = (loss) => set({ loss, mode: loss ? "broken" : "masked", view: "stage" });
const stepLoss = (d) => loseTo(LEVELS[Math.max(0, Math.min(LEVELS.length - 1, LEVELS.indexOf(state.loss) + d))]);
const stepLetter = (d) => {
  const o = data.meta.demo_order;
  set({ letter: o[(o.indexOf(state.letter) + d + o.length) % o.length] });
};
// M and R act on lost electrodes; with none lost yet they lose 75% first.
const mask = () => set({ loss: state.loss || 75, mode: state.loss && state.mode === "masked" ? "broken" : "masked", view: "stage" });
const relearn = () => set({ loss: state.loss || 75, mode: state.loss && state.mode === "relearned" ? "masked" : "relearned", view: "stage" });
const toggleEvidence = () => set({ view: state.view === "stage" ? "evidence" : "stage" });
const next = () => (!state.loss ? loseTo(75) : state.mode === "broken" ? mask() : state.mode === "masked" ? relearn() : loseTo(0));

function render() {
  const { letter, loss, mode, view } = state;
  $("stage").hidden = view !== "stage";
  $("evidence").hidden = view !== "evidence";
  $("evbtn").hidden = view === "evidence";
  if (view === "evidence") return showEvidence(data);

  const ev = data.evidence, li = ev.levels_percent.indexOf(loss);
  const lost = ev.channels_lost[li], total = data.meta.electrodes.length;
  const pct = (m, l = loss) => Math.round(ev.accuracy[m][l].mean * 100);
  const full = pct("masked", 0);

  const med = (m) => ev.readable.by_condition[m][loss].readable_letters_median;
  // drawings need retraining when it adds more readable letters than telling does
  const drawings = loss && med("relearned") - med("masked") > med("masked") - med("broken");
  const truth = data.meta.characters.indexOf(letter);
  const all = data.states[letter].levels[loss][mode].guesses;
  const n = data.meta.attempts_per_character;

  let head, sub;
  if (!loss) {
    head = `A paralysed man tried to write “${letter}”. A decoder draws it from his brain activity.`;
    sub = `${total} electrodes in his motor cortex. Now take some away.`;
  } else if (mode === "broken") {
    head = `${lost} of ${total} electrodes die, and nobody tells the decoder.`;
    const same = common[loss];
    const hits = all.find(([i]) => i === truth)?.[1];
    sub = same === undefined ? "It goes on listening to them and reads zeros."
      : same === truth ? `Across all letters it mostly answers “${letter}”, so ${hits} of ${n} here is not skill.`
      : `It reads zeros. Across all letters it mostly answers “${data.meta.characters[same]}”.`;
  } else if (mode === "masked") {
    const back = (pct("masked") - pct("broken")) / (full - pct("broken"));
    head = "Now it is told which electrodes are dead.";
    sub = `Same decoder. Naming gets ${back > 0.5 ? "most" : "only part"} of its loss back.`
      + (drawings ? " Readable drawings mostly need retraining." : "");
  } else {
    const gain = pct("relearned") - pct("masked");
    head = `For naming, retraining on the ${total - lost} survivors adds ${gain < 2 ? "almost nothing" : gain < 20 ? "a little more" : "more"}.`;
    sub = (drawings ? "Drawings need it far more. " : "") + "It needs attempts where the intended letter is known.";
  }
  $("headline").textContent = head;
  $("sub").textContent = sub;

  $("arraycap").textContent = !loss ? `Dot size: recorded activity at this instant, averaged over ${n} attempts`
    : mode === "broken" ? "Red rings: dead, still being read as zero"
    : mode === "masked" ? "Crosses: dead and ignored" : "Crosses: dead. Green: what it relearned from";

  const key = (colour, text, dashed) => `<span><i style="border-top-color:${colour};${dashed ? "border-top-style:dotted" : ""}"></i>${text}</span>`;
  const names = { broken: "not told", masked: "told", relearned: "retrained" };
  let legend = key(penColour(state), loss ? `decoded, ${names[mode]}` : "decoded");
  if (loss && mode !== "broken") {
    const g = mode === "masked" ? "broken" : "masked";
    legend += key(INK[g] + "66", names[g]);
  }
  $("legend").innerHTML = legend + key(INK.pencil, "traced template", true);

  const shown = all.slice(0, 3);
  if (!shown.some(([i]) => i === truth)) shown[shown.length < 3 ? shown.length : 2] = all.find(([i]) => i === truth) || [truth, 0];
  $("guesses").innerHTML = shown.map(([i, count]) => {
    const ch = data.meta.characters[i];
    return `<li class="${i === truth ? "right" : ""}" aria-label="${ch}: ${count} of ${n} attempts"><b>${GLYPH[ch] ?? ch}</b>
      <span class="ticks">${Array.from({ length: n }, (_, k) => `<i class="${k < count ? "on" : ""}"></i>`).join("")}</span>
      <span>${count} of ${n}</span></li>`;
  }).join("");

  renderMeasure(pct, full, loss, mode, lost, total);

  $("lossout").textContent = `${loss}% lost`;
  $("less").disabled = loss === 0;
  $("more").disabled = loss === LEVELS.at(-1);
  $("break").innerHTML = loss ? `Not told <kbd>&#8593;&#8595;</kbd>` : `Silence 75% <kbd>&#8593;&#8595;</kbd>`;
  const pressed = { break: loss && mode === "broken", mask: loss && mode === "masked", relearn: loss && mode === "relearned" };
  const nextId = !loss ? "break" : mode === "broken" ? "mask" : mode === "masked" ? "relearn" : null;
  for (const id of Object.keys(pressed)) {
    $(id).setAttribute("aria-pressed", !!pressed[id]);
    $(id).classList.toggle("next", id === nextId);
  }
  for (const b of $("alphabet").children) b.setAttribute("aria-current", b.dataset.c === letter);
}

function renderMeasure(pct, full, loss, mode, lost, total) {
  const at = MODES.indexOf(mode);
  const rows = loss ? ROWS : [["ink", `All ${total} working`]];
  if ($("rows").children.length !== rows.length) {
    $("rows").innerHTML = rows.map(() => `<div class="row"><span></span><div class="track"><i></i><i></i><div class="full"></div><em class="gain"></em></div><output></output></div>`).join("");
  }
  rows.forEach(([m, name], k) => {
    const row = $("rows").children[k], [base, add] = row.querySelectorAll("i"), gain = row.querySelector(".gain");
    const on = !loss || k <= at;
    const v = loss ? pct(m) : full;
    const prev = loss && k ? pct(ROWS[k - 1][0]) : 0;
    row.className = `row${on ? "" : " off"}${loss && k === at ? " now" : ""}`;
    row.querySelector("span").textContent = name;
    row.querySelector("output").textContent = on ? `${v}%` : ["", "M", "R"][k];
    const colour = INK[m];
    // pale: what was already there; solid: what this step adds
    base.style.cssText = `left:0;width:${k ? Math.min(prev, v) : v}%;background:${colour};opacity:${k ? 0.25 : 1}`;
    add.style.cssText = `left:${prev}%;width:${k ? Math.max(0, v - prev) : 0}%;background:${colour}`;
    row.querySelector(".full").style.left = `${full}%`;
    gain.textContent = on && k ? `+${v - prev}` : "";
    gain.style.left = `calc(${Math.max(v, prev)}% + .5em)`;
    gain.style.color = colour;
    // keep the gain clear of the dashed line
    if (Math.max(v, prev) > full - 14) gain.style.left = `calc(${full}% + .4em)`;
  });
  $("mtitle").textContent = loss
    ? `Single attempts named correctly with ${lost} electrodes dead`
    : "Single attempts named correctly";
  $("mnote").textContent = `${loss ? "Mean of 30 random losses. " : ""}Dashed line: all electrodes, ${full}%. Guessing: 3%.`;
}

function fit(canvas) {
  const w = canvas.clientWidth, h = canvas.clientHeight, d = Math.min(2, devicePixelRatio || 1);
  if (canvas.width !== Math.round(w * d) || canvas.height !== Math.round(h * d)) {
    canvas.width = Math.round(w * d);
    canvas.height = Math.round(h * d);
  }
  const g = canvas.getContext("2d");
  g.setTransform(d, 0, 0, d, 0, 0);
  return [g, w, h];
}

function frame(n, out) {
  drawArrays(...fit($("arrays")), data, state, n, out);
  drawInk(...fit($("ink")), data, fr, state, n);
}

function tick(now) {
  requestAnimationFrame(tick);
  if (state.view !== "stage") return;
  if (frozen !== null) return frame(frozen, 1);
  if (still.matches) return frame(75, 1);
  const n = Math.min(75, ((now - start) % (75 * SAMPLE_MS + HOLD_MS)) / SAMPLE_MS);
  frame(n, Math.min(1, (now - silencedAt) / 700));
}

$("less").onclick = () => stepLoss(-1);
$("more").onclick = () => stepLoss(1);
$("break").onclick = () => loseTo(state.loss || 75);
$("mask").onclick = mask;
$("relearn").onclick = relearn;
$("prev").onclick = () => stepLetter(-1);
$("next").onclick = () => stepLetter(1);
$("ink").onclick = () => set({});
$("evbtn").onclick = $("back").onclick = toggleEvidence;

addEventListener("keydown", (e) => {
  if (e.metaKey || e.ctrlKey || e.altKey || !fr) return;
  const k = e.key.toLowerCase();
  const stage = state.view === "stage";
  // Enter and space on a focused control keep their normal meaning
  if ((k === "enter" || k === " ") && e.target.closest?.("button, a")) return;
  const act = {
    e: toggleEvidence, m: mask, r: relearn,
    escape: () => !stage && toggleEvidence(),
    arrowleft: () => stage && stepLetter(-1), arrowright: () => stage && stepLetter(1),
    arrowup: () => stage && stepLoss(1), arrowdown: () => stage && stepLoss(-1),
    enter: () => stage && next(), " ": () => stage && set({}),
  }[k];
  if (act) { e.preventDefault(); act(); }
});
addEventListener("resize", () => fr && state.view === "evidence" && showEvidence(data));

init().catch((err) => {
  $("headline").textContent = "The recording did not load.";
  $("sub").textContent = `${err.message}. Serve this folder over HTTP, for example: python3 -m http.server`;
});
