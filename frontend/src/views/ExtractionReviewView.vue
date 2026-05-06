<template>
  <div class="page-grid columns-2">
    <SectionCard title="抽取审核队列" subtitle="支持筛选、批量处理、JSON override 和 current/proposed diff 审核。">
      <template #header>
        <div style="display: flex; gap: 8px; flex-wrap: wrap">
          <button class="btn btn-secondary btn-sm" @click="batch('accept')">批量接受当前筛选</button>
          <button class="btn btn-danger btn-sm" @click="batch('reject')">批量拒绝当前筛选</button>
        </div>
      </template>

      <div class="field-grid" style="margin-bottom: 16px">
        <div class="field">
          <label>搜索</label>
          <input v-model="filters.keyword" class="input" placeholder="按实体名、标题或摘要筛选" />
        </div>
        <div class="field">
          <label>实体类型</label>
          <select v-model="filters.entityType" class="select">
            <option value="">全部</option>
            <option value="character">角色</option>
            <option value="world_entry">世界书</option>
            <option value="event">事件</option>
          </select>
        </div>
        <div class="field">
          <label>状态</label>
          <select v-model="filters.status" class="select">
            <option value="">全部</option>
            <option value="pending">待处理</option>
            <option value="accepted">已接受</option>
            <option value="modified">已修改接受</option>
            <option value="rejected">已拒绝</option>
          </select>
        </div>
      </div>

      <div class="table-wrap">
        <table class="table">
          <thead>
            <tr>
              <th>实体</th>
              <th>变更类型</th>
              <th>摘要</th>
              <th>状态</th>
            </tr>
          </thead>
          <tbody v-if="filteredChanges.length">
            <tr
              v-for="change in filteredChanges"
              :key="change.id"
              :class="{ 'table-row-active': selectedChangeId === change.id }"
              @click="selectChange(change.id)"
            >
              <td>{{ change.entityType }}</td>
              <td>{{ change.changeType }}</td>
              <td>{{ summarizeChange(change.proposedData) }}</td>
              <td>{{ change.status }}</td>
            </tr>
          </tbody>
          <tbody v-else>
            <tr><td colspan="4" style="text-align: center; padding: 24px; color: #666">暂无待审核的抽取变更。保存章节后 AI 将自动抽取并生成变更。</td></tr>
          </tbody>
        </table>
      </div>
    </SectionCard>

    <SectionCard :title="selectedChange ? '审核详情' : '选择一条抽取变更'" subtitle="左侧选中一条记录后，可查看 diff、手工覆盖并接受。">
      <div v-if="selectedChange" class="field-grid">
        <div class="page-grid columns-2">
          <div class="field">
            <label>当前数据</label>
            <pre class="code-block">{{ JSON.stringify(currentEntityData, null, 2) }}</pre>
          </div>
          <div class="field">
            <label>提议数据</label>
            <pre class="code-block">{{ JSON.stringify(selectedChange.proposedData, null, 2) }}</pre>
          </div>
        </div>

        <div class="field">
          <label>冲突提示</label>
          <div v-if="conflictRows.length > 0" class="table-wrap">
            <table class="table">
              <thead>
                <tr>
                  <th>字段</th>
                  <th>当前值</th>
                  <th>建议值</th>
                  <th>原因</th>
                </tr>
              </thead>
              <tbody>
                <tr v-for="row in conflictRows" :key="row.field">
                  <td>{{ row.field }}</td>
                  <td><pre class="code-block">{{ row.current }}</pre></td>
                  <td><pre class="code-block">{{ row.suggested }}</pre></td>
                  <td>{{ row.reason || '-' }}</td>
                </tr>
              </tbody>
            </table>
          </div>
          <div v-else class="workspace-empty" style="padding: 0">当前这条变更没有显式冲突字段，可以直接按 diff 审核。</div>
        </div>

        <div class="field">
          <label>字段差异</label>
          <div v-if="diffRows.length > 0" class="table-wrap">
            <table class="table">
              <thead>
                <tr>
                  <th>字段</th>
                  <th>当前值</th>
                  <th>建议值</th>
                </tr>
              </thead>
              <tbody>
                <tr v-for="row in diffRows" :key="row.key">
                  <td>{{ row.key }}</td>
                  <td><pre class="code-block">{{ row.current }}</pre></td>
                  <td><pre class="code-block">{{ row.proposed }}</pre></td>
                </tr>
              </tbody>
            </table>
          </div>
          <div v-else class="workspace-empty" style="padding: 0">当前没有检测到字段差异，可能是新增项或已手工调整到一致。</div>
        </div>

        <div class="field">
          <label>接受时的 JSON Override</label>
          <textarea v-model="overrideText" class="textarea mono" style="min-height: 220px"></textarea>
        </div>

        <div style="display: flex; gap: 8px; flex-wrap: wrap">
          <button class="btn btn-primary" :disabled="saving" @click="acceptSelected">
            {{ saving ? '处理中…' : '接受当前变更' }}
          </button>
          <button class="btn btn-secondary" :disabled="saving" @click="resetOverride">重置 Override</button>
          <button class="btn btn-danger" :disabled="saving" @click="rejectSelected">拒绝当前变更</button>
        </div>
      </div>
      <div v-else class="workspace-empty" style="padding: 0">从左侧选择一条抽取变更后，这里会显示当前数据和提议数据的对比。</div>
    </SectionCard>
  </div>
</template>

<script setup lang="ts">
import { computed, onMounted, reactive, ref, watch } from 'vue'
import { useRoute } from 'vue-router'

import SectionCard from '../components/SectionCard.vue'
import { useCharacterStore } from '../stores/character'
import { useEventLibraryStore } from '../stores/event-library'
import { useExtractionStore } from '../stores/extraction'
import { useUiStore } from '../stores/ui'
import { useWorldbookStore } from '../stores/worldbook'

const route = useRoute()
const extractionStore = useExtractionStore()
const worldbookStore = useWorldbookStore()
const characterStore = useCharacterStore()
const eventLibraryStore = useEventLibraryStore()
const uiStore = useUiStore()
const selectedChangeId = ref<string | null>(null)
const overrideText = ref('{}')
const saving = ref(false)

const filters = reactive({
  keyword: '',
  entityType: '',
  status: '',
})

onMounted(async () => {
  try {
    await Promise.all([
      extractionStore.fetchJobs(route.params.id as string),
      extractionStore.fetchChanges(route.params.id as string),
      worldbookStore.fetch(route.params.id as string),
      characterStore.fetch(route.params.id as string),
      eventLibraryStore.fetch(route.params.id as string),
    ])
    selectedChangeId.value = extractionStore.changes[0]?.id ?? null
  } catch (error) {
    uiStore.pushToast({ tone: 'error', title: '加载抽取审核失败', body: error instanceof Error ? error.message : '请刷新重试' })
  }
})

const filteredChanges = computed(() =>
  extractionStore.changes.filter((change) => {
    const keyword = filters.keyword.trim().toLowerCase()
    const summary = summarizeChange(change.proposedData).toLowerCase()
    const matchesKeyword = !keyword || summary.includes(keyword)
    const matchesEntityType = !filters.entityType || change.entityType === filters.entityType
    const matchesStatus = !filters.status || change.status === filters.status
    return matchesKeyword && matchesEntityType && matchesStatus
  }),
)

const selectedChange = computed(() => extractionStore.changes.find((change) => change.id === selectedChangeId.value) ?? null)

const currentEntityData = computed<Record<string, unknown> | null>(() => {
  const change = selectedChange.value
  if (!change?.entityId) return null
  if (change.entityType === 'character') {
    return characterStore.characters.find((item) => item.id === change.entityId) ?? null
  }
  if (change.entityType === 'world_entry') {
    return worldbookStore.entries.find((item) => item.id === change.entityId) ?? null
  }
  if (change.entityType === 'event') {
    return eventLibraryStore.events.find((item) => item.id === change.entityId) ?? null
  }
  return null
})

const conflictRows = computed(() => {
  const conflicts = selectedChange.value?.proposedData.conflicts
  if (!Array.isArray(conflicts)) {
    return []
  }

  return conflicts
    .map((item) => {
      if (!item || typeof item !== 'object') {
        return null
      }

      const field = typeof item.field === 'string' ? item.field : 'unknown'
      return {
        field,
        current: JSON.stringify(item.current ?? null, null, 2),
        suggested: JSON.stringify(item.suggested ?? null, null, 2),
        reason: typeof item.reason === 'string' ? item.reason : '',
      }
    })
    .filter((item): item is { field: string; current: string; suggested: string; reason: string } => Boolean(item))
})

const diffRows = computed(() => {
  const currentFlat = flattenRecord(currentEntityData.value ?? {})
  const proposedFlat = flattenRecord(selectedChange.value?.proposedData ?? {})
  const keys = Array.from(new Set([...Object.keys(currentFlat), ...Object.keys(proposedFlat)])).sort()

  return keys
    .filter((key) => currentFlat[key] !== proposedFlat[key])
    .map((key) => ({
      key,
      current: currentFlat[key] ?? '-',
      proposed: proposedFlat[key] ?? '-',
    }))
})

watch(
  selectedChange,
  (change) => {
    if (!change) {
      overrideText.value = '{}'
      return
    }
    overrideText.value = JSON.stringify(change.proposedData, null, 2)
  },
  { immediate: true },
)

function selectChange(changeId: string) {
  selectedChangeId.value = changeId
}

function summarizeChange(data: Record<string, unknown>) {
  const primary =
    (typeof data.name === 'string' && data.name) ||
    (typeof data.title === 'string' && data.title) ||
    (typeof data.summary === 'string' && data.summary) ||
    JSON.stringify(data)
  return primary.length > 64 ? `${primary.slice(0, 64)}…` : primary
}

function flattenRecord(data: unknown, prefix = ''): Record<string, string> {
  if (data == null || typeof data !== 'object' || Array.isArray(data)) {
    return prefix ? { [prefix]: JSON.stringify(data) } : {}
  }

  const entries: Record<string, string> = {}
  for (const [key, value] of Object.entries(data)) {
    const nextKey = prefix ? `${prefix}.${key}` : key
    if (value != null && typeof value === 'object' && !Array.isArray(value)) {
      Object.assign(entries, flattenRecord(value, nextKey))
    } else {
      entries[nextKey] = Array.isArray(value) ? JSON.stringify(value) : String(value ?? '')
    }
  }
  return entries
}

function resetOverride() {
  if (!selectedChange.value) return
  overrideText.value = JSON.stringify(selectedChange.value.proposedData, null, 2)
}

async function acceptSelected() {
  if (!selectedChange.value) return
  try {
    saving.value = true
    const overrides = JSON.parse(overrideText.value) as Record<string, unknown>
    await extractionStore.accept(route.params.id as string, selectedChange.value.id, overrides)
    await Promise.all([
      worldbookStore.fetch(route.params.id as string),
      characterStore.fetch(route.params.id as string),
      eventLibraryStore.fetch(route.params.id as string),
    ])
    uiStore.pushToast({ tone: 'success', title: '变更已接受' })
  } catch (error) {
    uiStore.pushToast({ tone: 'error', title: '接受失败', body: error instanceof Error ? error.message : '请检查 JSON' })
  } finally {
    saving.value = false
  }
}

async function rejectSelected() {
  if (!selectedChange.value) return
  try {
    saving.value = true
    await extractionStore.reject(route.params.id as string, selectedChange.value.id)
    uiStore.pushToast({ tone: 'success', title: '变更已拒绝' })
  } catch (error) {
    uiStore.pushToast({ tone: 'error', title: '拒绝失败', body: error instanceof Error ? error.message : '请重试' })
  } finally {
    saving.value = false
  }
}

async function batch(mode: 'accept' | 'reject') {
  const ids = filteredChanges.value.filter((item) => item.status === 'pending').map((item) => item.id)
  if (ids.length === 0) return
  try {
    await extractionStore.batch(route.params.id as string, mode, ids)
    await Promise.all([
      worldbookStore.fetch(route.params.id as string),
      characterStore.fetch(route.params.id as string),
      eventLibraryStore.fetch(route.params.id as string),
    ])
    uiStore.pushToast({ tone: 'success', title: mode === 'accept' ? `已批量接受 ${ids.length} 条变更` : `已批量拒绝 ${ids.length} 条变更` })
  } catch (error) {
    uiStore.pushToast({ tone: 'error', title: '批量处理失败', body: error instanceof Error ? error.message : '请重试' })
  }
}
</script>
