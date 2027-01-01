# The original painting app's own .kra files for the check (run by its script runner, see check.sh): one painting with every kind of
# layer and mask and every layer property, in 8-bit RGBA under the default profile, and smaller ones in the other colour models and
# depths and under another profile. Each file gets a picture it is expected to show (painted squares in several colours).
# Arguments: the folder to write into.
import os
from krita import Krita, InfoObject, Selection

SIZE = 256


def rect(doc, node, x, y, w, h, bgra):
    """A filled square on an 8-bit RGBA node (bytes blue, green, red, alpha)."""
    node.setPixelData(bytes(bgra) * (w * h), x, y, w, h)


def sel(x, y, w, h, value=255):
    s = Selection()
    s.select(x, y, w, h, value)
    return s


def every_kind(doc, folder):
    app = Krita.instance()
    root = doc.rootNode()
    base = doc.createNode("Paper", "paintlayer")
    rect(doc, base, 0, 0, SIZE, SIZE, [230, 240, 250, 255])
    root.addChildNode(base, None)
    ink = doc.createNode("Ink", "paintlayer")
    rect(doc, ink, 20, 20, 100, 80, [40, 30, 200, 255])
    ink.setBlendingMode("multiply")
    ink.setOpacity(200)
    ink.setColorLabel(3)
    root.addChildNode(ink, None)
    clipped = doc.createNode("Clipped shade", "paintlayer")
    rect(doc, clipped, 0, 40, SIZE, 30, [0, 160, 0, 255])
    clipped.setInheritAlpha(True)
    root.addChildNode(clipped, None)
    hidden = doc.createNode("Hidden sketch", "paintlayer")
    rect(doc, hidden, 150, 150, 60, 60, [0, 0, 0, 255])
    hidden.setVisible(False)
    root.addChildNode(hidden, None)
    locked = doc.createNode("Locked", "paintlayer")
    rect(doc, locked, 160, 20, 40, 40, [200, 100, 0, 255])
    locked.setLocked(True)
    root.addChildNode(locked, None)
    alpha = doc.createNode("Alpha locked", "paintlayer")
    rect(doc, alpha, 20, 160, 50, 50, [100, 0, 100, 255])
    alpha.setAlphaLocked(True)
    root.addChildNode(alpha, None)
    group = doc.createGroupLayer("Group")
    root.addChildNode(group, None)
    inner = doc.createNode("In group", "paintlayer")
    rect(doc, inner, 80, 120, 70, 70, [0, 200, 200, 255])
    group.addChildNode(inner, None)
    passg = doc.createGroupLayer("Pass-through group")
    passg.setPassThroughMode(True)
    root.addChildNode(passg, None)
    inner2 = doc.createNode("In pass-through", "paintlayer")
    rect(doc, inner2, 120, 200, 60, 40, [60, 60, 60, 160])
    passg.addChildNode(inner2, None)
    # (masks on the ink layer)
    tm = doc.createTransparencyMask("Transparency mask")
    tm.setSelection(sel(20, 20, 60, 80))
    ink.addChildNode(tm, None)
    fm = doc.createFilterMask("Filter mask", app.filter("invert"), sel(0, 0, SIZE, SIZE))
    inner.addChildNode(fm, None)
    sm = doc.createSelectionMask("Selection mask")
    sm.setSelection(sel(10, 10, 30, 30))
    base.addChildNode(sm, None)
    tr = doc.createTransformMask("Transform mask")
    inner2.addChildNode(tr, None)
    cz = doc.createColorizeMask("Colorize mask")
    locked.addChildNode(cz, None)
    # (layers of other kinds)
    blur = app.filter("blur")
    flt = doc.createFilterLayer("Filter layer", blur, sel(0, 0, SIZE, SIZE))
    root.addChildNode(flt, None)
    info = InfoObject()
    info.setProperty("color", "<!DOCTYPE color><color><RGB r='0.2' g='0.5' b='0.8' space='sRGB-elle-V2-srgbtrc.icc'/></color>")
    fill = doc.createFillLayer("Fill layer", "color", info, sel(200, 200, 40, 40))
    root.addChildNode(fill, None)
    clone = doc.createCloneLayer("Clone of ink", ink)
    clone.move(30, 30)
    root.addChildNode(clone, None)
    vec = doc.createVectorLayer("Vector layer")
    root.addChildNode(vec, None)
    vec.addShapesFromSvg('<svg xmlns="http://www.w3.org/2000/svg" width="256pt" height="256pt" viewBox="0 0 256 256"><rect x="30" y="200" width="60" height="30" fill="#ff8800" stroke="#000000"/></svg>')
    pic = os.path.join(folder, "file-layer-picture.png")
    small = app.createDocument(32, 32, "pic", "RGBA", "U8", "", 72.0)
    p = small.createNode("p", "paintlayer")
    rect(small, p, 0, 0, 32, 32, [0, 0, 255, 255])
    small.rootNode().addChildNode(p, None)
    small.setBatchmode(True)
    small.refreshProjection()
    small.exportImage(pic, InfoObject())
    small.close()
    fl = doc.createFileLayer("File layer", pic, "None")
    root.addChildNode(fl, None)
    doc.setActiveNode(ink)


def simple(doc):
    root = doc.rootNode()
    base = doc.createNode("Paper", "paintlayer")
    root.addChildNode(base, None)
    ink = doc.createNode("Ink", "paintlayer")
    root.addChildNode(ink, None)
    clipped = doc.createNode("Clipped shade", "paintlayer")
    clipped.setInheritAlpha(True)
    root.addChildNode(clipped, None)
    hidden = doc.createNode("Hidden sketch", "paintlayer")
    hidden.setVisible(False)
    root.addChildNode(hidden, None)
    group = doc.createGroupLayer("Group")
    root.addChildNode(group, None)
    inner = doc.createNode("In group", "paintlayer")
    group.addChildNode(inner, None)
    return [(base, 0, 0, SIZE, SIZE, [230, 240, 250, 255]), (ink, 20, 20, 100, 80, [40, 30, 200, 255]), (clipped, 0, 40, SIZE, 30, [0, 160, 0, 255]), (hidden, 150, 150, 60, 60, [0, 0, 0, 255]), (inner, 80, 120, 70, 70, [0, 200, 200, 255])]


def save(doc, path):
    doc.setBatchmode(True)
    doc.refreshProjection()
    doc.waitForDone()
    ok = doc.saveAs(path)
    print("made", os.path.basename(path), "saved" if ok else "NOT SAVED", flush=True)
    doc.close()


def main(args):
    folder = args[0]
    os.makedirs(folder, exist_ok=True)
    app = Krita.instance()
    app.setBatchmode(True)
    print("profiles RGBA U8:", app.profiles("RGBA", "U8"), flush=True)
    doc = app.createDocument(SIZE, SIZE, "every kind", "RGBA", "U8", "", 72.0)
    every_kind(doc, folder)
    save(doc, os.path.join(folder, "k-rgba8-every-kind.kra"))
    # (the other models and depths: painted in 8-bit RGBA, then converted, as a painter would)
    for name, model, depth in [("k-rgba16", "RGBA", "U16"), ("k-rgbaf16", "RGBA", "F16"), ("k-rgbaf32", "RGBA", "F32"), ("k-cmyk8", "CMYKA", "U8"), ("k-cmyk16", "CMYKA", "U16"), ("k-gray8", "GRAYA", "U8"), ("k-gray16", "GRAYA", "U16"), ("k-lab16", "LABA", "U16")]:
        doc = app.createDocument(SIZE, SIZE, name, "RGBA", "U8", "", 72.0)
        for node, x, y, w, h, c in simple(doc):
            rect(doc, node, x, y, w, h, c)
        doc.setColorSpace(model, depth, "")
        save(doc, os.path.join(folder, name + ".kra"))
    # (8-bit RGBA under another profile than the default: assigned, not converted)
    others = [p for p in app.profiles("RGBA", "U8") if "srgbtrc" not in p.lower() and "elle" in p.lower()]
    if others:
        doc = app.createDocument(SIZE, SIZE, "other profile", "RGBA", "U8", others[0], 72.0)
        for node, x, y, w, h, c in simple(doc):
            rect(doc, node, x, y, w, h, c)
        print("other profile:", others[0], flush=True)
        save(doc, os.path.join(folder, "k-rgba8-other-profile.kra"))
