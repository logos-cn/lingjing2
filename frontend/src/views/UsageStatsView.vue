<template>
  <div class="page-grid">
    <!-- Date range + granularity controls -->
    <SectionCard title="用量报表" subtitle="按时间维度聚合 Token 用量、API 调用和活跃用户。">
      <div class="report-controls">
        <div class="control-group">
          <label class="control-label">开始日期</label>
          <input type="date" class="input" v-model="startDate" />
        </div>
        <div class="control-group">
          <label class="control-label">结束日期</label>
          <input type="date" class="input" v-model="endDate" />
        </div>
        <div class="control-group">
          <label class="control-label">时间粒度</label>
          <select class="input" v-model="granularity">
            <option value="hour">按小时</option>
            <option value="day">按天</option>
            <option value="week">按周</option>
            <option value="month">按月</option>
          </select>
        </div>
        <div class="control-group control-actions">
          <button class="btn btn--primary" @click="fetchReport" :disabled="reportLoading">
            {{ reportLoading ? '加载中...' : '查询报表' }}
          </button>
          <button class="btn btn--secondary" @click="exportCsv" :disabled="exportLoading">
            {{ exportLoading ? '导出中...' : '导出 CSV' }}
          </button>
        </div>
      </div>
    </SectionCard>

    <!-- Report summary metrics -->
    <div v-if="report" class="metric-grid">
      <div class="metric-card">
        <div>总 Token 用量</div>
        <strong>{{ formatNumber(report.totals.tokenUsage) }}</strong>
      </div>
      <div class="metric-card">
        <div>API 调用次数</div>
        <strong>{{ formatNumber(report.totals.apiCalls) }}</strong>
      </div>
      <div class="metric-card">
        <div>活跃用户数</div>
        <strong>{{ report.totals.activeUsers }}</strong>
      </div>
      <div class="metric-card">
        <div>时间桶数</div>
        <strong>{{ report.buckets.length }}</strong>
      </div>
    </div>

    <!-- ECharts usage trend -->
    <div v-if="report && report.buckets.length > 0" class="page-grid columns-2">
      <SectionCard title="Token 用量趋势">
        <EChart :option="tokenTrendChartOption" :height="320" />
      </SectionCard>

      <SectionCard title="API 调用次数趋势">
        <EChart :option="callsTrendChartOption" :height="320" />
      </SectionCard>
    </div>

    <!-- Report data table -->
    <div v-if="report && report.buckets.length > 0">
      <SectionCard title="报表明细">
        <div class="table-wrap">
          <table class="table">
            <thead>
              <tr>
                <th>时间段</th>
                <th>Token 用量</th>
                <th>API 调用次数</th>
                <th>活跃用户数</th>
              </tr>
            </thead>
            <tbody>
              <tr v-for="bucket in report.buckets" :key="bucket.period">
                <td>{{ formatPeriod(bucket.period) }}</td>
                <td>{{ formatNumber(bucket.tokenUsage) }}</td>
                <td>{{ bucket.apiCalls }}</td>
                <td>{{ bucket.activeUsers }}</td>
              </tr>
            </tbody>
          </table>
        </div>
      </SectionCard>
    </div>

    <!-- Existing usage stats summary -->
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
import EChart from '../components/EChart.vue'
import { useAdminStore } from '../stores/admin'
import { useUiStore } from '../stores/ui'
import { getUsageReport, exportUsageReportCsv, type UsageReportResult } from '../api/admin'
import type { EChartsOption } from '../composables/useECharts'

const adminStore = useAdminStore()
const uiStore = useUiStore()
const loading = ref(true)

// Report controls
const startDate = ref('')
const endDate = ref('')
const granularity = ref<'hour' | 'day' | 'week' | 'month'>('day')
const report = ref<UsageReportResult | null>(null)
const reportLoading = ref(false)
const exportLoading = ref(false)

// Set default date range (last 30 days)
const today = new Date()
const thirtyDaysAgo = new Date(today.getTime() - 30 * 24 * 60 * 60 * 1000)
startDate.value = thirtyDaysAgo.toISOString().slice(0, 10)
endDate.value = today.toISOString().slice(0, 10)

onMounted(async () => {
  try {
    await Promise.all([adminStore.fetchUsage(), adminStore.fetchUsers(), fetchReport()])
  } catch (error) {
    uiStore.pushToast({ tone: 'error', title: '加载用量统计失败', body: error instanceof Error ? error.message : '请刷新重试' })
  } finally {
    loading.value = false
  }
})

async function fetchReport() {
  reportLoading.value = true
  try {
    report.value = await getUsageReport({
      startDate: startDate.value || undefined,
      endDate: endDate.value || undefined,
      granularity: granularity.value,
    })
  } catch (error) {
    uiStore.pushToast({ tone: 'error', title: '加载报表失败', body: error instanceof Error ? error.message : '请重试' })
  } finally {
    reportLoading.value = false
  }
}

async function exportCsv() {
  exportLoading.value = true
  try {
    const blob = await exportUsageReportCsv({
      startDate: startDate.value || undefined,
      endDate: endDate.value || undefined,
    })
    const url = URL.createObjectURL(blob)
    const a = document.createElement('a')
    a.href = url
    a.download = `usage-report-${new Date().toISOString().slice(0, 10)}.csv`
    a.click()
    URL.revokeObjectURL(url)
  } catch (error) {
    uiStore.pushToast({ tone: 'error', title: '导出 CSV 失败', body: error instanceof Error ? error.message : '请重试' })
  } finally {
    exportLoading.value = false
  }
}

// ── ECharts options ──

const tokenTrendChartOption = computed<EChartsOption>(() => {
  const buckets = report.value?.buckets ?? []
  return {
    tooltip: { trigger: 'axis', formatter: (p: any) => `${p[0].axisValue}<br/>Token: <b>${Number(p[0].value).toLocaleString()}</b>` },
    grid: { left: 70, right: 20, top: 10, bottom: 30 },
    xAxis: {
      type: 'category',
      data: buckets.map((b) => formatPeriod(b.period)),
      axisLabel: { fontSize: 11, rotate: buckets.length > 15 ? 45 : 0 },
    },
    yAxis: {
      type: 'value',
      axisLabel: { fontSize: 11, formatter: (v: number) => v >= 10000 ? `${(v / 10000).toFixed(1)}万` : String(v) },
      splitLine: { lineStyle: { type: 'dashed', color: '#e5e7eb' } },
    },
    series: [{
      type: 'bar',
      data: buckets.map((b) => b.tokenUsage),
      itemStyle: {
        borderRadius: [4, 4, 0, 0],
        color: {
          type: 'linear', x: 0, y: 0, x2: 0, y2: 1,
          colorStops: [{ offset: 0, color: '#8b5cf6' }, { offset: 1, color: '#6366f1' }],
        } as any,
      },
    }],
  }
})

const callsTrendChartOption = computed<EChartsOption>(() => {
  const buckets = report.value?.buckets ?? []
  return {
    tooltip: { trigger: 'axis', formatter: (p: any) => `${p[0].axisValue}<br/>API 调用: <b>${p[0].value} 次</b>` },
    grid: { left: 60, right: 20, top: 10, bottom: 30 },
    xAxis: {
      type: 'category',
      data: buckets.map((b) => formatPeriod(b.period)),
      axisLabel: { fontSize: 11, rotate: buckets.length > 15 ? 45 : 0 },
    },
    yAxis: {
      type: 'value',
      axisLabel: { fontSize: 11 },
      splitLine: { lineStyle: { type: 'dashed', color: '#e5e7eb' } },
    },
    series: [{
      type: 'line',
      data: buckets.map((b) => b.apiCalls),
      smooth: true,
      symbol: 'circle',
      symbolSize: 5,
      lineStyle: { color: '#06b6d4', width: 2 },
      itemStyle: { color: '#06b6d4' },
      areaStyle: {
        color: {
          type: 'linear', x: 0, y: 0, x2: 0, y2: 1,
          colorStops: [{ offset: 0, color: 'rgba(6,182,212,0.2)' }, { offset: 1, color: 'rgba(6,182,212,0.02)' }],
        } as any,
      },
    }],
  }
})

function formatPeriod(period: string): string {
  const d = new Date(period)
  if (granularity.value === 'hour') {
    return d.toLocaleString().slice(0, -3)
  }
  if (granularity.value === 'month') {
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`
  }
  return period.slice(0, 10)
}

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

<style scoped>
.report-controls {
  display: flex;
  gap: 16px;
  align-items: flex-end;
  flex-wrap: wrap;
}

.control-group {
  display: flex;
  flex-direction: column;
  gap: 4px;
}

.control-label {
  font-size: 12px;
  color: var(--color-text-secondary, #666);
  font-weight: 500;
}

.control-actions {
  padding-top: 0;
  flex-direction: row;
  gap: 8px;
}

.btn {
  padding: 8px 16px;
  border: 1px solid var(--color-border, #ddd);
  border-radius: 6px;
  font-size: 14px;
  cursor: pointer;
  background: var(--color-bg, #fff);
}

.btn:disabled {
  opacity: 0.5;
  cursor: not-allowed;
}

.btn--primary {
  background: #6366f1;
  color: #fff;
  border-color: #6366f1;
}

.btn--secondary {
  background: var(--color-bg, #fff);
  color: var(--color-text, #333);
}

.input {
  padding: 6px 10px;
  border: 1px solid var(--color-border, #ddd);
  border-radius: 6px;
  font-size: 14px;
  background: var(--color-bg, #fff);
  color: var(--color-text, #333);
}
</style>
