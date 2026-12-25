# Times brush strokes inside Krita for scripts/bench-brushes.mjs (a Python plugin it loads at start, set up by
# scripts/brush-compare/run-krita.sh with PLUGIN=brushbench on a GitHub runner, never on a person's own Krita). On a painting of
# $BENCH_W x $BENCH_H: for every preset named in $BENCH_PRESETS (comma separated) and every size in $BENCH_SIZES, the path of
# $BENCH_PATH (a JSON list of [x, y] points) painted as one stroke on a new layer, black, at full pressure, and timed from the call
# until Krita has finished it. Each result is one JSON line in $COMPARE_OUT/log.txt. Then Krita quits.
import os, json, time, traceback
from krita import Krita, Extension, ManagedColor

try:
    from PyQt5.QtCore import QTimer, QPointF, QPoint
    from PyQt5.QtGui import QPainterPath
except ImportError:
    from PyQt6.QtCore import QTimer, QPointF, QPoint
    from PyQt6.QtGui import QPainterPath

OUT = os.environ.get("COMPARE_OUT", "/tmp/bench-krita")
LOG = os.path.join(OUT, "log.txt")


def log(*a):
    with open(LOG, "a") as f:
        f.write(" ".join(str(x) for x in a) + "\n")


def run():
    try:
        os.makedirs(OUT, exist_ok=True)
        app = Krita.instance()
        W, H = int(os.environ.get("BENCH_W", "4000")), int(os.environ.get("BENCH_H", "3000"))
        names = [n for n in os.environ.get("BENCH_PRESETS", "").split(",") if n]
        sizes = [int(s) for s in os.environ.get("BENCH_SIZES", "20,100,300,600,1000").split(",") if s]
        pts = json.load(open(os.environ["BENCH_PATH"]))
        presets = {}
        for r in app.resources("preset").values():
            presets[os.path.basename(r.filename())] = r
        doc = app.createDocument(W, H, "bench", "RGBA", "U8", "", 72.0)
        view = app.activeWindow().addView(doc)
        black = ManagedColor("RGBA", "U8", "")
        black.setComponents([0.0, 0.0, 0.0, 1.0])
        path = QPainterPath(QPointF(pts[0][0], pts[0][1]))
        for x, y in pts[1:]:
            path.lineTo(QPointF(x, y))
        log(json.dumps({"app": "krita", "version": app.version(), "presets": len(presets), "points": len(pts)}))
        for name in names:
            r = presets.get("cmp_" + name) or presets.get(name)
            if r is None:
                log(json.dumps({"app": "krita", "preset": name, "missing": True}))
                continue
            for size in sizes:
                node = doc.createNode("bench", "paintlayer")
                doc.rootNode().addChildNode(node, None)
                doc.setActiveNode(node)
                doc.waitForDone()
                view.setCurrentBrushPreset(r)
                view.setForeGroundColor(black)
                view.setBrushSize(float(size))
                view.setPaintingOpacity(1.0)
                t0 = time.perf_counter()
                how = "path"
                try:
                    node.paintPath(path)
                except Exception:
                    # (an older Krita without paintPath: the same points as short lines, each its own stroke)
                    how = "lines"
                    for (x0, y0), (x1, y1) in zip(pts, pts[1:]):
                        try:
                            node.paintLine(QPointF(x0, y0), QPointF(x1, y1), 1.0, 1.0)
                        except TypeError:
                            node.paintLine(QPoint(int(x0), int(y0)), QPoint(int(x1), int(y1)), 1.0, 1.0)
                doc.waitForDone()
                ms = (time.perf_counter() - t0) * 1000
                log(json.dumps({"app": "krita", "preset": name, "size": size, "asked": size, "got": view.brushSize(), "ms": round(ms, 1), "how": how}))
                node.remove()
                doc.waitForDone()
    except Exception:
        log(traceback.format_exc())
    finally:
        log("end")
        os._exit(0)


class BrushBench(Extension):
    def setup(self):
        Krita.instance().notifier().windowCreated.connect(lambda: QTimer.singleShot(8000, run))

    def createActions(self, window):
        pass


Krita.instance().addExtension(BrushBench(Krita.instance()))
