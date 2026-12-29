# Scrawl spec (from the brainstorm; BRIEF.md beside this file holds the hackathon rules and taste)

## Pitch
Silence electrodes in a paralysed man's motor-cortex implant, watch a computer lose track of the letters he was trying to write, then press R to refit the decoder on the surviving channels.

Deadline: Tue Dec 29 2026 11:45 PM Pacific (Dec 30 2:45 AM Eastern). Aim to be submittable by 11 PM Eastern Dec 29. Freeze features by 6 PM Eastern Dec 29.

## Data (CC0)
Willett et al. 2021, Nature (https://pmc.ncbi.nlm.nih.gov/articles/PMC8163299/). Kaggle mirror https://www.kaggle.com/datasets/saurabhshahane/handwriting-bci, single files download without login:
- Datasets/t5.2019.05.08/singleLetters.mat (13.7 MB): 31 characters x 27 trials, 192 channels, 10 ms bins. readme also describes arrayGeometryMap (true electrode positions).
- RNNTrainingSteps/Step1_TimeWarping/t5.2019.05.08_warpedCubes.mat (129.9 MB)
- Datasets/computerMouseTemplates.mat (38.5 KB)
Canonical: https://zenodo.org/records/4695519 (readme.pdf there). Keep raw data OUTSIDE the repo in ~/.cache/scrawl/ with a download script.
Authors' code (github.com/fwillett/handwritingBCI) is non-commercial: DO NOT port or copy it.

## Facts that constrain claims
- No pen velocity was recorded; he is paralysed. Templates are someone else's mouse tracings made the way he described writing. Say "decoded toward traced templates", never "his pen path".
- One participant, simulated silencing, offline decoding, refit needs labelled attempts. No claim about implant lifespan or clinical benefit.
- Drawings average 27 attempts; say so on the first screen.
- Say "we found no public electrode-loss demo on this dataset", not "first". Cite Vasko et al. (https://doi.org/10.3389/fnins.2022.858377) and that Willett 2023 (https://www.nature.com/articles/s41586-023-06377-x) reports robustness to electrode zeroing (from a search summary, verify).
- Motivation: Neuralink's first patient, about 85% of threads detached, performance recovered by software (https://www.popsci.com/health/neuralink-wire-detachment/). Counterweight: BrainGate arrays recorded spikes on 35.6% of electrodes on average, about 7% decline (https://sciety.org/articles/activity/10.1101/2025.07.02.25330310).

## Early prototype numbers (another agent, one quick run, must be reproduced)
Ridge, no warping, held-out characters, 6 draws. Classifier accuracy at 0/50/75/95% lost: frozen 85/62/18/4, refit 85/82/77/45. Drawn letters matching own template of 31: frozen 17/8.5/5/3, refit 17/16.7/13.3/7.3. Visually readable 15/26 after per-letter fixes (8/26 before).

## Gate (before any interface work)
All must hold:
1. Held-out single-trial accuracy >= 80% with all channels.
2. Refit minus frozen >= 30 points at 75% loss, over >= 20 random channel draws.
3. Shuffled labels fall to chance.
4. At least 8 letters readable with all channels, visibly collapsing when frozen.
If only drawings fail, show the classifier's ranked letter guesses instead of strokes. If 1-3 fail, stop and report.

## Honesty requirements
- Loss levels 0, 25, 50, 75, 85, 95%, many random draws, show spread.
- Run channel-zeroing on both raw and normalised features; report which is shown; if collapse appears under only one, say so on screen.
- Add a decoder trained with random channel dropout and report whether it closes the gap, either way.
- Fit any normalisation/warping on training trials only (no leakage). Time-warped data: at most 1 hour.
- Demo letters chosen by a stated rule (best template match at 0% loss); show how many were readable; failures reachable.

## Interface (hard taste requirements)
- One fixed screen (no scrolling page), stepped with arrow keys; electrode array (real geometry) beside one letter being drawn. Left/right changes letter, up/down loss level, R refits. A few screens: write, break, relearn, evidence. Precompute every state; nothing trains in the browser unless trivial.
- A real website, distinctive type, no generic AI look, animations specific to the thing shown (pen strokes, real neural activity). No glowing brain, no particles.
- Name: Scrawl.
- Visitor gets the point without explanation within 20 seconds. Keep UI text short.

## Deliverables
Static site in the repo, analysis scripts, README, Devpost text (title, scientific background and method, materials, references, AI disclosure), demo video 2:00-2:30 (open with global scale of the problem, then problem, features, a little tech, end on the at-scale benefit).

## Data already downloaded (2026-12-28)
~/.cache/scrawl/{singleLetters.mat,t5.2019.05.08_warpedCubes.mat,computerMouseTemplates.mat}; venv with numpy and scipy at ~/.cache/scrawl/venv.
Kaggle paths are prefixed handwritingBCIData/. Download URL: https://www.kaggle.com/api/v1/datasets/download/saurabhshahane/handwriting-bci/<URL-encoded path>; large files arrive zipped.
