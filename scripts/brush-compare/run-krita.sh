#!/usr/bin/env bash
# The reference half of the brush comparison, on a GitHub runner only (it downloads Krita and writes its settings in this machine's
# home folder): the newest stable Krita 5 AppImage, the default presets of src/painting/default-brushes.bundle given to it as loose
# resources (named cmp_<file>, so its own copies of them are not picked), its plugin (krita-plugin/) turned on, run under xvfb.
# Writes compare-out/krita/<preset>.png and compare-out/krita/log.txt.
# BUNDLES_ONLY=1: only the original's own bundles it comes with (RGBA brushes, Krita 4 resources) kept in compare-out/tmp/extra.
# PLUGIN=<folder of krita-plugin/>: another plugin run in its place (brushbench: scripts/bench-brushes.mjs's timings, in log.txt).
set -euo pipefail
here="$(cd "$(dirname "$0")" && pwd)"
root="$(cd "$here/../.." && pwd)"
work="$root/compare-out"
mkdir -p "$work/krita" "$work/tmp"

# (the newest 5.x, as most artists use it)
ver="$(curl -fsSL https://download.kde.org/stable/krita/ | grep -oE 'href="5\.[0-9]+\.[0-9]+/' | grep -oE '[0-9]+\.[0-9]+\.[0-9]+' | sort -V | tail -1)"
file="$(curl -fsSL "https://download.kde.org/stable/krita/$ver/" | grep -oE "krita-$ver-x86_64\.AppImage\"" | head -1 | tr -d '"')"
echo "Krita $ver: $file"
curl -fsSL -o "$work/tmp/krita.AppImage" "https://download.kde.org/stable/krita/$ver/$file"
chmod +x "$work/tmp/krita.AppImage"
if [ -n "${BUNDLES_ONLY:-}" ]; then
  (cd "$work/tmp" && ./krita.AppImage --appimage-extract 'usr/share/krita/bundles/*' >/dev/null)
  mkdir -p "$work/tmp/extra"
  for b in RGBA_brushes Krita_4_Default_Resources; do cp "$work/tmp/squashfs-root/usr/share/krita/bundles/$b.bundle" "$work/tmp/extra/" || echo "no $b.bundle"; done
  exit 0
fi
(cd "$work/tmp" && ./krita.AppImage --appimage-extract >/dev/null)

res="$HOME/.local/share/krita"
mkdir -p "$res/paintoppresets" "$res/brushes" "$res/patterns" "$res/pykrita" "$HOME/.config"
(cd "$work/tmp" && rm -rf bundle && mkdir bundle && cd bundle && unzip -q "$root/src/painting/default-brushes.bundle")
: > "$work/tmp/list.txt"
for f in "$work/tmp/bundle/paintoppresets/"*.kpp; do
  n="$(basename "$f")"
  cp "$f" "$res/paintoppresets/cmp_$n"
  echo "$n" >> "$work/tmp/list.txt"
done
cp -n "$work/tmp/bundle/brushes/"* "$res/brushes/" 2>/dev/null || true
cp -n "$work/tmp/bundle/patterns/"* "$res/patterns/" 2>/dev/null || true
# (the original's other bundles it comes with: the RGBA brushes (Impasto and the other thick paints) and the Krita 4 resources their
# tips and textures come from; their presets compared too, and the bundles kept in compare-out/tmp/extra for canvast to bring in)
# (and any other bundle already put in compare-out/tmp/extra before this runs: a brush set of its own, its presets compared too)
extra="$work/tmp/extra"
mkdir -p "$extra"
for b in RGBA_brushes Krita_4_Default_Resources; do
  f="$work/tmp/squashfs-root/usr/share/krita/bundles/$b.bundle"
  if [ -f "$f" ]; then cp "$f" "$extra/"; else echo "no $b.bundle in this Krita"; fi
done
for b in "$extra"/*.bundle; do
  [ -f "$b" ] || continue
  d="$work/tmp/x-$(basename "$b" .bundle)"
  rm -rf "$d" && mkdir -p "$d" && (cd "$d" && unzip -q "$b")
  cp -n "$d/brushes/"* "$res/brushes/" 2>/dev/null || true
  cp -n "$d/patterns/"* "$res/patterns/" 2>/dev/null || true
done
# (copies of some presets with one setting off, scripts/brush-compare/variants.json, to find which setting paints apart)
rm -rf "$work/tmp/x-cmp-variants"
node "$here/variants.mjs" "$work/tmp" "$work/tmp/x-cmp-variants"
(cd "$work/tmp/x-cmp-variants" && zip -qr "$extra/cmp-variants.bundle" paintoppresets)
for f in "$work/tmp/x-"*/paintoppresets/*.kpp; do
  [ -f "$f" ] || continue
  case "$f" in *x-Krita_4_Default_Resources/*) continue ;; esac
  n="$(basename "$f")"
  cp "$f" "$res/paintoppresets/cmp_$n"
  echo "$n" >> "$work/tmp/list.txt"
done
plugin="${PLUGIN:-brushcompare}"
cp -r "$here/krita-plugin/$plugin" "$res/pykrita/"
cat > "$res/pykrita/$plugin.desktop" <<EOF
[Desktop Entry]
Type=Service
ServiceTypes=Krita/PythonPlugin
X-KDE-Library=$plugin
X-Python-2-Compatible=false
Name=$plugin
Comment=Run on a GitHub runner by scripts/brush-compare/run-krita.sh
EOF
cat > "$HOME/.config/kritarc" <<EOF
[python]
enable_$plugin=true

[General]
showSplash=false
EOF

# (any library the machine still lacks, named before it is started)
ldd "$work/tmp/squashfs-root/usr/bin/krita" | grep "not found" || true
export COMPARE_OUT="$work/krita" COMPARE_LIST="$work/tmp/list.txt"
# (unpacked, its launcher sets only the library path: its Python is told where its own files are, or it stops before the plugin runs)
export APPDIR="$work/tmp/squashfs-root" PYTHONHOME="$work/tmp/squashfs-root/usr"
timeout 1500 xvfb-run -a -s "-screen 0 1600x1000x24" "$work/tmp/squashfs-root/AppRun" --nosplash || echo "krita ended: $?"
cat "$work/krita/log.txt" || echo "no log"
ls "$work/krita" | wc -l
