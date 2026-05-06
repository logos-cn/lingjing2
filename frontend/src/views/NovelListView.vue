<template>
  <div class="page-grid">
    <SectionCard title="作品集" subtitle="从这里进入三栏写作台、设定资料库与抽取审核页。">
      <template #header>
        <RouterLink class="btn btn-primary" to="/novels/new">新建小说</RouterLink>
      </template>

      <div v-if="loading" class="card-grid">
        <div v-for="n in 3" :key="'skel-'+n" class="skeleton skeleton--card">
          <div class="skeleton skeleton--line" style="width: 55%" />
          <div class="skeleton skeleton--line" style="width: 80%" />
          <div class="skeleton skeleton--line short" />
        </div>
      </div>

      <div v-else-if="novelStore.novels.length" class="card-grid">
        <TransitionGroup name="card-stagger">
        <article
          v-for="(novel, index) in novelStore.novels"
          :key="novel.id"
          class="novel-card"
          :style="{ transitionDelay: `${index * 50}ms` }"
        >
          <div style="display: flex; justify-content: space-between; gap: 12px; align-items: flex-start">
            <div>
              <h3>{{ novel.title }}</h3>
              <p style="margin: 8px 0 0; color: var(--text-secondary)">{{ novel.description || '尚未填写小说简介。' }}</p>
            </div>
            <StatusBadge :label="statusLabel(novel.status)" :tone="statusTone(novel.status)" />
          </div>
          <div class="mono" style="color: var(--text-secondary)">目标 {{ novel.wordCountTarget }} 字</div>
          <div style="display: flex; gap: 10px; flex-wrap: wrap">
            <RouterLink class="btn btn-primary btn-sm" :to="`/novels/${novel.id}/write`">进入写作台</RouterLink>
            <RouterLink class="btn btn-secondary btn-sm" :to="`/novels/${novel.id}/settings`">项目设置</RouterLink>
            <button class="btn btn-danger btn-sm" @click="removeNovel(novel)">删除</button>
          </div>
        </article>
        </TransitionGroup>
      </div>

      <div v-else class="empty-state">
        <p>还没有作品。点击右上角创建你的第一篇小说。</p>
        <RouterLink class="btn btn-primary" to="/novels/new">创建作品</RouterLink>
      </div>
    </SectionCard>
  </div>
</template>

<script setup lang="ts">
import { onMounted, ref } from 'vue'
import { RouterLink } from 'vue-router'

import SectionCard from '../components/SectionCard.vue'
import StatusBadge from '../components/StatusBadge.vue'
import { useNovelStore } from '../stores/novel'
import { useUiStore } from '../stores/ui'
import type { Novel } from '../types/models'

const novelStore = useNovelStore()
const uiStore = useUiStore()
const loading = ref(true)

onMounted(async () => {
  try {
    await novelStore.fetchNovels()
  } catch (error) {
    uiStore.pushToast({ tone: 'error', title: '加载作品列表失败', body: error instanceof Error ? error.message : '请刷新重试' })
  } finally {
    loading.value = false
  }
})

function statusLabel(status: string) {
  if (status === 'completed') return '已完结'
  if (status === 'archived') return '已归档'
  return '创作中'
}

function statusTone(status: string) {
  if (status === 'completed') return 'info'
  if (status === 'archived') return 'warning'
  return 'success'
}

async function removeNovel(novel: Novel) {
  if (!window.confirm(`确定删除《${novel.title}》吗？此操作会一并删除章节和资料数据。`)) {
    return
  }
  try {
    await novelStore.deleteNovel(novel.id)
    uiStore.pushToast({ tone: 'success', title: '已删除小说项目' })
  } catch (error) {
    uiStore.pushToast({ tone: 'error', title: '删除失败', body: error instanceof Error ? error.message : '请重试' })
  }
}
</script>
