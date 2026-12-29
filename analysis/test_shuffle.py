"""Why the shuffled-label check fell below its interval. Run after the results
were seen, so it explains the miss and does not turn it into a pass.

run.py shuffles labels across the whole set, which leaves the folds unbalanced.
Here labels are shuffled within each fold instead.

    ~/.cache/scrawl/venv/bin/python analysis/test_shuffle.py"""
import run  # first: it caps the math threads before numpy loads

import numpy as np

import classifier as clf
import data


def main():
    x = clf.features(data.load_cubes(data.load_mat()), clf.POST_GO)
    y = np.repeat(np.arange(31), data.N_TRIALS)
    fold = run.stratified_folds()
    rng = np.random.default_rng(2)
    acc = []
    for _ in range(run.N_SHUFFLES):
        ys = y.copy()
        for f in range(9):
            i = np.flatnonzero(fold == f)
            ys[i] = rng.permutation(ys[i])
        p = np.zeros(len(y), int)
        for f in range(9):
            train, test = np.flatnonzero(fold != f), np.flatnonzero(fold == f)
            m = clf.fit(x, ys, train)
            p[test] = m.predict(clf.normalise(x[test], m.norm))
        acc.append(np.mean(p == ys))
    print(f"shuffled within folds: mean {100 * np.mean(acc):.1f}% "
          f"(range {100 * min(acc):.1f}% to {100 * max(acc):.1f}%), chance 3.2%")


if __name__ == "__main__":
    main()
