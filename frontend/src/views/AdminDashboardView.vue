<template>
  <div class="page-grid">
    <!-- Core metrics -->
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
        <strong>{{ formatNumber(adminStore.dashboard.totalTokens) }}</strong>
      </div>
    </div>

    <!-- Summary stats -->
    <div v-if="summary && !loading" class="metric-grid">
      <div class="metric-card">
        <div>平均每章字数</div>
        <strong>{{ formatNumber(summary.avgWordCount) }}</strong>
      </div>
      <div class="metric-card">
        <div>总字数</div>
        <strong>{{ formatNumber(summary.totalWordCount) }}</strong>
      </div>
      <div class="metric-card">
        <div>平均每部小说章节数</div>
        <strong>{{ summary.avgChaptersPerNovel.toFixed(1) }}</strong>
      </div>
      <div class="metric-card">
        <div>小说增长率 (本周)</div>
        <strong>{{ summary.growthRate.novelsThisWeek > 0 ? '+' : '' }}{{ summary.growthRate.novelsThisWeek }}</strong>
      </div>
    </div>

    <!-- Weekly trend charts -->
    <div v-if="summary && summary.weeklyTrend.length > 0 && !loading" class="page-grid columns-2">
      <SectionCard title="近 7 天 Token 用量趋势">
        <EChart :option="weeklyTokenChartOption" :height="300" />
      </SectionCard>

      <SectionCard title="近 7 天 API 调用趋势">
        <EChart :option="weeklyCallsChartOption" :height="300" />
      </SectionCard>
    </div>

    <!-- Growth rate detail -->
    <div v-if="summary && !loading">
      <SectionCard title="增长率对比 (近两周)">
        <div class="table-wrap">
          <table class="table">
            <thead>
              <tr>
                <th>指标</th>
                <th>上周</th>
                <th>本周</th>
                <th>变化</th>
              </tr>
            </thead>
            <tbody>
              <tr>
                <td>新增小说</td>
                <td>{{ summary.growthRate.novelsLastWeek }}</td>
                <td>{{ summary.growthRate.novelsThisWeek }}</td>
                <td>{{ growthDelta(summary.growthRate.novelsLastWeek, summary.growthRate.novelsThisWeek) }}</td>
              </tr>
              <tr>
                <td>新增章节</td>
                <td>{{ summary.growthRate.chaptersLastWeek }}</td>
                <td>{{ summary.growthRate.chaptersThisWeek }}</td>
                <td>{{ growthDelta(summary.growthRate.chaptersLastWeek, summary.growthRate.chaptersThisWeek) }}</td>
              </tr>
              <tr>
                <td>新增用户</td>
                <td>{{ summary.growthRate.usersLastWeek }}</td>
                <td>{{ summary.growthRate.usersThisWeek }}</td>
                <td>{{ growthDelta(summary.growthRate.usersLastWeek, summary.growthRate.usersThisWeek) }}</td>
              </tr>
            </tbody>
          </table>
        </div>
      </SectionCard>
    </div>

    <!-- Hot novels + active users -->
    <div v-if="summary && !loading" class="page-grid columns-2">
      <SectionCard title="热门小说排行">
        <div class="table-wrap">
          <table class="table">
            <thead>
              <tr>
                <th>小说</th>
                <th>章节数</th>
                <th>字数</th>
              </tr>
            </thead>
            <tbody>
              <tr v-for="novel in summary.topNovelsByChapters" :key="novel.novelId">
                <td>{{ novel.novelTitle }}</td>
                <td>{{ novel.chapterCount }}</td>
                <td>{{ formatNumber(novel.wordCount) }}</td>
              </tr>
              <tr v-if="summary.topNovelsByChapters.length === 0">
                <td colspan="3" class="empty-row">暂无数据</td>
              </tr>
            </tbody>
          </table>
        </div>
      </SectionCard>

      <SectionCard title="活跃用户排行">
        <div class="table-wrap">
          <table class="table">
            <thead>
              <tr>
                <th>用户</th>
                <th>小说数</th>
                <th>章节数</th>
              </tr>
            </thead>
            <tbody>
              <tr v-for="user in summary.topActiveUsers" :key="user.userId">
                <td>{{ user.username }}</td>
                <td>{{ user.novelCount }}</td>
                <td>{{ user.chapterCount }}</td>
              </tr>
              <tr v-if="summary.topActiveUsers.length === 0">
                <td colspan="3" class="empty-row">暂无数据</td>
              </tr>
            </tbody>
          </table>
        </div>
      </SectionCard>
    </div>

    <!-- Novels by status pie chart -->
    <div v-if="summary && !loading" class="page-grid columns-2">
      <SectionCard title="小说状态分布">
        <EChart :option="statusPieChartOption" :height="280" />
      </SectionCard>

      <SectionCard title="热门小说 Top 5">
        <EChart :option="topNovelsChartOption" :height="280" />
      </SectionCard>
    </div>
  </div>
</template>

<script setup lang="ts">
import { computed, onMounted, ref } from 'vue'

import SectionCard from '../components/SectionCard.vue'
import EChart from '../components/EChart.vue'
import { useAdminStore } from '../stores/admin'
import { useUiStore } from '../stores/ui'
import { getReportSummary, type ReportSummary } from '../api/admin'
import type { EChartsOption } from '../composables/useECharts'

const adminStore = useAdminStore()
const uiStore = useUiStore()
const loading = ref(true)
const summary = ref<ReportSummary | null>(null)

onMounted(async () => {
  try {
    await Promise.all([adminStore.fetchDashboard(), loadSummary()])
  } catch (error) {
    uiStore.pushToast({ tone: 'error', title: '加载仪表盘失败', body: error instanceof Error ? error.message : '请刷新重试' })
  } finally {
    loading.value = false
  }
})

async function loadSummary() {
  try {
    summary.value = await getReportSummary()
  } catch {
    // Summary is optional; don't toast on failure
    summary.value = null
  }
}

// ── ECharts options ──

const weeklyTokenChartOption = computed<EChartsOption>(() => ({
  tooltip: { trigger: 'axis', formatter: (p: any) => `${p[0].axisValue}<br/>Token: <b>${Number(p[0].value).toLocaleString()}</b>` },
  grid: { left: 60, right: 20, top: 10, bottom: 30 },
  xAxis: {
    type: 'category',
    data: summary.value?.weeklyTrend?.map((d) => d.date.slice(5)) ?? [],
    axisLabel: { fontSize: 11 },
  },
  yAxis: {
    type: 'value',
    axisLabel: { fontSize: 11, formatter: (v: number) => v >= 10000 ? `${(v / 10000).toFixed(1)}万` : String(v) },
    splitLine: { lineStyle: { type: 'dashed', color: '#e5e7eb' } },
  },
  series: [{
    type: 'bar',
    data: summary.value?.weeklyTrend?.map((d) => d.tokens) ?? [],
    itemStyle: {
      borderRadius: [4, 4, 0, 0],
      color: {
        type: 'linear', x: 0, y: 0, x2: 0, y2: 1,
        colorStops: [
          { offset: 0, color: '#8b5cf6' },
          { offset: 1, color: '#6366f1' },
        ],
      } as any,
    },
  }],
}))

const weeklyCallsChartOption = computed<EChartsOption>(() => ({
  tooltip: { trigger: 'axis', formatter: (p: any) => `${p[0].axisValue}<br/>API 调用: <b>${p[0].value} 次</b>` },
  grid: { left: 60, right: 20, top: 10, bottom: 30 },
  xAxis: {
    type: 'category',
    data: summary.value?.weeklyTrend?.map((d) => d.date.slice(5)) ?? [],
    axisLabel: { fontSize: 11 },
  },
  yAxis: {
    type: 'value',
    axisLabel: { fontSize: 11 },
    splitLine: { lineStyle: { type: 'dashed', color: '#e5e7eb' } },
  },
  series: [{
    type: 'line',
    data: summary.value?.weeklyTrend?.map((d) => d.calls) ?? [],
    smooth: true,
    symbol: 'circle',
    symbolSize: 6,
    lineStyle: { color: '#06b6d4', width: 2 },
    itemStyle: { color: '#06b6d4' },
    areaStyle: {
      color: {
        type: 'linear', x: 0, y: 0, x2: 0, y2: 1,
        colorStops: [
          { offset: 0, color: 'rgba(6,182,212,0.25)' },
          { offset: 1, color: 'rgba(6,182,212,0.02)' },
        ],
      },
    },
  }],
}))

const statusPieChartOption = computed<EChartsOption>(() => {
  const data = summary.value?.novelsByStatus ?? {}
  const colors: Record<string, string> = { drafting: '#6366f1', completed: '#22c55e', archived: '#94a3b8' }
  return {
    tooltip: { trigger: 'item', formatter: '{b}: {c} 部 ({d}%)' },
    legend: { bottom: 0, itemWidth: 10, itemHeight: 10 },
    series: [{
      type: 'pie',
      radius: ['45%', '75%'],
      center: ['50%', '48%'],
      avoidLabelOverlap: false,
      label: { show: false },
      emphasis: { label: { show: true, fontSize: 14, fontWeight: 'bold' } },
      data: Object.entries(data).map(([status, count]) => ({
        value: count,
        name: statusLabel(status),
        itemStyle: { color: colors[status] ?? '#cbd5e1' },
      })),
    }],
  }
})

const topNovelsChartOption = computed<EChartsOption>(() => {
  const novels = (summary.value?.topNovelsByChapters ?? []).slice(0, 5).reverse()
  return {
    tooltip: { trigger: 'axis', axisPointer: { type: 'shadow' },
      formatter: (p: any) => `${p[0].name}<br/>章节: <b>${p[0].value} 章</b>` },
    grid: { left: 120, right: 40, top: 10, bottom: 20 },
    xAxis: { type: 'value', axisLabel: { fontSize: 11 } },
    yAxis: {
      type: 'category',
      data: novels.map((n) => n.novelTitle),
      axisLabel: { fontSize: 11, width: 100, overflow: 'truncate' },
    },
    series: [{
      type: 'bar',
      data: novels.map((n) => n.chapterCount),
      itemStyle: {
        borderRadius: [0, 4, 4, 0],
        color: {
          type: 'linear', x: 0, y: 0, x2: 1, y2: 0,
          colorStops: [
            { offset: 0, color: '#6366f1' },
            { offset: 1, color: '#a78bfa' },
          ],
        },
      },
    }],
  }
})

// ── helpers ──

function growthDelta(last: number, current: number): string {
  const diff = current - last
  if (diff > 0) return `+${diff} ↑`
  if (diff < 0) return `${diff} ↓`
  return '0 —'
}

function statusLabel(status: string): string {
  const labels: Record<string, string> = {
    drafting: '创作中',
    completed: '已完成',
    archived: '已归档',
  }
  return labels[status] ?? status
}

function formatNumber(value: number): string {
  return value.toLocaleString()
}
</script>

<style scoped>
.empty-row {
  text-align: center;
  color: var(--color-text-secondary, #999);
  padding: 12px;
}
</style>
