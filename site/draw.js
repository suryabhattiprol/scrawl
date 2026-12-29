// All canvas drawing. Every function is a pure function of (data, state, time).

export const INK = { bg: "#0f1622", line: "#2b3850", text: "#e9eef6", muted: "#98a6bd", signal: "#6cb4f5",
  broken: "#ee7078", masked: "#e3b261", relearned: "#59c49c" };
export const SAMPLES = 75;          // 0..75 on the neural clock, 20 ms apart

/** Colour of what the decoder writes in this state. */
export const penColour = (s) => (s.loss === 0 ? INK.signal : INK[s.mode]);

export function fit(canvas) {
  const w = canvas.clientWidth, h = canvas.clientHeight, d = Math.min(2, devicePixelRatio || 1);
  if (canvas.width !== Math.round(w * d) || canvas.height !== Math.round(h * d)) {
    canvas.width = Math.round(w * d);
    canvas.height = Math.round(h * d);
  }
  const g = canvas.getContext("2d");
  g.setTransform(d, 0, 0, d, 0, 0);
  g.clearRect(0, 0, w, h);
  return [g, w, h];
}

/** One scale for every letter, so relative size stays true. */
export function frames(data) {
  const out = {};
  let half = 0;
  for (const [ch, st] of Object.entries(data.states)) {
    const xs = st.template.map((p) => p[0]), ys = st.template.map((p) => p[1]);
    const c = [(Math.min(...xs) + Math.max(...xs)) / 2, (Math.min(...ys) + Math.max(...ys)) / 2];
    out[ch] = c;
    for (const p of [...st.template, ...st.levels["0"].masked.stroke.p])
      half = Math.max(half, Math.abs(p[0] - c[0]), Math.abs(p[1] - c[1]));
  }
  return { centre: out, half };
}

/** Recorded activity of electrode e at time n, 0..1. */
const activity = (data, letter, e, n) => {
  const a = data.activity[letter];
  const i = Math.max(0, Math.min(SAMPLES, Math.floor(n))), j = Math.min(SAMPLES, i + 1);
  const f = Math.max(0, Math.min(1, n - i));
  return (a[i * 192 + e] * (1 - f) + a[j * 192 + e] * f) / 255;
};

const sprites = {};
/** A soft glow, drawn once per colour: much cheaper than shadowBlur on 192 dots. */
function glow(g, x, y, r, colour, alpha = 1) {
  let s = sprites[colour];
  if (!s) {
    s = sprites[colour] = document.createElement("canvas");
    s.width = s.height = 64;
    const c = s.getContext("2d"), f = c.createRadialGradient(32, 32, 0, 32, 32, 32);
    f.addColorStop(0, colour);
    f.addColorStop(0.3, colour + "33");
    f.addColorStop(1, colour + "00");
    c.fillStyle = f;
    c.fillRect(0, 0, 64, 64);
  }
  g.globalAlpha = alpha;
  g.drawImage(s, x - r, y - r, r * 2, r * 2);
  g.globalAlpha = 1;
}

const dot = (g, x, y, r, colour, alpha = 1) => {
  g.globalAlpha = alpha;
  g.fillStyle = colour;
  g.beginPath();
  g.arc(x, y, Math.max(0, r), 0, 7);
  g.fill();
  g.globalAlpha = 1;
};

/** Where the 192 electrodes sit in a w by h box, at their true 0.4 mm pitch. */
export function layout(data, w, h) {
  const stack = h > w * 1.1;                        // tall box: one array above the other
  const gap = 16, label = 18;
  const side = stack ? Math.min(w, (h - gap) / 2 - label) : Math.min((w - gap) / 2, h - label);
  const pitch = side / 10.6;
  const boxes = [0, 1].map((a) => stack
    ? [(w - side) / 2, (h - 2 * (side + label) - gap) / 2 + a * (side + label + gap)]
    : [(w - 2 * side - gap) / 2 + a * (side + gap), (h - side - label) / 2]);
  const pos = data.meta.electrodes.map(([a, mx, my]) =>
    [boxes[a][0] + side / 2 + (mx - 1.8) / 0.4 * pitch, boxes[a][1] + side / 2 - (my - 1.8) / 0.4 * pitch]);
  return { side, pitch, boxes, pos };
}

/** `out` (0..1) sweeps through electrodes being silenced. `pick` is the inspected one. */
export function drawArrays(g, w, h, data, s, n, out = 1, pick = null, clock = 0) {
  const { side, pitch, boxes, pos } = layout(data, w, h);
  if (side <= 20) return;
  const dead = new Set(data.meta.silenced[s.loss]), was = new Set(data.meta.silenced[s.from ?? 0]);
  const r = pitch * 0.46;
  boxes.forEach(([x, y], a) => {
    g.strokeStyle = INK.line;
    g.lineWidth = 1.5;
    g.beginPath();
    g.roundRect(x, y, side, side, 14);
    g.stroke();
    g.fillStyle = INK.muted;
    g.font = "12px Atkinson, sans-serif";
    g.textAlign = "center";
    g.textBaseline = "top";
    g.fillText(`${data.meta.arrays[a]} array, 4 mm`, x + side / 2, y + side + 5);
  });

  pos.forEach(([x, y], e) => {
    const fresh = dead.has(e) && !was.has(e);
    const gone = dead.has(e) && (was.has(e) || out * 192 >= e);
    if (gone && s.mode === "broken") {
      const pulse = 0.55 + 0.45 * Math.sin(clock / 260 + e);
      g.strokeStyle = INK.broken;
      g.lineWidth = Math.max(1.2, r * 0.2);
      g.globalAlpha = 0.45 + 0.55 * pulse;
      g.beginPath();
      g.arc(x, y, r * 0.55, 0, 7);
      g.stroke();
      g.globalAlpha = 1;
    } else if (gone) {
      const q = r * 0.3;
      g.strokeStyle = s.mode === "masked" ? INK.masked : "#5d6b84";
      g.lineWidth = 1.4;
      g.globalAlpha = 0.7;
      g.beginPath();
      g.moveTo(x - q, y - q); g.lineTo(x + q, y + q);
      g.moveTo(x + q, y - q); g.lineTo(x - q, y + q);
      g.stroke();
      g.globalAlpha = 1;
    } else {
      const v = activity(data, s.letter, e, n);
      const colour = s.loss && s.mode === "relearned" ? INK.relearned : INK.signal;
      const k = Math.min(1, Math.sqrt(v * 1.5));
      glow(g, x, y, r * (0.6 + 1.2 * k), colour, 0.35 * k);
      dot(g, x, y, r * (0.2 + 0.5 * k), colour, 0.4 + 0.6 * k);
    }
    // a flash as each electrode goes out
    const since = out * 192 - e;
    if (fresh && out < 1 && since >= 0 && since < 36) {
      g.strokeStyle = INK.broken;
      g.lineWidth = 2;
      g.globalAlpha = 1 - since / 36;
      g.beginPath();
      g.arc(x, y, r * (0.6 + since / 14), 0, 7);
      g.stroke();
      g.globalAlpha = 1;
    }
  });

  if (pick !== null) {
    const [x, y] = pos[pick];
    g.strokeStyle = "#ffffff";
    g.lineWidth = 2;
    g.beginPath();
    g.arc(x, y, r * 1.25, 0, 7);
    g.stroke();
  }
}

/** One electrode over the 1.5 s of the letter. */
export function drawTrace(g, w, h, data, letter, e, n) {
  const hz = data.vmax * 100;                       // counts per 10 ms to per second
  const vals = Array.from({ length: SAMPLES + 1 }, (_, i) => data.activity[letter][i * 192 + e] / 255 * hz);
  const top = Math.max(20, Math.ceil(Math.max(...vals) / 20) * 20);
  const m = { l: 36, r: 12, t: 34, b: 30 };
  const x = (i) => m.l + (i / SAMPLES) * (w - m.l - m.r);
  const y = (v) => h - m.b - (v / top) * (h - m.t - m.b);
  g.font = "12px Atkinson, sans-serif";
  g.textBaseline = "middle";
  g.lineWidth = 1;
  for (const v of [0, top / 2, top]) {
    g.strokeStyle = INK.line;
    g.beginPath(); g.moveTo(m.l, y(v)); g.lineTo(w - m.r, y(v)); g.stroke();
    g.fillStyle = INK.muted;
    g.textAlign = "right";
    g.fillText(v, m.l - 6, y(v));
  }
  g.textAlign = "center";
  for (const t of [0, 0.5, 1, 1.5]) g.fillText(`${t} s`, x(t / 0.02), h - m.b + 14);
  g.fillStyle = INK.text;
  g.textAlign = "left";
  g.fillText(`${data.meta.arrays[e < 96 ? 0 : 1]} array, sensor ${(e % 96) + 1}: spikes per second`, m.l, 14);

  const path = (to) => {
    g.beginPath();
    for (let i = 0; i <= to; i++) g[i ? "lineTo" : "moveTo"](x(i), y(vals[i]));
  };
  g.lineJoin = "round";
  g.strokeStyle = "#6cb4f544";
  g.lineWidth = 2;
  path(SAMPLES); g.stroke();
  const at = Math.floor(n);
  g.strokeStyle = INK.signal;
  g.lineWidth = 3;
  path(at); g.stroke();
    dot(g, x(at), y(vals[at]), 4, "#ffffff");
}

/** Draw pts up to fractional index n; slow pen movement leaves a wider line. Returns the pen tip. */
function trace(g, pts, map, n, width) {
  const last = Math.min(pts.length - 1, n);
  if (last <= 0) return null;
  const speed = pts.map((p, i) => (i ? Math.hypot(p[0] - pts[i - 1][0], p[1] - pts[i - 1][1]) : 0));
  const top = Math.max(...speed) || 1;
  let end = map(pts[0]);
  for (let i = 1; i <= Math.ceil(last); i++) {
    const f = Math.min(1, last - (i - 1));
    const a = pts[i - 1], b = pts[i];
    const from = map(a);
    end = map([a[0] + (b[0] - a[0]) * f, a[1] + (b[1] - a[1]) * f]);
    g.lineWidth = width * (1.15 - 0.5 * (speed[i] / top));
    g.beginPath();
    g.moveTo(...from);
    g.lineTo(...end);
    g.stroke();
  }
  return end;
}

/** The letter, fitted into the box (x, y, w, h). */
export function drawLetter(g, box, data, fr, s, n, { template = true, ghost = true, width, dim = false } = {}) {
  const [bx, by, w, h] = box;
  const st = data.states[s.letter], c = fr.centre[s.letter];
  const level = st.levels[s.loss];
  const other = !ghost || s.loss === 0 ? null : s.mode === "masked" ? "broken" : s.mode === "relearned" ? "masked" : null;
  // zoom out only when a wild decoded stroke would leave the page
  let k = Math.min(w, h) * 0.44 / fr.half;
  for (const p of [...level[s.mode].stroke.p, ...(other ? level[other].stroke.p : [])])
    k = Math.min(k, 0.45 * w / Math.abs(p[0] - c[0]), 0.45 * h / Math.abs(p[1] - c[1]));
  const map = (p) => [bx + w / 2 + (p[0] - c[0]) * k, by + h / 2 - (p[1] - c[1]) * k];
  const base = width ?? Math.max(3, Math.min(w, h) * 0.022);
  g.lineCap = g.lineJoin = "round";

  if (template) {
    g.strokeStyle = INK.muted;
    g.globalAlpha = 0.6;
    g.setLineDash([2, 7]);
    g.lineWidth = 2.5;
    g.beginPath();
    st.template.forEach((p, i) => g[i ? "lineTo" : "moveTo"](...map(p)));
    g.stroke();
    g.setLineDash([]);
  }
  if (other) {
    g.strokeStyle = INK[other];
    g.globalAlpha = 0.25;
    const p = level[other].stroke.p;
    trace(g, p, map, p.length, base * 0.8);
  }
  const stroke = level[s.mode].stroke, pts = stroke.p, colour = dim ? "#46587a" : penColour(s);
  const at = n - stroke.t0;
  g.strokeStyle = colour;
  g.globalAlpha = 1;
  const nib = trace(g, pts, map, at, base);
  if (nib && !dim && at < pts.length - 1) {
    glow(g, ...nib, base * 2.5, colour, 0.6);
    dot(g, ...nib, base * 0.6, "#ffffff");
  }
}

// side view of a left hemisphere, in a 100 by 80 box; front is to the left
const BRAIN = "M14 50C3 45 2 30 12 23C13 12 27 5 38 9C47 1 65 2 72 10C84 9 95 19 94 30C101 39 97 53 86 55C86 63 76 68 68 64C62 69 52 68 47 62C36 66 24 62 24 55C20 55 16 53 14 50Z";
const FOLDS = ["M22 25C30 21 30 33 39 29", "M40 13C37 22 47 22 46 30", "M61 9C55 18 67 22 62 30",
  "M76 17C70 24 82 29 76 36", "M26 48C38 42 52 47 62 40", "M66 50C72 44 82 48 88 43", "M16 38C22 36 24 42 31 40",
  "M52 12C47 24 56 30 49 44"];

/** How the four stages are arranged: a row, a column, or two by two. */
export const heroCells = (w, h) => (h > w * 1.5 ? [1, 4] : w > h * 2.4 ? [4, 1] : [2, 2]);

/** Brain, implant, decoder, letter, with signals flowing between them. */
export function drawHero(g, w, h, data, fr, letter, n, clock, moving) {
  const [across, down] = heroCells(w, h);
  const tall = across === 1, linked = down === 1;
  const size = Math.min(w / across * (tall ? 0.8 : 0.72), h / down * (tall ? 0.6 : down === 2 ? 0.62 : 0.72));
  if (size <= 30) return;
  const at = (i) => [w / across * (i % across + 0.5), h / down * (Math.floor(i / across) + 0.5) - 14];
  const names = [["1. Brain", "he tries to write"], ["2. Sensors", "192 electrodes listen"], ["3. Software", "reads the pattern"], ["4. Letter", "drawn on screen"]];
  g.textAlign = "center";
  g.textBaseline = "top";

  // links with travelling signals
  // only a single row has room for links between the stages
  for (let i = 0; i < (linked ? 3 : 0); i++) {
    const [ax, ay] = at(i), [bx, by] = at(i + 1);
    const from = tall ? [ax, ay + size * 0.47] : [ax + size * 0.52, ay];
    const to = tall ? [bx, by - size * 0.47] : [bx - size * 0.52, by];
    for (let k = -2; k <= 2; k++) {
      const spread = (k * size) / 14;
      const mid = tall ? [(from[0] + to[0]) / 2 + spread * 2, (from[1] + to[1]) / 2] : [(from[0] + to[0]) / 2, (from[1] + to[1]) / 2 + spread * 2];
      g.strokeStyle = "#2b3850";
      g.lineWidth = 1;
      g.beginPath();
      g.moveTo(...from);
      g.quadraticCurveTo(...mid, ...to);
      g.stroke();
      if (!moving) continue;
      const t = (clock / 1100 + k * 0.23 + i * 0.4 + 2) % 1, u = 1 - t;
      const p = [0, 1].map((d) => u * u * from[d] + 2 * u * t * mid[d] + t * t * to[d]);
      glow(g, p[0], p[1], 10, INK.signal, 0.9);
      dot(g, p[0], p[1], 1.8, "#ffffff");
    }
  }

  // brain, with the implanted hand area
  const [x0, y0] = at(0), s = size / 100;
  g.save();
  g.translate(x0 - size / 2, y0 - 36 * s);
  g.scale(s, s);
  g.fillStyle = "#1d293d";
  g.fill(new Path2D(BRAIN));
  g.strokeStyle = "#7f93b5";
  g.lineWidth = 1.2;
  g.lineCap = "round";
  g.stroke(new Path2D(BRAIN));
  g.globalAlpha = 0.45;
  for (const f of FOLDS) g.stroke(new Path2D(f));
  g.restore();
  const hand = [x0, y0 - 14 * s];
  glow(g, ...hand, size * (0.17 + (moving ? 0.03 * Math.sin(clock / 300) : 0)), INK.signal);
  g.fillStyle = "#ffffff";
  g.fillRect(hand[0] - 4 * s, hand[1] - 3 * s, 3.4 * s, 3.4 * s);
  g.fillRect(hand[0] + 1 * s, hand[1] + 0, 3.4 * s, 3.4 * s);

  // the two arrays, lit by the recording
  const [x1, y1] = at(1);
  g.save();
  g.translate(x1 - size / 2, y1 - size * 0.3);
  const lay = layout(data, size, size * 0.6);
  lay.pos.forEach(([x, y], e) => {
    const k = Math.min(1, Math.sqrt(activity(data, letter, e, n) * 1.5));
    glow(g, x, y, lay.pitch * (0.5 + 1.2 * k), INK.signal, 0.7 * k);
    dot(g, x, y, lay.pitch * (0.14 + 0.24 * k), INK.signal, 0.4 + 0.6 * k);
  });
  g.restore();

  // decoder: a few units passing signals along
  const [x2, y2] = at(2);
  const cols = [5, 4, 2];
  const node = (c, r) => [x2 + (c - 1) * size * 0.3, y2 + (r - (cols[c] - 1) / 2) * size * 0.15];
  for (let c = 0; c < 2; c++)
    for (let a = 0; a < cols[c]; a++)
      for (let b = 0; b < cols[c + 1]; b++) {
        const on = moving ? Math.max(0, Math.sin(clock / 240 + a * 2.1 + b * 1.3 + c * 3)) : 0.3;
        g.strokeStyle = INK.signal;
        g.globalAlpha = 0.08 + 0.4 * on ** 3;
        g.lineWidth = 1.2;
        g.beginPath(); g.moveTo(...node(c, a)); g.lineTo(...node(c + 1, b)); g.stroke();
        g.globalAlpha = 1;
      }
  cols.forEach((count, c) => {
    for (let r = 0; r < count; r++) dot(g, ...node(c, r), size * 0.028, "#b8c6de");
  });

  const [x3, y3] = at(3);
  drawLetter(g, [x3 - size / 2, y3 - size / 2, size, size], data, fr, { letter, loss: 0, mode: "masked" }, n,
    { template: false });

  const fs = Math.max(12, Math.min(16, size / 13));
  names.forEach(([title, note], i) => {
    const [x, y] = at(i), top = y + size * 0.42;
    g.fillStyle = INK.text;
    g.font = `600 ${fs}px Atkinson, sans-serif`;
    g.fillText(title, x, top);
    g.fillStyle = INK.muted;
    g.font = `${fs - 1}px Atkinson, sans-serif`;
    g.fillText(note, x, top + fs * 1.35);
  });
}
