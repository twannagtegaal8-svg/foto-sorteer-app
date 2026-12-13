#!/bin/bash
# Dagelijkse 3D-advertentie in drie stappen. Werkmap: work/<datum>-<slot>/
#   studio3d/make_ad.sh prepare <datum> <slot>   dagplan + pagina + events + audio + contactblad (snel, ~1 min)
#   studio3d/make_ad.sh render  <datum>-<slot>   frames renderen (LANG: 10-25 min; start dit op de achtergrond en lees progress.txt)
#   studio3d/make_ad.sh finish  <datum>-<slot>   encoderen + controles -> work/<dag>/Mapjesmaker-<dag>-<slug>.mp4
set -e
cd "$(dirname "$0")/.."
STEP=$1
deps() {
  python3 - <<'PY' || pip install -q --break-system-packages numpy scipy soundfile pedalboard playwright pillow
import numpy, scipy, soundfile, pedalboard, playwright, PIL
PY
  command -v ffmpeg >/dev/null || { echo "ffmpeg ontbreekt"; exit 4; }
  python3 - <<'PY' || { echo "Playwright-browser ontbreekt, installeren..."; python3 -m playwright install chromium; }
import os
from playwright.sync_api import sync_playwright
c = next((p for p in ('/usr/bin/google-chrome','/usr/bin/chromium','/usr/bin/chromium-browser') if os.path.exists(p)), None)
with sync_playwright() as p:
    b = p.chromium.launch(executable_path=c, args=['--no-sandbox']) if c else p.chromium.launch(args=['--no-sandbox']); b.close()
PY
}
case "$STEP" in
prepare)
  DATE=$2; SLOT=$3; D="work/$DATE-$SLOT"; mkdir -p "$D"; deps
  [ -f "$D/config.json" ] || python3 studio3d/daily.py "$DATE" "$SLOT" "$D/config.json"
  python3 studio3d/make_page.py "$D/config.json" "$D/ad.html"
  python3 studio3d/render3d.py events "$D/ad.html" "$D/events.json"
  MUS=$(python3 -c "import json;print(json.load(open('$D/config.json.plan.json'))['muziek'])" 2>/dev/null || echo D)
  [ -n "$MUSIC" ] && MUS=$MUSIC
  export AD_EVENTS="$PWD/$D/events.json" AD_OUT="$PWD/$D/audio"
  python3 studio3d/audio/sfx_music5.py | tail -1
  python3 studio3d/audio/audio6.py "$MUS"
  echo "$MUS" > "$D/music.txt"
  python3 studio3d/render3d.py preview "$D/ad.html" "$D/contact.jpg" 0.3 1.2 2.4 3.3 5.0 6.8 8.0 9.3 11.0 12.4 13.6 15.2 16.2 17.4 --mbk 0
  echo "klaar: bekijk $D/contact.jpg (Read), daarna: studio3d/make_ad.sh render $DATE-$SLOT"
  ;;
render)
  D="work/$2"; deps
  python3 studio3d/render3d.py frames "$D/ad.html" "$D/fr" ${BUDGET:+--budget $BUDGET}
  ;;
finish)
  D="work/$2"; MUS=$(cat "$D/music.txt"); N=$(ls "$D"/fr/f_*.jpg | wc -l)
  [ "$N" -eq 558 ] || { echo "FOUT: $N van 558 frames"; exit 3; }
  SLUG=$(python3 - <<PY
import json,re
p=json.load(open('$D/config.json.plan.json')); s=re.sub(r'[^a-z0-9]+','-',p['hook'].lower().replace('ë','e').replace('ü','u').replace('’','')).strip('-')[:40]
print(s)
PY
)
  OUT="$D/Mapjesmaker-$2-$SLUG.mp4"; TMP="$D/_tmp.mp4"
  ffmpeg -hide_banner -y -loglevel error -framerate 30 -i "$D/fr/f_%04d.jpg" -i "$D/audio/mix_$MUS.wav" \
    -map 0:v -map 1:a -c:v libx264 -preset veryfast -crf 18 -maxrate 16M -bufsize 32M -pix_fmt yuv420p -profile:v high -movflags +faststart \
    -af "alimiter=limit=0.9:level=disabled,loudnorm=I=-14:TP=-1.5:LRA=9,alimiter=limit=0.84:level=disabled,aresample=48000" \
    -c:a aac -b:a 192k -ar 48000 -t 18.6 "$TMP"
  mv "$TMP" "$OUT"
  ffprobe -v error -show_entries stream=codec_name,width,height,r_frame_rate,duration -of csv=p=0 "$OUT"
  ffmpeg -hide_banner -nostats -i "$OUT" -af ebur128=peak=true -f null - 2>&1 | grep -A12 "Summary" | grep -E "I:|Peak:" || true
  ffmpeg -v error -i "$OUT" -f null - && echo "decode OK"; ls -la "$OUT"; echo "$OUT"
  ;;
*) echo "gebruik: make_ad.sh prepare <datum> <slot> | render <datum>-<slot> | finish <datum>-<slot>"; exit 1;;
esac
