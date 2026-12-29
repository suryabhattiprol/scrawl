"""Loading of the raw files. No statistics are computed here: nothing in this
module pools information across trials."""
from pathlib import Path

import numpy as np
import scipy.io as sio

RAW = Path.home() / ".cache" / "scrawl" / "raw"

# 31 characters; the 32nd cue, doNothing, is excluded everywhere.
CHARS = list("abcdefghijklmnopqrstuvwxyz") + [
    "greaterThan", "comma", "apostrophe", "tilde", "questionMark"]
N_TRIALS = 27          # per character
GO_INDEX = 50          # 0-based bin of the go cue (bin 51 in the readme)
N_CHANNELS = 192


def load_mat():
    return sio.loadmat(RAW / "singleLetters.mat")


def cue_blocks(mat):
    """(31, 27) array: recording block of trial k of character c.

    Trial k of a character cube is the k-th occurrence of that cue; this is
    verified bin for bin against the continuous time series."""
    cues = [str(c[0][0]) for c in mat["characterCues"]]
    go = mat["goPeriodOnsetTimeBin"].ravel().astype(int)
    ts = mat["neuralActivityTimeSeries"]
    bn = mat["blockNumsTimeSeries"].ravel()
    out = np.zeros((len(CHARS), N_TRIALS), int)
    for c, ch in enumerate(CHARS):
        idx = [i for i, q in enumerate(cues) if q == ch]
        assert len(idx) == N_TRIALS, (ch, len(idx))
        cube = mat["neuralActivityCube_" + ch]
        for k, i in enumerate(idx):
            start = go[i] - GO_INDEX - 1
            assert np.array_equal(cube[k], ts[start:start + 201]), (ch, k)
            out[c, k] = bn[go[i] - 1]
    return out


def load_cubes(mat):
    """(31, 27, 201, 192) raw threshold-crossing counts per 10 ms bin."""
    return np.stack([mat["neuralActivityCube_" + c] for c in CHARS])


def load_templates():
    """Character -> (n, 2) pen velocity of someone else's mouse tracing, 100 Hz."""
    t = sio.loadmat(RAW / "computerMouseTemplates.mat")
    return {c: np.asarray(t[c], float) for c in CHARS}
