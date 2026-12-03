<script setup>
import { ref } from "vue";
import { t } from "../i18n.js";
import CodexSpells from "./CodexSpells.vue";
import CodexBestiary from "./CodexBestiary.vue";
import CodexMaps from "./CodexMaps.vue";
import CodexItems from "./CodexItems.vue";

const SECTIONS = [{ id: "spells", view: CodexSpells, label: "codex.tabSpells" }, { id: "bestiary", view: CodexBestiary, label: "codex.tabBestiary" }, { id: "maps", view: CodexMaps, label: "codex.tabMaps" }, { id: "items", view: CodexItems, label: "codex.tabItems" }];
const current = ref(SECTIONS[0]);
</script>

<template>
  <nav class="subtabs">
    <button v-for="section in SECTIONS" :key="section.id" :class="{ active: current === section }" @click="current = section">{{ t(section.label) }}</button>
  </nav>
  <component :is="current.view" />
</template>
