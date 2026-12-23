// Tập đọc và chấm phát âm.
import type { ComponentChildren } from "preact";
import { useEffect, useRef, useState } from "preact/hooks";
import { grade, micError, playBlob, record, type Rec } from "./lib/audio";
import { spell, type Spoken } from "./lib/data";
import type { Mora, Result } from "./lib/pron";
import { addErr, count, db, fixErr, save } from "./lib/store";
import { hearIt, Icon, toast } from "./ui";

const pos = (i: number) => `nhịp thứ ${i + 1}`;
/** lời khuyên cho đúng một chỗ cần sửa trước */
export function advice(r: Result, m: string[], h?: string): { i: number; text: string } | null {
  if (r.off) return { i: 0, text: "App nghe chưa ra từ hoặc câu này. Hãy nghe mẫu một lần rồi đọc lại rõ từng nhịp. Nếu bạn chắc là đã đọc đúng, bấm Báo app chấm sai." };
  const order: Mora["why"][] = ["ngan", "thap", "cao", "dai", "am"];
  for (const why of order) {
    const i = r.moras.findIndex((m) => !m.ok && m.why === why);
    if (i < 0) continue;
    const k = r.moras[i].k, q = `「${m[i]}」 (${pos(i)})`;
    if (why === "ngan") return { i, text: k === "っ" ? `${q} là âm ngắt. Hãy ngừng hơi đúng một nhịp rồi mới bật âm sau, đừng đọc liền.` : `${q} là trường âm. Hãy ngân thêm đúng một nhịp, đừng đọc cụt.` };
    if (why === "thap") return { i, text: `${q} cần lên giọng cao hơn. Người Việt hay đọc đều hoặc hạ sớm ở đây.` };
    if (why === "cao") return { i, text: h && h[i - 1] === "1" ? `Sau 「${m[i - 1]}」 phải hạ giọng xuống ngay ở ${q}.` : `${q} cần đọc thấp hơn, chưa lên giọng ở đây.` };
    if (why === "dai") return { i, text: `${q} bị kéo quá dài. Trong tiếng Nhật mỗi nhịp dài gần bằng nhau.` };
    return { i, text: `Âm ${q} nghe chưa giống mẫu. Hãy nghe lại mẫu ở tốc độ chậm rồi đọc theo.` };
  }
  return null;
}

export function Contour({ r, m }: { r: Result; m: string[] }) {
  const n = m.length, W = 320, H = 130, x = (v: number) => 10 + (v / n) * (W - 20);
  const all = [...r.model, ...r.mine].map((p) => p[1]).sort((a, b) => a - b);
  const lo = Math.min(-4, all[Math.floor(all.length * 0.03)] ?? -4), hi = Math.max(4, all[Math.floor(all.length * 0.97)] ?? 4);
  const y = (v: number) => 12 + (1 - (Math.max(lo, Math.min(hi, v)) - lo) / (hi - lo)) * (H - 40);
  const path = (c: [number, number][], br: number) => c.map((p, i) => `${i && p[0] - c[i - 1][0] < br ? "L" : "M"}${x(p[0]).toFixed(1)} ${y(p[1]).toFixed(1)}`).join("");
  return (
    <figure class="contour">
      <svg viewBox={`0 0 ${W} ${H}`} role="img" aria-label="Đường cao độ của mẫu và của bạn">
        {m.map((k, i) => <text x={x(i + 0.5)} y={H - 6} text-anchor="middle" font-size={n > 14 ? 9 : 13} lang="ja" class={r.moras[i].ok ? "" : "bad"}>{k}</text>)}
        <path class="cm" d={path(r.model, 9)} />
        <path class="cu" d={path(r.mine, 0.45)} />
      </svg>
      <figcaption><span><i class="k1" /> Mẫu</span><span><i class="k2" /> Bạn</span></figcaption>
    </figure>
  );
}

/** `id` là khóa để nhớ lỗi, `single` cho từ đơn */
export function Speak({ x, id, text, single, children, onDone }: { x: Spoken; id: string; text: string; single: boolean; children?: ComponentChildren; onDone?: (score: number) => void }) {
  const [st, setSt] = useState<"idle" | "rec" | "wait">("idle");
  const [r, setR] = useState<Result | null>(null);
  const [err, setErr] = useState("");
  const [mine, setMine] = useState<Blob | null>(null);
  const [told, setTold] = useState(false);
  const rec = useRef<Rec | null>(null), lvl = useRef<HTMLElement>(null), alive = useRef(true);
  useEffect(() => { alive.current = true; return () => { alive.current = false; rec.current?.cancel(); }; }, []);
  const sp = spell(x), len = x.g.slice(1).reduce((a, b) => a + b, 0) / 100;

  async function start() {
    setErr("");
    try {
      const c = await record(Math.max(4, len * 2.5 + 3), (v) => lvl.current?.style.setProperty("--v", String(v)));
      if (!alive.current) return c.cancel();
      rec.current = c;
      setSt("rec");
      const b = await c.done;
      rec.current = null;
      if (!alive.current || !b) return;
      setSt("wait");
      await new Promise((f) => setTimeout(f, 30)); // cho màn hình kịp vẽ
      const q = await grade(x, b, single);
      if (!alive.current) return;
      setSt("idle"); setMine(b); setTold(false);
      if (!q.heard) { setR(null); setErr("App chưa nghe rõ. Hãy nói to hơn một chút, gần micro, ở chỗ yên tĩnh."); return; }
      setR(q);
      count("spk");
      const bad = q.moras.filter((m) => !m.ok);
      if (q.score < 75) addErr({ k: "p", id, text, note: advice(q, sp, x.h)?.text || `Điểm gần nhất ${q.score}` });
      else if (!bad.length) fixErr("p", id);
      onDone?.(q.score);
    } catch (e) {
      if (!alive.current) return;
      setSt("idle");
      setErr(e instanceof DOMException ? micError(e) : "Không chấm được bản thu này. Hãy thu lại.");
    }
  }
  const tip = r && advice(r, sp, x.h);
  return (
    <div class="speak">
      {children}
      {r && (
        <div class="card res" aria-live="polite">
          <div class="score"><b>{r.score}</b><span>/100</span><p>{r.score >= 85 ? "Rất tốt" : r.score >= 70 ? "Khá ổn" : "Cần tập thêm"}<small>{x.h ? "Cao thấp" : "Ngữ điệu"} {Math.round(r.pitchScore)} · Nhịp {Math.round(r.rhythmScore)} · Âm {Math.round(r.soundScore)}</small></p></div>
          <div class="moras" lang="ja">{r.moras.map((m, i) => <span class={m.ok ? "ok" : "bad"}>{sp[i]}</span>)}</div>
          <p class="keys"><i class="ok" /> Đúng <i class="bad" /> Cần sửa</p>
          <Contour r={r} m={sp} />
          {tip ? <div class="tip"><b>{r.off ? "Chưa giống mẫu" : "Sửa một chỗ trước"}</b><p>{tip.text}</p></div> : <div class="tip good"><b>Không thấy chỗ sai rõ</b><p>Nhịp và cao thấp đều khớp mẫu.</p></div>}
          <div class="links">
            {mine && <button onClick={() => playBlob(mine).catch(() => toast("Không phát lại được bản thu"))}>Nghe lại giọng tôi</button>}
            <button disabled={told} onClick={() => {
              db.reports.push({ id, score: r.score, bad: r.moras.map((m, i) => (m.ok ? "" : i + m.k + m.why)).filter(Boolean).join(" "), at: Date.now() });
              save(); fixErr("p", id); setTold(true); toast("Đã ghi lại và bỏ lỗi này khỏi danh sách");
            }}>{told ? "Đã báo" : "Báo app chấm sai"}</button>
          </div>
        </div>
      )}
      {err && <p class="err" role="alert">{err}</p>}
      <div class="micbar">
        <button class="btn soft" onClick={() => hearIt(x.a)}><Icon n="sound" /> Nghe mẫu</button>
        <button ref={lvl as never} class={"mic " + st} disabled={st === "wait"} aria-label={st === "rec" ? "Dừng thu" : "Bắt đầu đọc"} onClick={() => (rec.current ? rec.current.stop() : start())}><Icon n={st === "rec" ? "stop" : "mic"} s={30} /></button>
        <button class="btn soft" onClick={() => hearIt(x.a, 0.6)}>Nghe chậm</button>
      </div>
      <p class="hint">{st === "rec" ? "Đang nghe… app tự dừng khi bạn nói xong" : st === "wait" ? "Đang chấm…" : r ? "Bấm micro để đọc lại" : "Bấm micro rồi đọc to"}</p>
    </div>
  );
}
