# Caption alignment toolkit

Finds when each caption character is chanted, and how many times a mantra is repeated.
It replaces "free ASR, then match the transcript" (Whisper), which loses its place on sung,
very fast or mumbled chanting. Here the text is known and is fitted to the sound.

Needs `ffmpeg` and `pip install torch transformers pypinyin librosa`. CPU is enough:
10 minutes of audio take about 2 minutes per tempo; everything after that takes seconds.

| File | What it does |
| --- | --- |
| `emit.py` | Letter posteriors every 20 ms from the MMS forced-alignment model (`MahmoudAshraf/mms-300m-1130-forced-aligner`, Hugging Face). It scores romanised letters, so Chinese (pinyin), mantra syllables and Tibetan transliteration all work. `cached()` keeps one `.npy` per tempo. |
| `falign.py` | Forced alignment of known text on a small graph of text units. `linear()` every line once; `chain()` lines with alternatives, so the audio picks the wording; `loop()` a text repeated any number of times; `free()` lines in any order. `align_multi()` reads the audio at several tempos and takes the agreed time per character; `fill_doubt()` re-places characters the tempos disagree on. |
| `looptpl.py` | Repetition finder for short mantras. Works on what is said, not on the tune: period from the autocorrelation of the letter posteriors, then a template of one repetition learned from the recording and looped over it. `chant()` returns cuts and per-syllable times. |
| `realign.py` | Batch pass over one practice: re-times its existing text and counts, rewrites a section only when it really moved and the model is confident, and has the repetition finder check the cuts of the fast mantras. Run it first; write a recipe only for what it flags. |
| `recipes/` | One script per reprocessed practice. `chaodu_chanhui.py` is the worked example. |

## Which tool for which chanting

| Chanting | Use | Notes |
| --- | --- | --- |
| Spoken prayer, 祈請, 開示 | `falign.linear` / `chain` at tempo 1.0 | Add alternatives where the wording is unsure. |
| Slow sung verse or litany (1–3 s a syllable) | `chain` + `align_multi` at tempos 0.8, 1, 1.5, 2 | The model was trained on speech: sped-up singing reads better. Characters marked in doubt are the ones to check by ear. |
| Very long notes (長調, about 20 s a syllable, a breath after each) | `falign.long_notes`, one syllable per note | Check the order with the letters heard at each note start; `falign.loop` on the text shows where a cycle really starts. |
| Fast short mantra, continuous, twice per breath, alternating tune | `looptpl.chant` | Tune and breath do not matter. Check `lead_in` and the last cut. |
| Long mantra (百字明, 藥師咒) | `looptpl.chant`, or `falign.loop` | Both agree with the hand-audited cuts. |
| Paired text (藥王／藥上) | `looptpl.chant(first_at=…)` | The two halves sound alike; say where round 1 starts. |
| Very fast recitation (8 syllables a second) | `count_rounds` + `loop` + `align_multi` at tempos 0.6, 0.8, 1 | Slowed-down audio reads better. Give the sound with `say=` when the characters are a transliteration. |
| Words unsure | `chain` with candidate lines; `emit` greedy output | The better-scoring candidate wins; print the top letters over time to see what is actually said. |

Habits that mattered:

- Give the teacher's actual sound when pinyin is far from it (`read={'惡': 'ga'}`, `say='la ma la kyab su chi o'`). A wrong spelling shows up as low confidence, not as a wrong time, until it is very wrong.
- `loop()` and `free()` need `blank_pen` (see `count_rounds`): without it, saying less is always the cheaper path and repetitions go missing.
- The share of non-blank frames is not a usable "is this chanting" test; similarity to the learned template is.
- Whisper is still the quickest way to get an outline of an unknown recording. Its word times on singing are loose (often a second early).

## Check against hand-audited cuts (2026-12-12)

`looptpl.chant`, automatic period, compared with the cuts already in the manifests:

| Chant | Audited | Found | Cut offset (median) |
| --- | --- | --- | --- |
| 金剛薩埵心咒 (twice per breath) | 28 | 28 | 0.13 s |
| 百字明 | 7 | 7 | 0.10 s |
| 綠度母心咒 (mumbled, 2–4 per breath) | 67 | 68 | 0.38 s |
| 文殊心咒 | 26 | 26 | 0.09 s |
| 摩利支天心咒 | 26 | 25, lead-in flagged | 0.11 s |
| 六字大明咒 (twice per breath) | 46 | 46 | 0.12 s |
| 藥師心咒 (slow, 5 breaths each) | 6 | 6 | 0.03 s |
| 藥王／藥上 | 7 | 7 | — |

The offset is mostly the distance between where the old cut was put (a breath) and the first syllable.
