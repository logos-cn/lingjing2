<template>
  <div class="auth-card">
    <h1>创建作者席位</h1>
    <p>注册后即可创建小说项目、导入 SillyTavern 预设，并在写作台中调用 AI 生成。</p>

    <form class="field-grid" @submit.prevent="submit">
      <div class="field">
        <label for="register-username">用户名</label>
        <input
          id="register-username"
          v-model="form.username"
          class="input"
          placeholder="至少 3 个字符"
          autocomplete="username"
        />
      </div>
      <div class="field">
        <label for="register-password">密码</label>
        <input
          id="register-password"
          v-model="form.password"
          class="input"
          type="password"
          placeholder="至少 8 个字符"
          autocomplete="new-password"
        />
      </div>
      <div class="field">
        <label for="register-invite-code">邀请码</label>
        <input
          id="register-invite-code"
          v-model="form.inviteCode"
          class="input"
          placeholder="当系统开启邀请注册时填写"
          autocomplete="off"
        />
      </div>
      <button class="btn btn-primary" :disabled="loading">{{ loading ? '创建中…' : '注册账号' }}</button>
      <RouterLink to="/login" class="btn btn-secondary">返回登录</RouterLink>
    </form>
  </div>
</template>

<script setup lang="ts">
import { reactive, ref } from 'vue'
import { RouterLink, useRouter } from 'vue-router'

import { useAuthStore } from '../stores/auth'
import { useUiStore } from '../stores/ui'

const authStore = useAuthStore()
const uiStore = useUiStore()
const router = useRouter()
const loading = ref(false)
const form = reactive({
  username: '',
  password: '',
  inviteCode: '',
})

async function submit() {
  if (!form.username.trim() || form.username.trim().length < 3) {
    uiStore.pushToast({ tone: 'warning', title: '用户名至少需要 3 个字符' })
    return
  }
  if (!form.password || form.password.length < 8) {
    uiStore.pushToast({ tone: 'warning', title: '密码至少需要 8 个字符' })
    return
  }
  try {
    loading.value = true
    await authStore.register(form)
    uiStore.pushToast({ tone: 'success', title: '注册成功' })
    await router.push('/novels')
  } catch (error) {
    uiStore.pushToast({ tone: 'error', title: '注册失败', body: error instanceof Error ? error.message : '请重试' })
  } finally {
    loading.value = false
  }
}
</script>
