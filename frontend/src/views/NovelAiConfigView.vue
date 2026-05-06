<template>
  <div class="page-grid">
    <SectionCard title="AI 设定" subtitle="以酒馆预设为中心管理当前作品的写作工作流，并把灵境的世界书、角色卡、事件库接进预设链路。">
      <template #header>
        <div class="panel-toolbar__actions">
          <RouterLink class="btn btn-secondary btn-sm" :to="`/novels/${route.params.id}/settings`">项目设置</RouterLink>
          <RouterLink class="btn btn-ghost btn-sm" :to="`/novels/${route.params.id}/write`">返回写作台</RouterLink>
        </div>
      </template>

      <div class="field-grid">
        <div class="field">
          <label>当前作品使用的预设</label>
          <select v-model="selectedPresetId" class="select">
            <option value="">跟随默认预设</option>
            <option v-for="preset in presetStore.presets" :key="preset.id" :value="preset.id">
              {{ preset.name }}
            </option>
          </select>
        </div>

        <div class="field">
          <label>当前生效说明</label>
          <div class="panel-note" style="min-height: 52px">
            <strong>{{ currentPreset?.name || '暂无可用预设' }}</strong>
            <p>{{ currentPreset?.description || '当前项目还没有加载到可用的写作预设。' }}</p>
          </div>
        </div>
      </div>

      <div style="display: flex; gap: 8px; flex-wrap: wrap">
        <button class="btn btn-primary" type="button" :disabled="savingBinding" @click="savePresetBinding">
          {{ savingBinding ? '保存中…' : '保存当前作品预设' }}
        </button>
        <button class="btn btn-secondary" type="button" @click="triggerImport">从文件导入酒馆预设并启用</button>
        <button class="btn btn-ghost" type="button" :disabled="!currentPreset" @click="exportCurrentPreset">导出当前预设</button>
        <button class="btn btn-ghost" type="button" :disabled="!currentPreset" @click="openRawJsonEditor">查看原始预设</button>
      </div>

      <input ref="fileInputRef" type="file" accept=".json,application/json" style="display: none" @change="importPresetFromFile" />
    </SectionCard>

    <SectionCard v-if="currentPreset" title="运行总览" subtitle="这里展示当前预设已经解析出的模块、正则、上下文接入与辅助扩展。">
      <div class="switch-card-list">
        <div class="switch-card">
          <div class="switch-card__main">
            <strong>提示词模块</strong>
            <div class="switch-card__summary">共 {{ orderedModules.length }} 个模块，按酒馆的模块顺序运行。</div>
          </div>
          <div class="switch-card__actions">
            <span class="status-badge" data-tone="info">模块 {{ orderedModules.length }}</span>
          </div>
        </div>

        <div class="switch-card">
          <div class="switch-card__main">
            <strong>绑定正则</strong>
            <div class="switch-card__summary">共 {{ currentPreset.parsedConfig.regexScripts.length }} 条，已按酒馆/SPreset 格式解析。</div>
          </div>
          <div class="switch-card__actions">
            <span class="status-badge" data-tone="info">正则 {{ currentPreset.parsedConfig.regexScripts.length }}</span>
          </div>
        </div>

        <div class="switch-card">
          <div class="switch-card__main">
            <strong>灵境资料接入</strong>
            <div class="switch-card__summary">
              已启用 {{ enabledLingjingSourceCount }} 项，运行时会把这些资料拼进预设链路。
            </div>
          </div>
          <div class="switch-card__actions">
            <span class="status-badge" data-tone="success">已启用 {{ enabledLingjingSourceCount }} 项</span>
          </div>
        </div>

        <div class="switch-card">
          <div class="switch-card__main">
            <strong>预设助手扩展</strong>
            <div class="switch-card__summary">
              已识别 {{ currentPreset.parsedConfig.lingjingContext.helperScripts.length }} 个酒馆助手扩展描述。
            </div>
          </div>
          <div class="switch-card__actions">
            <span class="status-badge" data-tone="info">扩展 {{ currentPreset.parsedConfig.lingjingContext.helperScripts.length }}</span>
          </div>
        </div>
      </div>

      <div class="panel-note">
        <strong>模型参数</strong>
        <p>
          上下文 {{ currentPreset.modelParams.maxContext ?? '未设置' }} · 输出上限
          {{ currentPreset.modelParams.maxTokens ?? '未设置' }} · 温度 {{ currentPreset.modelParams.temperature ?? '未设置' }}
          <template v-if="stopStringsText"> · 截断词 {{ stopStringsText }}</template>
        </p>
      </div>
    </SectionCard>

    <SectionCard v-if="currentPreset" title="灵境资料接入" subtitle="这些资料不是写死拼接，而是作为预设扩展配置保存在当前预设里。">
      <div class="switch-card-list">
        <div v-for="source in currentPreset.parsedConfig.lingjingContext.sources" :key="source.key" class="switch-card">
          <div class="switch-card__main">
            <strong>{{ source.label }}</strong>
            <div class="switch-card__meta">{{ source.description }}</div>
            <div class="switch-card__summary">{{ source.enabled ? '当前会进入预设运行链路。' : '当前不会自动进入预设运行链路。' }}</div>
          </div>

          <div class="switch-card__actions">
            <span class="status-badge" :data-tone="source.enabled ? 'success' : 'warning'">{{ source.enabled ? '已启用' : '已关闭' }}</span>
            <label class="switch">
              <input :checked="source.enabled" type="checkbox" @change="toggleLingjingSource(source.key, ($event.target as HTMLInputElement).checked)" />
              <span class="switch__slider"></span>
            </label>
          </div>
        </div>
      </div>
    </SectionCard>

    <SectionCard v-if="currentPreset" title="提示词模块" subtitle="直接查看当前预设模块顺序。兼容导入的酒馆预设，不再用简化模板二次拼接。">
      <div class="switch-card-list">
        <div v-for="module in orderedModules" :key="module.id" class="switch-card">
          <div class="switch-card__main">
            <strong>{{ module.name }}</strong>
            <div class="switch-card__meta">{{ describePromptModule(module) }}</div>
            <div class="switch-card__summary">{{ summarizePromptContent(module.content) }}</div>
          </div>

          <div class="switch-card__actions">
            <span class="status-badge" :data-tone="module.enabled ? 'success' : 'warning'">{{ module.enabled ? '已启用' : '已关闭' }}</span>
            <label class="switch">
              <input :checked="module.enabled" type="checkbox" @change="toggleModule(module.id, ($event.target as HTMLInputElement).checked)" />
              <span class="switch__slider"></span>
            </label>
            <button v-if="!isSharedPreset" class="btn btn-ghost btn-sm" type="button" @click="openModuleEditor(module.id)">编辑内容</button>
          </div>
        </div>
      </div>
    </SectionCard>

    <SectionCard v-if="currentPreset" title="正则与助手" subtitle="这里展示导入后已经识别到的绑定正则和酒馆助手扩展。">
      <div class="page-grid columns-2">
        <div class="workspace-list" style="padding: 0">
          <div v-if="currentPreset.parsedConfig.regexScripts.length === 0" class="workspace-empty" style="padding: 0">
            当前预设没有绑定正则。
          </div>
          <div v-for="script in currentPreset.parsedConfig.regexScripts" :key="script.id" class="workspace-item">
            <strong>{{ script.scriptName }}</strong>
            <div style="color: var(--text-secondary)">{{ describeRegexPlacement(script.placement) }}</div>
            <div style="color: var(--text-secondary)">
              {{ script.disabled ? '当前已关闭' : '当前已启用' }} · 来源 {{ script.source === 'spreset' ? 'SPreset' : '预设原生' }}
            </div>
          </div>
        </div>

        <div class="workspace-list" style="padding: 0">
          <div v-if="currentPreset.parsedConfig.lingjingContext.helperScripts.length === 0" class="workspace-empty" style="padding: 0">
            当前预设没有识别到酒馆助手扩展说明。
          </div>
          <div v-for="helper in currentPreset.parsedConfig.lingjingContext.helperScripts" :key="helper.id" class="workspace-item">
            <strong>{{ helper.name }}</strong>
            <div style="color: var(--text-secondary)">{{ helper.enabled ? '导入时处于启用状态' : '导入时处于关闭状态' }}</div>
            <div style="color: var(--text-secondary)">{{ helper.description || '这个扩展没有提供额外说明。' }}</div>
          </div>
        </div>
      </div>
    </SectionCard>

    <SectionCard title="后台任务" subtitle="这里只补充展示当前项目相关的后台任务；右上角的全局状态栏仍然会实时显示 AI 工作进度。">
      <div v-if="visibleJobs.length > 0" class="ai-status-list">
        <div v-for="job in visibleJobs" :key="job.id" class="ai-status-item">
          <strong>{{ job.stageLabel }}</strong>
          <span>{{ job.detailText }}</span>
        </div>
      </div>
      <div v-else class="workspace-empty" style="padding: 0">当前项目没有正在运行的后台任务。</div>
    </SectionCard>
  </div>

  <AppDialog :open="editorOpen" :title="editorTitle" wide @close="closeEditor">
    <template #header>
      <p v-if="isSharedPreset">共享预设仅可查看，无法直接编辑。请返回作品 AI 设定页面进行自定义。</p>
      <p v-else>{{ editorMode === 'module' ? '这里会直接保存到原始预设模块内容中。' : '这里展示的是当前预设的原始 JSON。' }}</p>
    </template>

    <form class="field-grid" @submit.prevent="saveEditor">
      <div class="field">
        <label>{{ editorMode === 'module' ? '模块内容' : '原始 JSON' }}</label>
        <textarea
          v-model="editorContent"
          class="textarea mono"
          :readonly="isSharedPreset"
          :style="{ minHeight: editorMode === 'raw-json' ? '460px' : '320px' }"
        ></textarea>
      </div>

      <div style="display: flex; gap: 8px; flex-wrap: wrap; justify-content: flex-end">
        <button class="btn btn-secondary" type="button" @click="closeEditor">取消</button>
        <button v-if="!isSharedPreset" class="btn btn-primary" :disabled="savingEditor">
          {{ savingEditor ? '保存中…' : '保存修改' }}
        </button>
      </div>
    </form>
  </AppDialog>
</template>

<script setup lang="ts">
import { computed, onMounted, ref, watch } from 'vue'
import { RouterLink, useRoute } from 'vue-router'

import AppDialog from '../components/AppDialog.vue'
import SectionCard from '../components/SectionCard.vue'
import { useAuthStore } from '../stores/auth'
import { useBackgroundAiStore } from '../stores/background-ai'
import { useNovelStore } from '../stores/novel'
import { usePresetStore } from '../stores/preset'
import { useUiStore } from '../stores/ui'
import {
  describePromptModule,
  describeRegexPlacement,
  detectImportedPresetName,
  setLingjingSourceEnabled,
  setPromptContent,
  setPromptEnabled,
  sortPromptModules,
  summarizePromptContent,
} from '../utils/ai-preset'

const route = useRoute()
const novelStore = useNovelStore()
const presetStore = usePresetStore()
const authStore = useAuthStore()
const backgroundAiStore = useBackgroundAiStore()
const uiStore = useUiStore()

const fileInputRef = ref<HTMLInputElement | null>(null)
const selectedPresetId = ref('')
const savingBinding = ref(false)
const editorOpen = ref(false)
const editorMode = ref<'module' | 'raw-json'>('module')
const editorModuleId = ref<string | null>(null)
const editorTitle = ref('')
const editorContent = ref('')
const savingEditor = ref(false)

const novelId = computed(() => route.params.id as string)
const currentPreset = computed(() => presetStore.currentPreset)
const activePresetId = computed(
  () => novelStore.currentNovel?.presetId ?? presetStore.presets.find((preset) => preset.isDefault)?.id ?? presetStore.presets[0]?.id ?? '',
)
const orderedModules = computed(() => (currentPreset.value ? sortPromptModules(currentPreset.value.parsedConfig) : []))
const visibleJobs = computed(() => backgroundAiStore.jobs.filter((job) => job.novelId === novelId.value))
const enabledLingjingSourceCount = computed(
  () => currentPreset.value?.parsedConfig.lingjingContext.sources.filter((item) => item.enabled).length ?? 0,
)
const stopStringsText = computed(() => {
  const stopStrings = currentPreset.value?.modelParams.stopStrings
  if (!Array.isArray(stopStrings) || stopStrings.length === 0) {
    return ''
  }

  return stopStrings.join('、')
})

const isSharedPreset = computed(() => {
  const preset = currentPreset.value
  return preset ? preset.isDefault && preset.userId !== authStore.user?.id : false
})

onMounted(async () => {
  try {
    await Promise.all([novelStore.fetchNovel(novelId.value), presetStore.fetchAll(), backgroundAiStore.fetch()])
  } catch (error) {
    uiStore.pushToast({ tone: 'error', title: '加载 AI 配置失败', body: error instanceof Error ? error.message : '请刷新重试' })
  }
})

watch(
  activePresetId,
  async (presetId) => {
    selectedPresetId.value = novelStore.currentNovel?.presetId ?? ''
    if (!presetId || presetStore.currentPreset?.id === presetId) {
      return
    }

    await presetStore.fetchOne(presetId)
    const preset = presetStore.currentPreset
    if (preset && preset.isDefault && preset.userId !== authStore.user?.id) {
      await presetStore.fetchSettings(presetId)
    }
  },
  { immediate: true },
)

async function savePresetBinding() {
  try {
    savingBinding.value = true
    await novelStore.updateNovel(novelId.value, {
      presetId: selectedPresetId.value || null,
    })
    const nextPresetId =
      selectedPresetId.value || presetStore.presets.find((preset) => preset.isDefault)?.id || presetStore.presets[0]?.id || ''
    if (nextPresetId) {
      await presetStore.fetchOne(nextPresetId)
    }
    uiStore.pushToast({ tone: 'success', title: '当前作品预设已更新' })
  } catch (error) {
    uiStore.pushToast({
      tone: 'error',
      title: '保存失败',
      body: error instanceof Error ? error.message : '请稍后重试',
    })
  } finally {
    savingBinding.value = false
  }
}

function triggerImport() {
  fileInputRef.value?.click()
}

async function importPresetFromFile(event: Event) {
  const input = event.target as HTMLInputElement | null
  const file = input?.files?.[0]
  if (!file) {
    return
  }

  try {
    const rawText = await file.text()
    const rawJson = JSON.parse(rawText) as Record<string, unknown>
    const importedPreset = await presetStore.importPreset({
      name: detectImportedPresetName(rawJson, file.name),
      description: '从酒馆预设文件直接导入',
      rawJson,
    })
    selectedPresetId.value = importedPreset.id
    await novelStore.updateNovel(novelId.value, {
      presetId: importedPreset.id,
    })
    await presetStore.fetchOne(importedPreset.id)
    uiStore.pushToast({
      tone: 'success',
      title: '酒馆预设已导入并启用',
      body: `当前作品已切换到「${importedPreset.name}」。`,
    })
  } catch (error) {
    uiStore.pushToast({
      tone: 'error',
      title: '导入失败',
      body: error instanceof Error ? error.message : '请检查预设文件内容',
    })
  } finally {
    if (input) {
      input.value = ''
    }
  }
}

async function exportCurrentPreset() {
  if (!currentPreset.value) {
    return
  }

  const rawJson = await presetStore.export(currentPreset.value.id)
  const blob = new Blob([JSON.stringify(rawJson, null, 2)], { type: 'application/json;charset=utf-8' })
  const url = URL.createObjectURL(blob)
  const link = document.createElement('a')
  link.href = url
  link.download = `${currentPreset.value.name}.json`
  document.body.appendChild(link)
  link.click()
  document.body.removeChild(link)
  URL.revokeObjectURL(url)
}

async function persistRawJson(rawJson: Record<string, unknown>, successTitle: string) {
  if (!currentPreset.value) {
    return
  }

  await presetStore.update(currentPreset.value.id, {
    rawJson,
  })
  uiStore.pushToast({
    tone: 'success',
    title: successTitle,
  })
}

async function toggleModule(moduleId: string, enabled: boolean) {
  if (!currentPreset.value) {
    return
  }

  try {
    if (isSharedPreset.value) {
      const currentSettings = presetStore.currentSettings ?? {}
      await presetStore.saveSettings(currentPreset.value.id, {
        ...currentSettings,
        promptOverrides: {
          ...(currentSettings.promptOverrides ?? {}),
          [moduleId]: { enabled },
        },
      })
      await presetStore.fetchOne(currentPreset.value.id)
    } else {
      await persistRawJson(setPromptEnabled(currentPreset.value.rawJson, moduleId, enabled), '模块开关已更新')
    }
  } catch (error) {
    uiStore.pushToast({
      tone: 'error',
      title: '更新失败',
      body: error instanceof Error ? error.message : '请稍后重试',
    })
  }
}

async function toggleLingjingSource(sourceKey: string, enabled: boolean) {
  const source = currentPreset.value?.parsedConfig.lingjingContext.sources.find((item) => item.key === sourceKey)
  if (!currentPreset.value || !source) {
    return
  }

  try {
    if (isSharedPreset.value) {
      const currentSettings = presetStore.currentSettings ?? {}
      await presetStore.saveSettings(currentPreset.value.id, {
        ...currentSettings,
        lingjingSources: {
          ...(currentSettings.lingjingSources ?? {}),
          [sourceKey]: { enabled },
        },
      })
      await presetStore.fetchOne(currentPreset.value.id)
    } else {
      await persistRawJson(
        setLingjingSourceEnabled(currentPreset.value.rawJson, {
          key: source.key,
          label: source.label,
          description: source.description,
          enabled,
        }),
        '灵境资料接入已更新',
      )
    }
  } catch (error) {
    uiStore.pushToast({
      tone: 'error',
      title: '更新失败',
      body: error instanceof Error ? error.message : '请稍后重试',
    })
  }
}

function openModuleEditor(moduleId: string) {
  const module = currentPreset.value?.parsedConfig.prompts.find((item) => item.id === moduleId)
  if (!module) {
    return
  }

  editorMode.value = 'module'
  editorModuleId.value = module.id
  editorTitle.value = `编辑模块：${module.name}`
  editorContent.value = module.content
  editorOpen.value = true
}

function openRawJsonEditor() {
  if (!currentPreset.value) {
    return
  }

  editorMode.value = 'raw-json'
  editorModuleId.value = null
  editorTitle.value = `查看原始预设：${currentPreset.value.name}`
  editorContent.value = JSON.stringify(currentPreset.value.rawJson, null, 2)
  editorOpen.value = true
}

function closeEditor() {
  editorOpen.value = false
  editorModuleId.value = null
  editorTitle.value = ''
  editorContent.value = ''
}

async function saveEditor() {
  if (!currentPreset.value) {
    return
  }

  if (isSharedPreset.value) {
    uiStore.pushToast({ tone: 'warning', title: '共享预设无法直接编辑，请在作品 AI 设定页面中自定义' })
    return
  }

  try {
    savingEditor.value = true
    if (editorMode.value === 'module') {
      if (!editorModuleId.value) {
        return
      }

      await persistRawJson(setPromptContent(currentPreset.value.rawJson, editorModuleId.value, editorContent.value), '模块内容已保存')
    } else {
      await persistRawJson(JSON.parse(editorContent.value) as Record<string, unknown>, '原始预设已保存')
    }

    closeEditor()
  } catch (error) {
    uiStore.pushToast({
      tone: 'error',
      title: '保存失败',
      body: error instanceof Error ? error.message : '请检查内容后重试',
    })
  } finally {
    savingEditor.value = false
  }
}
</script>
