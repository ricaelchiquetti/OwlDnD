<script setup>
import { ref, computed, watch, onMounted } from "vue";
import OBR from "@owlbear-rodeo/sdk";
import { t } from "../i18n.js";
import { items, sheets, user, connected, saveSheet } from "../store.js";
import { Kind, canChangeVisibility } from "../journal.js";
import { mergeSource, DEFAULT_BASE_URL } from "../codex.js";
import { fetchItemData, listItemSources, convertItems, filterItems, addItemToSheet } from "../items.js";
import { loadItemCatalog, saveItemCatalog } from "../itemsStore.js";

const MAX_RESULTS = 100;
const KINDS = ["item", "weapon", "armor", "shield", "magic"];
const RARITIES = ["none", "common", "uncommon", "rare", "very rare", "legendary", "artifact"];

const baseUrl = ref(DEFAULT_BASE_URL);
const data = ref(null);
const sources = ref([]);
const selected = ref([]);
const catalog = ref([]);
const busy = ref(false);
const filter = ref({ query: "", kind: "", rarity: "", source: "" });
const open = ref(null);
const toggle = (entry) => {
  open.value = open.value === entry ? null : entry;
};

onMounted(async () => {
  catalog.value = await loadItemCatalog().catch(() => []);
});

const sourceOptions = computed(() => [...new Set(catalog.value.map((entry) => entry.source))].sort());
const results = computed(() => filterItems(catalog.value, filter.value));
const shown = computed(() => results.value.slice(0, MAX_RESULTS));

const effectLabel = ({ target, ability, mode, value }) => {
  const amount = mode === "set" ? `= ${value}` : `${value >= 0 ? "+" : ""}${value}`;
  if (target === "ac") return `${t("codex.ac")} ${amount}`;
  if (target === "save") return `${t("codex.saves")} ${amount}`;
  return `${ability.toUpperCase()} ${amount}`;
};

const characters = computed(() => items.value.filter((item) => item.kind === Kind.CHARACTER && canChangeVisibility(item, user.value)));
const targetId = ref("");
watch(characters, (list) => {
  if (!list.some((character) => character.id === targetId.value)) targetId.value = list[0]?.id ?? "";
}, { immediate: true });

async function addToSheet(entry) {
  const id = targetId.value;
  if (!id) return;
  const { sheet, added } = addItemToSheet(sheets.value[id], entry);
  if (added) await saveSheet(id, sheet);
  OBR.notification.show(added ? t("codex.itemAdded") : t("codex.itemAlreadyThere"), added ? "SUCCESS" : "WARNING");
}

async function run(task) {
  busy.value = true;
  try {
    await task();
  } catch (e) {
    OBR.notification.show(`${t("codex.error")}: ${e.message}`, "ERROR");
  } finally {
    busy.value = false;
  }
}

const loadSourceList = () => run(async () => {
  data.value = await fetchItemData(baseUrl.value);
  sources.value = listItemSources(data.value);
  selected.value = [];
});

const importSelected = () => run(async () => {
  const downloaded = convertItems(data.value, selected.value);
  const merged = selected.value.reduce((list, source) => mergeSource(list, source, downloaded.filter((entry) => entry.source === source)), catalog.value);
  await saveItemCatalog(merged);
  catalog.value = merged;
  OBR.notification.show(`${downloaded.length} ${t("codex.itemsImported")}`, "SUCCESS");
});
</script>

<template>
  <div class="sheet">
    <template v-if="catalog.length">
      <label>
        {{ t("codex.searchItems") }}
        <input v-model="filter.query" type="search" />
      </label>
      <div class="grid-2">
        <select v-model="filter.kind" :aria-label="t('codex.kind')">
          <option value="">{{ t("codex.allKinds") }}</option>
          <option v-for="value in KINDS" :key="value" :value="value">{{ t(`equipKind.${value}`) }}</option>
        </select>
        <select v-model="filter.rarity" :aria-label="t('codex.rarity')">
          <option value="">{{ t("codex.allRarities") }}</option>
          <option v-for="value in RARITIES" :key="value" :value="value">{{ value }}</option>
        </select>
        <select v-model="filter.source" :aria-label="t('codex.sources')">
          <option value="">{{ t("codex.allSources") }}</option>
          <option v-for="value in sourceOptions" :key="value" :value="value">{{ value }}</option>
        </select>
      </div>
      <ul class="items">
        <li v-for="entry in shown" :key="`${entry.source}-${entry.name}`" class="spell-card">
          <button @click="toggle(entry)">
            <strong>{{ entry.name }}</strong>
            <span class="muted">{{ t(`equipKind.${entry.kind}`) }}{{ entry.rarity !== "none" ? ` · ${entry.rarity}` : "" }} · {{ entry.source }}</span>
          </button>
          <div v-if="open === entry" class="spell-detail">
            <p v-if="entry.equipment.effects.length"><b>{{ t("codex.effects") }}:</b> {{ entry.equipment.effects.map(effectLabel).join(", ") }}</p>
            <p v-if="entry.kind === 'armor'"><b>{{ t("codex.ac") }}:</b> {{ entry.equipment.ac }}{{ entry.equipment.acBonus ? ` (+${entry.equipment.acBonus})` : "" }} · {{ t(`armorType.${entry.equipment.armorType}`) }}</p>
            <p v-if="entry.kind === 'shield'"><b>{{ t("equip.shieldBonus") }}:</b> +{{ entry.equipment.ac + entry.equipment.acBonus }}</p>
            <p v-if="entry.attack"><b>{{ entry.attack.damage.dice }} {{ entry.attack.damage.type }}</b>{{ entry.attack.magicBonus ? ` (+${entry.attack.magicBonus})` : "" }} · {{ entry.attack.range }}{{ entry.attack.description && ` · ${entry.attack.description}` }}</p>
            <p v-if="entry.equipment.weight" class="muted">{{ entry.equipment.weight }} lb</p>
            <p v-if="entry.equipment.description" class="spell-text">{{ entry.equipment.description }}</p>
            <p v-if="!characters.length" class="muted">{{ t("codex.noCharacters") }}</p>
            <div v-else class="grid-2">
              <select v-model="targetId" :aria-label="t('codex.addTo')">
                <option v-for="character in characters" :key="character.id" :value="character.id">{{ character.title }}</option>
              </select>
              <button type="button" :disabled="!connected" @click="addToSheet(entry)">{{ t("codex.add") }}</button>
            </div>
          </div>
        </li>
      </ul>
      <p v-if="results.length > MAX_RESULTS" class="muted">{{ t("codex.limit") }}</p>
    </template>
    <p v-else class="muted">{{ t("codex.emptyItems") }}</p>
  </div>

  <details class="diagnostics" :open="!catalog.length">
    <summary>{{ t("codex.import") }}</summary>
    <div class="sheet">
      <label>
        {{ t("codex.url") }}
        <input v-model="baseUrl" type="url" spellcheck="false" :placeholder="DEFAULT_BASE_URL" />
      </label>
      <p class="muted hint">{{ t("codex.urlHint") }}</p>
      <button type="button" :disabled="busy" @click="loadSourceList">{{ t("codex.loadSources") }}</button>
      <template v-if="sources.length">
        <h3>{{ t("codex.sources") }}</h3>
        <div class="grid-3">
          <label v-for="source in sources" :key="source" class="check"><input v-model="selected" type="checkbox" :value="source" /> {{ source }}</label>
        </div>
        <button type="button" :disabled="busy || !selected.length" @click="importSelected">{{ t("codex.import") }}</button>
      </template>
      <p v-if="busy" class="muted">{{ t("codex.loading") }}</p>
    </div>
  </details>
</template>
