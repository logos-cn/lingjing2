<template>
  <Teleport to="body">
    <Transition name="dialog">
      <div v-if="open" class="dialog-backdrop" @click.self="$emit('close')">
        <div class="dialog-card" :class="{ 'dialog-card--wide': wide }">
          <div v-if="$slots.header || title" class="dialog-card__header">
            <div>
              <h3 v-if="title">{{ title }}</h3>
              <p v-if="subtitle">{{ subtitle }}</p>
              <slot name="header" />
            </div>
            <button class="btn btn-ghost btn-sm" type="button" @click="$emit('close')">关闭</button>
          </div>
          <slot />
        </div>
      </div>
    </Transition>
  </Teleport>
</template>

<script setup lang="ts">
defineProps<{
  open: boolean
  title?: string
  subtitle?: string
  wide?: boolean
}>()

defineEmits<{
  close: []
}>()
</script>
