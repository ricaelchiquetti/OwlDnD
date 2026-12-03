import { SKILLS, Ability, abilityModifier } from "./sheet.js";
import { createNpcSheet, newAction, xpForChallenge } from "./npc.js";
import { stripTags, flattenAll, normalizeBase, getJson, fold } from "./codex.js";

export const DEFAULT_IMG_BASE_URL = "https://cdn.jsdelivr.net/gh/5etools-mirror-3/5etools-img@main/";

// Every word the converter writes into a sheet comes from here, so a translation is a different dictionary, not new logic.
export const EN_MONSTER_TERMS = Object.freeze({
  sizes: { T: "Tiny", S: "Small", M: "Medium", L: "Large", H: "Huge", G: "Gargantuan" },
  alignments: { L: "lawful", N: "neutral", C: "chaotic", G: "good", E: "evil", U: "unaligned", A: "any alignment" },
  passivePerception: "passive Perception",
});

const TOKEN_SIZE = { T: 1, S: 1, M: 1, L: 2, H: 3, G: 4 };
const DEFAULT_LEGENDARY_ACTIONS = 3;
const MAX_DAMAGE_LINES = 2;
const withTerms = (terms) => ({ ...EN_MONSTER_TERMS, ...terms, sizes: { ...EN_MONSTER_TERMS.sizes, ...terms?.sizes }, alignments: { ...EN_MONSTER_TERMS.alignments, ...terms?.alignments } });

// {resist:[...], note, preNote}, {special} or a plain string -> readable text.
const listItem = (item, key) => typeof item === "string"
  ? item
  : item.special ?? [item.preNote, (item[key] ?? []).map((inner) => listItem(inner, key)).join(", "), item.note].filter(Boolean).join(" ");
const listText = (list = [], key) => list.map((item) => listItem(item, key)).join(", ");

const bonus = (text) => parseInt(text, 10) || 0;
const skillKey = (name) => name.replace(/ (\w)/g, (_, letter) => letter.toUpperCase());

function speedText(speed = {}) {
  const parts = Object.entries(speed)
    .filter(([, value]) => typeof value !== "boolean")
    .map(([mode, value]) => {
      const { number, condition } = typeof value === "object" ? value : { number: value };
      return `${mode === "walk" ? "" : `${mode} `}${number} ft.${condition ? ` ${condition}` : ""}`;
    });
  return parts.join(", ");
}

const rawText = (entries = []) => entries.filter((entry) => typeof entry === "string").join(" ");
const ATTACK = /\{@atk ([a-z,]+)\}/;
const HIT_BONUS = /\{@hit (-?\d+)\}/;
const REACH_AND_TARGET = /(?:reach|range) ([^,{]+),\s*([^.{]+)\.\s*\{@h\}/;
const DAMAGE = /\{@damage ([^}|]+)\}\)?(?:\s+(\w+) damage)?/g;
const FIRST_DAMAGE_CLAUSE = /^.*?damage\b\.?\s*/;

function attackFields(text) {
  const codes = text.match(ATTACK)?.[1].split(",");
  const [, afterHit] = text.split("{@h}");
  if (!codes || afterHit === undefined) return null;
  const [, reach = "", target = ""] = text.match(REACH_AND_TARGET) ?? [];
  const [damage1, damage2] = [...afterHit.matchAll(DAMAGE)].slice(0, MAX_DAMAGE_LINES).map(([, dice, type = ""]) => ({ dice: dice.replace(/\s+/g, ""), type }));
  return {
    attack: true,
    kind: codes.some((code) => code.startsWith("m")) ? "melee" : "ranged",
    toHit: bonus(text.match(HIT_BONUS)?.[1]),
    reach, target,
    ...(damage1 && { damage1 }), ...(damage2 && { damage2 }),
    rest: stripTags(afterHit).replace(FIRST_DAMAGE_CLAUSE, ""),
  };
}

function convertAction({ name, entries = [] }) {
  const [first, ...others] = entries;
  const { rest, ...attack } = (typeof first === "string" && attackFields(first)) || {};
  const description = rest === undefined ? flattenAll(entries) : [rest, flattenAll(others)].filter(Boolean).join("\n");
  return { ...newAction(), name: stripTags(name), ...attack, description };
}

const convertActions = (list = []) => list.map(convertAction);

const crOf = (raw) => (typeof raw.cr === "object" ? raw.cr?.cr : raw.cr) ?? "";
const typeOf = (raw) => (typeof raw.type === "object" ? raw.type?.type : raw.type) ?? "";
const imageUrl = (base, folder, source, name) => `${base}bestiary/${folder}${source}/${encodeURIComponent(name)}.webp`;

function typeLine(raw, T) {
  const size = T.sizes[raw.size?.[0]] ?? "";
  const tags = (raw.type?.tags ?? []).filter((tag) => typeof tag === "string");
  const kind = [typeOf(raw), tags.length && `(${tags.join(", ")})`].filter(Boolean).join(" ");
  const alignment = (raw.alignment ?? []).filter((code) => typeof code === "string").map((code) => T.alignments[code] ?? code).join(" ");
  return [[size, kind].filter(Boolean).join(" "), alignment].filter(Boolean).join(", ");
}

function abilitiesAndSaves(raw) {
  const abilities = Object.fromEntries(Object.values(Ability).map((key) => [key, raw[key] ?? 10]));
  const saves = Object.fromEntries(Object.values(Ability).map((key) => [key, raw.save?.[key] === undefined ? 0 : bonus(raw.save[key]) - abilityModifier(abilities[key])]));
  return { abilities, saves };
}

function skillTotals(raw) {
  const skills = createNpcSheet().skills;
  Object.entries(raw.skill ?? {}).forEach(([name, value]) => {
    if (skillKey(name) in SKILLS) skills[skillKey(name)] = bonus(value);
  });
  return skills;
}

// Tags whose useful text is not their first field: stripTags would turn "{@dc 14}" into a bare "14" and drop "{@recharge}" entirely.
const RECHARGE_ALWAYS = "(Recharge 6)";
const withReadableTags = (raw) => JSON.parse(JSON.stringify(raw)
  .replace(/\{@dc (\d+)\}/g, "DC $1")
  .replace(/\{@recharge (\d)\}/g, "(Recharge $1-6)")
  .replace(/\{@recharge\}/g, RECHARGE_ALWAYS));

export function convertMonster(rawMonster, imgBaseUrl, terms) {
  const raw = withReadableTags(rawMonster);
  const T = withTerms(terms);
  const img = normalizeBase(imgBaseUrl);
  const [firstAc] = raw.ac ?? [];
  const ac = typeof firstAc === "object" ? firstAc : { ac: firstAc };
  const cr = crOf(raw);
  const { source, name } = raw;
  const art = raw.token ?? raw;
  const hpMax = raw.hp?.average ?? 0;
  const npc = {
    ...createNpcSheet(),
    type: typeLine(raw, T),
    combat: { ...createNpcSheet().combat, ac: ac.ac ?? 10, acType: stripTags((ac.from ?? []).join(", ")), speed: speedText(raw.speed), hpMax, hpCurrent: hpMax, hpFormula: raw.hp?.formula ?? "" },
    ...abilitiesAndSaves(raw),
    skills: skillTotals(raw),
    vulnerabilities: listText(raw.vulnerable, "vulnerable"), resistances: listText(raw.resist, "resist"),
    damageImmunities: listText(raw.immune, "immune"), conditionImmunities: listText(raw.conditionImmune, "conditionImmune"),
    senses: [...(raw.senses ?? []), raw.passive && `${T.passivePerception} ${raw.passive}`].filter(Boolean).join(", "),
    languages: stripTags((raw.languages ?? []).join(", ")),
    challenge: cr, xp: xpForChallenge(cr) ?? 0, tokenSize: TOKEN_SIZE[raw.size?.[0]] ?? 1,
    hasBonusAction: Boolean(raw.bonus?.length), hasReactions: Boolean(raw.reaction?.length),
    legendaryActions: raw.legendary?.length ? raw.legendaryActions ?? DEFAULT_LEGENDARY_ACTIONS : 0,
    actions: [...convertActions(raw.trait), ...convertActions(raw.action)],
    bonusActions: convertActions(raw.bonus), reactions: convertActions(raw.reaction), legendary: convertActions(raw.legendary),
  };
  return {
    source, name, cr, type: typeOf(raw), size: raw.size?.[0] ?? "",
    tokenUrl: raw.hasToken ? imageUrl(img, "tokens/", art.source ?? source, art.name ?? name) : "",
    imageUrl: raw.hasFluffImages ? imageUrl(img, "", source, name) : "",
    npc,
  };
}

const getIndex = (base, fetcher) => getJson(`${base}bestiary/index.json`, fetcher);

export async function fetchBestiarySources(baseUrl, fetcher = (url) => fetch(url)) {
  return Object.keys(await getIndex(normalizeBase(baseUrl), fetcher));
}

export async function fetchMonsters(baseUrl, imgBaseUrl, sources, terms, fetcher = (url) => fetch(url)) {
  const base = normalizeBase(baseUrl);
  const index = await getIndex(base, fetcher);
  const perSource = await Promise.all(sources.map(async (source) => {
    if (!index[source]) throw new Error(`Unknown source: ${source}`);
    const { monster } = await getJson(`${base}bestiary/${index[source]}`, fetcher);
    if (!Array.isArray(monster)) throw new Error(`No monsters in ${source}`);
    return monster.map((raw) => convertMonster(raw, imgBaseUrl, terms));
  }));
  return perSource.flat();
}

const matches = (value, wanted) => !wanted || value === wanted;

export const filterMonsters = (list, { query = "", cr, type, size, source } = {}) => {
  const needle = fold(query.trim());
  return list.filter((entry) => matches(entry.cr, cr) && matches(entry.type, type) && matches(entry.size, size) && matches(entry.source, source) && fold(entry.name).includes(needle));
};
