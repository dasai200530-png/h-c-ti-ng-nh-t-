"""Ghép bài học. `plan` ghi packs.json cho bước nén; `final` ghi public/data/*.json."""
import hashlib
import re
import sys
from collections import Counter, defaultdict

import jt
from common import *

MODE = sys.argv[1]
LEVELS = [l for l in (5, 4, 3) if os.path.exists(f"{SRC}/vi{l}.txt") and os.path.exists(f"{SRC}/g{l}.txt")]
OUTD = os.path.join(HERE, "..", "public", "data")
J = lambda f: json.load(open(f"{WORK}/{f}", encoding="utf8"))
items = J("items.json")
SENT = {i["text"]: i for i in items if i["kind"] == "sent"}
WORD = {(i["text"], i["read"], i["acc"]): i for i in items if i["kind"] == "word"}
KANA = {i["text"]: i for i in items if i["kind"] == "kana"}
human = J("human.json")
V = [v for v in J("vocab.json") if v["lv"] in LEVELS]
raw = {(r["k"], r["h"]): r for r in J("vocab_raw.json")}
idx = {k: v[0] for k, v in J("audio_index.json").items()} if MODE == "final" else {}

# ---------- âm Hán Việt cho từ ----------
hv, kyu, info = load_hv()
KJ = {lv: load_kanji(lv) for lv in LEVELS}
MAIN = {k["c"]: k["hv"] for lv in LEVELS for k in KJ[lv]}
HVW, looked = {}, set()
for l in open(f"{SRC}/hv_words.txt", encoding="utf8"):
    if l.strip() and l[0] != "#":
        w, r, *src = l.rstrip("\n").split("|")
        HVW[w] = r
        if src:
            looked.add(w)
bad_hv = []
for w, r in HVW.items():
    if w in looked:
        continue
    cs = [c for c in w if KANJI.match(c) and c != "々"]
    for c, x in zip(cs, r.split()):
        a, b = hv(c)
        if x not in a + b:
            bad_hv.append((w, c, x, a, b))
ambiguous = {}


def word_hv(w):
    # "–": chữ do người Nhật tạo, không có âm Hán Việt
    return word_hv0(w).replace("–", "").strip()


def word_hv0(w):
    if w in HVW:
        return HVW[w]
    out = []
    for i, c in enumerate(w):
        if c == "々" and out:
            out.append(out[-1])
        elif KANJI.match(c):
            if c in HVW:
                out.append(HVW[c])
                continue
            if c in MAIN:
                out.append(MAIN[c])
                continue
            a, b = hv(c)
            both = [x for x in a if x in b] or a or b
            if not both:
                return ""
            if len(both) > 1:
                ambiguous[c] = (w, both)
            out.append(both[0])
    return " ".join(out)


# ---------- tra từ trong câu ----------
LOOK = {}
for v in V:
    for key in {v["w"], v["h"], v["k"] if (not v["h"] or v["w"] == v["k"]) else v["w"]}:
        if key:
            LOOK.setdefault(key, []).append(v)
EXTRA = {}
for l in open(f"{SRC}/extra.txt", encoding="utf8"):
    if l.strip() and l[0] != "#":
        w, m = l.rstrip("\n").split("|")
        EXTRA[w] = m
PARTICLE = {"は": "chủ đề (đọc là wa)", "が": "chủ ngữ", "を": "tân ngữ (đọc là ô)", "に": "ở, lúc, đến", "へ": "hướng đến (đọc là e)", "で": "tại, bằng", "と": "và, với", "も": "cũng", "の": "của", "か": "câu hỏi", "から": "từ, vì", "まで": "đến", "や": "nào là", "より": "hơn", "ね": "nhỉ", "よ": "đấy, nhé"}
missing = Counter()


def find(t):
    r = jt.kata2hira(t["r"])
    c = LOOK.get(t["o"]) or LOOK.get(t["s"]) or []
    if not c:
        return None
    for same in (lambda k: k == r, lambda k: k[:2] == r[:2]):
        for v in c:
            if same(jt.kata2hira(v["k"])):
                return v
    return c[0] if len(c) == 1 and (t["pos"] == "動詞" or jt.kata2hira(c[0]["k"])[:1] == r[:1]) else None


UNIT = {"時": "giờ", "時半": "giờ rưỡi", "月": "tháng", "枚": "tờ (vật mỏng)", "本": "cái (vật dài)", "分": "phút", "時間": "tiếng", "円": "yên", "半": "rưỡi", "": "", "人": "người", "回": "lần", "階": "tầng", "日": "ngày", "年": "năm", "冊": "cuốn", "個": "cái", "度": "lần, độ", "歳": "tuổi", "杯": "cốc, bát", "匹": "con", "番": "số", "週間": "tuần", "か月": "tháng", "台": "chiếc (máy)"}


def number(s):
    m = re.match(r"([一二三四五六七八九十百千万]+)(.*)", s)
    n = cur = 0
    for c in m[1]:
        if c in "一二三四五六七八九":
            cur = "一二三四五六七八九".index(c) + 1
        elif c == "万":
            n, cur = (n + cur or 1) * 10000, 0
        else:
            n, cur = n + (cur or 1) * {"十": 10, "百": 100, "千": 1000}[c], 0
    if m[2] not in UNIT:
        missing[s] += 1
    return f"{UNIT.get(m[2], '')} {n + cur}" if m[2] == "月" else f"{n + cur} {UNIT.get(m[2], '')}".strip()


def tokens(text):
    out = []
    for t in SENT[text]["toks"]:
        v = None if t["pos"] in ("助詞", "助動詞", "記号") else find(t)
        rb = [[a, b] if b else a for a, b in t["rb"]]
        x = [rb]
        if v:
            x.append(v["id"])
        elif t["s"] in PARTICLE and t["pos"] == "助詞":
            x.append("=" + PARTICLE[t["s"]])
        elif t["o"] in EXTRA or t["s"] in EXTRA:
            x.append("=" + (EXTRA.get(t["o"]) or EXTRA[t["s"]]))
        elif re.match(r"[一二三四五六七八九十百千万七]+.*", t["s"]):
            x.append("=" + number(t["s"]))
        elif t["pos"] not in ("助詞", "助動詞", "記号"):
            missing[t["o"]] += 1
        out.append(x)
    return out


def sent(text):
    i = SENT[text]
    return dict(t=tokens(text), m=i["m"], h="".join(map(str, i["hl"])), p=phr(i), g=segs(i["seg"]), a=idx.get(i["key"]))


def phr(i):
    return [n for _, n in sorted(Counter(i["ph"]).items())]


def segs(s):
    # mốc nhịp nén: điểm đầu rồi độ dài từng nhịp, đơn vị 1/100 giây
    b = [round(a * 100) for a, _ in s] + [round(s[-1][1] * 100)]
    return [b[0]] + [b[i + 1] - b[i] for i in range(len(b) - 1)]


def use_human(v):
    h = human.get(v["id"])
    if not h or min(b - a for a, b in h["seg"]) < 0.03:
        return None
    if h["g"] == "nam" and h["score"] >= 60:
        return h
    if h["g"] == "nu" and h["score"] >= 88 and h["bad"] == 0 and h["acc"]:
        return h
    return None


def href(f):
    # đặt theo tên bản ghi, không theo số thứ tự từ: bước nén giữ lại tệp cũ nên đổi số là phát nhầm tiếng từ khác
    return "h" + hashlib.sha1(f.encode()).hexdigest()[:12]


def word_audio(v):
    it = WORD[(v["w"], v["k"], v["a"])]
    h = use_human(v)
    if h:
        return href(h["f"]), h["f"], h["seg"], it
    return it["key"], None, it["seg"], it


# ---------- chia bài ----------
levels = []
for lv in LEVELS:
    G = load_grammar(lv)
    pool = {v["id"]: v for v in V if v["lv"] == lv}
    lessons = []
    order = "gpndfhvamcswbe"
    used = set()
    per = -(-len(pool) // len(G))
    # từ xuất hiện trong câu của bài nào thì học ở bài đó
    for g in G:
        ws = []
        for s in g["s"]:
            text = re.sub(r"\[.*?\]|[{} ]", "", s["j"])
            for t in SENT[text]["toks"]:
                if t["pos"] in ("助詞", "助動詞", "記号"):
                    continue
                v = find(t)
                if v and v["id"] in pool and v["id"] not in used and len(ws) < per + 3:
                    used.add(v["id"])
                    ws.append(v)
        lessons.append(dict(g=g, ws=ws, ks=[], th=None))
    rest = sorted((v for v in pool.values() if v["id"] not in used), key=lambda v: (order.index(v["th"]), int(v["id"][1:])))
    # bài nào ít từ thì được chia thêm trước, từ cùng chủ đề đi liền nhau
    room = [0] * len(lessons)
    for _ in rest:
        n = min(range(len(lessons)), key=lambda n: len(lessons[n]["ws"]) + room[n])
        room[n] += 1
    i = 0
    for n, l in enumerate(lessons):
        l["fill"] = rest[i : i + room[n]]
        i += room[n]
        if l["fill"]:
            l["th"] = Counter(v["th"] for v in l["fill"]).most_common(1)[0][0]
        l["ws"] += l["fill"]
    ks = KJ[lv]
    for n, k in enumerate(ks):
        lessons[n * len(lessons) // len(ks)]["ks"].append(k)
    levels.append((lv, lessons))

# ---------- gói âm thanh ----------
packs = defaultdict(list)


def add(pack, ref, hf=None):
    if not any(x["ref"] == ref for x in packs[pack]):
        packs[pack].append(dict(ref=ref, human=hf) if hf else dict(ref=ref))


# kana trùng âm với một từ một nhịp thì dùng luôn ghi âm người thật của từ đó
KH = json.load(open(f"{SRC}/kana_voice.json", encoding="utf8"))["nguoi"]
kref = lambda k: href(KH[k]) if k in KH else KANA[k]["key"]
for k in KANA:
    add("kana", kref(k), KH.get(k))
PAIRS = []
for l in open(f"{SRC}/pairs.txt", encoding="utf8"):
    if l[0] == "#":
        continue
    a, b, va, vb, note = l.rstrip("\n").split("|")
    ia, ib = (next(x for x in items if x["kind"] == "word" and x["text"] == w and x["read"] == w) for w in (a, b))
    PAIRS.append((ia, ib, va, vb, note))
    add("kana", ia["key"])
    add("kana", ib["key"])
PITCH = []
for w, r, a, m in [("学生", "がくせい", 0, "sinh viên"), ("猫", "ねこ", 1, "con mèo"), ("卵", "たまご", 2, "quả trứng"), ("男", "おとこ", 3, "đàn ông"), ("箸", "はし", 1, "đũa"), ("橋", "はし", 2, "cây cầu"), ("雨", "あめ", 1, "mưa"), ("飴", "あめ", 0, "kẹo"), ("酒", "さけ", 0, "rượu"), ("鮭", "さけ", 1, "cá hồi"), ("花", "はな", 2, "hoa"), ("鼻", "はな", 0, "mũi"), ("神", "かみ", 1, "thần"), ("紙", "かみ", 2, "giấy")]:
    it = WORD[(w, r, a)]
    PITCH.append((it, m))
    add("kana", it["key"])
for lv, lessons in levels:
    for n, l in enumerate(lessons):
        p = f"n{lv}-{n+1}"
        for v in l["ws"]:
            ref, hf, _, _ = word_audio(v)
            add(p, ref, hf)
        for s in l["g"]["s"]:
            add(p, SENT[re.sub(r"\[.*?\]|[{} ]", "", s["j"])]["key"])
stories = load_stories()
for st in stories:
    for s in st["s"]:
        add(st["id"], SENT[s["j"]]["key"])
scenes = json.load(open(f"{SRC}/scenes.json", encoding="utf8"))
for sc in scenes:
    for a, _, b, _ in sc["s"]:
        add("scenes", SENT[a]["key"])
        add("scenes", SENT[b]["key"])
json.dump(packs, open(f"{WORK}/packs.json", "w"), ensure_ascii=False)

if MODE == "plan":
    print("gói", len(packs), "tệp", sum(map(len, packs.values())))
    for lv, ls in levels:
        print("N", lv, "bài", len(ls), "từ/bài", min(len(l["ws"]) for l in ls), max(len(l["ws"]) for l in ls), "kanji/bài", min(len(l["ks"]) for l in ls), max(len(l["ks"]) for l in ls))
    sys.exit()

# ---------- ghi dữ liệu ----------
os.makedirs(OUTD, exist_ok=True)
THEME = dict(n="Số và thời gian", p="Con người, gia đình", b="Cơ thể, sức khỏe", f="Ăn uống", h="Nhà cửa, đồ đạc", c="Quần áo, đồ mang theo", m="Đi lại, địa điểm", s="Học hành, công việc", w="Thiên nhiên, thời tiết", v="Hoạt động", a="Tính chất", d="Từ nối, từ chỉ định", e="Giải trí, giao tiếp", g="Câu nói hằng ngày")
nh = Counter()


def wjson(v):
    ref, hf, sg, it = word_audio(v)
    nh["người" if hf else "máy"] += 1
    o = dict(id=v["id"], w=v["w"], k=v["k"], vi=v["vi"], th=v["th"], m=it["m"], g=segs(sg), a=idx[ref])
    if v["a"] is not None:
        o["h"] = "".join(map(str, it["hl"]))
        o["ac"] = v["a"]
    x = word_hv(v["w"])
    if x:
        o["hv"] = x
    if hf:
        o["hu"] = 1
    return o


def cut(s):
    """tách chỗ trống: trả về vị trí từ và đáp án"""
    j = s["j"]
    pre, ans, post = re.match(r"(.*)\{(.+)\}(.*)", j).groups()
    cl = lambda x: re.sub(r"\[.*?\]", "", x).replace(" ", "")
    return dict(b=[cl(pre), cl(ans), cl(post)], o=[cl(x) for x in s["d"]])


course = []
RAD = {}
for l in open(f"{SRC}/radicals.txt", encoding="utf8"):
    c, h, m = l.rstrip("\n").split("|")
    RAD[c] = [h, m]
for lv, lessons in levels:
    words = {v["id"]: wjson(v) for l in lessons for v in l["ws"]}
    kanji = {}
    for l in lessons:
        for k in l["ks"]:
            c = k["c"]
            on, kun, st, idc = info[c]
            wl = [v["id"] for v in V if c in v["w"]]
            wl.sort(key=lambda i: (len(next(v for v in V if v["id"] == i)["w"]), int(i[1:])))
            wl = [i for i in wl if any(v["id"] == i and v["lv"] >= lv for v in V)][:4]
            kanji[c] = dict(c=c, hv=k["hv"], vi=k["vi"], mn=k["mn"], pt=[[x, *(RAD.get(x) or [MAIN.get(x) or (hv(x)[0] or [""])[0], ""])] for x in k["parts"] if x != c], on=re.sub(r"\*", "", on or ""), kun=re.sub(r"\*", "", kun or ""), st=stroke_paths(c), wl=wl)
            t = kyu.get(c)
            if t and t != c:
                kanji[c]["ky"] = t
    L = []
    for n, l in enumerate(lessons):
        g = l["g"]
        L.append(dict(id=f"n{lv}-{n+1}", t=g["t"], m=g["m"], e=g["e"], th=THEME.get(l["th"] or Counter(v["th"] for v in l["ws"]).most_common(1)[0][0]), w=[v["id"] for v in l["ws"]], k=[k["c"] for k in l["ks"]], s=[dict(sent(re.sub(r"\[.*?\]|[{} ]", "", s["j"])), vi=s["vi"], **cut(s)) for s in g["s"]]))
    json.dump(dict(lv=lv, lessons=L, words=words, kanji=kanji), open(f"{OUTD}/n{lv}.json", "w"), ensure_ascii=False, separators=(",", ":"))
    course.append(dict(lv=lv, lessons=len(L), words=len(words), kanji=len(kanji), sents=sum(len(l["s"]) for l in L)))

rows, cur = [], None
ROMA = {}
for l in open(f"{SRC}/kana.txt", encoding="utf8"):
    l = l.rstrip("\n")
    if l[0] == "#":
        cur = dict(t=l[2:].split(":")[0], c=[])
        rows.append(cur)
    else:
        c, r, m = l.split("|")
        cur["c"].append(dict(c=c, r=r, m=m, st=stroke_paths(c)))
kaud = {k: idx[kref(k)] for k in KANA}
wa = lambda i: dict(id="p:" + i["text"], w=i["text"], k=i["read"], ac=i["acc"], m=i["m"], h="".join(map(str, i["hl"])), g=segs(i["seg"]), a=idx[i["key"]])
json.dump(dict(rows=rows, au=kaud, pairs=[dict(a=dict(wa(a), vi=va), b=dict(wa(b), vi=vb), n=n) for a, b, va, vb, n in PAIRS], pitch=[dict(wa(i), vi=m) for i, m in PITCH]), open(f"{OUTD}/kana.json", "w"), ensure_ascii=False, separators=(",", ":"))
json.dump([dict(id=s["id"], lv=s["lv"], t=s["t"], vi=s["vi"], q=s["q"], o=s["o"], s=[dict(sent(x["j"]), vi=x["vi"]) for x in s["s"]]) for s in stories], open(f"{OUTD}/stories.json", "w"), ensure_ascii=False, separators=(",", ":"))
json.dump([dict(id=s["id"], lv=s["lv"], t=s["t"], role=s["role"], goal=s["goal"], s=[[dict(sent(a), vi=b, j=a), dict(sent(c), vi=d, j=c)] for a, b, c, d in s["s"]]) for s in scenes], open(f"{OUTD}/scenes.json", "w"), ensure_ascii=False, separators=(",", ":"))
json.dump(dict(levels=course, packs=sorted(f[:-4] for f in os.listdir(os.path.join(OUTD, "..", "a"))), stories=len(stories), scenes=len(scenes), human=nh["người"]), open(f"{OUTD}/course.json", "w"), ensure_ascii=False, separators=(",", ":"))
print(course, dict(nh))
if bad_hv:
    print("HÁN VIỆT KHÔNG CÓ TRONG NGUỒN:", bad_hv)
print("chưa có nghĩa:", " ".join(f"{a}" for a, b in missing.most_common()))
print("nhiều âm:", " ".join(f"{c}:{w}={'/'.join(b)}" for c, (w, b) in ambiguous.items()))
if bad_hv:
    sys.exit(1)
