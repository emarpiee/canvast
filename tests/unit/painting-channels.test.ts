import { describe, expect, test } from "vitest";
import { channelView, showChannels } from "../../src/painting/channels-panel";

describe("painting channels", () => {
  test("the ticks (blue, green, red, alpha) as the view shows them: the ones not ticked are 0; one colour alone is grey, its alpha kept", () => {
    const px = () => new Uint8ClampedArray([200, 100, 50, 255]);
    const noRed = px();
    showChannels(noRed, [true, true, false, true]);
    expect([...noRed]).toEqual([0, 100, 50, 255]);
    const greenOnly = px();
    showChannels(greenOnly, [false, true, false, false]);
    expect([...greenOnly]).toEqual([100, 100, 100, 255]);
    const noAlpha = px();
    showChannels(noAlpha, [true, true, true, false]);
    expect([...noAlpha]).toEqual([200, 100, 50, 0]);
    expect(channelView([true, true, true, true])).toEqual({ mask: [1, 1, 1, 1], one: -1 });
    expect(channelView([true, false, false, true]).one).toBe(2); // (blue alone: the shader's third channel)
  });
});
