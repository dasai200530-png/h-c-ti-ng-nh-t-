// Thử bộ chấm với ghi âm người Nhật thật (Tofugu/WaniKani) và với lỗi giả lập.
import { readFileSync, writeFileSync } from "node:fs";
import { execFileSync } from "node:child_process";
import { build } from "vite";

const W = process.env.WORK_DIR || "/tmp/work";
const O = process.env.OPEN_DATA || "/tmp/src";
// SHARD=i/n: chỉ làm phần i (0..n-1) và ghi human.i.json, để chạy song song
const [SH, NS] = (process.env.SHARD || "0/1").split("/").map(Number);
await build({ logLevel: "error", configFile: false, build: { lib: { entry: new URL("../src/lib/pron.ts", import.meta.url).pathname, formats: ["es"], fileName: "pron" }, outDir: W + "/lib" + SH, emptyOutDir: true } });
const P = await import(`${W}/lib${SH}/pron.js`).catch(() => import(`${W}/lib${SH}/pron.mjs`));

export const load = (f) => {
  const b = execFileSync("ffmpeg", ["-v", "error", "-i", f, "-ac", "1", "-ar", "16000", "-f", "s16le", "-"], { maxBuffer: 1e8 });
  const x = new Float32Array(b.length / 2);
  for (let i = 0; i < x.length; i++) x[i] = b.readInt16LE(2 * i) / 32768;
  return x;
};
const items = JSON.parse(readFileSync(W + "/items.json", "utf8"));
const vocab = JSON.parse(readFileSync(W + "/vocab.json", "utf8"));
const f0 = JSON.parse(readFileSync(W + "/f0.json", "utf8"));
const raw = JSON.parse(readFileSync(W + "/vocab_raw.json", "utf8"));
const item = new Map(items.filter((i) => i.kind === "word").map((i) => [i.text + "|" + i.read + "|" + i.acc, i]));
const feat = (i) => P.features(load(`${W}/wav/${i.key}.wav`));

const STEP = +(process.env.STEP || 1);
const stat = { nam: [], nu: [] };
const human = {};
vocab.forEach((v, idx) => {
  const r = raw.find((q) => q.k === v.k && q.h === v.h);
  if (!r?.aud || v.a == null || idx % STEP || idx % NS !== SH) return;
  const it = item.get(`${v.w}|${v.k}|${v.a}`);
  if (!it) return;
  const [m] = f0[r.aud] || [0];
  const g = m && m < 170 ? "nam" : "nu";
  const ref = feat(it), usr = P.features(load(`${O}/tofugu/lib/mp3/${r.aud}`));
  const T = P.transfer(ref, usr, it.seg);
  const p = P.moraPitch(usr, T.seg);
  const n = it.m.length, want = v.a === n ? 0 : v.a;
  const got = P.guessAccent(p);
  const res = P.assess(ref, usr, it.seg, it.m, it.hl, true, it.ph);
  stat[g].push({ w: v.w, n, want, got: got.acc, conf: got.conf, score: res.score, bad: res.moras.filter((x) => !x.ok).map((x) => x.k + x.why), s: [res.pitchScore, res.rhythmScore, res.soundScore] });
  human[v.id] = { f: r.aud, g, seg: T.seg.map((s) => s.map((x) => +x.toFixed(3))), acc: n < 2 || got.acc === want, score: res.score, bad: res.moras.filter((x) => !x.ok).length };
});
const q = (a, p) => [...a].sort((x, y) => x - y)[Math.floor(a.length * p)];
for (const g of ["nam", "nu"]) {
  const S = stat[g], M = S.filter((s) => s.n > 1);
  if (!S.length) continue;
  console.log(g, "số từ", S.length, "đoán đúng kiểu trọng âm", (M.filter((s) => s.got === s.want).length / M.length).toFixed(3),
    "| điểm 10%/50%/90%", q(S.map((s) => s.score), 0.1), q(S.map((s) => s.score), 0.5), q(S.map((s) => s.score), 0.9),
    "| nhịp báo sai", (S.reduce((a, s) => a + s.bad.length, 0) / S.reduce((a, s) => a + s.n, 0)).toFixed(3));
  console.log("  tp:", [0, 1, 2].map((k) => q(S.map((s) => s.s[k]), 0.5).toFixed(0)).join("/"), "lý do:", JSON.stringify(S.flatMap((s) => s.bad.map((b) => b.replace(/^[^a-z]+/, ""))).reduce((o, k) => ((o[k] = (o[k] || 0) + 1), o), {})));
}
if (process.env.SHOW) console.log(stat.nam.filter((s) => s.bad.length).slice(0, 40).map((s) => `${s.w}(${s.want}→${s.got}) ${s.bad.join(",")}`).join("  "));
if (STEP === 1) writeFileSync(`${W}/human${NS > 1 ? "." + SH : ""}.json`, JSON.stringify(human));
if (NS > 1) process.exit();

// lỗi giả lập (make_errors.py): đọc đúng, mất trường âm, mất âm ngắt, sai trọng âm
const err = JSON.parse(readFileSync(W + "/err.json", "utf8"));
const E = {};
for (const e of err) {
  if (e.i % STEP) continue;
  const v = vocab.find((q) => q.id === e.id), it = item.get(`${v.w}|${v.k}|${v.a}`);
  if (!it) continue;
  const r = P.assess(feat(it), P.features(load(`${W}/err/${e.i}.wav`)), it.seg, it.m, it.hl, true, it.ph);
  const o = (E[e.kind] ??= { n: 0, ngan: 0, caothap: 0, sc: [], ps: [] });
  o.n++; o.sc.push(r.score); o.ps.push(r.pitchScore);
  if (r.moras.some((m) => m.why === "ngan")) o.ngan++;
  if (r.moras.some((m) => m.why === "cao" || m.why === "thap")) o.caothap++;
}
for (const [k, o] of Object.entries(E)) console.log("giả lập", k, "số", o.n, "| báo thiếu nhịp", (o.ngan / o.n).toFixed(2), "| báo sai cao/thấp", (o.caothap / o.n).toFixed(2), "| điểm giữa", q(o.sc, 0.5), "cao độ", q(o.ps, 0.5).toFixed(0));
