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
| `spot.py` | Finds known phrases in audio whose other content is unknown (partial text): keyword spotting with a background model, all phrases decoded together so look-alikes compete. Hits are anchors for a full alignment. |
| `outline.py` | First draft of the words when there is no text (Qwen3-ASR-1.7B). The draft becomes candidate lines for `chain()`. |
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

## How much text do we have

| Known | Start with | Then |
| --- | --- | --- |
| Full text in order | `falign.linear` / `chain`, tempos as in the table above | `realign.py` for a practice that already has captions. |
| Full text, order or count unsure (litany, rounds) | `chain` with alternatives, `loop` + `count_rounds` | Doubtful characters go on the by-ear list. |
| Some phrases only (a 聖號 or refrain between unknown verses or talk) | `spot.spot_multi` at tempos 1 and 1.5, `bonus=1.5`, `min_fit=-0.12` | Cut the audio at the hits and align each piece; draft the gaps with `outline.py`. |
| One repetition of a mantra | `looptpl.chant` | Not `spot`: pinyin is too far from the sound and mumbled rounds drop out (金剛薩埵心咒: 14 of 28 found even with `say=`). |
| No text | `outline.py` on the ranges to be captioned | Turn the draft into `chain` candidates; the audio picks the wording. |

Habits that mattered:

- Give the teacher's actual sound when pinyin is far from it (`read={'惡': 'ga'}`, `say='la ma la kyab su chi o'`). A wrong spelling shows up as low confidence, not as a wrong time, until it is very wrong.
- `loop()` and `free()` need `blank_pen` (see `count_rounds`): without it, saying less is always the cheaper path and repetitions go missing.
- The share of non-blank frames is not a usable "is this chanting" test; similarity to the learned template is.
- For an outline of an unknown recording use `outline.py` (Qwen3-ASR-1.7B), not Whisper: on the sung 懺悔偈 Whisper large-v3 fell into a repeating loop, Qwen3-ASR-1.7B got 82% of the characters right.
- A verse sung several times to one tune is a free check: the spacing of its characters, as a share of the line, should repeat from round to round. A line that does not repeat is worth a listen.

## Check against hand-audited cuts (2026-12-12)

`looptpl.chant`, automatic period, compared with the cuts already in the manifests:

| Chant | Audited | Found | Cut offset (median) |
| --- | --- | --- | --- |
| 金剛薩埵心咒 (twice per breath) | 28 | 28 | 0.13 s |
| 百字明 | 7 | 7 | 0.10 s |
| 綠度母心咒 | 67 (wrong) | 68 (wrong) | 0.38 s |
| 文殊心咒 | 26 | 26 | 0.09 s |
| 摩利支天心咒 | 26 | 25, lead-in flagged | 0.11 s |
| 六字大明咒 (twice per breath) | 46 | 46 | 0.12 s |
| 藥師心咒 (slow, 5 breaths each) | 6 | 6 | 0.03 s |
| 藥王／藥上 | 7 | 7 | — |

綠度母 is the warning case: the audited 67 was itself wrong. The mantra is sung once per breath
(18 rounds of ~8.7 s) and both the old audit and `looptpl.chant` locked onto the pulse of the tune,
a quarter of a round. A matching count is not proof: read the greedy letters over two or three
breaths (does the whole mantra appear once or several times?) and run `count_rounds` before
trusting a period. Fixed by `recipes/lvdumu.py`.

`roundcheck.py <cache root>` runs that check over every chant in the library (letters heard per
cut against the letters of the text) and `--peek` prints the letters for a stretch. Library pass
of 2026-12-12: all other counts hold; only 煨桑 三字總持咒 rounds 2 and 3 were one syllable late.

The offset is mostly the distance between where the old cut was put (a breath) and the first syllable.

## Partial text: `spot` on 超度懺悔 (2026-12-12)

12 phrases (verse lines, 聖號, 懺悔 lines, the spoken invitation), 38 occurrences, tempos 1 and 1.5:

| bonus | found | false |
| --- | --- | --- |
| 1.0 | 26 | 1 |
| 1.5 | 35 | 1 |
| 2.0 | 35 | 1 |
| 3.0 | 34 | 4 |

Of the three not found, one is inside a longer phrase that was found (本師釋迦牟尼佛 in the invitation),
one is the first 弟子求懺悔, already on the by-ear list, and one is the second 大願地藏王菩薩. The one
false hit is a verse start placed 1.9 s from the caption. Without decoding all phrases together,
look-alikes (一切罪障 / 一切罪根, 求懺悔 endings) gave 8 false hits.

## Tried and not adopted (2026-12-12)

| Method | Result here |
| --- | --- |
| Qwen3-ForcedAligner-0.6B (2026, speech-trained, 80 ms steps) | Whole sections: lost on singing (median 30 s off). Per line: agrees with this toolkit on speech (median 0.04 s) but on held notes puts two neighbouring characters at the same time (由無, 語意, in every round). Adds nothing. |
| Whisper large-v3 | Outline only; loops on sung verse. Replaced by Qwen3-ASR-1.7B. |
| wav2vec2 Chinese character CTC | Useless on singing. |
| MFA (Montreal Forced Aligner) | Not tried: trained on read speech, phone dictionaries only for Mandarin; published boundary error on Chinese singing is twice SOFA's. |
| SOFA / HubertFA / SingAlign (Mandarin singing aligners) | Not tried: Mandarin pinyin dictionaries only (no mantras), non-commercial weights. Worth a test only if sung Chinese verses keep piling up doubts. |

A 2026 lyrics-alignment benchmark on sung audio (LREC 2026) found the MMS aligner, the model this
toolkit uses, best at placing words within 0.3 s among seven systems, including singing-specific ones.
