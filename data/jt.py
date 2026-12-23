"""Open JTalk: phân tích câu, trọng âm từng nhịp, mốc thời gian và giọng đọc."""
import re
import numpy as np
import pyopenjtalk
import pyworld
from pyopenjtalk import htsengine

SPEED = 0.88
_eng = None


def engine():
    global _eng
    if _eng is None:
        import os
        p = os.path.join(os.path.dirname(pyopenjtalk.__file__), "htsvoice", "mei_normal.htsvoice")
        _eng = htsengine.HTSEngine(p.encode())
    return _eng


def kata2hira(s):
    return "".join(chr(ord(c) - 0x60) if "ァ" <= c <= "ヶ" else c for c in s)


SMALL = "ャュョァィゥェォヮ"


def moras(kata):
    out = []
    for c in kata.replace("’", ""):
        if c in SMALL and out:
            out[-1] += c
        elif "ァ" <= c <= "ヶ" or c == "ー":
            out.append(c)
    return out


def analyze(text, acc=None):
    """acc: danh sách trọng âm ép buộc cho câu một từ (từ điển Kanjium)."""
    f = pyopenjtalk.run_frontend(text)
    if acc is not None:
        # một từ đứng riêng: gộp thành một cụm trọng âm
        for i, x in enumerate(f):
            x["chain_flag"] = -1 if i == 0 else 1
        f[0]["acc"] = acc
    labels = pyopenjtalk.make_label(f)
    toks = []
    M = []
    phrase = []
    nph = [0]

    def flush():
        if not phrase:
            return
        nph[0] += 1
        a = phrase[0]["acc"]
        n = 0
        for w in phrase:
            for m in moras(w["pron"]):
                n += 1
                hi = (n == 1) if a == 1 else (n > 1 and (a == 0 or n <= a))
                M.append([m, 1 if hi else 0, nph[0]])
        phrase.clear()

    for w in f:
        toks.append(dict(s=w["string"], r=w["read"], p=w["pron"], o=w["orig"], pos=w["pos"], n=len(moras(w["pron"]))))
        if w["chain_flag"] != 1:
            flush()
        phrase.append(w)
        if not moras(w["pron"]):
            flush()
    flush()
    return f, labels, toks, M


def synth(labels, n_mora):
    e = engine()
    e.set_speed(SPEED)
    x = np.asarray(e.synthesize(labels), dtype=np.float64)
    e.refresh()
    sr = e.get_sampling_frequency()
    dur = []
    for lb in labels:
        e.set_speed(SPEED)
        dur.append(len(e.synthesize([lb])))
        e.refresh()
    dur = np.array(dur, float)
    dur *= len(x) / dur.sum()
    t = np.concatenate([[0], np.cumsum(dur)])
    # gom âm vị thành nhịp
    segs = []
    key = None
    for i, lb in enumerate(labels):
        ph = re.search(r"-(.+?)\+", lb).group(1)
        if ph in ("sil", "pau"):
            key = None
            continue
        a2 = re.search(r"/A:[^+]*\+(\w+)\+", lb).group(1)
        f = re.search(r"/F:(.*?)/G", lb).group(1)
        k = (a2, f)
        if k != key:
            segs.append([t[i], t[i + 1]])
            key = k
        else:
            segs[-1][1] = t[i + 1]
    return x, sr, [[a / sr, b / sr] for a, b in segs]


def accentize(x, sr, seg, M):
    """Đặt lại cao độ theo đúng thấp/cao của từ điển trọng âm (WORLD vocoder).

    Giọng Mei gốc hạ giọng trễ và hay lên giọng ở cuối từ đứng riêng, nên không làm mẫu trọng âm được.
    """
    q = sr // 24000
    y = np.asarray(x, dtype=np.float64)
    if q > 1:
        from scipy.signal import resample_poly
        y = resample_poly(y, 1, q)
        sr //= q
    f0, t = pyworld.dio(y, sr, f0_floor=90, f0_ceil=600)
    f0 = pyworld.stonemask(y, f0, t, sr)
    sp = pyworld.cheaptrick(y, f0, t, sr)
    ap = pyworld.d4c(y, f0, t, sr)
    # mục tiêu theo nửa cung quanh 235 Hz
    pts_t, pts_v = [], []
    down, k, prev, fell = 0.0, 0, None, False
    for (a, b), (m, h, ph) in zip(seg, M):
        if ph != prev:
            if prev is not None:
                down = min(3.0, down + (1.3 if fell else 0.4))
            prev, k, fell = ph, 0, False
        if k and not h and M[len(pts_v) // 2 - 1][1]:
            fell = True
        v = (4.2 - 0.12 * k) if h else ((-2.6 - 0.15 * k) if fell else -0.6)
        v -= down
        d = b - a
        pts_t += [a + 0.35 * d, a + 0.8 * d]
        pts_v += [v, v - 0.15]
        k += 1
    target = 235 * 2 ** (np.interp(t, pts_t, pts_v) / 12)
    g = np.hanning(9)
    target = np.convolve(np.pad(target, 4, mode="edge"), g / g.sum(), "valid")
    out = pyworld.synthesize(np.where(f0 > 0, target, 0.0), sp, ap, sr)
    return out, sr


if __name__ == "__main__":
    for s in ["私は学生です。", "日本へ行ったことがあります。", "きって", "窓から海が見えます。", "明日は雨が降ると思います。"]:
        f, lb, tk, M = analyze(s)
        x, sr, seg = synth(lb, len(M))
        print(s, len(M), len(seg), "".join(m + ("↑" if h else "_") for m, h in M), round(len(x) / sr, 2), [(t["s"], t["r"], t["o"]) for t in tk])
        print([round(b, 2) for a, b in seg])
