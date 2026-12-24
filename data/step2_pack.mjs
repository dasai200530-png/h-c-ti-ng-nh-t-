// Bước 2: nén âm thanh thành từng gói theo bài và ghi mốc nhịp. Cần items.json, human.json.
import { readFileSync, writeFileSync, mkdirSync, rmSync, existsSync } from "node:fs";
import { spawn, execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import { build } from "vite";

const W = process.env.WORK_DIR || "/tmp/work", O = process.env.OPEN_DATA || "/tmp/src";
const OUT = new URL("../public/a/", import.meta.url).pathname;
await build({ logLevel: "error", configFile: false, build: { lib: { entry: new URL("../src/lib/pron.ts", import.meta.url).pathname, formats: ["es"], fileName: "pron" }, outDir: W + "/lib3", emptyOutDir: true } });
const P = await import(W + "/lib3/pron.js").catch(() => import(W + "/lib3/pron.mjs"));
const plan = JSON.parse(readFileSync(W + "/packs.json", "utf8")); // {gói: [{ref, file}]}
mkdirSync(W + "/mp3", { recursive: true });
rmSync(OUT, { recursive: true, force: true });
mkdirSync(OUT, { recursive: true });

const run = (args) => new Promise((ok, bad) => { const c = spawn("ffmpeg", args, { stdio: "ignore" }); c.on("close", (x) => (x ? bad(new Error("ffmpeg " + args.join(" "))) : ok())); });
const jobs = new Map();
for (const l of Object.values(plan)) for (const x of l) jobs.set(x.ref, x);
const list = [...jobs.values()];
let k = 0;
await Promise.all(Array.from({ length: 4 }, async () => {
  while (k < list.length) {
    const x = list[k++], o = `${W}/mp3/${x.ref}.mp3`;
    if (existsSync(o)) continue;
    const f = x.human ? `${O}/tofugu/lib/mp3/${x.human}` : `${W}/wav/${x.ref}.wav`;
    await run(["-v", "error", "-y", "-i", f, "-af", "loudnorm=I=-18:TP=-2", "-ac", "1", "-ar", "24000", "-c:a", "libmp3lame", "-b:a", "64k", o]);
  }
}));
const idx = {}, v0 = existsSync(W + "/v0.json") ? JSON.parse(readFileSync(W + "/v0.json", "utf8")) : {};
let total = 0;
for (const [name, l] of Object.entries(plan)) {
  const bufs = [], at = [];
  let off = 0;
  for (const { ref } of l) {
    const f = `${W}/mp3/${ref}.mp3`, b = readFileSync(f);
    if (v0[ref] === undefined) {
      const r = execFileSync("ffmpeg", ["-v", "error", "-i", f, "-ac", "1", "-ar", "16000", "-f", "s16le", "-"], { maxBuffer: 1e8 });
      const x = new Float32Array(r.length / 2);
      for (let i = 0; i < x.length; i++) x[i] = r.readInt16LE(2 * i) / 32768;
      // chỉ cần năng lượng nên cắt ngắn cho nhanh
      v0[ref] = +(P.voicedRange(P.features(x))[0] * 0.01).toFixed(2);
    }
    at.push([ref, off, b.length]);
    off += b.length;
    bufs.push(b);
  }
  const all = Buffer.concat(bufs), file = `${name}-${createHash("sha256").update(all).digest("hex").slice(0, 6)}`;
  writeFileSync(`${OUT}${file}.mp3`, all);
  for (const [ref, o, len] of at) (idx[ref] ??= []).push([file, o, len, v0[ref]]);
  total += off;
}
writeFileSync(W + "/v0.json", JSON.stringify(v0));
writeFileSync(W + "/audio_index.json", JSON.stringify(idx));
console.log("gói:", Object.keys(plan).length, "tệp:", list.length, "tổng MB:", (total / 1e6).toFixed(1));
