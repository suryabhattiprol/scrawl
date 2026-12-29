"""Fill the result tables in README.md and docs/devpost.md from summary.json.

    python3 docs/make_tables.py            rewrite the tables
    python3 docs/make_tables.py --check    exit 1 if any table is out of date
"""
import json
import re
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
FILES = [ROOT / "README.md", ROOT / "docs" / "devpost.md"]
S = json.loads((ROOT / "analysis" / "results" / "summary.json").read_text())


def pct(v):
    return f"{100 * v:.1f}%"


def accuracy():
    c = S["classifier"]["conditions"]
    rows = ["| Channels silenced | broken | masked | relearned | relearned minus masked (points) |",
            "|---|---|---|---|---|"]
    for level, n in zip(S["levels_percent"], S["channels_lost"]):
        k = str(level)
        rows.append(f"| {level}% ({n}) | " +
                    " | ".join(pct(c[x][k]["mean"]) for x in ("broken", "masked", "relearned")) +
                    f" | {100 * c['relearned_minus_masked'][k]['mean']:.1f} |")
    return rows


def dropout():
    c = S["classifier"]["conditions"]
    rows = ["| Decoder, never refit after the loss | 0% silenced | 75% silenced |", "|---|---|---|"]
    for name, key in (("Original, `broken`", "broken"),
                      ("Original, `masked`", "masked"),
                      ("Dropout-trained (mean fill), `broken` input", "dropout_mean_broken"),
                      ("Dropout-trained (mean fill), `masked` input", "dropout_mean_masked"),
                      ("Dropout-trained (zero fill), `broken` input", "dropout_zero_broken"),
                      ("Dropout-trained (zero fill), `masked` input", "dropout_zero_masked")):
        rows.append(f"| {name} | {pct(c[key]['0']['mean'])} | {pct(c[key]['75']['mean'])} |")
    return rows


def drawings():
    c = S["strokes"]["conditions"]
    rows = ["| Channels silenced | broken | masked | relearned |", "|---|---|---|---|"]
    for level in S["levels_percent"]:
        rows.append(f"| {level}% | " + " | ".join(
            f"{c[x][str(level)]['readable_letters_median']:g}"
            for x in ("broken", "masked", "relearned")) + " |")
    return rows


def main():
    check = "--check" in sys.argv
    stale = []
    for path in FILES:
        old = new = path.read_text()
        for name, build in (("accuracy", accuracy), ("dropout", dropout), ("drawings", drawings)):
            pattern = re.compile(rf"(<!-- table:{name} -->\n).*?(<!-- /table -->)", re.S)
            new, n = pattern.subn(lambda m: m[1] + "\n".join(build()) + "\n" + m[2], new)
            if n != 1:
                sys.exit(f"{path.name}: expected one '{name}' table marker, found {n}")
        if new != old:
            stale.append(path.name)
            if not check:
                path.write_text(new)
    if check and stale:
        sys.exit("out of date: " + ", ".join(stale))
    print("tables match summary.json" if check else "tables written")


if __name__ == "__main__":
    main()
