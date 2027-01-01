#!/usr/bin/env bash
# The .kra check against the original painting app itself (its official AppImage, unpacked): it makes its own files of every kind
# (make_files.py), canvast opens, changes and saves them and saves its own (canvast-save.mjs), the original opens every file in its
# window to see whether it warns (open-check.sh) and describes what it reads (describe_files.py), and compare.mjs writes the report.
# Run by the "Krita check" workflow. Usage: check.sh <unpacked AppImage folder> <work folder>
set -u
APP=$(realpath "$1")
WORK=$(realpath -m "$2")
HERE=$(dirname "$(realpath "$0")")
mkdir -p "$WORK/made" "$WORK/all"
# (its script runner, with the AppImage's own libraries and Python, a throwaway home each time)
# (the AppImage's own start-up hooks give the rest of its set-up: they are read, then the script's folder is added to Python's path)
runner() {
  timeout 900 env -i PATH="$PATH" HOME="$(mktemp -d)" DISPLAY="${DISPLAY:-}" bash -c '
    export APPDIR="$1"; for h in "$APPDIR"/apprun-hooks/*.sh; do [ -f "$h" ] && . "$h"; done
    export LD_LIBRARY_PATH="$APPDIR/usr/lib:$APPDIR/usr/lib/x86_64-linux-gnu:${LD_LIBRARY_PATH:-}"
    export PYTHONPATH="$2:${PYTHONPATH:-}" QT_QPA_PLATFORM=offscreen
    exec "$APPDIR/usr/bin/kritarunner" -s "$3" -f main "$4"' _ "$APP" "$HERE" "$1" "$2" 2>&1 | grep -v "^\s*$" | tail -60
}
echo "== the AppImage's hooks"; ls "$APP"; for h in "$APP"/apprun-hooks/*.sh; do echo "--- $h"; cat "$h"; done
echo "== the original makes its files"
runner make_files "$WORK/made"
ls -la "$WORK/made"
echo "== canvast opens, changes and saves them, and saves its own"
node "$HERE/canvast-save.mjs" "$WORK/made" "$WORK/all"
cp "$WORK"/made/k-*.kra "$WORK/all/"
echo "== the original opens each one in its window"
"$HERE/open-check.sh" "$APP" "$WORK/all"
echo "== the original describes each one"
runner describe_files "$WORK/all"
echo "== the report"
node "$HERE/compare.mjs" "$WORK/all"
