import { describe, it, expect } from "vitest";
import { HP_TOKEN_KEY, hpOfToken, nextHp } from "./tokenHp.js";
import { createNpcSheet } from "./npc.js";
import { createSheet, normalizeSheet } from "./sheet.js";

const npc = (combat = {}) => ({ ...createNpcSheet(), combat: { ...createNpcSheet().combat, hpMax: 20, hpCurrent: 20, hpTemp: 0, ...combat } });
const character = (combat = {}) => {
  const sheet = normalizeSheet(createSheet());
  return { ...sheet, combat: { ...sheet.combat, hpMax: 30, hpCurrent: 25, hpTemp: 3, ...combat } };
};

describe("hpOfToken", () => {
  it("CA1 an NPC token with its own hit points uses them and the sheet's maximum", () => {
    expect(hpOfToken(npc(), { [HP_TOKEN_KEY]: { current: 7, temp: 2 } })).toEqual({ hpCurrent: 7, hpMax: 20, hpTemp: 2 });
  });

  it("CA1 a current above the maximum is capped, and below zero becomes zero", () => {
    expect(hpOfToken(npc(), { [HP_TOKEN_KEY]: { current: 99, temp: 0 } }).hpCurrent).toBe(20);
    expect(hpOfToken(npc(), { [HP_TOKEN_KEY]: { current: -4, temp: -1 } })).toMatchObject({ hpCurrent: 0, hpTemp: 0 });
  });

  it("CA2 an NPC token without its own hit points falls back to the sheet's values", () => {
    expect(hpOfToken(npc({ hpCurrent: 12, hpTemp: 5 }), {})).toEqual({ hpCurrent: 12, hpMax: 20, hpTemp: 5 });
    expect(hpOfToken(npc({ hpCurrent: 12 }), undefined).hpCurrent).toBe(12);
  });

  it("CA3 a character always uses the sheet, ignoring token metadata", () => {
    expect(hpOfToken(character(), { [HP_TOKEN_KEY]: { current: 1, temp: 9 } })).toEqual({ hpCurrent: 25, hpMax: 30, hpTemp: 3 });
  });

  it("CA4 two tokens of the same NPC keep independent hit points", () => {
    const sheet = npc();
    const a = nextHp(sheet, {}, "-8");
    const b = hpOfToken(sheet, { [HP_TOKEN_KEY]: { current: 20, temp: 0 } });
    expect(a.current).toBe(12);
    expect(b.hpCurrent).toBe(20);
  });

  it("CA7 lowering the maximum below the token's hit points caps the bar", () => {
    expect(hpOfToken(npc({ hpMax: 10 }), { [HP_TOKEN_KEY]: { current: 20, temp: 0 } }).hpCurrent).toBe(10);
  });
});

describe("nextHp", () => {
  it("applies damage to the token's hit points, temporary first", () => {
    expect(nextHp(npc(), { [HP_TOKEN_KEY]: { current: 20, temp: 5 } }, "-8")).toEqual({ current: 17, temp: 0 });
  });

  it("applies healing up to the maximum and sets an absolute value", () => {
    expect(nextHp(npc(), { [HP_TOKEN_KEY]: { current: 18, temp: 0 } }, "+9")).toEqual({ current: 20, temp: 0 });
    expect(nextHp(npc(), {}, "3")).toEqual({ current: 3, temp: 0 });
  });

  it("returns null when the text is not a number", () => {
    expect(nextHp(npc(), {}, "abc")).toBeNull();
  });

  it("the temporary row edits only the temporary hit points", () => {
    expect(nextHp(npc(), { [HP_TOKEN_KEY]: { current: 7, temp: 2 } }, "+3", "temp")).toEqual({ current: 7, temp: 5 });
    expect(nextHp(npc(), {}, "x", "temp")).toBeNull();
  });

  it("works for a character from the sheet's values", () => {
    expect(nextHp(character(), {}, "-5")).toEqual({ current: 23, temp: 0 });
  });
});
