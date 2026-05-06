<template>
  <AppDialog :open="open" title="个人设置" wide @close="handleClose">
    <div class="profile-modal">
      <!-- Avatar + Nickname Section -->
      <section class="profile-section">
        <h4 class="profile-section__title">个人信息</h4>
        <div class="profile-identity">
          <div class="profile-avatar" :class="{ 'has-image': hasAvatar }" @click="triggerFileInput">
            <img v-if="avatarPreview" :src="avatarPreview" alt="头像" />
            <span v-else>{{ displayInitial }}</span>
            <div class="profile-avatar__overlay">更换</div>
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
            <input
              ref="fileInput"
              type="file"
              accept="image/*"
              style="display:none"
              @change="onFilePicked"
            />
          </div>
        </div>
      </section>

      <!-- Cropper when image selected -->
      <section v-if="cropSrc" class="profile-section">
        <h4 class="profile-section__title">裁剪头像</h4>
        <div class="cropper-container">
          <Cropper
            ref="cropperRef"
            :src="cropSrc"
            :stencil-props="{ aspectRatio: 1, movable: true, resizable: true }"
            :stencil-size="{ width: 200, height: 200 }"
            image-restriction="stencil"
          />
        </div>
        <div class="cropper-actions">
          <button class="btn btn-secondary btn-sm" type="button" @click="cancelCrop">取消</button>
          <button class="btn btn-primary btn-sm" type="button" @click="confirmCrop">确认裁剪</button>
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
import { computed, reactive, ref, watch } from 'vue'
import { Cropper } from 'vue-advanced-cropper'
import 'vue-advanced-cropper/dist/style.css'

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
})

const fileInput = ref<HTMLInputElement>()
const cropperRef = ref<InstanceType<typeof Cropper>>()
const cropSrc = ref('')
const avatarPreview = ref('')
const pendingAvatarData = ref('')

const hasAvatar = computed(() => {
  return !!(avatarPreview.value || authStore.user?.avatarUrl)
})

const displayInitial = computed(() => {
  const name = form.nickname || authStore.user?.username || '?'
  return name.slice(0, 1).toUpperCase()
})

function getFullAvatarUrl(path: string | null | undefined) {
  if (!path) return ''
  if (path.startsWith('data:') || path.startsWith('http')) return path
  return `http://112.124.59.54:13420${path.startsWith('/') ? '' : '/'}${path}`
}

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

function triggerFileInput() {
  fileInput.value?.click()
}

function onFilePicked(event: Event) {
  const target = event.target as HTMLInputElement
  const file = target.files?.[0]
  if (!file) return

  const reader = new FileReader()
  reader.onload = () => {
    cropSrc.value = reader.result as string
    pendingAvatarData.value = ''
  }
  reader.readAsDataURL(file)

  // Reset input so same file can be re-selected
  target.value = ''
}

function cancelCrop() {
  cropSrc.value = ''
}

async function confirmCrop() {
  const cropper = cropperRef.value
  if (!cropper) return

  const result = cropper.getResult()
  if (!result?.canvas) {
    error.value = '裁剪失败，请重试'
    return
  }

  const dataUrl = result.canvas.toDataURL('image/png', 0.85)
  cropSrc.value = ''
  saving.value = true

  try {
    const { url } = await authApi.uploadAvatar(dataUrl)
    avatarPreview.value = getFullAvatarUrl(url)
    pendingAvatarData.value = url
    saved.value = true
    setTimeout(() => { saved.value = false }, 2000)
  } catch (err: unknown) {
    error.value = err instanceof Error ? err.message : '头像上传失败'
  } finally {
    saving.value = false
  }
}

function resetForm() {
  const user = authStore.user
  form.nickname = user?.nickname ?? ''
  avatarPreview.value = getFullAvatarUrl(user?.avatarUrl)
  pendingAvatarData.value = ''
  cropSrc.value = ''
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
      avatarUrl: pendingAvatarData.value || undefined,
    })
    // Refresh session so topbar picks up new avatar
    await authStore.ensureSession(true)
    saved.value = true
    setTimeout(() => {
      saved.value = false
      emit('close')
    }, 800)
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
