"""Print shapes, trials per character, template format, electrode geometry and
the cue-by-block table. (Not named inspect.py: that would shadow the standard
library module numpy imports.)"""
import numpy as np

import data


def main():
    m = data.load_mat()
    print("time series", m["neuralActivityTimeSeries"].shape,
          "| geometry map", m["arrayGeometryMap"].shape)
    cues = [str(c[0][0]) for c in m["characterCues"]]
    print("cue types", len(set(cues)), "| trials per cue",
          sorted({cues.count(c) for c in set(cues)}))
    print("cube shape per character", m["neuralActivityCube_a"].shape)

    blocks = data.cue_blocks(m)
    ids = sorted(set(blocks.ravel()))
    print("\ncue-by-block table (rows: characters, columns: block number)")
    print("char".ljust(14) + "".join(f"{b:>4}" for b in ids))
    for c, ch in enumerate(data.CHARS):
        print(ch.ljust(14) + "".join(f"{np.sum(blocks[c] == b):>4}" for b in ids))

    t = data.load_templates()
    n = [len(v) for v in t.values()]
    print(f"\ntemplates: {len(t)} velocity traces (x, y) at 100 Hz, "
          f"{min(n)} to {max(n)} samples")

    g = m["arrayGeometryMap"]
    print("\narrayGeometryMap (0.4 mm pitch; rows toward the central sulcus, "
          "columns medial). Channels 1-96 lateral array, 97-192 medial.")
    print(g)
    assert sorted(g[g > 0].tolist()) == list(range(1, 97))


if __name__ == "__main__":
    main()
