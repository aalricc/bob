#!/bin/sh
# Renders the 35 s promo to out/bob-promo-35s.mp4 at -16 LUFS.
# With the real app capture (a 400x860 screen recording in public/): sh render.sh capture.mp4
set -e
cd "$(dirname "$0")"
PROPS='{}'
[ -n "$1" ] && PROPS="{\"capture\":\"$1\"}"
npx remotion render Promo out/raw.mp4 --crf 16 --props="$PROPS" --log=error
J=$(ffmpeg -hide_banner -i out/raw.mp4 -af loudnorm=I=-16:TP=-1.5:LRA=11:print_format=json -f null - 2>&1 | sed -n '/^{/,/^}/p')
M=$(echo "$J" | node -e 'let s="";process.stdin.on("data",d=>s+=d).on("end",()=>{const j=JSON.parse(s);console.log(`measured_I=${j.input_i}:measured_TP=${j.input_tp}:measured_LRA=${j.input_lra}:measured_thresh=${j.input_thresh}:offset=${j.target_offset}`)})')
ffmpeg -v error -y -i out/raw.mp4 -c:v copy -af "loudnorm=I=-16:TP=-1.5:LRA=11:${M}:linear=true" -ar 48000 -c:a aac -b:a 192k out/bob-promo-35s.mp4
echo "out/bob-promo-35s.mp4"
