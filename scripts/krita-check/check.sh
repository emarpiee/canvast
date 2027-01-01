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
# (one screen for every run of the original, and its Python, which the AppImage keeps in usr/lib/python3.x)
Xvfb :77 -screen 0 1600x1000x24 >/dev/null 2>&1 &
export DISPLAY=:77
sleep 2
PYDIR=$(ls -d "$APP"/usr/lib/python3.* 2>/dev/null | head -1)
echo "== Python of the AppImage: $PYDIR"; ls "$APP/usr/lib" | grep -i -E "python|krita-python" | head
export KRITA_PYHOME="$APP/usr" KRITA_PYPATH="$HERE:$PYDIR:$PYDIR/site-packages:$PYDIR/lib-dynload:$APP/usr/lib/krita-python-libs:$APP/usr/share/krita/pykrita"
# (its script runner, with the AppImage's libraries and Python, a throwaway home each time)
runner() {
  local H; H="$(mktemp -d)"
  # (its own folder for scripts, which its Python looks in)
  mkdir -p "$H/.local/share/krita/pykrita" && cp "$HERE"/*.py "$H/.local/share/krita/pykrita/" && cp "$HERE"/*.py "$APP/usr/share/krita/pykrita/" 2>/dev/null
  HOME="$H" APPDIR="$APP" PYTHONHOME="$KRITA_PYHOME" PYTHONPATH="$KRITA_PYPATH" timeout 600 env LD_LIBRARY_PATH="$APP/usr/lib:$APP/usr/lib/x86_64-linux-gnu" \
    "$APP/usr/bin/kritarunner" -s "$1" -f main "$2" 2>&1 | grep -v -E "^\s*$|krita.db.migration|^krita.general: " | tail -80
}
echo "== the original makes its files"
runner make_files "$WORK/made"
ls -la "$WORK/made"
echo "== the original's shape layer, as it wrote it"
unzip -l "$WORK/made/k-rgba8-every-kind.kra" | grep -i shapelayer
python3 -I -c 'import sys, zipfile
z = zipfile.ZipFile(sys.argv[1])
for n in z.namelist():
    if n.endswith("shapelayer/content.svg"): print(n); print(z.read(n).decode("utf-8", "replace")[:4000])' "$WORK/made/k-rgba8-every-kind.kra"
echo "== canvast opens, changes and saves them, and saves its own"
node "$HERE/canvast-save.mjs" "$WORK/made" "$WORK/all"
cp "$WORK"/made/k-*.kra "$WORK/all/"
echo "== the fill layer, as the original wrote it and as canvast saved it back"
for f in "$WORK"/made/k-rgba8-every-kind.kra "$WORK"/all/k-rgba8-every-kind.saved.kra; do
  python3 -I -c 'import sys, zipfile, re
z = zipfile.ZipFile(sys.argv[1])
doc = z.read("maindoc.xml").decode("utf-8", "replace")
for m in re.finditer(r"<layer [^>]*generatorlayer[^>]*>", doc):
    print(sys.argv[1].split("/")[-1], m.group(0)[:1500])
    fn = re.search(r"filename=\"([^\"]*)\"", m.group(0)).group(1)
    for n in z.namelist():
        if "/layers/" + fn + "." in n or n.endswith("/layers/" + fn):
            print(" ", n, z.getinfo(n).file_size)
            if n.endswith(".filterconfig"): print(z.read(n).decode("utf-8", "replace")[:1500])' "$f"
done
echo "== canvast's shape layers, as it wrote them"
for f in "$WORK"/all/c-vectors.kra "$WORK"/all/c-text.kra "$WORK"/all/c-every-kind.kra; do
  [ -f "$f" ] && python3 -I -c 'import sys, zipfile
z = zipfile.ZipFile(sys.argv[1])
for n in z.namelist():
    if n.endswith("shapelayer/content.svg"): print(sys.argv[1].split("/")[-1], n); print(z.read(n).decode("utf-8", "replace")[:3000])' "$f"
done
# (the picture of canvast's file layer where that layer finds it, beside the painting, by its name in the Library)
# (and the original's own file layer's picture, which its files name by their own path from the painting)
# (canvast's files are in its Paintings folder and the picture at the Library's top, so theirs is one folder up)
cp "$WORK/made/file-layer-picture.png" "$WORK/all/file layer picture.png"
cp "$WORK/made/file-layer-picture.png" "$WORK/file layer picture.png"
cp "$WORK/made/file-layer-picture.png" "$WORK/all/file-layer-picture.png"
for f in "$WORK"/all/*.kra; do echo "$(basename "$f"): $(unzip -p "$f" maindoc.xml 2>/dev/null | grep -a -o 'source="[^"]*"' | tr '\n' ' ')"; done
# (the control: canvast's file with its colour profiles taken out, as canvast wrote them before; the original must warn of it)
python3 -I -c 'import sys, zipfile
src, dst = sys.argv[1:3]
with zipfile.ZipFile(src) as a, zipfile.ZipFile(dst, "w") as b:
    for i in a.infolist():
        if not (i.filename.endswith(".icc") or i.filename.endswith("/annotations/icc")):
            b.writestr(i, a.read(i.filename))' "$WORK/all/c-every-kind.saved.kra" "$WORK/all/control-no-profiles.kra"
# (canvast's own picture of each of its files, to hold against the original's picture of it)
for f in "$WORK"/all/c-*.kra; do python3 -I -c 'import sys, zipfile; open(sys.argv[2], "wb").write(zipfile.ZipFile(sys.argv[1]).read("mergedimage.png"))' "$f" "$f.canvast.png"; done
echo "== the original opens each one in its window"
"$HERE/open-check.sh" "$APP" "$WORK/all"
echo "== the original describes each one"
runner describe_files "$WORK/all"
echo "== the report"
node "$HERE/compare.mjs" "$WORK/all"
