// Cài đặt, nguồn dữ liệu, xác nhận tuổi.
import { useEffect, useRef, useState } from "preact/hooks";
import { canSave, savedPacks, savePacks } from "../lib/audio";
import { inClaude } from "../lib/ai";
import { course } from "../lib/data";
import { broken, db, exportData, importData, reset, save, useStore } from "../lib/store";
import { Bar, NetTag, Page, toast } from "../ui";

// tải âm thanh chạy nền, đổi trang vẫn tiếp tục
let job: AbortController | null = null, got = -1;
const heard = new Set<() => void>();
const tell = () => heard.forEach((f) => f());
export async function download(quiet = false) {
  if (job || !canSave()) return;
  job = new AbortController();
  try { await savePacks((n) => { got = n; tell(); }, job.signal); navigator.storage?.persist?.().catch(() => {}); }
  catch (e) { if (!quiet && !job.signal.aborted) toast((e as Error).name === "QuotaExceededError" ? "Máy hết chỗ trống để lưu âm thanh" : "Tải bị ngắt. Bấm tải lại để tiếp tục."); }
  job = null; tell();
}

function Offline() {
  const [, tick] = useState(0);
  useEffect(() => { const f = () => tick((x) => x + 1); heard.add(f); savedPacks().then((n) => { if (!job) got = n; f(); }); return () => { heard.delete(f); }; }, []);
  const all = course.packs.length;
  if (inClaude()) return <p>Bản chạy thử trong Claude luôn cần mạng. Bản đặt trên trang web riêng mới cài và dùng được khi mất mạng.</p>;
  if (!canSave()) return <p>Trình duyệt này không cho lưu âm thanh. Hãy dùng Chrome, Edge hoặc Safari mới.</p>;
  return got >= all ? <p class="good">Đã lưu đủ âm thanh. Bạn học được cả khi mất mạng.</p> : <><p>Bài học và bài ôn đã lưu sẵn. Tải thêm âm thanh (khoảng {Math.round(all * 0.16)} MB) để nghe và chấm giọng khi mất mạng.</p>{job ? <Bar v={Math.max(0, got) / all} label="Tải âm thanh" /> : <button class="btn soft" onClick={() => { download(); tell(); }}>{got > 0 ? "Tải tiếp" : "Tải âm thanh"} ({Math.max(0, got)}/{all})</button>}</>;
}

export function Settings() {
  useStore();
  const [url, setUrl] = useState(db.set.worker), [bad, setBad] = useState(""), [sure, setSure] = useState(false), [out, setOut] = useState("");
  const file = useRef<HTMLInputElement>(null);
  const put = (x: Partial<typeof db.set>) => { Object.assign(db.set, x); save(); };
  const pick = <K extends "newPerDay" | "furi" | "rate">(k: K, o: [(typeof db.set)[K], string][], name: string) => <div class="seg" role="radiogroup" aria-label={name}>{o.map(([v, t]) => <button role="radio" aria-checked={db.set[k] === v} onClick={() => put({ [k]: v })}>{t}</button>)}</div>;
  function link(e: Event) {
    e.preventDefault();
    const u = url.trim();
    if (!u) { put({ worker: "" }); setBad(""); toast("Đã bỏ nối AI"); return; }
    try { if (new URL(u).protocol !== "https:") throw 0; } catch { setBad("Địa chỉ phải bắt đầu bằng https://"); return; }
    put({ worker: u }); setBad(""); toast("Đã lưu địa chỉ máy chủ AI");
  }
  function backup() {
    const s = exportData();
    if (inClaude()) { setOut(s); return; }
    const a = document.createElement("a"), h = URL.createObjectURL(new Blob([s], { type: "application/json" }));
    a.href = h; a.download = "tien-do-tieng-nhat.json"; a.click();
    setTimeout(() => URL.revokeObjectURL(h), 5000);
  }
  return (
    <Page title="Cài đặt" parent="">
      {broken && <p class="err">Trình duyệt đang không cho lưu tiến độ (chế độ ẩn danh hoặc hết chỗ trống). Đóng app là mất phần vừa học.</p>}
      <section class="card set"><h3>Thẻ mới mỗi ngày</h3>{pick("newPerDay", [[5, "5"], [10, "10"], [15, "15"], [20, "20"], [30, "30"]], "Thẻ mới mỗi ngày")}<p class="note">Mỗi thẻ mới kéo theo vài lượt ôn những ngày sau. 15 là mức vừa sức.</p>
        <h3>Furigana (chữ nhỏ ghi cách đọc)</h3>{pick("furi", [["all", "Luôn hiện"], ["auto", "Tự tắt dần"], ["off", "Tắt"]], "Furigana")}<p class="note">Tự tắt dần: từ nào bạn đã nhớ chắc thì không hiện cách đọc nữa.</p>
        <h3>Tốc độ giọng mẫu</h3>{pick("rate", [[0.6, "Rất chậm"], [0.8, "Chậm"], [1, "Thường"]], "Tốc độ")}</section>
      <section class="card set"><h3>Học khi mất mạng</h3><Offline /></section>
      <section class="card set"><h3>Nối AI <NetTag /></h3>
        {inClaude() ? <p>Bản này đang hỏi Claude trực tiếp, không cần nối thêm.</p> : <><p>App không giữ khóa AI nào trong mã. Để nói tự do với AI, bạn bật một máy chủ nhỏ miễn phí trên Cloudflare theo hướng dẫn trong mã nguồn (thư mục worker), rồi dán địa chỉ vào đây.</p>
          <form class="inl" onSubmit={link}><input id="may-chu" type="url" inputMode="url" placeholder="https://ai-tieng-nhat.….workers.dev" value={url} onInput={(e) => setUrl(e.currentTarget.value)} /><button class="btn">Lưu</button></form>{bad && <p class="err">{bad}</p>}</>}</section>
      <section class="card set"><h3>Tiến độ của bạn</h3><p>Mọi thứ chỉ nằm trên máy này. Đổi máy hoặc xóa dữ liệu trình duyệt thì cần bản sao lưu.</p>
        <div class="two"><button class="btn soft" onClick={backup}>Sao lưu</button><button class="btn soft" onClick={() => file.current?.click()}>Khôi phục</button></div>
        <input ref={file} type="file" accept="application/json,.json" hidden onChange={async (e) => { const f = e.currentTarget.files?.[0]; e.currentTarget.value = ""; if (f) toast(importData(await f.text()) ? "Đã khôi phục tiến độ" : "Tệp này không phải bản sao lưu của app"); }} />
        {out && <><textarea readOnly rows={4} value={out} aria-label="Bản sao lưu" /><button class="btn soft" onClick={() => navigator.clipboard.writeText(out).then(() => toast("Đã sao chép. Dán vào một tệp .json để giữ lại."), () => toast("Không sao chép được, hãy chọn và chép tay."))}>Sao chép</button></>}
        {db.reports.length > 0 && <p class="note">Bạn đã báo app chấm sai {db.reports.length} lần. Phần này nằm trong bản sao lưu.</p>}
        {sure ? <div class="two"><button class="btn red" onClick={() => { reset(); setSure(false); toast("Đã xóa tiến độ"); }}>Xóa thật</button><button class="btn soft" onClick={() => setSure(false)}>Thôi</button></div> : <button class="lnk red" onClick={() => setSure(true)}>Xóa toàn bộ tiến độ</button>}</section>
      <a class="card line" href="#nguon"><span><b>Nguồn dữ liệu và giấy phép</b><small>Ghi công các bộ dữ liệu mở</small></span></a>
    </Page>
  );
}

const A = ({ h, children }: { h: string; children: string }) => <a href={h} target="_blank" rel="noopener">{children}</a>;
export function Sources() {
  const total = course.levels.reduce((n, l) => n + l.words, 0);
  return (
    <Page title="Nguồn và giấy phép" parent="cai-dat">
      <section class="card prose">
        <h3>Đang có trong app</h3>
        <ul><li>Kana: 92 chữ cơ bản, kèm âm có dấu và âm ghép</li>{course.levels.map((l) => <li>N{l.lv}: {l.lessons} bài, {l.words} từ, {l.kanji} kanji, {l.sents} câu mẫu</li>)}<li>{course.stories} truyện ngắn, {course.scenes} tình huống nói chuyện</li></ul>
        <p>JLPT không công bố danh sách chính thức, nên việc xếp cấp chỉ là gần đúng.</p>
        <h3>Phần app tự soạn</h3>
        <p>Nghĩa tiếng Việt, câu mẫu, giải thích ngữ pháp, câu nhớ, truyện và hội thoại được soạn bằng AI, chưa có giáo viên hay người Nhật duyệt. Thấy chỗ lạ, bạn hãy tra thêm.</p>
        <h3>Giọng đọc</h3>
        <p>{course.human} trên {total} từ dùng ghi âm người Nhật. Từ còn lại và mọi câu dùng giọng máy, đã chỉnh cao thấp theo từ điển trọng âm.</p>
        <h3>Dữ liệu mở đã dùng</h3>
        <ul>
          <li><A h="https://github.com/tofugu/japanese-vocabulary-pronunciation-audio">Ghi âm từ vựng của Tofugu và WaniKani</A>, CC BY-SA 4.0. Đã đổi định dạng, cân lại âm lượng và ghép thành gói.</li>
          <li><A h="https://github.com/mifunetoshiro/kanjium">Kanjium</A> của Uros O. (trọng âm, chữ cũ), CC BY-SA 4.0.</li>
          <li><A h="https://kanjivg.tagaini.net">KanjiVG</A> của Ulrich Apel (nét chữ), CC BY-SA 3.0.</li>
          <li>Danh sách từ JLPT của <A h="https://www.tanos.co.uk/jlpt/">Jonathan Waller</A>, qua <A h="https://github.com/stephenmk/yomitan-jlpt-vocab">yomitan-jlpt-vocab</A>, CC BY-SA 4.0.</li>
          <li><A h="https://www.edrdg.org/wiki/index.php/KANJIDIC_Project">KANJIDIC</A> của EDRDG (âm On, Kun), CC BY-SA 4.0.</li>
          <li>Âm Hán Việt: <A h="https://www.unicode.org/charts/unihan.html">Unihan</A> (giấy phép Unicode) và <A h="https://github.com/ph0ngp/hanviet-pinyin-wordlist">hanviet-pinyin-wordlist</A> (MIT), vài chữ tra thêm ở <A h="https://hvdic.thivien.net">Từ điển Hán Nôm Thi Viện</A>.</li>
          <li>Giọng máy: <A h="https://voicevox.hiroshiba.jp">VOICEVOX:四国めたん</A>, vài kana là VOICEVOX:春日部つむぎ và VOICEVOX:青山龍星, đọc theo từ điển trọng âm. Phân tích câu: <A h="http://open-jtalk.sourceforge.net">Open JTalk</A>.</li>
          <li>Phông <A h="https://fonts.google.com/specimen/Be+Vietnam+Pro">Be Vietnam Pro</A>, OFL 1.1. Lịch ôn dùng <A h="https://github.com/open-spaced-repetition/ts-fsrs">ts-fsrs</A>, MIT. Giao diện dùng <A h="https://preactjs.com">Preact</A>, MIT.</li>
        </ul>
        <p>Phần dữ liệu lấy từ các nguồn CC BY-SA trong app cũng được chia sẻ lại theo CC BY-SA 4.0.</p>
      </section>
    </Page>
  );
}

export function AgeGate() {
  const [no, setNo] = useState(false);
  return (
    <main class="gate"><div class="logo" lang="ja">あ</div><h1>Học tiếng Nhật</h1>
      {no ? <p>App này chỉ dành cho người từ 18 tuổi. Hẹn gặp bạn sau nhé.</p> : <><p>Miễn phí, không quảng cáo, không cần tài khoản. App dành cho người từ 18 tuổi.</p><div class="stack"><button class="btn wide" onClick={() => { db.age = true; save(); }}>Tôi đã đủ 18 tuổi</button><button class="btn soft wide" onClick={() => setNo(true)}>Tôi chưa đủ 18 tuổi</button></div><p class="note">Tiến độ và giọng thu chỉ nằm trên máy của bạn. Riêng phần nói với AI gửi tin nhắn ra ngoài, và app sẽ báo trước khi dùng.</p></>}
    </main>
  );
}
