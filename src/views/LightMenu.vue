<script setup>
import { computed, onMounted, ref } from "vue";
import OBR from "@owlbear-rodeo/sdk";
import { t } from "../i18n.js";
import { Kind, LIGHT_PRESETS, readMarker } from "../light.js";
import { markLight, unmarkItems } from "../lightScene.js";

const selected = ref([]);

// The embed lives inside Owlbear's item menu; it follows whatever is selected.
async function readSelection() {
  const ids = (await OBR.player.getSelection()) ?? [];
  selected.value = ids.length ? await OBR.scene.items.getItems(ids) : [];
}
onMounted(() => OBR.onReady(() => {
  readSelection();
  OBR.player.onChange(readSelection);
  OBR.scene.items.onChange(readSelection);
}));

const markers = computed(() => selected.value.map(readMarker));
const isLit = computed(() => markers.value.some((marker) => marker?.kind === Kind.LIGHT));
const isPreset = (name) => markers.value.length > 0 && markers.value.every((m) => m?.kind === Kind.LIGHT && m.bright === LIGHT_PRESETS[name].bright && m.dim === LIGHT_PRESETS[name].dim);

const fail = (error) => OBR.notification.show(`${t("light.title")}: ${error.message}`, "ERROR");
const choose = (name) => markLight(selected.value, name).catch(fail);
const turnOff = () => unmarkItems(selected.value).catch(fail);
</script>

<template>
  <div v-if="selected.length" class="light-menu" role="group" :aria-label="t('light.menu')">
    <button v-for="name in Object.keys(LIGHT_PRESETS)" :key="name" type="button" :class="{ active: isPreset(name) }" @click="choose(name)">
      {{ t(`light.${name}`) }} <small>{{ LIGHT_PRESETS[name].bright }}/{{ LIGHT_PRESETS[name].dim }} ft</small>
    </button>
    <button type="button" :disabled="!isLit" @click="turnOff">{{ t("light.off") }}</button>
  </div>
</template>
