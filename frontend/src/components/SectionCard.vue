<template>
  <section class="panel">
    <header v-if="title || subtitle" class="panel__header">
      <div>
        <h3 v-if="title" class="panel__title">{{ title }}</h3>
        <p v-if="subtitle" class="panel__subtitle">{{ subtitle }}</p>
      </div>
      <slot name="header" />
    </header>
    <slot />
  </section>
</template>

<script setup lang="ts">
defineProps<{
  title?: string
  subtitle?: string
}>()
</script>
