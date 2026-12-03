import { describe, it, expect } from "vitest";
import { tokenPlan, staggerOffset, canAddToScene } from "./tokenPlan.js";
import { HP_TOKEN_KEY } from "./tokenHp.js";
import { SHEET_TOKEN_KEY, Kind, Visibility } from "./journal.js";
import { createNpcSheet } from "./npc.js";
import { createSheet, normalizeSheet } from "./sheet.js";

const npcEntry = { id: "n1", title: "Goblin", kind: Kind.NPC, visibility: Visibility.GM };
const npcSheet = (tokenSize, hpMax = 7) => ({ ...createNpcSheet(), tokenSize, combat: { ...createNpcSheet().combat, hpMax } });
const characterEntry = { id: "c1", title: "Aria", kind: Kind.CHARACTER, visibility: Visibility.GM };

describe("tokenPlan", () => {
  it("CA8 a character token is one cell and carries only the link", () => {
    expect(tokenPlan(characterEntry, normalizeSheet(createSheet()))).toEqual({ name: "Aria", cells: 1, metadata: { [SHEET_TOKEN_KEY]: "c1" } });
  });

  it("CA9 an NPC token uses its token size and starts with full hit points", () => {
    expect(tokenPlan(npcEntry, npcSheet(2, 59))).toEqual({
      name: "Goblin", cells: 2,
      metadata: { [SHEET_TOKEN_KEY]: "n1", [HP_TOKEN_KEY]: { current: 59, temp: 0 } },
    });
  });

  it("CA9 an invalid token size becomes one cell", () => {
    for (const size of [0, -2, 1.5, NaN, undefined, "big"]) expect(tokenPlan(npcEntry, npcSheet(size)).cells).toBe(1);
  });

  it("CA10 an NPC visible only to the GM still gives a visible token (the plan has no visibility field)", () => {
    expect(tokenPlan(npcEntry, npcSheet(1))).not.toHaveProperty("visible");
  });
});

describe("staggerOffset", () => {
  it("CA11 the first token is not moved; each extra one moves a cell down and right", () => {
    expect(staggerOffset(0, 150)).toEqual({ x: 0, y: 0 });
    expect(staggerOffset(1, 150)).toEqual({ x: 150, y: 150 });
    expect(staggerOffset(3, 150)).toEqual({ x: 450, y: 450 });
  });
});

describe("canAddToScene", () => {
  const gm = { id: "g", role: "GM" };
  const player = { id: "p", role: "PLAYER" };

  it("CA14 the GM can add anything", () => {
    expect(canAddToScene(npcEntry, gm)).toBe(true);
    expect(canAddToScene({ ...characterEntry, owner: "p" }, gm)).toBe(true);
  });

  it("CA14 a player can add only a character they own", () => {
    expect(canAddToScene({ ...characterEntry, owner: "p" }, player)).toBe(true);
    expect(canAddToScene({ ...characterEntry, owner: "other", visibility: Visibility.ALL }, player)).toBe(false);
  });

  it("CA14 a player can never add an NPC, even one they own or can see", () => {
    expect(canAddToScene({ ...npcEntry, owner: "p", visibility: Visibility.ALL }, player)).toBe(false);
  });
});
