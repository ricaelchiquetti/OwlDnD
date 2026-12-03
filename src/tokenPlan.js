import { SHEET_TOKEN_KEY, Kind, canChangeVisibility } from "./journal.js";
import { HP_TOKEN_KEY } from "./tokenHp.js";

const DEFAULT_CELLS = 1;
const validCells = (size) => (Number.isInteger(size) && size >= DEFAULT_CELLS ? size : DEFAULT_CELLS);

// What the new token is made of. It has no visibility field on purpose: the token is always visible to the players.
export function tokenPlan(entry, sheet) {
  const isNpc = entry.kind === Kind.NPC;
  return {
    name: entry.title,
    cells: isNpc ? validCells(sheet.tokenSize) : DEFAULT_CELLS,
    metadata: { [SHEET_TOKEN_KEY]: entry.id, ...(isNpc && { [HP_TOKEN_KEY]: { current: sheet.combat.hpMax, temp: 0 } }) },
  };
}

// Tokens added from the same item step one cell down and right so they do not stack.
export const staggerOffset = (count, cellSize) => ({ x: count * cellSize, y: count * cellSize });

// The GM adds anything; an owner adds their own character; NPCs belong to the GM.
export const canAddToScene = (item, user) => (item.kind === Kind.NPC ? user.role === "GM" : canChangeVisibility(item, user));
