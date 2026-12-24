// Kiểm tra dữ liệu bài học khớp nhau và khớp với các gói âm thanh.
import { readFileSync, statSync } from "node:fs";
import { describe, expect, it } from "vitest";
import type { Course, KanaData, Level, Scene, Sent, Spoken, Story, Word } from "../src/lib/data";

const P = new URL("../public/", import.meta.url).pathname;
const J = <T,>(f: string): T => JSON.parse(readFileSync(`${P}data/${f}.json`, "utf8"));
const course = J<Course>("course"), kana = J<KanaData>("kana"), stories = J<Story[]>("stories"), scenes = J<Scene[]>("scenes");
const levels = course.levels.map((l) => J<Level>("n" + l.lv));
const words: Record<string, Word> = Object.assign({}, ...levels.map((l) => l.words));
const text = (s: Sent) => s.t.map((t) => t[0].map((x) => (typeof x === "string" ? x : x[0])).join("")).join("");
const size = new Map(course.packs.map((p) => [p, statSync(`${P}a/${p}.mp3`).size]));

function spoken(x: Spoken, name: string) {
  const [p, off, len, v0] = x.a;
  expect(size.has(p), name + " gói " + p).toBe(true);
  expect(off + len, name).toBeLessThanOrEqual(size.get(p)!);
  // nén dưới khoảng 48 kbps là tiếng méo, người mới không nghe ra âm
  expect(len / (x.g.reduce((s, d) => s + d, 0) / 100), name + " bị nén quá mạnh").toBeGreaterThan(6000);
  expect(v0, name).toBeGreaterThanOrEqual(0);
  expect(x.g.length, name + " mốc nhịp").toBe(x.m.length + 1);
  expect(Math.min(...x.g.slice(1)), name + " nhịp dài hơn 0").toBeGreaterThan(0);
  if (x.h) expect(x.h, name).toMatch(new RegExp(`^[01]{${x.m.length}}$`));
  if (x.p) expect(x.p.reduce((a, b) => a + b, 0), name).toBe(x.m.length);
}
const sents: [string, Sent][] = [...levels.flatMap((l) => l.lessons.flatMap((x) => x.s.map((s, i): [string, Sent] => [x.id + ":" + i, s]))), ...stories.flatMap((s) => s.s.map((x): [string, Sent] => [s.id, x])), ...scenes.flatMap((s) => s.s.flat().map((x): [string, Sent] => [s.id, x]))];

describe("dữ liệu", () => {
  it("mỗi từ đủ nghĩa, âm thanh, trọng âm hợp lệ", () => {
    for (const w of Object.values(words)) {
      spoken(w, w.w);
      expect(w.vi.trim(), w.w).not.toBe("");
      if (w.h) { expect(w.ac, w.w).toBeLessThanOrEqual(w.m.length); expect(w.h[0] === "1", w.w).toBe(w.ac === 1 || (w.m.length === 1 && w.ac !== 0)); }
    }
  });
  it("mỗi câu có nghĩa và liên kết từ đúng", () => {
    for (const [n, s] of sents) {
      spoken(s, n);
      expect(s.vi.trim(), n).not.toBe("");
      for (const [, ref] of s.t) if (ref && ref[0] !== "=") expect(words[ref], n + " " + ref).toBeDefined();
    }
  });
  it("câu điền từ ghép lại đúng câu gốc, đáp án không trùng", () => {
    for (const l of levels) for (const x of l.lessons) for (const s of x.s) {
      expect(s.b.join(""), x.id).toBe(text(s));
      expect(new Set([s.b[1], ...s.o]).size, x.id + " " + s.b.join("|")).toBe(1 + s.o.length);
      expect(s.o.length, x.id).toBeGreaterThanOrEqual(1);
    }
  });
  it("mọi từ và kanji của cấp đều nằm trong đúng một bài", () => {
    for (const l of levels) {
      const w = l.lessons.flatMap((x) => x.w), k = l.lessons.flatMap((x) => x.k);
      expect([...w].sort()).toEqual(Object.keys(l.words).sort());
      expect([...k].sort()).toEqual(Object.keys(l.kanji).sort());
      for (const x of Object.values(l.kanji)) { expect(x.hv, x.c).toMatch(/^([a-zà-ỹđ]+|–)$/i); expect(x.st.length, x.c).toBeGreaterThan(0); expect(x.mn, x.c).not.toBe(""); }
    }
  });
  it("kana đủ 46 chữ mỗi bảng, đủ âm thanh và nét", () => {
    const c = kana.rows.flatMap((r) => r.c);
    expect(c.length).toBe(92);
    for (const x of c) expect(x.st.length, x.c).toBeGreaterThan(0);
    for (const a of Object.values(kana.au)) expect(size.has(a[0])).toBe(true);
    for (const p of kana.pairs) { spoken(p.a, p.a.w); spoken(p.b, p.b.w); }
    for (const w of kana.pitch) spoken(w, w.w);
  });
  it("câu hỏi của truyện có đáp án khác nhau", () => { for (const s of stories) { expect(new Set(s.o).size, s.id).toBe(s.o.length); expect(s.o.length).toBeGreaterThan(1); } });
  it("số liệu tổng khớp nội dung thật", () => {
    for (const [i, c] of course.levels.entries()) { expect(Object.keys(levels[i].words).length).toBe(c.words); expect(Object.keys(levels[i].kanji).length).toBe(c.kanji); expect(levels[i].lessons.length).toBe(c.lessons); }
    expect(Object.values(words).filter((w) => w.hu).length).toBe(course.human);
  });
});
