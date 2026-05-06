<template>
  <div class="manual-extract">
    <div class="manual-extract__copy">
      <strong>整本手动抽取{{ targetLabel }}</strong>
      <span>会按全书章节重新整理资料，完成后直接告诉你本次改了什么，你可以当场决定是否接收。</span>
    </div>

    <div class="manual-extract__controls">
      <button class="btn btn-secondary btn-sm" type="button" :disabled="submitting" @click="submit">
        {{ submitting ? '正在整理全书…' : `抽取整本${targetLabel}` }}
      </button>
    </div>
  </div>

  <Teleport to="body">
    <Transition name="dialog">
    <div v-if="reviewResult" class="dialog-backdrop" @click.self="closeDialog">
      <div class="dialog-card dialog-card--wide">
        <div class="dialog-card__header">
          <div>
            <h3>{{ targetLabel }}抽取结果</h3>
            <p>这次已经按整本书重新整理资料。你先看改动摘要，再决定是否接收。</p>
          </div>
          <button class="btn btn-ghost btn-sm" type="button" @click="closeDialog">关闭</button>
        </div>

        <div class="field-grid">
          <div style="display: flex; gap: 8px; flex-wrap: wrap">
            <span class="status-badge" data-tone="info">已处理 {{ reviewResult.processedChapters }} 章</span>
            <span class="status-badge" data-tone="warning">跳过空章 {{ reviewResult.skippedChapters }} 章</span>
            <span class="status-badge" data-tone="success">复用旧结果 {{ reviewResult.reusedChapters }} 章</span>
            <span class="status-badge" :data-tone="reviewResult.pendingChanges > 0 ? 'warning' : 'success'">
              待接收 {{ reviewResult.pendingChanges }} 条
            </span>
          </div>

          <div v-if="reviewResult.failedChapters.length > 0" class="panel-note">
            <strong>以下章节本次没有处理成功</strong>
            <p>{{ reviewResult.failedChapters.join('、') }}</p>
          </div>

          <div v-if="reviewResult.items.length > 0" class="table-wrap">
            <table class="table">
              <thead>
                <tr>
                  <th>条目</th>
                  <th>改动</th>
                  <th>来源章节</th>
                  <th>摘要</th>
                </tr>
              </thead>
              <tbody>
                <tr v-for="item in reviewResult.items" :key="item.changeId">
                  <td>{{ item.title }}</td>
                  <td>{{ changeTypeLabel(item.changeType) }}</td>
                  <td>{{ item.chapterTitle }}</td>
                  <td class="cell-clamp">{{ item.summary || '本次主要是字段整理或补齐。' }}</td>
                </tr>
              </tbody>
            </table>
          </div>
          <div v-else class="workspace-empty" style="padding: 0">这次没有发现新的可更新内容。</div>

          <div style="display: flex; gap: 8px; flex-wrap: wrap; justify-content: flex-end">
            <button class="btn btn-secondary" type="button" :disabled="accepting" @click="closeDialog">先保留，稍后再看</button>
            <button
              class="btn btn-primary"
              type="button"
              :disabled="accepting || pendingChangeIds.length === 0"
              @click="acceptAll"
            >
              {{ accepting ? '正在接收…' : pendingChangeIds.length > 0 ? `接受这 ${pendingChangeIds.length} 条更新` : '没有可接收内容' }}
            </button>
          </div>
        </div>
      </div>
    </div>
    </Transition>
  </Teleport>
</template>

<script setup lang="ts">
import { computed, ref } from 'vue'

import { useBackgroundAiStore } from '../stores/background-ai'
import { useExtractionStore } from '../stores/extraction'
import { useUiStore } from '../stores/ui'
import type { ManualExtractionResult } from '../types/models'

const props = defineProps<{
  novelId: string
  targetLabel: string
  entityType: ManualExtractionResult['entityType']
}>()

const emit = defineEmits<{
  (event: 'updated'): void
}>()

const extractionStore = useExtractionStore()
const backgroundAiStore = useBackgroundAiStore()
const uiStore = useUiStore()

const reviewResult = ref<ManualExtractionResult | null>(null)
const submitting = ref(false)
const accepting = ref(false)

const pendingChangeIds = computed(() =>
  (reviewResult.value?.items ?? [])
    .map((item) => item.changeId)
    .filter((changeId) => extractionStore.changes.find((change) => change.id === changeId)?.status === 'pending'),
)

function changeTypeLabel(changeType: ManualExtractionResult['items'][number]['changeType']) {
  if (changeType === 'create') return '新增'
  if (changeType === 'conflict') return '需要确认'
  return '更新'
}

function closeDialog() {
  reviewResult.value = null
}

async function submit() {
  try {
    submitting.value = true
    backgroundAiStore.setPanelOpen(true)
    const result = await extractionStore.runManual(props.novelId, props.entityType)

    if (result.items.length === 0) {
      reviewResult.value = null
      uiStore.pushToast({
        tone: result.reusedChapters > 0 ? 'info' : 'success',
        title: `${props.targetLabel}抽取完成`,
        body:
          result.reusedChapters > 0
            ? `这次没有新增需要处理的章节，已复用 ${result.reusedChapters} 章的旧抽取结果。`
            : '这次没有发现新的可更新内容。',
      })
      emit('updated')
      return
    }

    reviewResult.value = result
    uiStore.pushToast({
      tone: 'success',
      title: `${props.targetLabel}抽取完成`,
      body: `这次整理出了 ${result.items.length} 条变化，请决定是否接收。`,
    })
    emit('updated')
  } catch (error) {
    uiStore.pushToast({
      tone: 'error',
      title: '整本抽取失败',
      body: error instanceof Error ? error.message : '请稍后重试',
    })
  } finally {
    submitting.value = false
  }
}

async function acceptAll() {
  if (pendingChangeIds.value.length === 0) {
    closeDialog()
    return
  }

  try {
    accepting.value = true
    await extractionStore.batch(props.novelId, 'accept', pendingChangeIds.value)
    uiStore.pushToast({
      tone: 'success',
      title: `${props.targetLabel}已更新`,
      body: `已接收 ${pendingChangeIds.value.length} 条内容。`,
    })
    closeDialog()
    emit('updated')
  } catch (error) {
    uiStore.pushToast({
      tone: 'error',
      title: '接收失败',
      body: error instanceof Error ? error.message : '请稍后重试',
    })
  } finally {
    accepting.value = false
  }
}
</script>
