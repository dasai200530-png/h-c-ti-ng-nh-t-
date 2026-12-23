// Trang phát âm: trọng âm, cặp âm, từ và câu.
import { useMemo, useState } from "preact/hooks";
import { kana, lessons, levels, spell, words, type Word } from "../lib/data";
import { db, useStore } from "../lib/store";
import { Accent, go, hearIt, Icon, Jp, NetTag, others, Page, Quiz, shuffle, Sound } from "../ui";
import { Speak } from "../speak";
import { nextLesson } from "./learn";
import { spoken } from "./review";

const learned = () => Object.keys(db.cards).concat(db.queue).filter((i) => words[i]);

export function PronPage() {
  useStore();
  // câu của các bài đã học gần nhất, chưa học bài nào thì lấy bài sắp tới
  const recent = Object.entries(db.done).sort((a, b) => b[1] - a[1]).map((x) => lessons[x[0]]).filter(Boolean).slice(0, 5);
  const L = recent.length ? recent : [nextLesson() ?? levels[0].lessons[0]];
  const S = L.flatMap((l) => l.s.map((s, i) => ({ s, id: `s:${l.id}:${i}` }))).slice(0, 5);
  const W = useMemo(() => { const w = learned(); return shuffle(w.length > 5 ? w : L[0].w).slice(0, 6).map((i) => words[i]); }, []);
  const bad = db.errs.filter((e) => e.k === "p" && spoken(e.id)).length;
  return (
    <Page title="Phát âm" right={<NetTag on={false} />}>
      <p class="note">App chấm ngay trên máy: đủ nhịp chưa, lên xuống giọng đúng chưa, âm có gần mẫu không. Bản thu không gửi đi đâu.</p>
      {bad > 0 && <a class="card line" href="#loi"><span><b>Còn {bad} chỗ đọc chưa đúng</b><small>Đọc lại trong Lỗi của tôi</small></span><Icon n="next" /></a>}
      <h2 class="sec">Nghe nhại câu</h2>
      <ul class="card list">{S.map(({ s, id }) => <li><a class="lrow" href={"#phat-am-" + encodeURIComponent(id)}><span><Jp t={s.t} tap={false} /><small>{s.vi}</small></span><Icon n="mic" /></a></li>)}</ul>
      <h2 class="sec">Đọc từ</h2>
      <ul class="card list">{W.map((w) => <li><a class="lrow" href={"#phat-am-" + w.id}><span><b lang="ja">{w.w}</b><small>{w.vi}</small></span><Accent m={spell(w)} h={w.h} ac={w.ac} /><Icon n="mic" /></a></li>)}</ul>
      <h2 class="sec">Luyện tai và trọng âm</h2>
      <a class="card line" href="#trong-am"><span><b>4 kiểu trọng âm</b><small>Nghe rồi đoán chỗ hạ giọng</small></span><Icon n="next" /></a>
      <a class="card line" href="#cap-am"><span><b>Cặp âm dễ nhầm</b><small>Trường âm, âm ngắt, つ và す, ざ và じゃ</small></span><Icon n="next" /></a>
      <p class="note">Cách chấm đã thử với giọng người Nhật và lỗi tạo bằng máy, chưa thử với giọng người Việt thật. Thấy vô lý, bạn bấm "Báo app chấm sai".</p>
    </Page>
  );
}

/** từ đồng âm khác trọng âm, nếu có */
function twin(w: Word): Word | null {
  const all = [...kana.pitch, ...Object.values(words)];
  return all.find((x) => x.k === w.k && x.w !== w.w && x.h && w.h && x.ac !== w.ac && !x.vi.includes("(cổ)")) || null;
}
export function PronOne({ id }: { id: string }) {
  const s = spoken(id);
  if (!s) return <Page title="Không tìm thấy" parent="phat-am">{null}</Page>;
  if (!s.single) {
    const [, l, i] = id.split(":"), q = lessons[l].s[+i];
    const n = +i + 1 < lessons[l].s.length ? `s:${l}:${+i + 1}` : null;
    return <Page title="Đọc câu" parent="phat-am" foot={n && <button class="btn soft wide" onClick={() => { location.replace("#phat-am-" + encodeURIComponent(n)); }}>Câu tiếp</button>}><Speak key={id} x={q} id={id} text={q.b.join("")} single={false}><section class="card center"><Jp t={q.t} cls="sent" /><p>{q.vi}</p></section></Speak></Page>;
  }
  const w = s.x as Word, t = twin(w);
  return (
    <Page title="Đọc từ" parent="phat-am">
      <Speak key={id} x={w} id={id} text={w.w} single><section class="card center"><p class="w1 big3 jp" lang="ja">{w.w}</p><p class="row mid"><Accent m={spell(w)} h={w.h} ac={w.ac} /></p><p>{w.vi}</p><p class="note">{w.hu ? "Giọng người Nhật thật" : "Giọng máy, cao thấp theo từ điển trọng âm"}</p></section></Speak>
      {t && <section class="card"><h3>Cùng cách đọc, khác lên xuống</h3><div class="pair">{[w, t].map((x) => <button onClick={() => hearIt(x.a)}><b lang="ja">{x.w}</b><Accent m={spell(x)} h={x.h} ac={x.ac} /><small>{x.vi}</small></button>)}</div></section>}
    </Page>
  );
}

const TYPES: [string, string, string][] = [
  ["Bằng", "Lên ở nhịp 2 rồi giữ cao, trợ từ theo sau vẫn cao", "0"],
  ["Cao đầu", "Cao ở nhịp 1, xuống ngay từ nhịp 2", "1"],
  ["Cao giữa", "Lên ở nhịp 2, hạ giọng trước khi hết từ", "2"],
  ["Cao cuối", "Đọc riêng giống kiểu bằng, nhưng trợ từ theo sau bị hạ xuống", "n"],
];
const typeOf = (w: Word) => (w.ac === 0 ? 0 : w.ac === 1 ? 1 : w.ac === w.m.length ? 3 : 2);
export function PitchPage() {
  const [run, setRun] = useState(0), [i, setI] = useState(0), [ok, setOk] = useState(0), [hit, setHit] = useState(false);
  const pool = useMemo(() => Object.values(words).filter((w) => w.hu && w.h && w.m.length >= 3 && w.m.length <= 5 && typeOf(w) !== 3), []);
  const qs = useMemo(() => [0, 1, 2].flatMap((t) => shuffle(pool.filter((w) => typeOf(w) === t)).slice(0, 4)).sort(() => Math.random() - 0.5), [run]);
  const q = qs[i], pick = (r: boolean) => { setHit(true); if (r) setOk(ok + 1); };
  // vẽ lại cùng từ với chỗ hạ giọng khác để chọn
  const shapes = useMemo(() => {
    if (!q) return [];
    const n = q.m.length, mk = (a: number): { ac: number; h: string } => ({ ac: a, h: q.m.map((_, j) => (a === 1 ? (j === 0 ? 1 : 0) : j > 0 && (a === 0 || j < a) ? 1 : 0)).join("") });
    const right = mk(q.ac!);
    return shuffle([right, ...others(Array.from({ length: n }, (_, a) => mk(a)), right, (x) => x.h, 2)]).map((x) => (x === right ? { ...x, r: true } : { ...x, r: false }));
  }, [q]);
  return (
    <Page title="Trọng âm" parent="phat-am" foot={hit && <button class="btn wide" onClick={() => { setI(i + 1); setHit(false); }}>{i + 1 < qs.length ? "Từ tiếp" : "Xem kết quả"}</button>}>
      {i === 0 && !hit && <><p class="note">Tiếng Nhật không có 6 thanh như tiếng Việt, chỉ có cao và thấp. Điều cần nhớ là chỗ hạ giọng.</p>
        <ul class="card list">{TYPES.map(([t, d], k) => { const w = kana.pitch.find((x) => typeOf(x) === k)!; return <li class="ptype"><span><b>{t}</b><small>{d}</small><span class="row"><span lang="ja">{w.w}</span> <Accent m={spell(w)} h={w.h} ac={w.ac} /></span></span><Sound a={w.a} /></li>; })}</ul>
        <h2 class="sec">Thử nghe</h2></>}
      {q ? <section class="card center" key={run + "-" + i}><p class="hint">Từ {i + 1}/{qs.length}: nghe rồi chọn đúng đường lên xuống</p><Sound a={q.a} big /><Quiz opts={shapes} right={shapes.find((x) => x.r)!} show={(x) => <Accent m={spell(q)} h={x.h} ac={x.ac} />} onPick={pick} />{hit && <p><span class="jp" lang="ja">{q.w}</span>: {q.vi}. Kiểu {TYPES[typeOf(q)][0].toLowerCase()}. <button class="lnk" onClick={() => go("phat-am-" + q.id)}>Tập đọc</button></p>}</section>
        : <section class="card done"><h2>Đúng {ok}/{qs.length}</h2><button class="btn" onClick={() => { setRun(run + 1); setI(0); setOk(0); }}>Làm lại</button></section>}
    </Page>
  );
}
