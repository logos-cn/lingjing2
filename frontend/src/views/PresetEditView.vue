<template>
  <div v-if="presetStore.currentPreset && isOwnPreset" class="page-grid columns-2">
    <SectionCard title="预设编辑器" subtitle="可视查看模块顺序、模型参数和原始 JSON。">
      <div class="field-grid">
        <div class="field">
          <label>名称</label>
          <input v-model="form.name" class="input" />
        </div>
        <div class="field">
          <label>说明</label>
          <input v-model="form.description" class="input" />
        </div>
        <div class="field">
          <label>模块列表</label>
          <div class="workspace-list" style="padding: 0">
            <div v-for="module in presetStore.currentPreset.parsedConfig.prompts" :key="module.id" class="workspace-item">
              <strong>{{ module.name }}</strong>
              <div style="color: var(--text-secondary)">{{ module.role }} · depth {{ module.injectionDepth }}</div>
            </div>
          </div>
        </div>
      </div>
    </SectionCard>

    <SectionCard title="Raw JSON" subtitle="直接编辑原始预设，保存后重新解析。">
      <form class="field-grid" @submit.prevent="submit">
        <div class="field">
          <label>JSON</label>
          <textarea v-model="form.rawJson" class="textarea mono" style="min-height: 520px"></textarea>
        </div>
        <button class="btn btn-primary">保存预设</button>
      </form>
    </SectionCard>
  </div>

  <div v-else-if="presetStore.currentPreset && !isOwnPreset" class="page-grid">
    <SectionCard title="共享预设" subtitle="这是共享预设，无法直接编辑。请在作品 AI 设定页面中进行自定义。">
      <div class="field-grid">
        <div class="field">
          <label>名称</label>
          <input :value="presetStore.currentPreset.name" class="input" disabled />
        </div>
        <div class="field">
          <label>说明</label>
          <input :value="presetStore.currentPreset.description" class="input" disabled />
        </div>
        <div class="field">
          <label>模块列表</label>
          <div class="workspace-list" style="padding: 0">
            <div v-for="module in presetStore.currentPreset.parsedConfig.prompts" :key="module.id" class="workspace-item">
              <strong>{{ module.name }}</strong>
              <div style="color: var(--text-secondary)">{{ module.role }} · depth {{ module.injectionDepth }}</div>
              <div style="color: var(--text-secondary)">{{ module.enabled ? '已启用' : '已关闭' }}</div>
            </div>
          </div>
        </div>
      </div>
    </SectionCard>
  </div>
</template>

<script setup lang="ts">
import { computed, onMounted, reactive, watch } from 'vue'
import { useRoute } from 'vue-router'

import SectionCard from '../components/SectionCard.vue'
import { useAuthStore } from '../stores/auth'
import { usePresetStore } from '../stores/preset'
import { useUiStore } from '../stores/ui'

const route = useRoute()
const presetStore = usePresetStore()
const authStore = useAuthStore()
const uiStore = useUiStore()
const form = reactive({
  name: '',
  description: '',
  rawJson: '',
})

const isOwnPreset = computed(() => {
  const preset = presetStore.currentPreset
  return preset ? preset.userId === authStore.user?.id : true
})

onMounted(() => {
  void presetStore.fetchOne(route.params.id as string)
})

watch(
  () => presetStore.currentPreset,
  (preset) => {
    if (!preset) return
    form.name = preset.name
    form.description = preset.description
    form.rawJson = JSON.stringify(preset.rawJson, null, 2)
  },
  { immediate: true },
)

async function submit() {
  try {
    await presetStore.update(route.params.id as string, {
      name: form.name,
      description: form.description,
      rawJson: JSON.parse(form.rawJson),
    })
    uiStore.pushToast({ tone: 'success', title: '预设已保存' })
  } catch (error) {
    uiStore.pushToast({ tone: 'error', title: '保存失败', body: error instanceof Error ? error.message : '请检查 JSON' })
  }
}
</script>
