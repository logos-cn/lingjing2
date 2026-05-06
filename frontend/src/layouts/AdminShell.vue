<template>
  <div class="shell shell-admin">
    <aside class="shell-sidebar">
      <div class="shell-brand">
        <div class="shell-brand__badge">管</div>
        <div>
          <h1>系统后台</h1>
          <p>Lingjing Control</p>
        </div>
      </div>

      <nav class="shell-nav">
        <RouterLink to="/admin" class="shell-nav__item">仪表盘</RouterLink>
        <RouterLink to="/admin/users" class="shell-nav__item">用户管理</RouterLink>
        <RouterLink to="/admin/apikeys" class="shell-nav__item">Key 池管理</RouterLink>
        <RouterLink to="/admin/usage" class="shell-nav__item">用量统计</RouterLink>
        <RouterLink to="/admin/audit" class="shell-nav__item">审计日志</RouterLink>
        <RouterLink to="/admin/config" class="shell-nav__item">系统配置</RouterLink>
      </nav>
    </aside>

    <div class="shell-main">
      <header class="topbar topbar--split">
        <div>
          <h2 class="topbar__title">管理员工作台</h2>
          <p class="topbar__subtitle">真实消费后端统计、用户、Key 池与系统配置。</p>
        </div>
        <div class="topbar__actions">
          <BackgroundAiStatus />
          <div class="topbar-user">
            <strong>{{ authStore.user?.username ?? '管理员' }}</strong>
            <span>{{ authStore.user?.role === 'admin' ? '管理员账号' : '当前用户' }}</span>
          </div>
          <button class="btn btn-secondary" @click="logout">退出登录</button>
        </div>
      </header>
      <main class="shell-content">
        <slot />
      </main>
    </div>
  </div>
</template>

<script setup lang="ts">
import { RouterLink, useRouter } from 'vue-router'

import BackgroundAiStatus from '../components/BackgroundAiStatus.vue'
import { useAuthStore } from '../stores/auth'

const authStore = useAuthStore()
const router = useRouter()

async function logout() {
  await authStore.logout()
  await router.push('/login')
}
</script>
