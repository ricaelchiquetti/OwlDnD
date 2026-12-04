<script setup>
import Icon from "./Icon.vue";

// A labelled number with − and + buttons; the parent owns the value and the limits.
defineProps({
  label: { type: String, required: true },
  value: { type: Number, required: true },
  limits: { type: Object, required: true },
  disabled: { type: Boolean, default: false },
});
defineEmits(["set", "nudge"]);
</script>

<template>
  <div class="field" :class="{ off: disabled }">
    <span>{{ label }}</span>
    <span class="stepper">
      <button type="button" aria-label="-" :disabled="disabled" @click="$emit('nudge', -1)"><Icon name="minus" /></button>
      <input type="number" :disabled="disabled" :min="limits.min" :max="limits.max" :step="limits.step" :value="value" @change="$emit('set', $event.target.value)" />
      <button type="button" aria-label="+" :disabled="disabled" @click="$emit('nudge', 1)"><Icon name="plus" /></button>
    </span>
  </div>
</template>
