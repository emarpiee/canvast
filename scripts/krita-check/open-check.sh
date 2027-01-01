#!/usr/bin/env bash
# Each .kra in a folder opened in the original painting app's own window, as a person opens it (on a screen of its own, Xvfb), to see
# whether it shows its "There were problems opening" window: <file>.open.txt gets the windows it showed (their titles: its main window
# and that message are both titled with the app's name, so a second window is a message) and <file>.open.png a picture of the screen.
# Usage: open-check.sh <the app's unpacked AppImage folder> <folder of .kra files>
set -u
APP=$1
DIR=$2
# (on the screen check.sh started, DISPLAY, with the AppImage's Python: KRITA_PYHOME, KRITA_PYPATH)
for f in "$DIR"/*.kra; do
  b=$(basename "$f")
  echo "opening $b"
  export HOME=$(mktemp -d)
  PYTHONHOME="$KRITA_PYHOME" PYTHONPATH="$KRITA_PYPATH" "$APP/AppRun" --nosplash "$f" >"$f.open.log" 2>&1 &
  KPID=$!
  # (until its window is up, at most 60 s; then a moment for the painting to load and its messages to show)
  for i in $(seq 1 60); do
    sleep 1
    if timeout 5 xwininfo -root -children 2>/dev/null | grep -q '"Krita"'; then break; fi
  done
  sleep 12
  # (the windows on the screen, as its top-level windows' titles: xwininfo lists each as  0x… "title": (…))
  : >"$f.open.txt"
  for w in $(timeout 5 xwininfo -root -children 2>/dev/null | grep -oE '^\s+0x[0-9a-f]+ "' | grep -oE '0x[0-9a-f]+'); do
    timeout 5 xwininfo -id "$w" 2>/dev/null | grep -q "IsViewable" && timeout 5 xwininfo -id "$w" | sed -nE 's/^xwininfo: Window id: 0x[0-9a-f]+ "(.*)"$/window: \1/p' >>"$f.open.txt"
  done
  timeout 20 import -window root "$f.open.png" 2>/dev/null || true
  kill $KPID 2>/dev/null
  sleep 2
  kill -9 $KPID 2>/dev/null
  pkill -9 -f "usr/bin/krita" 2>/dev/null
  echo "$b: $(tr '\n' '|' <"$f.open.txt")"
  grep -v -E "^\s*$|krita.db.migration" "$f.open.log" | tail -15 | sed 's/^/    /'
done
exit 0
