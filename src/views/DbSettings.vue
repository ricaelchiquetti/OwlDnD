<script setup>
import { computed, ref, watch } from "vue";
import OBR from "@owlbear-rodeo/sdk";
import { t } from "../i18n.js";
import { connected, user, dbState } from "../store.js";
import { createSheetsDb } from "../sheetsDb.js";
import { DB_CONFIG_KEY, parseDbConfig, describeDbError } from "../dbConfig.js";

const url = ref("");
const anonKey = ref("");
const showKey = ref(false);
const busy = ref(false);
const message = ref(null); // { ok, text }
const testedConfig = ref(null); // the config that last connected; Save is only allowed for exactly this one

const isGm = computed(() => user.value.role === "GM");
const parsed = computed(() => parseDbConfig({ url: url.value, anonKey: anonKey.value }));
const canSave = computed(() => !busy.value && parsed.value.ok && JSON.stringify(parsed.value.config) === testedConfig.value);

// Fills the fields from what is already saved in the room.
watch(connected, async (ready) => {
  if (!ready) return;
  const saved = (await OBR.room.getMetadata())[DB_CONFIG_KEY];
  url.value = saved?.url ?? "";
  anonKey.value = saved?.anonKey ?? "";
}, { immediate: true });

watch([url, anonKey], () => {
  testedConfig.value = null;
  message.value = null;
});

async function testConnection() {
  if (!parsed.value.ok) {
    message.value = { ok: false, text: t(`db.${parsed.value.error}`) };
    return;
  }
  busy.value = true;
  try {
    await createSheetsDb({ ...parsed.value.config, roomId: OBR.room.id }).load();
    testedConfig.value = JSON.stringify(parsed.value.config);
    message.value = { ok: true, text: t("db.connected") };
  } catch (error) {
    message.value = { ok: false, text: t(`db.${describeDbError(error)}`) };
  } finally {
    busy.value = false;
  }
}

async function save() {
  busy.value = true;
  try {
    await OBR.room.setMetadata({ [DB_CONFIG_KEY]: parsed.value.config });
    message.value = { ok: true, text: t("db.saved") };
  } catch (error) {
    message.value = { ok: false, text: `${t("db.failed")}: ${error.message}` };
  } finally {
    busy.value = false;
  }
}
</script>

<template>
  <section class="db-settings">
    <h3>{{ t("db.title") }}</h3>
    <p class="muted">{{ dbState.mode === "database" ? t("db.usingDatabase") : t("db.usingRoom") }}</p>
    <template v-if="isGm">
      <div>
        {{ t("db.url") }}
        <input v-model="url" type="url" spellcheck="false" placeholder="https://xxxx.supabase.co" />
      </div>
      <div>
        {{ t("db.key") }}
        <input v-model="anonKey" :type="showKey ? 'text' : 'password'" spellcheck="false" autocomplete="off" />
      </div>
      <label class="check"><input v-model="showKey" type="checkbox" /> {{ t("db.showKey") }}</label>
      <p class="muted hint">{{ t("db.keyHint") }}</p>
      <div class="grid-2">
        <button type="button" :disabled="busy || !connected" @click="testConnection">{{ t("db.test") }}</button>
        <button type="button" :disabled="!canSave" @click="save">{{ t("db.save") }}</button>
      </div>
      <p v-if="message" :class="message.ok ? 'muted' : 'danger'">{{ message.text }}</p>
    </template>
    <p v-else class="muted">{{ t("db.playerHint") }}</p>
  </section>
  <br>
</template>
