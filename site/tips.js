// Small description boxes. All their text lives here.
import { layout, heroCells } from "./draw.js?v=10";

const $ = (id) => document.getElementById(id);
const MODE = {
  broken: ["Nothing about the damage", "The software was built with all sensors working. Broken ones now send zero, and it still trusts them. This is the worst case."],
  masked: ["Which sensors broke", "The software is told which sensors are dead and leaves them out. It does not practise again."],
  relearned: ["Relearned from the rest", "The software is trained again using only the working sensors. This needs new recordings where the intended letter is known."],
};
const STEPTIP = ["What the project is about.", "The raw brain activity.", "The activity turned into a drawing.",
  "What happens when sensors break.", "Tell the software which ones broke.", "Let the software practise again.",
  "All 26 drawings side by side.", "The numbers and the limits.", "How the numbers were produced.", "Why this matters outside the lab."];
const HERO = [
  ["Motor cortex", "The part of the brain that plans and controls movement. The two white squares mark the implant, in the area for the hand."],
  ["Two electrode arrays", "Each is about 4 mm wide and holds 96 electrodes, 192 in all. Each electrode picks up electrical spikes from nearby brain cells."],
  ["The decoder", "Software that has learned which activity patterns go with which pen movement. Here it is a simple linear model. The network drawing is only a symbol."],
  ["The letter", "The pen path the software reads out, drawn on a screen. His hand does not move."],
];

/** Each entry: what to match, and a function giving [title, text] or nothing. */
const RULES = [
  ["#hero", (el, e, c) => {
    const b = el.getBoundingClientRect(), [across, down] = heroCells(b.width, b.height);
    const i = Math.floor((e.clientY - b.top) / b.height * down) * across + Math.floor((e.clientX - b.left) / b.width * across);
    return HERO[Math.max(0, Math.min(3, i))];
  }],
  ["#arrays", (el, e, c) => {
    const b = el.getBoundingClientRect(), { pos, pitch } = layout(c.data, b.width, b.height);
    let hit = -1, near = pitch * 0.7;
    pos.forEach(([x, y], i) => {
      const d = Math.hypot(x - (e.clientX - b.left), y - (e.clientY - b.top));
      if (d < near) { near = d; hit = i; }
    });
    if (hit < 0) return ["The two sensor arrays", "Drawn in their true layout, with sensors 0.4 mm apart. Point at a single dot to read it."];
    const title = `${hit < 96 ? "Lateral" : "Medial"} array, sensor ${(hit % 96) + 1}`;
    const { loss, mode, letter } = c.state;
    if (c.data.meta.silenced[loss].includes(hit)) return [title,
      mode === "broken" ? "Broken. It sends zero, but the software still listens to it."
        : mode === "masked" ? "Broken, and the software knows to ignore it." : "Broken. It was left out when the software relearned."];
    const rate = c.data.activity[letter][c.n * 192 + hit] / 255 * c.data.vmax * 100;
    return [title, `Working. About ${Math.round(rate)} spikes per second at ${(c.n * 0.02).toFixed(2)} s while he tries to write “${letter}”.`];
  }],
  ["#ink", (el, e, c) => {
    if (c.step === "signals") return ["One sensor over time", "How fast brain cells near the circled sensor fire during the 1.5 seconds after he is told to write. Averaged over 27 tries."];
    const { letter, loss, mode } = c.state, s = c.data.states[letter].levels[loss][mode].stroke;
    return [`Drawing of “${letter}”`, `${s.readable ? "Clear enough to tell apart." : "Not clear enough to tell apart."} Shape match ${s.r.toFixed(2)} (1.00 is perfect). Its own shape ranks ${s.rank} of 31. Click to replay.`];
  }],
  ["[data-m]", (el) => ({
    data: ["The recordings", "T5 tried to write 31 characters, 27 times each. Public data from Willett and colleagues, one session. Each sensor counts spikes crossing a threshold, in 10 ms steps."],
    prep: ["Preparing the signal", "We keep the 1.5 seconds after he is told to write. Gaussian smoothing (30 ms) and 100 ms averages for naming; 40 ms smoothing sampled every 20 ms for drawing. Scaling is set from training data only."],
    break: ["Simulated damage", "We switch off 25% to 95% of the sensors in software. Each random order is nested: the sensors lost at 25% are also lost at 50%, and so on. All three situations get the same losses."],
    three: ["The three decoders", "Unaware, told, or relearned. Unaware: broken sensors read zero. Told: they are held at their usual average. Relearned: the model is fitted again on the working sensors."],
    name: ["Naming test", "It names single attempts it did not learn from. Ridge regression on 837 single attempts, 9-fold cross-validation. The penalty is chosen inside the training data. Guessing would score about 3%."],
    draw: ["Drawing test", "Each letter is drawn by software that never saw it. Ridge regression predicts pen speed from the average of 27 attempts, leaving one letter out. Readable: own shape in the top 3 of 31, with correlation of at least 0.60."],
  })[el.dataset.m]],
  ["[data-pin]", (el) => ({
    implant: ["Connectors on his head", "Small sockets fixed to the skull. Wires run from them to the two sensor arrays in the surface of his brain."],
    cable: ["Cables", "They carry the electrical signals from the implant to computers that process them."],
    tablet: ["The tablet", "In this study T5 controlled an ordinary tablet: typing, chatting and checking the weather."],
  })[el.dataset.pin]],
  [".implant h2", () => ["Sensors in T5’s brain", "A live replay of real recordings. Bigger, brighter dots mean the nearby cells are firing more."]],
  ["#papertitle", (el, e, c) => c.step === "signals"
    ? ["One sensor over time", "Each sensor's signal rises and falls in its own way. The software reads the combined pattern."]
    : ["What the software draws", "The solid line is decoded from the average of 27 tries. The dotted line is the shape he was asked to write."]],
  ["#arraycap, #legend", () => ["Key", "What the colours and symbols in this panel stand for."]],
  [".scrub", () => ["Replay", "Pause, or drag to move through the 1.5 seconds after he is told to write."]],
  [".damage h2", () => ["Broken sensors", "We switch off a random share of the 192 sensors. This is a simulation: the recordings themselves were made with all of them working."]],
  ["[data-loss]", (el, e, c) => {
    const l = +el.dataset.loss, ev = c.data.evidence;
    return [`${l}% broken`, l ? `${ev.channels_lost[ev.levels_percent.indexOf(l)]} of 192 sensors switched off.` : "All 192 sensors working."];
  }],
  ["[data-mode]", (el) => MODE[el.dataset.mode]],
  ["#modes h2", () => ["Three situations", "The damage is the same in all three. Only what the software knows changes."]],
  [".score h2", () => ["Letters guessed correctly", "A second program names each single try, out of 31 characters. Random guessing would get about 3%. The white mark shows the score with no damage."]],
  [".row", (el, e, c) => {
    const i = [...el.parentNode.children].indexOf(el), { loss } = c.state;
    if (!loss) return ["All sensors working", "The score before any damage."];
    const key = ["broken", "masked", "relearned"][i], a = c.data.evidence.accuracy[key][loss];
    return el.classList.contains("off") ? ["Not shown yet", `Choose “${MODE[key][0]}” to see this score.`]
      : [MODE[key][0], `Average of 30 random sets of broken sensors: ${Math.round(a.mean * 100)}%. Most fall between ${Math.round(a.p10 * 100)}% and ${Math.round(a.p90 * 100)}%.`];
  }],
  [".guess h2", () => ["Its guesses", "He tried each letter 27 times. These are the most common answers, with how many tries got each one. The white border marks the right answer."]],
  ["#guesses li", (el) => ["Guess", el.getAttribute("aria-label").replace(":", " was guessed in") + " tries."]],
  ["#letters button", (el) => [`Letter “${el.dataset.c}”`, el.classList.contains("faint")
    ? "Its drawing is not clear even with every sensor working." : "Its drawing is clear with every sensor working."]],
  ["#tiles button", (el, e, c) => {
    const s = c.data.states[el.dataset.c].levels[c.state.loss][c.state.mode].stroke;
    return [`Letter “${el.dataset.c}”`, `${s.readable ? "Readable" : "Not readable"}. Shape match ${s.r.toFixed(2)}, ranked ${s.rank} of 31. Click to open it.`];
  }],
  ["#count", () => ["Readable letters", "Across 30 random sets of broken sensors, the middle value is in the Results notes. Readable means the drawing is closer to its own shape than to most others. The top number is for the one set of broken sensors shown here."]],
  ["#plot", () => ["How to read the chart", "Left to right, more sensors break. Higher lines mean more letters guessed correctly. Shaded bands show how much results vary."]],
  ["#dropbtn", () => ["Another defence", "Software can also be trained from the start to expect random sensor failures."]],
  ["#notes summary", () => ["More detail", "Click to open or close."]],
  ["#rail button", (el) => [el.getAttribute("aria-label"), STEPTIP[[...el.parentNode.children].indexOf(el)]]],
  [".name", () => ["Scrawl", "Go back to the start."]],
];

export function initTips(context) {
  const box = $("tip");
  let timer = 0, owner = null;
  const hide = () => { clearTimeout(timer); box.hidden = true; owner?.removeAttribute("aria-describedby"); owner = null; };
  const find = (target) => {
    for (const [selector, make] of RULES) {
      const el = target.closest?.(selector);
      if (el) return [el, make];
    }
    return [];
  };
  const show = (el, make, at) => {
    const c = context();
    if (!c.data.evidence) return;
    const [title, text] = make(el, at, c) || [];
    if (!title) return hide();
    box.querySelector("b").textContent = title;
    box.querySelector("span").textContent = text;
    box.hidden = false;
    owner?.removeAttribute("aria-describedby");
    owner = el;
    el.setAttribute("aria-describedby", "tip");
    const w = box.offsetWidth, h = box.offsetHeight;
    box.style.left = `${Math.max(8, Math.min(innerWidth - w - 8, at.clientX - w / 2))}px`;
    box.style.top = `${at.clientY + 18 + h > innerHeight ? Math.max(8, at.clientY - h - 14) : at.clientY + 18}px`;
  };
  const point = (e) => {
    if (e.pointerType === "touch") return;
    const [el, make] = find(e.target);
    if (!el) return hide();
    const at = { clientX: e.clientX, clientY: e.clientY };
    clearTimeout(timer);
    if (owner === el) return show(el, make, at);   // follow the pointer across a canvas
    box.hidden = true;
    timer = setTimeout(() => show(el, make, at), 150);
  };
  addEventListener("pointerover", point);
  addEventListener("pointermove", point);
  document.documentElement.addEventListener("pointerleave", hide);
  // touch: tap something to read it, tap elsewhere to close. Buttons just act.
  addEventListener("pointerdown", (e) => {
    if (e.pointerType !== "touch") return;
    hide();
    const [el, make] = find(e.target);
    if (el && (!e.target.closest("button") || e.target.closest("#guesses, .pin, [data-m]"))) show(el, make, e);
  });
  addEventListener("focusin", (e) => {
    const [el, make] = find(e.target);
    if (!el || !e.target.matches(":focus-visible")) return;
    const b = e.target.getBoundingClientRect();
    show(el, make, { clientX: b.x + b.width / 2, clientY: b.bottom - 8 });
  });
  addEventListener("focusout", hide);
  addEventListener("scroll", hide, true);
  addEventListener("keydown", hide);
}
