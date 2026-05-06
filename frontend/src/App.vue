<template>
  <component :is="layoutComponent">
    <RouterView />
  </component>
  <ToastStack />
</template>

<script setup lang="ts">
import { computed } from 'vue'
import { RouterView, useRoute } from 'vue-router'

import ToastStack from './components/ToastStack.vue'
import AdminShell from './layouts/AdminShell.vue'
import AppShell from './layouts/AppShell.vue'
import AuthLayout from './layouts/AuthLayout.vue'

const route = useRoute()

const layoutComponent = computed(() => {
  const layout = route.meta.layout ?? 'app'
  if (layout === 'auth') {
    return AuthLayout
  }

  if (layout === 'admin') {
    return AdminShell
  }

  return AppShell
})
</script>
