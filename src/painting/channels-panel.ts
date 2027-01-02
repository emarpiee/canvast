/**
 * The Channels panel, as the original's: a row for each channel of the painting, Blue, Green, Red and Alpha, with its tick, a small picture
 * of that channel in grey (64 px at most) and its name. A tick shows or hides the channel on the view; a double-click on a row keeps that
 * colour channel alone (alpha left as it is). Only the view changes: what is painted, saved and exported keeps every channel.
 */
import { ctxOf, type Painting } from "./engine";
import type { PaintingAction } from "./actions";

/** The ticks, in the original's order: blue, green, red, alpha. */
export type ChannelFlags = [boolean, boolean, boolean, boolean];
export const CHANNEL_NAMES = ["Blue", "Green", "Red", "Alpha"] as const;
export const ALL_CHANNELS: ChannelFlags = [true, true, true, true];

/** What the view shows for these ticks, as the original's canvas: one colour channel alone is grey; else the others are 0. */
export function channelView(f: ChannelFlags): { mask: [number, number, number, number]; one: number } {
  const colour = [f[0], f[1], f[2]].filter(Boolean).length;
  // (one colour ticked: that one in grey, its alpha kept, whatever alpha's tick says)
  const one = colour === 1 ? (f[2] ? 0 : f[1] ? 1 : 2) : -1;
  return { mask: [+f[2], +f[1], +f[0], +f[3]] as [number, number, number, number], one };
}
/** The same on RGBA pixels (straight colour), in place: the view without the graphics card. */
export function showChannels(px: Uint8ClampedArray, f: ChannelFlags): void {
  const { mask, one } = channelView(f);
  for (let i = 0; i < px.length; i += 4) {
    if (one >= 0) {
      const v = px[i + one]!;
      px[i] = px[i + 1] = px[i + 2] = v;
    } else for (let k = 0; k < 4; k++) if (!mask[k]) px[i + k] = 0;
  }
}

export interface ChannelsCtx {
  el: HTMLElement;
  painting(): Painting | null;
  flags(): ChannelFlags;
  run(a: PaintingAction, o?: Record<string, unknown>): void;
}

export function createChannels(c: ChannelsCtx): { changed(): void; draw(): void } {
  c.el.innerHTML = `<ul class="pt-channels" data-channels aria-label="Channels">${CHANNEL_NAMES.map(
    (n, i) => `<li class="pt-channel" data-channel="${i}" title="Double-click: show only this channel"><input type="checkbox" data-channel-on="${i}" aria-label="Show ${n}"><canvas class="pt-channel-pic" data-channel-pic="${i}" role="img" aria-label="${n} channel"></canvas><span class="pt-channel-name">${n}</span></li>`,
  ).join("")}</ul>`;
  const list = c.el.querySelector<HTMLElement>("[data-channels]")!;
  const pics = [...c.el.querySelectorAll<HTMLCanvasElement>("[data-channel-pic]")];
  let of: Painting | null = null, timer = 0;
  /** Each channel's picture, from the whole painting at 64 px at most. */
  const thumbs = (p: Painting): void => {
    const k = Math.min(1, 64 / Math.max(p.width, p.height)), w = Math.max(1, Math.round(p.width * k)), h = Math.max(1, Math.round(p.height * k));
    const small = document.createElement("canvas");
    (small.width = w), (small.height = h);
    const sx = small.getContext("2d")!;
    sx.imageSmoothingQuality = "high";
    sx.drawImage(p.shownComp, 0, 0, w, h);
    const px = sx.getImageData(0, 0, w, h).data;
    // (blue, green, red, alpha: where each is in RGBA)
    [2, 1, 0, 3].forEach((at, row) => {
      const pic = pics[row]!, img = new ImageData(w, h);
      for (let i = 0; i < w * h; i++) (img.data[i * 4] = img.data[i * 4 + 1] = img.data[i * 4 + 2] = px[i * 4 + at]!), (img.data[i * 4 + 3] = 255);
      (pic.width = w), (pic.height = h);
      ctxOf(pic).putImageData(img, 0, 0);
    });
    of = p;
  };
  function draw(): void {
    const p = c.painting(), f = c.flags();
    list.hidden = !p;
    c.el.querySelectorAll<HTMLInputElement>("[data-channel-on]").forEach((b, i) => (b.checked = f[i]!));
    if (p && of !== p && c.el.clientWidth) thumbs(p);
  }
  // commands: painting.channels (a tick shows or hides its channel)
  list.addEventListener("change", (e) => {
    const b = (e.target as HTMLElement).closest<HTMLInputElement>("[data-channel-on]");
    if (b) c.run("channels", { channel: CHANNEL_NAMES[Number(b.dataset["channelOn"])]!.toLowerCase(), on: b.checked });
  });
  // commands: painting.channels (a double-click keeps this colour channel alone, as the original's)
  list.addEventListener("dblclick", (e) => {
    const t = e.target as HTMLElement, row = t.closest<HTMLElement>("[data-channel]");
    if (!row || t.closest("[data-channel-on]")) return;
    c.run("channels", { channel: CHANNEL_NAMES[Number(row.dataset["channel"])]!.toLowerCase(), only: true });
  });
  // (shown at last: its pictures made then)
  new ResizeObserver(() => draw()).observe(c.el);
  return {
    draw,
    changed() {
      clearTimeout(timer);
      timer = window.setTimeout(() => {
        of = null;
        draw();
      }, 300);
    },
  };
}
