// Tiến độ học, lưu ngay trên máy người dùng. Không gửi đi đâu.
import { useEffect, useReducer } from "preact/hooks";
import { createEmptyCard, fsrs, Rating, State, type Card, type Grade } from "ts-fsrs";

/** [đến hạn, độ bền, độ khó, số lần ôn, số lần quên, trạng thái, lần ôn cuối, bước học, khoảng cách] */
export type Packed = [number, number, number, number, number, number, number, number, number];
export interface Day { rev: number; neu: number; les: number; spk: number; talk: number }
export interface Err { k: "g" | "p" | "ai"; id: string; text: string; note: string; at: number; n: number }
export interface Settings { newPerDay: number; furi: "all" | "auto" | "off"; rate: number; worker: string }
interface Data {
  v: 1;
  age: boolean;
  set: Settings;
  done: Record<string, number>;
  cards: Record<string, Packed>;
  queue: string[];
  days: Record<string, Day>;
  errs: Err[];
  reports: { id: string; score: number; bad: string; at: number }[];
  tests: Record<string, number>;
  kana: Record<string, number>;
  trace: Record<string, number>;
  light: string;
}

const KEY = "hoc-tieng-nhat";
const blank = (): Data => ({
  v: 1, age: false, set: { newPerDay: 15, furi: "all", rate: 1, worker: "" },
  done: {}, cards: {}, queue: [], days: {}, errs: [], reports: [], tests: {}, kana: {}, trace: {}, light: "",
});

const obj = (x: unknown): x is Record<string, unknown> => !!x && typeof x === "object" && !Array.isArray(x);
/** nhận dữ liệu cũ hoặc tệp sao lưu, bỏ phần hỏng */
export function parse(s: string): Data | null {
  let x: unknown;
  try { x = JSON.parse(s); } catch { return null; }
  if (!obj(x) || x.v !== 1 || !obj(x.cards)) return null;
  const b = blank(), d = x as unknown as Data;
  const cards: Data["cards"] = {};
  for (const [id, c] of Object.entries(d.cards)) if (Array.isArray(c) && c.length === 9 && c.every((n) => typeof n === "number" && Number.isFinite(n))) cards[id] = c;
  const rec = <T,>(v: Record<string, T>) => (obj(v) ? v : {}) as Record<string, T>;
  const arr = <T,>(v: T[]) => (Array.isArray(v) ? v : []);
  const s0 = obj(d.set) ? d.set : b.set;
  return {
    ...b, age: d.age === true, cards,
    set: {
      newPerDay: Number.isFinite(s0.newPerDay) ? Math.min(100, Math.max(0, Math.round(s0.newPerDay))) : 15,
      furi: ["all", "auto", "off"].includes(s0.furi) ? s0.furi : "all",
      rate: [0.6, 0.8, 1].includes(s0.rate) ? s0.rate : 1,
      worker: typeof s0.worker === "string" && /^https:\/\//.test(s0.worker) ? s0.worker : "",
    },
    done: rec(d.done), queue: arr(d.queue).filter((q) => typeof q === "string"), days: rec(d.days), errs: arr(d.errs), reports: arr(d.reports),
    tests: rec(d.tests), kana: rec(d.kana), trace: rec(d.trace), light: typeof d.light === "string" ? d.light : "",
  };
}

let saved: string | null = null;
export let broken = false;
try { saved = localStorage.getItem(KEY); } catch { broken = true; }
export let db: Data = (saved && parse(saved)) || blank();
// giữ lại bản không đọc được, phòng khi cần cứu
if (saved && !parse(saved)) try { localStorage.setItem(KEY + "-hong", saved); } catch { /* hết chỗ */ }

const subs = new Set<() => void>();
export function save() {
  try { localStorage.setItem(KEY, JSON.stringify(db)); broken = false; } catch { broken = true; }
  subs.forEach((f) => f());
}
export function useStore() {
  const [, tick] = useReducer((x: number) => x + 1, 0);
  useEffect(() => { const f = () => tick(0); subs.add(f); return () => { subs.delete(f); }; }, []);
  return db;
}
// mở app ở hai thẻ trình duyệt: lấy bản mới nhất, không ghi đè nhau
globalThis.addEventListener?.("storage", (e) => {
  if ((e as StorageEvent).key !== KEY) return;
  const d = parse((e as StorageEvent).newValue || "");
  if (d) { db = d; subs.forEach((f) => f()); }
});

export const exportData = () => JSON.stringify(db);
export function importData(s: string): boolean {
  const d = parse(s);
  if (!d) return false;
  db = { ...d, age: db.age };
  save();
  return true;
}
export function reset() { db = { ...blank(), age: db.age }; save(); }

// ---------- ngày học ----------
export const dayKey = (d = new Date()) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
const noDay: Day = { rev: 0, neu: 0, les: 0, spk: 0, talk: 0 };
export const today = (): Day => ({ ...noDay, ...db.days[dayKey()] });
export function count(k: keyof Day, n = 1) { const t = today(); t[k] = Math.max(0, t[k] + n); db.days[dayKey()] = t; save(); }
export function streak(now = new Date()): number {
  const d = new Date(now.getFullYear(), now.getMonth(), now.getDate(), 12);
  // chưa học hôm nay thì chuỗi vẫn còn, tính từ hôm qua
  if (!db.days[dayKey(d)]) d.setDate(d.getDate() - 1);
  let n = 0;
  while (db.days[dayKey(d)]) { n++; d.setDate(d.getDate() - 1); }
  return n;
}

// ---------- thẻ ôn (FSRS) ----------
const F = fsrs({ request_retention: 0.9, enable_fuzz: true, maximum_interval: 365 });
export const unpack = (p: Packed): Card => ({ due: new Date(p[0]), stability: p[1], difficulty: p[2], reps: p[3], lapses: p[4], state: p[5], last_review: p[6] ? new Date(p[6]) : undefined, learning_steps: p[7], scheduled_days: p[8], elapsed_days: 0 });
const pack = (c: Card): Packed => [+c.due, +c.stability.toFixed(3), +c.difficulty.toFixed(3), c.reps, c.lapses, c.state, c.last_review ? +c.last_review : 0, c.learning_steps ?? 0, c.scheduled_days];
export { Rating };
export type Rate = Grade;

export const has = (id: string) => id in db.cards || db.queue.includes(id);
/** thêm thẻ mới vào hàng chờ; mỗi ngày chỉ lấy ra đúng số thẻ người dùng chọn */
export function addCards(ids: string[]) {
  const q = new Set(db.queue);
  for (const id of ids) if (!(id in db.cards)) q.add(id);
  db.queue = [...q];
  save();
}
export function dropCard(id: string) { delete db.cards[id]; db.queue = db.queue.filter((x) => x !== id); save(); }
/** đã biết từ trước: vẫn gặp lại sau vài tuần để chắc là còn nhớ */
export function markKnown(id: string, now = Date.now()) {
  if (id in db.cards) return;
  const days = 14 + Math.floor(Math.random() * 14);
  db.cards[id] = [now + days * 864e5, 21, 5, 1, 0, State.Review, now, 0, days];
  db.queue = db.queue.filter((x) => x !== id);
  save();
}
export function preview(id: string, now = new Date()): Record<Rate, Date> {
  const c = db.cards[id] ? unpack(db.cards[id]) : createEmptyCard(now);
  const r = F.repeat(c, now);
  return { 1: r[1].card.due, 2: r[2].card.due, 3: r[3].card.due, 4: r[4].card.due } as Record<Rate, Date>;
}
/** chấm thẻ, trả về hàm hoàn tác */
export function rate(id: string, g: Rate, now = new Date()): () => void {
  const old = db.cards[id], fresh = !old, queue = db.queue;
  db.cards[id] = pack(F.next(old ? unpack(old) : createEmptyCard(now), now, g).card);
  db.queue = db.queue.filter((x) => x !== id);
  count(fresh ? "neu" : "rev");
  return () => {
    if (old) db.cards[id] = old; else delete db.cards[id];
    db.queue = queue;
    count(fresh ? "neu" : "rev", -1);
  };
}
export const recall = (id: string, now = new Date()) => (db.cards[id] ? F.get_retrievability(unpack(db.cards[id]), now, false) : 0);

export const LIGHT = 20;
/** thẻ đến hạn, và thẻ mới còn được lấy trong hôm nay */
export function due(now = Date.now()): { old: string[]; fresh: string[]; total: number } {
  const ids = Object.keys(db.cards).filter((id) => db.cards[id][0] <= now);
  // thẻ còn dễ cứu nhất làm trước
  const r = new Map(ids.map((id) => [id, recall(id, new Date(now))]));
  ids.sort((a, b) => r.get(b)! - r.get(a)!);
  const light = db.light === dayKey(new Date(now));
  return {
    old: light ? ids.slice(0, Math.max(0, LIGHT - today().rev)) : ids,
    fresh: light ? [] : db.queue.slice(0, Math.max(0, db.set.newPerDay - today().neu)),
    total: ids.length,
  };
}
/** đã nhớ chắc: độ bền từ 21 ngày */
export const firm = (id: string) => (db.cards[id]?.[1] ?? 0) >= 21;

// ---------- lỗi của tôi ----------
export function addErr(e: Omit<Err, "at" | "n">) {
  const o = db.errs.find((x) => x.k === e.k && x.id === e.id);
  if (o) Object.assign(o, e, { at: Date.now(), n: o.n + 1 });
  else db.errs.unshift({ ...e, at: Date.now(), n: 1 });
  db.errs.length = Math.min(db.errs.length, 200);
  save();
}
export function fixErr(k: Err["k"], id: string) { db.errs = db.errs.filter((e) => !(e.k === k && e.id === id)); save(); }

export function gap(ms: number): string {
  const m = ms / 6e4;
  if (m < 1) return "dưới 1 phút";
  if (m < 60) return `${Math.round(m)} phút`;
  if (m < 60 * 24) return `${Math.round(m / 60)} giờ`;
  const d = Math.round(m / 1440);
  return d < 60 ? `${d} ngày` : `${Math.round(d / 30)} tháng`;
}
