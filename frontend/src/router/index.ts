import { createRouter, createWebHistory } from 'vue-router'

import { pinia } from '../stores'
import { useAuthStore } from '../stores/auth'
import AdminDashboardView from '../views/AdminDashboardView.vue'
import ApiKeyManageView from '../views/ApiKeyManageView.vue'
import AuditLogView from '../views/AuditLogView.vue'
import CharacterView from '../views/CharacterView.vue'
import EventLibraryView from '../views/EventLibraryView.vue'
import ExtractionReviewView from '../views/ExtractionReviewView.vue'
import LoginView from '../views/LoginView.vue'
import NovelAiConfigView from '../views/NovelAiConfigView.vue'
import NovelCreateView from '../views/NovelCreateView.vue'
import NovelListView from '../views/NovelListView.vue'
import NovelSettingsView from '../views/NovelSettingsView.vue'
import NovelWriteView from '../views/NovelWriteView.vue'
import PresetEditView from '../views/PresetEditView.vue'
import PresetListView from '../views/PresetListView.vue'
import RegisterView from '../views/RegisterView.vue'
import SystemConfigView from '../views/SystemConfigView.vue'
import UsageStatsView from '../views/UsageStatsView.vue'
import UserManageView from '../views/UserManageView.vue'
import UserSettingsView from '../views/UserSettingsView.vue'
import WorldBookView from '../views/WorldBookView.vue'

import { patchRouterForViewTransitions } from '../utils/view-transition'

const router = createRouter({
  history: createWebHistory(),
  routes: [
    {
      path: '/',
      redirect: '/novels',
    },
    {
      path: '/login',
      component: LoginView,
      meta: { layout: 'auth', guestOnly: true },
    },
    {
      path: '/register',
      component: RegisterView,
      meta: { layout: 'auth', guestOnly: true },
    },
    {
      path: '/novels',
      component: NovelListView,
      meta: { requiresAuth: true, layout: 'app' },
    },
    {
      path: '/novels/new',
      component: NovelCreateView,
      meta: { requiresAuth: true, layout: 'app' },
    },
    {
      path: '/novels/:id/write',
      component: NovelWriteView,
      meta: { requiresAuth: true, layout: 'app' },
    },
    {
      path: '/novels/:id/settings',
      component: NovelSettingsView,
      meta: { requiresAuth: true, layout: 'app' },
    },
    {
      path: '/novels/:id/ai-config',
      component: NovelAiConfigView,
      meta: { requiresAuth: true, layout: 'app' },
    },
    {
      path: '/novels/:id/worldbook',
      component: WorldBookView,
      meta: { requiresAuth: true, layout: 'app' },
    },
    {
      path: '/novels/:id/characters',
      component: CharacterView,
      meta: { requiresAuth: true, layout: 'app' },
    },
    {
      path: '/novels/:id/events',
      component: EventLibraryView,
      meta: { requiresAuth: true, layout: 'app' },
    },
    {
      path: '/novels/:id/review',
      component: ExtractionReviewView,
      meta: { requiresAuth: true, layout: 'app' },
    },
    {
      path: '/presets',
      component: PresetListView,
      meta: { requiresAuth: true, layout: 'app' },
    },
    {
      path: '/presets/:id/edit',
      component: PresetEditView,
      meta: { requiresAuth: true, layout: 'app' },
    },
    {
      path: '/settings',
      component: UserSettingsView,
      meta: { requiresAuth: true, layout: 'app' },
    },
    {
      path: '/admin',
      component: AdminDashboardView,
      meta: { requiresAuth: true, requiresAdmin: true, layout: 'admin' },
    },
    {
      path: '/admin/users',
      component: UserManageView,
      meta: { requiresAuth: true, requiresAdmin: true, layout: 'admin' },
    },
    {
      path: '/admin/apikeys',
      component: ApiKeyManageView,
      meta: { requiresAuth: true, requiresAdmin: true, layout: 'admin' },
    },
    {
      path: '/admin/usage',
      component: UsageStatsView,
      meta: { requiresAuth: true, requiresAdmin: true, layout: 'admin' },
    },
    {
      path: '/admin/audit',
      component: AuditLogView,
      meta: { requiresAuth: true, requiresAdmin: true, layout: 'admin' },
    },
    {
      path: '/admin/config',
      component: SystemConfigView,
      meta: { requiresAuth: true, requiresAdmin: true, layout: 'admin' },
    },
  ],
})

router.beforeEach(async (to) => {
  const authStore = useAuthStore(pinia)

  if (to.meta.requiresAuth || to.meta.guestOnly) {
    await authStore.ensureSession()
  }

  if (to.meta.requiresAuth && !authStore.isAuthenticated) {
    return '/login'
  }

  if (to.meta.guestOnly && authStore.isAuthenticated) {
    return authStore.isAdmin ? '/admin' : '/novels'
  }

  if (to.meta.requiresAdmin && !authStore.isAdmin) {
    return '/novels'
  }

  return true
})

patchRouterForViewTransitions(router as any)

export { router }
