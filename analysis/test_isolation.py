"""Altering held-out data must leave every fitted quantity unchanged. Altering
training data must change it (so the comparison can fail).

Run: ~/.cache/scrawl/venv/bin/python analysis/test_isolation.py"""
import numpy as np

import classifier as clf
import data
import strokes


def same(a, b, names):
    for n in names:
        va, vb = getattr(a, n), getattr(b, n)
        if n == "norm":
            assert all(np.array_equal(p, q) for p, q in zip(va, vb)), n
        else:
            assert np.array_equal(va, vb), n


def classifier_test(cubes):
    y = np.repeat(np.arange(31), data.N_TRIALS)
    fold = np.tile(np.arange(data.N_TRIALS) % 9, 31)
    train, test = np.flatnonzero(fold != 0), np.flatnonzero(fold == 0)
    group = fold % 3
    rng = np.random.default_rng(5)
    for window in (clf.POST_GO, clf.PRE_GO):
        x = clf.features(cubes, window)
        flat = cubes.reshape(837, 201, 192).copy()
        flat[test] = rng.integers(0, 20, flat[test].shape)
        x2 = clf.features(flat.reshape(cubes.shape), window)
        y2 = y.copy()
        y2[test] = (y2[test] + 7) % 31
        alive = rng.permutation(192)[:48]
        for al in (None, alive):
            same(clf.fit(x, y, train, al), clf.fit(x2, y2, train, al),
                 ["norm", "alpha", "w", "b"])
    x = clf.features(cubes, clf.POST_GO)
    x2 = x.copy()
    x2[test] = rng.uniform(0, 5, x2[test].shape)
    y2 = y.copy()
    y2[test] = 0
    for raw_zero in (False, True):
        same(clf.fit_dropout(x, y, train, group, raw_zero, 3),
             clf.fit_dropout(x2, y2, train, group, raw_zero, 3),
             ["norm", "alpha", "w", "b"])
    x3 = x.copy()
    x3[train[0]] += 1.0
    assert not np.array_equal(clf.fit(x, y, train).w, clf.fit(x3, y, train).w)
    print("classifier: held-out trials do not affect normaliser, penalty or weights")


def stroke_test(cubes):
    templates = data.load_templates()
    rng = np.random.default_rng(6)
    av = strokes.averages(cubes)
    for held in (0, 19):
        cubes2 = cubes.copy()
        cubes2[held] = rng.integers(0, 20, cubes2[held].shape)
        t2 = dict(templates)
        t2[data.CHARS[held]] = rng.normal(size=(200, 2))
        av2 = strokes.averages(cubes2)
        names = ["norm", "lag", "stretch", "alpha", "w", "b"]
        a = strokes.fit(av, templates, data.CHARS, held)
        same(a, strokes.fit(av2, t2, data.CHARS, held), names)
        alive = rng.permutation(192)[:48]
        timing = (a.lag, a.stretch)
        same(strokes.fit(av, templates, data.CHARS, held, alive, timing),
             strokes.fit(av2, t2, data.CHARS, held, alive, timing), names)
    t3 = dict(templates)
    t3["b"] = templates["b"] * 1.5
    b = strokes.fit(av, t3, data.CHARS, 0)
    assert not np.array_equal(strokes.fit(av, templates, data.CHARS, 0).w, b.w)
    print("strokes: the held-out character's data and template affect nothing")


if __name__ == "__main__":
    c = data.load_cubes(data.load_mat())
    classifier_test(c)
    stroke_test(c)
