import "@fontsource/be-vietnam-pro/400.css";
import "@fontsource/be-vietnam-pro/600.css";
import "@fontsource/be-vietnam-pro/700.css";
import "./style.css";
import { Component, render, type ComponentChildren } from "preact";
import { useEffect, useState } from "preact/hooks";
import { closeWord, hush, Icon, Page, Sheet, Toast } from "./ui";
import { stopPlay } from "./lib/audio";
import { inClaude } from "./lib/ai";
import { loadAll } from "./lib/data";
import { due, useStore } from "./lib/store";
import { Home, KanjiPage, LessonPage, LevelPage, SkipPage, TestPage } from "./pages/learn";
import { KanaPage, KanaRow, KanaTest, PairPage } from "./pages/kana";
import { Errors, Review } from "./pages/review";
import { PitchPage, PronOne, PronPage } from "./pages/pron";
import { Stories, StoryPage } from "./pages/story";
import { Script, Talk, Talks } from "./pages/talk";
import { AgeGate, download, Settings, Sources } from "./pages/more";

const path = () => { try { return decodeURIComponent(location.hash.slice(1)); } catch { return ""; } };
function route(h: string) {
  const m = (r: RegExp) => h.match(r)?.[1];
  let x: string | undefined;
  if (!h) return <Home />;
  if (h === "on") return <Review />;
  if (h === "loi") return <Errors />;
  if (h === "kana") return <KanaPage />;
  if (h === "kiem-tra-kana") return <KanaTest />;
  if (h === "cap-am") return <PairPage />;
  if (h === "trong-am") return <PitchPage />;
  if (h === "phat-am") return <PronPage />;
  if (h === "truyen") return <Stories />;
  if (h === "noi") return <Talks />;
  if (h === "cai-dat") return <Settings />;
  if (h === "nguon") return <Sources />;
  if ((x = m(/^hang-(\d+)$/))) return <KanaRow key={x} i={+x} />;
  if ((x = m(/^cap-(\d)$/))) return <LevelPage key={x} lv={+x} />;
  if ((x = m(/^bai-(n\d-\d+)$/))) return <LessonPage key={x} id={x} />;
  if ((x = m(/^bo-qua-(\d)$/))) return <SkipPage key={x} lv={+x} />;
  if ((x = m(/^thi-(\d)$/))) return <TestPage key={x} lv={+x} />;
  if ((x = m(/^chu-([0-9a-f]{4,5})$/))) return <KanjiPage key={x} c={String.fromCodePoint(parseInt(x, 16))} />;
  if ((x = m(/^phat-am-(.+)$/))) return <PronOne key={x} id={x} />;
  if ((x = m(/^truyen-(.+)$/))) return <StoryPage key={x} id={x} />;
  if ((x = m(/^noi-(.+)$/))) return <Talk key={x} id={x} />;
  if ((x = m(/^mau-(.+)$/))) return <Script key={x} id={x} />;
  return <Page title="Không có trang này" parent=""><p class="empty">Đường dẫn này không còn dùng.</p></Page>;
}
const TABS: [string, string, string, RegExp][] = [
  ["", "Học", "home", /^$|^(kana|hang|kiem|cap-\d|bai|bo-qua|thi|chu|loi|cai|nguon)/],
  ["on", "Ôn", "cards", /^on$/],
  ["truyen", "Truyện", "book", /^truyen/],
  ["noi", "Nói", "chat", /^(noi|mau)/],
  ["phat-am", "Phát âm", "mic", /^(phat-am|trong-am|cap-am)/],
];

/** một trang hỏng không được kéo sập cả app */
class Guard extends Component<{ children: ComponentChildren }, { bad: boolean }> {
  state = { bad: false };
  static getDerivedStateFromError() { return { bad: true }; }
  componentDidCatch(e: unknown) { console.error(e); }
  render() { return this.state.bad ? <Page title="Trang này bị lỗi" parent=""><p class="empty">Tiến độ của bạn vẫn còn nguyên. Hãy quay lại trang chủ và thử lại.</p></Page> : this.props.children; }
}

function App() {
  const db = useStore();
  const [h, setH] = useState(path);
  useEffect(() => {
    let n = history.state?.n ?? 0;
    if (!history.state) history.replaceState({ n }, "");
    const f = () => {
      // đếm bước để nút quay lại biết có trang trước trong app hay không
      if (history.state?.n === undefined) history.replaceState({ n: ++n }, ""); else n = history.state.n;
      stopPlay(); closeWord(); hush(); setH(path());
      scrollTo(0, 0);
      document.querySelector<HTMLElement>("header h1")?.focus?.();
    };
    addEventListener("hashchange", f);
    return () => removeEventListener("hashchange", f);
  }, []);
  // tải âm thanh nền khi có mạng thoải mái, để mất mạng vẫn học được
  useEffect(() => {
    if (!db.age || inClaude() || import.meta.env.DEV) return;
    const c = (navigator as { connection?: { saveData?: boolean; type?: string } }).connection;
    if (!navigator.onLine || c?.saveData || c?.type === "cellular") return;
    const t = setTimeout(() => download(true), 4000);
    return () => clearTimeout(t);
  }, [db.age]);
  if (!db.age) return <AgeGate />;
  const d = due(), n = d.old.length + d.fresh.length;
  return (
    <div class="app">
      <nav class="nav" aria-label="Mục chính">{TABS.map(([p, t, i, r]) => <a href={"#" + p} aria-current={r.test(h) ? "page" : undefined}><Icon n={i} s={24} /><span>{t}</span>{p === "on" && n > 0 && <b class="dotn">{n > 99 ? "99+" : n}</b>}</a>)}</nav>
      <div class="page"><Guard key={h}>{route(h)}</Guard></div>
      <Sheet /><Toast />
    </div>
  );
}

const root = document.getElementById("app")!;
loadAll().then(
  () => { root.textContent = ""; render(<App />, root); },
  (e) => {
    console.error(e);
    root.textContent = "";
    render(<main class="gate"><h1>Chưa mở được app</h1><p>{navigator.onLine ? "Không tải được dữ liệu bài học." : "Lần đầu mở app cần có mạng."}</p><button class="btn" onClick={() => location.reload()}>Thử lại</button></main>, root);
  },
);

if ("serviceWorker" in navigator && import.meta.env.PROD && !inClaude())
  addEventListener("load", () => { navigator.serviceWorker.register(new URL("sw.js", document.baseURI)).catch((e) => console.warn("Không bật được chế độ mất mạng", e)); });
