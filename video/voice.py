# The promo narrator: Kokoro-82M (open weights, Apache-2.0, github.com/hexgrad/kokoro) voice bm_fable, run locally.
# Setup: python3 -m venv venv && venv/bin/pip install kokoro-onnx soundfile; download kokoro-v1.0.onnx + voices-v1.0.bin
# from github.com/thewh1teagle/kokoro-onnx/releases (model-files-v1.0) into <model_dir>.
# Run: venv/bin/python voice.py <model_dir> <out_dir> bm_fable, then trim silence, atempo 1.15 (t1 t4 t6 t7) / 1.08 (t5), resample to 48 kHz into public/vo.
import sys, numpy as np, soundfile as sf
from kokoro_onnx import Kokoro
k = Kokoro(sys.argv[1] + '/kokoro-v1.0.onnx', sys.argv[1] + '/voices-v1.0.bin')
out, v = sys.argv[2], sys.argv[3]
LINES = {
  't1': [("Have you ever asked a chatbot how to fix something?", 0.45, 0.95), ("And it gave you a wall of text?", 0, 0.92)],
  't2': [("Can we fix it?", 0, 0.9)],
  't3': [("Yes. Bob can!", 0, 0.9)],
  't4': [("Bob sees your device,", 0.25, 0.92), ("and shows you where,", 0.3, 0.92), ("what,", 0.25, 0.9), ("and when to press.", 0, 0.92)],
  't5': [("One step at a time.", 0.4, 0.85), ("With patience.", 0, 0.82)],
  't6': [("Stuck?", 0.4, 0.9), ("Show it to Bob.", 0.15, 0.95), ("Tell Bob.", 0.3, 0.95), ("And it finds the fix.", 0, 0.95)],
  't7': [("With Bob, no more walls of text.", 0.45, 0.9), ("Just follow the circles.", 0, 0.88)],
}
for name, segs in LINES.items():
    parts, sr = [], 24000
    for text, pause, speed in segs:
        a, sr = k.create(text, voice=v, speed=speed, lang='en-us')
        parts += [a, np.zeros(int(pause * sr), dtype=a.dtype)]
    sf.write(f'{out}/{name}.wav', np.concatenate(parts), sr)
print(v, 'done')
