// Trang chủ, lộ trình, bài học, kanji.
import { useMemo, useRef, useState } from "preact/hooks";
import { course, kana, kanji, lessons, levels, search, spell, stories, words, type Cloze as C, type Kanji, type Lesson, type Level, type Word } from "../lib/data";
import { addCards, addErr, count, db, due, firm, fixErr, has, markKnown, save, streak, today, useStore } from "../lib/store";
import { Accent, AddBtn, Bar, Blank, go, hearIt, Icon, Jp, kid, others, Page, Quiz, shuffle, Sound, WordRow } from "../ui";
import { Speak } from "../speak";
import { Trace } from "../trace";

const lvName = (n: number) => `N${n}`;
const doneIn = (l: Level) => l.lessons.filter((x) => db.done[x.id]).length;
const kanaAll = () => kana.rows.flatMap((r) => r.c);
export const nextLesson = (): Lesson | null => levels.flatMap((l) => l.lessons).find((x) => !db.done[x.id]) || null;

// ---------- trang chủ ----------
export function Home() {
  useStore();
  const [q, setQ] = useState("");
  const t = today(), d = due(), nx = nextLesson(), kanaPct = kanaAll().filter((c) => db.kana[c.c]).length / kanaAll().length;
  const newbie = kanaPct < 0.5 && !Object.keys(db.done).length && !db.tests.kana;
  const left = d.old.length + d.fresh.length;
  const steps = [
    { on: left === 0 && t.rev + t.neu > 0, t: left ? `Ôn ${left} thẻ` : t.rev + t.neu ? "Đã ôn xong" : "Chưa có thẻ cần ôn", s: "Đúng lúc sắp quên", h: "on", skip: !left },
    newbie ? { on: false, t: "Học bảng chữ kana", s: "Nền tảng để đọc mọi thứ sau này", h: "kana" } : { on: t.les > 0, t: nx ? `Bài mới: ${nx.t}` : "Đã học hết bài", s: nx ? nx.m : "", h: nx ? "bai-" + nx.id : "on", jp: true },
    { on: t.spk >= 5, t: `Nghe nhại 5 câu (${Math.min(5, t.spk)}/5)`, s: "Nghe rồi đọc theo, app chấm nhịp và cao thấp", h: "phat-am" },
    { on: t.talk > 0, t: "Nói với AI", s: "Một cuộc trò chuyện ngắn", h: "noi" },
  ];
  const cur = steps.findIndex((s) => !s.on && !("skip" in s && s.skip));
  const hits = useMemo(() => search(q), [q]);
  const st = streak(), exam = examDate();
  return (
    <Page title="Học" right={<>{st > 0 && <span class="streak">{st} ngày liền</span>}<button class="icb" aria-label="Cài đặt" onClick={() => go("cai-dat")}><Icon n="gear" /></button></>}>
      <label class="find"><Icon n="find" /><input id="tim" type="search" placeholder="Tìm từ, kanji, âm Hán Việt, ngữ pháp" value={q} onInput={(e) => setQ(e.currentTarget.value)} /></label>
      {q.trim() ? <Hits h={hits} q={q} /> : (
        <>
          <section class="card hero">
            <h2>Vòng học hôm nay <small>khoảng 20 phút</small></h2>
            <ol class="steps">{steps.map((s, i) => <li class={s.on ? "on" : i === cur ? "cur" : ""}><a href={"#" + s.h}><i>{s.on ? <Icon n="check" s={16} /> : i + 1}</i><span><b lang={"jp" in s ? "ja" : undefined}>{s.t}</b><small>{s.s}</small></span><Icon n="next" s={18} /></a></li>)}</ol>
            {cur >= 0 ? <button class="btn wide" onClick={() => go(steps[cur].h)}>{t.rev + t.neu + t.les + t.spk + t.talk ? "Học tiếp" : "Bắt đầu học"}</button> : <p class="tip good">Bạn đã xong vòng học hôm nay. Học thêm bao nhiêu cũng được, app không giới hạn.</p>}
          </section>
          <h2 class="sec">Lộ trình JLPT</h2>
          <div class="road">
            <a class="card lv" href="#kana"><b>Kana</b><span>Hiragana và katakana</span><Bar v={kanaPct} label="Tiến độ kana" /><small>{Math.round(kanaPct * kanaAll().length)}/{kanaAll().length} chữ</small></a>
            {levels.map((l) => { const n = doneIn(l); return <a class="card lv" href={"#cap-" + l.lv}><b>{lvName(l.lv)}</b><span>{Object.keys(l.words).length} từ, {Object.keys(l.kanji).length} kanji</span><Bar v={n / l.lessons.length} label={`Tiến độ ${lvName(l.lv)}`} /><small>{n}/{l.lessons.length} bài</small></a>; })}
          </div>
          <a class="card line" href="#loi"><span><b>Lỗi của tôi</b><small>{db.errs.length ? `${db.errs.length} lỗi đang chờ sửa` : "Chưa có lỗi nào được ghi"}</small></span><Icon n="next" /></a>
          <a class="card line" href="#truyen"><span><b>Đọc truyện</b><small>{stories.length} truyện ngắn, chạm vào từ để xem nghĩa</small></span><Icon n="next" /></a>
          <p class="note">Kỳ thi JLPT gần nhất: {exam}. Nhớ đăng ký sớm vài tháng.</p>
        </>
      )}
    </Page>
  );
}
/** JLPT thi Chủ nhật đầu tiên của tháng 7 và tháng 12 */
export function examDate(now = new Date()): string {
  const first = (y: number, m: number) => { const d = new Date(y, m, 1); d.setDate(1 + ((7 - d.getDay()) % 7)); return d; };
  const y = now.getFullYear(), d = [first(y, 6), first(y, 11), first(y + 1, 6)].find((x) => +x + 864e5 > +now)!;
  return `tháng ${d.getMonth() + 1} năm ${d.getFullYear()} (thường vào Chủ nhật đầu tháng)`;
}
function Hits({ h, q }: { h: ReturnType<typeof search>; q: string }) {
  if (!h.words.length && !h.kanji.length && !h.lessons.length) return <p class="empty">Không thấy "{q}" trong {Object.keys(words).length} từ của app. Thử gõ nghĩa tiếng Việt, âm Hán Việt hoặc hiragana.</p>;
  return (
    <div class="hits">
      {h.kanji.length > 0 && <div class="kgrid">{h.kanji.map((k) => <a href={"#" + kid(k.c)}><b lang="ja">{k.c}</b><small>{k.hv}</small></a>)}</div>}
      {h.words.length > 0 && <ul class="card list">{h.words.map((w) => <WordRow w={w} />)}</ul>}
      {h.lessons.length > 0 && <ul class="card list">{h.lessons.map((l) => <li><a class="lrow" href={"#bai-" + l.id}><span><b lang="ja">{l.t}</b><small>{l.m}</small></span><Icon n="next" /></a></li>)}</ul>}
    </div>
  );
}

// ---------- một cấp ----------
export function LevelPage({ lv }: { lv: number }) {
  useStore();
  const l = levels.find((x) => x.lv === lv), c = course.levels.find((x) => x.lv === lv);
  if (!l || !c) return <Page title="Không có cấp này" parent="">{null}</Page>;
  const next = l.lessons.find((x) => !db.done[x.id])?.id, best = db.tests["n" + lv];
  return (
    <Page title={lvName(lv)} parent="">
      <p class="note">Đang có {c.lessons} bài: {c.words} từ, {c.kanji} kanji, {c.lessons} mẫu ngữ pháp, {c.sents} câu mẫu. Mọi bài đều mở sẵn.</p>
      <div class="two">
        <a class="btn soft" href={"#bo-qua-" + lv}>Bỏ qua kanji đã biết</a>
        <a class="btn soft" href={"#thi-" + lv}>Kiểm tra cuối cấp{best !== undefined && ` (${best}%)`}</a>
      </div>
      <ul class="card list">
        {l.lessons.map((x, i) => (
          <li><a class={"lrow" + (x.id === next ? " cur" : "")} href={"#bai-" + x.id}>
            <i class={db.done[x.id] ? "on" : ""}>{db.done[x.id] ? <Icon n="check" s={16} /> : i + 1}</i>
            <span><b lang="ja">{x.t}</b><small>{x.m}</small></span>
            <span class="lk" lang="ja">{x.k.join("")}</span>
          </a></li>
        ))}
      </ul>
      <h2 class="sec">Kanji {lvName(lv)}</h2>
      <div class="kgrid">{Object.values(l.kanji).map((k) => <a class={firm("k:" + k.c) ? "firm" : has("k:" + k.c) ? "has" : ""} href={"#" + kid(k.c)}><b lang="ja">{k.c}</b><small>{k.hv}</small></a>)}</div>
    </Page>
  );
}

// ---------- câu điền chỗ trống ----------
/** `quiet`: chỉ hỏi, không ghi lỗi */
export function Cloze({ s, id, m, e, onPick, onSlip, quiet }: { s: C; id: string; m: string; e: string; onPick?: (ok: boolean) => void; onSlip?: () => void; quiet?: boolean }) {
  const opts = useMemo(() => shuffle([s.b[1], ...s.o]), [s]);
  const [p, set] = useState<string | null>(null), [slip, setSlip] = useState(0);
  const ok = p === s.b[1];
  return (
    <div class="cloze">
      <p class="mean">{s.vi}</p>
      <p class="sent"><Blank t={s.t} b={s.b} fill={p ? s.b[1] : undefined} state={p ? (ok ? "ok" : "bad") : undefined} /></p>
      <div class="opts" key={slip}>
        {opts.map((x) => <button lang="ja" class={"opt jp" + (p ? (x === s.b[1] ? " ok" : x === p ? " bad" : "") : "")} disabled={!!p} onClick={() => {
          set(x);
          const r = x === s.b[1];
          if (r) hearIt(s.a);
          if (quiet) { /* trang lỗi tự lo */ } else if (r) fixErr("g", id); else addErr({ k: "g", id, text: s.b.join(""), note: `Bạn chọn 「${x}」, đúng là 「${s.b[1]}」. ${m}` });
          onPick?.(r);
        }}>{x}</button>)}
      </div>
      {p && (
        <div class={"tip" + (ok ? " good" : "")} aria-live="polite">
          <b>{ok ? "Đúng" : `Đáp án: ${s.b[1]}`}</b><p>{m}. {e}</p>
          <div class="links"><button onClick={() => hearIt(s.a)}>Nghe câu</button>{!ok && <button onClick={() => { fixErr("g", id); set(null); setSlip(slip + 1); onSlip?.(); }}>Tôi bấm nhầm, đừng tính là quên</button>}</div>
        </div>
      )}
    </div>
  );
}

// ---------- bài học ----------
const STEPS = ["Từ mới", "Kanji", "Ngữ pháp", "Luyện", "Đọc to"];
export function LessonPage({ id }: { id: string }) {
  useStore();
  const l = lessons[id];
  const [at, setAt] = useState(0), [ki, setKi] = useState(0);
  if (!l) return <Page title="Không có bài này" parent="">{null}</Page>;
  const ws = l.w.map((w) => words[w]);
  const move = (n: number) => { setAt(n); setKi(0); scrollTo(0, 0); };
  const list = levels.find((x) => x.lv === l.lv)!.lessons, idx = list.findIndex((x) => x.id === id);
  if (at === STEPS.length) return <Finish l={l} next={list[idx + 1] || nextLesson()} />;
  const k = l.k[ki];
  const nextBtn = (t: string, f: () => void) => <button class="btn wide" onClick={f}>{t}</button>;
  return (
    <Page title={<>Bài {idx + 1} <small>{lvName(l.lv)}</small></>} parent={"cap-" + l.lv}
      foot={at === 1 && ki < l.k.length - 1 ? nextBtn(`Kanji tiếp: ${l.k[ki + 1]}`, () => { setKi(ki + 1); scrollTo(0, 0); }) : at === 4 ? nextBtn("Xong bài này", () => finish(l, () => move(5))) : nextBtn(`Tiếp: ${STEPS[at + 1].toLowerCase()}`, () => move(at + 1))}>
      <nav class="tabs" aria-label="Các phần của bài">{STEPS.map((s, i) => <button aria-current={i === at ? "step" : undefined} class={i < at ? "past" : ""} onClick={() => move(i)}>{s}</button>)}</nav>
      {at === 0 && <><p class="note">Chủ đề: {l.th}. Bấm vào từ để xem kanji và thêm thẻ. Khi xong bài, cả {ws.length} từ sẽ tự vào thẻ ôn.</p><ul class="card list">{ws.map((w) => <WordRow w={w} extra={<Known id={w.id} />} />)}</ul><p class="note"><span class="leg">Vạch trên</span> là đọc cao, móc xuống là chỗ hạ giọng.</p></>}
      {at === 1 && k && <>{l.k.length > 1 && <div class="chips">{l.k.map((c, i) => <button lang="ja" class={"chip" + (i === ki ? " on" : "")} onClick={() => setKi(i)}>{c}</button>)}</div>}<KanjiCard key={k} k={kanji[k]} /></>}
      {at === 2 && <Grammar l={l} />}
      {at === 3 && <Practice l={l} />}
      {at === 4 && <Shadow l={l} />}
    </Page>
  );
}
function finish(l: Lesson, then: () => void) {
  if (!db.done[l.id]) count("les");
  db.done[l.id] ??= Date.now();
  save();
  // xen kẽ để mỗi ngày gặp cả từ, kanji và ngữ pháp
  addCards(["g:" + l.id, ...l.k.map((c) => "k:" + c), ...l.w]);
  then();
}
function Finish({ l, next }: { l: Lesson; next: Lesson | null }) {
  return (
    <Page title="Xong bài" parent={"cap-" + lessons[l.id].lv}>
      <section class="card done"><Icon n="check" s={44} /><h2 lang="ja">{l.t}</h2><p>Đã đưa {l.w.length} từ, {l.k.length} kanji và 1 mẫu ngữ pháp vào thẻ ôn. Mỗi ngày app lấy ra tối đa {db.set.newPerDay} thẻ mới.</p></section>
      <div class="stack"><button class="btn wide" onClick={() => go("on")}>Ôn ngay</button>{next && <button class="btn soft wide" onClick={() => go("bai-" + next.id)}>Bài tiếp: <span lang="ja">{next.t}</span></button>}<button class="btn soft wide" onClick={() => go("noi")}>Nói với AI</button></div>
    </Page>
  );
}
function Known({ id }: { id: string }) {
  const on = !!db.cards[id];
  return <button class={"kn" + (on ? " on" : "")} disabled={on} onClick={() => markKnown(id)}>{on ? "Đã biết" : "Biết rồi"}</button>;
}
function Grammar({ l }: { l: Lesson }) {
  return (
    <>
      <section class="card gram"><h2 lang="ja">{l.t}</h2><p class="mean">{l.m}</p><p>{l.e}</p></section>
      <ul class="card list sents">{l.s.map((s) => <li><div><Jp t={s.t} cls="sent" /><p>{s.vi}</p></div><Sound a={s.a} /></li>)}</ul>
      <p class="note">Chạm vào từng từ trong câu để xem nghĩa.</p>
    </>
  );
}
function Practice({ l }: { l: Lesson }) {
  const qs = useMemo(() => [...l.s.map((s) => ({ s, w: null })), ...shuffle(l.w).slice(0, 4).map((w) => ({ s: null, w: words[w] }))], [l]);
  const [i, setI] = useState(0), [hit, setHit] = useState(false), [good, setGood] = useState(0);
  if (i >= qs.length) return <section class="card done"><h2>Đúng {good}/{qs.length}</h2><p>Câu sai đã được ghi vào "Lỗi của tôi" để ôn lại.</p><button class="btn soft" onClick={() => { setI(0); setGood(0); setHit(false); }}>Làm lại</button></section>;
  const q = qs[i], pick = (ok: boolean) => { setHit(true); if (ok) setGood(good + 1); };
  return (
    <section class="card">
      <p class="hint">Câu {i + 1}/{qs.length}</p>
      {q.s ? <Cloze key={i} s={q.s} id={"g:" + l.id} m={l.m} e={l.e} onPick={(ok) => { setHit(true); if (ok) setGood((g) => Math.min(g + 1, i + 1)); }} /> : <ListenWord key={i} w={q.w!} pool={l.w.map((w) => words[w])} onPick={pick} />}
      {hit && <button class="btn wide" onClick={() => { setI(i + 1); setHit(false); }}>{i + 1 === qs.length ? "Xem kết quả" : "Câu tiếp"}</button>}
    </section>
  );
}
/** nghe từ, chọn nghĩa */
export function ListenWord({ w, pool, onPick }: { w: Word; pool: Word[]; onPick: (ok: boolean) => void }) {
  const o = useMemo(() => shuffle([w, ...others(pool, w, (x) => x.vi)]), [w]);
  const [done, set] = useState(false);
  return <><p class="mean">Nghe rồi chọn nghĩa</p><p class="center"><Sound a={w.a} big /></p>{done && <p class="center"><span class="w1 jp" lang="ja">{w.w}</span> <Accent m={spell(w)} h={w.h} ac={w.ac} /></p>}<Quiz opts={o} right={w} show={(x) => x.vi} onPick={(ok) => { set(true); onPick(ok); }} /></>;
}
function Shadow({ l }: { l: Lesson }) {
  const [i, setI] = useState(0), s = l.s[i];
  return (
    <>
      <div class="chips">{l.s.map((_, j) => <button class={"chip" + (i === j ? " on" : "")} onClick={() => setI(j)}>Câu {j + 1}</button>)}</div>
      <Speak key={i} x={s} id={`s:${l.id}:${i}`} text={s.b.join("")} single={false}><section class="card center"><Jp t={s.t} cls="sent" /><p>{s.vi}</p></section></Speak>
      <p class="note">Câu mẫu dùng giọng máy, đã chỉnh cao thấp theo từ điển trọng âm. Không có micro thì chỉ cần nghe rồi đọc theo.</p>
    </>
  );
}

// ---------- kanji ----------
export function KanjiCard({ k }: { k: Kanji }) {
  const [w, setW] = useState(false);
  const box = useRef<HTMLDivElement>(null);
  return (
    <>
      <section class="card kj">
        <div class="kbox"><svg viewBox="0 0 109 109" aria-hidden="true"><path d="M54.5 2V107M2 54.5H107" /></svg><b lang="ja">{k.c}</b></div>
        <div class="kinfo"><small>Âm Hán Việt</small><p class="khv">{k.hv}</p><p class="mean">{k.vi}</p>
          <dl><dt>On</dt><dd lang="ja">{k.on || "không có"}</dd><dt>Kun</dt><dd lang="ja">{k.kun || "không có"}</dd><dt>Nét</dt><dd>{k.st.length}{k.ky && <> · chữ cũ <span lang="ja">{k.ky}</span></>}</dd></dl>
        </div>
      </section>
      <section class="card">
        {k.pt.length > 0 && <><h3>Ghép từ bộ thủ</h3><div class="chips">{k.pt.map((p) => <span class="chip"><b lang="ja">{p[0]}</b> {[p[1], p[2]].filter(Boolean).join(", ")}</span>)}</div></>}
        <p class="mn"><b>Câu nhớ:</b> {k.mn}</p>
      </section>
      {k.wl.length > 0 && <><h3 class="sec">Từ có chữ này</h3><ul class="card list">{k.wl.map((i) => <WordRow w={words[i]} />)}</ul></>}
      <div ref={box}>{w ? <section class="card"><Trace c={k.c} st={k.st} /></section> : <button class="btn soft wide" onClick={() => { setW(true); setTimeout(() => box.current?.scrollIntoView({ behavior: "smooth", block: "center" }), 50); }}>Tập viết theo nét</button>}</div>
    </>
  );
}
export function KanjiPage({ c }: { c: string }) {
  const k = kanji[c];
  if (!k) return <Page title="Chưa có chữ này" parent=""><p class="empty">App chưa có dữ liệu cho chữ <span lang="ja">{c}</span>.</p></Page>;
  return <Page title={`Kanji ${lvName(k.lv)}`} parent={"cap-" + k.lv} foot={<AddBtn id={"k:" + c} cls="btn wide" />}><KanjiCard key={c} k={k} /></Page>;
}

/** kiểm tra để bỏ qua kanji đã biết */
export function SkipPage({ lv }: { lv: number }) {
  const l = levels.find((x) => x.lv === lv);
  const list = useMemo(() => (l ? Object.values(l.kanji).filter((k) => !db.cards["k:" + k.c]) : []), [l]);
  const [i, setI] = useState(0), [n, setN] = useState(0);
  const k = list[i], o = useMemo(() => (k ? shuffle([k, ...others(list.length > 8 ? list : Object.values(l!.kanji), k, (x) => x.hv + x.vi)]) : []), [k]);
  return (
    <Page title="Bỏ qua kanji đã biết" parent={"cap-" + lv}>
      {!k ? <section class="card done"><h2>Đã đánh dấu {n} chữ</h2><p>{list.length ? "Các chữ này sẽ được hỏi lại sau 2 đến 4 tuần để chắc là bạn còn nhớ." : "Mọi kanji của cấp này đều đã có trong thẻ ôn."}</p></section> : (
        <section class="card center" key={k.c}><p class="hint">{i + 1}/{list.length}, đã biết {n} chữ</p><p class="huge" lang="ja">{k.c}</p>
          <Quiz opts={o} right={k} show={(x) => <><b>{x.hv}</b> {x.vi}</>} onPick={(ok) => { if (ok) { markKnown("k:" + k.c); setN(n + 1); } setTimeout(() => setI((j) => j + 1), ok ? 450 : 1400); }} />
          <button class="btn soft wide" onClick={() => setI(i + 1)}>Chưa biết chữ này</button></section>
      )}
    </Page>
  );
}

// ---------- kiểm tra cuối cấp ----------
type Q = { t: "w"; w: Word } | { t: "l"; w: Word } | { t: "k"; k: Kanji } | { t: "g"; l: Lesson; s: C };
export function TestPage({ lv }: { lv: number }) {
  const l = levels.find((x) => x.lv === lv);
  const [run, setRun] = useState(0), [i, setI] = useState(-1), [ok, setOk] = useState(0), [hit, setHit] = useState(false), [bad, setBad] = useState<Q[]>([]);
  const qs = useMemo<Q[]>(() => {
    if (!l) return [];
    const W = shuffle(Object.values(l.words)), G = shuffle(l.lessons).slice(0, 6);
    return shuffle<Q>([...W.slice(0, 5).map((w) => ({ t: "w" as const, w })), ...W.slice(5, 9).map((w) => ({ t: "l" as const, w })), ...shuffle(Object.values(l.kanji)).slice(0, 5).map((k) => ({ t: "k" as const, k })), ...G.map((x) => ({ t: "g" as const, l: x, s: x.s[Math.floor(Math.random() * x.s.length)] }))]);
  }, [l, run]);
  if (!l) return <Page title="Không có cấp này" parent="">{null}</Page>;
  const q = qs[i], pct = Math.round((ok / qs.length) * 100);
  const pick = (r: boolean) => { setHit(true); if (r) setOk(ok + 1); else setBad([...bad, q]); };
  const next = () => {
    if (i + 1 === qs.length) { db.tests["n" + lv] = Math.max(db.tests["n" + lv] ?? 0, pct); save(); }
    setI(i + 1); setHit(false);
  };
  const start = () => { setRun(run + 1); setI(0); setOk(0); setBad([]); setHit(false); };
  return (
    <Page title={`Kiểm tra ${lvName(lv)}`} parent={"cap-" + lv} foot={hit && <button class="btn wide" onClick={next}>{i + 1 === qs.length ? "Xem kết quả" : "Câu tiếp"}</button>}>
      {i < 0 ? <section class="card done"><h2>20 câu trong {lvName(lv)}</h2><p>Gồm từ vựng, nghe, kanji và ngữ pháp. Đạt từ 80% là có thể sang cấp sau. Đây là bài tự kiểm tra của app, không phải đề thi JLPT.</p><button class="btn" onClick={start}>Bắt đầu</button></section>
        : !q ? <><section class="card done"><h2>{pct}%</h2><p>{pct >= 80 ? "Đạt. Bạn có thể sang cấp tiếp theo." : "Chưa đủ 80%. Hãy ôn lại các câu sai bên dưới rồi làm lại."}</p><button class="btn soft" onClick={start}>Làm đề khác</button></section>
          {bad.length > 0 && <><h2 class="sec">Câu sai</h2><ul class="card list">{bad.map((b) => b.t === "g" ? <li><a class="lrow" href={"#bai-" + b.l.id}><span><b lang="ja">{b.l.t}</b><small>{b.l.m}</small></span><Icon n="next" /></a></li> : b.t === "k" ? <li><a class="lrow" href={"#" + kid(b.k.c)}><span><b lang="ja">{b.k.c}</b><small>{b.k.hv}, {b.k.vi}</small></span><Icon n="next" /></a></li> : <WordRow w={b.w} />)}</ul></>}</>
        : <section class="card" key={run + "-" + i}><p class="hint">Câu {i + 1}/{qs.length}</p>
          {q.t === "g" ? <Cloze s={q.s} id={"g:" + q.l.id} m={q.l.m} e={q.l.e} onPick={(r) => !hit && pick(r)} />
            : q.t === "k" ? <PickKanji k={q.k} pool={Object.values(l.kanji)} onPick={pick} />
            : q.t === "l" ? <ListenWord w={q.w} pool={Object.values(l.words)} onPick={pick} />
            : <PickWord w={q.w} pool={Object.values(l.words)} onPick={pick} />}
        </section>}
    </Page>
  );
}
function PickKanji({ k, pool, onPick }: { k: Kanji; pool: Kanji[]; onPick: (ok: boolean) => void }) {
  const o = useMemo(() => shuffle([k, ...others(pool, k, (x) => x.hv + x.vi)]), [k]);
  return <><p class="huge center" lang="ja">{k.c}</p><Quiz opts={o} right={k} show={(x) => <><b>{x.hv}</b> {x.vi}</>} onPick={onPick} /></>;
}
function PickWord({ w, pool, onPick }: { w: Word; pool: Word[]; onPick: (ok: boolean) => void }) {
  const o = useMemo(() => shuffle([w, ...others(pool, w, (x) => x.vi)]), [w]);
  return <><p class="w1 jp center" lang="ja">{w.w}</p><Quiz opts={o} right={w} show={(x) => x.vi} onPick={(r) => { hearIt(w.a); onPick(r); }} /></>;
}
