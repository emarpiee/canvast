import { describe, expect, it } from "vitest";
import * as D from "../../src/core/dyadic";
import { createAgentSessions } from "../../src/app/agent-sessions";
import { DocumentStore } from "../../src/doc/document-store";
import { newObjectId, type PathObject } from "../../src/doc/model";
import { rectSubs } from "../../src/doc/path";

const rect = (extra: Partial<PathObject> = {}): PathObject => ({ id: newObjectId(), kind: "path", anchor: { x: D.ZERO, y: D.ZERO }, unit: 0, z: 1, opacity: 1, attachmentTargetId: null, sub: rectSubs(0, 0, 10, 10), fill: "#112233", stroke: null, width: 2, ...extra });
const store = () => { const m = new Map<string, string>(); return { getItem: (k: string) => m.get(k) ?? null, setItem: (k: string, v: string) => void m.set(k, v) }; };

describe("AI agents at work", () => {
  it("each connection is its own, two of one program too; a canvas is one's at a time", () => {
    const s = createAgentSessions({ busy: () => false }), a = s.of("1", "Claude Code"), b = s.of("2", "Claude Code");
    expect([a.name, b.name]).toEqual(["Claude Code", "Claude Code 2"]);
    expect(a.colour).not.toBe(b.colour);
    expect(s.of("1", "Claude Code")).toBe(a);
    a.canvas = "c1";
    expect(s.holderOf("c1", b.id)).toBe(a);
    expect(s.holderOf("c1", a.id)).toBeNull();
    s.set(a.id, "stopped");
    expect(s.holderOf("c1", b.id), "a stopped one holds nothing").toBeNull();
  });

  it("after a restart it goes on where it was; a new one of its name takes over what a silent one left, never another at work", () => {
    let t = 0;
    const kept = store(), make = () => createAgentSessions({ busy: () => false, now: () => t, store: kept });
    const first = make(), a = first.of("1", "Codex");
    a.canvas = "c1";
    first.changed();
    const again = make();
    expect(again.of("1", "Codex").canvas).toBe("c1");
    t += 10_000;
    expect(again.of("2", "Codex").canvas, "the first is at work").toBeNull();
    t += 120_000;
    again.of("2", "Codex");
    expect(again.of("3", "Codex").canvas, "the first has gone quiet").toBe("c1");
  });

  it("paused it waits, and is told; stopped it is refused; while the person draws it waits a moment", async () => {
    let busy = true;
    const s = createAgentSessions({ busy: () => busy }), a = s.of("1", "Codex");
    setTimeout(() => (busy = false), 100);
    const from = Date.now();
    expect(await s.turn(a)).toBeNull();
    expect(Date.now() - from).toBeGreaterThanOrEqual(90);
    s.set(a.id, "paused");
    setTimeout(() => s.set(a.id, "on"), 30);
    expect(await s.turn(a)).toBeNull();
    s.set(a.id, "stopped");
    expect(await s.turn(a)).toContain("stopped you");
  });
});

describe("undo is each one's own", () => {
  const as = <T>(who: string, fn: () => T): T => { const was = DocumentStore.actor; DocumentStore.actor = () => who; try { return fn(); } finally { DocumentStore.actor = was; } };
  it("the person's takes back the person's last step, the agent's the agent's, whoever came last", () => {
    const doc = new DocumentStore(), mine = rect(), theirs = rect();
    doc.commit(doc.transaction("mine", [mine]));
    as("a", () => doc.commit(doc.transaction("theirs", [theirs])));
    expect(doc.canUndo).toBe(true);
    expect(doc.undo()!.label).toBe("mine");
    expect([!!doc.get(mine.id), !!doc.get(theirs.id)]).toEqual([false, true]);
    expect(doc.canUndo).toBe(false);
    expect(as("a", () => doc.undo())!.label).toBe("theirs");
    expect(doc.size).toBe(0);
    expect(doc.redo()!.label).toBe("mine");
    expect(as("a", () => doc.redo())!.label).toBe("theirs");
    expect(doc.size).toBe(2);
  });
  it("what the other changed since stays as they left it, and a sheet that holds something of theirs", () => {
    const doc = new DocumentStore(), a = rect(), b = rect(), sheet = rect({ container: { clip: true } });
    as("a", () => doc.commit(doc.transaction("two", [a, b, sheet])));
    doc.commit(doc.transaction("blue", [{ ...a, fill: "#0000ff" }, rect({ parent: sheet.id })]));
    as("a", () => doc.undo());
    expect((doc.get(a.id) as PathObject).fill).toBe("#0000ff");
    expect(doc.get(b.id)).toBeUndefined();
    expect(doc.get(sheet.id)).toBeDefined();
    doc.undo();
    expect((doc.get(a.id) as PathObject).fill).toBe("#112233");
    expect(doc.canUndo).toBe(false);
  });
});
