import OBR from "@owlbear-rodeo/sdk";
import { t } from "./i18n.js";
import { sheets } from "./store.js";
import { normalizeAnySheet } from "./npc.js";
import { addTokenToScene, SceneTokenError } from "./sceneToken.js";

// The button handler: adds the token and tells the user how it went.
export async function addItemToScene(item) {
  try {
    await addTokenToScene(item, normalizeAnySheet(sheets.value[item.id]));
    OBR.notification.show(t("scene.added"), "SUCCESS");
  } catch (error) {
    const message = error instanceof SceneTokenError ? t(`scene.${error.code}`) : `${t("scene.failed")}: ${error.message}`;
    OBR.notification.show(message, "WARNING");
  }
}
