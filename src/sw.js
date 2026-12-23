// Giữ app chạy được khi mất mạng. Phiên bản và danh sách tệp do vite.config.ts điền khi dựng.
const SHELL = "app-__VERSION__";
const AUDIO = "audio-v1"; // lib/audio.ts cũng ghi vào kho này
const FILES = __FILES__;

self.addEventListener("install", (e) => {
  e.waitUntil(caches.open(SHELL).then((c) => c.addAll(FILES.map((f) => new Request(f, { cache: "reload" })))).then(() => self.skipWaiting()));
});

self.addEventListener("activate", (e) => {
  e.waitUntil(
    caches
      .keys()
      // chỉ xóa kho của chính app này, vì cùng tên miền có thể có trang khác
      .then((ks) => Promise.all(ks.filter((k) => k.startsWith("app-") && k !== SHELL).map((k) => caches.delete(k))))
      .then(() => self.clients.claim()),
  );
});

self.addEventListener("fetch", (e) => {
  const u = new URL(e.request.url);
  if (e.request.method !== "GET" || !u.href.startsWith(self.registration.scope)) return;
  e.respondWith(
    (async () => {
      const shell = await caches.open(SHELL);
      const hit = (await shell.match(e.request, { ignoreSearch: true })) || (await (await caches.open(AUDIO)).match(e.request));
      if (hit) return hit;
      try {
        return await fetch(e.request);
      } catch (err) {
        if (e.request.mode === "navigate") return (await shell.match("./")) || Response.error();
        throw err;
      }
    })(),
  );
});
