"""Tạo bản đọc sai giả lập (mất trường âm, mất âm ngắt, sai trọng âm) để đo bộ chấm."""
import json
import re
import subprocess
from concurrent.futures import ProcessPoolExecutor

import numpy as np

import jt
from common import *

OUT = f"{WORK}/err"
os.makedirs(OUT, exist_ok=True)


def one(a):
    i, vid, kind, kana, acc, speed = a
    jt.SPEED = speed
    f, lb, tk, M = jt.analyze(kana, acc)
    x, sr, seg = jt.synth(lb, len(M))
    if len(M) != len(seg):
        return None
    y, sr = jt.accentize(x, sr, seg, M)
    p = f"{OUT}/{i}.wav"
    pcm = np.clip(y / max(1, abs(y).max()) * 28000, -32768, 32767).astype("<i2")
    subprocess.run(["ffmpeg", "-v", "error", "-y", "-f", "s16le", "-ar", str(sr), "-ac", "1", "-i", "-", "-ar", "24000", p], input=pcm.tobytes(), check=True)
    return dict(i=i, id=vid, kind=kind, kana=kana, acc=acc)


def main():
    V = json.load(open(f"{WORK}/vocab.json", encoding="utf8"))
    jobs = []
    for v in V[::2]:
        k = v["k"]
        n = len(jt.moras("".join(chr(ord(c) + 0x60) if "ぁ" <= c <= "ゖ" else c for c in k)))
        if v["a"] is None or n < 2 or len(jobs) > 420:
            continue
        sp = [0.8, 0.95, 1.1][len(jobs) % 3]
        jobs.append((len(jobs), v["id"], "dung", k, v["a"], sp))
        s = re.sub(r"(?<=[おこそとのほもよろごぞどぼょうくすつぬふむゆるぐずぶゅ])う|ー", "", k, count=1)
        if s != k and len(s) > 1:
            jobs.append((len(jobs), v["id"], "ngan", s, min(v["a"], len(s)), sp))
        s = k.replace("っ", "", 1)
        if s != k:
            jobs.append((len(jobs), v["id"], "ngat", s, min(v["a"], len(s)), sp))
        wrong = 1 if v["a"] != 1 else 0
        jobs.append((len(jobs), v["id"], "trongam", k, wrong, sp))
    with ProcessPoolExecutor(3) as ex:
        R = [r for r in ex.map(one, jobs, chunksize=8) if r]
    json.dump(R, open(f"{WORK}/err.json", "w"), ensure_ascii=False)
    print(len(R))


if __name__ == "__main__":
    main()
