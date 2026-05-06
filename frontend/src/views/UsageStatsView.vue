<template>
  <div class="page-grid">
    <div class="metric-grid">
      <div class="metric-card">
        <div>最近记录</div>
        <strong>{{ adminStore.usage.length }}</strong>
      </div>
      <div class="metric-card">
        <div>总 Token</div>
        <strong>{{ formatNumber(totalTokens) }}</strong>
      </div>
      <div class="metric-card">
        <div>输入 Token</div>
        <strong>{{ formatNumber(totalInputTokens) }}</strong>
      </div>
      <div class="metric-card">
        <div>输出 Token</div>
        <strong>{{ formatNumber(totalOutputTokens) }}</strong>
      </div>
    </div>

    <div class="page-grid columns-2">
      <SectionCard title="按用户汇总" subtitle="帮助定位高消耗账号和重点项目。">
        <div class="table-wrap">
          <table class="table">
            <thead>
              <tr>
                <th>用户</th>
                <th>调用次数</th>
                <th>总 Token</th>
              </tr>
            </thead>
            <tbody>
              <tr v-for="item in usageByUser" :key="item.userId">
                <td>{{ item.username }}</td>
                <td>{{ item.count }}</td>
                <td>{{ formatNumber(item.totalTokens) }}</td>
              </tr>
            </tbody>
          </table>
        </div>
      </SectionCard>

      <SectionCard title="按模型汇总" subtitle="观察不同模型的使用占比。">
        <div class="table-wrap">
          <table class="table">
            <thead>
              <tr>
                <th>模型</th>
                <th>调用次数</th>
                <th>总 Token</th>
              </tr>
            </thead>
            <tbody>
              <tr v-for="item in usageByModel" :key="item.model">
                <td>{{ item.model }}</td>
                <td>{{ item.count }}</td>
                <td>{{ formatNumber(item.totalTokens) }}</td>
              </tr>
            </tbody>
          </table>
        </div>
      </SectionCard>
    </div>

    <div class="page-grid columns-2">
      <SectionCard title="按动作汇总" subtitle="看生成、续写、抽取和助手的消耗结构。">
        <div class="table-wrap">
          <table class="table">
            <thead>
              <tr>
                <th>动作</th>
                <th>调用次数</th>
                <th>总 Token</th>
              </tr>
            </thead>
            <tbody>
              <tr v-for="item in usageByAction" :key="item.actionType">
                <td>{{ item.actionType }}</td>
                <td>{{ item.count }}</td>
                <td>{{ formatNumber(item.totalTokens) }}</td>
              </tr>
            </tbody>
          </table>
        </div>
      </SectionCard>

      <SectionCard title="按来源汇总" subtitle="区分平台 Key、用户自带 Key 和 mock 流量。">
        <div class="table-wrap">
          <table class="table">
            <thead>
              <tr>
                <th>来源</th>
                <th>调用次数</th>
                <th>总 Token</th>
              </tr>
            </thead>
            <tbody>
              <tr v-for="item in usageBySource" :key="item.apiKeySource">
                <td>{{ item.apiKeySource }}</td>
                <td>{{ item.count }}</td>
                <td>{{ formatNumber(item.totalTokens) }}</td>
              </tr>
            </tbody>
          </table>
        </div>
      </SectionCard>
    </div>

    <SectionCard title="最近明细" subtitle="保留最近 500 条调用记录，便于追查单次消耗。">
      <div class="table-wrap">
        <table class="table">
          <thead>
            <tr>
              <th>时间</th>
              <th>用户</th>
              <th>动作</th>
              <th>模型</th>
              <th>输入</th>
              <th>输出</th>
              <th>总 Token</th>
              <th>来源</th>
            </tr>
          </thead>
          <tbody>
            <tr v-for="item in adminStore.usage" :key="item.id">
              <td>{{ new Date(item.createdAt).toLocaleString() }}</td>
              <td>{{ userNameMap.get(item.userId) ?? item.userId }}</td>
              <td>{{ item.actionType }}</td>
              <td>{{ item.model }}</td>
              <td>{{ formatNumber(item.inputTokens) }}</td>
              <td>{{ formatNumber(item.outputTokens) }}</td>
              <td>{{ formatNumber(item.totalTokens) }}</td>
              <td>{{ item.apiKeySource }}</td>
            </tr>
          </tbody>
        </table>
      </div>
    </SectionCard>
  </div>
</template>

<script setup lang="ts">
import { computed, onMounted, ref } from 'vue'

import SectionCard from '../components/SectionCard.vue'
import { useAdminStore } from '../stores/admin'
import { useUiStore } from '../stores/ui'

const adminStore = useAdminStore()
const uiStore = useUiStore()
const loading = ref(true)

onMounted(async () => {
  try {
    await Promise.all([adminStore.fetchUsage(), adminStore.fetchUsers()])
  } catch (error) {
    uiStore.pushToast({ tone: 'error', title: '加载用量统计失败', body: error instanceof Error ? error.message : '请刷新重试' })
  } finally {
    loading.value = false
  }
})

const userNameMap = computed(() => new Map(adminStore.users.map((user) => [user.id, user.username])))
const totalTokens = computed(() => adminStore.usage.reduce((sum, item) => sum + item.totalTokens, 0))
const totalInputTokens = computed(() => adminStore.usage.reduce((sum, item) => sum + item.inputTokens, 0))
const totalOutputTokens = computed(() => adminStore.usage.reduce((sum, item) => sum + item.outputTokens, 0))

function groupBy<T extends string>(readKey: (item: (typeof adminStore.usage)[number]) => T) {
  const map = new Map<T, { count: number; totalTokens: number }>()
  for (const item of adminStore.usage) {
    const key = readKey(item)
    const current = map.get(key) ?? { count: 0, totalTokens: 0 }
    current.count += 1
    current.totalTokens += item.totalTokens
    map.set(key, current)
  }
  return Array.from(map.entries())
    .map(([key, value]) => ({ key, ...value }))
    .sort((a, b) => b.totalTokens - a.totalTokens)
}

const usageByUser = computed(() =>
  groupBy((item) => item.userId).map((item) => ({
    userId: item.key,
    username: userNameMap.value.get(item.key) ?? item.key,
    count: item.count,
    totalTokens: item.totalTokens,
  })),
)

const usageByModel = computed(() =>
  groupBy((item) => item.model).map((item) => ({
    model: item.key,
    count: item.count,
    totalTokens: item.totalTokens,
  })),
)

const usageByAction = computed(() =>
  groupBy((item) => item.actionType).map((item) => ({
    actionType: item.key,
    count: item.count,
    totalTokens: item.totalTokens,
  })),
)

const usageBySource = computed(() =>
  groupBy((item) => item.apiKeySource).map((item) => ({
    apiKeySource: item.key,
    count: item.count,
    totalTokens: item.totalTokens,
  })),
)

function formatNumber(value: number) {
  return value.toLocaleString()
}
</script>
