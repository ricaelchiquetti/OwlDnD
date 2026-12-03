<script setup>
import { ref, computed, onMounted } from "vue";
import OBR from "@owlbear-rodeo/sdk";
import { t } from "../i18n.js";
import { connected } from "../store.js";
import { mergeSource, DEFAULT_BASE_URL } from "../codex.js";
import { DEFAULT_IMG_BASE_URL, fetchBestiarySources, fetchMonsters, filterMonsters } from "../bestiary.js";
import { loadMonsters, saveMonsters } from "../bestiaryStore.js";
import { createNpcFromMonster } from "../characters.js";

const MAX_RESULTS = 100;
const SIZE_ORDER = ["T", "S", "M", "L", "H", "G"];
const ABILITIES = ["str", "dex", "con", "int", "wis", "cha"];
const SECTIONS = [["actions", "npc.actions"], ["bonusActions", "npc.bonusActions"], ["reactions", "npc.reactions"], ["legendary", "npc.legendary"]];

const baseUrl = ref(DEFAULT_BASE_URL);
const imgBaseUrl = ref(DEFAULT_IMG_BASE_URL);
const sources = ref([]);
const selected = ref([]);
const monsters = ref([]);
const busy = ref(false);
const filter = ref({ query: "", cr: "", type: "", size: "", source: "" });
const open = ref(null);
const toggle = (entry) => {
  open.value = open.value === entry ? null : entry;
};

onMounted(async () => {
  monsters.value = await loadMonsters().catch(() => []);
});

const crValue = (cr) => (cr.includes("/") ? Number(cr.split("/")[0]) / Number(cr.split("/")[1]) : Number(cr));
const distinct = (key) => [...new Set(monsters.value.map((entry) => entry[key]).filter(Boolean))];
const options = computed(() => ({
  cr: distinct("cr").sort((a, b) => crValue(a) - crValue(b)),
  type: distinct("type").sort(),
  size: SIZE_ORDER.filter((size) => distinct("size").includes(size)),
  source: distinct("source").sort(),
}));

const results = computed(() => filterMonsters(monsters.value, filter.value));
const shown = computed(() => results.value.slice(0, MAX_RESULTS));
const signed = (value) => (value >= 0 ? `+${value}` : String(value));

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
  sources.value = await fetchBestiarySources(baseUrl.value);
  selected.value = [];
});

const importSelected = () => run(async () => {
  const downloaded = await fetchMonsters(baseUrl.value, imgBaseUrl.value, selected.value);
  const merged = selected.value.reduce((list, source) => mergeSource(list, source, downloaded.filter((entry) => entry.source === source)), monsters.value);
  await saveMonsters(merged);
  monsters.value = merged;
  OBR.notification.show(`${downloaded.length} ${t("codex.monstersImported")}`, "SUCCESS");
});

const createNpc = (entry) => run(async () => {
  await createNpcFromMonster(entry);
  OBR.notification.show(t("codex.npcCreated"), "SUCCESS");
});
</script>

<template>
  <div class="sheet">
    <template v-if="monsters.length">
      <label>
        {{ t("codex.searchMonsters") }}
        <input v-model="filter.query" type="search" />
      </label>
      <div class="grid-2">
        <select v-model="filter.cr" :aria-label="t('codex.cr')">
          <option value="">{{ t("codex.allCr") }}</option>
          <option v-for="value in options.cr" :key="value" :value="value">{{ t("codex.cr") }} {{ value }}</option>
        </select>
        <select v-model="filter.type" :aria-label="t('codex.type')">
          <option value="">{{ t("codex.allTypes") }}</option>
          <option v-for="value in options.type" :key="value" :value="value">{{ value }}</option>
        </select>
        <select v-model="filter.size" :aria-label="t('codex.size')">
          <option value="">{{ t("codex.allSizes") }}</option>
          <option v-for="value in options.size" :key="value" :value="value">{{ value }}</option>
        </select>
        <select v-model="filter.source" :aria-label="t('codex.sources')">
          <option value="">{{ t("codex.allSources") }}</option>
          <option v-for="value in options.source" :key="value" :value="value">{{ value }}</option>
        </select>
      </div>
      <ul class="items">
        <li v-for="entry in shown" :key="`${entry.source}-${entry.name}`" class="spell-card">
          <button @click="toggle(entry)">
            <span class="monster-head">
              <img v-if="entry.tokenUrl" class="avatar" :src="entry.tokenUrl" alt="" loading="lazy" />
              <strong>{{ entry.name }}</strong>
            </span>
            <span class="muted">{{ t("codex.cr") }} {{ entry.cr }} · {{ entry.type }} · {{ entry.source }}</span>
          </button>
          <div v-if="open === entry" class="spell-detail">
            <img v-if="entry.imageUrl" class="monster-art" :src="entry.imageUrl" alt="" loading="lazy" />
            <p class="muted">{{ entry.npc.type }}</p>
            <p><b>{{ t("codex.ac") }}:</b> {{ entry.npc.combat.ac }} {{ entry.npc.combat.acType && `(${entry.npc.combat.acType})` }}</p>
            <p><b>{{ t("codex.hp") }}:</b> {{ entry.npc.combat.hpMax }} {{ entry.npc.combat.hpFormula && `(${entry.npc.combat.hpFormula})` }}</p>
            <p><b>{{ t("codex.speed") }}:</b> {{ entry.npc.combat.speed }}</p>
            <p>{{ ABILITIES.map((key) => `${key.toUpperCase()} ${entry.npc.abilities[key]}`).join(" · ") }}</p>
            <p v-if="entry.npc.senses"><b>{{ t("npc.senses") }}:</b> {{ entry.npc.senses }}</p>
            <p v-if="entry.npc.languages"><b>{{ t("npc.languages") }}:</b> {{ entry.npc.languages }}</p>
            <template v-for="[key, label] in SECTIONS" :key="key">
              <template v-if="entry.npc[key].length">
                <h4>{{ t(label) }}</h4>
                <p v-for="action in entry.npc[key]" :key="action.name" class="spell-text">
                  <b>{{ action.name }}.</b>
                  <template v-if="action.attack"> {{ action.kind === "melee" ? t("npc.meleeAttack") : t("npc.rangedAttack") }}: {{ signed(action.toHit) }}, {{ action.reach }}. {{ action.damage1.dice }} {{ action.damage1.type }} {{ action.damage2.dice && `+ ${action.damage2.dice} ${action.damage2.type}` }}</template>
                  {{ action.description }}
                </p>
              </template>
            </template>
            <button type="button" :disabled="!connected || busy" @click="createNpc(entry)">{{ t("codex.createNpc") }}</button>
          </div>
        </li>
      </ul>
      <p v-if="results.length > MAX_RESULTS" class="muted">{{ t("codex.limit") }}</p>
    </template>
    <p v-else class="muted">{{ t("codex.emptyBestiary") }}</p>
  </div>

  <details class="diagnostics" :open="!monsters.length">
    <summary>{{ t("codex.import") }}</summary>
    <div class="sheet">
      <label>
        {{ t("codex.url") }}
        <input v-model="baseUrl" type="url" spellcheck="false" :placeholder="DEFAULT_BASE_URL" />
      </label>
      <p class="muted hint">{{ t("codex.urlHint") }}</p>
      <label>
        {{ t("codex.imgUrl") }}
        <input v-model="imgBaseUrl" type="url" spellcheck="false" :placeholder="DEFAULT_IMG_BASE_URL" />
      </label>
      <p class="muted hint">{{ t("codex.imgUrlHint") }}</p>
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
