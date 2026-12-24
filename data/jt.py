"""Open JTalk phân tích câu và trọng âm từng nhịp; VOICEVOX đọc theo đúng trọng âm đó và cho mốc thời gian."""
import glob
import io
import os
import re
import wave

import numpy as np
import pyopenjtalk

# số kiểu giọng của VOICEVOX; 13 chỉ dùng cho vài kana. Đổi giọng thì đổi cả tệp .vvm và dòng ghi nguồn.
STYLE = 2  # 四国めたん
VVM = {2: "0.vvm", 8: "0.vvm", 13: "15.vvm"}
SPEED = 0.82  # chậm, rõ cho người mới; make_errors.py đổi số này để giả lập người đọc nhanh chậm
VOICEVOX = os.environ.get("VOICEVOX_DIR", "/tmp/voicevox")
_eng = None


def engine():
    """VOICEVOX_DIR cần có: libvoicevox_onnxruntime.so*, open_jtalk_dic_utf_8-1.11/, 0.vvm, 15.vvm"""
    global _eng
    if _eng is None:
        from voicevox_core.blocking import Onnxruntime, OpenJtalk, Synthesizer, VoiceModelFile

        ort = Onnxruntime.load_once(filename=glob.glob(f"{VOICEVOX}/**/libvoicevox_onnxruntime.so*", recursive=True)[0])
        dic = glob.glob(f"{VOICEVOX}/**/open_jtalk_dic_utf_8-1.11", recursive=True)[0]
        _eng = Synthesizer(ort, OpenJtalk(dic), cpu_num_threads=1)
        for f in sorted(set(VVM.values())):
            with VoiceModelFile.open(f"{VOICEVOX}/{f}") as m:
                _eng.load_voice_model(m)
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
    mute = devoiced(pyopenjtalk.make_label(f))
    toks = []
    M = []
    phrase = []
    nph = [0]
    pause = set()  # sau cụm nào thì nghỉ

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
            if M:
                pause.add(M[-1][2])
    flush()
    return dict(pause=pause, mute=mute if len(mute) == len(M) else [False] * len(M), ask=text.rstrip().endswith(("？", "?"))), toks, M


def devoiced(labels):
    """nhịp nào có nguyên âm câm (です, した…): Open JTalk viết hoa nguyên âm đó"""
    out, key = [], None
    for lb in labels:
        ph = re.search(r"-(.+?)\+", lb).group(1)
        if ph in ("sil", "pau"):
            key = None
            continue
        k = (re.search(r"/A:[^+]*\+(\w+)\+", lb).group(1), re.search(r"/F:(.*?)/G", lb).group(1))
        if k != key:
            out.append(False)
            key = k
        out[-1] = out[-1] or ph in "AIUEO"
    return out


VOWEL = {c: r[0] for r in ("アカサタナハマヤラワガザダバパャァヮ", "イキシチニヒミリギジヂビピィ", "ウクスツヌフムユルグズヅブプュゥヴ", "エケセテネヘメレゲゼデベペェ", "オコソトノホモヨロヲゴゾドボポョォ") for c in r}
SAME = {"ヲ": "オ", "ヂ": "ジ", "ヅ": "ズ"}


def notation(info, M):
    """nhịp + thấp/cao -> ký hiệu đọc của VOICEVOX, ví dụ ワタシワ'/ガ_クセエデ'_ス"""
    out, i = "", 0
    while i < len(M):
        ph = M[i][2]
        j = i
        while j < len(M) and M[j][2] == ph:
            j += 1
        hi = [h for _, h, _ in M[i:j]]
        # nhịp cao cuối cùng là chỗ hạ giọng; cao tới hết cụm thì không hạ
        acc = max((k for k, h in enumerate(hi) if h), default=j - i - 1)
        for k in range(i, j):
            m = M[k][0]
            if m == "ー":
                m = VOWEL.get(M[k - 1][0][-1], "ア") if M[k - 1][0] != "ー" else out.rstrip("'")[-1]
            m = "".join(SAME.get(c, c) for c in m)
            out += ("_" if info["mute"][k] else "") + m + ("'" if k - i == acc else "")
        if j < len(M):
            out += "、" if ph in info["pause"] else "/"
        i = j
    return out + ("？" if info["ask"] else "")


def contour(M):
    """cao độ mục tiêu từng nhịp (nửa cung); cùng công thức với template() trong src/lib/pron.ts"""
    out, down, k, prev, fell = [], 0.0, 0, None, False
    for i, (_, h, ph) in enumerate(M):
        if ph != prev:
            if prev is not None:
                down = min(3.0, down + (1.3 if fell else 0.4))
            prev, k, fell = ph, 0, False
        if k and not h and M[i - 1][1]:
            fell = True
        out.append(((4.2 - 0.12 * k) if h else (-2.6 - 0.15 * k) if fell else -0.6) - down)
        k += 1
    return np.array(out) * np.log(2) / 12


def accentize(q, M):
    """Đặt cao độ theo từ điển trọng âm: để VOICEVOX tự chọn thì giọng hạ trễ gần một nhịp, học trọng âm sẽ sai."""
    ms = [m for p in q.accent_phrases for m in p.moras]
    on = [i for i, m in enumerate(ms) if m.pitch > 0]  # nhịp câm có cao độ 0
    if not on or len(ms) != len(M):
        return
    c, p = contour(M)[on], np.array([ms[i].pitch for i in on])
    for i, v in zip(on, p.mean() + 0.9 * (c - c.mean()) + 0.1 * (p - p.mean())):
        ms[i].pitch = float(v)


def render(q, style):
    """trả về âm thanh, tần số lấy mẫu và mốc đầu/cuối (giây) của từng nhịp"""
    w = wave.open(io.BytesIO(engine().synthesis(q, style)))
    sr = w.getframerate()
    x = np.frombuffer(w.readframes(w.getnframes()), "<i2").astype(np.float64)
    t, seg = q.pre_phoneme_length, []
    for p in q.accent_phrases:
        for m in p.moras:
            d = (m.consonant_length or 0) + m.vowel_length
            seg.append([t, t + d])
            t += d
        if p.pause_mora:
            t += p.pause_mora["vowel_length"]  # voicevox_core 0.16.4 trả về dict ở đây
    # khung thời gian làm tròn nên tổng lệch vài ms
    k = len(x) / sr / (t + q.post_phoneme_length)
    return x, sr, [[a * k, b * k] for a, b in seg]


def synth(info, M):
    q = engine().create_audio_query_from_kana(notation(info, M), STYLE)
    q.pre_phoneme_length = q.post_phoneme_length = 0.2
    for p in q.accent_phrases:
        for m in p.moras:
            m.vowel_length /= SPEED
            m.consonant_length = m.consonant_length and m.consonant_length / SPEED
    accentize(q, M)
    return render(q, STYLE)


def synth_kana(info, M, style, vowel, cons):
    """Một kana đứng riêng: đọc ba lần có nghỉ rồi lấy lần giữa, vì đọc trơ một lần thì máy nói không rõ."""
    q = engine().create_audio_query_from_kana("、".join([notation(info, M)] * 3), style)
    for p in q.accent_phrases:
        for m in p.moras:
            m.vowel_length = max(m.vowel_length, vowel)
            m.consonant_length = m.consonant_length and m.consonant_length * cons
        if p.pause_mora:
            p.pause_mora["vowel_length"] = 0.35
    x, sr, seg = render(q, style)
    n = len(M)
    return x, sr, seg[n : 2 * n]


if __name__ == "__main__":
    for s in ["私は学生です。", "日本へ行ったことがあります。", "きって", "窓から海が見えます。", "明日は雨が降ると思います。"]:
        info, tk, M = analyze(s)
        x, sr, seg = synth(info, M)
        print(notation(info, M))
        print(s, len(M), len(seg), "".join(m + ("↑" if h else "_") for m, h, _ in M), round(len(x) / sr, 2), [(t["s"], t["r"], t["o"]) for t in tk])
        print([round(b, 2) for a, b in seg])
