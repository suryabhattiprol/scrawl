# Sources

Each entry was opened on 2026-12-28. The fact listed is what the project takes
from it, and nothing more. Project results are not here; they come from
`analysis/results/summary.json`.

| Source | Opened as | Facts used |
|---|---|---|
| Willett et al. 2021, Nature. https://doi.org/10.1038/s41586-021-03506-2 | Full text, PMC8163299 | Participant T5 had a high-level spinal cord injury and was paralysed from the neck down, hand movements non-functional. Two arrays in the hand knob of the precentral gyrus. Handwriting was still encoded; pen velocity could be linearly decoded from trial-averaged activity, with each character held out. |
| Dataset and readme, Zenodo. https://zenodo.org/records/4695519 | Record page and readme.pdf | CC0. Threshold crossings at -3.5 x RMS in 10 ms bins. Two 96-channel Utah arrays. Templates are mouse tracings made the way T5 described writing, assumed to follow a similar velocity to his. Electrode spacing 0.4 mm. |
| Kaggle mirror. https://www.kaggle.com/datasets/saurabhshahane/handwriting-bci | Page and download | Where `analysis/download.py` fetches the files. |
| Georgopoulos, Schwartz, Kettner 1986, Science. https://doi.org/10.1126/science.3749885 | PubMed abstract (PMID 3749885) | Single motor cortical neurons are broadly tuned to direction; a population predicts movement direction. Primate arm area. |
| Trautmann et al. 2019, Neuron. https://doi.org/10.1016/j.neuron.2019.05.003 | PubMed abstract (PMID 31171448) | Multiunit threshold crossings give neural population dynamics similar to sorted neurons (nonhuman primates). |
| Hahn et al. 2026, Nature Medicine. https://doi.org/10.1038/s41591-026-04530-3 | PubMed abstract (PMID 43099185) | 2,289 sessions, 20 arrays, 14 participants. Spiking on 35.6% of electrodes on average; 7 percentage point decline over up to 7.3 years. Replaces the 2025 medRxiv preprint, whose session count differs. |
| Vasko et al. 2022, Frontiers in Neuroscience. https://doi.org/10.3389/fnins.2022.858377 | Full text, PMC9096265 | One participant with tetraplegia, 96-channel array, movement cues. Corrupted channels were simulated. Masking them, with unsupervised updates, came close to retraining from scratch. |
| Willett et al. 2023, Nature. https://doi.org/10.1038/s41586-023-06377-x | Full text, PMC10468393 | Offline, zeroing any one electrode raised phoneme error rate by under 1%. A different participant and task. It does not test large-scale loss. |
| Popular Science, 21 May 2024. https://www.popsci.com/health/neuralink-wire-detachment/ | Article | Estimated 85% of threads detached in Neuralink's first recipient; performance issues remedied by a software update, as the recipient described. A news report, not peer reviewed. |
| WHO fact sheet, 16 April 2024. https://www.who.int/news-room/fact-sheets/detail/spinal-cord-injury | Page | "Globally, over 15 million people are living with spinal cord injury (SCI)." For the video's opening figure and the site's Impact page. The Hahn and Popular Science figures are on that page too. This counts spinal cord injury, not paralysis. |

Not used: the sciety page for the BrainGate preprint (superseded by the journal
version above).

The explanation of why a silent channel disturbs a linear decoder is a
description of this project's own code (`analysis/classifier.py`), not a claim
taken from a paper.

"We found no public electrode-loss demo on this dataset" rests on a brief web
search, not a systematic review.

- Photo of participant T5 (site, first page): Nuyujukian et al. (2018), Cortical control of a tablet computer by people with paralysis, PLOS ONE 13(11): e0204566, Fig 5a, CC0, cropped. https://doi.org/10.1371/journal.pone.0204566
