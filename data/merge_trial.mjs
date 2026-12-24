// Tạo bản chạy thử trong Claude (dist-thu): gộp các gói âm thanh cho ít tệp, bỏ phần không dùng được ở đó.
import { cpSync, mkdirSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { createHash } from "node:crypto";

const R = new URL("../", import.meta.url).pathname, S = R + "dist/", D = R + "dist-thu/";
rmSync(D, { recursive: true, force: true });
mkdirSync(D + "a", { recursive: true });
mkdirSync(D + "data");
cpSync(S + "assets", D + "assets", { recursive: true, filter: (f) => !f.endsWith(".woff") });
writeFileSync(D + "index.html", readFileSync(S + "index.html", "utf8").replace(/<link rel="(manifest|icon|apple-touch-icon)"[^>]*>\n?/g, ""));

const course = JSON.parse(readFileSync(S + "data/course.json", "utf8"));
// mỗi lần bấm nghe phải tải trọn một gói, nên giữ gói nhỏ
const group = (p) => { const m = p.match(/^n(\d)-(\d+)-/); return m ? `n${m[1]}-${Math.ceil(m[2] / 8)}` : p.startsWith("kana") ? "kana" : p.startsWith("st") ? `truyen-${Math.ceil(p.match(/\d+/)[0] / 10)}` : "hoithoai"; };
const G = {};
for (const p of course.packs) (G[group(p)] ??= []).push(p);
const at = {}, names = [];
for (const [g, ps] of Object.entries(G)) {
  let off = 0;
  const b = ps.map((p) => { const x = readFileSync(`${S}a/${p}.mp3`); at[p] = [g, off]; off += x.length; return x; });
  const all = Buffer.concat(b), n = `${g}-${createHash("sha256").update(all).digest("hex").slice(0, 6)}`;
  writeFileSync(`${D}a/${n}.mp3`, all);
  names.push(n);
  for (const p of ps) at[p][0] = n;
}
const walk = (x) => {
  if (Array.isArray(x)) {
    if (x.length === 4 && typeof x[0] === "string" && at[x[0]]) return [at[x[0]][0], at[x[0]][1] + x[1], x[2], x[3]];
    return x.map(walk);
  }
  if (x && typeof x === "object") return Object.fromEntries(Object.entries(x).map(([k, v]) => [k, walk(v)]));
  return x;
};
for (const f of readdirSync(S + "data")) {
  const d = walk(JSON.parse(readFileSync(S + "data/" + f, "utf8")));
  if (f === "course.json") d.packs = names;
  writeFileSync(D + "data/" + f, JSON.stringify(d));
}
console.log(names.length, "gói âm thanh");
