import { describe, expect, it } from "vitest";
import { readGih } from "../../src/painting/brush-file";
import { pipeFrame, type PipeInput, type TipPipe } from "../../src/painting/tip";

/** A one-pixel GIMP brush picture (big-endian header of 28 bytes, then its grey). */
const gbr = (grey: number): number[] => {
  const be = (v: number): number[] => [(v >>> 24) & 255, (v >>> 16) & 255, (v >>> 8) & 255, v & 255];
  return [...be(28), ...be(2), ...be(1), ...be(1), ...be(1), ..."GIMP".split("").map((c) => c.charCodeAt(0)), ...be(25), grey];
};
const gih = (line: string, greys: number[]): Uint8Array => new Uint8Array([...new TextEncoder().encode(`tip\n${line}\n`), ...greys.flatMap(gbr)]);
const at = (o: Partial<PipeInput> = {}): PipeInput => ({ pressure: 0, angle: 0, tiltX: 0, tiltY: 0, speed: 0, index: 0, random: () => 0, ...o });

describe("animated picture tips (.gih), as the original's pipe brush", () => {
  it("reads every picture and the header's dimensions, ranks and ways, in its order", () => {
    const g = readGih(gih("8 ncells:8 dim:2 rank0:4 rank1:2 sel0:angular sel1:pressure", [0, 10, 20, 30, 40, 50, 60, 70]))!;
    expect(g.pictures).toHaveLength(8);
    expect(g.pictures[3]!.a[0]).toBeCloseTo(30 / 255);
    expect(g.pipe).toEqual({ frames: 8, rank: [4, 2], sel: ["angular", "pressure"] });
    // (a way it does not know is constant; sel before dim is not kept, as the original)
    expect(readGih(gih("2 sel0:incremental dim:1 rank0:2", [0, 1]))!.pipe.sel).toEqual(["constant"]);
    expect(readGih(gih("2 dim:1 rank0:2 sel0:spiral", [0, 1]))!.pipe.sel).toEqual(["constant"]);
  });
  it("picks a picture by each way, the dimensions as places of one number", () => {
    const one = (sel: TipPipe["sel"][number], rank = 4): TipPipe => ({ frames: rank, rank: [rank], sel: [sel] });
    expect([0, 1, 2, 5].map((index) => pipeFrame(one("incremental"), at({ index })))).toEqual([0, 1, 2, 1]);
    // (the direction turned by 135° as GIMP's: going right is 3/8 of a turn, the second of four)
    expect(pipeFrame(one("angular"), at({ angle: 0 }))).toBe(1);
    expect(pipeFrame(one("angular"), at({ angle: Math.PI }))).toBe(3);
    expect(pipeFrame(one("pressure"), at({ pressure: 1 }))).toBe(3);
    expect(pipeFrame(one("pressure"), at({ pressure: 0.4 }))).toBe(1);
    expect(pipeFrame(one("random"), at({ random: () => 0.99 }))).toBe(3);
    expect(pipeFrame(one("xtilt"), at({ tiltX: 0 }))).toBe(2);
    expect(pipeFrame(one("constant"), at({ index: 7, pressure: 1 }))).toBe(0);
    // (4 directions × 2 pressures: the direction's step skips two pictures)
    const two: TipPipe = { frames: 8, rank: [4, 2], sel: ["angular", "pressure"] };
    expect(pipeFrame(two, at({ angle: Math.PI, pressure: 1 }))).toBe(3 * 2 + 1);
  });
});
