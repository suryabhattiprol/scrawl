"""No displayed guess may come from a model that saw its trial.

    ~/.cache/scrawl/venv/bin/python analysis/test_leakage.py

--leaky trains every model on all trials and must make this fail. A normal run
also does that itself and requires each check to catch it."""
import run

import argparse
import json

import numpy as np
from scipy.stats import binom

import classifier as clf
import data
import export

SINGLE_TRIALS = 5
SHUFFLES = 3
EVERYTHING = np.arange(31 * data.N_TRIALS)


def leaky_split(fold):
    return lambda f: (EVERYTHING, np.flatnonzero(fold == f))


def altered(cubes, y, trials, rng):
    """Features and labels with those trials' data and label replaced."""
    c = cubes.reshape(len(y), *cubes.shape[2:]).copy()
    c[trials] = rng.integers(0, 20, c[trials].shape)
    y2 = y.copy()
    y2[trials] = (y2[trials] + 7) % 31
    return clf.features(c.reshape(cubes.shape), clf.POST_GO), y2


def same(a, b):
    return (all(np.array_equal(p, q) for p, q in zip(a.norm, b.norm))
            and a.alpha == b.alpha and np.array_equal(a.w, b.w)
            and np.array_equal(a.b, b.b))


def models_unchanged(rec, x2, y2, perm):
    if not same(rec["full"], clf.fit(x2, y2, rec["train"])):
        return False
    return all(same(m, clf.fit(x2, y2, rec["train"], perm[run.n_lost(run.LEVELS[li]):]))
               for (li, _), m in rec["relearned"].items())


def check_held_out(x, pred, record, perm):
    """Each trial predicted once, by a model whose training set lacks it."""
    seen = np.concatenate([r["test"] for r in record])
    assert np.array_equal(np.sort(seen), EVERYTHING), "not predicted exactly once"
    for r in record:
        assert not np.intersect1d(r["train"], r["test"]).size, \
            "a predicted trial is in its model's training set"
        # the recorded models are the ones behind the predictions
        z = clf.normalise(x[r["test"]], r["full"].norm)
        for li, level in enumerate(run.LEVELS):
            dead = perm[:run.n_lost(level)]
            relearned = r["relearned"].get((li, 0), r["full"])
            assert np.array_equal(pred["relearned"][li, r["test"]],
                                  relearned.predict(z))
            assert np.array_equal(pred["masked"][li, r["test"]],
                                  r["full"].predict(clf.masked(z, dead)))
            if level:
                assert np.array_equal(pred["broken"][li, r["test"]],
                                      r["full"].predict(clf.broken(z, r["full"].norm, dead)))


def check_unaffected(cubes, y, record, perm):
    """All of a fold's predicted trials changed at once, then some one by one."""
    rng = np.random.default_rng(5)
    for f, r in enumerate(record):
        assert models_unchanged(r, *altered(cubes, y, r["test"], rng), perm), \
            f"fold {f}: a model changed with its predicted trials"
        run.log(f"  fold {f}: models unaffected by their predicted trials")
    for t in rng.choice(len(y), SINGLE_TRIALS, replace=False):
        r = next(r for r in record if t in r["test"])
        assert models_unchanged(r, *altered(cubes, y, [t], rng), perm), t


def check_tallies():
    states = json.loads((export.SITE / "states.json").read_text())
    saved = np.load(export.PREDICTIONS)
    y = saved["char_id"]
    for h, ch in enumerate(export.LETTERS):
        for li, level in enumerate(run.LEVELS):
            for n in run.CONDITIONS:
                assert (states[ch]["levels"][str(level)][n]["guesses"]
                        == export.tally(saved[n][li], y, h)), (ch, level, n)


def check_shuffled(x, y, fold, perm, split):
    """Permuted labels through the export path: the share of the 27 guesses that
    name the letter must not exceed chance."""
    rng = np.random.default_rng(3)
    total = np.zeros((3, len(run.LEVELS)))
    for _ in range(SHUFFLES):
        ys = rng.permutation(y)
        pred, _ = export.guess_run(x, ys, fold, perm, split)
        for ci, n in enumerate(run.CONDITIONS):
            for li in range(len(run.LEVELS)):
                total[ci, li] += sum(dict(export.tally(pred[n][li], ys, c)).get(c, 0)
                                     for c in range(31))
        if split:
            break
    n = len(y) * (1 if split else SHUFFLES)
    share = total / n
    limit = binom.ppf(0.9999, n, 1 / 31) / n
    run.log(f"shuffled labels: guesses naming the letter {share.min():.4f} to "
            f"{share.max():.4f}, limit {limit:.4f}, chance {1 / 31:.4f}")
    assert share.max() <= limit, "shuffled labels are guessed above chance"


def must_fail(name, check):
    try:
        check()
    except AssertionError as e:
        print(f"leaky version caught by {name}: {e}")
        return
    raise SystemExit(f"{name} did not catch the leaky version")


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--leaky", action="store_true")
    leaky = ap.parse_args().leaky

    cubes = data.load_cubes(data.load_mat())
    x = clf.features(cubes, clf.POST_GO)
    y = np.repeat(np.arange(31), data.N_TRIALS)
    fold = run.stratified_folds()
    perm = run.draws()[export.choose_draw(export.load_summary())[0]]
    bad = leaky_split(fold)

    split = bad if leaky else None
    pred, record = export.guess_run(x, y, fold, perm, split)
    check_held_out(x, pred, record, perm)
    saved = np.load(export.PREDICTIONS)
    assert all(np.array_equal(saved[n], pred[n]) for n in run.CONDITIONS), \
        "these are not the exported predictions"
    check_tallies()
    check_unaffected(cubes, y, record, perm)
    check_shuffled(x, y, fold, perm, split)
    if leaky:
        return

    lpred, lrecord = export.guess_run(x, y, fold, perm, bad)
    must_fail("the training-set check",
              lambda: check_held_out(x, lpred, lrecord, perm))
    must_fail("the perturbation check",
              lambda: check_unaffected(cubes, y, lrecord, perm))
    must_fail("the shuffled-label check",
              lambda: check_shuffled(x, y, fold, perm, bad))
    print("no leakage: every displayed guess is from a model that never saw its trial")


if __name__ == "__main__":
    main()
