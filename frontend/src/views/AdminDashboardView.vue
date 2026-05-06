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

    <!-- Weekly trend section -->
    <div v-if="summary && summary.weeklyTrend.length > 0 && !loading" class="page-grid columns-2">
      <SectionCard title="近 7 天 Token 用量趋势">
        <div class="bar-chart">
          <div v-for="day in summary.weeklyTrend" :key="day.date" class="bar-item">
            <div class="bar-label">{{ day.date.slice(5) }}</div>
            <div class="bar-track">
              <div
                class="bar-fill bar-fill--tokens"
                :style="{ width: trendBarWidth(day.tokens, maxWeeklyTokens) + '%' }"
              ></div>
            </div>
            <div class="bar-value">{{ formatNumber(day.tokens) }}</div>
          </div>
        </div>
      </SectionCard>

      <SectionCard title="近 7 天 API 调用趋势">
        <div class="bar-chart">
          <div v-for="day in summary.weeklyTrend" :key="day.date" class="bar-item">
            <div class="bar-label">{{ day.date.slice(5) }}</div>
            <div class="bar-track">
              <div
                class="bar-fill bar-fill--calls"
                :style="{ width: trendBarWidth(day.calls, maxWeeklyCalls) + '%' }"
              ></div>
            </div>
            <div class="bar-value">{{ day.calls }}</div>
          </div>
        </div>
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

    <!-- Novels by status -->
    <div v-if="summary && !loading">
      <SectionCard title="小说状态分布">
        <div class="table-wrap">
          <table class="table">
            <thead>
              <tr>
                <th>状态</th>
                <th>数量</th>
              </tr>
            </thead>
            <tbody>
              <tr v-for="(count, status) in summary.novelsByStatus" :key="status">
                <td>{{ statusLabel(status) }}</td>
                <td>{{ count }}</td>
              </tr>
            </tbody>
          </table>
        </div>
      </SectionCard>
    </div>
  </div>
</template>

<script setup lang="ts">
import { computed, onMounted, ref } from 'vue'

import SectionCard from '../components/SectionCard.vue'
import { useAdminStore } from '../stores/admin'
import { useUiStore } from '../stores/ui'
import { getReportSummary, type ReportSummary } from '../api/admin'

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

const maxWeeklyTokens = computed(() => {
  if (!summary.value?.weeklyTrend?.length) return 1
  return Math.max(1, ...summary.value.weeklyTrend.map((d) => d.tokens))
})

const maxWeeklyCalls = computed(() => {
  if (!summary.value?.weeklyTrend?.length) return 1
  return Math.max(1, ...summary.value.weeklyTrend.map((d) => d.calls))
})

function trendBarWidth(value: number, max: number): number {
  return Math.round((value / max) * 100)
}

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
.bar-chart {
  display: flex;
  flex-direction: column;
  gap: 6px;
  max-height: 300px;
  overflow-y: auto;
}

.bar-item {
  display: flex;
  align-items: center;
  gap: 8px;
}

.bar-label {
  width: 50px;
  font-size: 11px;
  color: var(--color-text-secondary, #666);
  text-align: right;
}

.bar-track {
  flex: 1;
  height: 20px;
  background: var(--color-bg-secondary, #f0f0f0);
  border-radius: 4px;
  overflow: hidden;
}

.bar-fill {
  height: 100%;
  border-radius: 4px;
  transition: width 0.3s ease;
  min-width: 2px;
}

.bar-fill--tokens {
  background: linear-gradient(90deg, #6366f1, #8b5cf6);
}

.bar-fill--calls {
  background: linear-gradient(90deg, #06b6d4, #22d3ee);
}

.bar-value {
  width: 80px;
  font-size: 12px;
  color: var(--color-text, #333);
  text-align: right;
}

.empty-row {
  text-align: center;
  color: var(--color-text-secondary, #999);
  padding: 12px;
}
</style>
