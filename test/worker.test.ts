// Thử máy chủ AI với một "Workers AI" giả.
import { describe, expect, it, vi } from "vitest";
// @ts-expect-error tệp JavaScript thuần
import worker from "../worker/worker.js";

const env = (x = {}) => ({ ORIGINS: "https://a.github.io", AI: { run: vi.fn(async (m: string) => (m.includes("whisper") ? { text: "はい" } : { response: "{}" })) }, ...x });
const req = (path: string, o: RequestInit & { from?: string } = {}) => new Request("https://w.dev" + path, { method: "POST", ...o, headers: { origin: o.from ?? "https://a.github.io", ...(o.headers as object) } });
const body = JSON.stringify({ system: "s", messages: [{ role: "user", content: "x", extra: 1 }] });

describe("máy chủ AI", () => {
  it("trả lời trang được phép", async () => {
    const e = env(), r = await worker.fetch(req("/chat", { body }), e);
    expect(r.status).toBe(200); expect(r.headers.get("access-control-allow-origin")).toBe("https://a.github.io");
    expect(e.AI.run.mock.calls[0][1 as never]).toMatchObject({ messages: [{ role: "system", content: "s" }, { role: "user", content: "x" }] });
  });
  it("từ chối trang lạ, sai mã mời, dữ liệu xấu", async () => {
    const e = env();
    expect((await worker.fetch(req("/chat", { body, from: "https://xau.io" }), e)).status).toBe(403);
    expect((await worker.fetch(req("/chat", { body }), env({ MA_MOI: "abc" }))).status).toBe(401);
    expect((await worker.fetch(req("/chat", { body, headers: { "x-ma-moi": "abc" } }), env({ MA_MOI: "abc" }))).status).toBe(200);
    expect((await worker.fetch(req("/chat", { body: "{" }), e)).status).toBe(400);
    expect((await worker.fetch(req("/chat", { body: JSON.stringify({ system: "s", messages: [{ role: "system", content: "x" }] }) }), e)).status).toBe(400);
    expect((await worker.fetch(req("/chat", { body: "x".repeat(50000) }), e)).status).toBe(413);
    expect((await worker.fetch(req("/khac", { body }), e)).status).toBe(404);
    expect(e.AI.run).not.toHaveBeenCalled();
  });
  it("báo hết lượt khi quá giới hạn hoặc hết phần miễn phí", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    expect((await worker.fetch(req("/chat", { body }), env({ LIMIT: { limit: async () => ({ success: false }) } }))).status).toBe(429);
    const fail = (m: string) => env({ AI: { run: async () => { throw new Error(m); } } });
    expect((await worker.fetch(req("/chat", { body }), fail("4006: you have used up your daily free allocation of 10,000 neurons"))).status).toBe(429);
    expect((await worker.fetch(req("/chat", { body }), fail("boom"))).status).toBe(502);
  });
  it("đổi giọng nói thành chữ", async () => {
    const r = await worker.fetch(req("/stt", { body: new Uint8Array(9000) }), env());
    expect(await r.json()).toEqual({ text: "はい" });
  });
});
