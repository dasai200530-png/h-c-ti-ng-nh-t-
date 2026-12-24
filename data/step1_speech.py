"""Bước 1: phân tích và tạo giọng máy cho mọi câu, từ, kana. Kết quả nằm ở WORK_DIR/items.json."""
import hashlib
import json
import os
import re
import subprocess
from concurrent.futures import ProcessPoolExecutor

import numpy as np

import jt
from common import *

LEVELS = [int(x) for x in os.environ.get("LEVELS", "5,4,3").split(",")]
WAV = f"{WORK}/wav"
os.makedirs(WAV, exist_ok=True)

# câu máy đọc sai: thay chữ khi đưa vào máy đọc (không đổi chữ hiển thị)
SAY = json.load(open(f"{SRC}/say.json", encoding="utf8")) if os.path.exists(f"{SRC}/say.json") else {}


def ruby(s, r):
    """ghép cách đọc lên phần kanji của một từ: 食べ + たべ -> [["食","た"],["べ",""]]"""
    r = jt.kata2hira(r)
    if not KANJI.search(s):
        return [[s, ""]]
    parts = re.findall(r"[一-鿿々〆ヶ]+|[^一-鿿々〆ヶ]+", s)
    pat = "".join("(.+?)" if KANJI.search(p) else "(" + re.escape(jt.kata2hira(p)) + ")" for p in parts) + "$"
    m = re.match(pat, r)
    if not m:
        return [[s, r]]
    return [[p, m[i + 1] if KANJI.search(p) else ""] for i, p in enumerate(parts)]


def respell(text):
    """áp dụng say.json; trả về chữ đưa vào máy và các đoạn đã thay [(vị trí mới, dài mới, chữ gốc)]"""
    spans = []
    for pat, rd in SAY.items():
        pre, mid, post = re.match(r"(.*)\{(.+)\}(.*)", pat).groups()
        for m in re.finditer(re.escape(pre) + "(" + re.escape(mid) + ")" + re.escape(post), text):
            spans.append((m.start(1), m.end(1), rd))
    spans.sort()
    out, last, rep = "", 0, []
    for a, b, rd in spans:
        out += text[last:a]
        rep.append((len(out), len(rd), text[a:b]))
        out += rd
        last = b
    return out + text[last:], rep


def restore(tk, rep):
    """gộp các từ dính đoạn đã thay và trả lại chữ gốc"""
    for at, n, orig in reversed(rep):
        pos, i0, i1 = 0, None, None
        start = {}
        for i, t in enumerate(tk):
            start[i] = pos
            if pos < at + n and pos + len(t["s"]) > at:
                i0 = i if i0 is None else i0
                i1 = i
            pos += len(t["s"])
        s = "".join(t["s"] for t in tk[i0 : i1 + 1])
        k = at - start[i0]
        t = dict(tk[i0], s=s[:k] + orig + s[k + n :], r="".join(x["r"] for x in tk[i0 : i1 + 1]), n=sum(x["n"] for x in tk[i0 : i1 + 1]))
        t["o"] = t["s"]
        tk[i0 : i1 + 1] = [t]
    return tk


OLD = {}
VER = 6
# kana đọc rời: chữ -> [kiểu giọng, nguyên âm (giây), hệ số phụ âm]. Chọn bằng cách cho máy nhận dạng nghe thử.
KANA = json.load(open(f"{SRC}/kana_voice.json", encoding="utf8"))["may"]


def build(job):
    kind, text, acc, read = job
    say, rep = (text, []) if kind == "word" else respell(text)
    key = hashlib.sha1(f"{VER}|{kind}|{text}|{acc}|{read}|{say}|{KANA.get(text) if kind == 'kana' else None}".encode()).hexdigest()[:12]
    if key in OLD and os.path.exists(f"{WAV}/{key}.wav"):
        return OLD[key]
    ok = True
    if kind != "sent":
        info, tk, M = jt.analyze(say, acc)
        if jt.kata2hira("".join(t["r"] for t in tk)) != jt.kata2hira(read):
            say = read
            info, tk, M = jt.analyze(say, acc)
        ok = len(M) == len(jt.moras("".join(chr(ord(c) + 0x60) if "ぁ" <= c <= "ゖ" else c for c in read)))
    else:
        info, tk, M = jt.analyze(say)
        tk = restore(tk, rep)
    x, sr, seg = jt.synth_kana(info, M, *KANA.get(text, [jt.STYLE, 0.2, 1])) if kind == "kana" else jt.synth(info, M)
    full = len(M) == len(seg)
    # cắt lặng đầu cuối, chừa 120 ms để loa kịp mở
    a = max(0, int((seg[0][0] - 0.12) * sr))
    b = min(len(x), int((seg[-1][1] + 0.12) * sr))
    pcm = np.clip(x[a:b] / max(1, np.abs(x).max()) * 30000, -32768, 32767).astype("<i2")
    p = f"{WAV}/{key}.wav"
    subprocess.run(["ffmpeg", "-v", "error", "-y", "-f", "s16le", "-ar", str(sr), "-ac", "1", "-i", "-", "-ar", "24000", p], input=pcm.tobytes(), check=True)
    off = a / sr
    toks = [dict(s=t["s"], r=t["r"], o=t["o"], pos=t["pos"], rb=ruby(t["s"], t["r"])) for t in tk]
    return dict(kind=kind, text=text, read=read, acc=acc, key=key, ok=ok and full, m=[jt.kata2hira(m) if kind != "x" else m for m, _, _ in M], hl=[h for _, h, _ in M], ph=[p for _, _, p in M], seg=[[round(p - off, 3), round(q - off, 3)] for p, q in seg], toks=toks)


def main():
    if os.path.exists(f"{WORK}/items.json"):
        OLD.update({r["key"]: r for r in json.load(open(f"{WORK}/items.json", encoding="utf8"))})
    acc, by_read = load_accents()
    jobs = []
    V = load_vocab([l for l in LEVELS if os.path.exists(f"{SRC}/vi{l}.txt")])
    no_acc = []
    for v in V:
        a = acc.get((v["w"], v["k"]), acc.get((v["h"], v["k"])))
        if a is None:
            c = by_read.get(v["k"], set())
            a = next(iter(c)) if len(c) == 1 else None
        v["a"] = a
        if a is None:
            no_acc.append(v["w"])
        jobs.append(("word", v["w"], a, v["k"]))
    print("từ:", len(V), "không có trọng âm trong Kanjium:", len(no_acc), no_acc)
    json.dump(V, open(f"{WORK}/vocab.json", "w"), ensure_ascii=False)
    sents = []
    for lv in LEVELS:
        for g in load_grammar(lv):
            for s in g["s"]:
                j = s["j"].replace(" ", "")
                sents.append(re.sub(r"\[.*?\]|[{}]", "", j))
    for st in load_stories():
        sents += [x["j"] for x in st["s"]]
    for sc in json.load(open(f"{SRC}/scenes.json", encoding="utf8")):
        for a, _, b, _ in sc["s"]:
            sents += [a, b]
    jobs += [("sent", s, None, "") for s in dict.fromkeys(sents)]
    kana = [l.split("|")[0] for l in open(f"{SRC}/kana.txt", encoding="utf8") if not l.startswith("#")]
    hira = kana[:46]
    dak = list("がぎぐげござじずぜぞだぢづでどばびぶべぼぱぴぷぺぽ")
    yo = [a + b for a in "きしちにひみりぎじびぴ" for b in "ゃゅょ"]
    for k in hira + dak + yo:
        jobs.append(("kana", k, 1, k))
    for l in open(f"{SRC}/pairs.txt", encoding="utf8"):
        if not l.startswith("#"):
            for w in l.split("|")[:2]:
                r = jt.kata2hira(w)
                jobs.append(("word", w, acc.get((w, r), acc.get((w, w), min(by_read.get(r, {0})))), w))
    for w, r, a in [("箸", "はし", 1), ("橋", "はし", 2), ("端", "はし", 0), ("雨", "あめ", 1), ("飴", "あめ", 0), ("酒", "さけ", 0), ("鮭", "さけ", 1), ("学生", "がくせい", 0), ("卵", "たまご", 2), ("男", "おとこ", 3), ("猫", "ねこ", 1), ("花", "はな", 2), ("鼻", "はな", 0), ("神", "かみ", 1), ("紙", "かみ", 2)]:
        got = acc.get((w, r))
        if got != a:
            print("trọng âm khác Kanjium:", w, r, a, got)
        jobs.append(("word", w, a, r))
    jobs = list(dict.fromkeys(jobs))
    print("việc:", len(jobs))
    with ProcessPoolExecutor(4) as ex:
        R = list(ex.map(build, jobs, chunksize=16))
    print("lệch nhịp:", [(r["text"], r["read"], len(r["m"]), len(r["seg"])) for r in R if not r["ok"]])
    json.dump(R, open(f"{WORK}/items.json", "w"), ensure_ascii=False)


if __name__ == "__main__":
    main()
