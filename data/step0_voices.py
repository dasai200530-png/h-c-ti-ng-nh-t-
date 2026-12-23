"""Bước 0: tìm bản ghi âm người thật (Tofugu) cho từng từ và đo cao độ để biết giọng nam hay nữ."""
import subprocess
from concurrent.futures import ProcessPoolExecutor

import numpy as np

from common import *

MP3 = f"{OPEN}/tofugu/lib/mp3/"
SR = 16000


def pitch(f):
    b = subprocess.run(["ffmpeg", "-v", "error", "-i", MP3 + f, "-ac", "1", "-ar", str(SR), "-f", "s16le", "-"], capture_output=True).stdout
    x = np.frombuffer(b, "<i2").astype(np.float32) / 32768
    n, hop, out = 800, 160, []
    if len(x) < n:
        return f, 0, len(x) / SR
    e = np.array([np.sqrt((x[i : i + n] ** 2).mean()) for i in range(0, len(x) - n, hop)])
    lo, hi = SR // 400, SR // 70
    for k, i in enumerate(range(0, len(x) - n, hop)):
        if e[k] < e.max() * 0.15:
            continue
        r = np.fft.irfft(abs(np.fft.rfft(x[i : i + n] * np.hanning(n), 2048)) ** 2)
        r /= r[0] + 1e-9
        j = lo + np.argmax(r[lo:hi])
        if r[j] > 0.45:
            out.append(SR / j)
    return f, float(np.median(out)) if out else 0, len(x) / SR


def main():
    os.makedirs(WORK, exist_ok=True)
    aud = {}
    for f in os.listdir(MP3):
        m = re.match(r"(.+)【(.+)】\.mp3$", nf(f))
        if m:
            aud[(m[1], m[2])] = f
        else:
            aud.setdefault((nf(f)[:-4], None), f)
    V = load_vocab([l for l in (5, 4, 3) if os.path.exists(f"{SRC}/vi{l}.txt")])
    raw = []
    for v in V:
        k, h, w = v["k"], v["h"], v["w"]
        raw.append(dict(k=k, h=h, aud=aud.get((h or k, k)) or aud.get((w, k)) or aud.get((k, None)) or aud.get((k, k))))
    json.dump(raw, open(f"{WORK}/vocab_raw.json", "w"), ensure_ascii=False)
    old = json.load(open(f"{WORK}/f0.json")) if os.path.exists(f"{WORK}/f0.json") else {}
    todo = sorted({r["aud"] for r in raw if r["aud"]} - set(old))
    with ProcessPoolExecutor() as ex:
        old.update({f: (a, b) for f, a, b in ex.map(pitch, todo, chunksize=20)})
    json.dump(old, open(f"{WORK}/f0.json", "w"), ensure_ascii=False)
    print("từ có ghi âm:", sum(bool(r["aud"]) for r in raw), "/", len(raw))


if __name__ == "__main__":
    main()
