import { beforeEach, describe, expect, it, vi } from "vitest";
const mem = new Map<string, string>();
vi.stubGlobal("localStorage", { getItem: (k: string) => mem.get(k) ?? null, setItem: (k: string, v: string) => void mem.set(k, v) });

const S = await import("../src/lib/store");
const A = await import("../src/lib/ai");
const T = await import("../src/trace");
const L = await import("../src/pages/learn");

beforeEach(() => { S.reset(); S.db.set.newPerDay = 5; });

describe("lịch ôn", () => {
  it("mỗi ngày chỉ lấy đúng số thẻ mới đã chọn", () => {
    S.addCards(["w1", "w2", "w3", "w4", "w5", "w6", "w7", "w1"]);
    expect(S.db.queue.length).toBe(7);
    expect(S.due().fresh).toEqual(["w1", "w2", "w3", "w4", "w5"]);
    S.rate("w1", 3);
    expect(S.due().fresh).toEqual(["w2", "w3", "w4", "w5"]);
  });
  it("hoàn tác trả lại nguyên trạng", () => {
    S.addCards(["w1", "w2"]);
    const before = S.exportData(), undo = S.rate("w1", 1);
    expect(S.db.cards.w1).toBeDefined();
    undo();
    const a = JSON.parse(before), b = JSON.parse(S.exportData());
    expect(b.cards).toEqual(a.cards); expect(b.queue).toEqual(a.queue); expect(S.today().neu).toBe(0);
  });
  it("nhớ thì gặp lại xa dần, quên thì gặp lại sớm", () => {
    let t = new Date("2026-12-22T08:00:00"), last = 0;
    for (let i = 0; i < 6; i++) { S.rate("w9", 3, t); t = new Date(S.db.cards.w9[0]); }
    last = S.db.cards.w9[8];
    expect(last).toBeGreaterThan(20);
    S.rate("w9", 1, t);
    expect(S.db.cards.w9[0] - +t).toBeLessThan(864e5);
    expect(S.db.cards.w9[4]).toBe(1);
  });
  it("chế độ quay lại nhẹ giới hạn 20 thẻ", () => {
    const now = Date.now();
    for (let i = 0; i < 60; i++) S.db.cards["w" + i] = [now - 864e5 * i, 5, 5, 3, 0, 2, now - 864e5 * (i + 5), 0, 5];
    expect(S.due().old.length).toBe(60);
    S.db.light = S.dayKey();
    expect(S.due().old.length).toBe(20);
    S.rate(S.due().old[0], 3);
    expect(S.due().old.length).toBe(19);
  });
  it("thẻ đã biết không vào hàng chờ và hẹn lại sau 2 đến 4 tuần", () => {
    S.addCards(["k:一"]); S.markKnown("k:一");
    expect(S.db.queue).toEqual([]);
    const d = (S.db.cards["k:一"][0] - Date.now()) / 864e5;
    expect(d).toBeGreaterThan(13.9); expect(d).toBeLessThan(28.1);
  });
});

describe("ngày học và sao lưu", () => {
  it("chuỗi ngày không đứt khi hôm nay chưa học", () => {
    const n = new Date(2026, 2, 2, 9), d = { rev: 1, neu: 0, les: 0, spk: 0, talk: 0 };
    S.db.days = { "2026-02-27": d, "2026-02-28": d, "2026-03-01": d };
    expect(S.streak(n)).toBe(3);
    S.db.days["2026-03-02"] = d;
    expect(S.streak(n)).toBe(4);
    expect(S.streak(new Date(2026, 2, 4))).toBe(0);
  });
  it("khôi phục đúng bản sao lưu, từ chối tệp lạ và lọc phần hỏng", () => {
    S.rate("w1", 3); const s = S.exportData(); S.reset();
    expect(S.importData("{}")).toBe(false); expect(S.importData("xin chào")).toBe(false);
    expect(S.importData(s)).toBe(true); expect(S.db.cards.w1).toBeDefined();
    const p = S.parse(JSON.stringify({ v: 1, cards: { a: [1, 2], b: [1, 1, 1, 1, 1, 1, 1, 1, 1] }, set: { worker: "javascript:alert(1)", newPerDay: 9999 } }))!;
    expect(Object.keys(p.cards)).toEqual(["b"]); expect(p.set.worker).toBe(""); expect(p.set.newPerDay).toBe(100);
  });
});

describe("AI", () => {
  it("đọc được câu trả lời có rào mã và phần nháp", () => {
    const r = A.parseReply('<think>{"x"</think>```json\n{"ja":"今日《きょう》は？","vi":"Hôm nay?","fix":{"better":"","why":""},"hints":["はい"]}\n```')!;
    expect(r.ja).toBe("今日《きょう》は？"); expect(r.fix).toBeNull(); expect(r.hints).toEqual([{ ja: "はい", vi: "" }]);
    expect(A.parseReply("xin lỗi")).toBeNull(); expect(A.parseReply('{"vi":"a"}')).toBeNull();
  });
  it("tách furigana", () => {
    expect(A.ruby("今日《きょう》は行《い》く")).toEqual([[[["今日", "きょう"]]], [["は"]], [[["行", "い"]]], [["く"]]]);
    expect(A.bare("今日《きょう》は行《い》く")).toBe("今日は行く");
  });
});

describe("tập viết", () => {
  const line = (a: [number, number], b: [number, number]) => Array.from({ length: 15 }, (_, i): [number, number] => [a[0] + ((b[0] - a[0]) * i) / 14, a[1] + ((b[1] - a[1]) * i) / 14]);
  const m = line([15, 55], [95, 52]);
  it("nhận nét đúng, nét ngược và nét lệch", () => {
    expect(T.judge(line([18, 58], [92, 56]), m)).toBe("ok");
    expect(T.judge(line([92, 56], [18, 58]), m)).toBe("nguoc");
    expect(T.judge(line([55, 10], [55, 100]), m)).toBe("lech");
    expect(T.judge(line([15, 20], [95, 20]), m)).toBe("lech");
    expect(T.judge([[1, 1]], m)).toBe("lech");
  });
});

it("ngày thi JLPT là Chủ nhật đầu tháng 7 hoặc 12", () => {
  expect(L.examDate(new Date(2026, 11, 22))).toContain("tháng 7 năm 2027");
  expect(L.examDate(new Date(2027, 6, 4, 10))).toContain("tháng 7 năm 2027");
  expect(L.examDate(new Date(2027, 6, 6))).toContain("tháng 12 năm 2027");
});
