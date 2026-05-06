<template>
  <div class="page-grid">
    <div v-if="loading" class="metric-grid">
      <div v-for="n in 4" :key="n" class="metric-card">
        <div class="skeleton skeleton--line" style="width: 60%" />
        <div class="skeleton skeleton--line" style="width: 30%; height: 24px; margin-top: 4px" />
      </div>
    </div>
    <div v-else class="metric-grid">
      <div class="metric-card">
        <div>用户数</div>
        <strong>{{ adminStore.dashboard.users }}</strong>
      </div>
      <div class="metric-card">
        <div>小说数</div>
        <strong>{{ adminStore.dashboard.novels }}</strong>
      </div>
      <div class="metric-card">
        <div>章节数</div>
        <strong>{{ adminStore.dashboard.chapters }}</strong>
      </div>
      <div class="metric-card">
        <div>累计 Token</div>
        <strong>{{ adminStore.dashboard.totalTokens }}</strong>
      </div>
    </div>
  </div>
</template>

<script setup lang="ts">
import { onMounted, ref } from 'vue'

import { useAdminStore } from '../stores/admin'
import { useUiStore } from '../stores/ui'

const adminStore = useAdminStore()
const uiStore = useUiStore()
const loading = ref(true)

onMounted(async () => {
  try {
    await adminStore.fetchDashboard()
  } catch (error) {
    uiStore.pushToast({ tone: 'error', title: '加载仪表盘失败', body: error instanceof Error ? error.message : '请刷新重试' })
  } finally {
    loading.value = false
  }
})
</script>
