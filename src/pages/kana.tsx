// Bảng kana: học, viết, nghe và kiểm tra.
import { useMemo, useState } from "preact/hooks";
import { kana, kata2hira, type KanaCell } from "../lib/data";
import { db, save, useStore } from "../lib/store";
import { hearIt, Icon, others, Page, Quiz, shuffle, Sound } from "../ui";
import { Trace } from "../trace";

const au = (c: string) => kana.au[kata2hira(c)];
const cells = () => kana.rows.flatMap((r) => r.c);
const toKata = (s: string) => s.replace(/[ぁ-ゖ]/g, (c) => String.fromCharCode(c.charCodeAt(0) + 96));
const VOICED: [string, string[], string[]][] = [
  ["Thêm dấu ゛", [..."がぎぐげござじずぜぞだぢづでどばびぶべぼ"], "ga gi gu ge go za ji zu ze zo da ji zu de do ba bi bu be bo".split(" ")],
  ["Thêm dấu ゜", [..."ぱぴぷぺぽ"], "pa pi pu pe po".split(" ")],
  ["Âm ghép với ゃ ゅ ょ nhỏ", "きゃ きゅ きょ しゃ しゅ しょ ちゃ ちゅ ちょ にゃ にゅ にょ ひゃ ひゅ ひょ みゃ みゅ みょ りゃ りゅ りょ ぎゃ ぎゅ ぎょ じゃ じゅ じょ びゃ びゅ びょ ぴゃ ぴゅ ぴょ".split(" "), "kya kyu kyo sha shu sho cha chu cho nya nyu nyo hya hyu hyo mya myu myo rya ryu ryo gya gyu gyo ja ju jo bya byu byo pya pyu pyo".split(" ")],
];

export function KanaPage() {
  useStore();
  const [set, setSet] = useState(0), rows = kana.rows.slice(set * 10, set * 10 + 10);
  const n = rows.flatMap((r) => r.c).filter((c) => db.kana[c.c]).length, all = rows.flatMap((r) => r.c).length;
  return (
    <Page title="Bảng kana" parent="">
      <nav class="tabs"><button aria-current={set === 0 ? "step" : undefined} onClick={() => setSet(0)}>Hiragana</button><button aria-current={set === 1 ? "step" : undefined} onClick={() => setSet(1)}>Katakana</button></nav>
      <p class="note">{set ? "Katakana dùng cho từ mượn và tên nước ngoài." : "Hiragana dùng cho từ gốc Nhật và phần đuôi của câu."} Đã học {n}/{all} chữ. Bấm một hàng để bắt đầu.</p>
      <div class="krows">{rows.map((r, i) => <a class="card krow" href={`#hang-${set * 10 + i}`}><span lang="ja">{r.c.map((c) => <b class={db.kana[c.c] ? "on" : ""}>{c.c}<small>{c.r}</small></b>)}</span></a>)}</div>
      <div class="stack"><a class="btn wide" href="#kiem-tra-kana">Kiểm tra nghe kana{db.tests.kana !== undefined && ` (${db.tests.kana}%)`}</a><a class="btn soft wide" href="#cap-am">Tập nghe cặp âm dễ nhầm</a></div>
      {VOICED.map(([t, k, r]) => <><h2 class="sec">{t}</h2><div class="kgrid">{k.map((c, i) => <button onClick={() => hearIt(au(c))}><b lang="ja">{set ? toKata(c) : c}</b><small>{r[i]}</small></button>)}</div></>)}
      <section class="card"><h3>Hai nhịp hay bị bỏ sót</h3><p><b lang="ja">っ</b> nhỏ là một nhịp im lặng: <span lang="ja">きて</span> (hãy đến) khác <span lang="ja">きって</span> (con tem). Trường âm phải kéo đủ một nhịp: <span lang="ja">おばさん</span> (cô, bác) khác <span lang="ja">おばあさん</span> (bà).</p></section>
    </Page>
  );
}

export function KanaRow({ i }: { i: number }) {
  const row = kana.rows[i];
  const [n, setN] = useState(0), [quiz, setQuiz] = useState(false);
  if (!row) return <Page title="Không có hàng này" parent="kana">{null}</Page>;
  const c = row.c[n];
  const seen = () => { db.kana[c.c] ??= Date.now(); save(); };
  const next = () => { seen(); if (n + 1 < row.c.length) setN(n + 1); else setQuiz(true); scrollTo(0, 0); };
  if (quiz) return <KanaQuiz title={row.t} list={row.c} parent="kana" next={i + 1 < kana.rows.length ? i + 1 : undefined} />;
  return (
    <Page title={row.t} parent="kana" foot={<button class="btn wide" onClick={next}>{n + 1 < row.c.length ? <>Chữ tiếp: <span lang="ja">{row.c[n + 1].c}</span></> : "Kiểm tra hàng này"}</button>}>
      <div class="chips">{row.c.map((x, j) => <button lang="ja" class={"chip" + (j === n ? " on" : "")} onClick={() => setN(j)}>{x.c}</button>)}</div>
      <section class="card kj"><div class="kbox"><svg viewBox="0 0 109 109" aria-hidden="true"><path d="M54.5 2V107M2 54.5H107" /></svg><b lang="ja">{c.c}</b></div><div class="kinfo"><small>Đọc là</small><p class="khv">{c.r}</p><Sound a={au(c.c)} big /></div></section>
      <section class="card"><p class="mn"><b>Mẹo nhớ:</b> {c.m}</p></section>
      <section class="card"><Trace key={c.c} c={c.c} st={c.st} /></section>
    </Page>
  );
}

function KanaQuiz({ title, list, parent, next, test }: { title: string; list: KanaCell[]; parent: string; next?: number; test?: boolean }) {
  const [run, setRun] = useState(0), [i, setI] = useState(0), [ok, setOk] = useState(0), [bad, setBad] = useState<KanaCell[]>([]);
  const qs = useMemo(() => shuffle(list).slice(0, test ? 30 : 10), [list, run]);
  const q = qs[i];
  // を đọc giống お nên không để chung trong câu hỏi nghe
  const o = useMemo(() => (q ? shuffle([q, ...others(cells().filter((x) => x.r !== q.r && /[ァ-ヶ]/.test(x.c) === /[ァ-ヶ]/.test(q.c) && !(/[をヲおオ]/.test(x.c) && /[をヲおオ]/.test(q.c))), q, (x) => x.r)]) : []), [q]);
  const pct = Math.round((ok / qs.length) * 100);
  const pick = (r: boolean) => {
    const k = ok + (r ? 1 : 0);
    if (r) { setOk(k); if (test) { db.kana[q.c] ??= Date.now(); save(); } } else setBad([...bad, q]);
    if (test && i + 1 === qs.length) { db.tests.kana = Math.max(db.tests.kana ?? 0, Math.round((k / qs.length) * 100)); save(); }
    setTimeout(() => setI((j) => j + 1), r ? 500 : 1500);
  };
  return (
    <Page title={title} parent={parent}>
      {q ? <section class="card center" key={run + "-" + i}><p class="hint">Nghe rồi chọn chữ, câu {i + 1}/{qs.length}</p><Sound a={au(q.c)} big /><Auto c={q.c} /><Quiz jp opts={o} right={q} show={(x) => <span class="big2">{x.c}</span>} onPick={pick} /></section>
        : <section class="card done"><h2>Đúng {ok}/{qs.length}</h2><p>{pct >= 90 ? "Đạt mức 90%. Bạn nhận mặt chữ tốt rồi." : "Chưa tới 90%. Hãy xem lại các chữ sai rồi thử lần nữa."}</p>{bad.length > 0 && <p class="big2" lang="ja">{bad.map((b) => b.c).join(" ")}</p>}
          <div class="stack"><button class="btn soft wide" onClick={() => { setRun(run + 1); setI(0); setOk(0); setBad([]); }}>Làm lại</button>{next !== undefined && <a class="btn wide" href={"#hang-" + next}>Hàng tiếp: {kana.rows[next].t}</a>}{test && pct >= 90 && <a class="btn wide" href="#cap-5">Sang N5</a>}</div></section>}
    </Page>
  );
}
/** tự phát âm khi câu hỏi hiện ra */
function Auto({ c }: { c: string }) { useMemo(() => { hearIt(au(c)); }, [c]); return null; }
export const KanaTest = () => { const list = useMemo(cells, []); return <KanaQuiz title="Kiểm tra nghe kana" list={list} parent="kana" test />; };

/** nghe phân biệt cặp âm */
export function PairPage() {
  const [run, setRun] = useState(0), [i, setI] = useState(0), [ok, setOk] = useState(0), [hit, setHit] = useState(false);
  const qs = useMemo(() => shuffle(kana.pairs).map((p) => ({ p, w: Math.random() < 0.5 ? p.a : p.b })), [run]);
  const q = qs[i];
  return (
    <Page title="Cặp âm dễ nhầm" parent="phat-am" foot={hit && <button class="btn wide" onClick={() => { setI(i + 1); setHit(false); }}>{i + 1 < qs.length ? "Cặp tiếp" : "Xem kết quả"}</button>}>
      {q ? <section class="card center" key={run + "-" + i}><p class="hint">Nghe rồi chọn từ, cặp {i + 1}/{qs.length}</p><Sound a={q.w.a} big />
        <Quiz jp opts={[q.p.a, q.p.b]} right={q.w} show={(x) => <><b>{x.w}</b> <small lang="vi">{x.vi}</small></>} onPick={(r) => { setHit(true); if (r) setOk(ok + 1); }} />
        {hit && <><div class="tip good"><p>{q.p.n}</p></div><div class="two">{[q.p.a, q.p.b].map((w) => <button class="btn soft" onClick={() => hearIt(w.a)}><Icon n="sound" /> <span lang="ja">{w.w}</span></button>)}</div></>}</section>
        : <section class="card done"><h2>Đúng {ok}/{qs.length}</h2><p>Tai phân biệt được thì miệng mới sửa được. Hãy tập lại vài hôm liền.</p><button class="btn" onClick={() => { setRun(run + 1); setI(0); setOk(0); }}>Làm lại</button></section>}
    </Page>
  );
}
