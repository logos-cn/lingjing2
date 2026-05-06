<template>
  <div class="page-grid">
    <SectionCard title="新建小说向导" subtitle="先建立项目壳，再进入写作台逐章创作。">
      <form class="field-grid" @submit.prevent="submit">
        <div class="field">
          <label>小说标题</label>
          <input v-model="form.title" class="input" placeholder="例如：星海长夜" />
        </div>
        <div class="field">
          <label>项目简介</label>
          <textarea v-model="form.description" class="textarea" placeholder="概述故事背景、题材和主线。"></textarea>
        </div>
        <div class="field">
          <label>目标字数</label>
          <input v-model.number="form.wordCountTarget" class="input" type="number" min="1000" />
        </div>
        <div class="field">
          <label>写作预设</label>
          <select v-model="form.presetId" class="select">
            <option :value="null">自动选择默认预设</option>
            <option v-for="preset in presetStore.presets" :key="preset.id" :value="preset.id">{{ preset.name }}</option>
          </select>
        </div>
        <button class="btn btn-primary" :disabled="loading">{{ loading ? '创建中…' : '创建并进入写作台' }}</button>
      </form>
    </SectionCard>
  </div>
</template>

<script setup lang="ts">
import { onMounted, reactive, ref } from 'vue'
import { useRouter } from 'vue-router'

import SectionCard from '../components/SectionCard.vue'
import { useNovelStore } from '../stores/novel'
import { usePresetStore } from '../stores/preset'
import { useUiStore } from '../stores/ui'

const router = useRouter()
const novelStore = useNovelStore()
const presetStore = usePresetStore()
const uiStore = useUiStore()
const loading = ref(false)
const form = reactive({
  title: '',
  description: '',
  wordCountTarget: 5000,
  presetId: null as string | null,
})

onMounted(() => {
  void presetStore.fetchAll()
})

async function submit() {
  try {
    loading.value = true
    const result = await novelStore.createNovel(form)
    uiStore.pushToast({ tone: 'success', title: '小说项目已创建' })
    await router.push(`/novels/${result.novel.id}/write`)
  } catch (error) {
    uiStore.pushToast({ tone: 'error', title: '创建失败', body: error instanceof Error ? error.message : '请重试' })
  } finally {
    loading.value = false
  }
}
</script>
