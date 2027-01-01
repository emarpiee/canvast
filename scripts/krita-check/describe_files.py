# Each .kra in a folder opened in the original painting app (its script runner, see check.sh) and described as JSON beside it
# (<file>.json): the document's size, colour model, depth and profile, and every node with its kind, name, properties, colour space,
# bounds and a hash of its pixels; its merged picture exported beside it as <file>.png, as the original draws it.
# Arguments: the folder.
import hashlib
import json
import os
import re
from krita import Krita, InfoObject


def node_info(n):
    d = {
        "type": n.type(), "name": n.name(), "visible": n.visible(), "locked": n.locked(), "alphaLocked": n.alphaLocked(),
        "inheritAlpha": n.inheritAlpha(), "opacity": n.opacity(), "blend": n.blendingMode(), "label": n.colorLabel(),
        "model": n.colorModel(), "depth": n.colorDepth(), "profile": n.colorProfile(),
    }
    b = n.bounds()
    d["bounds"] = [b.x(), b.y(), b.width(), b.height()]
    if hasattr(n, "layerStyleToAsl"):
        d["style"] = len(n.layerStyleToAsl() or "") > 0
    if n.type() == "grouplayer":
        d["passThrough"] = n.passThroughMode()
    # (what each node draws, whatever its kind: a hash of its projection, to see one that changed)
    if b.width() > 0 and b.height() > 0 and hasattr(n, "projectionPixelData"):
        d["drawn"] = hashlib.md5(bytes(n.projectionPixelData(b.x(), b.y(), b.width(), b.height()))).hexdigest()
    if n.type() in ("paintlayer", "transparencymask", "selectionmask", "filtermask") and b.width() > 0 and b.height() > 0:
        d["pixels"] = hashlib.md5(bytes(n.pixelData(b.x(), b.y(), b.width(), b.height()))).hexdigest()
    if n.type() == "vectorlayer":
        d["shapes"] = []
        for sh in n.shapes():
            bb = sh.boundingBox()
            svg = sh.toSvg() if hasattr(sh, "toSvg") else ""
            look = {}
            for k in ("fill", "stroke", "stroke-width", "stroke-dasharray", "rx"):
                m = re.search(r'\s' + k + r'="([^"]*)"', svg)
                if m:
                    look[k] = m.group(1)
            look["gradient"] = "Gradient" in svg
            d["shapes"].append({"type": sh.type(), "name": sh.name(), "text": "<text" in svg, "box": [round(bb.x()), round(bb.y()), round(bb.width()), round(bb.height())], "look": look})
    d["children"] = [node_info(c) for c in n.childNodes()]
    return d


def main(args):
    folder = args[0]
    app = Krita.instance()
    app.setBatchmode(True)
    for f in sorted(os.listdir(folder)):
        if not f.endswith(".kra"):
            continue
        path = os.path.join(folder, f)
        doc = app.openDocument(path)
        if doc is None:
            print("could not open", f, flush=True)
            json.dump({"error": "could not open"}, open(path + ".json", "w"))
            continue
        doc.setBatchmode(True)
        doc.waitForDone()
        doc.refreshProjection()
        out = {"width": doc.width(), "height": doc.height(), "model": doc.colorModel(), "depth": doc.colorDepth(), "profile": doc.colorProfile(),
               "nodes": [node_info(c) for c in doc.rootNode().childNodes()]}
        json.dump(out, open(path + ".json", "w"), indent=1)
        doc.exportImage(path + ".png", InfoObject())
        print("described", f, flush=True)
        doc.close()
