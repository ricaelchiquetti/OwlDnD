import { Ability, ArmorType, EffectMode, EffectTarget, ALL_SAVES, EquipmentKind, newAttack, newEquipment, newItemEffect, normalizeSheet } from "./sheet.js";
import { stripTags, flattenAll, normalizeBase, getJson, fold } from "./codex.js";
import { toPlain } from "./plain.js";

// Every word the converter writes into a sheet comes from here, so a translation is a different dictionary, not new logic.
export const EN_ITEM_TERMS = Object.freeze({
  damageTypes: { A: "acid", B: "bludgeoning", C: "cold", F: "fire", O: "force", L: "lightning", N: "necrotic", P: "piercing", I: "poison", Y: "psychic", R: "radiant", S: "slashing", T: "thunder" },
  properties: { A: "Ammunition", AF: "Automatic fire", BF: "Burst fire", F: "Finesse", H: "Heavy", L: "Light", LD: "Loading", R: "Reach", RLD: "Reload", S: "Special", T: "Thrown", V: "Versatile", "2H": "Two-handed" },
  versatile: "Versatile", attunement: "Requires attunement", strength: "Strength", stealth: "Disadvantage on Stealth checks",
  charges: "Charges", resistance: "Resistance", speed: "Modifies speed",
});

const withTerms = (terms) => ({ ...EN_ITEM_TERMS, ...terms, damageTypes: { ...EN_ITEM_TERMS.damageTypes, ...terms?.damageTypes }, properties: { ...EN_ITEM_TERMS.properties, ...terms?.properties } });

const ARMOR_TYPE = { LA: ArmorType.LIGHT, MA: ArmorType.MEDIUM, HA: ArmorType.HEAVY };
const SHIELD = "S";
const AMMUNITION = new Set(["A", "AF"]);
const RANGED = "R";
const FINESSE = "F";
const VERSATILE = "V";
const REACH = "R";
const NOT_MAGIC = new Set(["none", "unknown"]);
const MELEE_RANGE = "5 ft";
const REACH_RANGE = "10 ft";

const bare = (code) => String(code?.uid ?? code).split("|")[0];
const bonusOf = (text) => parseInt(text, 10);

// --- variants: a template ("+1 Weapon") applied to every base item it requires ---

const valueMatches = (actual, wanted) => [actual].flat().some((a) => [wanted].flat().some((w) => String(a?.uid ?? a) === String(w) || bare(a) === String(w)));
const criterionMatches = (base, criterion) => Object.entries(criterion).every(([key, wanted]) => valueMatches(base[key], wanted));
const isExcluded = (base, excludes = {}) => Object.entries(excludes).some(([key, wanted]) => valueMatches(base[key], wanted));
// {=field} takes the value from the generated item; {=baseName/l} is the base item's name with modifiers (l lower, a article).
const withModifiers = (text, modifiers = "") => {
  const cased = modifiers.includes("l") ? text.toLowerCase() : text;
  return modifiers.includes("a") ? `${/^[aeiou]/i.test(cased) ? "an" : "a"} ${cased}` : cased;
};
const fillPlaceholders = (item, baseName) => (item.entries
  ? { ...item, entries: JSON.parse(JSON.stringify(item.entries).replace(/\{=(\w+)(?:\/(\w+))?\}/g, (_, field, modifiers) => withModifiers(String(field === "baseName" ? baseName : item[field] ?? ""), modifiers))) }
  : item);

export function expandVariants(baseItems, variants) {
  return variants
    .filter((variant) => variant.requires?.length && variant.inherits)
    .flatMap((variant) => baseItems
      .filter((base) => variant.requires.some((criterion) => criterionMatches(base, criterion)) && !isExcluded(base, variant.excludes))
      .map((base) => fillPlaceholders({ ...base, ...variant.inherits, name: `${variant.inherits.namePrefix ?? ""}${base.name}${variant.inherits.nameSuffix ?? ""}` }, base.name)));
}

// --- conversion ---

function kindOf(raw) {
  const type = bare(raw.type ?? "");
  if (ARMOR_TYPE[type]) return EquipmentKind.ARMOR;
  if (type === SHIELD) return EquipmentKind.SHIELD;
  if ((raw.weapon || raw.dmg1) && !AMMUNITION.has(type)) return EquipmentKind.WEAPON;
  if ((raw.rarity && !NOT_MAGIC.has(raw.rarity)) || raw.wondrous) return EquipmentKind.MAGIC;
  return EquipmentKind.ITEM;
}

const effect = (target, fields) => ({ ...newItemEffect(target), ...fields });

function effectsOf(raw) {
  const abilities = Object.values(Ability);
  const fixed = Object.entries(raw.ability?.static ?? {}).filter(([key]) => abilities.includes(key)).map(([ability, value]) => effect(EffectTarget.ABILITY, { ability, mode: EffectMode.SET, value }));
  const added = Object.entries(raw.ability ?? {}).filter(([key, value]) => abilities.includes(key) && typeof value === "number").map(([ability, value]) => effect(EffectTarget.ABILITY, { ability, mode: EffectMode.ADD, value }));
  const ac = bonusOf(raw.bonusAc);
  const save = bonusOf(raw.bonusSavingThrow);
  return [...fixed, ...added, ...(ac ? [effect(EffectTarget.AC, { value: ac })] : []), ...(save ? [effect(EffectTarget.SAVE, { ability: ALL_SAVES, value: save })] : [])];
}

function description(raw, T) {
  const resist = (raw.resist ?? []).filter((r) => typeof r === "string");
  const attunement = raw.reqAttune && (raw.reqAttune === true ? T.attunement : `${T.attunement} ${stripTags(raw.reqAttune)}`);
  return [
    flattenAll(raw.entries), attunement,
    raw.strength && `${T.strength} ${raw.strength}`, raw.stealth && T.stealth,
    raw.charges && `${T.charges}: ${stripTags(String(raw.charges))}`, resist.length && `${T.resistance}: ${resist.join(", ")}`, raw.modifySpeed && T.speed,
  ].filter(Boolean).join("\n");
}

function attackOf(raw, T) {
  const properties = (raw.property ?? []).map(bare);
  const ranged = bare(raw.type) === RANGED;
  const ability = ranged || properties.includes(FINESSE) ? Ability.DEX : Ability.STR;
  const reach = properties.includes(REACH) ? REACH_RANGE : MELEE_RANGE;
  const named = properties.map((code) => (code === VERSATILE && raw.dmg2 ? `${T.versatile} (${raw.dmg2})` : T.properties[code] ?? code));
  const base = newAttack();
  return {
    ...base,
    name: raw.name,
    range: raw.range ? `${raw.range} ft` : reach,
    description: named.join(", "),
    attack: { ...base.attack, enabled: true, ability },
    magicBonus: bonusOf(raw.bonusWeapon) || 0,
    damage: { ...base.damage, enabled: true, dice: raw.dmg1 ?? "", ability, type: T.damageTypes[raw.dmgType] ?? raw.dmgType ?? "" },
  };
}

export function convertItem(raw, terms) {
  const T = withTerms(terms);
  const kind = kindOf(raw);
  const isArmor = kind === EquipmentKind.ARMOR;
  const equipment = {
    ...newEquipment(),
    name: raw.name, kind, weight: Number(raw.weight) || 0, description: description(raw, T),
    ...(isArmor && { armorType: ARMOR_TYPE[bare(raw.type)] }),
    ...((isArmor || kind === EquipmentKind.SHIELD) && { ac: raw.ac ?? 0, acBonus: bonusOf(raw.bonusAc) || 0 }),
    effects: kind === EquipmentKind.MAGIC ? effectsOf(raw) : [],
  };
  return { source: raw.source, name: raw.name, kind, rarity: raw.rarity ?? "none", equipment, attack: kind === EquipmentKind.WEAPON ? attackOf(raw, T) : null };
}

// --- download and catalog ---

const listOf = (file, key, name) => {
  if (!Array.isArray(file[key])) throw new Error(`No items in ${name}`);
  return file[key];
};

export async function fetchItemData(baseUrl, fetcher = (url) => fetch(url)) {
  const base = normalizeBase(baseUrl);
  const [items, baseItems, variants] = await Promise.all([
    getJson(`${base}items.json`, fetcher).then((file) => listOf(file, "item", "items.json")),
    getJson(`${base}items-base.json`, fetcher).then((file) => listOf(file, "baseitem", "items-base.json")),
    getJson(`${base}magicvariants.json`, fetcher).then((file) => listOf(file, "magicvariant", "magicvariants.json")),
  ]);
  return { items, baseItems, variants };
}

// Items written as { _copy: { name, source } } carry only what differs from the item they copy.
function resolveCopies(items, pool) {
  return items.map(({ _copy, _mod, ...own }) => {
    const target = _copy && pool.find((item) => item.name === _copy.name && item.source === _copy.source);
    return target ? { ...target, ...own } : { ...own, ...(_copy && { _copy }) };
  });
}

const allRawItems = ({ items, baseItems, variants }) => [...resolveCopies(items, [...items, ...baseItems]), ...baseItems, ...expandVariants(baseItems, variants)];

export const listItemSources = (data) => [...new Set(allRawItems(data).map((raw) => raw.source))].filter(Boolean).sort();

export const convertItems = (data, sources, terms) => allRawItems(data).filter((raw) => sources.includes(raw.source)).map((raw) => convertItem(raw, terms));

// --- browsing and adding ---

const matches = (value, wanted) => !wanted || value === wanted;

export const filterItems = (list, { query = "", kind, rarity, source } = {}) => {
  const needle = fold(query.trim());
  return list.filter((entry) => matches(entry.kind, kind) && matches(entry.rarity, rarity) && matches(entry.source, source) && fold(entry.name).includes(needle));
};

// The item goes in unequipped; a weapon also adds its attack. The same equipment name is not added twice.
export function addItemToSheet(sheet, { equipment, attack }) {
  const base = normalizeSheet(sheet);
  if (base.equipment.some((existing) => existing.name === equipment.name)) return { sheet: base, added: false };
  return {
    sheet: { ...base, equipment: [...base.equipment, toPlain(equipment)], attacks: attack ? [...base.attacks, toPlain(attack)] : base.attacks },
    added: true,
  };
}
