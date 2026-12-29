"""Write the states the site plays to site/data/.

    ~/.cache/scrawl/venv/bin/python analysis/export.py

Needs the results of run.py. One channel draw is shown (rule below); its guesses
and drawings come from the same code as run.py."""
import run  # first: it caps the math threads before numpy loads

import base64
import json
from pathlib import Path

import numpy as np

import classifier as clf
import data
import strokes

ROOT = Path(__file__).resolve().parent.parent
SITE = ROOT / "site" / "data"
SUMMARY = ROOT / "analysis" / "results" / "summary.json"
PREDICTIONS = run.CACHE / "export_predictions.npz"
LETTERS = data.CHARS[:26]
PITCH_MM = 0.4
# decoded velocity is sampled every 20 ms, the template every 10 ms
TEMPLATE_UNITS = strokes.STEP / 0.01
DRAW_RULE = ("The shown draw is the one whose broken, masked and relearned "
             "accuracies are closest, by summed absolute difference over all "
             "loss levels, to the median draw at each level.")


def load_summary():
    return json.loads(SUMMARY.read_text())


def choose_draw(summary):
    """Returns the draw and its percentile per condition and loss level."""
    cond = summary["classifier"]["conditions"]
    a = np.array([[cond[n][str(l)]["per_draw"] for l in run.LEVELS]
                  for n in run.CONDITIONS])          # (conditions, levels, draws)
    dist = np.abs(a - np.median(a, axis=2, keepdims=True)).sum((0, 1))
    d = int(np.argmin(dist))
    own = a[:, :, d:d + 1]
    pct = 100 * ((a < own).mean(2) + 0.5 * (a == own).mean(2))
    return d, {n: {str(l): round(float(pct[ci, li]), 1)
                   for li, l in enumerate(run.LEVELS)}
               for ci, n in enumerate(run.CONDITIONS)}


def guess_run(x, y, fold, perm, split=None):
    """Out-of-fold predictions (levels, trials) per condition for one draw, with
    the training indices and models that made them."""
    record = []
    pred, _ = run.evaluate(x, y, fold, False, perms=[perm], split=split,
                           record=record)
    return {n: p[:, 0] for n, p in pred.items()}, record


def tally(pred, y, char):
    """Guesses for one character as [class index, count of 27], best first."""
    counts = np.bincount(pred[y == char], minlength=len(data.CHARS))
    order = np.argsort(-counts, kind="stable")
    return [[int(i), int(counts[i])] for i in order if counts[i]]


def stroke_state(pred, shapes, h):
    on = np.flatnonzero(pred[:, 2] > 0.5)
    p = strokes.path(pred) * TEMPLATE_UNITS
    r, rank = strokes.score(pred, shapes, h)
    return {"t0": int(on[0]) if len(on) > 1 else 0,
            "p": np.round(p, 2).tolist(), "r": round(r, 4), "rank": rank,
            "readable": bool(rank <= run.READ_RANK and r >= run.READ_R)}


def stroke_predictions(av, templates, h, perm):
    """{level: {condition: (76, 3)}} and the fold's timing, as in run_strokes."""
    full = strokes.fit(av, templates, data.CHARS, h)
    p0 = full.predict(av, h)
    out = {}
    for level in run.LEVELS:
        if level == 0:
            out[level] = dict.fromkeys(run.CONDITIONS, p0)
            continue
        dead = perm[:run.n_lost(level)]
        refit = strokes.fit(av, templates, data.CHARS, h, perm[run.n_lost(level):],
                            (full.lag, full.stretch))
        out[level] = {"broken": full.predict(av, h, dead, "broken"),
                      "masked": full.predict(av, h, dead, "masked"),
                      "relearned": refit.predict(av, h)}
    return out, (full.lag, full.stretch)


def electrodes():
    """[array, x mm, y mm] for channels 0..191. Both arrays use the one map."""
    g = data.load_mat()["arrayGeometryMap"]
    out = [None] * data.N_CHANNELS
    for row, col in zip(*np.nonzero(g)):
        for a in (0, 1):
            out[int(g[row, col]) - 1 + 96 * a] = [
                a, round(float(col * PITCH_MM), 1), round(float(row * PITCH_MM), 1)]
    assert all(out)
    return out


def evidence(s):
    c, st = s["classifier"], s["strokes"]
    keep = ("mean", "sd", "min", "max", "p10", "p90")

    def curves(block):
        return {n: {l: {k: v[k] for k in keep} for l, v in block[n].items()}
                for n in block if n not in ("masked_minus_broken",
                                            "relearned_minus_masked")} | {
            n: {l: {k: v[k] for k in keep} for l, v in block[n].items()}
            for n in ("relearned_minus_masked", "masked_minus_broken")}

    return {
        "levels_percent": s["levels_percent"], "channels_lost": s["channels_lost"],
        "draws": s["draws"], "attempts": c["n_trials"], "chance": c["chance"],
        "accuracy": curves(c["conditions"]),
        "block_held_out": curves(c["block_held_out"]),
        "shuffled": {k: c["shuffled"][k] for k in
                     ("mean", "min", "max", "interval_low", "interval_high")},
        "preparatory_activity": {
            "value": c["preparatory_activity"],
            "note": "500 ms before the go cue; not a chance control"},
        "readable": {"rule": st["readable_rule"],
                     "all_channels": st["all_channels"],
                     "by_condition": st["conditions"],
                     "per_character": st["per_character"]},
        "gate": s["gate"],
    }


def write(name, obj):
    (SITE / name).write_text(json.dumps(obj, separators=(",", ":"),
                                        allow_nan=False) + "\n")


def main():
    SITE.mkdir(parents=True, exist_ok=True)
    summary = load_summary()
    d, percentile = choose_draw(summary)
    perm = run.draws()[d]
    run.log(f"shown draw {d}")

    cubes = data.load_cubes(data.load_mat())
    y = np.repeat(np.arange(len(data.CHARS)), data.N_TRIALS)
    fold = run.stratified_folds()
    pred, _ = guess_run(clf.features(cubes, clf.POST_GO), y, fold, perm)
    np.savez_compressed(PREDICTIONS, draw=d, trial_id=np.arange(len(y)),
                        char_id=y, fold=fold, **pred)

    av = strokes.averages(cubes)
    templates = data.load_templates()
    shapes = [strokes.resample(np.cumsum(templates[c], axis=0)) for c in data.CHARS]
    states, best = {}, []
    for h, ch in enumerate(LETTERS):
        p, (lag, stretch) = stroke_predictions(av, templates, h, perm)
        states[ch] = {
            "template": np.round(np.cumsum(templates[ch], axis=0)[::2], 2).tolist(),
            "lag": lag, "stretch": stretch,
            "levels": {str(level): {
                n: {"stroke": stroke_state(p[level][n], shapes, h),
                    "guesses": tally(pred[n][li], y, h)}
                for n in run.CONDITIONS} for li, level in enumerate(run.LEVELS)}}
        best.append(states[ch]["levels"]["0"]["masked"]["stroke"]["r"])
        run.log(f"  letter {ch} done")
    write("states.json", states)

    act = av[:26, :, :, strokes.OFFSETS.index(0)]          # (26, 76, 192)
    vmax = float(act.max())
    q = np.round(act / vmax * 255).astype(np.uint8)
    write("activity.json", {
        "order": "time x electrode, uint8; counts per 10 ms = value * vmax / 255",
        "vmax": vmax, "shape": list(q.shape[1:]),
        "letters": {c: base64.b64encode(q[h].tobytes()).decode()
                    for h, c in enumerate(LETTERS)}})

    demo = sorted(LETTERS, key=lambda c: -best[LETTERS.index(c)])
    write("meta.json", {
        "characters": data.CHARS, "letters": LETTERS, "demo_order": demo,
        "attempts_per_character": data.N_TRIALS,
        "readable_letters_all_channels": sum(
            states[c]["levels"]["0"]["masked"]["stroke"]["readable"] for c in LETTERS),
        "conditions": run.CONDITIONS, "levels_percent": run.LEVELS,
        "time": {"start_s": 0.0, "step_s": strokes.STEP, "samples": len(strokes.T)},
        "electrodes": electrodes(), "pitch_mm": PITCH_MM,
        "arrays": ["lateral", "medial"],
        "silenced": {str(l): sorted(int(i) for i in perm[:run.n_lost(l)])
                     for l in run.LEVELS},
        "shown_draw": {"draw": d, "of": run.N_DRAWS, "rule": DRAW_RULE,
                       "percentile": percentile}})
    write("evidence.json", evidence(summary))
    run.log(f"site/data is {sum(f.stat().st_size for f in SITE.iterdir())} bytes")


if __name__ == "__main__":
    main()
