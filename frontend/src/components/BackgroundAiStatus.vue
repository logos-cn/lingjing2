<template>
  <div
    v-if="authStore.isAuthenticated"
    class="ai-status-widget"
    :class="{ 'is-open': backgroundAiStore.panelOpen, 'has-active': backgroundAiStore.hasActiveJobs, 'is-dragging': dragging }"
    :style="positionStyle"
    aria-live="polite"
    @mousedown="onWidgetMouseDown"
  >
    <button class="ai-status-toggle" type="button" @click="backgroundAiStore.togglePanel()">
      <div class="ai-status-toggle__copy">
        <strong>{{ backgroundAiStore.hasActiveJobs ? 'AI 正在后台工作' : 'AI 状态' }}</strong>
        <span>{{ summaryText }}</span>
      </div>
      <div class="ai-status-toggle__meta">
        <span v-if="backgroundAiStore.activeCount > 0" class="status-badge" data-tone="info">{{ backgroundAiStore.activeCount }} 项</span>
        <span class="ai-status-toggle__arrow">{{ backgroundAiStore.panelOpen ? '收起' : '展开' }}</span>
      </div>
    </button>

    <div v-if="backgroundAiStore.panelOpen" class="ai-status-panel">
      <div v-if="tasks.length === 0" class="ai-status-panel__empty">当前没有正在运行的 AI 任务。</div>

      <div v-else class="ai-status-task-list">
        <div v-for="task in tasks" :key="task.id" class="ai-status-task">
          <button class="ai-status-task__head" type="button" @click="toggleExpanded(task.id)">
            <div class="ai-status-task__title">
              <strong>{{ task.title }}</strong>
              <span>{{ task.novelTitle ? `《${task.novelTitle}》 · ${task.chapterTitle}` : task.chapterTitle }}</span>
            </div>
            <div class="ai-status-task__meta">
              <span class="status-badge" :data-tone="taskTone(task)">{{ task.stageLabel }}</span>
              <span class="ai-status-task__arrow">{{ expandedTaskIds.includes(task.id) ? '收起' : '展开' }}</span>
            </div>
          </button>

          <div v-if="expandedTaskIds.includes(task.id)" class="ai-status-task__body">
            <p class="ai-status-task__detail">{{ task.detailText }}</p>

            <div v-if="task.progressEntries.length > 0" class="ai-status-task__progress">
              <div v-for="entry in task.progressEntries" :key="entry.id" class="ai-status-task__entry" :class="{ 'is-stream': entry.kind === 'stream' }">
                <strong>{{ entry.title }}</strong>
                <pre>{{ entry.content }}</pre>
              </div>
            </div>

            <div v-else-if="task.previewText" class="ai-status-task__entry is-stream">
              <strong>AI 返回内容</strong>
              <pre>{{ task.previewText }}</pre>
            </div>
          </div>
        </div>
      </div>
    </div>
  </div>
</template>

<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, reactive, ref, watch } from 'vue'

import { useAuthStore } from '../stores/auth'
import { useBackgroundAiStore } from '../stores/background-ai'
import type { AiTaskItem } from '../types/models'

const authStore = useAuthStore()
const backgroundAiStore = useBackgroundAiStore()
const expandedTaskIds = ref<string[]>([])
const tasks = computed(() => backgroundAiStore.visibleTasks)

// Drag support
const dragOffset = reactive({ x: 0, y: 0 })
const dragging = ref(false)
const dragStart = reactive({ x: 0, y: 0 })

const positionStyle = computed(() => {
  if (dragOffset.x === 0 && dragOffset.y === 0) return undefined
  return { transform: `translate(${dragOffset.x}px, ${dragOffset.y}px)` }
})

function onWidgetMouseDown(event: MouseEvent) {
  const target = event.target as HTMLElement
  // Only drag from the toggle bar, not the panel itself
  if (!target.closest('.ai-status-toggle')) return
  dragging.value = true
  dragStart.x = event.clientX - dragOffset.x
  dragStart.y = event.clientY - dragOffset.y
  event.preventDefault()
}

function onWidgetMouseMove(event: MouseEvent) {
  if (!dragging.value) return
  dragOffset.x = event.clientX - dragStart.x
  dragOffset.y = event.clientY - dragStart.y
}

function onWidgetMouseUp() {
  dragging.value = false
}

onMounted(() => {
  document.addEventListener('mousemove', onWidgetMouseMove)
  document.addEventListener('mouseup', onWidgetMouseUp)
})

onBeforeUnmount(() => {
  document.removeEventListener('mousemove', onWidgetMouseMove)
  document.removeEventListener('mouseup', onWidgetMouseUp)
  backgroundAiStore.stopPolling()
})

const summaryText = computed(() => {
  if (backgroundAiStore.activeCount === 1) {
    return '当前有 1 项 AI 任务正在处理。'
  }

  if (backgroundAiStore.activeCount > 1) {
    return `当前共有 ${backgroundAiStore.activeCount} 项 AI 任务在运行。`
  }

  return '点击展开后，可以查看每个任务的当前进度和返回内容。'
})

function toggleExpanded(taskId: string) {
  expandedTaskIds.value = expandedTaskIds.value.includes(taskId)
    ? expandedTaskIds.value.filter((id) => id !== taskId)
    : [...expandedTaskIds.value, taskId]
}

function taskTone(task: AiTaskItem) {
  if (task.status === 'failed') return 'error'
  if (task.status === 'completed') return 'success'
  if (task.status === 'queued') return 'warning'
  return 'info'
}

watch(
  () => authStore.isAuthenticated,
  (isAuthenticated) => {
    if (isAuthenticated) {
      backgroundAiStore.startPolling()
      return
    }

    backgroundAiStore.reset()
  },
  { immediate: true },
)

watch(
  () => tasks.value.map((task) => task.id).join(','),
  () => {
    expandedTaskIds.value = expandedTaskIds.value.filter((taskId) => tasks.value.some((task) => task.id === taskId))
  },
)
</script>
