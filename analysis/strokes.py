"""Leave-one-character-out stroke decoder on 27-attempt averages (PROTOCOL.md)."""
import numpy as np
from scipy.ndimage import gaussian_filter1d

from data import GO_INDEX, N_CHANNELS

SMOOTH_SD = 4                              # 10 ms bins (40 ms)
STEP = 0.02                                # s
T = np.arange(76) * STEP                   # 0 to 1.5 s after go
OFFSETS = (-6, 0, 6)                       # bins (-60, 0, +60 ms)
LAGS = [round(0.05 * i, 2) for i in range(1, 10)]
STRETCHES = [1.0, 1.25, 1.5, 1.75, 2.0]
ALPHAS = np.array([0.01, 0.03, 0.1, 0.3, 1.0, 3.0, 10.0, 30.0])
N_GROUPS = 5


def averages(cubes):
    """(31, 76, 192, 3): smoothed trial average of each character at each
    sample time and offset. Each character uses only its own trials."""
    m = cubes.astype(float).mean(1)
    m = gaussian_filter1d(m, SMOOTH_SD, axis=1, mode="nearest")
    base = GO_INDEX + 2 * np.arange(len(T))
    return np.stack([m[:, np.minimum(base + o, m.shape[1] - 1), :] for o in OFFSETS],
                    axis=-1)


def target(vel, lag, stretch):
    """(76, 3): template velocity x, y and a pen-moving flag on the neural clock."""
    src = np.arange(len(vel)) * 0.01
    s = (T - lag) / stretch
    on = (s >= 0) & (s <= src[-1])
    out = np.zeros((len(T), 3))
    for k in range(2):
        out[on, k] = np.interp(s[on], src, vel[:, k]) / stretch
    out[:, 2] = on
    return out


def fit_normaliser(av, chars):
    x = av[chars]
    mu = x.mean((0, 1, 3))
    sd = np.maximum(x.std((0, 1, 3)), 0.05)
    return mu, sd


def design(av, norm, c, dead=(), mode=None):
    """(76, 192*3) normalised inputs for one character, optionally silenced."""
    mu, sd = norm
    z = (av[c] - mu[:, None]) / sd[:, None]
    if mode == "broken":
        z[:, dead, :] = (-mu[dead] / sd[dead])[:, None]
    elif mode == "masked":
        z[:, dead, :] = 0.0
    return z.reshape(len(T), -1)


class Solver:
    """Ridge with intercept from per-character sufficient statistics."""

    def __init__(self, xs, chars):
        x = np.concatenate([xs[c] for c in chars])
        self.n = len(x)
        self.xm = x.mean(0)
        xc = x - self.xm
        self.s, self.v = np.linalg.eigh(xc.T @ xc)
        self.s = np.maximum(self.s, 0.0)
        self.xc = xc

    def solve(self, y, alpha):
        ym = y.mean(0)
        w = self.v @ ((self.v.T @ (self.xc.T @ (y - ym))) /
                      (self.s + alpha * self.xc.shape[1])[:, None])
        return w, ym - self.xm @ w


class Fit:
    def __init__(self, norm, alive, lag, stretch, alpha, w, b):
        self.norm, self.alive = norm, alive
        self.lag, self.stretch, self.alpha = lag, stretch, alpha
        self.w, self.b = w, b

    def predict(self, av, c, dead=(), mode=None):
        x = design(av, self.norm, c, dead, mode)
        return x[:, columns(self.alive)] @ self.w + self.b


def columns(alive):
    return (np.asarray(alive)[:, None] * len(OFFSETS) + np.arange(len(OFFSETS))).ravel()


def _corr(a, b):
    a = a - a.mean()
    b = b - b.mean()
    d = np.sqrt((a @ a) * (b @ b))
    return 0.0 if d == 0 else float(a @ b / d)


def fit(av, templates, chars, held_out, alive=None, timing=None):
    """Fit on every character except held_out. The held-out character's neural
    data and template are never read. timing=(lag, stretch) fixes the timing
    (the relearned condition); otherwise it is chosen with the penalty."""
    train = [i for i in range(len(chars)) if i != held_out]
    alive = np.arange(N_CHANNELS) if alive is None else np.sort(alive)
    norm = fit_normaliser(av, train)
    cols = columns(alive)
    xs = {c: design(av, norm, c)[:, cols] for c in train}
    order = np.random.default_rng(0).permutation(train)
    groups = [order[g::N_GROUPS].tolist() for g in range(N_GROUPS)]
    timings = [timing] if timing else [(l, s) for l in LAGS for s in STRETCHES]
    targets = [{c: target(templates[chars[c]], *tm) for c in train} for tm in timings]
    score = np.zeros((len(timings), len(ALPHAS)))
    for val in groups:
        inner = [c for c in train if c not in val]
        solver = Solver(xs, inner)
        xv = np.concatenate([xs[c] for c in val])
        for i, tg in enumerate(targets):
            y = np.concatenate([tg[c] for c in inner])
            for j, alpha in enumerate(ALPHAS):
                w, b = solver.solve(y, alpha)
                p = (xv @ w[:, :2] + b[:2]).reshape(len(val), len(T), 2)
                for k, c in enumerate(val):
                    score[i, j] += _corr(p[k].T.ravel(), tg[c][:, :2].T.ravel())
    i, j = np.unravel_index(int(np.argmax(score)), score.shape)
    lag, stretch = timings[i]
    y = np.concatenate([targets[i][c] for c in train])
    w, b = Solver(xs, train).solve(y, ALPHAS[j])
    return Fit(norm, alive, lag, stretch, float(ALPHAS[j]), w, b)


def path(pred):
    """Decoded velocity (76, 3) -> drawn positions, trimmed by the moving flag."""
    on = np.flatnonzero(pred[:, 2] > 0.5)
    v = pred[on[0]:on[-1] + 1, :2] if len(on) > 1 else pred[:, :2]
    return np.cumsum(v, axis=0)


def resample(p, n=100):
    """Equal arc-length points, centred."""
    seg = np.linalg.norm(np.diff(p, axis=0), axis=1)
    s = np.concatenate([[0.0], np.cumsum(seg)])
    u = np.linspace(0.0, s[-1], n)
    out = np.stack([np.interp(u, s, p[:, k]) for k in range(2)], axis=1)
    return out - out.mean(0)


def shape_r(a, b):
    d = np.sqrt((a * a).sum() * (b * b).sum())
    return 0.0 if d == 0 else float((a * b).sum() / d)


def score(pred, template_shapes, own):
    """Shape correlation with the own template and its rank among all."""
    shape = resample(path(pred))
    r = np.array([shape_r(shape, t) for t in template_shapes])
    return float(r[own]), int(1 + np.sum(r > r[own]))
