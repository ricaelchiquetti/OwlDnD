<script setup>
import { computed, onMounted, ref } from "vue";
import OBR from "@owlbear-rodeo/sdk";
import { t } from "../i18n.js";
import { items, sheets, user } from "../store.js";
import { SHEET_TOKEN_KEY, isVisible } from "../journal.js";
import { normalizeAnySheet } from "../npc.js";
import { hpOfToken, nextHp } from "../tokenHp.js";
import { saveHp } from "../hpStore.js";

const kind = new URLSearchParams(location.search).get("kind") === "temp" ? "temp" : "hp";
const isTemp = kind === "temp";
const tokenId = ref(null);
const tokenMetadata = ref({});
const sheetId = ref(null);
const draft = ref("");

// The embed lives inside Owlbear's token menu; it follows whatever is selected.
async function readSelection() {
  const selection = (await OBR.player.getSelection()) ?? [];
  const [token] = selection.length === 1 ? await OBR.scene.items.getItems(selection) : [];
  tokenId.value = token?.id ?? null;
  tokenMetadata.value = token?.metadata ?? {};
  sheetId.value = token?.metadata?.[SHEET_TOKEN_KEY] ?? null;
}
onMounted(() => OBR.onReady(() => {
  readSelection();
  OBR.player.onChange(readSelection);
  OBR.scene.items.onChange(readSelection);
}));

const entry = computed(() => items.value.find((i) => i.id === sheetId.value));
const sheet = computed(() => sheets.value[sheetId.value] && normalizeAnySheet(sheets.value[sheetId.value]));
const combat = computed(() => sheet.value && hpOfToken(sheet.value, tokenMetadata.value));
const usable = computed(() => (isTemp ? combat.value?.hpTemp > 0 : combat.value?.hpMax > 0) && entry.value && isVisible(entry.value, user.value));
const placeholder = computed(() => (isTemp ? String(combat.value.hpTemp) : `${combat.value.hpCurrent}/${combat.value.hpMax}${combat.value.hpTemp ? ` (+${combat.value.hpTemp})` : ''}`));

// "-5" damage, "+5" healing, "12" sets the value; damage eats temporary hit points first. The temp row edits only the temporary ones.
function apply(text) {
  const next = nextHp(sheet.value, tokenMetadata.value, text, kind);
  if (!next) return;
  draft.value = "";
  saveHp({ sheetId: sheetId.value, tokenId: tokenId.value, sheet: sheet.value, ...next });
}
</script>

<template>
  <div v-if="usable" class="hp-embed">
    <input v-model="draft" :placeholder="placeholder" :aria-label="isTemp ? t('sheet.hpTemp') : t('sheet.hpCurrent')" @keydown.enter="apply(draft)" />
  </div>
</template>
