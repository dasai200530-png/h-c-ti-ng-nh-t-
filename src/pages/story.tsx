// Truyện ngắn có furigana, chạm vào từ để xem nghĩa.
import { useEffect, useMemo, useRef, useState } from "preact/hooks";
import { play, stopPlay } from "../lib/audio";
import { stories, words, type Story } from "../lib/data";
import { has, save, db, useStore } from "../lib/store";
import { Icon, Jp, Page, Quiz, shuffle, toast } from "../ui";

function known(s: Story): number {
  const ids = new Set(s.s.flatMap((x) => x.t.map((t) => t[1]).filter((i) => i && words[i])));
  return ids.size ? Math.round(([...ids].filter((i) => has(i!)).length / ids.size) * 100) : 0;
}
export function Stories() {
  useStore();
  return (
    <Page title="Truyện">
      {[...new Set(stories.map((s) => s.lv))].map((lv) => <><h2 class="sec">Mức N{lv}</h2><ul class="card list">{stories.filter((s) => s.lv === lv).map((s) => <li><a class="lrow" href={"#truyen-" + s.id}><i class={db.done[s.id] ? "on" : ""}><Icon n={db.done[s.id] ? "check" : "book"} s={16} /></i><span><b lang="ja">{s.t}</b><small>{s.vi}. {s.s.length} câu, bạn đã gặp {known(s)}% từ</small></span><Icon n="next" /></a></li>)}</ul></>)}
      <p class="note">Truyện do app tự soạn bằng AI, chưa có người Nhật duyệt lại.</p>
    </Page>
  );
}
export function StoryPage({ id }: { id: string }) {
  useStore();
  const s = stories.find((x) => x.id === id);
  const [furi, setFuri] = useState(db.set.furi !== "off"), [vi, setVi] = useState(false), [now, setNow] = useState(-1), [done, setDone] = useState(false);
  const run = useRef(0), opts = useMemo(() => (s ? shuffle(s.o) : []), [s]);
  useEffect(() => () => { run.current++; stopPlay(); }, []);
  if (!s) return <Page title="Không có truyện này" parent="truyen">{null}</Page>;
  const listen = async (from: number, one = false) => {
    const me = ++run.current;
    try {
      for (let i = from; i < s.s.length; i++) {
        setNow(i);
        await play(s.s[i].a);
        if (me !== run.current) return;
        if (one) break;
      }
    } catch { toast(navigator.onLine ? "Không phát được âm thanh" : "Âm thanh truyện này chưa tải về máy"); }
    if (me === run.current) setNow(-1);
  };
  const stop = () => { run.current++; stopPlay(); setNow(-1); };
  return (
    <Page title={<span lang="ja">{s.t}</span>} parent="truyen" foot={<div class="two"><button class="btn" onClick={() => (now >= 0 ? stop() : listen(0))}><Icon n={now >= 0 ? "stop" : "sound"} /> {now >= 0 ? "Dừng" : "Nghe cả truyện"}</button><a class="btn teal" href={"#noi-story-" + s.id}>Kể lại cho AI nghe</a></div>}>
      <p class="note">{s.vi}. Bạn đã gặp {known(s)}% từ trong truyện.</p>
      <div class="togs"><label><input type="checkbox" checked={furi} onChange={(e) => setFuri(e.currentTarget.checked)} /> Furigana</label><label><input type="checkbox" checked={vi} onChange={(e) => setVi(e.currentTarget.checked)} /> Nghĩa tiếng Việt</label></div>
      <section class="card story">{s.s.map((x, i) => <div class={i === now ? "now" : ""}><p><Jp t={x.t} kana={furi} /><button class="snd sm" aria-label={`Nghe câu ${i + 1}`} onClick={() => listen(i, true)}><Icon n="sound" s={16} /></button></p>{vi && <p class="tvi">{x.vi}</p>}</div>)}</section>
      <section class="card"><h3>{s.q}</h3><Quiz opts={opts} right={s.o[0]} show={(x) => x} onPick={(ok) => { setDone(true); if (ok) { db.done[s.id] ??= Date.now(); save(); } }} />{done && <p class="hint">{db.done[s.id] ? "Bạn đã hiểu truyện này." : "Đọc lại truyện rồi mở lại câu hỏi nhé."}</p>}</section>
    </Page>
  );
}
