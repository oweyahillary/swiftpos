#!/bin/bash
# Records, renders and builds the guide of one library of lessons, in watching order (catalogue.cjs):
#   [SKIP=<n>] [TAKE=<n>] bash queue.sh <till|web> <hotels|minimarts> [nocap]
# SKIP: leave out the first n lessons (already done); TAKE: only n lessons from there, so one library can be split over
# chains running side by side (the guide is then left for a run of the whole library, or make-guide.cjs by hand).
# Needs the till (../till-shots/serve.cjs) or the web app (../web-shots/README.md) only when it records (no nocap).
# Log it to ../video/states/training/queue-<surface>-<biz>.log.
SURF=$1; BIZ=$2; NOCAP=$3
case "$SURF/$BIZ" in till/hotels|till/minimarts|web/hotels|web/minimarts) ;; *) echo "usage: [SKIP=n] [TAKE=n] bash queue.sh <till|web> <hotels|minimarts> [nocap]"; exit 1;; esac
cd "$(dirname "$0")"
export BIZ OUT=../video/states/training; LIB=desktop/$BIZ; KEY=$BIZ
[ "$SURF" = web ] && { export SURFACE=web; LIB=web/$BIZ; KEY=web/$BIZ; }
ALL=$(node catalogue.cjs --ids $LIB) || exit 1
IDS=$(echo $ALL | tr ' ' '\n' | tail -n +$((${SKIP:-0} + 1)) | head -n ${TAKE:-100000} | tr '\n' ' ')
echo "== $LIB: $(echo $IDS | wc -w) of $(echo $ALL | wc -w) lessons"
[ -z "$NOCAP" ] && for id in $IDS; do node capture.cjs $id; done
for id in $IDS; do node render.cjs $id 2>&1 | tail -1; done
if [ -z "$TAKE" ]; then
  node make-guide.cjs --env | tail -2
  node ../../../../docs/tools/manual-builder/build.mjs ../../../../docs/training/$LIB/TRAINING-VIDEOS.md | tail -2
fi
echo "== $LIB done"
