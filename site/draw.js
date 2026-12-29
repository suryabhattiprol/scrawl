// All canvas drawing. Every function is a pure function of (data, state, time),
// so the demo video can call it frame by frame.

export const INK = { paper: "#eef1ee", ink: "#16213a", soft: "#4d576b", pencil: "#9aa1ab",
  rule: "#cfd4d2", broken: "#c4362c", masked: "#2b55c4", relearned: "#008566" };

/** Colour of what the decoder writes in this state. */
export const penColour = (s) => (s.loss === 0 ? INK.ink : INK[s.mode]);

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

function trace(g, pts, map, n, width) {
  // pts up to fractional index n; width(i) lets slow pen movement leave more ink
  const last = Math.min(pts.length - 1, n);
  if (last <= 0) return null;
  let end = map(pts[0]);
  for (let i = 1; i <= Math.ceil(last); i++) {
    const f = Math.min(1, last - (i - 1));
    const a = pts[i - 1], b = pts[i];
    const from = map(a);
    end = map([a[0] + (b[0] - a[0]) * f, a[1] + (b[1] - a[1]) * f]);
    g.lineWidth = width(i);
    g.beginPath();
    g.moveTo(...from);
    g.lineTo(...end);
    g.stroke();
  }
  return end;
}

/** The letter. `n` is time in samples (0..75) on the neural clock. */
export function drawInk(g, w, h, data, fr, s, n) {
  g.clearRect(0, 0, w, h);
  const st = data.states[s.letter], c = fr.centre[s.letter];
  const level = st.levels[s.loss];
  const ghost = s.loss === 0 ? null : s.mode === "masked" ? "broken" : s.mode === "relearned" ? "masked" : null;
  // zoom out only when a wild decoded stroke would leave the page
  let k = Math.min(w, h) * 0.46 / fr.half;
  for (const p of [...level[s.mode].stroke.p, ...(ghost ? level[ghost].stroke.p : [])])
    k = Math.min(k, 0.46 * w / Math.abs(p[0] - c[0]), 0.46 * h / Math.abs(p[1] - c[1]));
  const map = (p) => [w / 2 + (p[0] - c[0]) * k, h / 2 - (p[1] - c[1]) * k];
  const base = Math.max(3, Math.min(w, h) * 0.018);
  g.lineCap = g.lineJoin = "round";

  // pencil: the traced template, on the same start point
  g.strokeStyle = INK.pencil;
  g.globalAlpha = 0.75;
  g.setLineDash([2, 7]);
  g.lineWidth = 2.5;
  g.beginPath();
  st.template.forEach((p, i) => g[i ? "lineTo" : "moveTo"](...map(p)));
  g.stroke();
  g.setLineDash([]);

  if (ghost) {
    g.strokeStyle = INK[ghost];
    g.globalAlpha = 0.3;
    const p = level[ghost].stroke.p;
    trace(g, p, map, p.length, () => base * 0.8);
  }

  g.globalAlpha = 1;
  const stroke = level[s.mode].stroke, pts = stroke.p;
  const speed = pts.map((p, i) => (i ? Math.hypot(p[0] - pts[i - 1][0], p[1] - pts[i - 1][1]) : 0));
  const top = Math.max(...speed) || 1;
  const width = (i) => base * (1.15 - 0.5 * (speed[i] / top));
  g.strokeStyle = penColour(s);
  const at = n - stroke.t0;
  const nib = trace(g, pts, map, at, width);
  if (nib && at < pts.length - 1) {
    g.fillStyle = penColour(s);
    g.beginPath();
    g.arc(...nib, base * 0.95, 0, 7);
    g.fill();
  }
}

/** The two arrays at their true 0.4 mm pitch. `out` (0..1) fades electrodes being silenced. */
export function drawArrays(g, w, h, data, s, n, out = 1) {
  g.clearRect(0, 0, w, h);
  const { electrodes, silenced, arrays } = data.meta;
  const dead = new Set(silenced[s.loss]), was = new Set(silenced[s.from ?? 0]);
  const act = data.activity[s.letter];
  const i0 = Math.max(0, Math.min(75, Math.floor(n))), i1 = Math.min(75, i0 + 1);
  const f = Math.max(0, Math.min(1, n - i0));
  const gap = w * 0.06, label = 24;
  const side = Math.min((w - gap) / 2, h - label);
  const x0 = (w - side * 2 - gap) / 2, y0 = (h - side - label) / 2;
  if (side <= 0) return; // canvas not laid out yet, as in a hidden tab
  const pitch = side / 10.4, r = pitch * 0.47;

  g.textAlign = "center";
  g.textBaseline = "top";
  const small = side < 170;
  g.font = `${small ? 11 : Math.min(17, 10 + side / 80)}px Atkinson, sans-serif`;
  arrays.forEach((name, a) => {
    const x = x0 + a * (side + gap);
    g.strokeStyle = INK.ink;
    g.lineWidth = 1.5;
    g.strokeRect(x, y0, side, side);
    g.fillStyle = INK.soft;
    g.fillText(small ? `${name}, 4 mm` : `${name} array, 4 mm`, x + side / 2, y0 + side + 5);
  });

  electrodes.forEach(([a, mx, my], e) => {
    const x = x0 + a * (side + gap) + side / 2 + (mx - 1.8) / 0.4 * pitch;
    const y = y0 + side / 2 - (my - 1.8) / 0.4 * pitch;
    const gone = dead.has(e) && (was.has(e) || out * 192 >= e);
    if (gone && s.mode === "broken") {
      // reads zero, but the decoder still listens to it
      g.strokeStyle = INK.broken;
      g.lineWidth = Math.max(1.2, r * 0.22);
      g.beginPath();
      g.arc(x, y, r * 0.55, 0, 7);
      g.stroke();
      return;
    }
    if (gone) {
      // the decoder has been told: struck off
      const q = r * 0.3;
      g.strokeStyle = INK.pencil;
      g.lineWidth = 1.2;
      g.beginPath();
      g.moveTo(x - q, y - q); g.lineTo(x + q, y + q);
      g.moveTo(x + q, y - q); g.lineTo(x - q, y + q);
      g.stroke();
      return;
    }
    const v = (act[i0 * 192 + e] * (1 - f) + act[i1 * 192 + e] * f) / 255;
    g.fillStyle = s.loss > 0 && s.mode === "relearned" ? INK.relearned : INK.ink;
    g.globalAlpha = 0.16;
    g.beginPath();
    g.arc(x, y, r * 0.3, 0, 7);
    g.fill();
    g.globalAlpha = 0.35 + 0.65 * Math.min(1, Math.sqrt(v * 1.6));
    g.beginPath();
    g.arc(x, y, r * Math.min(1, 0.1 + Math.sqrt(v * 1.5)), 0, 7);
    g.fill();
    g.globalAlpha = 1;
  });
}
