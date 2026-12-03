import { describe, it, expect } from "vitest";
import { fetchItemData, expandVariants, convertItem, convertItems, listItemSources, filterItems, addItemToSheet } from "./items.js";
import { createSheet, normalizeSheet } from "./sheet.js";

const longsword = { name: "Longsword", source: "PHB", type: "M", rarity: "none", weight: 3, weaponCategory: "martial", property: ["V"], dmg1: "1d8", dmg2: "1d10", dmgType: "S", weapon: true, sword: true };
const rapier = { name: "Rapier", source: "PHB", type: "M", weight: 2, weaponCategory: "martial", property: ["F"], dmg1: "1d8", dmgType: "P", weapon: true, sword: true };
const longbow = { name: "Longbow", source: "PHB", type: "R", weight: 2, weaponCategory: "martial", property: ["A", "H", "2H"], range: "150/600", dmg1: "1d8", dmgType: "P", weapon: true, bow: true };
const arrow = { name: "Arrow", source: "PHB", type: "A", weight: 0.05, arrow: true };
const plate = { name: "Plate Armor", source: "PHB", type: "HA", weight: 65, ac: 18, strength: "15", stealth: true, armor: true, entries: ["Plate consists of {@item interlocking|phb} plates."] };
const shield = { name: "Shield", source: "PHB", type: "S", weight: 6, ac: 2, entries: ["A shield."] };
const rope = { name: "Rope", source: "PHB", type: "G", weight: 10, entries: ["50 feet of {@b hempen} rope."] };

const plusOneWeapon = { name: "+1 Weapon", requires: [{ weapon: true }], excludes: { name: ["Net"] }, inherits: { namePrefix: "+1 ", source: "DMG", rarity: "uncommon", bonusWeapon: "+1", entries: ["You have a {=bonusWeapon} bonus to attack and damage rolls."] } };
const plusOneArmor = { name: "+1 Armor", requires: [{ type: "HA" }, { type: "LA" }], inherits: { namePrefix: "+1 ", source: "DMG", rarity: "rare", bonusAc: "+1", entries: ["You have a {=bonusAc} bonus to AC."] } };

const weaponEntry = (raw) => convertItem(raw);

describe("expandVariants", () => {
  it("CA2 makes one item per matching base item, named prefix + base + suffix, honoring excludes", () => {
    const items = expandVariants([longsword, rapier, plate, { ...rapier, name: "Net" }], [plusOneWeapon]);
    expect(items.map((i) => i.name)).toEqual(["+1 Longsword", "+1 Rapier"]);
    expect(items[0]).toMatchObject({ source: "DMG", rarity: "uncommon", bonusWeapon: "+1", dmg1: "1d8", weight: 3 });
  });

  it("CA2 matches any of the requires criteria, and every key inside one criterion; suffixes are appended", () => {
    const light = { name: "Light", requires: [{ type: "LA" }], inherits: { nameSuffix: " of Ease" } };
    const names = expandVariants([plate, { ...plate, name: "Leather", type: "LA" }], [plusOneArmor, light]).map((i) => i.name);
    expect(names).toEqual(["+1 Plate Armor", "+1 Leather", "Leather of Ease"]);
    expect(expandVariants([plate], [{ name: "x", requires: [{ type: "HA", weapon: true }], inherits: {} }])).toEqual([]);
  });

  it("CA2 array excludes and property requirements look inside the base item's lists", () => {
    const twoHanded = { name: "Big", requires: [{ weapon: true }], excludes: { property: ["2H"] }, inherits: { namePrefix: "Big " } };
    expect(expandVariants([longsword, longbow], [twoHanded]).map((i) => i.name)).toEqual(["Big Longsword"]);
  });

  it("CA3 fills {=field} placeholders in the description", () => {
    const [item] = expandVariants([longsword], [plusOneWeapon]);
    expect(item.entries).toEqual(["You have a +1 bonus to attack and damage rolls."]);
  });

  it("CA3 {=baseName} gives the base item's name, with /l lowercase and /a an article", () => {
    const variant = { name: "Slaying", requires: [{ weapon: true }], inherits: { namePrefix: "Slaying ", entries: ["{=baseName} / {=baseName/l} / {=baseName/al}"] } };
    expect(expandVariants([longsword, { ...longsword, name: "Axe" }], [variant]).map((i) => i.entries[0])).toEqual(["Longsword / longsword / a longsword", "Axe / axe / an axe"]);
  });

  it("ignores variants without requires or inherits", () => {
    expect(expandVariants([longsword], [{ name: "none" }, { name: "x", inherits: {} }])).toEqual([]);
  });
});

describe("convertItem: plain gear, armor, shield", () => {
  it("CA4 a plain item keeps name, weight and a plain-text description, unequipped with qty 1", () => {
    expect(convertItem(rope)).toMatchObject({ source: "PHB", name: "Rope", kind: "item", attack: null, equipment: { name: "Rope", weight: 10, qty: 1, equipped: false, kind: "item", description: "50 feet of hempen rope." } });
  });

  it("CA5 armor gets its type and base ac, and requirements go to the description", () => {
    const { equipment, kind } = convertItem(plate);
    expect(kind).toBe("armor");
    expect(equipment).toMatchObject({ kind: "armor", armorType: "heavy", ac: 18, acBonus: 0, effects: [] });
    expect(equipment.description).toContain("Strength 15");
    expect(equipment.description).toContain("Stealth");
  });

  it("CA5 a source suffix on the type is accepted, and a shield keeps ac as its bonus", () => {
    expect(convertItem({ ...plate, type: "MA|XPHB" }).equipment).toMatchObject({ kind: "armor", armorType: "medium" });
    expect(convertItem({ ...plate, type: "LA" }).equipment.armorType).toBe("light");
    expect(convertItem(shield).equipment).toMatchObject({ kind: "shield", ac: 2, acBonus: 0 });
  });

  it("CA7 bonusAc on armor or shield is the item's acBonus, not an effect", () => {
    const plusOne = expandVariants([plate], [plusOneArmor])[0];
    expect(convertItem(plusOne)).toMatchObject({ name: "+1 Plate Armor", equipment: { kind: "armor", ac: 18, acBonus: 1, effects: [] } });
    expect(convertItem({ ...shield, bonusAc: "+2", rarity: "rare" }).equipment.acBonus).toBe(2);
  });
});

describe("convertItem: magic effects", () => {
  const magic = { source: "DMG", rarity: "rare", wondrous: true, entries: ["Magic."] };

  it("CA6 ability.static sets the score", () => {
    const { equipment } = convertItem({ ...magic, name: "Gauntlets of Ogre Power", ability: { static: { str: 19 } }, reqAttune: true });
    expect(equipment).toMatchObject({ kind: "magic", effects: [{ target: "ability", ability: "str", mode: "set", value: 19 }] });
    expect(equipment.description).toContain("Requires attunement");
  });

  it("CA6 a plain ability bonus adds to the score", () => {
    expect(convertItem({ ...magic, name: "Belt", ability: { wis: 2, con: 1 } }).equipment.effects).toEqual([
      { target: "ability", ability: "wis", mode: "add", value: 2 }, { target: "ability", ability: "con", mode: "add", value: 1 },
    ]);
  });

  it("CA6 bonusAc is an AC effect and bonusSavingThrow a saves-on-all effect", () => {
    const { effects } = convertItem({ ...magic, name: "Ring of Protection", bonusAc: "+1", bonusSavingThrow: "+1" }).equipment;
    expect(effects).toEqual([
      { target: "ac", ability: "", mode: "add", value: 1 },
      { target: "save", ability: "all", mode: "add", value: 1 },
    ]);
  });

  it("CA8 effects with no sheet field stay in the description and no effect is invented", () => {
    const { equipment } = convertItem({ ...magic, name: "Boots", modifySpeed: { equal: { walk: "fly" } }, resist: ["fire"], charges: 3, reqAttune: "by a wizard" });
    expect(equipment).toMatchObject({ kind: "magic", effects: [] });
    expect(equipment.description).toMatch(/fire/);
    expect(equipment.description).toMatch(/Charges: 3/);
    expect(equipment.description).toMatch(/Requires attunement by a wizard/);
  });

  it("CA8 a charges value written as a dice tag is shown as plain text", () => {
    expect(convertItem({ name: "Pick", source: "DMG", rarity: "rare", charges: "{@dice 1d6 + 1}" }).equipment.description).toBe("Charges: 1d6 + 1");
  });

  it("a rarity of none or unknown is not magic", () => {
    expect(convertItem({ ...rope, rarity: "none" }).kind).toBe("item");
    expect(convertItem({ ...rope, rarity: "unknown" }).kind).toBe("item");
    expect(convertItem({ ...rope, rarity: "uncommon" }).kind).toBe("magic");
  });
});

describe("convertItem: weapons", () => {
  it("CA9 a melee weapon is equipment plus a Strength attack with its damage", () => {
    const { kind, equipment, attack } = weaponEntry(longsword);
    expect(kind).toBe("weapon");
    expect(equipment).toMatchObject({ kind: "weapon", name: "Longsword", weight: 3 });
    expect(attack).toMatchObject({
      name: "Longsword", range: "5 ft", magicBonus: 0,
      attack: { enabled: true, ability: "str", proficient: false },
      damage: { enabled: true, dice: "1d8", ability: "str", type: "slashing" },
    });
  });

  it("CA9 finesse and ranged weapons use Dexterity; ranged shows normal/long range", () => {
    expect(weaponEntry(rapier).attack.attack.ability).toBe("dex");
    const bow = weaponEntry(longbow).attack;
    expect(bow).toMatchObject({ range: "150/600 ft", attack: { ability: "dex" }, damage: { ability: "dex", type: "piercing" } });
  });

  it("CA9 reach weapons show 10 ft", () => {
    expect(weaponEntry({ ...longsword, property: ["R", "2H"] }).attack.range).toBe("10 ft");
  });

  it("CA10 bonusWeapon becomes the attack's magic bonus", () => {
    const plusOne = expandVariants([longsword], [plusOneWeapon])[0];
    expect(convertItem(plusOne)).toMatchObject({ name: "+1 Longsword", kind: "weapon", attack: { name: "+1 Longsword", magicBonus: 1 } });
  });

  it("CA11 versatile damage and properties go to the attack description", () => {
    expect(weaponEntry(longsword).attack.description).toBe("Versatile (1d10)");
    expect(weaponEntry(rapier).attack.description).toBe("Finesse");
    expect(weaponEntry(longbow).attack.description).toBe("Ammunition, Heavy, Two-handed");
  });

  it("ammunition is not a weapon with an attack", () => {
    expect(convertItem(arrow)).toMatchObject({ kind: "item", attack: null });
  });

  it("CA17 a terms dictionary changes the words written into the sheet", () => {
    const { attack } = convertItem(longsword, { damageTypes: { S: "cortante" }, versatile: "Versátil" });
    expect(attack.damage.type).toBe("cortante");
    expect(attack.description).toBe("Versátil (1d10)");
  });
});

describe("fetching and catalog", () => {
  const files = {
    "https://x.test/data/items.json": { item: [rope, { ...rope, name: "Copy", _copy: { name: "Rope", source: "PHB" } }] },
    "https://x.test/data/items-base.json": { baseitem: [longsword, plate] },
    "https://x.test/data/magicvariants.json": { magicvariant: [plusOneWeapon] },
  };
  const calls = [];
  const fetcher = async (url) => {
    calls.push(url);
    return files[url] ? { ok: true, json: async () => files[url] } : { ok: false, json: async () => ({}) };
  };

  it("CA1 downloads the three files; a non-http url is rejected before any request", async () => {
    const data = await fetchItemData("https://x.test/data", fetcher);
    expect(calls).toHaveLength(3);
    expect(Object.keys(data)).toEqual(["items", "baseItems", "variants"]);
    calls.length = 0;
    await expect(fetchItemData("ftp://x.test/data/", fetcher)).rejects.toThrow("Invalid URL");
    expect(calls).toEqual([]);
  });

  it("CA1 a failing download or a file without its list aborts", async () => {
    await expect(fetchItemData("https://x.test/data/", async () => ({ ok: false }))).rejects.toThrow("Download failed");
    const noList = async () => ({ ok: true, json: async () => ({}) });
    await expect(fetchItemData("https://x.test/data/", noList)).rejects.toThrow("No items");
  });

  it("lists the sources, including the ones of generated variants", async () => {
    const data = await fetchItemData("https://x.test/data/", fetcher);
    expect(listItemSources(data)).toEqual(["DMG", "PHB"]);
  });

  it("converts only the chosen sources, resolving _copy from the base item", async () => {
    const data = await fetchItemData("https://x.test/data/", fetcher);
    expect(convertItems(data, ["DMG"]).map((e) => e.name)).toEqual(["+1 Longsword"]);
    const phb = convertItems(data, ["PHB"]).map((e) => e.name);
    expect(phb).toEqual(expect.arrayContaining(["Rope", "Copy", "Longsword", "Plate Armor"]));
    expect(convertItems(data, ["PHB"]).find((e) => e.name === "Copy").equipment.description).toBe("50 feet of hempen rope.");
  });
});

describe("filterItems", () => {
  const list = [convertItem(rope), convertItem(longsword), convertItem({ ...longsword, name: "Flame Tongue", source: "DMG", rarity: "rare" }), convertItem({ ...rope, name: "Cloak", source: "DMG", rarity: "rare" })];
  const names = (filter) => filterItems(list, filter).map((e) => e.name);

  it("CA12 combines name, kind, rarity and source with AND, ignoring case and accents", () => {
    expect(names({})).toHaveLength(4);
    expect(names({ query: "TÓNGUE" })).toEqual(["Flame Tongue"]);
    expect(names({ kind: "weapon" })).toEqual(["Longsword", "Flame Tongue"]);
    expect(names({ rarity: "rare" })).toEqual(["Flame Tongue", "Cloak"]);
    expect(names({ kind: "weapon", source: "DMG" })).toEqual(["Flame Tongue"]);
    expect(names({ rarity: "none", source: "DMG" })).toEqual([]);
  });
});

describe("addItemToSheet", () => {
  it("CA13 adds the equipment, and the attack for a weapon, without mutating the sheet", () => {
    const sheet = normalizeSheet(createSheet());
    const { sheet: next, added } = addItemToSheet(sheet, convertItem(longsword));
    expect(added).toBe(true);
    expect(next.equipment.map((e) => e.name)).toEqual(["Longsword"]);
    expect(next.equipment[0].equipped).toBe(false);
    expect(next.attacks.map((a) => a.name)).toEqual(["Longsword"]);
    expect(sheet.equipment).toHaveLength(0);
  });

  it("CA13 a non-weapon adds no attack, and the same name is not added twice", () => {
    const first = addItemToSheet(normalizeSheet(createSheet()), convertItem(rope));
    expect(first.sheet.attacks).toHaveLength(0);
    const again = addItemToSheet(first.sheet, convertItem(rope));
    expect(again.added).toBe(false);
    expect(again.sheet.equipment).toHaveLength(1);
  });

  it("CA13 the added magic item keeps its effects", () => {
    const { sheet } = addItemToSheet(normalizeSheet(createSheet()), convertItem({ name: "Ring", source: "DMG", rarity: "rare", bonusAc: "+1" }));
    expect(sheet.equipment[0].effects).toEqual([{ target: "ac", ability: "", mode: "add", value: 1 }]);
  });
});
