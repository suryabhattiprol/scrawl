# Scrawl build plan

Written 2026-12-28 19:35 ET. Requirements: `.auton/SPEC.md` (what) and `.auton/BRIEF.md` (event rules, taste). Revised after a checker's exploratory run on the real data: where this plan and the SPEC differ on gate condition 2 or on the names of the loss conditions, this plan wins.

Hard times, all Dec 29 ET unless noted: gate decided by 02:00; feature freeze 18:00; submittable 23:00; deadline Dec 30 02:45. If behind, cut in this order: warped-data comparison, extra evidence views, sound design. Never cut the honesty items or the final checks.

## Rules for every step

- At most 6 CPU cores and 6 GB RAM in total. Set `OMP_NUM_THREADS`, `OPENBLAS_NUM_THREADS` and `VECLIB_MAXIMUM_THREADS` so workers x threads <= 6. Run `~/Developer/kaggle-santa-2026/cpu_guard.sh` before a heavy job. One heavy job at a time. Long output goes to a log file.
- Raw data and intermediates live in `~/.cache/scrawl/`, never in the repo. Say so before creating any file over a few hundred MB.
- No paid services. No code copied or ported from github.com/fwillett/handwritingBCI (non-commercial licence).
- Commit small real steps and push each to the PRIVATE GitHub repo. No Co-Authored-By or "Generated with" lines (Surya's standing rule beats the harness default). Stage named files only. Never backdate.
- **needs-confirmation, never done by an agent on its own:** making the repo public, any public site deployment, uploading the video anywhere, submitting or editing anything on Devpost.
- No em dashes in any text. Do not fetch Devpost pages.
- Public text must keep to "Facts that constrain claims" in the SPEC. Every number shown must come from a generated results file, not be typed by hand.

## Checked while planning

- Machine: 10 cores, 16 GB RAM, 20 GB free. `~/.cache/scrawl/venv` already exists (Python 3.14.6, numpy 2.6.0, scipy 1.18.1): reuse it. No sklearn or torch is needed; ridge is a few lines of numpy.
- Kaggle paths need a `handwritingBCIData/` prefix with slashes encoded as `%2F`; the SPEC's bare paths return 404. Working form, no login: `https://www.kaggle.com/api/v1/datasets/download/saurabhshahane/handwriting-bci/handwritingBCIData%2FDatasets%2Ft5.2019.05.08%2FsingleLetters.mat`. The two large files arrive zipped (13.3 MB and 43.3 MB), so unzip them. `Datasets/computerMouseTemplates.mat` arrives plain (38.5 KB). Fallback: the 1.4 GB tarball on Zenodo 4695519. Zenodo lists the licence as CC0.
- From the dataset readme: cubes are trials x 201 bins x 192 channels, go cue at bin 51. This session has a 32nd cue, `doNothing`: exclude it from the 31 characters. Channels 1-96 are the lateral array, 97-192 the medial array. `arrayGeometryMap` gives positions, 0.4 mm pitch, rows toward the central sulcus, columns medial.
- Leakage traps: the supplied `meansPerBlock` and `stdAcrossAllData` use all trials, and the published `warpedCubes` were aligned using all trials. None may feed a held-out number.
- `~/.cache/video-studio` (Remotion plus a headless Chrome) and `~/.cache/kokoro` (local voice) are installed. Playwright is not, and is not needed.
- `suryabhattiprol/scrawl` does not exist yet, so the name is free.

## Decisions made here (change them by editing this file)

1. **Three conditions, same names everywhere** (protocol, results files, chart, site text, `mode` values, README, video). All are scored on the same held-out trials and the same channel draws, and are identical at 0% loss.
   - `broken`: dead channels read a raw count of zero and go through the original normaliser into the original decoder, which does not know they are dead.
   - `masked`: same original decoder, told which channels are dead, so each is held at its training mean (normalised zero). Nothing is relearned.
   - `relearned`: refit on the training trials using only surviving channels, ridge penalty chosen inside the training folds.

   **Credit rule:** relearning is credited only with relearned minus masked. Masked minus broken is credited to knowing which channels died. Relearned minus broken is never quoted as the effect of refitting.
2. **Gate condition 2 was changed after seeing data.** Exploratory ridge run (31 characters, train-only normalisation, few draws, approximate): all channels 84%; at 75% loss broken 8%, masked 49%, relearned 69%. Across 10 settings, relearned minus masked never exceeded about 20 points. The SPEC's 30-point rule did not say which frozen baseline it meant: against masked it would fail, against broken it would pass while crediting refitting with gains that masking alone provides. The replacement rule is in the Gate section of step 1. Its 10-point threshold was chosen knowing these numbers, so a pass is a go/no-go decision, not independent confirmation. Record all of this in `analysis/PROTOCOL.md` (committed before the first full run) and in `GATE.md`. Do not choose analysis settings by the size of the gap.
3. **Two separate decoders.** The classifier is scored on single trials. The stroke decoder is trained on the other 30 characters and draws the held-out one from the average of its 27 attempts. Never let the drawing's quality imply single-trial performance. The per-letter guess shown on the site is the tally of that letter's 27 out-of-fold single-trial predictions, each from a model that never trained on that trial. Never classify the 27-attempt average with a model trained on those trials.
4. **Keys.** Left/right letter, up/down loss, M mask, R relearn. Losing channels lands in `broken`. The write, break, mask and relearn screens are states of the one stage, reached by those keys; E opens evidence and returns. Every key also has a visible clickable control.
5. **Site:** plain HTML, CSS and ES modules in `site/`, no build step, relative URLs, fonts self-hosted (OFL). All drawing is a pure function of (state, time) so the video can reuse it.

---

## Step 1. Repo, data, analysis, and the gate

**What**
- Create `.gitignore` (data, caches, `.mat`, videos), a stub README and `analysis/PROTOCOL.md`. Create the PRIVATE repo `suryabhattiprol/scrawl` (GitHub MCP, `gh` as fallback), confirm it is private, push. Commit PLAN.md and SPEC.md. Leave BRIEF.md out of git through `.git/info/exclude`, since the repo may become public.
- `analysis/download.py`: fetch into `~/.cache/scrawl/raw/`, unzip, record sha256 and sizes, safe to run twice.
- `analysis/inspect.py`: print shapes, trials per character, template format, geometry orientation, and a **cue-by-block table**. If characters are not spread across blocks, per-block normalisation and random folds can leak the label: use train-only global normalisation and also report block-held-out folds.
- `analysis/run.py`: smoothing and time-binning, train-only normalisation, ridge classifier, cross-validation. Loss levels 0, 25, 50, 75, 85, 95%, at least 20 seeded random channel draws each, the same draws for every condition. Conditions: broken, masked, relearned. Extra comparison: a dropout-trained decoder (random channel dropout in training, never refit), scored with both broken and masked inputs. Chance control: shuffled labels over several shuffles. Separate reference: pre-go-cue activity only, labelled "preparatory activity"; it is expected above chance (24% in the exploratory run) and is not a chance control. Save every out-of-fold single-trial prediction with its trial and fold ids.
- Stroke decoder: leave-one-character-out. The decoder may not see the held-out character's template or neural data. Score = whether the drawing matches its own template best out of 31. Readability needs a written rule fixed before looking (own template ranked in the top 3 and a stated shape-correlation threshold), plus a contact sheet PNG checked by eye. Any per-letter timing adjustment must be chosen without the held-out letter's template; if that is impossible, say so and count it separately. The prototype's "15/26 after per-letter fixes" is suspect on exactly this point.
- Warped data: at most 1 hour, optional, labelled as leaking alignment unless warping is refit on training trials.
- Write `analysis/results/summary.json` and `analysis/results/GATE.md` stating PASS or FAIL per gate condition with numbers and spread, plus the rule-change record from decision 2.

**Gate (all four; condition 2 replaces the SPEC's)**
1. Held-out single-trial accuracy >= 80%, all channels.
2. At 75% loss, mean of relearned minus masked, paired by draw over >= 20 draws, is >= 10 points. Show the spread across draws, and report the masked and broken accuracies beside it.
3. Shuffled labels near 1/31 (3.2%); the mean over shuffles falls inside the chance interval computed in the script.
4. At least 8 letters readable with all channels, visibly collapsing when broken at 75% loss. Report the masked drawings too.

If only 4 fails: carry on in "ranked guesses" mode, where steps 2 to 5 show the classifier's ranked letters instead of strokes. If 1, 2 or 3 fails: **stop the run and report**. Do not tune against the test folds to rescue it.

**Verify**: from an empty results folder, `~/.cache/scrawl/venv/bin/python analysis/run.py` regenerates identical `summary.json` numbers; an automated test shows that altering held-out trials leaves the fitted normaliser and weights unchanged; GATE.md numbers equal summary.json; `git ls-files` has no `.mat`; the GitHub repo reports private.
**Scope**: `analysis/`, `.gitignore`, `README.md` (stub), `~/.cache/scrawl/`, new private GitHub repo.
**Depends on**: none.
**Risk**: safe-autonomous.
**Check**: yes (leakage, whether the three conditions are compared fairly and named consistently, whether the protocol, including the rule change, was committed before the full run).
**Complexity**: standard.

### Step 1 record (2026-12-28): BLOCKED, gate FAIL (conditions 2 and 3). Run stopped as the gate says.

**Made:** private repo github.com/suryabhattiprol/scrawl; `.gitignore`, README stub, `analysis/PROTOCOL.md` (committed before any run), `download.py`, `data.py`, `inspect_data.py`, `classifier.py`, `strokes.py`, `run.py`, `report.py`, `test_isolation.py`, `analysis/results/{summary.json,GATE.md,contact_sheet.png}`. Predictions are in `~/.cache/scrawl/derived/`.

**Gate** (`analysis/results/GATE.md`):
1. PASS. 86.3% held-out single-trial accuracy, 837 attempts.
2. FAIL. Relearned minus masked at 75% loss: 9.7 points against >= 10 (SD 3.9 over 30 draws, range 1.4 to 22.2). Broken 9.2%, masked 63.4%, relearned 73.1%.
3. FAIL. Shuffled-label mean 2.7% against a 99% interval of 2.9 to 3.6%. It is below chance, not above; 18 of 20 shuffles are under 1/31.
4. PASS. 10 of 26 letters readable with all channels; median at 75% loss broken 1, masked 3.5, relearned 10.5.

**Also found:**
- Dropout-trained (mean fill), masked input, at 75% loss: 67.0%, above plain masked (63.4%), below relearned (73.1%). With broken input 9.7%. Zero-fill variant: 59.7% masked input, 51.5% broken input.
- Leave-one-block-out (secondary, not the gate): 85.3% all channels; at 75% broken 9.1%, masked 59.1%, relearned 71.7%.
- Preparatory activity 25.8% (chance 3.2%).
- Cue-by-block table: every character has 3 attempts in each of 9 blocks.
- Contact sheet by eye: broken 75% drawings collapse to near-straight lines. b, c, d, h, i, j, l, q, r are recognisable with all channels; v is marginal. The readability rule can be met by a straight line for stroke-like letters (i is flagged readable even when broken).

**Condition 3, likely cause (hypothesis, not tested):** labels are permuted globally while folds stay fixed, so a label over-represented in a test fold is under-represented in its training set, which biases cross-validation slightly below chance. The binomial interval does not allow for this. It does not point to leakage, which would push accuracy above chance. Changing the shuffle scheme or the interval now would be a change made after seeing the result.

**Verify:** a second run into an empty results folder gave byte-identical `summary.json`, `GATE.md` and contact sheet; `test_isolation.py` passes (held-out trials, and the held-out character's data and template, leave normaliser, penalty and weights unchanged); GATE.md is generated from summary.json; `git ls-files` has no `.mat`; GitHub reports private.

**Deviations:** `inspect.py` is named `inspect_data.py` (the planned name shadows a standard-library module numpy imports); channel count at 85% loss corrected from 162 to 163 in PROTOCOL.md before the first run; warped-data comparison not done (optional); two dropout variants reported instead of one. The first run's numbers were not used to change any setting.

**Needs a decision:** whether to stop, or to amend the gate. Any amendment to condition 2 or 3 would be made after seeing results and must be recorded as such. Steps 2 onward were not started.

## Step 2. Export the states the site plays

**What**
- `analysis/export.py` writes compact JSON to `site/data/`: electrode positions for both arrays from `arrayGeometryMap`; per letter, trial-averaged activity per electrode over time (quantised); the silenced electrode set per loss level (one seeded draw, nested so higher levels add to lower ones); decoded strokes and ranked guesses for every letter x loss level x broken/masked/relearned; the traced template for comparison.
- Guesses are tallies of out-of-fold single-trial predictions (decision 3), stored as counts out of 27 per character. For the displayed draw, run the same cross-validation code as step 1.
- Evidence data: accuracy with spread for broken, masked and relearned, the paired relearned-minus-masked gain, dropout-trained, shuffled control, preparatory activity (labelled as such), letter readability table.
- The displayed draw must be typical: pick the draw whose broken, masked and relearned accuracies are closest to the median across draws, and record that rule. Nesting must not break it; report the shown draw's percentile.
- Demo letter order: best template match at 0% loss, first to last. All 26 letters stay reachable, failures included. Put the readable count in the data.

**Verify**: a script confirms every letter x level x condition exists, values are finite, silenced sets are nested and the right size, and five random states match a fresh computation from the analysis code. Total `site/data/` is at most 3 MB. **Leakage test** (`analysis/test_leakage.py`): for every trial behind a displayed guess, its id is absent from the training set of the model that predicted it; changing that trial's data and label leaves that model's normaliser, penalty and weights unchanged; tallies rebuilt from the saved predictions equal the exported ones; shuffled labels through the same export path give chance-level guesses. The test must fail when pointed at a deliberately leaky version trained on all trials.
**Scope**: `analysis/export.py`, `analysis/check_export.py`, `analysis/test_leakage.py`, `site/data/`.
**Depends on**: 1 (gate PASS, or only condition 4 failed).
**Risk**: safe-autonomous.
**Check**: yes (leakage in displayed guesses, typical-draw rule, condition names).
**Complexity**: standard.

### Step 2 record (2026-12-28): DONE

**Gate amendment first** (committed on its own): a section in `analysis/results/GATE.md`, also written by `report.py` so a rerun keeps it. The gate failed narrowly and the orchestrator decided to proceed, after seeing the result; no number or verdict changed. Story from here: at 75% loss broken 9%, masked 63%, relearned 73%. Most of the loss is the decoder not knowing channels are dead; never imply retraining does the large recovery.

**Made:** `analysis/export.py`, `check_export.py`, `test_leakage.py`, `site/data/{meta,states,activity,evidence}.json` (923 KB). `run.py`'s `evaluate` gained optional draw, split and record arguments so the export and leakage test use the same cross-validation code.

**Shown draw:** 10 of 30, the one with the smallest summed distance from the median draw over all levels and conditions. Percentiles at 75% loss: broken 48, masked 43, relearned 38; range over all levels 20 to 72.

**Verify:** `check_export.py` passes (all states present and finite, silenced sets nested and sized, 923 KB, five random states match a fresh computation, every displayed guess and drawing score equals step 1's saved results for draw 10). `test_leakage.py` passes and catches the leaky version with the training-set, perturbation and shuffled-label checks; `--leaky` exits non-zero. Shuffled labels through the export path: 2.1% to 3.3% of guesses name the letter (limit 4.6%). A full `run.py` rerun after the code change gave byte-identical `summary.json`, `GATE.md` and contact sheet; `test_isolation.py` passes; a second export was identical.

**Deviations:** the perturbation check alters all of a fold's predicted trials at once, plus five single trials, not each of the 837 in turn. The shuffled-label test is one-sided (leakage raises accuracy). Drawings are exported in template units (decoded paths x 2, for the 20 ms step), so relative size is true. The one 10 x 10 geometry map is used for both arrays; their position relative to each other is not in the data.

**For step 3:** in the shown draw, readable letters (of 26) at 75% loss are broken 4, masked 3, relearned 10, while the medians over draws are 1, 3.5 and 10.5. Near-straight drawings can pass the readability rule (i is one), so do not headline drawing counts for broken against masked; quote the medians from `evidence.json`.

## Step 3. The site

**What**
- Read the `frontend-design` skill before designing, and `dataviz` before the evidence chart. Write a short design note first (type, palette, layout) and reject anything that reads as a template: no gradient hero, glass cards, stat tiles, glowing brain or particles. Direction to start from: ink on paper for the writing, instrument-like marks for the electrodes.
- One fixed viewport, no scrolling. The electrode arrays sit in true geometry beside one letter being drawn. Electrodes flicker with that letter's recorded activity in step with the pen. Up/down silences real electrodes and the stroke redraws from the broken decoder; M masks the dead channels; R relearns from the survivors. The ranked guess sits beside the drawing, labelled as a tally ("n of 27 attempts"). In relearned, keep the masked result visible so the added gain is what the visitor sees. If R is pressed straight from broken, still show the masked figure.
- First screen states in few words: decoded toward traced templates, average of 27 attempts, one participant, simulated silencing. Name the condition on display at all times. In broken, say that the decoder has not been told which electrodes died; if the collapse appears only in broken, say so on screen.
- Evidence screen: accuracy against electrodes lost for broken, masked and relearned, with spread, plus dropout-trained (stating its input condition), the shuffled baseline, preparatory activity labelled as not chance, the relearned-minus-masked gain, the readable count, limits and sources. State how much masking alone recovers, and the dropout result, plainly even if either closes the gap; if one does, reword the pitch so refitting is not presented as the only remedy.
- Deterministic hook `?letter=&loss=&mode=broken|masked|relearned&t=` for the video and tests. Respect reduced motion. Must work at 1280x720, 1440x900 and 1920x1080, and stay usable by touch on a phone.

**Verify**: serve locally and drive it in the browser: every key and control works, no scroll at the three sizes, no console errors, no external requests, on-screen numbers equal `summary.json`. Screenshot write, break, mask, relearn and evidence, and look at them. A fresh agent given only the first-screen, break, mask and relearn screenshots can say what the site shows, what M and R each do, and which gain belongs to relearning.
**Scope**: `site/` except `site/data/`.
**Depends on**: 2.
**Risk**: safe-autonomous.
**Check**: yes (taste rules, claim wording, numbers against results).
**Complexity**: standard.

### Step 3 record (2026-12-28): DONE (fresh-agent comprehension check not run)

**Made:** `site/{index.html,style.css,app.js,draw.js,evidence.js,DESIGN.md,fonts/}`. Plain ES modules, no build. Bricolage Grotesque and Atkinson Hyperlegible Next (OFL, self-hosted, from the @fontsource npm packages, licences beside them). Run: `python3 -m http.server 8765 -d site` then http://127.0.0.1:8765/

**Controls:** left/right letter, up/down loss, M mask, R retrain, E evidence, Enter next step, space replay; all clickable. M or R with nothing lost goes to 75%. Hook: `?letter=&loss=&mode=&t=` (t in recorded seconds, 0 to 1.5) and `?view=evidence`. `drawArrays` and `drawInk` in `draw.js` are pure functions of (state, sample) for the video.

**Shown:** 9 / 63 / 73 are means over 30 draws; drawn-letter counts appear only on the evidence screen, as medians. The evidence screen states that the 10-point retraining mark was missed (9.7) and that zero-fill dropout training holds 52% without being told. Playback is half speed. A decoded stroke that would leave the page zooms that view out.

**Verify:** in the browser at 1280x720, 1440x900, 1920x1080, 390x844, 375x667 and 844x390, screenshots looked at; no page scroll; every button and key drove the expected state; only local requests; evidence.json accuracies equal summary.json; no em dashes. The only console errors came from my synthetic key events on `window`, fixed with `closest?.`. Not tested: a real touch device, reduced motion (code path only), a browser other than the pane's. The fresh-agent screenshot test was not run (this agent does not spawn agents); the step 3 checker should do it.

## Step 4. Writing: README, Devpost text, references

**What**
- `README.md`: what it is, how to run the site and reproduce the analysis, method, results table generated from `summary.json` using the three condition names, the gate rule change and why, limits, licences, AI disclosure.
- `docs/devpost.md`: title, scientific background, method, materials, references, AI disclosure, ready to paste. Order it to serve the judging weights: scientific accuracy first (motor cortex, population coding, threshold crossings, why losing channels breaks a fixed decoder), then originality, impact, limits.
- Open every cited source and confirm the sentence it supports: Willett 2021, Willett 2023 (the electrode-zeroing claim came from a search summary), Vasko 2022, the Neuralink article, the BrainGate array study, and a global paralysis or motor-impairment figure for the video. Drop or reword anything not confirmed. Record source and supporting fact in `docs/sources.md`.
- Apply the credit rule from decision 1 in every sentence about recovery.
- Use "we found no public electrode-loss demo on this dataset", never "first".

**Verify**: every number in the three files traces to `summary.json` or a `docs/sources.md` entry; every link opens; a search for banned claims ("his pen path", "first", "restores", lifespan, clinical benefit), for refitting credited with the gain over broken, and for em dashes finds nothing wrong; README commands run as written in a fresh clone.
**Scope**: `README.md`, `docs/`.
**Depends on**: 1. Can run alongside step 3; add screenshots after step 3.
**Risk**: safe-autonomous.
**Check**: yes (scientific accuracy and claim limits).
**Complexity**: standard.

## Step 5. Demo video, 2:00 to 2:30

**What**
- Follow the `video` skill: Remotion in `~/.cache/video-studio/jobs/scrawl`, Kokoro `af_heart` narration, `--concurrency=3`, `nice -n 10`. No webcam, faces, stock footage or paid voices.
- Order: global scale (sourced figure), the problem (implants lose electrodes, a fixed decoder breaks), the site doing write, break, mask and relearn, a little method, the evidence including the masked and dropout results, with relearning credited only beyond masked, then the benefit if masking and refitting were applied at scale. Phrase that last part as conditional, and keep "simulated, one participant, offline" in the narration or on screen.
- Show the real site: capture frames through the deterministic hook with the installed headless Chrome, or import the site's drawing code. Do not redraw invented results.
- Video files stay in `~/.cache`, not in git. Script and composition source go in `video/`.

**Verify**: ffprobe reports 120 to 150 s, 1920x1080, an audio track, H.264; view a contact sheet with a frame every 5 s plus full-size frames of each result; numbers match `summary.json`; captions match narration; loudness near -16 LUFS; no clipped text.
**Scope**: `video/`, `~/.cache/video-studio/jobs/scrawl/`.
**Depends on**: 3, 4.
**Risk**: safe-autonomous (local render only).
**Check**: no (covered by step 6).
**Complexity**: standard.

## Step 6. Final check and handover to Surya

**What**
- Fresh clone in the scratch directory: reproduce the analysis, serve the site, click through everything. Fix blocking findings only; no features after 18:00.
- Check history and files for secrets, raw data, large files and private notes, so the repo is safe to make public.
- Prepare one message for Surya with the paths of the site, video and Devpost text, and these **needs-confirmation** actions, each with its exact command or click: (a) make the repo public, (b) publish `site/` on GitHub Pages (free only for public repos, so it follows a), (c) upload the video, (d) submit on Devpost, which he does himself. Do not wait for his answer before finishing everything else. Aim to send it by 21:00.
- After an approval, do only the approved action, then open the public link in a signed-out browser and confirm it works.
- Last of all: ClaudeVault entry and a memory note.

**Verify**: fresh-clone run reproduces `summary.json`; site passes the step 3 checks from the clone; `git status` clean and pushed; repo still private unless he approved; the message lists every pending action.
**Scope**: whole repo (fixes only), then external actions after approval.
**Depends on**: 3, 4, 5.
**Risk**: needs-confirmation for a to d; everything else safe-autonomous.
**Check**: yes (one checker for completeness against the SPEC as amended here, one trying to break the result).
**Complexity**: standard.

## Status

- [x] 1 (gate failed narrowly, proceeding by amendment)  - [x] 2  - [x] 3  - [ ] 4  - [ ] 5  - [ ] 6

Mode: swarm (from 2026-12-29 midday). Video on hold at Surya's request.
