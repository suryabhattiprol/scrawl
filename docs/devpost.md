<!-- Devpost text. Name: Scrawl. Draft filled in, not yet submitted. -->

# Scrawl: what a motor-cortex decoder loses when electrodes go silent

## Inspiration

A man paralysed from the neck down can still produce handwriting signals strong enough to decode (Willett et al., 2021). That result is remarkable, and it depends on 192 electrodes in his brain continuing to work. Electrodes do not all keep working. I wanted to see what that does to the letters, and how much of the damage is lost information rather than software that simply has not been told.

## What it does

The project is an interactive, step-by-step view of one question. A visitor sees
where the implant sits, inspects single electrodes, watches a letter being
decoded, silences electrodes, then masks them, then relearns, compares all 26
letters side by side, and ends on the results, the method and the real-world stakes.
We found no public electrode-loss demo on this dataset. The question
itself is not new: Vasko et al. (2022) found, in another participant and task,
that masking corrupted channels, combined with unsupervised weight updates,
recovered most of the accuracy
that full retraining did when up to 20 channels were corrupted.

## Scientific background

**Motor cortex and population coding.** Neurons in primate motor cortex are
broadly tuned: each responds to a range of movement directions, and the direction
can be read accurately from many of them together (Georgopoulos et al., 1986).
Willett et al. (2021) showed that this still holds for a far more dexterous skill
years after paralysis. A participant with a high-level spinal cord injury, whose
hand did not move usefully, attempted to handwrite letters. Two microelectrode
arrays in the hand area of his precentral gyrus recorded activity distinct enough
to tell characters apart and to reconstruct their shapes from pen velocity.

**What is recorded.** Each of the 192 channels gives a count of threshold
crossings: how often the voltage passed below -3.5 times its RMS in a 10 ms bin.
This captures nearby spiking without separating it into single neurons, an
approach that preserves population-level structure well (Trautmann et al., 2019).

**Electrodes and loss.** In 20 years of BrainGate recordings, arrays recorded
spiking on 35.6% of electrodes on average, with a modest decline of 7 percentage
points over the recording period (Hahn et al., 2026). Loss can also be abrupt:
Popular Science reported that an estimated 85% of the threads in Neuralink's
first recipient had detached, and that, by the recipient's account, a software
update remedied the initial performance problems (2024). That is a different
kind of implant from the one studied here.

**Why a fixed decoder breaks.** A linear decoder adds up weighted channels, each
measured against its usual level. A dead channel reads zero. To the decoder that
looks like a neuron firing far below normal, which is a strong and false signal
that pushes every score off. If the decoder knows the channel is dead, it can
hold it at its usual level so that it adds nothing. It can also be refit so that
the surviving channels, which carry overlapping information, are reweighted.
These are separate remedies, and this project measures them separately.

## How I built it: method

Data: Willett et al. (2021), one session, 31 characters with 27 attempts each
(837 attempts), released under CC0.

**Question.** When channels are silenced, how much accuracy is lost because
information is gone, and how much because the decoder does not know?

**Three conditions**, on the same held-out attempts and the same channel draws:

- `broken`: dead channels read zero; the original decoder is not told.
- `masked`: the original decoder is told, and holds them at their training mean.
  Nothing is relearned.
- `relearned`: the decoder is refit on training attempts using surviving channels.

Relearning is credited only with `relearned` minus `masked`.

**Classifier.** Ridge regression on activity from the go cue to 1.5 s after it,
in 100 ms bins, with 9-fold cross-validation. Normalisation and penalty come from
training attempts only, and tests check that altering held-out data leaves the
fitted model unchanged. We silenced 0 to 95% of channels in 30 random draws. As a
comparison we also trained decoders with random channel dropout and never refit
them.

**Drawings.** A second linear decoder predicts pen velocity for a character left
out of training, from the average of its 27 attempts. No pen movement was
recorded, since the participant is paralysed, so letters are decoded toward
traced templates: another person's mouse tracings made the way he described
writing.

## Results

At 75% silenced, accuracy is 9.2% `broken`, 63.4% `masked` and 73.1%
`relearned`, against 86.3% with all channels and 3.2% by chance. For naming, most of
the loss is the decoder not knowing which channels are dead. Refitting adds 9.7
points beyond masking at this level (1.4 to 22.2 over draws). Drawings differ:
readable letters mostly need refitting (table below).

<!-- table:accuracy -->
| Channels silenced | broken | masked | relearned | relearned minus masked (points) |
|---|---|---|---|---|
| 0% (0) | 86.3% | 86.3% | 86.3% | 0.0 |
| 25% (48) | 69.2% | 83.6% | 84.2% | 0.6 |
| 50% (96) | 32.6% | 78.2% | 81.3% | 3.2 |
| 75% (144) | 9.2% | 63.4% | 73.1% | 9.7 |
| 85% (163) | 4.7% | 47.9% | 61.6% | 13.6 |
| 95% (182) | 3.3% | 22.8% | 34.6% | 11.8 |
<!-- /table -->

**Refitting is not the only remedy.** A decoder trained with dropout recovers part
of the same ground without any refit:

<!-- table:dropout -->
| Decoder, never refit after the loss | 0% silenced | 75% silenced |
|---|---|---|
| Original, `broken` | 86.3% | 9.2% |
| Original, `masked` | 86.3% | 63.4% |
| Dropout-trained (mean fill), `broken` input | 84.1% | 9.7% |
| Dropout-trained (mean fill), `masked` input | 84.1% | 67.0% |
| Dropout-trained (zero fill), `broken` input | 81.7% | 51.5% |
| Dropout-trained (zero fill), `masked` input | 81.7% | 59.7% |
<!-- /table -->

**Readable drawings** of 26 letters (median over draws; own template in the top 3
of 31 and shape correlation at least 0.60):

<!-- table:drawings -->
| Channels silenced | broken | masked | relearned |
|---|---|---|---|
| 0% | 10 | 10 | 10 |
| 25% | 3 | 8 | 11 |
| 50% | 2 | 6 | 11 |
| 75% | 1 | 3.5 | 10.5 |
| 85% | 1 | 2 | 8.5 |
| 95% | 1 | 2 | 5 |
<!-- /table -->

The rule is weak for stroke-like letters, where a near-straight line can pass.

**Controls.** Shuffled labels give 2.7%. Activity from the 500 ms before the go
cue gives 25.8%; that reflects preparation and is not a chance control. Holding
out whole recording blocks gives a similar pattern (at 75%: 9.1%, 59.1%, 71.7%).

**A planned check failed.** Before building the interface we required four
conditions. Two failed. Refitting added 9.7 points beyond masking where at least
10 were required, and shuffled labels averaged 2.7%, below a 99% chance interval
of 2.9% to 3.6%. The AI agent coordinating the build decided to proceed after
seeing these results; no number or threshold was changed. The 10-point rule had
itself replaced a 30-point rule after an exploratory run. The shuffle shortfall
comes from shuffling labels with folds held fixed, which unbalances them:
shuffling within folds, run afterwards, averages 3.3%.

## Challenges

- **A planned check failed.** Two of four conditions set before building the interface did not pass. The details are under Results, and the site says so too.
- **Crediting the right remedy.** Comparing relearning with an untold decoder would have made relearning look far more useful than it is for naming letters. The masked condition separates the two.
- **Making it understandable.** The interface went through several redesigns: fewer words, ten short steps, real recordings you can break yourself, and hover notes for the detail.

## What I learned

- For naming letters, most of the loss at 75% comes from the decoder not knowing which channels are dead.
- Readable drawings are different: they mostly need refitting.
- A negative or borderline result is still a result, as long as it is reported as one.

## Potential impact

For students, it shows population coding by letting them remove part of the
population. For people who design decoders, it is a reminder to report a masked
baseline before crediting retraining. WHO estimates that over 15 million people
live with spinal cord injury. If implanted interfaces come into wide use, and if
findings like these hold in live use and in more people, then detecting dead
channels and masking them could be a cheap first response for naming letters, with
refitting adding to it and needed for most readable drawings. Neither condition has been shown here.

## Limits

- One participant, one session.
- Simulated silencing of randomly chosen channels, not real hardware failure.
- Offline decoding. Nobody used these decoders while writing.
- Refitting needs labelled attempts.
- Decoded toward traced templates; no pen movement was recorded.
- Drawings average 27 attempts and do not reflect single-attempt performance.
- 31 isolated characters, not sentences.
- No claim about implant lifespan or clinical benefit.

## References

1. Georgopoulos AP, Schwartz AB, Kettner RE. Neuronal population coding of
   movement direction. Science. 1986;233:1416-1419.
   https://doi.org/10.1126/science.3749885
2. Willett FR, Avansino DT, Hochberg LR, Henderson JM, Shenoy KV.
   High-performance brain-to-text communication via handwriting. Nature. 2021.
   https://doi.org/10.1038/s41586-021-03506-2
3. Willett FR et al. Data from: High-performance brain-to-text communication via
   handwriting. Zenodo. https://zenodo.org/records/4695519
4. Trautmann EM et al. Accurate estimation of neural population dynamics without
   spike sorting. Neuron. 2019;103:292-308.
   https://doi.org/10.1016/j.neuron.2019.05.003
5. Hahn NV et al. Performance of intracortical microelectrode arrays in people
   with implanted brain-computer interfaces over a 20-year period. Nature
   Medicine. 2026;32:4672-4681. https://doi.org/10.1038/s41591-026-04530-3
6. Vasko JL et al. Increasing robustness of brain-computer interfaces through
   automatic detection and removal of corrupted input signals. Frontiers in
   Neuroscience. 2022. https://doi.org/10.3389/fnins.2022.858377
7. Willett FR et al. A high-performance speech neuroprosthesis. Nature. 2023.
   https://doi.org/10.1038/s41586-023-06377-x
8. Popular Science. Neuralink wire detachment. 21 May 2024.
   https://www.popsci.com/health/neuralink-wire-detachment/
9. World Health Organization. Spinal cord injury, fact sheet. 16 April 2024.
   https://www.who.int/news-room/fact-sheets/detail/spinal-cord-injury

## Project materials

- Live site: https://suryabhattiprol.github.io/scrawl/
- Code, analysis protocol and results: https://github.com/suryabhattiprol/scrawl
- Data (CC0): https://zenodo.org/records/4695519

## AI disclosure

One entrant directed Claude Code, Anthropic's coding agent, running Claude models. Claude was used for idea generation, planning, literature checks, the analysis protocol, the analysis code and tests, the website, and the writing, including this text. Claude agents reviewed each other's work, and the decision to proceed past the failed check was made by the coordinating agent. My own part: I chose the project, set what the site should do, reviewed each version and asked for the design changes and fixes. The pitch video was also made with Claude Code: its script, animation and music, with narration in a synthetic voice (Kokoro).
