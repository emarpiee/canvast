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
runner() {
  HOME=$(mktemp -d) APPDIR="$APP" LD_LIBRARY_PATH="$APP/usr/lib:$APP/usr/lib/x86_64-linux-gnu:${LD_LIBRARY_PATH:-}" \
    QT_PLUGIN_PATH="$APP/usr/plugins:$APP/usr/lib/plugins" PYTHONHOME="$APP/usr" PYTHONPATH="$HERE:$(ls -d "$APP"/usr/lib/python3* 2>/dev/null | head -1):$(ls -d "$APP"/usr/lib/krita-python-libs 2>/dev/null | head -1)" \
    QT_QPA_PLATFORM=offscreen timeout 900 "$APP/usr/bin/kritarunner" -s "$1" -f main "$2"
}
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
