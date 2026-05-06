<template>
  <div class="page-grid columns-2">
    <SectionCard title="预设库" subtitle="导入或复制 SillyTavern JSON 预设，并在写作时复用。">
      <div class="table-wrap">
        <table class="table">
          <thead>
            <tr>
              <th>名称</th>
              <th>模块数</th>
              <th>操作</th>
            </tr>
          </thead>
          <tbody v-if="loading">
            <tr v-for="n in 3" :key="'skel-'+n">
              <td colspan="3"><div class="skeleton skeleton--row" /></td>
            </tr>
          </tbody>
          <tbody v-else>
            <tr v-for="preset in presetStore.presets" :key="preset.id">
              <td>
                <strong>{{ preset.name }}</strong>
                <div style="color: var(--text-secondary)">{{ preset.description }}</div>
                <div v-if="preset.hasCustomSettings" style="margin-top: 4px">
                  <span class="status-badge" data-tone="info">已自定义</span>
                </div>
              </td>
              <td>{{ preset.promptCount }}</td>
              <td style="display: flex; gap: 8px; flex-wrap: wrap">
                <template v-if="preset.userId === authStore.user?.id || !preset.isDefault">
                  <RouterLink class="btn btn-secondary btn-sm" :to="`/presets/${preset.id}/edit`">编辑</RouterLink>
                  <button class="btn btn-ghost btn-sm" @click="duplicate(preset.id)">复制</button>
                  <button class="btn btn-danger btn-sm" @click="removePreset(preset.id)">删除</button>
                </template>
                <template v-else>
                  <span class="status-badge" data-tone="info">共享预设</span>
                  <button class="btn btn-ghost btn-sm" @click="duplicate(preset.id)">复制</button>
                </template>
              </td>
            </tr>
          </tbody>
        </table>
      </div>
    </SectionCard>

    <SectionCard title="导入 JSON" subtitle="将预设原始 JSON 保存到数据库，并解析为内部结构。">
      <form class="field-grid" @submit.prevent="submitImport">
        <div class="field">
          <label>名称</label>
          <input v-model="importForm.name" class="input" placeholder="预设名" />
        </div>
        <div class="field">
          <label>说明</label>
          <input v-model="importForm.description" class="input" placeholder="写作风格或适用场景" />
        </div>
        <div class="field">
          <label>Raw JSON</label>
          <textarea v-model="importForm.rawJson" class="textarea mono" placeholder='{"prompts": [...], "prompt_order": [...]}'></textarea>
        </div>
        <button class="btn btn-primary">导入预设</button>
      </form>
    </SectionCard>
  </div>
</template>

<script setup lang="ts">
import { onMounted, reactive, ref } from 'vue'
import { RouterLink } from 'vue-router'

import SectionCard from '../components/SectionCard.vue'
import { useAuthStore } from '../stores/auth'
import { usePresetStore } from '../stores/preset'
import { useUiStore } from '../stores/ui'

const presetStore = usePresetStore()
const authStore = useAuthStore()
const uiStore = useUiStore()
const loading = ref(true)
const importForm = reactive({
  name: '',
  description: '',
  rawJson: '{\n  "prompts": [],\n  "prompt_order": []\n}',
})

onMounted(async () => {
  try {
    await presetStore.fetchAll()
  } catch (error) {
    uiStore.pushToast({ tone: 'error', title: '加载预设列表失败', body: error instanceof Error ? error.message : '请刷新重试' })
  } finally {
    loading.value = false
  }
})

async function submitImport() {
  try {
    await presetStore.importPreset({
      name: importForm.name,
      description: importForm.description,
      rawJson: JSON.parse(importForm.rawJson),
    })
    uiStore.pushToast({ tone: 'success', title: '预设导入成功' })
    importForm.name = ''
    importForm.description = ''
    importForm.rawJson = '{\n  "prompts": [],\n  "prompt_order": []\n}'
  } catch (error) {
    uiStore.pushToast({ tone: 'error', title: '导入失败', body: error instanceof Error ? error.message : '请检查 JSON' })
  }
}

async function duplicate(id: string) {
  await presetStore.duplicate(id)
  uiStore.pushToast({ tone: 'success', title: '预设副本已创建' })
}

async function removePreset(id: string) {
  if (!window.confirm('确定要删除这个预设吗？此操作不可恢复。')) return
  await presetStore.remove(id)
  uiStore.pushToast({ tone: 'success', title: '预设已删除' })
}
</script>
