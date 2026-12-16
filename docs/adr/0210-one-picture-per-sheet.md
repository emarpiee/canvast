# ADR 0210 — One picture per sheet on a canvas with many effects

- Status: accepted (1.4.142, 1.4.143)
- Related: ADR 0028 (adaptive quality), ADR 0029 (cooperative index build)
- Code: `src/render/sheet-pictures.ts`, `src/render/retained.ts`, `src/render/adjust-shape.ts`, `src/canvas/canvas-view.ts`, `src/canvas/drag-sprite.ts`

## Context

The kept picture (`src/render/retained.ts`) makes a pan a move of one picture and a zoom that picture scaled, until the sharp one is drawn. On a canvas of 15,000 things, over a hundred of them with blurs, shadows or surfaces, that was not enough: frames fell to a few a second, and parts of the view were empty, old or in the wrong place for a moment. Canvases with as many things but no effects were smooth. Turning the effects off made the same canvas smooth, so they were the cause, not the number of things.

What was found, in the order it was found:

| Cause | What was done |
| --- | --- |
| An oval gradient made a new canvas and pattern of the view's size at each draw | Its transform is set on the context; no canvas |
| A blend mode anywhere in the view turned the kept picture off | It stays on when the blend lies on a solid sheet that clips |
| A strip drew everything within reach of the widest effect, not only what reaches the strip | Only what reaches it |
| Each strip of a pan made every blur it touched whole again, hundreds of layers a second, and the page waited for the graphics chip | A finished layer is kept for its zoom and laid again |
| The pictures of what is round the view, shrunk or enlarged, filled the gaps meanwhile, each patched for another case | Replaced by this decision |

## Decision

- **From 24 things with effects**, each top-level sheet (and loose thing) is a picture of its own: its things alone, see-through round them, with halves for when it is shown small. While the view moves, and after a large change, the canvas is those pictures laid where the sheets are, back to front. Other canvases are drawn as before.
- **A picture belongs to what it shows**, not to an id or a place (`sameLook`): a moved sheet, its copies and a canvas opened again use the one already made.
- **At rest the view is always drawn exactly.** The sheets' pictures are never what is left on screen.
- **The sharp picture waits until the view has been still for 120 ms** (1.4.143), where the sheets' pictures cover it no more than 4 times enlarged. Drawn in bands between the frames of a move, each band could take longer than a frame, as one thing with effects cannot be cut.
- **What is let go over a sheet is cut by it at once** in the picture of the drag, as it will be once drawn.

## Given up

- **Pictures of the view at other zooms** (`surrounds`) on these canvases: each fix of an empty edge or an old picture showed another. They stay on other canvases, where nothing was wrong.
- **Limits loosened, or a lower resting quality:** never.

## What it costs

- While moving, a sheet can be a little soft, up to 4 times at most before the sharp picture is drawn as before.
- Up to about 220 MB for the pictures in use and as much for those kept for later.
- A canvas with over 400 sheets and loose things, or with things that reach past their sheet, is drawn as other canvases are.

## Result

In a person's own hands, the seconds in which the heavy canvas was being drawn:

| | 1.4.142 | 1.4.143 |
| --- | --- | --- |
| Frames a second (median) | 36 | 51 |
| Seconds under 30 frames | 49 of 129 | 1 of 60 |
| Longest pause | 2.3 s | 0.4 s |

The two passes were not the same moves, and the recorder was lighter in the second; with the same moves on GitHub's machines (no graphics chip) the gain was small. `check-moves.mjs` found no frame seen wrong: 3 seeds on 1.4.142, 1 on 1.4.143. Left: short pauses, some over 50 ms, mostly as the view stops and starts.

## How to measure it again

| Question | Tool |
| --- | --- |
| Is a wrong picture ever seen? | `scripts/check-moves.mjs`, with more than one `SEED` |
| Copies of everything, and switching canvases | `scripts/check-copies.mjs` |
| Frames a second, the same moves on two builds | `scripts/bench-vectors.mjs` (the `Bench pan` workflow with `scene=saved`) |
| What a person feels | `scripts/bench-live.mjs`, then `scripts/bench-profile.mjs` on what it recorded |

GitHub's machines have no graphics chip: what the chip makes the page wait for shows only in a recording on a computer that has one.
