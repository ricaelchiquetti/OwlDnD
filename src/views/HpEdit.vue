<script setup>
import { computed, onMounted, ref } from "vue";
import OBR from "@owlbear-rodeo/sdk";
import { t } from "../i18n.js";
import { sheets } from "../store.js";
import { normalizeAnySheet } from "../npc.js";
import { hpOfToken, nextHp } from "../tokenHp.js";
import { saveHp } from "../hpStore.js";
import { HP_EDIT_ID } from "../itemModal.js";

const params = new URLSearchParams(location.search);
const sheetId = params.get("sheet");
const tokenId = params.get("token");
const kind = params.get("kind") === "temp" ? "temp" : "hp";
const isTemp = kind === "temp";
const tokenMetadata = ref({});
const sheet = computed(() => sheets.value[sheetId] && normalizeAnySheet(sheets.value[sheetId]));
const combat = computed(() => sheet.value && hpOfToken(sheet.value, tokenMetadata.value));
const draft = ref("");
const field = ref(null);

// `autofocus` is ignored inside Owlbear's popover frame, so focus the frame and the field by hand once the popover is on screen.
const FOCUS_DELAY_MS = 50;
onMounted(() => {
  OBR.onReady(async () => {
    const [token] = await OBR.scene.items.getItems([tokenId]);
    tokenMetadata.value = token?.metadata ?? {};
  });
  setTimeout(() => {
    window.focus();
    field.value?.focus();
  }, FOCUS_DELAY_MS);
});

const placeholder = computed(() => (isTemp ? `${t("sheet.hpTemp")}: ${combat.value.hpTemp}` : `${combat.value.hpCurrent}/${combat.value.hpMax}`));

// "-5" damage, "+5" healing, "12" sets the value; damage eats temporary hit points first.
function commit() {
  const next = nextHp(sheet.value, tokenMetadata.value, draft.value, kind);
  if (!next) return;
  saveHp({ sheetId, tokenId, sheet: sheet.value, ...next });
  OBR.popover.close(HP_EDIT_ID);
}
</script>

<template>
  <div v-if="combat" class="hp-edit">
    <input ref="field" v-model="draft" :placeholder="placeholder" :aria-label="placeholder" @keydown.enter="commit" @keydown.esc="OBR.popover.close(HP_EDIT_ID)" />
  </div>
</template>
