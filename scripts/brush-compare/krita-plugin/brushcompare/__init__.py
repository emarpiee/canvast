# Paints the reference strokes for scripts/brush-compare/compare.mjs inside Krita (a Python plugin it loads at start, set up by
# scripts/brush-compare/run-krita.sh on a GitHub runner, never on a person's own Krita). For every preset file named in
# $COMPARE_LIST: the same starting picture (white at the left, colour stripes at the right), one line across it from light to full
# pressure with the preset at its own size and black, and the layer's pixels written as a PNG to $COMPARE_OUT/<preset>.png.
# Then Krita quits.
import os, struct, zlib, traceback
from krita import Krita, Extension, ManagedColor

try:
    from PyQt5.QtCore import QTimer, QPointF, QPoint
except ImportError:
    from PyQt6.QtCore import QTimer, QPointF, QPoint

W, H = 1000, 300
STRIPES = [(500, (208, 48, 48)), (600, (240, 208, 64)), (700, (48, 80, 192)), (800, (48, 160, 80)), (900, (32, 32, 32))]
LINE = ((40, 150), (960, 150), 0.1, 1.0)
OUT = os.environ.get("COMPARE_OUT", "/tmp/compare-krita")
LOG = os.path.join(OUT, "log.txt")


def log(*a):
    with open(LOG, "a") as f:
        f.write(" ".join(str(x) for x in a) + "\n")


def base_bgra():
    row = bytearray()
    for x in range(W):
        c = (255, 255, 255)
        for x0, col in STRIPES:
            if x >= x0:
                c = col
        row += bytes((c[2], c[1], c[0], 255))
    return bytes(row) * H


def write_png(path, bgra):
    raw = bytearray()
    for y in range(H):
        raw.append(0)
        line = bgra[y * W * 4:(y + 1) * W * 4]
        for i in range(0, len(line), 4):
            raw += bytes((line[i + 2], line[i + 1], line[i], line[i + 3]))

    def chunk(t, d):
        return struct.pack(">I", len(d)) + t + d + struct.pack(">I", zlib.crc32(t + d) & 0xFFFFFFFF)

    png = b"\x89PNG\r\n\x1a\n" + chunk(b"IHDR", struct.pack(">IIBBBBB", W, H, 8, 6, 0, 0, 0)) + chunk(b"IDAT", zlib.compress(bytes(raw), 6)) + chunk(b"IEND", b"")
    with open(path, "wb") as f:
        f.write(png)


def run():
    try:
        os.makedirs(OUT, exist_ok=True)
        app = Krita.instance()
        names = [n.strip() for n in open(os.environ["COMPARE_LIST"]).read().split("\n") if n.strip()]
        presets = {}
        for r in app.resources("preset").values():
            presets[os.path.basename(r.filename())] = r
        log("presets known", len(presets), "asked", len(names))
        doc = app.createDocument(W, H, "compare", "RGBA", "U8", "", 72.0)
        win = app.activeWindow()
        view = win.addView(doc)
        node = doc.createNode("paint", "paintlayer")
        doc.rootNode().addChildNode(node, None)
        doc.setActiveNode(node)
        black = ManagedColor("RGBA", "U8", "")
        black.setComponents([0.0, 0.0, 0.0, 1.0])
        base = base_bgra()
        for name in names:
            r = presets.get("cmp_" + name) or presets.get(name)
            if r is None:
                log("missing", name)
                continue
            node.setPixelData(base, 0, 0, W, H)
            doc.waitForDone()
            view.setCurrentBrushPreset(r)
            view.setForeGroundColor(black)
            (x0, y0), (x1, y1), p0, p1 = LINE
            # (5.3 takes whole pixels, older versions points: whichever this one takes)
            try:
                node.paintLine(QPointF(x0, y0), QPointF(x1, y1), p0, p1)
            except TypeError:
                node.paintLine(QPoint(int(x0), int(y0)), QPoint(int(x1), int(y1)), p0, p1)
            doc.waitForDone()
            doc.refreshProjection()
            write_png(os.path.join(OUT, name.replace(".kpp", ".png")), bytes(node.pixelData(0, 0, W, H)))
            log("done", name, "size", view.brushSize())
    except Exception:
        log(traceback.format_exc())
    finally:
        log("end")
        os._exit(0)


class BrushCompare(Extension):
    def setup(self):
        Krita.instance().notifier().windowCreated.connect(lambda: QTimer.singleShot(8000, run))

    def createActions(self, window):
        pass


Krita.instance().addExtension(BrushCompare(Krita.instance()))
