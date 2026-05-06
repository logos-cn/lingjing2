<template>
  <div class="worldbook-assistant-shell">
    <button class="worldbook-assistant-fab" type="button" :aria-expanded="open" @click="open = !open">
      {{ open ? '收起' : 'AI' }}
    </button>

    <div v-if="open" class="worldbook-assistant-panel">
      <div class="worldbook-assistant-panel__header">
        <div>
          <strong>世界书助手</strong>
          <p>你说需求，我来直接整理词条。</p>
        </div>
        <button class="btn btn-ghost btn-sm" type="button" @click="open = false">关闭</button>
      </div>

      <div class="worldbook-assistant-messages">
        <div
          v-for="message in messages"
          :key="message.id"
          class="worldbook-assistant-message"
          :class="{ 'is-user': message.role === 'user' }"
        >
          <strong>{{ message.role === 'user' ? '你' : '助手' }}</strong>
          <p>{{ message.content }}</p>
        </div>
      </div>

      <form class="worldbook-assistant-form" @submit.prevent="submit">
        <textarea
          v-model="input"
          class="textarea"
          :disabled="submitting"
          placeholder="比如：补一组清朝后宫职位设定；把冷宫条目写得更清楚；新增一条时代背景。"
        ></textarea>
        <button class="btn btn-primary" :disabled="submitting || !input.trim()">
          {{ submitting ? '整理中…' : '发送给助手' }}
        </button>
      </form>
    </div>
  </div>
</template>

<script setup lang="ts">
import { ref } from 'vue'

import { askWorldbookAssistant } from '../api/novels'
import { useBackgroundAiStore } from '../stores/background-ai'
import { useUiStore } from '../stores/ui'
import type { WorldbookAssistantResult } from '../types/models'

const props = defineProps<{
  novelId: string
  novelTitle: string
}>()

const emit = defineEmits<{
  (event: 'updated'): void
}>()

const backgroundAiStore = useBackgroundAiStore()
const uiStore = useUiStore()

const open = ref(false)
const input = ref('')
const submitting = ref(false)
const messages = ref<Array<{ id: string; role: 'user' | 'assistant'; content: string }>>([
  {
    id: 'assistant-welcome',
    role: 'assistant',
    content: '我可以直接帮你补充、改写或整理世界书条目。你只要说清楚想补什么、改什么就行。',
  },
])

function buildAssistantReply(result: WorldbookAssistantResult) {
  if (result.items.length === 0) {
    return result.reply
  }

  const changes = result.items
    .map((item) => `${item.action === 'create' ? '新增' : item.action === 'update' ? '更新' : '删除'}「${item.name}」`)
    .join('，')

  return `${result.reply}\n\n本次处理：${changes}`
}

async function submit() {
  const message = input.value.trim()
  if (!message) {
    return
  }

  messages.value.push({
    id: crypto.randomUUID(),
    role: 'user',
    content: message,
  })

  input.value = ''
  open.value = true

  const taskId = backgroundAiStore.startLocalTask({
    kind: 'worldbook-assistant',
    novelId: props.novelId,
    novelTitle: props.novelTitle,
    chapterId: '',
    chapterTitle: '世界书',
  })

  try {
    submitting.value = true
    const result = await askWorldbookAssistant(props.novelId, { message })
    const reply = buildAssistantReply(result)

    messages.value.push({
      id: crypto.randomUUID(),
      role: 'assistant',
      content: reply,
    })

    backgroundAiStore.appendLocalTaskPreview(taskId, reply)
    backgroundAiStore.completeLocalTask(taskId, `已处理 ${result.items.length} 条世界书内容。`)
    uiStore.pushToast({
      tone: 'success',
      title: '世界书已更新',
      body: result.items.length > 0 ? `这次整理了 ${result.items.length} 条内容。` : '这次没有改动现有条目。',
    })
    emit('updated')
  } catch (error) {
    const messageText = error instanceof Error ? error.message : '请稍后重试'
    messages.value.push({
      id: crypto.randomUUID(),
      role: 'assistant',
      content: `这次没能完成整理：${messageText}`,
    })
    backgroundAiStore.failLocalTask(taskId, messageText)
    uiStore.pushToast({
      tone: 'error',
      title: '世界书助手暂时不可用',
      body: messageText,
    })
  } finally {
    submitting.value = false
    backgroundAiStore.setPanelOpen(true)
  }
}
</script>
