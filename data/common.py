"""Đọc nguồn soạn tay và các bộ dữ liệu mở."""
import ast
import csv
import json
import os
import re
import sqlite3
import unicodedata
from collections import defaultdict

HERE = os.path.dirname(os.path.abspath(__file__))
SRC = os.path.join(HERE, "src")
OPEN = os.environ.get("OPEN_DATA", "/tmp/src")
WORK = os.environ.get("WORK_DIR", "/tmp/work")
nf = lambda s: unicodedata.normalize("NFC", s)
KANJI = re.compile(r"[一-鿿々]")

# đưa cách đặt dấu kiểu mới (hoả, thuỷ) về kiểu quen dùng trong app (hỏa, thủy)
TONE = {"oà": "òa", "oá": "óa", "oả": "ỏa", "oã": "õa", "oạ": "ọa", "oè": "òe", "oé": "óe", "oẻ": "ỏe", "oẽ": "õe", "oẹ": "ọe", "uỳ": "ùy", "uý": "úy", "uỷ": "ủy", "uỹ": "ũy", "uỵ": "ụy"}


def tone(s):
    s = nf(s)
    for a, b in TONE.items():
        if s.endswith(a) and not s.startswith("qu"):
            s = s[: -len(a)] + b
    return s


# cách viết thường gặp hơn so với danh sách gốc
SHOW = {
    "明い": "明るい", "朝御飯": "朝ご飯", "御飯": "ご飯", "晩御飯": "晩ご飯", "昼御飯": "昼ご飯", "終る": "終わる",
    "曲る": "曲がる", "起す": "起こす", "落る": "落ちる", "落す": "落とす", "集る": "集まる", "決る": "決まる",
    "楽む": "楽しむ", "上る": "上がる", "下る": "下がる", "答": "答え", "然る": "叱る",
    "貴方": "", "有る": "", "居る": "", "煩い": "", "此処": "", "此方": "", "此の": "", "然し": "", "為る": "",
    "其処": "", "其の": "", "何の": "", "如何": "", "又": "", "遣る": "", "良く": "", "不味い": "", "温い": "",
    "斯う": "", "呉れる": "", "掏摸": "", "塵": "ゴミ", "凄い": "", "為": "", "積もり": "", "到頭": "", "中々": "",
    "筈": "", "程": "", "先ず": "", "上手い": "", "怪我": "けが", "葡萄": "ぶどう", "隅": "隅", "御主人": "ご主人",
    "嘘": "うそ", "出来る": "できる", "友達": "友達", "丁度": "", "嫌": "嫌",
    # N3
    "略": "", "幾つ": "", "幾ら": "", "頂く": "いただく", "悪戯": "", "何時か": "", "何時も": "", "一体": "", "従兄弟": "", "否": "",
    "言わば": "", "嗽": "", "兎": "", "噂": "", "お目出度う": "おめでとう", "お目に掛かる": "お目にかかる", "下す": "下ろす", "籠": "", "彼等": "彼ら",
    "位": "", "曇": "曇り", "事": "", "諺": "", "直に": "", "支払": "支払い", "仕舞い": "", "仕舞う": "", "仕舞った": "", "所為": "", "贅沢": "",
    "精々": "", "是非": "", "只": "", "偶々": "", "駄目": "", "頂戴": "", "遂に": "", "掴む": "", "繋ぐ": "", "出来るだけ": "できるだけ", "年寄": "年寄り",
    "無し": "", "何で": "", "何とか": "", "成る": "", "鼠": "", "馬鹿": "", "鋏": "", "轢く": "", "人込み": "人混み", "不図": "", "埃": "", "濠": "堀",
    "祭": "祭り", "真似": "", "皆": "", "土産": "", "寧ろ": "", "滅多に": "", "勿論": "", "尤も": "", "止す": "", "因る": "", "宜しい": "", "宜しく": "",
    "悪魔": "悪魔", "溺れる": "溺れる", "我慢": "我慢", "微笑む": "", "例え": "", "吠える": "", "叩く": "", "真っ直ぐ": "まっすぐ", "未だ": "",
}


def load_accents():
    acc, by_read = {}, defaultdict(set)
    for l in open(f"{OPEN}/kanjium/data/source_files/raw/accents.txt", encoding="utf8"):
        p = l.rstrip("\n").split("\t")
        if len(p) != 3:
            continue
        w, r = nf(p[0]), nf(p[1])
        m = re.search(r"\d+", p[2])
        if not m:
            continue
        a = int(m[0])
        acc.setdefault((w, r or w), a)
        by_read[r or w].add(a)
    return acc, by_read


def load_hv():
    kv = {}
    for l in open(f"{OPEN}/hv_studio/unicodedata/Unihan9.0_2016-06-01/Unihan_Readings.txt", encoding="utf8"):
        p = l.rstrip("\n").split("\t")
        if len(p) == 3 and p[1] == "kVietnamese":
            kv[chr(int(p[0][2:], 16))] = [tone(x) for x in p[2].split()]
    ph = defaultdict(list)
    for r in csv.DictReader(open(f"{OPEN}/hv_ph0/hanviet.csv", encoding="utf8")):
        for x in ast.literal_eval(r["hanviet"]):
            x = tone(x)
            if x not in ph[r["char"]]:
                ph[r["char"]].append(x)
    db = sqlite3.connect(f"{OPEN}/kanjium/data/kanjidb.sqlite")
    kyu = {a: b[0] for a, b in db.execute("select kanji,kyuujitai from variants where kyuujitai is not null and kyuujitai!=''")}
    kyu["着"] = "著"
    info = {r[0]: r[1:] for r in db.execute("select kanji,reg_on,reg_kun,strokes,idc from kanjidict")}

    def hv(c):
        t = kyu.get(c, c)
        a = ph.get(t) or ph.get(c) or []
        b = kv.get(t) or kv.get(c) or []
        return a, b

    return hv, kyu, info


def load_vocab(levels):
    """Danh sách từ JLPT (Waller) + nghĩa Việt + chủ đề."""
    out, seen = [], set()
    for lv in levels:
        vi = {}
        for l in open(f"{SRC}/vi{lv}.txt", encoding="utf8"):
            i, m, t = l.rstrip("\n").split("|")
            vi[int(i)] = (m, t)
        rows = []
        for r in csv.DictReader(open(f"{OPEN}/jlpt/original_data/n{lv}.csv", encoding="utf8")):
            key = (nf(r["kana"]), nf(r["kanji"] or ""))
            # nghĩa tiếng Việt đi theo số thứ tự dòng: chỗ này đã soạn cho ほぼ, đổi đi là lệch nghĩa mọi từ phía sau
            if lv == 3 and key == ("あら", "粗"):
                key = ("ほぼ", "略")
            if key in seen:
                continue
            seen.add(key)
            rows.append((r, key))
        base = min(vi)
        for j, (r, (k, h)) in enumerate(rows):
            if base + j not in vi:
                continue
            m, t = vi[base + j]
            w = SHOW.get(h, h) or k
            if h == "一日" and k == "いちにち":
                m = "một ngày"
            out.append(dict(id=f"w{base+j}", lv=lv, w=w, k=k, h=h, vi=m, th=t, seq=r["jmdict_seq"]))
    return out


def load_grammar(lv):
    G = []
    p = f"{SRC}/g{lv}.txt"
    if not os.path.exists(p):
        return G
    for l in open(p, encoding="utf8"):
        l = l.rstrip("\n")
        if not l:
            continue
        if l.startswith("# "):
            t, m, e = l[2:].split("|")
            G.append(dict(id=f"g{lv}-{len(G)+1}", lv=lv, t=t, m=m, e=e, s=[]))
        else:
            j, vi, d = l.split("|")
            G[-1]["s"].append(dict(j=j, vi=vi, d=d.split(";")))
    return G


def load_kanji(lv):
    K = []
    p = f"{SRC}/k{lv}.txt"
    if not os.path.exists(p):
        return K
    for l in open(p, encoding="utf8"):
        c, hv, vi, parts, mn = l.rstrip("\n").split("|")
        K.append(dict(c=c, lv=lv, hv=hv, vi=vi, parts=parts.split(), mn=mn))
    return K


def load_stories():
    S = []
    for l in open(f"{SRC}/stories.txt", encoding="utf8"):
        l = l.rstrip("\n")
        if l.startswith("# "):
            lv, t, vi, q = l[2:].split("|")
            q = q.split(";")
            S.append(dict(id=f"st{len(S)+1}", lv=int(lv), t=t, vi=vi, q=q[0], o=q[1:], s=[]))
        elif l:
            j, vi = l.split("|")
            S[-1]["s"].append(dict(j=j, vi=vi))
    return S


def stroke_paths(c):
    p = f"{OPEN}/kanjivg/kanji/{ord(c):05x}.svg"
    if not os.path.exists(p):
        return []
    return [re.sub(r"\s+", " ", d) for d in re.findall(r'<path[^>]* d="([^"]+)"', open(p, encoding="utf8").read())]
