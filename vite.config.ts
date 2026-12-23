import preact from "@preact/preset-vite";
import { createHash } from "node:crypto";
import { readFileSync, readdirSync, statSync, writeFileSync } from "node:fs";
import { join, relative } from "node:path";
import { defineConfig, type Plugin } from "vite";

/** Ghi danh sách tệp cần lưu sẵn vào sw.js sau khi dựng xong. */
function offline(): Plugin {
  return {
    name: "offline",
    apply: "build",
    closeBundle() {
      const root = join(import.meta.dirname, "dist");
      const walk = (d: string): string[] => readdirSync(d).flatMap((f) => (statSync(join(d, f)).isDirectory() ? walk(join(d, f)) : [relative(root, join(d, f)).replaceAll("\\", "/")]));
      // trình duyệt nào mở được app cũng đọc được woff2
      const files = walk(root).filter((f) => !f.startsWith("a/") && !/\.(woff|map)$/.test(f) && f !== "sw.js");
      const hash = createHash("sha256");
      for (const f of files) hash.update(f).update(readFileSync(join(root, f)));
      const sw = readFileSync(join(import.meta.dirname, "src/sw.js"), "utf8");
      writeFileSync(join(root, "sw.js"), sw.replace("__VERSION__", hash.digest("hex").slice(0, 12)).replace("__FILES__", JSON.stringify(["./", ...files])));
    },
  };
}

export default defineConfig({
  // đường dẫn tương đối để chạy được trong thư mục con của GitHub Pages
  base: "./",
  plugins: [preact(), offline()],
  build: { target: "es2022", assetsInlineLimit: 0 },
  test: { include: ["test/**/*.test.ts"] },
} as Parameters<typeof defineConfig>[0]);
