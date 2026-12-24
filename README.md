# App học tiếng Nhật

Web app miễn phí cho người Việt từ 18 tuổi. Cài được lên điện thoại và máy tính, học được khi mất mạng, không cần tài khoản.

Có gì trong app: bảng kana, bài học theo cấp JLPT, kanji kèm âm Hán Việt, ngữ pháp, ôn ngắt quãng (FSRS), tập viết theo nét, truyện ngắn, chấm phát âm và trọng âm ngay trên máy, hội thoại mẫu, nói tự do với AI.

## Chạy thử trên máy

Cần Node.js 22 trở lên.

```
npm install
npm run dev
```

`npm test` kiểm tra dữ liệu và phần lõi. `npm run build` dựng bản phát hành vào thư mục `dist`.

## Đưa lên GitHub Pages

1. Đẩy mã lên một repo **Public**.
2. Vào **Settings > Pages**, mục **Source** chọn **GitHub Actions**.
3. Mỗi lần đẩy lên nhánh mặc định của repo, tệp `.github/workflows/pages.yml` tự kiểm tra, dựng và đăng app ở `https://<tên>.github.io/<repo>/`.

App dùng đường dẫn tương đối nên chạy được trong thư mục con.

## Bật phần nói với AI (tùy chọn, miễn phí)

GitHub Pages không giấu được khóa API, nên mã nguồn không chứa khóa nào. Thay vào đó bạn dựng một máy chủ nhỏ trên Cloudflare Workers:

1. Tạo tài khoản Cloudflare miễn phí.
2. `worker/wrangler.toml` đã ghi sẵn `https://dasai200530-png.github.io` trong `ORIGINS`. Nếu bạn sao chép app sang tài khoản khác, hãy đổi thành tên GitHub của bạn.
3. Chạy `cd worker` rồi `npx wrangler deploy`. Lệnh in ra địa chỉ dạng `https://ai-tieng-nhat.<tên>.workers.dev`.
4. Mở app, vào **Cài đặt > Nối AI**, dán địa chỉ đó.

Nên đặt thêm mã mời để người lạ không dùng hết lượt của bạn: chạy `npx wrangler secret put MA_MOI`, rồi dán địa chỉ kèm mã vào app: `https://…workers.dev?ma=mã-của-bạn`. Kiểm tra `ORIGINS` chỉ chặn được trang web khác, không chặn được người cố tình gọi thẳng.

Gói miễn phí của Workers AI có giới hạn mỗi ngày. Hết lượt thì app báo và chuyển sang hội thoại mẫu.

## Dữ liệu

Phần soạn tay nằm trong `data/src`. Muốn dựng lại, đặt các bộ dữ liệu mở vào thư mục `OPEN_DATA` rồi chạy `sh data/build.sh` (cần Python 3, ffmpeg, `pip install pyopenjtalk-plus numpy`).

Giọng máy do [VOICEVOX CORE](https://github.com/VOICEVOX/voicevox_core) 0.16.4 tạo ra. Cài tệp `.whl` ở trang phát hành của họ, rồi đặt `voicevox_onnxruntime`, `open_jtalk_dic_utf_8-1.11`, `0.vvm`, `15.vvm` (voicevox_vvm 0.16.1) vào thư mục `VOICEVOX_DIR`.

Nghĩa tiếng Việt, câu mẫu, giải thích, truyện và hội thoại được soạn bằng AI, chưa có giáo viên hay người Nhật duyệt. Cách chấm phát âm chưa thử với giọng người Việt thật.

Nguồn và giấy phép của từng bộ dữ liệu: xem [NGUON.md](NGUON.md).
