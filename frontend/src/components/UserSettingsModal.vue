<template>
  <AppDialog :open="open" title="个人设置" @close="handleClose">
    <div class="profile-modal">
      <!-- Avatar + Nickname Section -->
      <section class="profile-section">
        <h4 class="profile-section__title">个人信息</h4>
        <div class="profile-identity">
          <div class="profile-avatar" :class="{ 'has-image': form.avatarUrl }">
            <img v-if="form.avatarUrl" :src="form.avatarUrl" alt="头像" />
            <span v-else>{{ displayInitial }}</span>
          </div>
          <div class="profile-identity__fields">
            <label class="field">
              <span>昵称</span>
              <input
                v-model="form.nickname"
                class="input"
                placeholder="设置昵称（最多30字）"
                maxlength="30"
              />
            </label>
            <label class="field">
              <span>头像链接</span>
              <input
                v-model="form.avatarUrl"
                class="input"
                placeholder="https://..."
              />
            </label>
          </div>
        </div>
      </section>

      <!-- Stats Section -->
      <section class="profile-section">
        <h4 class="profile-section__title">使用统计</h4>
        <div class="profile-stats">
          <div class="stat-card">
            <strong>{{ stats.cumulativeTokens.toLocaleString() }}</strong>
            <span>累计消耗 Token</span>
          </div>
          <div class="stat-card">
            <strong>{{ stats.totalRequests.toLocaleString() }}</strong>
            <span>AI 请求次数</span>
          </div>
          <div class="stat-card">
            <strong>{{ stats.cumulativeOutputTokens.toLocaleString() }}</strong>
            <span>AI 输出 Token</span>
          </div>
          <div class="stat-card">
            <strong>{{ formatChars(stats.estimatedAiChars) }}</strong>
            <span>估算 AI 生成字数</span>
          </div>
        </div>
      </section>

      <!-- Actions -->
      <div class="profile-actions">
        <button class="btn btn-secondary" type="button" @click="handleClose">取消</button>
        <button
          class="btn btn-primary"
          type="button"
          :disabled="saving"
          @click="handleSave"
        >
          {{ saving ? '保存中...' : '保存' }}
        </button>
      </div>

      <p v-if="error" class="profile-error">{{ error }}</p>
      <p v-if="saved" class="profile-saved">已保存</p>
    </div>
  </AppDialog>
</template>

<script setup lang="ts">
import { computed, onMounted, reactive, ref, watch } from 'vue'

import * as authApi from '../api/auth'
import { useAuthStore } from '../stores/auth'
import AppDialog from './AppDialog.vue'

const props = defineProps<{
  open: boolean
}>()

const emit = defineEmits<{
  close: []
}>()

const authStore = useAuthStore()
const saving = ref(false)
const saved = ref(false)
const error = ref('')
const stats = reactive({
  cumulativeTokens: 0,
  cumulativeOutputTokens: 0,
  estimatedAiChars: 0,
  totalRequests: 0,
})

const form = reactive({
  nickname: '',
  avatarUrl: '',
})

const displayInitial = computed(() => {
  const name = form.nickname || authStore.user?.username || '?'
  return name.slice(0, 1).toUpperCase()
})

function formatChars(count: number) {
  if (count >= 10_000) {
    return `${(count / 10_000).toFixed(1)} 万字`
  }
  if (count >= 1_000) {
    return `${(count / 1_000).toFixed(1)} 千字`
  }
  return `${count} 字`
}

async function loadStats() {
  try {
    const data = await authApi.getStats()
    stats.cumulativeTokens = data.cumulativeTokens
    stats.cumulativeOutputTokens = data.cumulativeOutputTokens
    stats.estimatedAiChars = data.estimatedAiChars
    stats.totalRequests = data.totalRequests
  } catch {
    // stats stay at 0
  }
}

function resetForm() {
  const user = authStore.user
  form.nickname = user?.nickname ?? ''
  form.avatarUrl = user?.avatarUrl ?? ''
  error.value = ''
  saved.value = false
}

watch(
  () => props.open,
  (val) => {
    if (val) {
      resetForm()
      loadStats()
    }
  },
)

async function handleSave() {
  error.value = ''
  saved.value = false
  saving.value = true

  try {
    await authStore.updateProfile({
      nickname: form.nickname.trim() || null,
      avatarUrl: form.avatarUrl.trim() || null,
    })
    saved.value = true
    setTimeout(() => {
      saved.value = false
    }, 2000)
  } catch (err: unknown) {
    error.value = err instanceof Error ? err.message : '保存失败'
  } finally {
    saving.value = false
  }
}

function handleClose() {
  emit('close')
}
</script>
