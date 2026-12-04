import { t } from "./i18n.js";
import { summarizeSheetMessage } from "./chat.js";
import { initiative, setPath } from "./sheet.js";
import { npcModifier, setNpcPath } from "./npc.js";
import { Kind } from "./journal.js";

// What the sheet's buttons do (roll, print, initiative, edit, rename). The Owlbear SDK and the Vue state are injected.
export function createSheetActions({ itemId, tokenId, getItem, getSheet, canEdit, getItems, sendSheetRoll, sendFeature, saveSheet, saveItems, initiativeTokens, setInitiative, openTracker, notify }) {
  const isNpc = () => getItem().kind === Kind.NPC;

  // Rolls into the chat and gives the roller a toast too, so the result is visible even when the chat is closed.
  async function announce(spec) {
    const result = await sendSheetRoll({ ...spec, character: getItem().title });
    if (result.error) {
      notify(t(`chat.${result.error}`), "ERROR");
      return null;
    }
    notify(summarizeSheetMessage(result.message));
    return result.message;
  }

  const failed = (error) => notify(`${t("initiative.failed")}: ${error.message}`, "ERROR");
  const safely = (action) => async (...args) => {
    try {
      await action(...args);
    } catch (error) {
      failed(error);
    }
  };

  // One d20 serves both: it is the chat card and the value that goes into the initiative order.
  async function rollInitiative(mode) {
    const tokens = await initiativeTokens(itemId, tokenId);
    if (!tokens.length) return notify(t("initiative.noToken"), "WARNING");
    const sheet = getSheet();
    const bonus = isNpc() ? npcModifier(sheet.abilities.dex) : initiative(sheet);
    const message = await announce({ label: t("sheet.initiative"), modifier: bonus, mode });
    if (!message) return;
    await setInitiative(tokens, message.check.total, bonus);
    await openTracker();
  }

  async function printFeature(feature) {
    const result = await sendFeature({ ...feature, character: getItem().title });
    notify(result.error ? t(`chat.${result.error}`) : t("chat.featureSent"), result.error ? "WARNING" : "DEFAULT");
  }

  return {
    rollFromSheet: safely(announce),
    printFeature: safely(printFeature),
    rollInitiative: safely(rollInitiative),
    updateSheet: (path, value) => canEdit() && saveSheet(itemId, (isNpc() ? setNpcPath : setPath)(getSheet(), path, value)),
    rename: (title) => title.trim() && saveItems(getItems().map((i) => (i.id === itemId ? { ...i, title: title.trim() } : i))),
  };
}
