#!/bin/sh
# Chạy eval_pron.mjs trên mọi lõi CPU rồi gộp thành human.json
set -e
cd "$(dirname "$0")/.."
W="${WORK_DIR:-/tmp/work}"
N=$(nproc)
rm -f "$W"/human.[0-9]*.json
pids=""
for i in $(seq 0 $((N - 1))); do SHARD=$i/$N node data/eval_pron.mjs & pids="$pids $!"; done
for p in $pids; do wait "$p"; done
node -e 'const f=require("fs"),[w,n]=process.argv.slice(1),o={};for(let i=0;i<n;i++)Object.assign(o,JSON.parse(f.readFileSync(`${w}/human.${i}.json`)));f.writeFileSync(w+"/human.json",JSON.stringify(o));console.log("bản ghi người thật:",Object.keys(o).length)' "$W" "$N"
