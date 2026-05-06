<template>
  <div class="toast-stack">
    <TransitionGroup name="toast">
    <div v-for="toast in uiStore.toasts" :key="toast.id" class="toast" :data-tone="toast.tone">
      <div class="toast__title">{{ toast.title }}</div>
      <div v-if="toast.body" class="toast__body">{{ toast.body }}</div>
    </div>
    </TransitionGroup>
  </div>
</template>

<script setup lang="ts">
import { useUiStore } from '../stores/ui'

const uiStore = useUiStore()
</script>
