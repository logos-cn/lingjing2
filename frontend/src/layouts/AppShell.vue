<template>
  <div class="shell" :class="{ 'shell--app-collapsed': uiStore.appSidebarCollapsed }">
    <button
      class="shell-edge-toggle"
      :class="{ 'is-collapsed': uiStore.appSidebarCollapsed }"
      type="button"
      :aria-label="uiStore.appSidebarCollapsed ? '展开导航' : '收起导航'"
      @click="uiStore.toggleAppSidebar()"
    >
      {{ uiStore.appSidebarCollapsed ? '›' : '‹' }}
    </button>

    <aside class="shell-sidebar">
      <div class="shell-sidebar__top">
        <div class="shell-brand">
          <div class="shell-brand__badge">灵</div>
          <div class="shell-brand__meta">
            <h1>灵境 2.0</h1>
            <p>墨夜书房</p>
          </div>
        </div>
      </div>

      <nav class="shell-nav">
        <RouterLink to="/novels" class="shell-nav__item">
          <span class="shell-nav__icon">书</span>
          <span class="shell-nav__label">我的作品</span>
        </RouterLink>
        <RouterLink to="/presets" class="shell-nav__item">
          <span class="shell-nav__icon">预</span>
          <span class="shell-nav__label">预设工坊</span>
        </RouterLink>
        <RouterLink to="/settings" class="shell-nav__item">
          <span class="shell-nav__icon">设</span>
          <span class="shell-nav__label">个人设置</span>
        </RouterLink>
        <RouterLink v-if="authStore.isAdmin" to="/admin" class="shell-nav__item">
          <span class="shell-nav__icon">管</span>
          <span class="shell-nav__label">管理后台</span>
        </RouterLink>
      </nav>

      <div class="shell-sidebar__footer">
        <div class="shell-user">
          <div class="shell-user__badge">
            <img v-if="authStore.user?.avatarUrl" :src="getAvatarSrc(authStore.user.avatarUrl)" alt="头像" />
            <span v-else>{{ (authStore.user?.nickname || authStore.user?.username || '访').slice(0, 1).toUpperCase() }}</span>
          </div>
          <div class="shell-user__meta">
            <strong>{{ authStore.user?.nickname || authStore.user?.username || '访客' }}</strong>
            <span>{{ authStore.user?.role === 'admin' ? '管理员' : '作者' }}</span>
          </div>
        </div>
        <button class="btn btn-secondary shell-logout" @click="logout">
          <span class="shell-nav__icon">退</span>
          <span class="shell-nav__label">退出登录</span>
        </button>
      </div>
    </aside>

    <div class="shell-main">
      <header class="topbar topbar--split">
        <div>
          <h2 class="topbar__title">{{ route.meta.title ?? pageTitle }}</h2>
          <p class="topbar__subtitle">{{ authStore.announcement || '让 AI 成为作者的笔。' }}</p>
          <NovelSectionNav v-if="activeNovelId" :novel-id="activeNovelId" />
        </div>
        <div class="topbar__actions">
          <div class="topbar-user">
            <span class="topbar-user__avatar">
              <img v-if="authStore.user?.avatarUrl" :src="getAvatarSrc(authStore.user.avatarUrl)" alt="头像" />
              <span v-else>{{ (authStore.user?.nickname || authStore.user?.username || '?').slice(0, 1).toUpperCase() }}</span>
            </span>
            <span class="topbar-user__name">{{ authStore.user?.nickname || authStore.user?.username || '未知' }}</span>
            <button class="btn btn-ghost btn-sm topbar-user__settings" @click="profileOpen = true" title="个人设置">⚙</button>
            <button class="btn btn-ghost btn-sm topbar-user__logout" @click="logout">退出</button>
          </div>
          <BackgroundAiStatus />
        </div>
      </header>
      <main class="shell-content">
        <slot />
      </main>
    </div>
  </div>
  <UserSettingsModal :open="profileOpen" @close="profileOpen = false" />
</template>

<script setup lang="ts">
import { computed, ref } from 'vue'
import { RouterLink, useRoute, useRouter } from 'vue-router'

import BackgroundAiStatus from '../components/BackgroundAiStatus.vue'
import NovelSectionNav from '../components/NovelSectionNav.vue'
import UserSettingsModal from '../components/UserSettingsModal.vue'
import { useAuthStore } from '../stores/auth'
import { useUiStore } from '../stores/ui'

const authStore = useAuthStore()
const uiStore = useUiStore()
const route = useRoute()
const router = useRouter()
const activeNovelId = computed(() => (typeof route.params.id === 'string' ? route.params.id : ''))
const profileOpen = ref(false)

function getAvatarSrc(path: string | null | undefined) {
  if (!path) return ''
  if (path.startsWith('data:') || path.startsWith('http')) return path
  return `http://112.124.59.54:13420${path.startsWith('/') ? '' : '/'}${path}`
}

const pageTitle = computed(() => {
  if (route.path.includes('/write')) return '写作工作台'
  if (route.path.includes('/novels/') && route.path.includes('/settings')) return '项目设置'
  if (route.path.includes('/ai-config')) return 'AI 设定'
  if (route.path.includes('/worldbook')) return '世界书'
  if (route.path.includes('/characters')) return '角色卡'
  if (route.path.includes('/events')) return '事件资料库'
  if (route.path.includes('/review')) return '抽取审核'
  if (route.path.includes('/presets')) return '预设工坊'
  if (route.path.includes('/settings')) return '个人设置'
  return '作品集'
})

async function logout() {
  await authStore.logout()
  await router.push('/login')
}
</script>
