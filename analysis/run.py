"""Run the whole analysis of PROTOCOL.md and write summary.json, GATE.md and the
contact sheet.

    ~/.cache/scrawl/venv/bin/python analysis/run.py [--results DIR]

Out-of-fold predictions go to ~/.cache/scrawl/derived/predictions.npz."""
import os

for v in ("OMP_NUM_THREADS", "OPENBLAS_NUM_THREADS", "VECLIB_MAXIMUM_THREADS"):
    os.environ.setdefault(v, "6")

import argparse
import json
import time
from pathlib import Path

import numpy as np
from scipy.stats import binom

import classifier as clf
import data
import report
import strokes

LEVELS = [0, 25, 50, 75, 85, 95]
N_DRAWS = 30
N_SHUFFLES = 20
CONDITIONS = ["broken", "masked", "relearned"]
DROPOUT = ["dropout_mean", "dropout_zero"]
READ_RANK, READ_R = 3, 0.60
CACHE = Path.home() / ".cache" / "scrawl" / "derived"
T0 = time.time()


def log(msg):
    print(f"[{time.time() - T0:7.1f}s] {msg}", flush=True)


def draws():
    return [np.random.default_rng(1000 + d).permutation(data.N_CHANNELS)
            for d in range(N_DRAWS)]


def n_lost(level):
    return int(round(level / 100 * data.N_CHANNELS))


def stratified_folds():
    rng = np.random.default_rng(0)
    return np.concatenate([rng.permutation(np.arange(data.N_TRIALS) % 9)
                           for _ in data.CHARS])


def stats(per_draw):
    a = np.asarray(per_draw, float)
    return {"mean": a.mean(), "sd": a.std(ddof=1), "min": a.min(), "max": a.max(),
            "p10": np.percentile(a, 10), "p90": np.percentile(a, 90),
            "per_draw": a.tolist()}


def evaluate(x, y, fold, dropout, perms=None, split=None, record=None):
    """Out-of-fold predictions per condition, shape (levels, draws, trials).

    perms restricts the channel draws (export.py shows one). split(f) gives the
    training and test indices of fold f, and record collects each fold's indices
    and fitted models; both exist for test_leakage.py."""
    perms = draws() if perms is None else perms
    names = CONDITIONS + ([f"{v}_{i}" for v in DROPOUT for i in ("broken", "masked")]
                          if dropout else [])
    pred = {n: np.full((len(LEVELS), len(perms), len(y)), -1, np.int8) for n in names}
    alphas = []
    for f in np.unique(fold):
        train, test = (split(f) if split else
                       (np.flatnonzero(fold != f), np.flatnonzero(fold == f)))
        full = clf.fit(x, y, train)
        relearned = {}
        alphas.append(full.alpha)
        z = clf.normalise(x[test], full.norm)
        drop = {}
        if dropout:
            for v in DROPOUT:
                m = clf.fit_dropout(x, y, train, fold % 3, v == "dropout_zero",
                                    100 + int(f))
                drop[v] = (m, clf.normalise(x[test], m.norm))
        p0 = full.predict(z)
        for li, level in enumerate(LEVELS):
            for d, perm in enumerate(perms):
                dead = perm[:n_lost(level)]
                if level == 0:
                    pred["broken"][li, d, test] = p0
                    pred["masked"][li, d, test] = p0
                    pred["relearned"][li, d, test] = p0
                else:
                    pred["broken"][li, d, test] = full.predict(
                        clf.broken(z, full.norm, dead))
                    pred["masked"][li, d, test] = full.predict(clf.masked(z, dead))
                    relearned[li, d] = clf.fit(x, y, train, perm[n_lost(level):])
                    pred["relearned"][li, d, test] = relearned[li, d].predict(
                        clf.normalise(x[test], full.norm))
                for v, (m, zm) in drop.items():
                    pred[f"{v}_broken"][li, d, test] = m.predict(
                        clf.broken(zm, m.norm, dead))
                    pred[f"{v}_masked"][li, d, test] = m.predict(clf.masked(zm, dead))
        if record is not None:
            record.append({"train": train, "test": test, "full": full,
                           "relearned": relearned})
        log(f"  fold {int(f)} done")
    return pred, alphas


def accuracies(pred, y):
    return {n: (p == y).mean(2) for n, p in pred.items()}   # (levels, draws)


def classifier_results(acc):
    out = {n: {str(l): stats(a[i]) for i, l in enumerate(LEVELS)}
           for n, a in acc.items()}
    out["relearned_minus_masked"] = {
        str(l): stats(acc["relearned"][i] - acc["masked"][i])
        for i, l in enumerate(LEVELS)}
    out["masked_minus_broken"] = {
        str(l): stats(acc["masked"][i] - acc["broken"][i])
        for i, l in enumerate(LEVELS)}
    return out


def run_classifier(cubes, blocks):
    y = np.repeat(np.arange(31), data.N_TRIALS)
    fold = stratified_folds()
    x = clf.features(cubes, clf.POST_GO)

    log("classifier, stratified folds")
    pred, alphas = evaluate(x, y, fold, dropout=True)
    log("classifier, leave-one-block-out")
    block = blocks.ravel()
    bpred, _ = evaluate(x, y, block, dropout=False)

    log("shuffled labels")
    shuffled, spred = [], []
    rng = np.random.default_rng(2)
    for _ in range(N_SHUFFLES):
        ys = rng.permutation(y)
        p = np.zeros(len(y), int)
        for f in range(9):
            train, test = np.flatnonzero(fold != f), np.flatnonzero(fold == f)
            m = clf.fit(x, ys, train)
            p[test] = m.predict(clf.normalise(x[test], m.norm))
        shuffled.append(np.mean(p == ys))
        spred.append(p)

    log("preparatory activity")
    xp = clf.features(cubes, clf.PRE_GO)
    pp = np.zeros(len(y), int)
    for f in range(9):
        train, test = np.flatnonzero(fold != f), np.flatnonzero(fold == f)
        m = clf.fit(xp, y, train)
        pp[test] = m.predict(clf.normalise(xp[test], m.norm))

    CACHE.mkdir(parents=True, exist_ok=True)
    np.savez_compressed(
        CACHE / "predictions.npz",
        chars=data.CHARS, levels=LEVELS, trial_id=np.arange(len(y)),
        char_id=y, trial_in_char=np.tile(np.arange(data.N_TRIALS), 31),
        block=block, fold=fold, shuffled=np.array(spred), preparatory=pp,
        **pred, **{f"blockfold_{n}": p for n, p in bpred.items()})

    n = len(y) * N_SHUFFLES
    lo, hi = binom.ppf([0.005, 0.995], n, 1 / 31) / n
    acc = accuracies(pred, y)
    return {
        "n_trials": len(y), "chance": 1 / 31,
        "penalty_alpha_per_fold": alphas,
        "all_channels": acc["masked"][0, 0],
        "conditions": classifier_results(acc),
        "block_held_out": classifier_results(accuracies(bpred, y)),
        "shuffled": {"mean": np.mean(shuffled), "min": min(shuffled),
                     "max": max(shuffled), "interval_low": lo,
                     "interval_high": hi, "per_shuffle": shuffled},
        "preparatory_activity": np.mean(pp == y),
    }


def run_strokes(cubes):
    log("strokes, all channels")
    av = strokes.averages(cubes)
    templates = data.load_templates()
    shapes = [strokes.resample(np.cumsum(templates[c], axis=0)) for c in data.CHARS]
    r = np.zeros((3, len(LEVELS), N_DRAWS, 31))
    rank = np.zeros_like(r, dtype=int)
    paths, timing = {}, []
    for h in range(31):
        full = strokes.fit(av, templates, data.CHARS, h)
        timing.append([full.lag, full.stretch, full.alpha])
        p0 = full.predict(av, h)
        paths[f"all_{data.CHARS[h]}"] = strokes.path(p0)
        for li, level in enumerate(LEVELS):
            for d, perm in enumerate(draws()):
                dead = perm[:n_lost(level)]
                if level == 0:
                    preds = [p0, p0, p0]
                else:
                    rl = strokes.fit(av, templates, data.CHARS, h,
                                     perm[n_lost(level):], (full.lag, full.stretch))
                    preds = [full.predict(av, h, dead, "broken"),
                             full.predict(av, h, dead, "masked"),
                             rl.predict(av, h)]
                for ci, p in enumerate(preds):
                    r[ci, li, d, h], rank[ci, li, d, h] = strokes.score(p, shapes, h)
                    if d == 0 and level == 75:
                        paths[f"{CONDITIONS[ci]}75_{data.CHARS[h]}"] = strokes.path(p)
        log(f"  character {h + 1}/31 ({data.CHARS[h]}) done")
    np.savez_compressed(CACHE / "strokes.npz", r=r, rank=rank, **paths)

    readable = (rank <= READ_RANK) & (r >= READ_R)
    letters = readable[..., :26].sum(-1)          # (conditions, levels, draws)
    top1 = (rank == 1).sum(-1)
    under = {}
    for ci, name in enumerate(CONDITIONS):
        under[name] = {str(l): {
            "readable_letters_median": np.median(letters[ci, i]),
            "readable_letters_mean": letters[ci, i].mean(),
            "readable_letters_min": letters[ci, i].min(),
            "readable_letters_max": letters[ci, i].max(),
            "own_template_first_of_31_mean": top1[ci, i].mean(),
            "shape_r_mean": r[ci, i].mean(),
        } for i, l in enumerate(LEVELS)}
    i75 = LEVELS.index(75)
    per_char = {c: {
        "r": r[0, 0, 0, h], "rank": rank[0, 0, 0, h],
        "readable": bool(readable[0, 0, 0, h]),
        "lag": timing[h][0], "stretch": timing[h][1], "alpha": timing[h][2],
        "readable_share_at_75": {n: readable[ci, i75, :, h].mean()
                                 for ci, n in enumerate(CONDITIONS)},
    } for h, c in enumerate(data.CHARS)}
    rule = {"max_rank": READ_RANK, "min_r": READ_R}
    all_ch = {
        "readable_letters": int(letters[0, 0, 0]),
        "readable_letter_list": [c for h, c in enumerate(data.CHARS[:26])
                                 if readable[0, 0, 0, h]],
        "readable_of_31": int(readable[0, 0, 0].sum()),
        "own_template_first_of_31": int(top1[0, 0, 0]),
    }
    return ({"readable_rule": rule, "all_channels": all_ch,
             "conditions": under, "per_character": per_char},
            paths, r[:, :, 0], rank[:, :, 0])


def gate(c, s):
    g75 = c["conditions"]["relearned_minus_masked"]["75"]
    sh = c["shuffled"]
    n0 = s["all_channels"]["readable_letters"]
    nb = s["conditions"]["broken"]["75"]["readable_letters_median"]
    out = {
        "1_accuracy_all_channels": {
            "value": c["all_channels"], "threshold": 0.80,
            "pass": bool(c["all_channels"] >= 0.80)},
        "2_relearned_minus_masked_at_75": {
            "value": g75["mean"], "sd": g75["sd"], "min": g75["min"],
            "max": g75["max"], "draws": N_DRAWS, "threshold": 0.10,
            "masked": c["conditions"]["masked"]["75"]["mean"],
            "broken": c["conditions"]["broken"]["75"]["mean"],
            "relearned": c["conditions"]["relearned"]["75"]["mean"],
            "pass": bool(g75["mean"] >= 0.10)},
        "3_shuffled_labels_at_chance": {
            "value": sh["mean"], "interval_low": sh["interval_low"],
            "interval_high": sh["interval_high"],
            "pass": bool(sh["interval_low"] <= sh["mean"] <= sh["interval_high"])},
        "4_readable_letters": {
            "all_channels": n0, "broken_75_median": nb,
            "masked_75_median": s["conditions"]["masked"]["75"]["readable_letters_median"],
            "relearned_75_median":
                s["conditions"]["relearned"]["75"]["readable_letters_median"],
            "threshold": 8, "pass": bool(n0 >= 8 and nb <= n0 / 2)},
    }
    if not all(out[k]["pass"] for k in list(out)[:3]):
        out["verdict"] = "FAIL: stop the run"
    elif not out["4_readable_letters"]["pass"]:
        out["verdict"] = "PASS for conditions 1-3; ranked guesses mode"
    else:
        out["verdict"] = "PASS"
    return out


def clean(o):
    """Plain, rounded JSON types so that reruns give identical files."""
    if isinstance(o, dict):
        return {k: clean(v) for k, v in o.items()}
    if isinstance(o, (list, tuple, np.ndarray)):
        return [clean(v) for v in o]
    if isinstance(o, (bool, np.bool_)):
        return bool(o)
    if isinstance(o, (int, np.integer)):
        return int(o)
    if isinstance(o, (float, np.floating)):
        return round(float(o), 6)
    return o


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--results", default=str(Path(__file__).parent / "results"))
    out = Path(ap.parse_args().results)
    out.mkdir(parents=True, exist_ok=True)

    m = data.load_mat()
    cubes, blocks = data.load_cubes(m), data.cue_blocks(m)
    c = run_classifier(cubes, blocks)
    s, paths, r, rank = run_strokes(cubes)
    summary = clean({
        "levels_percent": LEVELS, "channels_lost": [n_lost(l) for l in LEVELS],
        "draws": N_DRAWS, "classifier": c, "strokes": s, "gate": gate(c, s)})
    (out / "summary.json").write_text(json.dumps(summary, indent=1) + "\n")
    (out / "GATE.md").write_text(report.gate_markdown(summary))
    report.contact_sheet(out / "contact_sheet.png", paths, r, rank,
                         (READ_RANK, READ_R))
    log(summary["gate"]["verdict"])


if __name__ == "__main__":
    main()
