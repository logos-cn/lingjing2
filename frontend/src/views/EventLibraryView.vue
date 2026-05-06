<template>
  <div class="page-grid columns-2">
    <SectionCard title="事件资料库" subtitle="按章节事件独立管理，支持筛选、批量确认和手工补录。">
      <template #header>
        <div class="panel-toolbar">
          <ManualExtractionTrigger :novel-id="novelId" target-label="事件库" entity-type="event" @updated="reloadData" />
          <div class="panel-toolbar__actions">
            <button class="btn btn-secondary btn-sm" :disabled="selectedIds.length === 0" @click="batchConfirm">批量确认</button>
          </div>
        </div>
      </template>

      <div class="field-grid" style="margin-bottom: 16px">
        <div class="field">
          <label>搜索</label>
          <input v-model="filters.keyword" class="input" placeholder="按标题、摘要或标签筛选" />
        </div>
        <div class="field">
          <label>来源</label>
          <select v-model="filters.sourceType" class="select">
            <option value="all">全部</option>
            <option value="auto">自动抽取</option>
            <option value="manual">手工补录</option>
          </select>
        </div>
        <div class="field">
          <label>确认状态</label>
          <select v-model="filters.confirmed" class="select">
            <option value="all">全部</option>
            <option value="confirmed">已确认</option>
            <option value="pending">待确认</option>
          </select>
        </div>
      </div>

      <div class="table-wrap">
        <table class="table">
          <thead>
            <tr>
              <th>
                <input type="checkbox" :checked="allVisibleSelected" @change="toggleSelectAll(($event.target as HTMLInputElement).checked)" />
              </th>
              <th>事件标题</th>
              <th>摘要</th>
              <th>来源</th>
              <th>状态</th>
            </tr>
          </thead>
          <tbody v-if="filteredEvents.length">
            <tr v-for="entry in filteredEvents" :key="entry.id">
              <td><input v-model="selectedIds" type="checkbox" :value="entry.id" /></td>
              <td>{{ entry.title }}</td>
              <td class="cell-clamp">{{ entry.summary || '-' }}</td>
              <td>
                <div>{{ entry.autoExtracted ? '自动抽取' : '手工补录' }}</div>
                <div style="color: var(--text-secondary)">
                  {{ sourceChapterLabel(entry.sourceChapter) }}
                </div>
              </td>
              <td>
                <div style="display: flex; gap: 8px; flex-wrap: wrap">
                  <button class="btn btn-ghost btn-sm" @click="editEntry(entry)">编辑</button>
                  <button class="btn btn-danger btn-sm" @click="removeEntry(entry.id)">删除</button>
                  <button v-if="!entry.isConfirmed" class="btn btn-secondary btn-sm" @click="confirmEntry(entry.id)">确认</button>
                  <span v-else>已确认</span>
                </div>
              </td>
            </tr>
          </tbody>
          <tbody v-else>
            <tr><td colspan="5" style="text-align: center; padding: 24px; color: #666">暂无事件条目。保存章节后 AI 将自动提取，也可以手动创建。</td></tr>
          </tbody>
        </table>
      </div>
    </SectionCard>

    <SectionCard :title="editingEntryId ? '编辑事件条目' : '新增事件条目'" subtitle="事件会单独沉淀为事件库，不再混在世界书主视图里。">
      <form class="field-grid" @submit.prevent="submit">
        <div class="field">
          <label>事件标题</label>
          <input v-model="form.title" class="input" placeholder="例如：北栈城夜袭" />
        </div>
        <div class="field">
          <label>事件标签（逗号分隔）</label>
          <input v-model="form.keywords" class="input" placeholder="夜袭, 北栈城, 军情" />
        </div>
        <div class="field">
          <label>事件摘要</label>
          <textarea v-model="form.summary" class="textarea" placeholder="只写关键推进，不要整章复述。"></textarea>
        </div>
        <div style="display: flex; gap: 8px; flex-wrap: wrap">
          <button class="btn btn-primary">{{ editingEntryId ? '保存修改' : '保存事件' }}</button>
          <button v-if="editingEntryId" class="btn btn-secondary" type="button" @click="resetForm">取消编辑</button>
        </div>
      </form>
    </SectionCard>
  </div>
</template>

<script setup lang="ts">
import { computed, onMounted, reactive, ref } from 'vue'
import { useRoute } from 'vue-router'

import ManualExtractionTrigger from '../components/ManualExtractionTrigger.vue'
import SectionCard from '../components/SectionCard.vue'
import { useEventLibraryStore } from '../stores/event-library'
import { useNovelStore } from '../stores/novel'
import { useUiStore } from '../stores/ui'
import type { NovelEvent } from '../types/models'

const route = useRoute()
const eventLibraryStore = useEventLibraryStore()
const novelStore = useNovelStore()
const uiStore = useUiStore()
const novelId = computed(() => route.params.id as string)
const editingEntryId = ref<string | null>(null)
const selectedIds = ref<string[]>([])

const filters = reactive({
  keyword: '',
  sourceType: 'all' as 'all' | 'auto' | 'manual',
  confirmed: 'all' as 'all' | 'confirmed' | 'pending',
})

const form = reactive({
  title: '',
  keywords: '',
  summary: '',
})

const filteredEvents = computed(() =>
  eventLibraryStore.events.filter((entry) => {
    const keyword = filters.keyword.trim().toLowerCase()
    const matchesKeyword =
      !keyword ||
      entry.title.toLowerCase().includes(keyword) ||
      entry.summary.toLowerCase().includes(keyword) ||
      entry.keywords.some((item) => item.toLowerCase().includes(keyword))
    const matchesSourceType =
      filters.sourceType === 'all' ||
      (filters.sourceType === 'auto' ? entry.autoExtracted : !entry.autoExtracted)
    const matchesConfirmed =
      filters.confirmed === 'all' ||
      (filters.confirmed === 'confirmed' ? entry.isConfirmed : !entry.isConfirmed)

    return matchesKeyword && matchesSourceType && matchesConfirmed
  }),
)

const chapterTitleMap = computed(() => new Map(novelStore.currentChapters.map((chapter) => [chapter.id, chapter])))

const allVisibleSelected = computed(
  () => filteredEvents.value.length > 0 && filteredEvents.value.every((entry) => selectedIds.value.includes(entry.id)),
)

onMounted(() => {
  void reloadData()
})

async function reloadData() {
  try {
    await Promise.all([
      novelStore.fetchNovel(novelId.value),
      eventLibraryStore.fetch(novelId.value),
    ])
  } catch (error) {
    uiStore.pushToast({ tone: 'error', title: '加载事件库失败', body: error instanceof Error ? error.message : '请刷新重试' })
  }
}

function sourceChapterLabel(sourceChapterId: string | null) {
  if (!sourceChapterId) {
    return '无章节来源'
  }

  const chapter = chapterTitleMap.value.get(sourceChapterId)
  if (!chapter) {
    return '来源章节已删除'
  }

  return `第 ${chapter.orderIndex} 章 · ${chapter.title}`
}

function toggleSelectAll(checked: boolean) {
  if (checked) {
    selectedIds.value = Array.from(new Set([...selectedIds.value, ...filteredEvents.value.map((entry) => entry.id)]))
    return
  }

  const visibleIds = new Set(filteredEvents.value.map((entry) => entry.id))
  selectedIds.value = selectedIds.value.filter((id) => !visibleIds.has(id))
}

function resetForm() {
  editingEntryId.value = null
  form.title = ''
  form.keywords = ''
  form.summary = ''
}

function editEntry(entry: NovelEvent) {
  editingEntryId.value = entry.id
  form.title = entry.title
  form.keywords = entry.keywords.join(', ')
  form.summary = entry.summary
}

async function confirmEntry(entryId: string) {
  try {
    await eventLibraryStore.confirm(route.params.id as string, entryId)
    uiStore.pushToast({ tone: 'success', title: '事件条目已确认' })
  } catch (error) {
    uiStore.pushToast({ tone: 'error', title: '确认失败', body: error instanceof Error ? error.message : '请重试' })
  }
}

async function batchConfirm() {
  const ids = selectedIds.value.filter((id) => eventLibraryStore.events.find((entry) => entry.id === id && !entry.isConfirmed))
  if (ids.length === 0) return

  try {
    await Promise.all(ids.map((id) => eventLibraryStore.confirm(route.params.id as string, id)))
    selectedIds.value = []
    uiStore.pushToast({ tone: 'success', title: `已确认 ${ids.length} 个事件` })
  } catch (error) {
    uiStore.pushToast({ tone: 'error', title: '批量确认失败', body: error instanceof Error ? error.message : '请重试' })
  }
}

async function removeEntry(entryId: string) {
  if (!window.confirm('确定删除这个事件条目吗？')) {
    return
  }

  try {
    await eventLibraryStore.remove(route.params.id as string, entryId)
    selectedIds.value = selectedIds.value.filter((id) => id !== entryId)
    if (editingEntryId.value === entryId) {
      resetForm()
    }
    uiStore.pushToast({ tone: 'success', title: '事件条目已删除' })
  } catch (error) {
    uiStore.pushToast({ tone: 'error', title: '删除失败', body: error instanceof Error ? error.message : '请重试' })
  }
}

async function submit() {
  try {
    const payload = {
      title: form.title,
      summary: form.summary,
      keywords: form.keywords.split(',').map((item) => item.trim()).filter(Boolean),
    }

    if (editingEntryId.value) {
      await eventLibraryStore.update(route.params.id as string, editingEntryId.value, payload)
      uiStore.pushToast({ tone: 'success', title: '事件条目已更新' })
    } else {
      await eventLibraryStore.create(route.params.id as string, payload)
      uiStore.pushToast({ tone: 'success', title: '事件条目已创建' })
    }
    resetForm()
  } catch (error) {
    uiStore.pushToast({ tone: 'error', title: '保存失败', body: error instanceof Error ? error.message : '请重试' })
  }
}
</script>
