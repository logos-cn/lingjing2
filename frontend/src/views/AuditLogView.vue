<template>
  <SectionCard title="审计日志" subtitle="管理员动作、对象类型和来源 IP 统一记录。">
    <div class="table-wrap">
      <table class="table">
        <thead>
          <tr>
            <th>时间</th>
            <th>操作者</th>
            <th>来源 IP</th>
            <th>动作</th>
            <th>对象</th>
            <th>详情</th>
          </tr>
        </thead>
        <tbody v-if="adminStore.audit.length">
          <tr v-for="item in adminStore.audit" :key="item.id">
            <td>{{ new Date(item.createdAt).toLocaleString() }}</td>
            <td>{{ item.operatorId ?? '-' }}</td>
            <td>{{ item.ipAddress ?? '-' }}</td>
            <td>{{ item.action }}</td>
            <td>{{ item.targetType }} / {{ item.targetId ?? '-' }}</td>
            <td><pre class="code-block">{{ JSON.stringify(item.detail, null, 2) }}</pre></td>
          </tr>
        </tbody>
        <tbody v-else>
          <tr><td colspan="6" style="text-align: center; padding: 24px; color: #666">暂无审计记录</td></tr>
        </tbody>
      </table>
    </div>
  </SectionCard>
</template>

<script setup lang="ts">
import { onMounted, ref } from 'vue'

import SectionCard from '../components/SectionCard.vue'
import { useAdminStore } from '../stores/admin'
import { useUiStore } from '../stores/ui'

const adminStore = useAdminStore()
const uiStore = useUiStore()
const loading = ref(true)

onMounted(async () => {
  try {
    await adminStore.fetchAudit()
  } catch (error) {
    uiStore.pushToast({ tone: 'error', title: '加载审计日志失败', body: error instanceof Error ? error.message : '请刷新重试' })
  } finally {
    loading.value = false
  }
})
</script>
