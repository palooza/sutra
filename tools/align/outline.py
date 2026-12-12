"""First draft of the words when there is no text (Qwen3-ASR-1.7B, Hugging Face).
usage: python3 outline.py audio.mp3 START-END [START-END ...]      (seconds, e.g. 0-118 478-606)
Prints one transcript per range, in Traditional characters when opencc is installed
(pip install opencc-python-reimplemented).

Only an outline: the draft goes into falign.chain() as candidate lines, and the audio picks the
wording. Give only the ranges that will be captioned. Ranges up to about two minutes work best.
Needs transformers >= 5 (Qwen3ASR classes); ~35 s of CPU per two-minute range.

Measured on 超度懺悔 (character error rate against the corrected text):
                     sung verse   懺悔 litany   地藏 litany
  Qwen3-ASR-1.7B        18%          6%            3%
  Qwen3-ASR-0.6B        61%         12%            4%
Neither can read the Tibetan refuge prayer written in Chinese sounds (80%+): those need say=."""
import sys, numpy as np, torch
import emit
MODEL = 'Qwen/Qwen3-ASR-1.7B-hf'

def transcribe(wav, ranges, model=MODEL, threads=4):
    from transformers import AutoProcessor, AutoModelForMultimodalLM
    torch.set_num_threads(threads)
    P = AutoProcessor.from_pretrained(model)
    M = AutoModelForMultimodalLM.from_pretrained(model, dtype=torch.float32).eval()
    try:
        from opencc import OpenCC; conv = OpenCC('s2tw').convert
    except ImportError:
        conv = lambda s: s
    out = []
    for a, b in ranges:
        inp = P.apply_transcription_request(audio=wav[int(a * 16000):int(b * 16000)]).to(M.device, M.dtype)
        with torch.inference_mode():
            ids = M.generate(**inp, max_new_tokens=400)
        p = P.decode(ids[:, inp['input_ids'].shape[1]:], return_format='parsed')[0]
        out.append((a, b, conv(p['transcription'])))
    return out

if __name__ == '__main__':
    wav = emit.load16k(sys.argv[1])
    rs = [tuple(float(x) for x in r.split('-')) for r in sys.argv[2:]]
    for a, b, t in transcribe(wav, rs):
        print(f'{a:g}-{b:g}  {t}')
