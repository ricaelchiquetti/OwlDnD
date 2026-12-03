<script setup>
import { ref, computed, onMounted } from "vue";
import OBR from "@owlbear-rodeo/sdk";
import { t } from "../i18n.js";
import { user, connected } from "../store.js";
import { mergeSource, DEFAULT_BASE_URL } from "../codex.js";
import { DEFAULT_IMG_BASE_URL } from "../bestiary.js";
import { fetchAdventures, fetchMaps, filterMaps } from "../maps.js";
import { loadMaps, saveMaps } from "../mapsStore.js";
import { addMapToScene, createSceneFromMap } from "../mapScene.js";

const MAX_RESULTS = 50;

const baseUrl = ref(DEFAULT_BASE_URL);
const imgBaseUrl = ref(DEFAULT_IMG_BASE_URL);
const adventures = ref([]);
const selected = ref([]);
const maps = ref([]);
const busy = ref(false);
const filter = ref({ query: "", source: "" });
const playerPicked = ref(new Set());
const togglePlayer = (map) => (playerPicked.value.has(map.url) ? playerPicked.value.delete(map.url) : playerPicked.value.add(map.url));
// The map as it will be shown and added: the GM version, or the player one (no secrets/traps) when picked.
const variant = (map) => (playerPicked.value.has(map.url) ? { ...map, ...map.player } : map);

onMounted(async () => {
  maps.value = await loadMaps().catch(() => []);
});

const isGm = computed(() => user.value.role === "GM");
const sourceOptions = computed(() => [...new Set(maps.value.map((map) => map.source))].sort());
const results = computed(() => filterMaps(maps.value, filter.value));
const shown = computed(() => results.value.slice(0, MAX_RESULTS));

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

const loadAdventureList = () => run(async () => {
  adventures.value = await fetchAdventures(baseUrl.value);
  selected.value = [];
});

const importSelected = () => run(async () => {
  const downloaded = await fetchMaps(baseUrl.value, imgBaseUrl.value, selected.value);
  const merged = selected.value.reduce((list, id) => mergeSource(list, id, downloaded.filter((map) => map.source === id)), maps.value);
  await saveMaps(merged);
  maps.value = merged;
  OBR.notification.show(`${downloaded.length} ${t("codex.mapsImported")}`, "SUCCESS");
});

const addToScene = (map) => run(async () => {
  const scaled = await addMapToScene(variant(map));
  OBR.notification.show(t(scaled ? "codex.mapAdded" : "codex.mapUnscaled"), scaled ? "SUCCESS" : "WARNING");
});

const createScene = (map) => run(async () => {
  const scaled = await createSceneFromMap(variant(map));
  OBR.notification.show(t(scaled ? "codex.sceneCreated" : "codex.sceneUnscaled"), scaled ? "SUCCESS" : "WARNING");
});
</script>

<template>
  <div class="sheet">
    <template v-if="maps.length">
      <div class="grid-2">
        <label>
          {{ t("codex.searchMaps") }}
          <input v-model="filter.query" type="search" />
        </label>
        <label>
          {{ t("codex.adventures") }}
          <select v-model="filter.source">
            <option value="">{{ t("codex.allAdventures") }}</option>
            <option v-for="id in sourceOptions" :key="id" :value="id">{{ id }}</option>
          </select>
        </label>
      </div>
      <ul class="items">
        <li v-for="map in shown" :key="map.url" class="spell-card">
          <img class="map-thumb" :src="variant(map).url" alt="" loading="lazy" />
          <strong>{{ map.title }}</strong>
          <label v-if="map.player" class="check player-pick"><input type="checkbox" :checked="playerPicked.has(map.url)" @change="togglePlayer(map)" /> {{ t("codex.playerVersion") }}</label>
          <span class="muted">{{ map.source }} · {{ variant(map).width }}×{{ variant(map).height }}{{ map.credit && ` · ${map.credit}` }}</span>
          <button v-if="isGm" type="button" :disabled="!connected || busy" @click="addToScene(map)">{{ t("codex.addToScene") }}</button>
          <button v-if="isGm" type="button" :disabled="!connected || busy" @click="createScene(map)">{{ t("codex.createScene") }}</button>
        </li>
      </ul>
      <p v-if="results.length > MAX_RESULTS" class="muted">{{ t("codex.limit") }}</p>
    </template>
    <p v-else class="muted">{{ t("codex.emptyMaps") }}</p>
  </div>

  <details class="diagnostics" :open="!maps.length">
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
      <button type="button" :disabled="busy" @click="loadAdventureList">{{ t("codex.loadAdventures") }}</button>
      <template v-if="adventures.length">
        <h3>{{ t("codex.adventures") }}</h3>
        <div class="grid-3">
          <label v-for="adventure in adventures" :key="adventure.id" class="check"><input v-model="selected" type="checkbox" :value="adventure.id" /> {{ adventure.name }}</label>
        </div>
        <button type="button" :disabled="busy || !selected.length" @click="importSelected">{{ t("codex.import") }}</button>
      </template>
      <p v-if="busy" class="muted">{{ t("codex.loading") }}</p>
    </div>
  </details>
</template>
