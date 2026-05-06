<template>
  <div class="page-grid">
    <SectionCard title="小说设置" subtitle="调整项目元数据、默认预设、目标字数和项目状态。">
      <template #header>
        <RouterLink class="btn btn-secondary btn-sm" :to="`/novels/${route.params.id}/write`">返回写作台</RouterLink>
      </template>
      <form v-if="novelStore.currentNovel" class="field-grid" @submit.prevent="submit">
        <div class="field">
          <label>标题</label>
          <input v-model="form.title" class="input" />
        </div>
        <div class="field">
          <label>简介</label>
          <textarea v-model="form.description" class="textarea"></textarea>
        </div>
        <div class="field">
          <div style="display: flex; justify-content: space-between; gap: 12px; align-items: center; flex-wrap: wrap">
            <label style="margin: 0">文风规范</label>
            <button class="btn btn-secondary btn-sm" type="button" :disabled="extractingStyleGuide" @click="extractStyleGuide">
              {{ extractingStyleGuide ? '提取中…' : '文风提取' }}
            </button>
          </div>
          <textarea
            v-model="form.styleGuide"
            class="textarea"
            style="min-height: 320px"
            placeholder="这里会保存当前作品的文风规范。你可以手工改，也可以点击上方“文风提取”让 AI 读取最近最多 100 章正文后自动生成。"
          ></textarea>
        </div>
        <div class="field">
          <label>目标字数</label>
          <input v-model.number="form.wordCountTarget" class="input" type="number" min="1000" />
        </div>
        <div class="field">
          <label>预设</label>
          <select v-model="form.presetId" class="select">
            <option :value="null">不指定预设</option>
            <option v-for="preset in presetStore.presets" :key="preset.id" :value="preset.id">{{ preset.name }}</option>
          </select>
        </div>
        <div class="field">
          <label>项目状态</label>
          <select v-model="form.status" class="select">
            <option value="drafting">创作中</option>
            <option value="completed">已完结</option>
            <option value="archived">已归档</option>
          </select>
        </div>
        <button class="btn btn-primary" :disabled="saving">{{ saving ? '保存中…' : '保存设置' }}</button>
      </form>
    </SectionCard>

    <SectionCard
      v-if="novelStore.currentNovel"
      title="项目导入"
      subtitle="支持导入章节正文、角色卡、世界书和事件资料。可直接粘贴 JSON，或读取其他软件导出的 JSON 文件。"
    >
      <div class="field-grid">
        <div style="display: flex; gap: 8px; flex-wrap: wrap">
          <button class="btn btn-secondary btn-sm" type="button" @click="pickImportFile">选择 JSON 文件</button>
          <button class="btn btn-ghost btn-sm" type="button" @click="loadImportExample">载入示例</button>
        </div>

        <input ref="importFileInput" type="file" accept=".json,application/json" style="display: none" @change="handleImportFile" />

        <div class="field">
          <label>导入内容</label>
          <textarea
            v-model="importText"
            class="textarea"
            style="min-height: 260px"
            placeholder="把其他软件导出的 JSON 粘贴到这里，或点击上方按钮选择本地 JSON 文件。"
          ></textarea>
        </div>

        <label class="checkline">
          <input v-model="clearExistingBeforeImport" type="checkbox" />
          <span>导入前清空当前项目里的章节、角色卡、世界书和事件资料（建议保持勾选）</span>
        </label>

        <div v-if="importPreview" style="display: flex; gap: 8px; flex-wrap: wrap">
          <span class="status-badge" data-tone="info">章节 {{ importPreview.counts.chapters }}</span>
          <span class="status-badge" data-tone="info">角色 {{ importPreview.counts.characters }}</span>
          <span class="status-badge" data-tone="info">世界书 {{ importPreview.counts.worldEntries }}</span>
          <span class="status-badge" data-tone="info">事件 {{ importPreview.counts.events }}</span>
        </div>
        <div v-else style="color: var(--warning)">{{ importError || '尚未识别到可导入内容。' }}</div>

        <div style="display: flex; gap: 8px; flex-wrap: wrap">
          <button class="btn btn-primary" :disabled="importing || !importPreview" @click="submitImport">
            {{ importing ? '导入中…' : '开始导入' }}
          </button>
        </div>

        <div class="field">
          <label>示例格式</label>
          <pre class="code-block">{{ PROJECT_IMPORT_SAMPLE }}</pre>
        </div>
      </div>
    </SectionCard>

    <SectionCard v-if="novelStore.currentNovel" title="危险操作" subtitle="删除会永久移除小说、章节、角色和世界书数据。">
      <div class="danger-zone">
        <div class="danger-zone__copy">
          <strong>永久删除《{{ novelStore.currentNovel.title }}》</strong>
          <p>先输入小说标题，再进行最终确认，避免误删整个项目。</p>
        </div>
        <div class="danger-zone__actions">
          <input v-model="deleteConfirmText" class="input" :placeholder="`输入 ${novelStore.currentNovel.title} 以确认删除`" />
          <button class="btn btn-danger" :disabled="deleteConfirmText !== novelStore.currentNovel.title || deleting" @click="removeNovel">
            {{ deleting ? '删除中…' : '永久删除小说' }}
          </button>
        </div>
      </div>
    </SectionCard>
  </div>
</template>

<script setup lang="ts">
import { computed, onMounted, reactive, ref, watch } from 'vue'
import { RouterLink, useRoute, useRouter } from 'vue-router'

import SectionCard from '../components/SectionCard.vue'
import { useBackgroundAiStore } from '../stores/background-ai'
import { useNovelStore } from '../stores/novel'
import { usePresetStore } from '../stores/preset'
import { useUiStore } from '../stores/ui'
import type { Novel } from '../types/models'
import { parseProjectImportSource, PROJECT_IMPORT_SAMPLE } from '../utils/project-import'

const route = useRoute()
const router = useRouter()
const backgroundAiStore = useBackgroundAiStore()
const novelStore = useNovelStore()
const presetStore = usePresetStore()
const uiStore = useUiStore()
const saving = ref(false)
const extractingStyleGuide = ref(false)
const importing = ref(false)
const deleting = ref(false)
const deleteConfirmText = ref('')
const importText = ref('')
const clearExistingBeforeImport = ref(true)
const importFileInput = ref<HTMLInputElement | null>(null)

const form = reactive({
  title: '',
  description: '',
  styleGuide: '',
  wordCountTarget: 5000,
  presetId: null as string | null,
  status: 'drafting' as Novel['status'],
})

const importPreview = computed(() => {
  try {
    return importText.value.trim() ? parseProjectImportSource(importText.value) : null
  } catch {
    return null
  }
})

const importError = computed(() => {
  if (!importText.value.trim()) {
    return ''
  }

  try {
    parseProjectImportSource(importText.value)
    return ''
  } catch (error) {
    return error instanceof Error ? error.message : '导入内容无法识别'
  }
})

onMounted(async () => {
  await Promise.all([
    novelStore.fetchNovel(route.params.id as string),
    presetStore.fetchAll(),
  ])
})

watch(
  () => novelStore.currentNovel,
  (novel) => {
    if (!novel) return
    form.title = novel.title
    form.description = novel.description
    form.styleGuide = novel.styleGuide
    form.wordCountTarget = novel.wordCountTarget
    form.presetId = novel.presetId
    form.status = novel.status
    deleteConfirmText.value = ''
  },
  { immediate: true },
)

async function submit() {
  try {
    saving.value = true
    await novelStore.updateNovel(route.params.id as string, form)
    uiStore.pushToast({ tone: 'success', title: '项目设置已保存' })
  } catch (error) {
    uiStore.pushToast({ tone: 'error', title: '保存失败', body: error instanceof Error ? error.message : '请重试' })
  } finally {
    saving.value = false
  }
}

async function extractStyleGuide() {
  const novel = novelStore.currentNovel
  if (!novel) {
    return
  }

  const taskId = backgroundAiStore.startLocalTask({
    kind: 'style-guide-extraction',
    novelId: novel.id,
    novelTitle: novel.title,
    chapterId: novel.id,
    chapterTitle: '最近 100 章文风',
  })

  try {
    extractingStyleGuide.value = true
    backgroundAiStore.setPanelOpen(true)
    backgroundAiStore.appendLocalTaskPreview(
      taskId,
      '正在整理最近 100 章正文样本，并交给 AI 分析语言底色、句式节奏、叙事习惯和对话模式。',
      undefined,
      'replace',
    )
    const result = await novelStore.extractStyleGuide(novel.id)
    form.styleGuide = result.styleGuide
    backgroundAiStore.appendLocalTaskPreview(taskId, result.styleGuide, undefined, 'replace')
    backgroundAiStore.completeLocalTask(taskId, `已分析最近 ${result.chaptersUsed} 章正文，并更新这本书的文风规范。`)
    uiStore.pushToast({
      tone: 'success',
      title: '文风提取完成',
      body: `已分析最近 ${result.chaptersUsed} 章，样本文字约 ${result.sourceWordCount} 字，文风规范已经写入当前项目。`,
    })
  } catch (error) {
    const message = error instanceof Error ? error.message : '请稍后重试'
    backgroundAiStore.failLocalTask(taskId, message)
    uiStore.pushToast({ tone: 'error', title: '文风提取失败', body: message })
  } finally {
    extractingStyleGuide.value = false
  }
}

function pickImportFile() {
  importFileInput.value?.click()
}

async function handleImportFile(event: Event) {
  const target = event.target as HTMLInputElement
  const [file] = Array.from(target.files ?? [])
  if (!file) {
    return
  }

  try {
    importText.value = await file.text()
    uiStore.pushToast({ tone: 'success', title: `已载入文件：${file.name}` })
  } catch (error) {
    uiStore.pushToast({ tone: 'error', title: '读取文件失败', body: error instanceof Error ? error.message : '请重试' })
  } finally {
    target.value = ''
  }
}

function loadImportExample() {
  importText.value = PROJECT_IMPORT_SAMPLE
}

async function submitImport() {
  const parsed = importPreview.value
  if (!parsed) {
    uiStore.pushToast({ tone: 'error', title: '导入内容无效', body: importError.value || '请检查 JSON 格式' })
    return
  }

  const total =
    parsed.counts.chapters +
    parsed.counts.characters +
    parsed.counts.worldEntries +
    parsed.counts.events

  if (total === 0) {
    uiStore.pushToast({ tone: 'warning', title: '没有识别到可导入的数据' })
    return
  }

  try {
    importing.value = true
    const result = await novelStore.importProjectData(route.params.id as string, {
      clearExisting: clearExistingBeforeImport.value,
      ...parsed.payload,
    })
    uiStore.pushToast({
      tone: 'success',
      title: '导入完成',
      body: `章节 ${result.imported.chapters}，角色 ${result.imported.characters}，世界书 ${result.imported.worldEntries}，事件 ${result.imported.events}`,
    })
  } catch (error) {
    uiStore.pushToast({ tone: 'error', title: '导入失败', body: error instanceof Error ? error.message : '请重试' })
  } finally {
    importing.value = false
  }
}

async function removeNovel() {
  const novel = novelStore.currentNovel
  if (!novel || deleteConfirmText.value !== novel.title) return
  if (!window.confirm(`确定永久删除《${novel.title}》吗？此操作不可恢复。`)) {
    return
  }

  try {
    deleting.value = true
    await novelStore.deleteNovel(novel.id)
    uiStore.pushToast({ tone: 'success', title: '小说项目已删除' })
    await router.push('/novels')
  } catch (error) {
    uiStore.pushToast({ tone: 'error', title: '删除失败', body: error instanceof Error ? error.message : '请重试' })
  } finally {
    deleting.value = false
  }
}
</script>
