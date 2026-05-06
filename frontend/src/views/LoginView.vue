<template>
  <div class="auth-card">
    <h1>回到书桌</h1>
    <p>登录后继续你的长篇创作、预设配置与抽取审核工作流。</p>

    <form class="field-grid" @submit.prevent="submit">
      <div class="field">
        <label for="login-username">用户名</label>
        <input
          id="login-username"
          v-model="form.username"
          class="input"
          placeholder="请输入用户名"
          autocomplete="username"
        />
      </div>
      <div class="field">
        <label for="login-password">密码</label>
        <input
          id="login-password"
          v-model="form.password"
          class="input"
          type="password"
          placeholder="请输入密码"
          autocomplete="current-password"
        />
      </div>
      <button class="btn btn-primary" :disabled="loading">{{ loading ? '登录中…' : '登录' }}</button>
      <RouterLink to="/register" class="btn btn-secondary">注册新账号</RouterLink>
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
})

async function submit() {
  if (!form.username.trim() || !form.password) {
    uiStore.pushToast({ tone: 'warning', title: '请输入用户名和密码' })
    return
  }
  try {
    loading.value = true
    await authStore.login(form)
    uiStore.pushToast({ tone: 'success', title: '登录成功' })
    await router.push(authStore.isAdmin ? '/admin' : '/novels')
  } catch (error) {
    uiStore.pushToast({ tone: 'error', title: '登录失败', body: error instanceof Error ? error.message : '请重试' })
  } finally {
    loading.value = false
  }
}
</script>
