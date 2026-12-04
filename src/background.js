import OBR from "@owlbear-rodeo/sdk";
import { assetUrl } from "./assetUrl.js";
import { SHEET_TOKEN_KEY } from "./journal.js";
import { INITIATIVE_KEY } from "./initiative.js";
import { openItem, openLink, showTracker, openTrackerForEveryone, OPEN_TRACKER_CHANNEL } from "./itemModal.js";
import { setInitiative, removeInitiative } from "./initiativeStore.js";
import { watchHpOverlay } from "./hpOverlay.js";
import { legacyChatKeys } from "./chat.js";
import { watchLight, markItems, unmarkItems, toggleDoors } from "./lightScene.js";
import { registerWallTool } from "./wallToolScene.js";
import { registerDoorsTool } from "./doorsScene.js";
import { LIGHT_KEY, Kind } from "./light.js";

const ICON = assetUrl("sheet-icon.svg");
const INITIATIVE_ICON = assetUrl("initiative-icon.svg");
// Added from the context menu with no roll: the value starts at 0 and the GM edits it. Only the sheet click rolls.
const UNROLLED_INITIATIVE = 0;
const HP_EMBED_HEIGHT = 48;
const isCharacterToken = { key: "layer", value: "CHARACTER" };
const hasInitiative = { key: ["metadata", INITIATIVE_KEY], value: undefined, operator: "!=" };
const noInitiative = { key: ["metadata", INITIATIVE_KEY], value: undefined };
const isLinked = { key: ["metadata", SHEET_TOKEN_KEY], value: undefined, operator: "!=" };
const notLinked = { key: ["metadata", SHEET_TOKEN_KEY], value: undefined };

OBR.onReady(() => {
  OBR.contextMenu.create({
    id: "owldnd/link-character",
    icons: [{ icon: ICON, label: "Link character", filter: { max: 1, every: [isCharacterToken, notLinked] } }],
    onClick: ({ items }) => openLink(items[0].id),
  });
  OBR.contextMenu.create({
    id: "owldnd/open-sheet",
    icons: [{ icon: ICON, label: "Open sheet", filter: { max: 1, every: [isCharacterToken, isLinked] } }],
    onClick: ({ items }) => openItem(items[0].metadata[SHEET_TOKEN_KEY], items[0].id),
  });
  // Embedded in the token menu (below the token): a box that accepts -5 / +5 / 12.
  OBR.contextMenu.create({
    id: "owldnd/hp",
    icons: [{ icon: ICON, label: "HP", filter: { max: 1, every: [isLinked] } }],
    embed: { url: assetUrl("hp.html"), height: HP_EMBED_HEIGHT },
  });
  OBR.contextMenu.create({
    id: "owldnd/add-initiative",
    icons: [{ icon: ICON, label: "Add to initiative", filter: { every: [isCharacterToken, noInitiative] } }],
    onClick: ({ items }) =>
      setInitiative(items.map((item) => item.id), UNROLLED_INITIATIVE, 0).catch((error) => OBR.notification.show(`Could not add to initiative: ${error.message}`, "ERROR")),
  });
  OBR.contextMenu.create({
    id: "owldnd/remove-initiative",
    icons: [{ icon: ICON, label: "Remove from initiative", filter: { every: [isCharacterToken, hasInitiative] } }],
    onClick: ({ items }) => removeInitiative(items.map((item) => item.id)),
  });
  // Left toolbar button. Returning false keeps it from becoming the active tool, so it behaves as a plain button.
  OBR.tool.create({
    id: "owldnd/initiative-tool",
    icons: [{ icon: INITIATIVE_ICON, label: "Initiative" }],
    onClick: () => {
      openTrackerForEveryone();
      return false;
    },
  });
  // The hit point bar over the selected, linked token is drawn as local scene items.
  watchHpOverlay();
  watchLight();
  registerLightMenus().catch((error) => reportSetupError("menus", error));
  registerWallTool().catch((error) => reportSetupError("tool", error));
  registerDoorsTool().catch((error) => reportSetupError("doors", error));
  OBR.broadcast.onMessage(OPEN_TRACKER_CHANNEL, showTracker);
  removeLegacyChat();
});

// These run in the background page, where an unhandled rejection is invisible: show what the host refused.
function reportSetupError(what, error) {
  const detail = (error.error?.details ?? error.details ?? []).map((d) => d.message).join(" | ");
  console.error(`[owldnd] light ${what} failed`, error, detail);
  OBR.notification.show(`OwlDnD light ${what}: ${error.error?.message ?? error.message} ${detail}`, "ERROR");
}

const isLine = { key: "type", value: "LINE" };
const notLine = { key: "type", value: "LINE", operator: "!=" };
const hasLightMarker = { key: ["metadata", LIGHT_KEY], value: undefined, operator: "!=" };
const isDoor = { key: ["metadata", LIGHT_KEY, "kind"], value: Kind.DOOR };
const LINE_MARKS = [["wall", "Mark as wall", Kind.WALL], ["door", "Mark as door", Kind.DOOR], ["window", "Mark as window", Kind.WINDOW]];
const LIGHT_EMBED_HEIGHT = 150; // four rows: three presets and "off"

const lightMenu = (id, label, filter, onClick) =>
  OBR.contextMenu.create({ id: `owldnd/light-${id}`, icons: [{ icon: ICON, label, filter }], onClick: ({ items }) => onClick(items).catch((error) => OBR.notification.show(`Light: ${error.message}`, "ERROR")) });

// Walls, doors and lights are edited by the GM only; everybody else just sees the result.
async function registerLightMenus() {
  if ((await OBR.player.getRole()) !== "GM") return;
  LINE_MARKS.forEach(([id, label, kind]) => lightMenu(id, label, { every: [isLine] }, (items) => markItems(items, kind)));
  lightMenu("toggle-door", "Open / close door", { every: [isLine, isDoor] }, toggleDoors);
  lightMenu("clear", "Remove wall, door or window", { every: [isLine, hasLightMarker] }, unmarkItems);
  // Any other item becomes a light from this embedded menu (torch, lantern, candle or off).
  OBR.contextMenu.create({
    id: "owldnd/light",
    icons: [{ icon: assetUrl("light-icon.svg"), label: "Light", filter: { every: [notLine] } }],
    embed: { url: assetUrl("light.html"), height: LIGHT_EMBED_HEIGHT },
  });
}

// The chat used to live in the room metadata, whose 16 kB limit it blew past. The GM clears the old keys once.
async function removeLegacyChat() {
  if ((await OBR.player.getRole()) !== "GM") return;
  const keys = legacyChatKeys(await OBR.room.getMetadata());
  if (keys.length) await OBR.room.setMetadata(Object.fromEntries(keys.map((key) => [key, undefined])));
}
