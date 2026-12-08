#!/bin/bash
# Gebruik: tools/encode.sh <framesmap> <audio.wav> <uit.mp4> [LUFS=-14]
set -e
ffmpeg -y -loglevel error -framerate 30 -i "$1/f_%04d.jpg" -i "$2" -af "loudnorm=I=${4:--14}:TP=-1.5:LRA=11" \
 -c:v libx264 -preset medium -crf 21 -maxrate 9M -bufsize 18M -pix_fmt yuv420p -profile:v high -movflags +faststart \
 -c:a aac -b:a 192k -shortest "tmp_$(basename $3)" && mv "tmp_$(basename $3)" "$3"
ls -la "$3"
