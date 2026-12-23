// Phát âm thanh mẫu, thu giọng người học và tải sẵn âm thanh để dùng khi mất mạng.
import { course, mates, type Audio, type Spoken } from "./data";
import { assess, features, settle, SR, unlike, voices, type Feat, type Result } from "./pron";
import { inClaude } from "./ai";
import { db } from "./store";

const KHO = "audio-v1"; // sw.js đọc cùng kho này
const store = async () => { try { return "caches" in globalThis ? await caches.open(KHO) : null; } catch { return null; } };
// tên gói có mã băm của nội dung nên không bao giờ dùng nhầm âm thanh cũ
const url = (p: string) => new URL(`a/${p}.mp3`, document.baseURI).href;

const mem = new Map<string, Promise<ArrayBuffer>>();
function pack(p: string): Promise<ArrayBuffer> {
  let b = mem.get(p);
  if (!b) {
    b = (async () => {
      const c = await store(), hit = await c?.match(url(p));
      if (hit) return hit.arrayBuffer();
      const r = await fetch(url(p));
      if (!r.ok) throw new Error("Không tải được âm thanh");
      if (c) await c.put(url(p), r.clone()).catch(() => {});
      return r.arrayBuffer();
    })();
    b.catch(() => mem.delete(p));
    mem.set(p, b);
    if (mem.size > 12) mem.delete(mem.keys().next().value!);
  }
  return b;
}
const cut = async ([p, off, len]: Audio) => (await pack(p)).slice(off, off + len);

let el: HTMLAudioElement | null = null, src = "", stopNow: (() => void) | null = null;
/** phát một câu; xong hoặc bị ngắt thì trả về */
export async function play(a: Audio, rate = db.set.rate): Promise<void> {
  stopPlay();
  let live = true;
  const mine = () => { live = false; };
  stopNow = mine;
  const b = await cut(a);
  if (!live) return;
  await playBlob(new Blob([b], { type: "audio/mpeg" }), rate);
}
export function playBlob(b: Blob, rate = 1): Promise<void> {
  stopPlay();
  el ??= document.createElement("audio");
  const e = el;
  if (src) URL.revokeObjectURL(src);
  e.src = src = URL.createObjectURL(b);
  e.defaultPlaybackRate = e.playbackRate = rate;
  return new Promise((ok, bad) => {
    const end = () => { e.onended = e.onerror = null; stopNow = null; ok(); };
    stopNow = () => { e.pause(); end(); };
    e.onended = end;
    e.onerror = () => { end(); bad(new Error("Máy không phát được âm thanh này")); };
    e.play().catch((x) => { end(); if (x?.name !== "AbortError") bad(x); });
  });
}
export function stopPlay() { stopNow?.(); stopNow = null; }

// ---------- giọng của máy, dùng cho câu AI vừa nghĩ ra ----------
export function jaVoice(): SpeechSynthesisVoice | null {
  try { return speechSynthesis.getVoices().find((v) => v.lang.replace("_", "-").startsWith("ja")) || null; } catch { return null; }
}
export function say(text: string) {
  const v = jaVoice();
  if (!v) return false;
  stopPlay();
  speechSynthesis.cancel();
  const u = new SpeechSynthesisUtterance(text);
  u.voice = v; u.lang = v.lang; u.rate = 0.9 * db.set.rate;
  speechSynthesis.speak(u);
  return true;
}

// ---------- thu âm ----------
export interface Rec { stop(): void; cancel(): void; done: Promise<Blob | null> }
/** thu tới khi người nói im lặng khoảng 1 giây, hoặc bấm dừng, hoặc quá `max` giây */
export async function record(max: number, level: (v: number) => void, auto = true): Promise<Rec> {
  if (!navigator.mediaDevices?.getUserMedia || !globalThis.MediaRecorder) throw new DOMException("no mic", "NotSupportedError");
  stopPlay();
  const s = await navigator.mediaDevices.getUserMedia({ audio: { channelCount: 1, echoCancellation: false, noiseSuppression: false, autoGainControl: true } });
  const ctx = new AudioContext(), an = ctx.createAnalyser();
  an.fftSize = 1024;
  ctx.createMediaStreamSource(s).connect(an);
  const mr = new MediaRecorder(s), parts: Blob[] = [];
  mr.ondataavailable = (e) => { if (e.data.size) parts.push(e.data); };
  let keep = true, spoke = 0, quiet = 0;
  const buf = new Float32Array(an.fftSize), t0 = performance.now();
  let floor = 1;
  const stop = () => { if (mr.state !== "inactive") mr.stop(); };
  const timer = setInterval(() => {
    an.getFloatTimeDomainData(buf);
    const r = Math.sqrt(buf.reduce((a, v) => a + v * v, 0) / buf.length), t = performance.now();
    level(Math.min(1, r * 8));
    floor = Math.min(floor * 1.01, Math.max(r, 0.001));
    if (r > Math.max(0.012, floor * 4)) { spoke++; quiet = t; }
    if (t - t0 > max * 1000 || (auto && spoke > 3 && t - quiet > 1100)) stop();
  }, 50);
  const done = new Promise<Blob | null>((ok) => {
    const end = () => {
      clearInterval(timer);
      s.getTracks().forEach((x) => x.stop());
      ctx.close().catch(() => {});
      ok(keep && parts.length ? new Blob(parts, { type: mr.mimeType }) : null);
    };
    mr.onstop = end;
    mr.onerror = () => { keep = false; end(); };
  });
  mr.start();
  return { stop, cancel() { keep = false; stop(); }, done };
}
export function micError(e: unknown): string {
  const n = (e as DOMException)?.name;
  if (n === "NotAllowedError" && inClaude()) return "Chưa dùng được micro. Nếu vừa bấm cho phép, hãy thử lại sau khi trang mở lại. Trong app Claude trên điện thoại hoặc máy tính thì micro không chạy, hãy mở trang này bằng Chrome hoặc Edge.";
  if (n === "NotAllowedError") return "App chưa được dùng micro. Hãy cho phép micro trong cài đặt của trình duyệt rồi thử lại.";
  if (n === "NotFoundError") return "Không tìm thấy micro trên máy này.";
  if (n === "NotSupportedError") return "Trình duyệt này không hỗ trợ thu âm.";
  return "Không mở được micro. Hãy đóng app khác đang dùng micro rồi thử lại.";
}

async function pcm(b: ArrayBuffer): Promise<Float32Array> {
  const c = new OfflineAudioContext(1, 1, SR), a = await c.decodeAudioData(b);
  if (a.numberOfChannels === 1) return a.getChannelData(0);
  const l = a.getChannelData(0), r = a.getChannelData(1);
  return l.map((v, i) => (v + r[i]) / 2);
}

export const segOf = (g: number[]): [number, number][] => {
  let t = g[0];
  return g.slice(1).map((d) => { const s = t; t += d; return [s / 100, t / 100]; });
};
export const phOf = (x: Spoken) => x.p?.flatMap((n, i) => Array<number>(n).fill(i));
const refs = new Map<string, Feat>();
async function feat(a: Audio): Promise<Feat> {
  const key = a.join();
  let f = refs.get(key);
  if (!f) {
    f = features(await pcm(await cut(a)));
    refs.set(key, f);
    if (refs.size > 60) refs.delete(refs.keys().next().value!);
  }
  return f;
}
/** chấm giọng vừa thu so với giọng mẫu; chạy hoàn toàn trên máy */
export async function grade(x: Spoken, blob: Blob, single: boolean): Promise<Result> {
  const ref = await feat(x.a), us = voices(await pcm(await blob.arrayBuffer())), seg = segOf(x.g);
  const r = assess(ref, us[1], seg, x.m, x.h ? [...x.h].map(Number) : null, single, phOf(x), x.a[3]);
  if (!r.heard) return r;
  const bank = await Promise.all(mates(x, single ? 9 : 6).map((y) => feat(y.a)));
  return settle(r, unlike(ref, us, bank, single ? undefined : seg));
}

// ---------- tải sẵn ----------
export async function savedPacks(): Promise<number> {
  const c = await store();
  if (!c) return 0;
  const have = new Set((await c.keys()).map((r) => r.url));
  return course.packs.filter((p) => have.has(url(p))).length;
}
export async function savePacks(on: (n: number) => void, sig: AbortSignal): Promise<void> {
  const c = await store();
  if (!c) throw new Error("Trình duyệt này không cho lưu âm thanh");
  const want = new Set(course.packs.map(url)), have = new Set<string>();
  for (const r of await c.keys()) {
    if (want.has(r.url)) have.add(r.url);
    else if (r.url.startsWith(new URL("a/", document.baseURI).href)) await c.delete(r);
  }
  const list = course.packs.filter((p) => !have.has(url(p)));
  let n = course.packs.length - list.length;
  on(n);
  await Promise.all(Array.from({ length: 4 }, async () => {
    for (let p = list.shift(); p && !sig.aborted; p = list.shift()) {
      const r = await fetch(url(p), { signal: sig });
      if (!r.ok) throw new Error("Không tải được âm thanh");
      await c.put(url(p), r);
      on(++n);
    }
  }));
}
export const canSave = () => "caches" in globalThis;
