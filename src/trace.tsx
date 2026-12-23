// Tập viết theo thứ tự nét (nét chữ của KanjiVG, khung 109 x 109).
import { useEffect, useMemo, useRef, useState } from "preact/hooks";
import { db, save } from "./lib/store";

type Pt = [number, number];
/** lấy đều n điểm trên một đường gấp khúc */
export function even(p: Pt[], n = 20): Pt[] {
  const d = [0];
  for (let i = 1; i < p.length; i++) d.push(d[i - 1] + Math.hypot(p[i][0] - p[i - 1][0], p[i][1] - p[i - 1][1]));
  const L = d[d.length - 1], out: Pt[] = [];
  for (let k = 0, i = 1; k < n; k++) {
    const t = (L * k) / (n - 1);
    while (i < p.length - 1 && d[i] < t) i++;
    const u = d[i] === d[i - 1] ? 0 : (t - d[i - 1]) / (d[i] - d[i - 1]);
    out.push([p[i - 1][0] + (p[i][0] - p[i - 1][0]) * u, p[i - 1][1] + (p[i][1] - p[i - 1][1]) * u]);
  }
  return out;
}
export const length = (p: Pt[]) => p.reduce((s, q, i) => (i ? s + Math.hypot(q[0] - p[i - 1][0], q[1] - p[i - 1][1]) : 0), 0);
/** so nét vẽ với nét mẫu: đúng, ngược chiều hay lệch */
export function judge(user: Pt[], model: Pt[], loose = 1): "ok" | "nguoc" | "lech" {
  if (user.length < 2) return "lech";
  const a = even(user), b = even(model), L = length(model), l = length(user);
  const far = (q: Pt[]) => a.reduce((s, p, i) => s + Math.hypot(p[0] - q[i][0], p[1] - q[i][1]), 0) / a.length;
  const lim = (10 + L * 0.06) * loose;
  const sized = l > L * 0.45 - 4 && l < L * 1.9 + 12;
  if (sized && far(b) < lim) {
    // nét ngắn thì khoảng cách không đủ để biết chiều, phải xét hướng
    const dot = (a[19][0] - a[0][0]) * (b[19][0] - b[0][0]) + (a[19][1] - a[0][1]) * (b[19][1] - b[0][1]);
    const open = Math.hypot(b[19][0] - b[0][0], b[19][1] - b[0][1]) > L * 0.5;
    return open && dot < 0 ? "nguoc" : "ok";
  }
  return sized && far([...b].reverse()) < lim ? "nguoc" : "lech";
}

const NEED = 3; // 2 lần tô, 1 lần viết từ trí nhớ
export function Trace({ c, st, onDone }: { c: string; st: string[]; onDone?: () => void }) {
  const [n, setN] = useState(0), [draw, setDraw] = useState<Pt[]>([]), [msg, setMsg] = useState(""), [miss, setMiss] = useState(0), [demo, setDemo] = useState(false);
  const [round, setRound] = useState(Math.min(db.trace[c] ?? 0, NEED - 1));
  const svg = useRef<SVGSVGElement>(null), on = useRef(false);
  const mem = round === NEED - 1, done = n >= st.length;
  const models = useMemo(() => st.map((d) => {
    const p = document.createElementNS("http://www.w3.org/2000/svg", "path");
    p.setAttribute("d", d);
    const L = p.getTotalLength();
    return Array.from({ length: 40 }, (_, i) => { const q = p.getPointAtLength((L * i) / 39); return [q.x, q.y] as Pt; });
  }), [st]);
  useEffect(() => { if (!demo) return; const t = setTimeout(() => setDemo(false), st.length * 600 + 500); return () => clearTimeout(t); }, [demo]);

  const at = (e: PointerEvent): Pt => { const b = svg.current!.getBoundingClientRect(); return [((e.clientX - b.left) / b.width) * 109, ((e.clientY - b.top) / b.height) * 109]; };
  function up() {
    if (!on.current) return;
    on.current = false;
    const r = judge(draw, models[n], mem ? 1.5 : 1);
    setDraw([]);
    if (r === "ok") {
      setMiss(0); setMsg("");
      setN(n + 1);
      if (n + 1 === st.length) {
        db.trace[c] = Math.max(db.trace[c] ?? 0, round + 1);
        save();
        setMsg(mem ? "Viết từ trí nhớ được rồi!" : "Tốt lắm!");
        if (mem) onDone?.();
      }
    } else {
      setMiss(miss + 1);
      setMsg(r === "nguoc" ? "Đúng nét nhưng ngược chiều. Hãy viết từ đầu có chấm tròn." : `Chưa phải nét ${n + 1}. Nhìn nét gợi ý rồi thử lại.`);
    }
  }
  const again = (r: number) => { setRound(r); setN(0); setMsg(""); setMiss(0); };
  const hint = !done && (!mem || miss >= 2);
  return (
    <div class="trace">
      <p class="hint">{done ? msg : mem ? `Viết từ trí nhớ: nét ${n + 1}/${st.length}` : `Tô theo nét, lần ${round + 1}: nét ${n + 1}/${st.length}`}</p>
      <svg ref={svg} viewBox="0 0 109 109" class={"pad" + (demo ? " demo" : "")} role="img" aria-label={`Khung tập viết chữ ${c}`}
        onPointerDown={(e) => { if (done || demo) return; svg.current!.setPointerCapture(e.pointerId); on.current = true; setDraw([at(e)]); }}
        onPointerMove={(e) => { if (on.current) setDraw((d) => [...d, at(e)]); }}
        onPointerUp={up} onPointerCancel={() => { on.current = false; setDraw([]); }}>
        <path class="grid" d="M54.5 2V107M2 54.5H107" />
        {!mem && !demo && st.map((d) => <path class="ghost" d={d} />)}
        {demo ? st.map((d, i) => <path class="play" d={d} pathLength={1} style={{ animationDelay: `${i * 0.6}s` }} />) : st.slice(0, n).map((d) => <path class="ink" d={d} />)}
        {hint && !demo && <><path class="cue" d={st[n]} /><circle class="dot" cx={models[n][0][0]} cy={models[n][0][1]} r="3.2" /></>}
        {draw.length > 1 && <polyline class="pen" points={draw.map((p) => p.join()).join(" ")} />}
      </svg>
      {!done && <p class="msg" aria-live="polite">{msg}</p>}
      <div class="two">
        <button class="btn soft" onClick={() => { again(round); setDemo(true); }}>Xem thứ tự nét</button>
        {done ? <button class="btn" onClick={() => again(mem ? round : round + 1)}>{mem ? "Viết lại" : round + 1 === NEED - 1 ? "Viết từ trí nhớ" : "Tô lần nữa"}</button> : <button class="btn soft" onClick={() => again(round)}>Xóa viết lại</button>}
      </div>
    </div>
  );
}
