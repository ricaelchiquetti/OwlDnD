import { describe, it, expect } from "vitest";
import { revKey, readRevs, staleSheetIds, sheetsToMigrate, legacySheetKeys } from "./sheetRevs.js";

describe("revision markers", () => {
  it("CA4 reads one timestamp per sheet and ignores other keys", () => {
    expect(revKey("s1")).toBe("owldnd/rev/s1");
    expect(readRevs({ "owldnd/rev/s1": 10, "owldnd/rev/s2": 20, "owldnd/journal": {}, "owldnd/sheet/x": {} })).toEqual({ s1: 10, s2: 20 });
    expect(readRevs(undefined)).toEqual({});
  });

  it("CA4 a sheet is stale when its marker differs from the one already seen", () => {
    expect(staleSheetIds({ s1: 10, s2: 20, s3: 30 }, { s1: 10, s2: 15 })).toEqual(["s2", "s3"]);
    expect(staleSheetIds({}, { s1: 10 })).toEqual([]);
  });
});

describe("migration from the room metadata", () => {
  it("CA9 only legacy sheets the database does not have are migrated", () => {
    const legacy = { a: { n: 1 }, b: { n: 2 }, c: { n: 3 } };
    expect(sheetsToMigrate(legacy, { b: { n: 9 } })).toEqual({ a: { n: 1 }, c: { n: 3 } });
    expect(sheetsToMigrate({}, {})).toEqual({});
  });

  it("CA9 builds the room metadata patch that removes the legacy keys", () => {
    expect(legacySheetKeys(["a", "b"])).toEqual({ "owldnd/sheet/a": undefined, "owldnd/sheet/b": undefined });
  });
});
