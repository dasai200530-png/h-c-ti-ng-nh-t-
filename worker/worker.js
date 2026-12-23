// Máy chủ nhỏ cho phần "Nói với AI", chạy trên Cloudflare Workers + Workers AI.
// Không cần khóa API: quyền gọi AI nằm trong binding "AI" của Cloudflare.
// Biến cấu hình trong wrangler.toml: ORIGINS (các trang được gọi), MODEL.
// Bí mật tùy chọn: MA_MOI (mã mời). Đặt bằng `npx wrangler secret put MA_MOI`, đừng ghi vào mã.

const MAX_BODY = 40_000; // ký tự
const MAX_AUDIO = 1_500_000; // byte, khoảng 1 phút

const reply = (data, status, origin) =>
  new Response(JSON.stringify(data), {
    status,
    headers: {
      "content-type": "application/json; charset=utf-8",
      vary: "origin",
      ...(origin ? { "access-control-allow-origin": origin, "access-control-allow-headers": "content-type,x-ma-moi", "access-control-allow-methods": "POST,OPTIONS", "access-control-max-age": "86400" } : {}),
    },
  });

function same(a, b) {
  if (a.length !== b.length) return false;
  let d = 0;
  for (let i = 0; i < a.length; i++) d |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return d === 0;
}

function clean(body) {
  const { system, messages } = body ?? {};
  if (typeof system !== "string" || !Array.isArray(messages) || !messages.length || messages.length > 40) return null;
  if (!messages.every((m) => (m?.role === "user" || m?.role === "assistant") && typeof m.content === "string")) return null;
  if (messages.at(-1).role !== "user") return null;
  return [{ role: "system", content: system }, ...messages.map(({ role, content }) => ({ role, content }))];
}

export default {
  async fetch(req, env) {
    const allowed = (env.ORIGINS || "").split(",").map((s) => s.trim()).filter(Boolean);
    const from = req.headers.get("origin") || "";
    const origin = allowed.includes(from) ? from : "";
    if (!origin) return reply({ error: "origin" }, 403, "");
    if (req.method === "OPTIONS") return reply({}, 200, origin);
    if (req.method !== "POST") return reply({ error: "method" }, 405, origin);
    if (env.MA_MOI && !same(req.headers.get("x-ma-moi") || "", env.MA_MOI)) return reply({ error: "ma-moi" }, 401, origin);

    // giới hạn theo từng người (binding ratelimit), để một người không dùng hết phần miễn phí
    if (env.LIMIT) {
      const { success } = await env.LIMIT.limit({ key: req.headers.get("cf-connecting-ip") || "x" });
      if (!success) return reply({ error: "limit" }, 429, origin);
    }
    const path = new URL(req.url).pathname;
    try {
      if (path === "/chat") {
        const text = await req.text();
        if (text.length > MAX_BODY) return reply({ error: "size" }, 413, origin);
        let body;
        try { body = JSON.parse(text); } catch { return reply({ error: "json" }, 400, origin); }
        const messages = clean(body);
        if (!messages) return reply({ error: "input" }, 400, origin);
        const r = await env.AI.run(env.MODEL || "@cf/google/gemma-4-26b-a4b-it", { messages, max_tokens: 900, temperature: 0.6 });
        return reply({ text: r.response ?? r.choices?.[0]?.message?.content ?? "" }, 200, origin);
      }
      if (path === "/stt") {
        const b = new Uint8Array(await req.arrayBuffer());
        if (!b.length || b.length > MAX_AUDIO) return reply({ error: "size" }, 413, origin);
        let s = "";
        for (let i = 0; i < b.length; i += 8192) s += String.fromCharCode(...b.subarray(i, i + 8192));
        const r = await env.AI.run("@cf/openai/whisper-large-v3-turbo", { audio: btoa(s), language: "ja" });
        return reply({ text: r.text ?? "" }, 200, origin);
      }
      return reply({ error: "path" }, 404, origin);
    } catch (e) {
      // hết 10.000 neuron miễn phí trong ngày thì Workers AI báo lỗi 4006 / 429
      const quota = /neuron|4006|429|quota|capacity/i.test(String(e?.message));
      console.error(e);
      return reply({ error: quota ? "limit" : "ai" }, quota ? 429 : 502, origin);
    }
  },
};
