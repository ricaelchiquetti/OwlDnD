import { describe, it, expect } from "vitest";
import { VISION_KEY, DEFAULT_VISION, NORMAL_FT, rangeFor, sanitizeVision, withVision, visionDescriptors, greyEffects, lightSources, MAX_HOLES } from "./vision.js";
import { SHEET_TOKEN_KEY, Kind as JournalKind } from "./journal.js";
import { localId } from "./light.js";
import { createSheet, normalizeSheet } from "./sheet.js";

const GRID = { dpi: 100, feetPerCell: 5 };

describe("sheet vision (CA-V1)", () => {
  it("defaults to a normal human: 5 ft", () => expect(createSheet().vision).toEqual({ ft: 5, type: "normal" }));
  it("keeps what a saved sheet has and fills a missing field", () => {
    expect(normalizeSheet({ vision: { ft: 60, type: "darkvision" } }).vision).toEqual({ ft: 60, type: "darkvision" });
    expect(normalizeSheet({}).vision).toEqual(DEFAULT_VISION);
  });
});

describe("sanitizeVision (CA-V1)", () => {
  it("rounds and clamps the range", () => {
    expect(sanitizeVision({ ft: 59.6, type: "darkvision" })).toEqual({ ft: 60, type: "darkvision" });
    expect(sanitizeVision({ ft: 9999, type: "truesight" }).ft).toBe(500);
    expect(sanitizeVision({ ft: -4, type: "truesight" }).ft).toBe(0);
  });
  it("fixes Normal at 5 ft whatever range comes with it (CA-V6)", () => expect(sanitizeVision({ ft: 60, type: "normal" })).toEqual({ ft: NORMAL_FT, type: "normal" }));
  it("falls back to the default for junk", () => {
    expect(sanitizeVision({ ft: "far", type: "x-ray" })).toEqual(DEFAULT_VISION);
    expect(sanitizeVision(undefined)).toEqual(DEFAULT_VISION);
  });
});

describe("withVision (CA-V3)", () => {
  it("adds or changes an entry", () => expect(withVision({}, "a", { vision: { ft: 60, type: "darkvision" } })).toEqual({ a: { ft: 60, type: "darkvision" } }));
  it("returns null when nothing changes", () => expect(withVision({ a: { ft: 5, type: "normal" } }, "a", { vision: { ft: 5, type: "normal" } })).toBeNull());
});

describe("visionDescriptors (CA-V4, CA-V5)", () => {
  const journal = [{ id: "pc", kind: JournalKind.CHARACTER, owner: "me" }, { id: "other", kind: JournalKind.CHARACTER, owner: "you" }, { id: "orc", kind: JournalKind.NPC, owner: "me" }];
  const token = (id, sheetId, over = {}) => ({ id, layer: "CHARACTER", position: { x: 10, y: 20 }, metadata: { [SHEET_TOKEN_KEY]: sheetId }, ...over });
  const run = (tokens, map = {}) => visionDescriptors({ tokens, journal, visionMap: map, userId: "me", grid: GRID });

  it("gives my character's token a primary light attached to it, sized by the map", () => {
    const [light] = run([token("t1", "pc")], { pc: { ft: 60, type: "darkvision" } });
    expect(light).toMatchObject({ type: "LIGHT", lightType: "PRIMARY", attachedTo: "t1", position: { x: 10, y: 20 }, attenuationRadius: 1200, id: localId("t1", "vision") });
  });
  it("uses the default 5 ft when the sheet is not in the map", () => expect(run([token("t1", "pc")])[0].attenuationRadius).toBe(100));
  it("ignores other players' characters, NPCs and unlinked or non-character tokens", () => {
    expect(run([token("a", "other"), token("b", "orc"), token("c", undefined), token("d", "pc", { layer: "PROP" })])).toEqual([]);
  });
  it("lets the GM see the sight of every player's character, but still not NPCs", () => {
    const lights = visionDescriptors({ tokens: [token("a", "pc"), token("b", "other"), token("c", "orc")], journal, visionMap: {}, userId: "gm", isGm: true, grid: GRID });
    expect(lights.map((l) => l.attachedTo)).toEqual(["a", "b"]);
  });
  it("makes no light for 0 ft", () => expect(run([token("t1", "pc")], { pc: { ft: 0, type: "darkvision" } })).toEqual([]));
  it("lights each token linked to the same sheet", () => expect(run([token("t1", "pc"), token("t2", "pc")])).toHaveLength(2));
  it("exposes a namespaced key", () => expect(VISION_KEY).toBe("owldnd/vision"));
});

describe("rangeFor (CA-V6)", () => {
  it("gives the usual range of each sense and 5 ft for Normal", () => {
    expect([rangeFor("normal"), rangeFor("darkvision"), rangeFor("blindsight"), rangeFor("tremorsense"), rangeFor("truesight")]).toEqual([5, 60, 10, 10, 120]);
  });
});

describe("greyEffects (CA-V7)", () => {
  const journal = [{ id: "pc", kind: JournalKind.CHARACTER, owner: "me" }, { id: "elf", kind: JournalKind.CHARACTER, owner: "me" }];
  const token = (id, sheetId) => ({ id, layer: "CHARACTER", position: { x: 500, y: 300 }, metadata: { [SHEET_TOKEN_KEY]: sheetId } });
  const run = (tokens, map, over = {}) => greyEffects({ tokens, journal, visionMap: map, userId: "me", isGm: false, grid: GRID, ...over });
  it("makes a grey disc centred on the token and as wide as twice the range, only for darkvision", () => {
    const [effect] = run([token("t1", "elf"), token("t2", "pc")], { elf: { ft: 60, type: "darkvision" }, pc: { ft: 5, type: "normal" } });
    expect(effect).toMatchObject({ type: "EFFECT", attachedTo: "t1", width: 2400, height: 2400, position: { x: 500 - 1200, y: 300 - 1200 }, id: localId("t1", "grey") });
  });
  it("leaves a coloured hole where a torch lights the disc, relative to the disc's corner (CA-C2)", () => {
    const torch = { x: 600, y: 300, bright: 20, dim: 40 };
    const [effect] = run([token("t1", "elf")], { elf: { ft: 60, type: "darkvision" } }, { lights: [torch] });
    expect(effect.holes).toEqual([{ x: 600 - (500 - 1200), y: 300 - (300 - 1200), radius: 800 }]);
  });
  it("ignores lights that do not touch the disc and keeps only the 8 nearest", () => {
    const far = { x: 100000, y: 0, bright: 20, dim: 40 };
    const many = Array.from({ length: 12 }, (_, i) => ({ x: 500 + (i + 1) * 10, y: 300, bright: 20, dim: 40 }));
    const [effect] = run([token("t1", "elf")], { elf: { ft: 60, type: "darkvision" } }, { lights: [far, ...many] });
    expect(effect.holes).toHaveLength(MAX_HOLES);
    expect(effect.holes[0].x).toBe(510 - (500 - 1200));
  });
  it("makes none for other senses", () => expect(run([token("t1", "elf")], { elf: { ft: 60, type: "truesight" } })).toEqual([]));
  it("makes none for the GM", () => expect(run([token("t1", "elf")], { elf: { ft: 60, type: "darkvision" } }, { isGm: true })).toEqual([]));
});

describe("lightSources (CA-C1)", () => {
  const light = (id, marker, position = { x: 1, y: 2 }) => ({ id, type: "IMAGE", position, metadata: { "owldnd/light": marker } });
  it("lists lights and skips walls and unmarked items", () => {
    const items = [light("a", { kind: "light", bright: 20, dim: 40 }), light("w", { kind: "wall" }), { id: "n", type: "IMAGE", position: { x: 0, y: 0 }, metadata: {} }];
    expect(lightSources(items)).toEqual([{ x: 1, y: 2, bright: 20, dim: 40 }]);
  });
});
