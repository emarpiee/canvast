# ADR 0210: the canvas drawn off the page, in a worker

- Status: **accepted** (2026-12-09)
- Related: ADR 0001 (exact coordinates), 0009 and 0010 (tile cache, density), 0073 (a dragged thing shown see-through), B55, B56, B57

## Context

A large vector drawing (hundreds of shapes and texts, thousands of curves) was drawn on the page's own thread. Every zoom or pan step
that needed new pixels held the page while they were drawn: the pointer, the keys and the next frames waited. The tile cache and its
overviews and edges made most frames cheap, but each new case (a slow zoom out, a corner, a sweep, a drag of everything) needed a rule of
its own, and a drag or an Alt-copy of many things was drawn object by object on every frame. Many machines (the owner's among them) have
no graphics card the browser uses: whatever the page draws per frame is work for the processor.

## Decision

- **A painter in a worker** (`src/render/scene-worker.ts`) holds a copy of the document, its index and its fonts, and draws with the
  page's own drawing code on an `OffscreenCanvas` (the processor's 2D canvas). The page sends it the document once, then each change
  (`DocumentStore.mirror`), and asks for views. It sends back a picture (an `ImageBitmap`, moved, not copied).
- **The page only places pictures** (`src/render/scene-worker-client.ts`): each frame, the newest picture of the view, moved and scaled
  to the camera (one copy, whatever the drawing holds). Pictures are see-through: the paper, the pattern and the density preview stay
  drawn live by the page, sharp at every step. Pictures of other frames (ADR 0014) are placed through `cameraIn`, either way round.
- **One ask at a time.** The painter draws one view; the newest ask waits (one for the view, one for a drag's things) and replaces an
  older one. Every picture that comes is shown.
- **At rest, exact; moving, soft.** Once the view has held still for 60 ms, the exact view is asked for, at the screen's density, and
  copied pixel for pixel. While it moves, the view is asked for where it will be about three frames on (a zoom out one level further
  still), at one pixel per CSS pixel. At rest, pictures two and five levels further out are made under it; the last few pictures are kept
  and drawn under the view's own, the nearest in size first, each only where none before it reached.
- **A drag of things** that only moves them (`Preview.move`, what follows them moving with them) is drawn as two pictures made in one
  go: the view without them, and them alone. The page moves the second by the drag (see-through for a few things, as ADR 0073), and keeps
  it after the drop until the view's picture shows them where they landed (or back where they were, when the drag was given up). The
  selection's outlines and the names are measured at the drag's first frame and moved by it.
- **When it applies:** a canvas of 400 objects or more whose objects the painter draws as the page does (shapes, texts, strokes, with no
  pictures, effects, blends, masks or textures). Otherwise the page draws as before (tile cache). The debug hook's `setTileCache(false)`
  turns both off for an exact comparison.

## Consequences

- The page's frame costs the same however large the drawing is: one copy and the overlays.
- The drawing is held twice (page and painter): about 150 MB more for a canvas of about 900 objects at first.
- Pictures, video, effects and masks still draw on the page; extending the painter to them (pictures as `ImageBitmap`s) would let the
  tile cache and its rules go.
- Letting go of a drag of hundreds of things still takes one slow frame: the document, its index and the panels take in the move.
