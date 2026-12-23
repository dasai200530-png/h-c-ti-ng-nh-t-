#!/bin/sh
# Dựng lại toàn bộ dữ liệu và âm thanh. Cần các bộ dữ liệu mở trong $OPEN_DATA (xem README).
set -e
cd "$(dirname "$0")/.."
python3 data/step0_voices.py          # tìm bản ghi âm người thật
python3 data/step1_speech.py          # đọc câu, trọng âm, giọng máy
[ -n "$SKIP_EVAL" ] || sh data/eval_all.sh  # chọn bản ghi âm người thật đủ tốt
python3 data/compose.py plan          # chia bài, liệt kê âm thanh cần đóng gói
node data/step2_pack.mjs              # nén thành gói
python3 data/compose.py final         # ghi public/data
npx vitest run test/data.test.ts
