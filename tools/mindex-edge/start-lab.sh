#!/bin/sh
set -eu
cd "$(dirname "$0")"
umask 077
lab=$(mktemp -d /private/tmp/mindex-lab-XXXXXX)
echo "$lab"
printf 'LAB_KEY=%s\n' "$(openssl rand -hex 32)" > "$lab/.dev.vars"
openssl req -newkey rsa:2048 -nodes -x509 -days 1 -subj /CN=127.0.0.1 -keyout "$lab/key" -out "$lab/cert" 2>/dev/null
cp lab.jsonc lab.mjs lab-remote.mjs remote-state.mjs lab-video.mjs bridge.mjs direct.mjs operations.mjs api.mjs "$lab/"
if [ "${1:-}" = "--r2" ]; then
  node -e 'const fs=require("node:fs"),path=process.argv[1],config=JSON.parse(fs.readFileSync(path));config.r2_buckets=[{binding:"VIDEO",bucket_name:"mindex-contract-lab-141",preview_bucket_name:"mindex-contract-lab-141"}];fs.writeFileSync(path,JSON.stringify(config))' "$lab/lab.jsonc"
fi
exec ./cf-mindex dev --config "$lab/lab.jsonc" --remote --ip 127.0.0.1 --port 18691 --inspector-port 18692 --no-show-interactive-dev-session --no-live-reload
