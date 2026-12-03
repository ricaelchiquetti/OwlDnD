<script setup>
import { ref } from "vue";
import { t } from "../i18n.js";
import { dbState, retryDb } from "../store.js";

const retrying = ref(false);
async function retry() {
  retrying.value = true;
  try {
    await retryDb();
  } finally {
    retrying.value = false;
  }
}
</script>

<template>
  <div v-if="dbState.error" class="db-banner" role="alert">
    <p>{{ t("db.unavailableBanner") }}</p>
    <button type="button" :disabled="retrying" @click="retry">{{ t("db.retry") }}</button>
  </div>
</template>
