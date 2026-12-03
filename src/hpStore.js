import OBR from "@owlbear-rodeo/sdk";
import { saveSheet } from "./store.js";
import { setPath } from "./sheet.js";
import { HP_TOKEN_KEY } from "./tokenHp.js";

// An NPC's hit points go to its token and leave the sheet alone; a character's go to the sheet.
export async function saveHp({ sheetId, tokenId, sheet, current, temp }) {
  if (!sheet.npc || !tokenId) return saveSheet(sheetId, setPath(setPath(sheet, "combat.hpCurrent", current), "combat.hpTemp", temp));
  await OBR.scene.items.updateItems([tokenId], ([token]) => {
    token.metadata[HP_TOKEN_KEY] = { current, temp };
  });
}
