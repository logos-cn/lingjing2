<template>
  <div class="page-grid columns-2">
    <SectionCard title="世界书资料库" subtitle="手工条目、自动抽取和整本复查都在这里处理，不再分散到别的地方。">
      <template #header>
        <div class="panel-toolbar">
          <ManualExtractionTrigger :novel-id="novelId" target-label="世界书" entity-type="world_entry" @updated="reloadData" />
          <div class="panel-toolbar__actions">
            <button class="btn btn-secondary btn-sm" :disabled="selectedIds.length === 0" @click="batchConfirm">批量确认</button>
            <button class="btn btn-ghost btn-sm" :disabled="selectedIds.length === 0 || !batchCategory.trim()" @click="batchRecategory">
              批量改分类
            </button>
          </div>
        </div>
      </template>

      <div class="field-grid" style="margin-bottom: 16px">
        <div class="field">
          <label>搜索</label>
          <input v-model="filters.keyword" class="input" placeholder="按名称、内容或关键词筛选" />
        </div>
        <div class="field">
          <label>分类</label>
          <select v-model="filters.category" class="select">
            <option value="">全部分类</option>
            <option v-for="category in categories" :key="category" :value="category">{{ category }}</option>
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
        <div class="field">
          <label>批量目标分类</label>
          <input v-model="batchCategory" class="input" list="worldbook-category-options" placeholder="例如：地点设定 / 功法设定" />
        </div>
      </div>

      <div class="table-wrap">
        <table class="table">
          <thead>
            <tr>
              <th>
                <input type="checkbox" :checked="allVisibleSelected" @change="toggleSelectAll(($event.target as HTMLInputElement).checked)" />
              </th>
              <th>名称</th>
              <th>分类</th>
              <th>内容</th>
              <th>操作</th>
            </tr>
          </thead>
          <tbody v-if="filteredEntries.length">
            <tr v-for="entry in filteredEntries" :key="entry.id">
              <td><input v-model="selectedIds" type="checkbox" :value="entry.id" /></td>
              <td>{{ entry.name }}</td>
              <td>{{ entry.category }}</td>
              <td class="cell-clamp">{{ entry.content || '暂未填写' }}</td>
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
            <tr><td colspan="5" style="text-align: center; padding: 24px; color: #666">暂无世界书条目。保存章节后 AI 将自动提取，也可以手动创建。</td></tr>
          </tbody>
        </table>
      </div>
    </SectionCard>

    <SectionCard :title="editingEntryId ? '编辑世界书条目' : '新增世界书条目'" subtitle="条目尽量写得短、准、够用。AI 自动生成的条目会自动控制长度，你手工写的不受限制。">
      <form class="field-grid" @submit.prevent="submit">
        <div class="field">
          <label>名称</label>
          <input v-model="form.name" class="input" placeholder="例如：冷宫 / 贵妃 / 玄阴诀" />
        </div>
        <div class="field">
          <label>分类</label>
          <input v-model="form.category" class="input" list="worldbook-category-options" placeholder="从预置分类里选，或直接输入新的分类" />
        </div>
        <div class="field">
          <label>关键词（逗号分隔）</label>
          <input v-model="form.keywords" class="input" placeholder="方便后续抽取和检索" />
        </div>
        <div class="field">
          <label>内容</label>
          <textarea v-model="form.content" class="textarea" placeholder="只写作者写作时真正要用到的设定信息。"></textarea>
        </div>

        <div class="field">
          <label>常用分类</label>
          <div style="display: flex; gap: 8px; flex-wrap: wrap">
            <button
              v-for="category in presetCategories"
              :key="category"
              class="btn btn-ghost btn-sm"
              type="button"
              @click="form.category = category"
            >
              {{ category }}
            </button>
          </div>
        </div>

        <div style="display: flex; gap: 8px; flex-wrap: wrap">
          <button class="btn btn-primary">{{ editingEntryId ? '保存修改' : '保存条目' }}</button>
          <button v-if="editingEntryId" class="btn btn-secondary" type="button" @click="resetForm">取消编辑</button>
        </div>
      </form>
    </SectionCard>
  </div>

  <datalist id="worldbook-category-options">
    <option v-for="category in categories" :key="category" :value="category"></option>
  </datalist>

  <WorldbookAssistant :novel-id="novelId" :novel-title="novelTitle" @updated="reloadData" />
</template>

<script setup lang="ts">
import { computed, onMounted, reactive, ref } from 'vue'
import { useRoute } from 'vue-router'

import ManualExtractionTrigger from '../components/ManualExtractionTrigger.vue'
import SectionCard from '../components/SectionCard.vue'
import WorldbookAssistant from '../components/WorldbookAssistant.vue'
import { WORLD_ENTRY_CATEGORY_PRESETS } from '../constants/novel-config'
import { useNovelStore } from '../stores/novel'
import { useUiStore } from '../stores/ui'
import { useWorldbookStore } from '../stores/worldbook'
import type { WorldEntry } from '../types/models'

const route = useRoute()
const worldbookStore = useWorldbookStore()
const novelStore = useNovelStore()
const uiStore = useUiStore()
const novelId = computed(() => route.params.id as string)
const novelTitle = computed(() => novelStore.currentNovel?.title ?? '当前作品')
const editingEntryId = ref<string | null>(null)
const selectedIds = ref<string[]>([])
const batchCategory = ref('')
const presetCategories = WORLD_ENTRY_CATEGORY_PRESETS

const filters = reactive({
  keyword: '',
  category: '',
  confirmed: 'all' as 'all' | 'confirmed' | 'pending',
})

const form = reactive({
  name: '',
  category: '规则设定',
  keywords: '',
  content: '',
})

const baseEntries = computed(() => worldbookStore.entries.filter((item) => item.category !== 'event'))
const categories = computed(() => Array.from(new Set([...presetCategories, ...baseEntries.value.map((item) => item.category)])).sort())

const filteredEntries = computed(() =>
  baseEntries.value.filter((entry) => {
    const keyword = filters.keyword.trim().toLowerCase()
    const matchesKeyword =
      !keyword ||
      entry.name.toLowerCase().includes(keyword) ||
      entry.content.toLowerCase().includes(keyword) ||
      entry.keywords.some((item) => item.toLowerCase().includes(keyword))
    const matchesCategory = !filters.category || entry.category === filters.category
    const matchesConfirmed =
      filters.confirmed === 'all' ||
      (filters.confirmed === 'confirmed' ? entry.isConfirmed : !entry.isConfirmed)

    return matchesKeyword && matchesCategory && matchesConfirmed
  }),
)

const allVisibleSelected = computed(
  () => filteredEntries.value.length > 0 && filteredEntries.value.every((entry) => selectedIds.value.includes(entry.id)),
)

onMounted(() => {
  void reloadData()
})

async function reloadData() {
  try {
    await Promise.all([
      novelStore.fetchNovel(novelId.value),
      worldbookStore.fetch(novelId.value),
    ])
  } catch (error) {
    uiStore.pushToast({ tone: 'error', title: '加载世界书失败', body: error instanceof Error ? error.message : '请刷新重试' })
  }
}

function toggleSelectAll(checked: boolean) {
  if (checked) {
    selectedIds.value = Array.from(new Set([...selectedIds.value, ...filteredEntries.value.map((entry) => entry.id)]))
    return
  }

  const visibleIds = new Set(filteredEntries.value.map((entry) => entry.id))
  selectedIds.value = selectedIds.value.filter((id) => !visibleIds.has(id))
}

function resetForm() {
  editingEntryId.value = null
  form.name = ''
  form.category = '规则设定'
  form.keywords = ''
  form.content = ''
}

function editEntry(entry: WorldEntry) {
  editingEntryId.value = entry.id
  form.name = entry.name
  form.category = entry.category
  form.keywords = entry.keywords.join(', ')
  form.content = entry.content
}

async function confirmEntry(entryId: string) {
  try {
    await worldbookStore.confirm(novelId.value, entryId)
    uiStore.pushToast({ tone: 'success', title: '世界书条目已确认' })
  } catch (error) {
    uiStore.pushToast({ tone: 'error', title: '确认失败', body: error instanceof Error ? error.message : '请重试' })
  }
}

async function batchConfirm() {
  const ids = selectedIds.value.filter((id) => baseEntries.value.find((entry) => entry.id === id && !entry.isConfirmed))
  if (ids.length === 0) return

  try {
    await Promise.all(ids.map((id) => worldbookStore.confirm(novelId.value, id)))
    selectedIds.value = []
    uiStore.pushToast({ tone: 'success', title: `已确认 ${ids.length} 个条目` })
  } catch (error) {
    uiStore.pushToast({ tone: 'error', title: '批量确认失败', body: error instanceof Error ? error.message : '请重试' })
  }
}

async function batchRecategory() {
  const category = batchCategory.value.trim()
  if (!category || selectedIds.value.length === 0) return

  try {
    await Promise.all(
      selectedIds.value.map((id) =>
        worldbookStore.update(novelId.value, id, {
          category,
        }),
      ),
    )
    selectedIds.value = []
    batchCategory.value = ''
    uiStore.pushToast({ tone: 'success', title: '批量分类已更新' })
  } catch (error) {
    uiStore.pushToast({ tone: 'error', title: '批量整理失败', body: error instanceof Error ? error.message : '请重试' })
  }
}

async function removeEntry(entryId: string) {
  if (!window.confirm('确定删除这个世界书条目吗？')) {
    return
  }

  try {
    await worldbookStore.remove(novelId.value, entryId)
    selectedIds.value = selectedIds.value.filter((id) => id !== entryId)
    if (editingEntryId.value === entryId) {
      resetForm()
    }
    uiStore.pushToast({ tone: 'success', title: '世界书条目已删除' })
  } catch (error) {
    uiStore.pushToast({ tone: 'error', title: '删除失败', body: error instanceof Error ? error.message : '请重试' })
  }
}

async function submit() {
  try {
    const payload = {
      name: form.name,
      category: form.category,
      content: form.content,
      keywords: form.keywords.split(',').map((item) => item.trim()).filter(Boolean),
    }

    if (editingEntryId.value) {
      await worldbookStore.update(novelId.value, editingEntryId.value, payload)
      uiStore.pushToast({ tone: 'success', title: '世界书条目已更新' })
    } else {
      await worldbookStore.create(novelId.value, payload)
      uiStore.pushToast({ tone: 'success', title: '世界书条目已创建' })
    }
    resetForm()
  } catch (error) {
    uiStore.pushToast({ tone: 'error', title: '保存失败', body: error instanceof Error ? error.message : '请重试' })
  }
}
</script>
