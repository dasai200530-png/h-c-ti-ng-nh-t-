// Nói với AI, và hội thoại soạn sẵn khi không có AI hoặc mất mạng.
import { useEffect, useMemo, useRef, useState } from "preact/hooks";
import { AiError, bare, browserEar, chat, hear, kind, listen, ready, ruby, system, type Fix, type Msg, type Reply } from "../lib/ai";
import { jaVoice, micError, record, say } from "../lib/audio";
import { scenes, stories, words, type Scene } from "../lib/data";
import { addErr, count, db, useStore } from "../lib/store";
import { go, hearIt, Icon, Jp, NetTag, Page, flat } from "../ui";
import { Speak } from "../speak";

const known = () => Object.keys(db.cards).concat(Object.keys(db.done).length ? db.queue : []).filter((i) => words[i]).slice(-150).map((i) => words[i].w);

export function useAi() {
  useStore();
  const [, set] = useState(0), [net, setNet] = useState(navigator.onLine);
  useEffect(() => {
    ready.then(() => set(1));
    const f = () => setNet(navigator.onLine);
    addEventListener("online", f); addEventListener("offline", f);
    return () => { removeEventListener("online", f); removeEventListener("offline", f); };
  }, []);
  return { kind: kind(), net };
}

export function Talks() {
  const ai = useAi();
  return (
    <Page title="Nói">
      <section class="card teal"><h2>Nói với AI <NetTag /></h2>
        {ai.kind ? <p>{ai.net ? "AI đã sẵn sàng. Chọn một tình huống bên dưới." : "Đang mất mạng nên app dùng hội thoại soạn sẵn."}</p> : <p>Chưa nối AI, nên app dùng hội thoại soạn sẵn. Muốn nói tự do, hãy nối máy chủ AI miễn phí trong <a href="#cai-dat">Cài đặt</a>.</p>}
      </section>
      <ul class="card list">{scenes.map((s) => <li><div class="lrow"><i><Icon n="chat" s={16} /></i><span><b>{s.t}</b><small>{s.goal}. Mức N{s.lv}</small></span></div><div class="links">{ai.kind && ai.net && <a class="btn teal sm" href={"#noi-" + s.id}>Nói với AI</a>}<a class="btn soft sm" href={"#mau-" + s.id}>Hội thoại mẫu</a></div></li>)}</ul>
      <p class="note">Hội thoại mẫu chạy được khi mất mạng và có chấm phát âm.</p>
    </Page>
  );
}

// ---------- hội thoại soạn sẵn ----------
export function Script({ id }: { id: string }) {
  const s = scenes.find((x) => x.id === id);
  const [i, setI] = useState(0), [show, setShow] = useState(false), [vi, setVi] = useState(false);
  const end = useRef<HTMLDivElement>(null);
  useEffect(() => { if (s?.s[i]) hearIt(s.s[i][0].a); if (i) end.current?.scrollIntoView({ block: "end" }); }, [i]);
  if (!s) return <Page title="Không có tình huống này" parent="noi">{null}</Page>;
  const next = () => { setI(i + 1); setShow(false); if (i + 1 === s.s.length) count("talk"); };
  const cur = s.s[i];
  return (
    <Page title={s.t} parent="noi" right={<NetTag on={false} />} foot={cur ? <button class="btn wide" onClick={next}>{i + 1 === s.s.length ? "Kết thúc" : "Lượt tiếp"}</button> : <button class="btn wide" onClick={() => go("noi")}>Chọn tình huống khác</button>}>
      <p class="note">{s.goal}. Bạn nói chuyện với {s.role}.</p>
      <div class="togs"><label><input type="checkbox" checked={vi} onChange={(e) => setVi(e.currentTarget.checked)} /> Nghĩa câu của đối phương</label></div>
      <div class="chat">{s.s.slice(0, i + 1).map(([a, b], k) => <><div class="bub ai"><Jp t={a.t} />{vi && <p>{a.vi}</p>}<button class="snd sm" aria-label="Nghe" onClick={() => hearIt(a.a)}><Icon n="sound" s={16} /></button></div>{k < i && <div class="bub me"><Jp t={b.t} /></div>}</>)}</div>
      {cur ? <section class="card" key={i}><p class="hint">Đến lượt bạn, hãy nói:</p><p class="mean">{cur[1].vi}</p>{show ? <p class="sent"><Jp t={cur[1].t} /></p> : <button class="btn soft wide" onClick={() => setShow(true)}>Gợi ý câu</button>}<Speak x={cur[1]} id={`t:${s.id}:${i}`} text={flat(cur[1].t)} single={false} onDone={() => setShow(true)} /></section>
        : <section class="card done"><Icon n="check" s={44} /><h2>Xong hội thoại</h2><p>Lần sau hãy thử không bấm gợi ý.</p></section>}
      <div ref={end} />
    </Page>
  );
}

// ---------- nói với AI ----------
interface Line { me?: string; r?: Reply; fix?: Fix | null }
export function Talk({ id }: { id: string }) {
  const ai = useAi();
  const st = id.startsWith("story-") ? stories.find((x) => x.id === id.slice(6)) : null;
  const s: Scene | undefined = scenes.find((x) => x.id === (st ? "story" : id));
  const [log, setLog] = useState<Line[]>([]), [txt, setTxt] = useState(""), [busy, setBusy] = useState(false), [ear, setEar] = useState<"" | "on" | "wait">(""), [err, setErr] = useState(""), [help, setHelp] = useState(false), [vi, setVi] = useState(true), [sum, setSum] = useState(false);
  const ctl = useRef<AbortController | null>(null), stopEar = useRef<(() => void) | null>(null), end = useRef<HTMLDivElement>(null), alive = useRef(true), last = useRef("");
  useEffect(() => () => { alive.current = false; ctl.current?.abort(); stopEar.current?.(); try { speechSynthesis.cancel(); } catch { /* máy không có giọng đọc */ } }, []);
  useEffect(() => { end.current?.scrollIntoView({ block: "end", behavior: "smooth" }); }, [log, busy, err]);
  const sys = useMemo(() => (s ? system({ role: st ? "người bạn Nhật đang nghe kể truyện" : s.role, goal: st ? `Kể lại truyện "${st.vi}" bằng câu ngắn của mình` : s.goal, lv: st?.lv ?? s.lv, known: known(), story: st?.s.map((x) => flat(x.t)).join("") }) : ""), [id]);
  if (!s) return <Page title="Không có tình huống này" parent="noi">{null}</Page>;

  async function send(text: string) {
    const t = text.trim();
    if (busy || (!t && log.length)) return;
    const cur: Line[] = t ? [...log, { me: t }] : log;
    setLog(cur); setTxt(""); setErr(""); setHelp(false); setBusy(true);
    last.current = t;
    const msgs: Msg[] = [{ role: "user", content: "(Hãy mở đầu cuộc trò chuyện, chào và hỏi câu đầu tiên. fix là null.)" }];
    // chỉ gửi phần gần đây cho nhẹ, luôn bắt đầu bằng lượt của AI
    for (const l of cur.slice(-13)) {
      const m: Msg = l.me !== undefined ? { role: "user", content: l.me } : { role: "assistant", content: JSON.stringify(l.r) };
      if (msgs[msgs.length - 1].role === m.role) continue;
      msgs.push(m);
    }
    ctl.current = new AbortController();
    const timer = setTimeout(() => ctl.current?.abort(), 60000);
    try {
      const r = await chat(sys, msgs, ctl.current.signal);
      if (!alive.current) return;
      if (r.fix && t) addErr({ k: "ai", id: bare(r.fix.better), text: bare(r.fix.better), note: `Bạn nói: ${t}. ${r.fix.why}` });
      setLog([...cur.map((l, i) => (i === cur.length - 1 && l.me ? { ...l, fix: r.fix } : l)), { r }]);
      if (t) count("talk");
      say(bare(r.ja));
    } catch (e) {
      if (!alive.current) return;
      setErr(e instanceof AiError ? e.message : "AI trả lời quá lâu. Hãy thử lại.");
      if (t) { setLog(log); setTxt(t); }
    } finally {
      clearTimeout(timer);
      if (alive.current) setBusy(false);
    }
  }
  const canWorker = ai.kind === "worker", canEar = canWorker || !!browserEar();
  async function mic() {
    if (stopEar.current) return stopEar.current();
    setErr("");
    try {
      if (canWorker) {
        const r = await record(20, () => {});
        stopEar.current = r.stop; setEar("on");
        const b = await r.done;
        stopEar.current = null; setEar("wait");
        if (b && alive.current) { const t = await listen(b); if (alive.current) setTxt(t); }
      } else {
        const h = hear();
        stopEar.current = h.stop; setEar("on");
        const t = await h.done;
        if (alive.current && t) setTxt(t);
      }
    } catch (e) { if (alive.current) setErr(e instanceof AiError ? e.message : micError(e)); }
    stopEar.current = null;
    if (alive.current) setEar("");
  }
  const fixes = log.filter((l) => l.fix), hints = [...log].reverse().find((l) => l.r)?.r?.hints || [];
  if (!ai.kind || !ai.net) return <Page title={st ? "Kể lại truyện" : s.t} parent="noi"><section class="card done"><Icon n="net" s={44} /><h2>{ai.net ? "Chưa nối AI" : "Đang mất mạng"}</h2><p>{ai.net ? "Phần này cần một máy chủ AI miễn phí do bạn tự bật. Cách làm có trong Cài đặt." : "Nói với AI cần có mạng."} Bạn vẫn tập được với hội thoại soạn sẵn.</p><div class="stack"><a class="btn wide" href={"#mau-" + s.id}>Tập hội thoại mẫu</a>{ai.net && <a class="btn soft wide" href="#cai-dat">Mở Cài đặt</a>}</div></section></Page>;
  if (sum) return <Page title="Các câu đã sửa" parent="noi" foot={<button class="btn wide" onClick={() => setSum(false)}>Quay lại trò chuyện</button>}><ul class="card list">{fixes.map((l) => <li class="erow"><p class="was" lang="ja">{l.me}</p><p class="jp"><Jp t={ruby(l.fix!.better)} kana /></p><p>{l.fix!.why}</p></li>)}</ul><p class="note">Các câu này đã nằm trong "Lỗi của tôi".</p></Page>;
  return (
    <Page title={st ? "Kể lại truyện" : s.t} parent={st ? "truyen-" + st.id : "noi"} right={<NetTag />}
      foot={log.length > 0 && <div class="say">
        {help && <div class="chips">{hints.map((h) => <button class="chip" onClick={() => { setTxt(bare(h.ja)); setHelp(false); }}><Jp t={ruby(h.ja)} tap={false} kana />{h.vi && <small>{h.vi}</small>}</button>)}</div>}
        <form onSubmit={(e) => { e.preventDefault(); send(txt); }}><input id="noi-cau" lang="ja" autocomplete="off" placeholder={ear === "on" ? "Đang nghe…" : ear === "wait" ? "Đang đổi thành chữ…" : canEar ? "Bấm micro hoặc gõ tiếng Nhật" : "Gõ câu tiếng Nhật"} value={txt} onInput={(e) => setTxt(e.currentTarget.value)} />{canEar && <button type="button" class={"icb mc " + ear} disabled={busy || ear === "wait"} aria-label={ear ? "Dừng nghe" : "Nói"} onClick={mic}><Icon n={ear === "on" ? "stop" : "mic"} /></button>}<button class="btn teal" disabled={busy || !txt.trim()}>Gửi</button></form>
        <div class="links"><button disabled={!hints.length || busy} onClick={() => setHelp(!help)}>Gợi ý câu</button><button disabled={!fixes.length} onClick={() => setSum(true)}>Xem {fixes.length} câu đã sửa</button><label><input type="checkbox" checked={vi} onChange={(e) => setVi(e.currentTarget.checked)} /> Nghĩa</label></div>
      </div>}>
      <p class="note">{st ? `Kể lại "${st.vi}" bằng câu ngắn của bạn.` : s.goal + "."} AI ưu tiên dùng từ bạn đã học.</p>
      {!log.length && !busy && <section class="card teal center"><h2>Sẵn sàng chưa?</h2><p>AI sẽ nói trước. Bạn trả lời bằng tiếng Nhật, sai cũng không sao.</p><button class="btn teal wide" onClick={() => send("")}>Bắt đầu nói</button>
        <p class="note">{ai.kind === "claude" ? "Tin nhắn được gửi tới Claude và tính vào lượt dùng Claude của bạn." : "Tin nhắn được gửi tới máy chủ AI bạn đã nối trong Cài đặt."} {canEar && (canWorker ? "Bản thu cũng gửi tới đó để đổi thành chữ." : "Khi bấm micro, trình duyệt có thể gửi âm thanh tới hãng làm trình duyệt để đổi thành chữ.")} Đừng nói thông tin riêng tư.</p></section>}
      <div class="chat" aria-live="polite">
        {log.map((l) => l.r ? <div class="bub ai"><Jp t={ruby(l.r.ja)} kana={db.set.furi !== "off"} />{vi && l.r.vi && <p>{l.r.vi}</p>}{jaVoice() && <button class="snd sm" aria-label="Nghe" onClick={() => say(bare(l.r!.ja))}><Icon n="sound" s={16} /></button>}</div>
          : <><div class="bub me" lang="ja">{l.me}</div>{l.fix && <div class="fix"><b>Câu tự nhiên hơn</b><p><Jp t={ruby(l.fix.better)} kana /></p><p>{l.fix.why}</p></div>}</>)}
        {busy && <div class="bub ai wait" aria-label="AI đang nghĩ"><i /><i /><i /></div>}
      </div>
      {err && <p class="err" role="alert">{err} <button class="lnk" onClick={() => { setErr(""); if (!log.length) send(""); else if (txt) send(txt); }}>Thử lại</button> <a class="lnk" href={"#mau-" + s.id}>Hội thoại mẫu</a></p>}
      {!jaVoice() && log.length > 0 && <p class="note">Máy này chưa có giọng đọc tiếng Nhật nên câu của AI chỉ hiện chữ.</p>}
      <div ref={end} />
    </Page>
  );
}
