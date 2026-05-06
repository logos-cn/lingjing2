<template>
  <div class="workspace workspace--write">
    <aside class="workspace-panel workspace-panel--rail chapter-rail">
      <div class="chapter-rail__header">
        <div class="chapter-rail__headline">
          <div>
            <h3 class="panel__title chapter-rail__title">章节导航</h3>
            <p class="panel__subtitle">切换显示顺序不影响真实章节排列，拖动顺序仍以章节先后为准。</p>
          </div>
          <StatusBadge
            v-if="novelStore.currentNovel"
            :label="novelStatusLabel(novelStore.currentNovel.status)"
            :tone="novelStatusTone(novelStore.currentNovel.status)"
          />
        </div>

        <div class="chapter-rail__toolbar">
          <span class="chapter-rail__count">共 {{ chapterStore.chapters.length }} 章</span>
          <div class="chapter-order-toggle" role="group" aria-label="章节显示顺序">
            <button
              class="btn btn-ghost btn-sm"
              :class="{ 'is-active': chapterSortDirection === 'asc' }"
              type="button"
              @click="chapterSortDirection = 'asc'"
            >
              正序
            </button>
            <button
              class="btn btn-ghost btn-sm"
              :class="{ 'is-active': chapterSortDirection === 'desc' }"
              type="button"
              @click="chapterSortDirection = 'desc'"
            >
              倒序
            </button>
          </div>
        </div>
      </div>

      <div v-if="displayedChapters.length > 0" class="workspace-list workspace-list--scroll chapter-rail__list">
        <div
          v-for="chapter in displayedChapters"
          :key="chapter.id"
          class="chapter-nav-card"
          :class="{ 'is-active': chapterStore.activeChapter?.id === chapter.id }"
        >
          <div class="chapter-nav-card__body" @click="selectChapter(chapter.id)">
            <div class="chapter-nav-card__eyebrow">
              <span class="chapter-nav-card__index">第 {{ chapter.orderIndex }} 章</span>
              <span v-if="chapterStore.activeChapter?.id === chapter.id" class="chapter-nav-card__current">当前</span>
            </div>
            <strong class="chapter-nav-card__title">{{ chapter.title }}</strong>
            <p class="chapter-nav-card__meta">{{ chapter.wordCount }} 字 · {{ chapterStatusLabel(chapter.status) }}</p>
          </div>

          <div class="chapter-nav-card__actions">
            <button
              class="btn btn-ghost btn-sm"
              type="button"
              :disabled="!canMoveChapter(chapter.id, -1)"
              @click.stop="moveChapterById(chapter.id, -1)"
            >
              前移
            </button>
            <button
              class="btn btn-ghost btn-sm"
              type="button"
              :disabled="!canMoveChapter(chapter.id, 1)"
              @click.stop="moveChapterById(chapter.id, 1)"
            >
              后移
            </button>
            <button class="btn btn-danger btn-sm" type="button" @click.stop="removeChapter(chapter.id, chapter.title)">删除</button>
          </div>
        </div>
      </div>

      <div v-else class="workspace-empty chapter-rail__empty">当前还没有章节，先创建一个章节再开始写作。</div>

      <div class="workspace-panel__footer chapter-rail__footer">
        <label class="chapter-rail__label" for="new-chapter-title">新建章节</label>
        <input id="new-chapter-title" v-model="newChapterTitle" class="input" placeholder="例如：第十二章 雨夜回航" />
        <button class="btn btn-primary chapter-rail__create" type="button" @click="createNewChapter">新增章节</button>
      </div>
    </aside>

    <section class="workspace-center">
      <SectionCard :title="chapterStore.activeChapter?.title || '写作工作台'" :subtitle="novelStore.currentNovel?.title || ''">
        <template #header>
          <div class="write-header-actions">
            <button class="btn btn-primary btn-sm" :disabled="!chapterStore.activeChapter || aiBusy" @click="runAi('generate-chapter')">生成本章</button>
            <button class="btn btn-secondary btn-sm" :disabled="!chapterStore.activeChapter || aiBusy" @click="runAi('continue-writing')">续写</button>
            <button class="btn btn-ghost btn-sm" :disabled="!chapterStore.activeChapter || aiBusy" @click="runAi('rewrite-selection')">重写选区</button>
            <button class="btn btn-ghost btn-sm" :disabled="!chapterStore.activeChapter || aiBusy" @click="runAi('expand-selection')">扩写选区</button>
            <button class="btn btn-ghost btn-sm" :disabled="!chapterStore.activeChapter || aiBusy" @click="runAi('polish-selection')">润色选区</button>
            <span class="write-header-sep"></span>
            <a
              v-if="novelStore.currentNovel"
              class="btn btn-ghost btn-sm"
              :href="exportDocxUrl"
              download
            >导出 DOCX</a>
          </div>
        </template>

        <div v-if="chapterStore.activeChapter" class="split-card">
          <div v-if="showBlankEditorGuidance" class="workspace-callout">
            <strong>当前章节还是空白稿</strong>
            <p>可以直接在这里开始写，也可以点击上方“生成本章”先起一版草稿。</p>
            <p v-if="editorStore.plotDirective.trim()">当前剧情指导：{{ editorStore.plotDirective }}</p>
          </div>
          <div v-if="selectionState.text" class="selection-toolbar">
            <span class="mono">选中 {{ selectionState.text.length }} 字</span>
            <button class="btn btn-secondary btn-sm" :disabled="aiBusy" @click="runAi('rewrite-selection')">重写</button>
            <button class="btn btn-ghost btn-sm" :disabled="aiBusy" @click="runAi('expand-selection')">扩写</button>
            <button class="btn btn-ghost btn-sm" :disabled="aiBusy" @click="runAi('polish-selection')">润色</button>
          </div>
          <RichTextEditor
            ref="editorRef"
            :model-value="editorStore.content"
            placeholder="在此撰写章节正文……"
            @update:model-value="editorStore.setContent"
            @request-save="saveChapter('manual_save')"
            @selection-change="updateSelection"
          />
          <div v-if="editorStore.streaming" class="streaming-indicator">
            <span class="ai-cursor">|</span>
            <span style="color: var(--text-secondary); font-size: 13px">AI 正在生成中…</span>
          </div>

          <div v-if="aiDraft.visible" class="field-grid">
            <div class="page-grid columns-2">
              <div class="field">
                <label>原选区</label>
                <pre class="code-block">{{ aiDraft.originalText }}</pre>
              </div>
              <div class="field">
                <label>AI 建议稿</label>
                <pre class="code-block">{{ aiDraft.proposedText }}<span v-if="aiBusy" class="ai-cursor">|</span></pre>
              </div>
            </div>
            <div style="display: flex; gap: 8px; flex-wrap: wrap">
              <button class="btn btn-primary" @click="acceptAiDraft">接受改写</button>
              <button class="btn btn-secondary" @click="discardAiDraft">放弃改写</button>
            </div>
          </div>

          <div class="field">
            <label>剧情指导</label>
            <textarea
              :value="editorStore.plotDirective"
              class="textarea"
              style="min-height: 140px"
              placeholder="输入这一章的剧情目标、冲突节点、人物动机和目标字数。"
              @input="editorStore.setPlotDirective(($event.target as HTMLTextAreaElement).value)"
            ></textarea>
          </div>

          <div class="write-footer">
            <div class="write-footer__status">
              {{ editorStore.saving ? '保存中…' : editorStore.dirty ? '有未保存修改' : '已保存' }}
            </div>
            <div class="write-footer__actions">
              <button class="btn btn-ghost" type="button" @click="normalizeTypography">中文排版整理</button>
              <button class="btn btn-primary" :disabled="aiBusy" @click="saveChapter('manual_save')">立即保存</button>
            </div>
          </div>
        </div>
        <div v-else class="workspace-empty" style="padding: 6px 0">
          当前项目没有可编辑章节。你可以在左侧新建章节，或者到项目设置页调整项目状态。
        </div>
      </SectionCard>
    </section>
  </div>

  <Teleport to="body">
    <div class="chapter-assistant-shell">
      <transition name="assistant-float">
        <div v-if="assistantOpen" class="chapter-assistant-panel">
          <div class="chapter-assistant-panel__header">
            <div>
              <strong>AI 助手</strong>
              <p>{{ assistantHeaderText }}</p>
            </div>
            <div class="chapter-assistant-panel__top-actions">
              <button class="btn btn-ghost btn-sm" type="button" :disabled="aiBusy" @click="clearAssistantConversation">清空</button>
              <button class="btn btn-ghost btn-sm" type="button" @click="assistantOpen = false">关闭</button>
            </div>
          </div>

          <!-- 上下文模式切换 -->
          <div class="chapter-assistant-panel__mode-bar">
            <button
              class="btn btn-ghost btn-sm"
              :class="{ 'is-active': chatContextMode === 'current' }"
              :disabled="aiBusy"
              @click="chatContextMode = 'current'"
            >📖 当前章节</button>
            <button
              class="btn btn-ghost btn-sm"
              :class="{ 'is-active': chatContextMode === 'full' }"
              :disabled="aiBusy"
              @click="chatContextMode = 'full'"
            >📚 全书</button>
            <button
              class="btn btn-ghost btn-sm"
              :class="{ 'is-active': chatContextMode === 'range' }"
              :disabled="aiBusy"
              @click="chatContextMode = 'range'"
            >🔖 指定范围</button>
          </div>

          <div v-if="chatContextMode === 'range'" class="chapter-assistant-panel__range">
            第
            <input
              v-model.number="chatRangeFrom"
              class="input range-input"
              type="number"
              min="1"
              :max="chapterList.length"
              :disabled="aiBusy"
            />
            章 — 第
            <input
              v-model.number="chatRangeTo"
              class="input range-input"
              type="number"
              min="1"
              :max="chapterList.length"
              :disabled="aiBusy"
            />
            章
          </div>

          <div class="chapter-assistant-panel__status" :class="{ 'is-busy': aiBusy }">
            {{ statusText }}
          </div>

          <pre class="code-block chapter-assistant-panel__response">{{ chatResponse || '在这里输入问题后，助手会结合当前章节正文与剧情指导给出建议。' }}</pre>

          <form class="chapter-assistant-panel__form" @submit.prevent="runChatAssist">
            <textarea
              v-model="chatPrompt"
              class="textarea"
              :disabled="aiBusy"
              placeholder="例如：这一章结尾如何自然引出下一章冲突？"
            ></textarea>
            <button class="btn btn-primary chapter-assistant-panel__submit" :disabled="!chapterStore.activeChapter || aiBusy || !chatPrompt.trim()">
              {{ aiBusy ? '发送中…' : '发送给助手' }}
            </button>
          </form>
        </div>
      </transition>

      <button class="chapter-assistant-fab" type="button" :aria-expanded="assistantOpen" @click="assistantOpen = !assistantOpen">
        {{ assistantOpen ? '收起助手' : 'AI 助手' }}
      </button>
    </div>
  </Teleport>
</template>

<script setup lang="ts">
import { Teleport, computed, onBeforeUnmount, onMounted, reactive, ref, watch } from 'vue'
import { useRoute } from 'vue-router'

import { postSse } from '../composables/useSsePost'
import RichTextEditor from '../components/RichTextEditor.vue'
import SectionCard from '../components/SectionCard.vue'
import StatusBadge from '../components/StatusBadge.vue'
import { useBackgroundAiStore } from '../stores/background-ai'
import { useChapterStore } from '../stores/chapter'
import { useEditorStore } from '../stores/editor'
import { useNovelStore } from '../stores/novel'
import { usePresetStore } from '../stores/preset'
import { useUiStore } from '../stores/ui'
import type { AiStreamDonePayload, AiUsage, Chapter, HelperDiagnostic, Novel } from '../types/models'
import { sanitizeGeneratedOutput } from '../utils/generated-output'
import { TavernHelperBrowserRuntime } from '../utils/tavern-helper-runtime'
import { getExportDocxUrl } from '../api/novels'

const route = useRoute()
const novelStore = useNovelStore()
const chapterStore = useChapterStore()
const editorStore = useEditorStore()
const backgroundAiStore = useBackgroundAiStore()
const presetStore = usePresetStore()
const uiStore = useUiStore()

const editorRef = ref<InstanceType<typeof RichTextEditor> | null>(null)
const helperRuntime = ref<TavernHelperBrowserRuntime | null>(null)
const newChapterTitle = ref('')

const exportDocxUrl = computed(() =>
  novelStore.currentNovel ? getExportDocxUrl(novelStore.currentNovel.id) : '#',
)
const chapterSortDirection = ref<'asc' | 'desc'>('asc')
const assistantOpen = ref(false)
const chatPrompt = ref('')
const chatResponse = ref('')
const chatContextMode = ref<'current' | 'full' | 'range'>('current')
const chatRangeFrom = ref(1)
const chatRangeTo = ref(1)
const aiBusy = ref(false)
const selectionState = reactive({
  from: 0,
  to: 0,
  text: '',
})
const aiDraft = reactive({
  action: '' as '' | 'rewrite-selection' | 'expand-selection' | 'polish-selection',
  from: 0,
  to: 0,
  originalText: '',
  proposedText: '',
  visible: false,
})
let autosaveTimer: ReturnType<typeof setTimeout> | null = null
const helperNoticeCache = new Set<string>()

type HelperRuntimeDiagnosticsCarrier = {
  consumeDiagnostics: () => HelperDiagnostic[]
}

function stripHtmlToText(value: string) {
  return value
    .replace(/<br\s*\/?>/gi, '\n')
    .replace(/<\/p>/gi, '\n')
    .replace(/<[^>]+>/g, '')
    .replace(/&nbsp;/g, ' ')
    .trim()
}

const showBlankEditorGuidance = computed(
  () => Boolean(chapterStore.activeChapter) && !editorStore.streaming && !stripHtmlToText(editorStore.content),
)
const displayedChapters = computed(() =>
  chapterSortDirection.value === 'asc' ? chapterStore.chapters : [...chapterStore.chapters].reverse(),
)

const chapterList = computed(() => chapterStore.chapters)

const assistantHeaderText = computed(() => {
  if (chatContextMode.value === 'full') {
    return novelStore.currentNovel ? `对《${novelStore.currentNovel.title}》全书提问，或者要创作建议。` : '先打开一部小说。'
  }
  if (chatContextMode.value === 'range') {
    return `对第 ${chatRangeFrom.value} — ${chatRangeTo.value} 章提问。`
  }
  return chapterStore.activeChapter
    ? `围绕《${chapterStore.activeChapter.title}》提问、要续写思路，或者让助手帮你梳理当前段落。`
    : '先在左侧选择章节，再向助手提问。'
})

const statusText = computed(() => {
  if (aiBusy.value) return '助手正在思考中…'
  if (chatContextMode.value === 'full' && novelStore.currentNovel) return '助手已就绪，可讨论全书。'
  if (chatContextMode.value === 'range') return `助手已就绪，关注第 ${chatRangeFrom.value} — ${chatRangeTo.value} 章。`
  return chapterStore.activeChapter ? '助手已就绪。' : '未选择章节。'
})

async function loadWorkspace() {
  const novelId = route.params.id as string
  await novelStore.fetchNovel(novelId)
  await Promise.all([syncActivePreset(), chapterStore.fetchChapters(novelId)])

  if (chapterStore.chapters.length > 0) {
    await selectChapter(chapterStore.chapters[0].id)
  }
}

function resetHelperRuntime() {
  helperRuntime.value?.destroy()
  helperRuntime.value = null
}

async function syncActivePreset() {
  await presetStore.fetchAll()
  const activePresetId = novelStore.currentNovel?.presetId ?? presetStore.presets.find((item) => item.isDefault)?.id ?? ''

  if (!activePresetId) {
    presetStore.currentPreset = null
    resetHelperRuntime()
    return null
  }

  const preset =
    presetStore.currentPreset?.id === activePresetId ? presetStore.currentPreset : await presetStore.fetchOne(activePresetId)
  resetHelperRuntime()
  helperRuntime.value = preset ? new TavernHelperBrowserRuntime(preset) : null
  return preset
}

function helperDiagnosticTone(diagnostics: HelperDiagnostic[]) {
  if (diagnostics.some((item) => (item.level ?? 'error') === 'error')) {
    return 'error' as const
  }
  if (diagnostics.some((item) => item.level === 'warning')) {
    return 'warning' as const
  }
  return 'info' as const
}

function formatHelperDiagnostics(diagnostics: HelperDiagnostic[]) {
  return diagnostics.map((item) => `【${item.scriptName}】${item.error}`).join('\n')
}

function reportHelperDiagnostics(taskId: string, diagnostics: HelperDiagnostic[], sourceLabel: '前端' | '后端') {
  const uniqueDiagnostics = diagnostics.filter((item) => {
    const cacheKey = `${taskId}:${sourceLabel}:${item.scriptId}:${item.error}`
    if (helperNoticeCache.has(cacheKey)) {
      return false
    }

    helperNoticeCache.add(cacheKey)
    return true
  })

  if (uniqueDiagnostics.length === 0) {
    return
  }

  const content = formatHelperDiagnostics(uniqueDiagnostics)
  backgroundAiStore.appendLocalTaskStatus(taskId, `${sourceLabel}酒馆助手诊断`, content)

  const tone = helperDiagnosticTone(uniqueDiagnostics)
  const title =
    tone === 'error'
      ? `${sourceLabel}酒馆助手执行失败`
      : tone === 'warning'
        ? `${sourceLabel}酒馆助手已部分处理`
        : `${sourceLabel}酒馆助手已启用兼容模式`

  uiStore.pushToast({
    tone,
    title,
    body: content.split('\n').slice(0, 2).join('；').slice(0, 220),
  })
}

function consumeHelperDiagnostics(runtime: HelperRuntimeDiagnosticsCarrier | null | undefined, taskId: string) {
  const diagnostics = runtime?.consumeDiagnostics() ?? []
  reportHelperDiagnostics(taskId, diagnostics, '前端')
}

function formatInteger(value: number) {
  return new Intl.NumberFormat('zh-CN').format(value)
}

function formatAiUsageStatus(usage: AiUsage) {
  const lines = [
    `模型: ${usage.model}`,
    `输入: ${formatInteger(usage.inputTokens)} tok | 输出: ${formatInteger(usage.outputTokens)} tok | 总计: ${formatInteger(usage.totalTokens)} tok`,
  ]

  if (usage.cacheHitTokens != null || usage.cacheMissTokens != null) {
    const hit = usage.cacheHitTokens ?? 0
    const miss = usage.cacheMissTokens ?? 0
    const base = hit + miss
    const rate = base > 0 ? ` | 命中率: ${((hit / base) * 100).toFixed(1)}%` : ''
    lines.push(`缓存命中: ${formatInteger(hit)} tok | 未命中: ${formatInteger(miss)} tok${rate}`)
  }

  lines.push(`耗时: ${formatInteger(usage.durationMs)} ms | Key 来源: ${usage.apiKeySource}`)
  return lines.join('\n')
}

function reportAiUsage(taskId: string, usage: AiUsage | undefined) {
  if (!usage) {
    return
  }

  backgroundAiStore.appendLocalTaskStatus(taskId, '模型用量', formatAiUsageStatus(usage))
}

function handleBeforeUnload(event: BeforeUnloadEvent) {
  if (editorStore.dirty) {
    event.preventDefault()
  }
}

onMounted(() => {
  void loadWorkspace()
  window.addEventListener('beforeunload', handleBeforeUnload)
})

watch(
  () => chapterStore.activeChapter,
  async (chapter) => {
    clearAiDraft()
    clearAssistantConversation()
    if (!chapter) {
      editorStore.loadChapter('', '')
      return
    }
    editorStore.loadChapter(chapter.content, chapter.plotDirective)
  },
  { immediate: true },
)

watch(
  () => novelStore.currentNovel?.presetId,
  (presetId, previousPresetId) => {
    if (presetId === previousPresetId || novelStore.currentNovel == null) {
      return
    }

    void syncActivePreset().catch(() => null)
  },
)

watch(
  () => [editorStore.content, editorStore.plotDirective, chapterStore.activeChapter?.id, editorStore.streaming] as const,
  () => {
    if (!chapterStore.activeChapter || !editorStore.dirty || editorStore.streaming) {
      return
    }

    if (autosaveTimer) clearTimeout(autosaveTimer)
    autosaveTimer = setTimeout(() => {
      void saveChapter('auto_save')
    }, 1200)
  },
)

async function selectChapter(chapterId: string) {
  await chapterStore.selectChapter(route.params.id as string, chapterId)
}

async function saveChapter(triggerType: 'manual_save' | 'auto_save') {
  if (!chapterStore.activeChapter) return
  try {
    editorStore.startSaving()
    await chapterStore.saveChapter(route.params.id as string, chapterStore.activeChapter.id, {
      content: editorStore.content,
      plotDirective: editorStore.plotDirective,
      triggerType,
    })
    editorStore.markSaved()
    if (triggerType === 'manual_save') {
      uiStore.pushToast({ tone: 'success', title: '章节已保存' })
    }
  } catch (error) {
    editorStore.saving = false
    uiStore.pushToast({ tone: 'error', title: '保存失败', body: error instanceof Error ? error.message : '请重试' })
  }
}

async function createNewChapter() {
  if (!newChapterTitle.value.trim()) return
  if (editorStore.streaming) {
    uiStore.pushToast({ tone: 'warning', title: '请先等待当前生成完成' })
    return
  }
  try {
    if (chapterStore.activeChapter && editorStore.dirty) {
      await saveChapter('manual_save')
    }
    await chapterStore.createChapter(route.params.id as string, { title: newChapterTitle.value.trim() })
    newChapterTitle.value = ''
    uiStore.pushToast({ tone: 'success', title: '章节已创建' })
  } catch (error) {
    uiStore.pushToast({ tone: 'error', title: '创建章节失败', body: error instanceof Error ? error.message : '请重试' })
  }
}

function updateSelection(payload: { from: number; to: number; text: string }) {
  selectionState.from = payload.from
  selectionState.to = payload.to
  selectionState.text = payload.text
}

function clearAiDraft() {
  aiDraft.action = ''
  aiDraft.from = 0
  aiDraft.to = 0
  aiDraft.originalText = ''
  aiDraft.proposedText = ''
  aiDraft.visible = false
}

function clearAssistantConversation() {
  chatPrompt.value = ''
  chatResponse.value = ''
}

function canMoveChapter(chapterId: string, direction: -1 | 1) {
  const index = chapterStore.chapters.findIndex((item) => item.id === chapterId)
  if (index < 0) {
    return false
  }

  const targetIndex = index + direction
  return targetIndex >= 0 && targetIndex < chapterStore.chapters.length
}

async function moveChapterById(chapterId: string, direction: -1 | 1) {
  const currentIndex = chapterStore.chapters.findIndex((item) => item.id === chapterId)
  const targetIndex = currentIndex + direction
  if (currentIndex < 0 || targetIndex < 0 || targetIndex >= chapterStore.chapters.length) return

  const ordered = [...chapterStore.chapters]
  const [chapter] = ordered.splice(currentIndex, 1)
  ordered.splice(targetIndex, 0, chapter)

  try {
    await chapterStore.reorder(
      route.params.id as string,
      ordered.map((item) => item.id),
    )
    uiStore.pushToast({ tone: 'success', title: direction < 0 ? '章节已前移' : '章节已后移' })
  } catch (error) {
    uiStore.pushToast({ tone: 'error', title: '章节排序失败', body: error instanceof Error ? error.message : '请重试' })
  }
}

async function removeChapter(chapterId: string, title: string) {
  const currentActive = chapterStore.activeChapter?.id === chapterId
  const dirtyWarning = currentActive && editorStore.dirty ? '当前章节还有未保存修改，' : ''
  if (!window.confirm(`${dirtyWarning}确定删除章节《${title}》吗？此操作不可恢复。`)) {
    return
  }

  try {
    await chapterStore.deleteChapter(route.params.id as string, chapterId)
    if (!chapterStore.activeChapter) {
      editorStore.loadChapter('', '')
      chapterStore.history = []
    }
    uiStore.pushToast({ tone: 'success', title: '章节已删除' })
  } catch (error) {
    uiStore.pushToast({ tone: 'error', title: '删除章节失败', body: error instanceof Error ? error.message : '请重试' })
  }
}

async function runAi(action: 'generate-chapter' | 'continue-writing' | 'rewrite-selection' | 'expand-selection' | 'polish-selection') {
  if (!chapterStore.activeChapter) return

  const chapterId = chapterStore.activeChapter.id
  const novelId = route.params.id as string
  const selection = selectionState.text || editorRef.value?.getSelectedText() || ''
  const currentPlainContent = editorRef.value?.getPlainText() ?? ''
  const isSelectionAction = action.includes('selection')

  if (isSelectionAction && !selection.trim()) {
    uiStore.pushToast({ tone: 'warning', title: '请先选择要处理的文本' })
    return
  }

  aiBusy.value = true
  if (isSelectionAction) {
    aiDraft.action = action as 'rewrite-selection' | 'expand-selection' | 'polish-selection'
    aiDraft.from = selectionState.from
    aiDraft.to = selectionState.to
    aiDraft.originalText = selection
    aiDraft.proposedText = ''
    aiDraft.visible = false
  }

  if (action === 'generate-chapter') {
    editorStore.startStreaming('')
    editorRef.value?.setPlainText('')
  } else if (action === 'continue-writing') {
    editorStore.startStreaming(editorStore.content)
  }

  let streamedSelection = ''
  let streamedGeneratedText = ''
  const taskId = backgroundAiStore.startLocalTask({
    kind: action,
    novelId,
    novelTitle: novelStore.currentNovel?.title ?? '',
    chapterId,
    chapterTitle: chapterStore.activeChapter.title,
  })
  backgroundAiStore.setPanelOpen(true)

  if (!helperRuntime.value) {
    await syncActivePreset().catch(() => null)
  }
  const activeHelperRuntime = helperRuntime.value
  await activeHelperRuntime?.startGeneration({
    action,
    novelTitle: novelStore.currentNovel?.title ?? '',
    novelDescription: novelStore.currentNovel?.description ?? '',
    chapterTitle: chapterStore.activeChapter.title,
    plotDirective: editorStore.plotDirective,
  })

  try {
    consumeHelperDiagnostics(activeHelperRuntime, taskId)

    await postSse<
      { mode?: 'append' | 'replace'; text: string; reasoning?: string },
      AiStreamDonePayload,
      { message: string }
    >(
      `/api/novels/${novelId}/chapters/${chapterId}/${action}`,
      {
        selection,
        currentContent: currentPlainContent,
        currentContentHtml: editorStore.content,
        previewOnly: isSelectionAction,
      },
      {
        async onToken(payload) {
          const mode = payload.mode ?? 'append'

          if (action === 'generate-chapter' || action === 'continue-writing') {
            streamedGeneratedText = mode === 'replace' ? payload.text : `${streamedGeneratedText}${payload.text}`
          } else {
            streamedSelection = mode === 'replace' ? payload.text : `${streamedSelection}${payload.text}`
          }

          const runtimeState = await activeHelperRuntime?.applyToken({
            text: payload.text,
            reasoning: payload.reasoning,
            mode,
          })
          consumeHelperDiagnostics(activeHelperRuntime, taskId)
          const nextVisibleText = runtimeState?.visibleText ?? (action === 'generate-chapter' || action === 'continue-writing' ? streamedGeneratedText : streamedSelection)
          const nextReasoning = runtimeState?.reasoningText ?? payload.reasoning

          backgroundAiStore.appendLocalTaskPreview(taskId, nextVisibleText, nextReasoning, 'replace')

          if (action === 'generate-chapter' || action === 'continue-writing') {
            streamedGeneratedText = nextVisibleText
            if (action === 'generate-chapter') {
              editorRef.value?.setPlainText(streamedGeneratedText)
            } else {
              editorRef.value?.setPlainText(`${currentPlainContent}${streamedGeneratedText}`)
            }
            const nextHtml = editorRef.value?.getHtml() ?? editorStore.content
            editorStore.setContent(nextHtml)
          } else {
            streamedSelection = nextVisibleText
          }
        },
        async onDone(payload) {
          const finalRuntimeState = await activeHelperRuntime?.finishGeneration()
          consumeHelperDiagnostics(activeHelperRuntime, taskId)
          reportHelperDiagnostics(taskId, payload.helperDiagnostics ?? [], '后端')
          reportAiUsage(taskId, payload.usage)
          const finalVisibleText = sanitizeGeneratedOutput(
            finalRuntimeState?.visibleText ?? (isSelectionAction ? streamedSelection : streamedGeneratedText),
          )
          if (finalVisibleText) {
            backgroundAiStore.appendLocalTaskPreview(taskId, finalVisibleText, undefined, 'replace')
          }
          editorStore.stopStreaming()
          aiBusy.value = false
          if (isSelectionAction) {
            const nextSelectionText = finalVisibleText
            aiDraft.proposedText = nextSelectionText
            aiDraft.visible = Boolean(nextSelectionText)
            backgroundAiStore.completeLocalTask(
              taskId,
              nextSelectionText ? '改写预览已经生成，你可以决定接受还是放弃。' : '这次改写没有返回可用内容。',
            )
            if (nextSelectionText) {
              uiStore.pushToast({ tone: 'success', title: 'AI 改写预览已生成，可选择接受或放弃' })
            }
            return
          }

          streamedGeneratedText = finalVisibleText

          await selectChapter(chapterId)
          await backgroundAiStore.fetch()
          backgroundAiStore.completeLocalTask(
            taskId,
            action === 'generate-chapter' || action === 'continue-writing'
              ? '正文已经生成完成，系统已经刷新章节内容，并继续整理相关资料。'
              : 'AI 处理已经完成。',
          )
          if (action !== 'generate-chapter' && action !== 'continue-writing' && streamedSelection) {
            uiStore.pushToast({ tone: 'success', title: 'AI 改写完成，已从后端刷新章节内容' })
          }
        },
        onError(payload) {
          editorStore.stopStreaming()
          aiBusy.value = false
          if (isSelectionAction) {
            clearAiDraft()
          } else {
            selectChapter(chapterId).catch(() => {})
          }
          backgroundAiStore.failLocalTask(taskId, payload.message)
          uiStore.pushToast({ tone: 'error', title: 'AI 调用失败', body: payload.message })
        },
      },
    )
  } catch (error) {
    editorStore.stopStreaming()
    aiBusy.value = false
    if (isSelectionAction) {
      clearAiDraft()
    } else {
      selectChapter(chapterId).catch(() => {})
    }
    backgroundAiStore.failLocalTask(taskId, error instanceof Error ? error.message : '请重试')
    uiStore.pushToast({ tone: 'error', title: 'AI 调用失败', body: error instanceof Error ? error.message : '请重试' })
  }
}

async function runChatAssist() {
  assistantOpen.value = true
  const mode = chatContextMode.value

  // Validate context mode
  if (mode === 'current' && !chapterStore.activeChapter) {
    uiStore.pushToast({ tone: 'warning', title: '请先选择一个章节' })
    return
  }
  if (mode === 'range' && (chatRangeFrom.value < 1 || chatRangeTo.value < chatRangeFrom.value)) {
    uiStore.pushToast({ tone: 'warning', title: '请设置有效的章节范围' })
    return
  }
  if (!chatPrompt.value.trim()) return

  chatResponse.value = ''
  aiBusy.value = true

  const chapterTitle = mode === 'full'
    ? `《${novelStore.currentNovel?.title ?? ''}》全书`
    : mode === 'range'
      ? `第 ${chatRangeFrom.value} — ${chatRangeTo.value} 章`
      : chapterStore.activeChapter?.title ?? ''

  const taskId = backgroundAiStore.startLocalTask({
    kind: 'chat-assist',
    novelId: route.params.id as string,
    novelTitle: novelStore.currentNovel?.title ?? '',
    chapterId: mode === 'current' ? (chapterStore.activeChapter?.id ?? '') : '',
    chapterTitle,
  })
  backgroundAiStore.setPanelOpen(true)

  // Don't load preset for pure chat
  const activeHelperRuntime = helperRuntime.value
  if (activeHelperRuntime) {
    await activeHelperRuntime.startGeneration({
      action: 'chat-assist',
      novelTitle: novelStore.currentNovel?.title ?? '',
      novelDescription: novelStore.currentNovel?.description ?? '',
      chapterTitle,
      plotDirective: '',
    })
  }

  const endpoint = mode === 'current'
    ? `/api/novels/${route.params.id as string}/chapters/${chapterStore.activeChapter?.id ?? ''}/chat-assist`
    : `/api/novels/${route.params.id as string}/chat-assist`

  try {
    consumeHelperDiagnostics(activeHelperRuntime, taskId)

    await postSse<
      { mode?: 'append' | 'replace'; text: string },
      AiStreamDonePayload,
      { message: string }
    >(
      endpoint,
      {
        userMessage: chatPrompt.value,
        currentContent: editorRef.value?.getPlainText() ?? '',
        currentContentHtml: editorStore.content,
        contextMode: mode,
        chapterRange: mode === 'range'
          ? { from: chatRangeFrom.value, to: chatRangeTo.value }
          : undefined,
      },
      {
        async onToken(payload) {
          const nextMode = payload.mode ?? 'append'
          chatResponse.value = nextMode === 'replace' ? payload.text : `${chatResponse.value}${payload.text}`
          const runtimeState = await activeHelperRuntime?.applyToken({
            text: payload.text,
            mode: nextMode,
          })
          consumeHelperDiagnostics(activeHelperRuntime, taskId)
          if (runtimeState?.visibleText) {
            chatResponse.value = runtimeState.visibleText
          }
          backgroundAiStore.appendLocalTaskPreview(taskId, runtimeState?.visibleText ?? chatResponse.value, runtimeState?.reasoningText, 'replace')
        },
        async onDone(payload) {
          const finalRuntimeState = await activeHelperRuntime?.finishGeneration()
          consumeHelperDiagnostics(activeHelperRuntime, taskId)
          reportHelperDiagnostics(taskId, payload.helperDiagnostics ?? [], '后端')
          reportAiUsage(taskId, payload.usage)
          const finalVisibleText = sanitizeGeneratedOutput(finalRuntimeState?.visibleText ?? chatResponse.value)
          if (finalVisibleText) {
            chatResponse.value = finalVisibleText
            backgroundAiStore.appendLocalTaskPreview(taskId, finalVisibleText, undefined, 'replace')
          }
          aiBusy.value = false
          backgroundAiStore.completeLocalTask(taskId, 'AI 助手已经回复完成。')
        },
        onError(payload) {
          aiBusy.value = false
          backgroundAiStore.failLocalTask(taskId, payload.message)
          uiStore.pushToast({ tone: 'error', title: '助手调用失败', body: payload.message })
        },
      },
    )
  } catch (error) {
    aiBusy.value = false
    backgroundAiStore.failLocalTask(taskId, error instanceof Error ? error.message : '请重试')
    uiStore.pushToast({ tone: 'error', title: '助手调用失败', body: error instanceof Error ? error.message : '请重试' })
  }
}

function acceptAiDraft() {
  if (!aiDraft.visible || !aiDraft.proposedText.trim()) {
    return
  }

  editorRef.value?.replaceSelectionRange(aiDraft.from, aiDraft.to, aiDraft.proposedText)
  clearAiDraft()
  uiStore.pushToast({ tone: 'success', title: '已接受 AI 改写，记得保存章节' })
}

function discardAiDraft() {
  clearAiDraft()
  uiStore.pushToast({ tone: 'info', title: '已放弃这次 AI 改写预览' })
}

function normalizeTypography() {
  editorRef.value?.normalizeChineseTypography()
  uiStore.pushToast({ tone: 'success', title: '已执行中文排版整理' })
}

function chapterStatusLabel(status: Chapter['status']) {
  if (status === 'outline') return '大纲'
  if (status === 'generating') return '生成中'
  if (status === 'polished') return '已润色'
  if (status === 'final') return '终稿'
  return '草稿'
}

function novelStatusLabel(status: Novel['status']) {
  if (status === 'completed') return '已完结'
  if (status === 'archived') return '已归档'
  return '创作中'
}

function novelStatusTone(status: Novel['status']) {
  if (status === 'completed') return 'info'
  if (status === 'archived') return 'warning'
  return 'success'
}

onBeforeUnmount(() => {
  if (autosaveTimer) clearTimeout(autosaveTimer)
  resetHelperRuntime()
  window.removeEventListener('beforeunload', handleBeforeUnload)
})
</script>
