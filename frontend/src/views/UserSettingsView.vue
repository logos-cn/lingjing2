<template>
  <div class="page-grid columns-2">
    <SectionCard title="账号与模型设置" subtitle="个人 Key 配置优先于平台 Key 池。">
      <form class="field-grid" @submit.prevent="submit">
        <div class="field">
          <label>用户名</label>
          <input class="input" :value="authStore.user?.username" disabled />
        </div>
        <div class="field">
          <label>个人 API Base</label>
          <input v-model="form.ownApiBase" class="input" placeholder="https://api.deepseek.com/v1" />
        </div>
        <div class="field">
          <label>个人模型</label>
          <div style="display: flex; gap: 8px; flex-wrap: wrap">
            <select
              v-model="form.ownApiModel"
              class="select"
              :disabled="loadingModels || !mergedModelOptions.length"
            >
              <option value="">{{ modelSelectPlaceholder }}</option>
              <option v-for="model in mergedModelOptions" :key="model.model" :value="model.model">
                {{ model.label }}
              </option>
            </select>
            <button class="btn btn-secondary" type="button" :disabled="loadingModels || !canRefreshModels" @click="refreshModelOptions()">
              {{ loadingModels ? '拉取中…' : '拉取模型' }}
            </button>
          </div>
          <div style="color: var(--text-secondary)">
            {{ modelStatusText }}
          </div>
        </div>
        <div class="field">
          <label>个人 API Key</label>
          <input v-model="form.ownApiKey" class="input" placeholder="留空则保持原值，填空字符串会清除" />
        </div>
        <div class="field">
          <label>每日 Token 上限</label>
          <input v-model.number="form.dailyTokenLimit" class="input" type="number" min="0" />
          <div style="color: var(--text-secondary)">填 `0` 表示无限配额，不限制每日 Token 数。</div>
        </div>
        <button class="btn btn-primary">保存个人设置</button>
      </form>
    </SectionCard>

    <SectionCard title="当前额度" subtitle="真实展示用户当日 token 使用情况。">
      <div class="metric-grid">
        <div class="metric-card">
          <div>已用 Token</div>
          <strong>{{ authStore.user?.dailyTokenUsed ?? 0 }}</strong>
        </div>
        <div class="metric-card">
          <div>每日上限</div>
          <strong>{{ formatDailyTokenLimit(authStore.user?.dailyTokenLimit ?? 0) }}</strong>
        </div>
        <div class="metric-card">
          <div>默认模型</div>
          <strong style="font-size: 16px">{{ authStore.defaultModel }}</strong>
        </div>
      </div>
    </SectionCard>
  </div>
</template>

<script setup lang="ts">
import { computed, onMounted, reactive, ref, watch } from 'vue'

import * as authApi from '../api/auth'
import SectionCard from '../components/SectionCard.vue'
import { useAuthStore } from '../stores/auth'
import { useUiStore } from '../stores/ui'
import type { ModelOption } from '../types/models'

const authStore = useAuthStore()
const uiStore = useUiStore()
const modelOptions = ref<ModelOption[]>([])
const loadingModels = ref(false)

const form = reactive({
  ownApiBase: '',
  ownApiModel: '',
  ownApiKey: '',
  dailyTokenLimit: 100000,
})

function formatDailyTokenLimit(value: number) {
  return value <= 0 ? '无限' : String(value)
}

const canRefreshModels = computed(() => Boolean(form.ownApiBase.trim()))

const mergedModelOptions = computed(() => {
  const options = [...modelOptions.value]
  const currentModel = form.ownApiModel.trim()
  if (currentModel && !options.some((item) => item.model === currentModel)) {
    options.unshift({
      provider: 'saved',
      model: currentModel,
      label: `${currentModel}（当前已保存）`,
    })
  }
  return options
})

const modelSelectPlaceholder = computed(() => {
  if (!form.ownApiBase.trim()) {
    return '先填写个人 API Base'
  }

  if (loadingModels.value) {
    return '正在从 API 拉取模型…'
  }

  if (mergedModelOptions.value.length > 0) {
    return '请选择个人模型'
  }

  return '点击右侧按钮拉取模型'
})

const modelStatusText = computed(() => {
  if (!form.ownApiBase.trim()) {
    return '先填写个人 API Base，再拉取上游模型列表。'
  }

  if (loadingModels.value) {
    return '正在从上游 API 拉取模型列表。'
  }

  if (modelOptions.value.length > 0) {
    return `已从 API 拉取 ${modelOptions.value.length} 个模型候选。`
  }

  return '模型名不再使用预制值，只显示上游 API 返回的模型列表。'
})

onMounted(async () => {
  await authStore.ensureSession(true)
  if (form.ownApiBase.trim()) {
    await refreshModelOptions({ silent: true })
  }
})

watch(
  () => authStore.user,
  (user) => {
    if (!user) return
    form.ownApiBase = user.ownApiBase ?? ''
    form.ownApiModel = user.ownApiModel ?? ''
    form.dailyTokenLimit = user.dailyTokenLimit
  },
  { immediate: true },
)

watch(
  () => [form.ownApiBase, form.ownApiKey] as const,
  ([apiBase], [previousApiBase, previousApiKey]) => {
    if (apiBase !== previousApiBase || form.ownApiKey !== previousApiKey) {
      modelOptions.value = []
    }

    if (!apiBase.trim()) {
      form.ownApiModel = ''
    }
  },
)

async function refreshModelOptions(options?: { silent?: boolean }) {
  try {
    loadingModels.value = true
    const models = await authApi.listOwnModels({
      ownApiBase: form.ownApiBase.trim() || null,
      ownApiKey: form.ownApiKey.trim() || undefined,
    })
    modelOptions.value = models
  } catch (error) {
    modelOptions.value = []
    if (!options?.silent) {
      uiStore.pushToast({ tone: 'error', title: '拉取模型失败', body: error instanceof Error ? error.message : '请重试' })
    }
  } finally {
    loadingModels.value = false
  }
}

async function submit() {
  try {
    if (form.ownApiBase.trim() && !form.ownApiModel.trim()) {
      throw new Error('请先拉取并选择个人模型')
    }

    await authStore.updateSettings({
      ownApiBase: form.ownApiBase || null,
      ownApiModel: form.ownApiModel.trim() || null,
      ownApiKey: form.ownApiKey ? form.ownApiKey : undefined,
      dailyTokenLimit: form.dailyTokenLimit,
    })
    uiStore.pushToast({ tone: 'success', title: '个人设置已保存' })
  } catch (error) {
    uiStore.pushToast({ tone: 'error', title: '保存失败', body: error instanceof Error ? error.message : '请重试' })
  }
}
</script>
