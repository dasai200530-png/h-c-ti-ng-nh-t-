// Dữ liệu bài học, do data/compose.py tạo ra.
export type Audio = [pack: string, off: number, len: number, v0: number];
/** [[chữ hoặc [chữ, cách đọc]...], id từ hoặc "=nghĩa"] */
export type Tok = [(string | [string, string])[], string?];

export interface Spoken { m: string[]; h?: string; p?: number[]; g: number[]; a: Audio }
export interface Word extends Spoken { id: string; w: string; k: string; vi: string; th?: string; ac?: number; hv?: string; hu?: 1 }
export interface Sent extends Spoken { t: Tok[]; vi: string; j?: string }
export interface Cloze extends Sent { b: [string, string, string]; o: string[] }
export interface Kanji { c: string; hv: string; vi: string; mn: string; pt: [string, string, string][]; on: string; kun: string; st: string[]; wl: string[]; ky?: string }
export interface Lesson { id: string; t: string; m: string; e: string; th: string; w: string[]; k: string[]; s: Cloze[] }
export interface Level { lv: number; lessons: Lesson[]; words: Record<string, Word>; kanji: Record<string, Kanji> }
export interface KanaCell { c: string; r: string; m: string; st: string[] }
export interface Pair { a: Word; b: Word; n: string }
export interface KanaData { rows: { t: string; c: KanaCell[] }[]; au: Record<string, Audio>; pairs: Pair[]; pitch: Word[] }
export interface Story { id: string; lv: number; t: string; vi: string; q: string; o: string[]; s: Sent[] }
export interface Scene { id: string; lv: number; t: string; role: string; goal: string; s: [Sent, Sent][] }
export interface Course { levels: { lv: number; lessons: number; words: number; kanji: number; sents: number }[]; packs: string[]; stories: number; scenes: number; human: number }

export let course: Course;
export let kana: KanaData;
export let stories: Story[];
export let scenes: Scene[];
export const levels: Level[] = [];
export const words: Record<string, Word> = {};
export const kanji: Record<string, Kanji & { lv: number }> = {};
export const lessons: Record<string, Lesson & { lv: number }> = {};

async function json<T>(f: string): Promise<T> {
  const r = await fetch(new URL(`data/${f}.json`, document.baseURI));
  if (!r.ok) throw new Error(`Không tải được dữ liệu ${f} (${r.status})`);
  return r.json();
}

export async function loadAll() {
  course = await json<Course>("course");
  const [k, st, sc, ...lv] = await Promise.all([json<KanaData>("kana"), json<Story[]>("stories"), json<Scene[]>("scenes"), ...course.levels.map((l) => json<Level>(`n${l.lv}`))]);
  kana = k;
  stories = st;
  scenes = sc;
  levels.length = 0;
  for (const l of lv as Level[]) {
    levels.push(l);
    Object.assign(words, l.words);
    for (const c in l.kanji) kanji[c] = { ...l.kanji[c], lv: l.lv };
    for (const x of l.lessons) lessons[x.id] = { ...x, lv: l.lv };
  }
}

export const isKanji = (c: string) => /[一-鿿]/.test(c);
export const kata2hira = (s: string) => s.replace(/[ァ-ヶ]/g, (c) => String.fromCharCode(c.charCodeAt(0) - 96));

/** bỏ dấu để tìm tiếng Việt không cần gõ dấu */
export const plain = (s: string) => s.normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/đ/g, "d").replace(/Đ/g, "D").toLowerCase();

const cutMora = (s: string) => s.match(/.[ゃゅょぁぃぅぇぉャュョァィゥェォ]?/gu) || [];
/** các nhịp viết đúng chính tả (せい thay vì せー) để hiện cho người học; bộ chấm vẫn dùng `m` */
export function spell(x: Spoken): string[] {
  const k = "k" in x ? (x as Word).k : "t" in x ? (x as Sent).t.map((t) => t[0].map((r) => (typeof r === "string" ? r : r[1])).join("")).join("") : "";
  const s = cutMora(k.replace(/[^ぁ-ゖァ-ヺー]/g, ""));
  return s.length === x.m.length ? s : x.m;
}

/** vài từ hoặc câu khác nằm cùng gói âm thanh, để bộ chấm so xem có đọc nhầm không */
export function mates(x: Spoken, n: number): Spoken[] {
  const all: Spoken[] = [...Object.values(words), ...Object.values(lessons).flatMap((l) => l.s), ...stories.flatMap((s) => s.s), ...scenes.flatMap((s) => s.s.flat()), ...kana.pitch, ...kana.pairs.flatMap((p) => [p.a, p.b])];
  const me = x.m.join(""), seen = new Set([me]);
  const same = all.filter((y) => { const k = y.m.join(""); return y.a[0] === x.a[0] && !seen.has(k) && seen.add(k); });
  // ưu tiên những mẫu dài gần bằng
  return same.sort((a, b) => Math.abs(a.m.length - x.m.length) - Math.abs(b.m.length - x.m.length)).slice(0, n);
}

export interface Hits { words: Word[]; kanji: Kanji[]; lessons: Lesson[] }
export function search(q0: string, max = 30): Hits {
  const q = q0.trim();
  if (!q) return { words: [], kanji: [], lessons: [] };
  const jp = /[぀-ヿ一-鿿]/.test(q);
  const h = kata2hira(q), p = plain(q);
  // từ khớp cả chữ đứng trước từ chỉ chứa
  const rank = (s: string) => {
    const x = plain(s);
    if (x === p) return 0;
    if (x.split(/[,;()\s]+/).join(" ").startsWith(p + " ")) return 1;
    if ((" " + x.replace(/[,;()]/g, " ") + " ").includes(" " + p + " ")) return 2;
    return p.length > 2 && x.includes(p) ? 3 : 9;
  };
  const W: [number, Word][] = [];
  for (const id in words) {
    const w = words[id];
    let r = 9;
    if (jp) {
      const k = kata2hira(w.k), x = kata2hira(w.w);
      r = x === h || k === h ? 0 : x.startsWith(h) || k.startsWith(h) ? 1 : x.includes(h) ? 2 : 9;
    } else r = Math.min(rank(w.vi), w.hv ? rank(w.hv) + 0.5 : 9);
    if (r < 9) W.push([r, w]);
  }
  const K: [number, Kanji][] = [];
  for (const c in kanji) {
    const k = kanji[c];
    const r = jp ? (q.includes(c) ? 0 : 9) : Math.min(rank(k.hv), rank(k.vi) + 0.5);
    if (r < 3) K.push([r, k]);
  }
  const L = Object.values(lessons).filter((l) => (jp ? kata2hira(l.t).includes(h) : p.length > 1 && plain(l.m).includes(p)));
  const top = <T,>(a: [number, T][], n: number) => a.sort((x, y) => x[0] - y[0]).slice(0, n).map((x) => x[1]);
  return { words: top(W, max), kanji: top(K, 8), lessons: L.slice(0, 6) };
}
