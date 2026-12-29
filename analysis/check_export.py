"""Checks site/data/ against the analysis code and step 1's results.

    ~/.cache/scrawl/venv/bin/python analysis/check_export.py"""
import run

import base64
import json

import numpy as np

import classifier as clf
import data
import export
import strokes

MAX_BYTES = 3 * 1024 * 1024


def finite(o):
    if isinstance(o, dict):
        return all(finite(v) for v in o.values())
    if isinstance(o, list):
        return all(finite(v) for v in o)
    return not isinstance(o, float) or np.isfinite(o)


def main():
    files = {n: json.loads((export.SITE / f"{n}.json").read_text())
             for n in ("meta", "states", "activity", "evidence")}
    meta, states, activity, ev = files.values()
    summary = export.load_summary()
    size = sum(f.stat().st_size for f in export.SITE.iterdir())
    assert size <= MAX_BYTES, size
    assert all(finite(v) for v in files.values())

    assert list(states) == export.LETTERS
    for ch, s in states.items():
        assert len(s["template"]) > 1
        assert set(s["levels"]) == {str(l) for l in run.LEVELS}, ch
        for level in s["levels"].values():
            assert set(level) == set(run.CONDITIONS), ch
            for st in level.values():
                assert len(st["stroke"]["p"]) > 1
                assert sum(n for _, n in st["guesses"]) == data.N_TRIALS
        first = s["levels"]["0"]
        assert first["broken"] == first["masked"] == first["relearned"], ch
        assert len(base64.b64decode(activity["letters"][ch])) == 76 * 192
    assert sorted(meta["demo_order"]) == export.LETTERS

    before = set()
    for level in run.LEVELS:
        dead = set(meta["silenced"][str(level)])
        assert len(dead) == run.n_lost(level) and before <= dead
        before = dead

    d = meta["shown_draw"]["draw"]
    assert d == export.choose_draw(summary)[0]
    perm = run.draws()[d]
    assert before == set(int(i) for i in perm[:run.n_lost(run.LEVELS[-1])])

    # every displayed prediction and drawing score equals step 1's for this draw
    saved = np.load(run.CACHE / "predictions.npz")
    shown = np.load(export.PREDICTIONS)
    for n in run.CONDITIONS:
        assert np.array_equal(shown[n], saved[n][:, d]), n
    st1 = np.load(run.CACHE / "strokes.npz")
    for h, ch in enumerate(export.LETTERS):
        for li, level in enumerate(run.LEVELS):
            for ci, n in enumerate(run.CONDITIONS):
                st = states[ch]["levels"][str(level)][n]["stroke"]
                assert abs(st["r"] - st1["r"][ci, li, d, h]) < 1e-4
                assert st["rank"] == st1["rank"][ci, li, d, h]
    for n in ("broken", "masked", "relearned", "relearned_minus_masked"):
        for l in run.LEVELS:
            assert (ev["accuracy"][n][str(l)]["mean"]
                    == summary["classifier"]["conditions"][n][str(l)]["mean"])

    # five random states computed again, without export.guess_run
    cubes = data.load_cubes(data.load_mat())
    x = clf.features(cubes, clf.POST_GO)
    y = np.repeat(np.arange(31), data.N_TRIALS)
    fold = run.stratified_folds()
    av = strokes.averages(cubes)
    templates = data.load_templates()
    shapes = [strokes.resample(np.cumsum(templates[c], axis=0)) for c in data.CHARS]
    rng = np.random.default_rng()
    for _ in range(5):
        h = int(rng.integers(26))
        level = int(rng.choice(run.LEVELS))
        n = str(rng.choice(run.CONDITIONS))
        dead, alive = perm[:run.n_lost(level)], perm[run.n_lost(level):]
        own = np.flatnonzero(y == h)
        guesses = np.zeros(len(y), int)
        for f in range(9):
            train, test = np.flatnonzero(fold != f), own[fold[own] == f]
            m = clf.fit(x, y, train, alive if n == "relearned" else None)
            z = clf.normalise(x[test], m.norm)
            if n == "broken":
                z = clf.broken(z, m.norm, dead)
            elif n == "masked":
                z = clf.masked(z, dead)
            guesses[test] = m.predict(z)
        p, _ = export.stroke_predictions(av, templates, h, perm)
        got = states[export.LETTERS[h]]["levels"][str(level)][n]
        assert got["guesses"] == export.tally(guesses, y, h), (h, level, n)
        assert got["stroke"] == export.stroke_state(p[level][n], shapes, h), (h, level, n)
        print(f"recomputed {export.LETTERS[h]} {level}% {n}: matches")
    print(f"export OK: {size} bytes, shown draw {d}")


if __name__ == "__main__":
    main()
