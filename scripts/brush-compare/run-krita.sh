#!/usr/bin/env bash
# The reference half of the brush comparison, on a GitHub runner only (it downloads Krita and writes its settings in this machine's
# home folder): the newest stable Krita AppImage, the default presets of src/painting/default-brushes.bundle given to it as loose
# resources (named cmp_<file>, so its own copies of them are not picked), its plugin (krita-plugin/) turned on, run under xvfb.
# Writes compare-out/krita/<preset>.png and compare-out/krita/log.txt.
set -euo pipefail
here="$(cd "$(dirname "$0")" && pwd)"
root="$(cd "$here/../.." && pwd)"
work="$root/compare-out"
mkdir -p "$work/krita" "$work/tmp"

ver="$(curl -fsSL https://download.kde.org/stable/krita/ | grep -oE 'href="[0-9]+\.[0-9]+\.[0-9]+/' | grep -oE '[0-9]+\.[0-9]+\.[0-9]+' | sort -V | tail -1)"
file="$(curl -fsSL "https://download.kde.org/stable/krita/$ver/" | grep -oE "krita-$ver-x86_64\.AppImage\"" | head -1 | tr -d '"')"
echo "Krita $ver: $file"
curl -fsSL -o "$work/tmp/krita.AppImage" "https://download.kde.org/stable/krita/$ver/$file"
chmod +x "$work/tmp/krita.AppImage"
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
cp -r "$here/krita-plugin/brushcompare" "$res/pykrita/"
cat > "$res/pykrita/brushcompare.desktop" <<'EOF'
[Desktop Entry]
Type=Service
ServiceTypes=Krita/PythonPlugin
X-KDE-Library=brushcompare
X-Python-2-Compatible=false
Name=brushcompare
Comment=Reference strokes for a comparison
EOF
cat > "$HOME/.config/kritarc" <<'EOF'
[python]
enable_brushcompare=true

[General]
showSplash=false
EOF

# (any library the machine still lacks, named before it is started)
ldd "$work/tmp/squashfs-root/usr/bin/krita" | grep "not found" || true
export COMPARE_OUT="$work/krita" COMPARE_LIST="$work/tmp/list.txt"
timeout 1500 xvfb-run -a -s "-screen 0 1600x1000x24" "$work/tmp/squashfs-root/AppRun" --nosplash || echo "krita ended: $?"
cat "$work/krita/log.txt" || echo "no log"
ls "$work/krita" | wc -l
