// Các mảnh giao diện dùng chung.
import type { ComponentChildren } from "preact";
import { useEffect, useRef, useState } from "preact/hooks";
import { play } from "./lib/audio";
import { firm, has, addCards, db, useStore } from "./lib/store";
import { isKanji, kanji, spell, words, type Audio, type Kanji, type Tok, type Word } from "./lib/data";

const P: Record<string, string> = {
  home: "M4 11l8-7 8 7v9h-5v-6H9v6H4z",
  cards: "M4 7h12v13H4zM8 7V4h12v13h-4",
  book: "M4 5c3-1 6-1 8 1 2-2 5-2 8-1v14c-3-1-6-1-8 1-2-2-5-2-8-1zM12 6v14",
  chat: "M4 5h16v11H10l-4 4v-4H4z",
  mic: "M9 4a3 3 0 016 0v7a3 3 0 01-6 0zM5 11a7 7 0 0014 0M12 18v3",
  sound: "M4 9v6h4l5 4V5L8 9zM16 9a4 4 0 010 6M18.5 6.5a8 8 0 010 11",
  back: "M15 5l-7 7 7 7",
  next: "M9 5l7 7-7 7",
  gear: "M12 9a3 3 0 100 6 3 3 0 000-6zM12 3v3M12 18v3M3 12h3M18 12h3M5.6 5.6l2.1 2.1M16.3 16.3l2.1 2.1M18.4 5.6l-2.1 2.1M7.7 16.3l-2.1 2.1",
  find: "M11 5a6 6 0 100 12 6 6 0 000-12zM15.5 15.5L20 20",
  check: "M5 12l5 5 9-10",
  x: "M6 6l12 12M18 6L6 18",
  stop: "M7 7h10v10H7z",
  net: "M3 9a13 13 0 0118 0M6 13a8 8 0 0112 0M9 17a4 4 0 016 0",
};
export const Icon = ({ n, s = 22 }: { n: string; s?: number }) => (
  <svg class="ic" width={s} height={s} viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d={P[n]} /></svg>
);

export const go = (h: string) => { location.hash = h; };
/** quay lại trang trước trong app, nếu mở thẳng thì về trang cha */
export const back = (parent = "") => { if (history.state?.n > 0) history.back(); else location.replace("#" + parent); };

export function Page({ title, parent, right, children, foot }: { title: ComponentChildren; parent?: string; right?: ComponentChildren; children: ComponentChildren; foot?: ComponentChildren }) {
  return (
    <>
      <header class="top">
        {parent !== undefined && <button class="icb" aria-label="Quay lại" onClick={() => back(parent)}><Icon n="back" /></button>}
        <h1>{title}</h1>
        {right}
      </header>
      <main id="main">{children}</main>
      {foot && <div class="foot">{foot}</div>}
    </>
  );
}

export const hush = () => toastFn("");
let toastFn: (s: string) => void = () => {};
export const toast = (s: string) => toastFn(s);
export function Toast() {
  const [t, set] = useState("");
  const timer = useRef(0);
  toastFn = (s) => { set(s); clearTimeout(timer.current); timer.current = window.setTimeout(() => set(""), 3500); };
  return <div class="toast" role="status">{t && <span>{t}</span>}</div>;
}

export const hearIt = (a: Audio, rate?: number) => play(a, rate).catch((e) => toast(navigator.onLine ? e?.message || "Không phát được âm thanh" : "Phần âm thanh này chưa tải về máy. Hãy nối mạng để nghe."));
export function Sound({ a, big, label = "Nghe" }: { a: Audio; big?: boolean; label?: string }) {
  return <button class={"snd" + (big ? " big" : "")} aria-label={label} onClick={(e) => { e.stopPropagation(); hearIt(a); }}><Icon n="sound" s={big ? 26 : 20} />{big && <span>{label}</span>}</button>;
}

/** ẩn furigana của từ đã nhớ chắc khi người dùng chọn chế độ tự tắt dần */
function showKana(ref?: string) {
  const f = db.set.furi;
  return f === "all" || (f === "auto" && !(ref && firm(ref)));
}
export function Part({ rb, kana }: { rb: Tok[0]; kana: boolean }) {
  return <>{rb.map((x) => (typeof x === "string" ? x : kana ? <ruby>{x[0]}<rt>{x[1]}</rt></ruby> : x[0]))}</>;
}
/** câu tiếng Nhật; chạm vào từ để xem nghĩa */
export function Jp({ t, cls = "", tap = true, kana }: { t: Tok[]; cls?: string; tap?: boolean; kana?: boolean }) {
  useStore();
  return (
    <span class={"jp " + cls} lang="ja">
      {t.map(([rb, ref]) => {
        const p = <Part rb={rb} kana={kana ?? showKana(ref)} />;
        return tap && ref ? <button class="tok" onClick={(e) => { e.stopPropagation(); openWord(rb, ref); }}>{p}</button> : p;
      })}
    </span>
  );
}
const surface = (rb: Tok[0]) => rb.map((x) => (typeof x === "string" ? x : x[0])).join("");
export const flat = (t: Tok[]) => t.map((x) => surface(x[0])).join("");

/** câu có chỗ trống */
export function Blank({ t, b, fill, state }: { t: Tok[]; b: [string, string, string]; fill?: string; state?: "ok" | "bad" }) {
  const from = b[0].length, to = from + b[1].length;
  let at = 0, put = false;
  const gap = () => { if (put) return null; put = true; return <span class={"gap " + (state || "")}>{fill || "　　"}</span>; };
  return (
    <span class="jp" lang="ja">
      {t.map((k) => {
        const s = surface(k[0]), i = at, j = (at += s.length);
        if (j <= from || i >= to) return <>{i >= to && gap()}<Jp t={[k]} cls="in" /></>;
        // từ nằm vắt qua mép chỗ trống thì cắt chữ
        return <>{i < from && s.slice(0, from - i)}{gap()}{j > to && s.slice(to - i)}</>;
      })}
      {!put && gap()}
    </span>
  );
}

/** cách đọc có vạch trọng âm: vạch trên là cao, móc xuống là chỗ hạ giọng */
export function Accent({ m, h, ac }: { m: string[]; h?: string; ac?: number }) {
  if (!h) return <span class="acc" lang="ja">{m.join("")}</span>;
  return (
    <span class="acc" lang="ja" aria-label={m.join("")}>
      {m.map((k, i) => <i class={(h[i] === "1" ? "hi" : "") + (h[i] === "1" && (h[i + 1] === "0" || (i === m.length - 1 && ac === m.length)) ? " dn" : "")}>{k}</i>)}
    </span>
  );
}

// ---------- bảng nghĩa của từ ----------
type Open = { rb?: Tok[0]; ref: string } | null;
let setSheet: (o: Open) => void = () => {};
export const openWord = (rb: Tok[0] | undefined, ref: string) => setSheet({ rb, ref });
export const closeWord = () => setSheet(null);

export function AddBtn({ id, cls = "btn soft" }: { id: string; cls?: string }) {
  useStore();
  const on = has(id);
  return <button class={cls} disabled={on} onClick={() => { addCards([id]); toast("Đã thêm vào thẻ ôn"); }}>{on ? "Đã có trong thẻ ôn" : "Thêm vào thẻ ôn"}</button>;
}
const readOf = (rb: Tok[0]) => rb.map((x) => (typeof x === "string" ? x : x[1])).join("");

export function Sheet() {
  const [o, set] = useState<Open>(null);
  const box = useRef<HTMLDialogElement>(null);
  setSheet = set;
  useEffect(() => { const d = box.current; if (o && d && !d.open) d.showModal(); if (!o && d?.open) d.close(); }, [o]);
  const w: Word | undefined = o ? words[o.ref] : undefined;
  return (
    <dialog ref={box} class="sheet" onClose={() => set(null)} onClick={(e) => { if (e.target === box.current) set(null); }} aria-label="Nghĩa của từ">
      {o && (
        <div>
          <button class="icb shut" aria-label="Đóng" onClick={() => set(null)}><Icon n="x" /></button>
          {w ? (
            <>
              <p class="w1 jp" lang="ja">{w.w}</p>
              <p class="row"><Accent m={spell(w)} h={w.h} ac={w.ac} /><Sound a={w.a} /></p>
              {w.hv && <p class="hv">{w.hv}</p>}
              <p class="mean">{w.vi}</p>
              {[...w.w].some((c) => kanji[c]) && <div class="chips">{[...new Set(w.w)].filter((c) => kanji[c]).map((c) => <a class="chip" href={"#" + kid(c)} onClick={() => set(null)}><b lang="ja">{c}</b> {kanji[c].hv}</a>)}</div>}
              {!w.h && <p class="note">Chưa có nguồn đáng tin cho trọng âm của từ này nên app để trống.</p>}
              <div class="two"><AddBtn id={w.id} /><button class="btn" onClick={() => { set(null); go("phat-am-" + w.id); }}>Tập đọc</button></div>
            </>
          ) : (
            <>
              <p class="w1 jp" lang="ja">{o.rb && surface(o.rb)}</p>
              {o.rb && readOf(o.rb) !== surface(o.rb) && <p class="acc" lang="ja">{readOf(o.rb)}</p>}
              <p class="mean">{o.ref.slice(1)}</p>
            </>
          )}
        </div>
      )}
    </dialog>
  );
}
export const kid = (c: string) => "chu-" + c.codePointAt(0)!.toString(16);

export function WordRow({ w, extra }: { w: Word; extra?: ComponentChildren }) {
  return (
    <li class="wrow">
      <button class="wmain" onClick={() => openWord(undefined, w.id)}>
        <span class="jp" lang="ja">{w.w}</span>
        <span class="wsub"><Accent m={spell(w)} h={w.h} ac={w.ac} />{w.hv && <em>{w.hv}</em>}</span>
        <span class="wvi">{w.vi}</span>
      </button>
      {extra}
      <Sound a={w.a} />
    </li>
  );
}

export const Bar = ({ v, label }: { v: number; label: string }) => <div class="bar" role="progressbar" aria-label={label} aria-valuenow={Math.round(v * 100)} aria-valuemin={0} aria-valuemax={100}><i style={{ width: `${Math.min(100, v * 100)}%` }} /></div>;

export function shuffle<T>(a: T[]): T[] {
  const b = [...a];
  for (let i = b.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [b[i], b[j]] = [b[j], b[i]]; }
  return b;
}
/** chọn vài đáp án sai khác chữ với đáp án đúng */
export function others<T>(pool: T[], right: T, key: (x: T) => string, n = 3): T[] {
  const seen = new Set([key(right)]), out: T[] = [];
  for (const x of shuffle(pool)) if (!seen.has(key(x))) { seen.add(key(x)); out.push(x); if (out.length === n) break; }
  return out;
}

export function Quiz<T>({ opts, right, show, onPick, jp }: { opts: T[]; right: T; show: (x: T) => ComponentChildren; onPick: (ok: boolean, x: T) => void; jp?: boolean }) {
  const [p, set] = useState<T | null>(null);
  return (
    <div class="opts">
      {opts.map((x) => (
        <button lang={jp ? "ja" : undefined} class={"opt" + (jp ? " jp" : "") + (p !== null ? (x === right ? " ok" : x === p ? " bad" : "") : "")} disabled={p !== null} onClick={() => { set(x); onPick(x === right, x); }}>
          {show(x)}
        </button>
      ))}
    </div>
  );
}
export const NetTag = ({ on = true }: { on?: boolean }) => <span class={"tag " + (on ? "net" : "off")}>{on ? "Cần mạng" : "Chạy khi mất mạng"}</span>;
export const kanjiIn = (s: string): Kanji[] => [...new Set(s)].filter((c) => isKanji(c) && kanji[c]).map((c) => kanji[c]);
