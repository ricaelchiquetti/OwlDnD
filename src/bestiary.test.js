import { describe, it, expect } from "vitest";
import { convertMonster, fetchBestiarySources, fetchMonsters, filterMonsters, DEFAULT_IMG_BASE_URL } from "./bestiary.js";
import { normalizeNpc } from "./npc.js";

const IMG = "https://img.test/";
const aarakocra = {
  name: "Aarakocra", source: "MM", size: ["M"], type: { type: "humanoid", tags: ["aarakocra"] }, alignment: ["N", "G"],
  ac: [12], hp: { average: 13, formula: "3d8" }, speed: { walk: 20, fly: 50 },
  str: 10, dex: 14, con: 10, int: 11, wis: 12, cha: 11, skill: { perception: "+5" }, passive: 15,
  languages: ["Auran", "Aarakocra"], cr: "1/4", hasToken: true, hasFluffImages: true,
  trait: [{ name: "Dive Attack", entries: ["Extra 3 ({@damage 1d6}) damage."] }],
  action: [
    { name: "Talon", entries: ["{@atk mw} {@hit 4} to hit, reach 5 ft., one target. {@h}4 ({@damage 1d4 + 2}) slashing damage."] },
    { name: "Javelin", entries: ["{@atk mw,rw} {@hit 4} to hit, reach 5 ft. or range 30/120 ft., one target. {@h}5 ({@damage 1d6 + 2}) piercing damage."] },
    { name: "Multiattack", entries: ["Makes {@dice 2} attacks."] },
  ],
};
const convert = (raw) => convertMonster(raw, IMG);

describe("convertMonster", () => {
  it("CA1 converts a simple monster into an entry whose npc is a valid sheet", () => {
    const entry = convert(aarakocra);
    expect(entry).toMatchObject({ source: "MM", name: "Aarakocra", cr: "1/4", size: "M", type: "humanoid" });
    expect(entry.npc).toMatchObject({
      npc: true, type: "Medium humanoid (aarakocra), neutral good", challenge: "1/4", languages: "Auran, Aarakocra",
      combat: { ac: 12, hpMax: 13, hpCurrent: 13, hpFormula: "3d8", speed: "20 ft., fly 50 ft." },
      abilities: { str: 10, dex: 14 }, senses: "passive Perception 15", tokenSize: 1,
    });
    expect(normalizeNpc(entry.npc)).toEqual(entry.npc);
  });

  it("CA2 challenge gives xp; an object challenge uses its cr", () => {
    expect(convert(aarakocra).npc.xp).toBe(50);
    const lair = convert({ ...aarakocra, cr: { cr: "13", lair: "14" } });
    expect(lair).toMatchObject({ cr: "13", npc: { challenge: "13", xp: 10000 } });
  });

  it("CA3 skills become totals and saves become the bonus on top of the modifier", () => {
    const { npc } = convert({ ...aarakocra, skill: { perception: "+5", "animal handling": "+2" }, save: { dex: "+4" } });
    expect(npc.skills).toMatchObject({ perception: 5, animalHandling: 2, stealth: 0 });
    expect(npc.saves.dex).toBe(2); // total +4, dex 14 has modifier +2
  });

  it("CA4 resistances, immunities and vulnerabilities read as text", () => {
    const { npc } = convert({
      ...aarakocra, vulnerable: ["fire"], conditionImmune: ["charmed", "frightened"],
      resist: ["cold", { special: "damage from spells" }, { resist: ["slashing", "piercing"], note: "from nonmagical attacks", cond: true }],
      immune: [{ immune: ["bludgeoning"], preNote: "nonmagical", note: "(from stoneskin)" }],
    });
    expect(npc).toMatchObject({
      vulnerabilities: "fire", conditionImmunities: "charmed, frightened",
      resistances: "cold, damage from spells, slashing, piercing from nonmagical attacks",
      damageImmunities: "nonmagical bludgeoning (from stoneskin)",
    });
  });

  it("CA5 a melee attack action carries kind, bonus, reach, target and damage", () => {
    const talon = convert(aarakocra).npc.actions.find((a) => a.name === "Talon");
    expect(talon).toMatchObject({ attack: true, kind: "melee", toHit: 4, reach: "5 ft.", target: "one target", damage1: { dice: "1d4+2", type: "slashing" }, description: "" });
  });

  it("CA5 a melee-or-ranged attack stays melee", () => {
    const javelin = convert(aarakocra).npc.actions.find((a) => a.name === "Javelin");
    expect(javelin).toMatchObject({ attack: true, kind: "melee", reach: "5 ft. or range 30/120 ft." });
  });

  it("CA5 a ranged-only attack is ranged", () => {
    const rock = convert({ ...aarakocra, action: [{ name: "Rock", entries: ["{@atk rw} {@hit 5} to hit, range 25/50 ft., one target. {@h}6 ({@damage 1d6 + 3}) bludgeoning damage."] }] });
    expect(rock.npc.actions[1]).toMatchObject({ kind: "ranged", toHit: 5, reach: "25/50 ft." });
  });

  it("CA5 keeps what follows the first damage clause as the description", () => {
    const rider = convert({ ...aarakocra, action: [{ name: "Bite", entries: ["{@atk mw} {@hit 6} to hit, reach 5 ft., one target. {@h}7 ({@damage 1d8 + 3}) piercing damage plus 3 ({@damage 1d6}) poison damage."] }] });
    expect(rider.npc.actions[1]).toMatchObject({ damage1: { dice: "1d8+3", type: "piercing" }, damage2: { dice: "1d6", type: "poison" }, description: "plus 3 (1d6) poison damage." });
  });

  it("CA6 traits and plain actions keep only name and description", () => {
    const { actions } = convert(aarakocra).npc;
    expect(actions[0]).toMatchObject({ name: "Dive Attack", attack: false, description: "Extra 3 (1d6) damage." });
    expect(actions.at(-1)).toMatchObject({ name: "Multiattack", attack: false, description: "Makes 2 attacks." });
  });

  it("CA7 bonus, reaction and legendary entries land in their lists and turn their flags on", () => {
    const { npc } = convert({
      ...aarakocra,
      bonus: [{ name: "Hide", entries: ["Hides."] }], reaction: [{ name: "Parry", entries: ["Parries."] }],
      legendary: [{ name: "Detect", entries: ["Checks."] }], legendaryActions: 2,
    });
    expect(npc).toMatchObject({ hasBonusAction: true, hasReactions: true, legendaryActions: 2 });
    expect([npc.bonusActions[0].name, npc.reactions[0].name, npc.legendary[0].name]).toEqual(["Hide", "Parry", "Detect"]);
    expect(convert({ ...aarakocra, legendary: [{ name: "x", entries: ["y"] }] }).npc.legendaryActions).toBe(3);
    expect(convert(aarakocra).npc).toMatchObject({ hasBonusAction: false, hasReactions: false, legendaryActions: 0 });
  });

  it("CA8 builds the token and art urls from the image base and the encoded name", () => {
    const entry = convert({ ...aarakocra, name: "Air Elemental/Myrmidon" });
    expect(entry.tokenUrl).toBe("https://img.test/bestiary/tokens/MM/Air%20Elemental%2FMyrmidon.webp");
    expect(entry.imageUrl).toBe("https://img.test/bestiary/MM/Air%20Elemental%2FMyrmidon.webp");
    expect(convert({ ...aarakocra, hasToken: false, hasFluffImages: false })).toMatchObject({ tokenUrl: "", imageUrl: "" });
  });

  it("CA6 keeps DC and recharge readable, including in action names", () => {
    const { actions } = convert({ ...aarakocra, trait: [], action: [
      { name: "Breath {@recharge 5}", entries: ["Each creature makes a {@dc 14} Dexterity saving throw."] },
      { name: "Gaze {@recharge}", entries: ["x"] },
    ] }).npc;
    expect(actions[0]).toMatchObject({ name: "Breath (Recharge 5-6)", description: "Each creature makes a DC 14 Dexterity saving throw." });
    expect(actions[1].name).toBe("Gaze (Recharge 6)");
  });

  it("CA17 a terms dictionary changes the words written into the sheet", () => {
    const entry = convertMonster(aarakocra, IMG, { sizes: { M: "Médio" }, alignments: { N: "neutro", G: "bom" } });
    expect(entry.npc.type).toBe("Médio humanoid (aarakocra), neutro bom");
  });
});

describe("fetching", () => {
  const files = {
    "https://x.test/data/bestiary/index.json": { MM: "bestiary-mm.json", VGM: "bestiary-vgm.json" },
    "https://x.test/data/bestiary/bestiary-mm.json": { monster: [aarakocra] },
    "https://x.test/data/bestiary/bestiary-vgm.json": { monster: [{ ...aarakocra, name: "Other", source: "VGM" }] },
  };
  const calls = [];
  const fetcher = async (url) => {
    calls.push(url);
    return files[url] ? { ok: true, json: async () => files[url] } : { ok: false, json: async () => ({}) };
  };

  it("CA9 lists the sources and rejects non-http urls before any request", async () => {
    expect(await fetchBestiarySources("https://x.test/data", fetcher)).toEqual(["MM", "VGM"]);
    calls.length = 0;
    await expect(fetchBestiarySources("ftp://x.test/data/", fetcher)).rejects.toThrow("Invalid URL");
    expect(calls).toEqual([]);
  });

  it("CA10 downloads only the chosen sources, one request each", async () => {
    calls.length = 0;
    const list = await fetchMonsters("https://x.test/data/", IMG, ["VGM"], undefined, fetcher);
    expect(list.map((e) => e.name)).toEqual(["Other"]);
    expect(calls).toEqual(["https://x.test/data/bestiary/index.json", "https://x.test/data/bestiary/bestiary-vgm.json"]);
  });

  it("CA10 a failing or unknown source aborts with an error", async () => {
    await expect(fetchMonsters("https://x.test/data/", IMG, ["MM", "NOPE"], undefined, fetcher)).rejects.toThrow("Unknown source: NOPE");
    await expect(fetchMonsters("https://x.test/data/", IMG, ["MM"], undefined, async () => ({ ok: false }))).rejects.toThrow("Download failed");
  });

  it("CA10 a file without monster[] is an error", async () => {
    const empty = async (url) => ({ ok: true, json: async () => (url.endsWith("index.json") ? { MM: "a.json" } : {}) });
    await expect(fetchMonsters("https://x.test/data/", IMG, ["MM"], undefined, empty)).rejects.toThrow("No monsters in MM");
  });

  it("exposes the default image base", () => {
    expect(DEFAULT_IMG_BASE_URL).toContain("5etools-img");
  });
});

describe("filterMonsters", () => {
  const list = [
    convert(aarakocra),
    convert({ ...aarakocra, name: "Zombie", source: "MM", type: "undead", size: ["M"], cr: "1/4" }),
    convert({ ...aarakocra, name: "Ancient Dragon", source: "VGM", type: "dragon", size: ["G"], cr: "24" }),
  ];
  const names = (filter) => filterMonsters(list, filter).map((e) => e.name);

  it("CA12 an empty filter returns everything", () => {
    expect(names({})).toHaveLength(3);
  });

  it("CA12 searches by name ignoring case and accents", () => {
    expect(names({ query: "ZÓMBIE" })).toEqual(["Zombie"]);
  });

  it("CA12 combines cr, type, size and source with AND", () => {
    expect(names({ cr: "1/4" })).toEqual(["Aarakocra", "Zombie"]);
    expect(names({ cr: "1/4", type: "undead" })).toEqual(["Zombie"]);
    expect(names({ size: "G", source: "VGM" })).toEqual(["Ancient Dragon"]);
    expect(names({ size: "G", source: "MM" })).toEqual([]);
  });
});
