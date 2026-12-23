import { describe, expect, it } from "vitest";
import { backupName, versionName } from "../../src/painting/versions";

const none = (): boolean => false;
describe("incremental names", () => {
  it("versions: _000 added and stepped, digits kept, letters when taken", () => {
    expect(versionName("cat.ora", none)).toBe("cat_001.ora");
    expect(versionName("cat_009.ora", none)).toBe("cat_010.ora");
    expect(versionName("cat_01.ora", none)).toBe("cat_02.ora");
    expect(versionName("cat_001.ora", (n) => n === "cat_002.ora")).toBe("cat_002a.ora");
    expect(versionName("cat_001.ora", () => true)).toBeNull();
  });
  it("backups: the first free ~000, from a backup one higher", () => {
    expect(backupName("cat.ora", none)).toBe("cat~000.ora");
    expect(backupName("cat.ora", (n) => n === "cat~000.ora" || n === "cat~001.ora")).toBe("cat~002.ora");
    expect(backupName("cat~004.ora", none)).toBe("cat~005.ora");
  });
});
