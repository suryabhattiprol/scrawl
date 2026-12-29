"""Single-trial classifier. Settings are those of PROTOCOL.md.

Every fit function takes the full arrays plus the training indices and indexes
them itself, so test_isolation.py can alter the other trials and compare."""
import numpy as np
from scipy.ndimage import gaussian_filter1d

from data import GO_INDEX, N_CHANNELS

SMOOTH_SD = 3          # 10 ms bins (30 ms)
BIN = 10               # 100 ms
POST_GO = (GO_INDEX, GO_INDEX + 150)
PRE_GO = (0, GO_INDEX)
ALPHAS = np.array([0.01, 0.03, 0.1, 0.3, 1.0, 3.0, 10.0, 30.0])
SD_FLOOR = 0.05        # counts
N_CLASSES = 31
DROPOUT_COPIES = 10
DROPOUT_MAX = 0.95


def features(cubes, window):
    """(chars, trials, 201, ch) counts -> (chars*trials, bins, ch). Smoothing
    stays inside the window, so the pre-go window never sees post-go data."""
    x = cubes[:, :, window[0]:window[1], :].astype(float)
    x = gaussian_filter1d(x, SMOOTH_SD, axis=2, mode="nearest")
    n_bins = x.shape[2] // BIN
    x = x[:, :, :n_bins * BIN].reshape(*x.shape[:2], n_bins, BIN, x.shape[3]).mean(3)
    return x.reshape(-1, n_bins, x.shape[3])


def fit_normaliser(x, train):
    xt = x[train]
    return xt.mean(0), np.maximum(xt.std((0, 1)), SD_FLOOR)


def normalise(x, norm):
    mu, sd = norm
    return (x - mu) / sd


def broken(z, norm, dead):
    """Dead channels read a raw count of zero, through the original normaliser."""
    mu, sd = norm
    out = z.copy()
    out[:, :, dead] = -mu[:, dead] / sd[dead]
    return out


def masked(z, dead):
    """Dead channels held at their training mean (normalised zero)."""
    out = z.copy()
    out[:, :, dead] = 0.0
    return out


def flat(z):
    return z.reshape(len(z), -1)


class Model:
    def __init__(self, norm, alive, w, b, alpha):
        self.norm, self.alive, self.w, self.b, self.alpha = norm, alive, w, b, alpha

    def predict(self, z):
        """z: normalised features for all 192 channels, already silenced."""
        return np.argmax(flat(z[:, :, self.alive]) @ self.w + self.b, axis=1)


def fit(x, y, train, alive=None):
    """Ridge on one-hot labels in the dual. The penalty (alpha x features) is
    chosen by exact leave-one-out on the training trials only. alive restricts
    the channels (the relearned condition)."""
    alive = np.arange(N_CHANNELS) if alive is None else np.sort(alive)
    norm = fit_normaliser(x, train)
    a = flat(normalise(x[train], norm)[:, :, alive])   # columns have zero mean
    yt = np.asarray(y)[train]
    onehot = np.eye(N_CLASSES)[yt]
    ybar = onehot.mean(0)
    yc = onehot - ybar
    s, u = np.linalg.eigh(a @ a.T)
    s = np.maximum(s, 0.0)
    uty = u.T @ yc
    u2 = u * u
    best = None
    for alpha in ALPHAS:
        lam = alpha * a.shape[1]
        shrink = s / (s + lam)
        fitted = u @ (shrink[:, None] * uty)
        lev = 1.0 / len(yt) + u2 @ shrink
        err = (yc - fitted) / (1.0 - lev)[:, None]
        key = (np.mean(np.argmax(onehot - err, 1) == yt), -np.mean(err ** 2))
        if best is None or key > best[0]:
            best = (key, alpha, lam)
    _, alpha, lam = best
    w = a.T @ (u @ (uty / (s + lam)[:, None]))
    return Model(norm, alive, w, ybar, float(alpha))


def silence_random(z, norm, rng, raw_zero):
    """Silence a random fraction (0 to DROPOUT_MAX) of channels per trial."""
    mu, sd = norm
    out = z.copy()
    for i in range(len(out)):
        k = int(round(rng.uniform(0.0, DROPOUT_MAX) * N_CHANNELS))
        dead = rng.permutation(N_CHANNELS)[:k]
        out[i][:, dead] = -mu[:, dead] / sd[dead] if raw_zero else 0.0
    return out


def _ridge_primal(a, y):
    am, ym = a.mean(0), y.mean(0)
    ac = a - am
    s, v = np.linalg.eigh(ac.T @ ac)
    s = np.maximum(s, 0.0)
    vty = v.T @ (ac.T @ (y - ym))

    def solve(lam):
        w = v @ (vty / (s + lam)[:, None])
        return w, ym - am @ w
    return solve


def fit_dropout(x, y, train, inner_group, raw_zero, seed):
    """Decoder trained with random channel dropout. inner_group holds one of
    three labels per trial (only training entries are read)."""
    norm = fit_normaliser(x, train)
    z = normalise(x, norm)
    y = np.asarray(y)
    rng = np.random.default_rng(seed)

    def augmented(idx):
        a = np.concatenate([flat(silence_random(z[idx], norm, rng, raw_zero))
                            for _ in range(DROPOUT_COPIES)])
        return a, np.eye(N_CLASSES)[np.tile(y[idx], DROPOUT_COPIES)]

    correct = np.zeros(len(ALPHAS))
    for g in range(3):
        itr = train[inner_group[train] != g]
        iva = train[inner_group[train] == g]
        solve = _ridge_primal(*augmented(itr))
        val = flat(silence_random(z[iva], norm, rng, raw_zero))
        for j, alpha in enumerate(ALPHAS):
            w, b = solve(alpha * val.shape[1] * DROPOUT_COPIES)
            correct[j] += np.sum(np.argmax(val @ w + b, 1) == y[iva])
    alpha = ALPHAS[int(np.argmax(correct))]
    a, t = augmented(train)
    w, b = _ridge_primal(a, t)(alpha * a.shape[1] * DROPOUT_COPIES)
    return Model(norm, np.arange(N_CHANNELS), w, b, float(alpha))
