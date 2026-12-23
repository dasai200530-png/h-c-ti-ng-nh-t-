// Ôn ngắt quãng và danh sách lỗi.
import { useEffect, useMemo, useState } from "preact/hooks";
import { kana, kanji, lessons, spell, words, type Spoken } from "../lib/data";
import { addCards, db, dayKey, due, fixErr, gap, LIGHT, preview, rate, Rating, save, useStore, type Rate } from "../lib/store";
import { Accent, go, hearIt, Icon, kid, openWord, Page, Sound, toast } from "../ui";
import { Cloze } from "./learn";

const NAMES: [Rate, string, string][] = [[Rating.Again, "Quên", "r1"], [Rating.Hard, "Khó", "r2"], [Rating.Good, "Nhớ", "r3"], [Rating.Easy, "Dễ", "r4"]];
/** thẻ còn dữ liệu trong app hay không */
const valid = (id: string) => (id.startsWith("k:") ? !!kanji[id.slice(2)] : id.startsWith("g:") ? !!lessons[id.slice(2)] : !!words[id]);

export function Review() {
  useStore();
  const [q, setQ] = useState<string[]>(() => { const d = due(); return mix(d.old, d.fresh).filter(valid); });
  const [n, setN] = useState(0), [open, setOpen] = useState(false), [undo, setUndo] = useState<{ f: () => void; id: string; q: string[] } | null>(null), [wrong, setWrong] = useState(false);
  const id = q[0], d = due();
  const refill = () => { const x = due(); setQ(mix(x.old, x.fresh).filter(valid)); setN(0); };
  const pv = useMemo(() => (id ? preview(id) : null), [id, n]);
  const give = (g: Rate) => {
    const f = rate(id, g), rest = q.slice(1);
    // thẻ quên hoặc còn mới sẽ quay lại ngay trong lượt này
    if (db.cards[id][0] - Date.now() < 20 * 6e4) rest.splice(Math.min(rest.length, 8), 0, id);
    setUndo({ f, id, q }); setQ(rest); setN(n + 1); setOpen(false); setWrong(false); scrollTo(0, 0);
  };
  const back = () => { if (!undo) return; undo.f(); setQ(undo.q); setUndo(null); setOpen(false); setWrong(false); };
  useEffect(() => {
    const k = (e: KeyboardEvent) => {
      if ((e.target as HTMLElement).closest?.("input,button,a,dialog,select") || e.ctrlKey || e.metaKey) return;
      if (!open && (e.key === " " || e.key === "Enter")) { e.preventDefault(); if (!id?.startsWith("g:")) setOpen(true); }
      else if (open && /^[1-4]$/.test(e.key)) give(+e.key as Rate);
    };
    addEventListener("keydown", k);
    return () => removeEventListener("keydown", k);
  });
  if (!id) return (
    <Page title="Ôn" right={undo && <button class="lnk" onClick={back}>Hoàn tác</button>}>
      <section class="card done"><Icon n="check" s={44} /><h2>{n ? `Xong ${n} lượt ôn` : "Hôm nay không còn thẻ"}</h2>
        <p>{db.queue.length ? `Còn ${db.queue.length} thẻ mới đang chờ. App chia mỗi ngày ${db.set.newPerDay} thẻ để bạn không bị dồn.` : Object.keys(db.cards).length ? "Khi có thẻ sắp quên, app sẽ đưa ra lại." : "Học xong một bài, từ và kanji của bài sẽ vào đây."}</p>
        <div class="stack">{db.queue.length > 0 && <button class="btn soft wide" onClick={() => { const more = db.queue.slice(0, 10).filter(valid); setQ(more); setN(0); }}>Học thêm {Math.min(10, db.queue.length)} thẻ mới</button>}<button class="btn wide" onClick={() => go("cap-5")}>Vào bài học</button></div></section>
    </Page>
  );
  const isG = id.startsWith("g:");
  return (
    <Page title="Ôn" right={<><span class="left">Còn {q.length} thẻ</span>{undo && <button class="lnk" onClick={back}>Hoàn tác</button>}</>}
      foot={open ? <div class="rates">{NAMES.map(([g, t, c]) => <button class={c} onClick={() => give(g)} disabled={isG && wrong && g > 2}><b>{t}</b><small>{gap(+pv![g] - Date.now())}</small></button>)}</div> : !isG && <button class="btn wide" onClick={() => setOpen(true)}>Xem đáp án</button>}>
      {n === 0 && d.total > 40 && db.light !== dayKey() && <section class="card light"><p><b>Dồn {d.total} thẻ rồi.</b> Quay lại nhẹ thôi: hôm nay chỉ ôn {LIGHT} thẻ, phần còn lại chia sang các ngày sau.</p><button class="btn soft" onClick={() => { db.light = dayKey(); save(); refill(); toast(`Hôm nay chỉ còn ${LIGHT} thẻ`); }}>Chỉ ôn {LIGHT} thẻ</button></section>}
      <section class="card flash" key={id + n}>
        {isG ? <G id={id} onPick={(ok) => { setOpen(true); setWrong(!ok); }} onSlip={() => { setOpen(false); setWrong(false); }} /> : id.startsWith("k:") ? <K c={id.slice(2)} open={open} /> : <W id={id} open={open} />}
      </section>
      <p class="note center">{open ? "Chọn theo đúng cảm giác của bạn, app sẽ tính ngày gặp lại." : isG ? "Chọn đáp án để điền vào chỗ trống." : "Nhớ thầm trong đầu trước rồi mới xem đáp án."}</p>
    </Page>
  );
}
function mix(old: string[], fresh: string[]): string[] {
  // rải thẻ mới vào giữa thẻ cũ
  const out = [...old], step = Math.max(2, Math.floor(old.length / (fresh.length + 1)) + 1);
  fresh.forEach((id, i) => out.splice(Math.min(out.length, (i + 1) * step - 1), 0, id));
  return out;
}
function G({ id, onPick, onSlip }: { id: string; onPick: (ok: boolean) => void; onSlip: () => void }) {
  const l = lessons[id.slice(2)], s = l.s[(db.cards[id]?.[3] ?? 0) % l.s.length];
  return <><p class="hint">Ngữ pháp <span lang="ja">{l.t}</span></p><Cloze s={s} id={id} m={l.m} e={l.e} onPick={onPick} onSlip={onSlip} /></>;
}
function K({ c, open }: { c: string; open: boolean }) {
  const k = kanji[c];
  return <><p class="hint">Âm Hán Việt và nghĩa của chữ này?</p><p class="huge center" lang="ja">{c}</p>{open && <div class="ans"><p class="khv center">{k.hv}</p><p class="mean center">{k.vi}</p><p class="center small" lang="ja">{[k.on, k.kun].filter(Boolean).join(" / ")}</p><p class="mn">{k.mn}</p>{k.wl.slice(0, 2).map((i) => <p class="ex"><button class="tok jp" lang="ja" onClick={() => openWord(undefined, i)}>{words[i].w}</button> <span>{words[i].vi}</span><Sound a={words[i].a} /></p>)}<a class="lnk" href={"#" + kid(c)}>Xem chữ và tập viết</a></div>}</>;
}
function W({ id, open }: { id: string; open: boolean }) {
  const w = words[id];
  useEffect(() => { if (open) hearIt(w.a); }, [open]);
  return <><p class="hint">Đọc thế nào, nghĩa là gì?</p><p class="w1 big3 jp center" lang="ja">{w.w}</p>{open && <div class="ans"><p class="row mid"><Accent m={spell(w)} h={w.h} ac={w.ac} /><Sound a={w.a} /></p>{w.hv && <p class="hv center">{w.hv}</p>}<p class="mean center">{w.vi}</p></div>}</>;
}

// ---------- lỗi của tôi ----------
/** tìm lại từ hoặc câu theo mã lỗi phát âm */
export function spoken(id: string): { x: Spoken; single: boolean } | null {
  if (words[id]) return { x: words[id], single: true };
  const m = id.match(/^s:(n\d-\d+):(\d)$/);
  if (m && lessons[m[1]]?.s[+m[2]]) return { x: lessons[m[1]].s[+m[2]], single: false };
  const p = kana.pitch.find((w) => "p:" + w.w === id) || kana.pairs.flatMap((q) => [q.a, q.b]).find((w) => "p:" + w.w === id);
  return p ? { x: p, single: true } : null;
}
export function Errors() {
  useStore();
  const [on, setOn] = useState("");
  const G = { g: "Ngữ pháp", p: "Phát âm", ai: "Khi nói với AI" };
  return (
    <Page title="Lỗi của tôi" parent="">
      {!db.errs.length && <p class="empty">Chưa có lỗi nào. Câu làm sai, chỗ đọc sai và câu AI sửa cho bạn sẽ được gom về đây.</p>}
      {(["g", "p", "ai"] as const).map((k) => { const E = db.errs.filter((e) => e.k === k); return E.length > 0 && <><h2 class="sec">{G[k]} ({E.length})</h2><ul class="card list">{E.map((e) => {
        const key = k + e.id, l = k === "g" ? lessons[e.id.slice(2)] : null;
        return <li class="erow"><p class="jp" lang="ja">{e.text}</p><p>{e.note}</p>{e.n > 1 && <small>Sai {e.n} lần</small>}
          {on === key && l && <Cloze s={l.s.find((s) => s.b.join("") === e.text) || l.s[0]} id={e.id} m={l.m} e={l.e} quiet onPick={(ok) => { if (!ok) return; toast("Đúng rồi, đã bỏ khỏi danh sách"); addCards([e.id]); setTimeout(() => fixErr("g", e.id), 1200); }} />}
          <div class="links">{k === "g" && l && on !== key && <button onClick={() => setOn(key)}>Làm lại</button>}{k === "p" && spoken(e.id) && <a href={"#phat-am-" + encodeURIComponent(e.id)}>Đọc lại</a>}<button onClick={() => fixErr(k, e.id)}>Đã nhớ, bỏ đi</button></div></li>;
      })}</ul></>; })}
    </Page>
  );
}
