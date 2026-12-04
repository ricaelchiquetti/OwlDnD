<script setup>
import { computed, onMounted, reactive } from "vue";
import OBR from "@owlbear-rodeo/sdk";
import { t } from "../i18n.js";
import Icon from "./Icon.vue";
import StepperField from "./StepperField.vue";
import { otherSlot, panelId, showPanel } from "../colorPanelFrame.js";
import { LIMITS, STATE_CHANNEL, COMMAND_CHANNEL, REQUEST_CHANNEL } from "../doorsPanel.js";

const state = reactive({ mode: "door", message: null, busy: false, doorKind: "door", similarity: LIMITS.similarity.initial, hasSample: false, doorCount: 0 });
onMounted(() => OBR.onReady(() => {
  OBR.broadcast.onMessage(STATE_CHANNEL, ({ data }) => Object.assign(state, data));
  OBR.broadcast.sendMessage(REQUEST_CHANNEL, null, { destination: "LOCAL" });
}));

const params = new URLSearchParams(location.search);
const slot = params.get("slot") === "b" ? "b" : "a";
const spot = { left: Number(params.get("l")) || 72, top: Number(params.get("t")) || 90 };

// Pointer capture keeps the events coming while the cursor leaves the iframe.
function startMove(event) {
  const target = event.currentTarget;
  const origin = { x: event.clientX, y: event.clientY };
  target.setPointerCapture(event.pointerId);
  target.addEventListener("pointerup", async (up) => {
    const [dx, dy] = [up.clientX - origin.x, up.clientY - origin.y];
    if (!dx && !dy) return;
    await showPanel(otherSlot(slot), { left: Math.max(0, spot.left + dx), top: Math.max(0, spot.top + dy) });
    await OBR.popover.close(panelId(slot));
  }, { once: true });
}

const send = (command) => OBR.broadcast.sendMessage(COMMAND_CHANNEL, command, { destination: "LOCAL" });
const setSimilarity = (value) => send({ type: "set", key: "similarity", value: Number(value) });

const message = computed(() => (state.message ? (state.message.text ?? t(state.message.key)).replace("{n}", state.message.n).replace("{skipped}", state.message.skipped) : ""));
</script>

<template>
  <div class="frame color-panel">
    <header @pointerdown="startMove"><strong>{{ t("color.title") }}</strong></header>
    <main>
      <section class="card">
        <div class="segmented">
          <button type="button" :class="{ active: state.doorKind === 'door' }" @click="send({ type: 'doorKind', kind: 'door' })">{{ t("color.kindDoor") }}</button>
          <button type="button" :class="{ active: state.doorKind === 'window' }" @click="send({ type: 'doorKind', kind: 'window' })">{{ t("color.kindWindow") }}</button>
        </div>
        <button type="button" :class="{ active: state.mode === 'door' }" @click="send({ type: 'mode', mode: 'door' })"><Icon name="pipette" />{{ t("color.sample") }}</button>
        <StepperField :label="t('color.similarity')" :value="state.similarity" :limits="LIMITS.similarity" @set="setSimilarity" @nudge="(d) => setSimilarity(state.similarity + d * LIMITS.similarity.step)" />
        <div class="segmented">
          <button type="button" :disabled="state.busy || !state.hasSample" @click="send({ type: 'search' })">{{ t("color.search") }}</button>
          <button type="button" :class="{ active: state.mode === 'remove' }" :disabled="!state.doorCount" @click="send({ type: 'mode', mode: 'remove' })"><Icon name="cut" />{{ t("color.remove") }}</button>
        </div>
        <small v-if="state.busy" class="loading"><span class="spinner" />{{ t("color.loading") }}</small>
        <small v-else>{{ state.doorCount }} {{ t("color.found") }}</small>
      </section>
      <p v-if="message" class="message" :class="{ error: state.message.error }" role="status">{{ message }}</p>

      <button type="button" class="primary" :disabled="state.busy || !state.doorCount" @click="send({ type: 'createDoors' })"><Icon name="check" />{{ state.doorKind === "window" ? t("color.createWindows") : t("color.createDoors") }}</button>
      <div class="segmented">
        <button type="button" @click="send({ type: 'clear' })"><Icon name="reset" />{{ t("color.clear") }}</button>
        <button type="button" @click="send({ type: 'restore' })"><Icon name="undo" />{{ t("color.restore") }}</button>
      </div>
    </main>
  </div>
</template>
