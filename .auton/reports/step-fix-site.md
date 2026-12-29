# Step: fix site/ findings (2026-12-29)

Status: done. Not committed, no branch change, no video.

## Changes
The stopped agent's uncommitted edits to app.js, draw.js, evidence.js and index.html already covered every finding. I added one edit: the meta description in index.html no longer says the decoder recovers "the letters".

## Verify
- `node --check` on app.js, draw.js, evidence.js: no errors.
- Against site/data: naming at 75% is 9 / 63 / 73%; median readable 1 / 3.5 / 10.5; shuffled 2.7% vs 2.9 to 3.6%; rule rank 3, r 0.60; shown draw index 10 of 30 (11th); silenced sets are nested across levels.
- Headless Chrome, 1280x720: start, "a" not told at 75%, told, retrained and evidence screens all read correctly and fit. Start screen shows no "Mean of 30" and labels dots as a 27-attempt average.

## Notes
- Dead-electrode flash: checked by reading code only (`state.from` in draw.js), not on screen, since it is a 700 ms animation.
- The "27 attempts" dot label appears on the 0% screen only; loss screens use the arraycap for the mark legend (the footer still says drawings average 27 attempts).
- I did not check other screen sizes.
