import { applyHpInput, applyTempInput } from "./hp.js";

// An NPC's current hit points live on its token (so three goblins are hurt separately); a character's live on the sheet.
export const HP_TOKEN_KEY = "owldnd/hp";

// `sheet` is a normalized sheet or NPC; a token without its own hit points (older tokens) falls back to the sheet's values.
export function hpOfToken(sheet, tokenMetadata) {
  const { hpCurrent, hpMax, hpTemp } = sheet.combat;
  const own = sheet.npc ? tokenMetadata?.[HP_TOKEN_KEY] : undefined;
  if (!own) return { hpCurrent, hpMax, hpTemp };
  return { hpCurrent: Math.min(Math.max(own.current, 0), hpMax), hpMax, hpTemp: Math.max(own.temp, 0) };
}

// The new { current, temp } after typing "-5", "+5" or "12" (kind "temp" edits only the temporary ones); null when the text is not a number.
export function nextHp(sheet, tokenMetadata, text, kind = "hp") {
  const { hpCurrent, hpMax, hpTemp } = hpOfToken(sheet, tokenMetadata);
  if (kind === "temp") {
    const temp = applyTempInput(hpTemp, text);
    return temp === null ? null : { current: hpCurrent, temp };
  }
  const result = applyHpInput({ current: hpCurrent, max: hpMax, temp: hpTemp }, text);
  return result && { current: result.current, temp: result.temp };
}
