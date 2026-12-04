<script setup>
import { computed, ref, watch } from "vue";
import { t } from "../i18n.js";
import Icon from "./Icon.vue";
import { items, sheets, user, connected, saveSheet, saveItems } from "../store.js";
import { canAddToScene } from "../tokenPlan.js";
import { addItemToScene } from "../addToScene.js";
import { Kind, isVisible, canChangeVisibility } from "../journal.js";
import { normalizeSheet } from "../sheet.js";
import { normalizeNpc } from "../npc.js";
import OBR from "@owlbear-rodeo/sdk";
import { initiativeTokens, setInitiative } from "../initiativeStore.js";
import { sendSheetRoll, sendFeature } from "../store.js";
import { createSheetActions } from "../sheetActions.js";
import { openTrackerForEveryone } from "../itemModal.js";
import { itemId, tokenId, closeFrame, startMove, startResize, minimized, toggleMinimize } from "../popoverFrame.js";
import SheetTab from "./SheetTab.vue";
import NpcSheet from "./NpcSheet.vue";
import BioTab from "./BioTab.vue";
import SpellsTab from "./SpellsTab.vue";
import ItemSettings from "./ItemSettings.vue";
import CharacterOptions from "./CharacterOptions.vue";

const TABS = { SHEET: "sheet", BIO: "bio", SPELLS: "spells", SETTINGS: "settings" };
const TAB_KEY = `owldnd.tab.${itemId}`;

const item = computed(() => items.value.find((i) => i.id === itemId));
const isCharacter = computed(() => item.value?.kind === Kind.CHARACTER);
const isNpc = computed(() => item.value?.kind === Kind.NPC);
const hasSheet = computed(() => isCharacter.value || isNpc.value);
const sheet = computed(() => {
  const saved = sheets.value[itemId];
  if (!saved) return null;
  return isNpc.value ? normalizeNpc(saved) : normalizeSheet(saved);
});
const editable = computed(() => canChangeVisibility(item.value, user.value));
const tabs = computed(() => {
  if (isCharacter.value) return Object.values(TABS);
  return isNpc.value ? [TABS.SHEET, TABS.SETTINGS] : [TABS.SETTINGS];
});

// sessionStorage survives the page reload that happens when the popover is moved
const stored = sessionStorage.getItem(TAB_KEY);
const activeTab = ref(Object.values(TABS).includes(stored) ? stored : TABS.SHEET);
watch(activeTab, (tab) => sessionStorage.setItem(TAB_KEY, tab));
const shownTab = computed(() => (tabs.value.includes(activeTab.value) ? activeTab.value : tabs.value[0]));
const TAB_LABELS = { [TABS.SHEET]: "sheetTab.sheet", [TABS.BIO]: "sheetTab.bio", [TABS.SPELLS]: "sheetTab.spells", [TABS.SETTINGS]: "tab.settings" };
const tabLabel = (tab) => t(TAB_LABELS[tab]);

// closes if the item is deleted or stops being visible to this user
// items are set before user in store.init, so "missing" is only trusted once the user is known
watch([item, user], ([i, u]) => u.id && (!i || !isVisible(i, u)) && closeFrame());

const { rollFromSheet, printFeature, rollInitiative, updateSheet, rename } = createSheetActions({
  itemId,
  tokenId,
  getItem: () => item.value,
  getSheet: () => sheet.value,
  canEdit: () => editable.value,
  getItems: () => items.value,
  sendSheetRoll,
  sendFeature,
  saveSheet,
  saveItems,
  initiativeTokens,
  setInitiative,
  openTracker: openTrackerForEveryone,
  notify: (text, level) => OBR.notification.show(text, level),
});
</script>

<template>
  <div v-if="item" class="frame" :class="{ minimized }">
    <header @pointerdown="startMove" @dblclick="!$event.target.closest('button') && toggleMinimize()">
      <strong>{{ item.title }}</strong>
      <span>
        <button v-if="hasSheet && canAddToScene(item, user)" type="button" :disabled="!connected" :title="t('scene.add')" :aria-label="t('scene.add')" @pointerdown.stop @click="addItemToScene(item)"><Icon name="plus" /></button>
        <button type="button" :aria-label="minimized ? 'Restore' : 'Minimize'" @pointerdown.stop @click="toggleMinimize"><Icon :name="minimized ? 'restore' : 'minimize'" /></button>
        <button type="button" aria-label="Close" @pointerdown.stop @click="closeFrame"><Icon name="x" /></button>
      </span>
    </header>
    <nav v-show="!minimized && tabs.length > 1" class="sheet-tabs">
      <button v-for="tab in tabs" :key="tab" type="button" :class="{ active: shownTab === tab }" @click="activeTab = tab">{{ tabLabel(tab) }}</button>
    </nav>
    <main v-show="!minimized">
      <SheetTab v-if="isCharacter && sheet && shownTab === TABS.SHEET" :sheet="sheet" :name="item.title" :editable="editable" @update="updateSheet" @roll-initiative="rollInitiative" @roll="rollFromSheet" @print-feature="printFeature" />
      <BioTab v-else-if="isCharacter && sheet && shownTab === TABS.BIO" :sheet="sheet" :name="item.title" :editable="editable" @update="updateSheet" />
      <SpellsTab v-else-if="isCharacter && sheet && shownTab === TABS.SPELLS" :sheet="sheet" :name="item.title" :editable="editable" @update="updateSheet" @roll="rollFromSheet" @print-feature="printFeature" />
      <NpcSheet v-else-if="isNpc && sheet && shownTab === TABS.SHEET" :npc="sheet" :name="item.title" :editable="editable" @update="updateSheet" @rename="rename" @roll-initiative="rollInitiative" @roll="rollFromSheet" @print-feature="printFeature" />
      <div v-else>
        <CharacterOptions v-if="isCharacter && sheet && editable" :sheet="sheet" @update="updateSheet" />
        <ItemSettings :item="item" @deleted="closeFrame" />
      </div>
    </main>
    <div v-show="!minimized" class="grip" @pointerdown.stop="startResize" />
  </div>
</template>
