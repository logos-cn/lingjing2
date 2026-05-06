<template>
  <div class="page-grid columns-2">
    <SectionCard title="平台 Key 池" subtitle="支持新增、编辑、删除、状态调整和实时连通性测试。">
      <div class="table-wrap">
        <table class="table">
          <thead>
            <tr>
              <th>名称</th>
              <th>模型</th>
              <th>状态</th>
              <th>权重</th>
              <th>用量</th>
              <th>操作</th>
            </tr>
          </thead>
          <tbody>
            <tr v-for="item in adminStore.apiKeys" :key="item.id" :class="{ 'table-row-active': editingId === item.id }">
              <td>
                <div>{{ item.name }}</div>
                <div class="mono" style="color: var(--text-secondary); font-size: 12px">{{ item.apiBase }}</div>
              </td>
              <td>{{ item.modelName }}</td>
              <td>{{ item.status }}</td>
              <td>{{ item.weight }}</td>
              <td>{{ item.dailyTokens }} / {{ item.totalTokens }}</td>
              <td>
                <div style="display: flex; gap: 8px; flex-wrap: wrap">
                  <button class="btn btn-ghost btn-sm" @click="editKey(item.id)">编辑</button>
                  <button class="btn btn-secondary btn-sm" :disabled="testingId === item.id" @click="testExistingKey(item.id)">
                    {{ testingId === item.id ? '测试中…' : '测试' }}
                  </button>
                  <button class="btn btn-danger btn-sm" @click="removeKey(item.id, item.name)">删除</button>
                </div>
                <div v-if="item.lastError" style="margin-top: 8px; color: var(--error)">{{ item.lastError }}</div>
              </td>
            </tr>
          </tbody>
        </table>
      </div>
    </SectionCard>

    <SectionCard :title="editingId ? '编辑平台 Key' : '新增平台 Key'" subtitle="保存前可先做一次连通性测试，确认 base URL 与模型名可用。">
      <form class="field-grid" @submit.prevent="submit">
        <div class="field">
          <label>名称</label>
          <input v-model="form.name" class="input" />
        </div>
        <div class="field">
          <label>API Base</label>
          <input v-model="form.apiBase" class="input" />
        </div>
        <div class="field">
          <label>模型名</label>
          <div style="display: flex; gap: 8px; flex-wrap: wrap">
            <select
              v-model="form.modelName"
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
          <label>API Key</label>
          <input v-model="form.apiKey" class="input" :placeholder="editingId ? '留空则保持原 Key 不变' : '输入平台 Key'" />
        </div>
        <div class="field">
          <label>权重</label>
          <input v-model.number="form.weight" class="input" type="number" min="1" />
        </div>
        <div class="field">
          <label>状态</label>
          <select v-model="form.status" class="select">
            <option value="active">启用</option>
            <option value="disabled">停用</option>
            <option value="error">错误</option>
          </select>
        </div>
        <div style="display: flex; gap: 8px; flex-wrap: wrap">
          <button class="btn btn-primary" :disabled="saving">{{ saving ? '保存中…' : editingId ? '保存修改' : '保存 Key' }}</button>
          <button class="btn btn-secondary" type="button" :disabled="testingDraft" @click="testDraft">
            {{ testingDraft ? '测试中…' : '测试当前表单' }}
          </button>
          <button v-if="editingId" class="btn btn-ghost" type="button" @click="resetForm">取消编辑</button>
        </div>
      </form>
    </SectionCard>
  </div>
</template>

<script setup lang="ts">
import { computed, onMounted, reactive, ref, watch } from 'vue'

import * as authApi from '../api/auth'
import SectionCard from '../components/SectionCard.vue'
import { useAdminStore } from '../stores/admin'
import { useUiStore } from '../stores/ui'
import type { ModelOption } from '../types/models'

const adminStore = useAdminStore()
const uiStore = useUiStore()
const editingId = ref<string | null>(null)
const saving = ref(false)
const testingDraft = ref(false)
const testingId = ref<string | null>(null)
const modelOptions = ref<ModelOption[]>([])
const loadingModels = ref(false)

const form = reactive({
  name: '',
  apiBase: 'https://api.deepseek.com/v1',
  modelName: '',
  apiKey: '',
  weight: 1,
  status: 'active' as 'active' | 'disabled' | 'error',
})

const canRefreshModels = computed(() => Boolean(form.apiBase.trim() && form.apiKey.trim()))

const mergedModelOptions = computed(() => {
  const options = [...modelOptions.value]
  const currentModel = form.modelName.trim()
  if (currentModel && !options.some((item) => item.model === currentModel)) {
    options.unshift({
      provider: 'saved',
      model: currentModel,
      label: `${currentModel}（当前值）`,
    })
  }
  return options
})

const modelSelectPlaceholder = computed(() => {
  if (!form.apiBase.trim()) {
    return '先填写 API Base'
  }

  if (!form.apiKey.trim()) {
    return editingId.value ? '输入 API Key 后拉取模型' : '先填写 API Key'
  }

  if (loadingModels.value) {
    return '正在从 API 拉取模型…'
  }

  if (mergedModelOptions.value.length > 0) {
    return '请选择模型'
  }

  return '点击右侧按钮拉取模型'
})

const modelStatusText = computed(() => {
  if (!form.apiBase.trim()) {
    return '先填写 API Base，再拉取上游模型列表。'
  }

  if (!form.apiKey.trim()) {
    return editingId.value
      ? '编辑已有 Key 时，如需重新拉取模型，请暂时输入一次 API Key。'
      : '模型名不再预制，先填写 API Key 后再从上游 API 拉取。'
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
  try {
    await adminStore.fetchApiKeys()
  } catch (error) {
    uiStore.pushToast({ tone: 'error', title: '加载 Key 列表失败', body: error instanceof Error ? error.message : '请刷新重试' })
  }
})

watch(
  () => [form.apiBase, form.apiKey] as const,
  ([apiBase, apiKey], [previousApiBase, previousApiKey]) => {
    if (apiBase !== previousApiBase || apiKey !== previousApiKey) {
      modelOptions.value = []
    }
  },
)

function resetForm() {
  editingId.value = null
  form.name = ''
  form.apiBase = 'https://api.deepseek.com/v1'
  form.modelName = ''
  form.apiKey = ''
  form.weight = 1
  form.status = 'active'
  modelOptions.value = []
}

function editKey(id: string) {
  const key = adminStore.apiKeys.find((item) => item.id === id)
  if (!key) return
  editingId.value = id
  form.name = key.name
  form.apiBase = key.apiBase
  form.modelName = key.modelName
  form.apiKey = ''
  form.weight = key.weight
  form.status = key.status
  modelOptions.value = []
}

async function refreshModelOptions() {
  try {
    loadingModels.value = true
    const models = await authApi.listOwnModels({
      ownApiBase: form.apiBase.trim() || null,
      ownApiKey: form.apiKey.trim() || undefined,
    })
    modelOptions.value = models
  } catch (error) {
    modelOptions.value = []
    uiStore.pushToast({ tone: 'error', title: '拉取模型失败', body: error instanceof Error ? error.message : '请重试' })
  } finally {
    loadingModels.value = false
  }
}

async function submit() {
  try {
    saving.value = true
    if (!form.modelName.trim()) {
      throw new Error('请先拉取并选择模型')
    }

    const payload = {
      name: form.name,
      apiBase: form.apiBase,
      modelName: form.modelName.trim(),
      weight: form.weight,
      status: form.status,
      ...(form.apiKey.trim() ? { apiKey: form.apiKey.trim() } : {}),
    }

    if (editingId.value) {
      await adminStore.updateApiKey(editingId.value, payload)
      uiStore.pushToast({ tone: 'success', title: '平台 Key 已更新' })
    } else {
      if (!form.apiKey.trim()) {
        throw new Error('新增平台 Key 时必须填写 API Key')
      }
      await adminStore.createApiKey({
        ...payload,
        apiKey: form.apiKey.trim(),
      })
      uiStore.pushToast({ tone: 'success', title: '平台 Key 已保存' })
    }
    resetForm()
  } catch (error) {
    uiStore.pushToast({ tone: 'error', title: '保存失败', body: error instanceof Error ? error.message : '请重试' })
  } finally {
    saving.value = false
  }
}

async function testDraft() {
  try {
    testingDraft.value = true
    if (!form.apiKey.trim()) {
      throw new Error('测试当前表单时必须填写 API Key')
    }
    if (!form.modelName.trim()) {
      throw new Error('请先拉取并选择模型')
    }
    const result = await adminStore.testApiKey({
      apiKey: form.apiKey.trim(),
      apiBase: form.apiBase,
      modelName: form.modelName.trim(),
    })
    uiStore.pushToast({ tone: 'success', title: '测试成功', body: result.message })
  } catch (error) {
    uiStore.pushToast({ tone: 'error', title: '测试失败', body: error instanceof Error ? error.message : '请重试' })
  } finally {
    testingDraft.value = false
  }
}

async function testExistingKey(id: string) {
  try {
    testingId.value = id
    const result = await adminStore.testApiKey({ id })
    await adminStore.fetchApiKeys()
    uiStore.pushToast({ tone: 'success', title: '测试成功', body: result.message })
  } catch (error) {
    await adminStore.fetchApiKeys()
    uiStore.pushToast({ tone: 'error', title: '测试失败', body: error instanceof Error ? error.message : '请重试' })
  } finally {
    testingId.value = null
  }
}

async function removeKey(id: string, name: string) {
  if (!window.confirm(`确定删除平台 Key ${name} 吗？`)) {
    return
  }

  try {
    await adminStore.deleteApiKey(id)
    if (editingId.value === id) {
      resetForm()
    }
    uiStore.pushToast({ tone: 'success', title: '平台 Key 已删除' })
  } catch (error) {
    uiStore.pushToast({ tone: 'error', title: '删除失败', body: error instanceof Error ? error.message : '请重试' })
  }
}
</script>
