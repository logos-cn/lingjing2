<template>
  <div class="page-grid columns-2">
    <SectionCard title="用户管理" subtitle="可新增用户、筛选账号、修改配额、重置密码、删除账号。">
      <template #header>
        <button class="btn btn-secondary btn-sm" type="button" @click="startCreate">新增用户</button>
      </template>

      <div class="field-grid" style="margin-bottom: 16px">
        <div class="field">
          <label>搜索用户</label>
          <input v-model="keyword" class="input" placeholder="按用户名过滤" />
        </div>
      </div>

      <div class="table-wrap">
        <table class="table">
          <thead>
            <tr>
              <th>用户</th>
              <th>角色</th>
              <th>状态</th>
              <th>额度</th>
              <th>操作</th>
            </tr>
          </thead>
          <tbody>
            <tr
              v-for="user in filteredUsers"
              :key="user.id"
              :class="{ 'table-row-active': mode === 'edit' && selectedUserId === user.id }"
            >
              <td>{{ user.username }}</td>
              <td>{{ user.role }}</td>
              <td>{{ user.status }}</td>
              <td>{{ user.dailyTokenUsed }} / {{ formatDailyTokenLimit(user.dailyTokenLimit) }}</td>
              <td>
                <div style="display: flex; gap: 8px; flex-wrap: wrap">
                  <button class="btn btn-ghost btn-sm" @click="selectUser(user.id)">编辑</button>
                  <button class="btn btn-danger btn-sm" @click="removeUser(user.id, user.username)">删除</button>
                </div>
              </td>
            </tr>
          </tbody>
        </table>
      </div>
    </SectionCard>

    <SectionCard
      :title="mode === 'create' ? '新增用户' : selectedUser ? `编辑用户：${selectedUser.username}` : '选择一个用户'"
      :subtitle="mode === 'create' ? '创建账号并设置角色、状态和每日额度。' : '修改角色、状态、额度，必要时直接重置密码。'"
    >
      <form v-if="mode === 'create'" class="field-grid" @submit.prevent="submit">
        <div class="field">
          <label>用户名</label>
          <input v-model="createForm.username" class="input" placeholder="3 到 50 个字符" />
        </div>
        <div class="field">
          <label>初始密码</label>
          <input v-model="createForm.password" class="input" type="password" placeholder="至少 8 位" />
        </div>
        <div class="field">
          <label>角色</label>
          <select v-model="createForm.role" class="select">
            <option value="user">普通用户</option>
            <option value="admin">管理员</option>
          </select>
        </div>
        <div class="field">
          <label>状态</label>
          <select v-model="createForm.status" class="select">
            <option value="active">正常</option>
            <option value="banned">封禁</option>
          </select>
        </div>
        <div class="field">
          <label>每日 Token 配额</label>
          <input v-model.number="createForm.dailyTokenLimit" class="input" type="number" min="0" />
          <div style="color: var(--text-secondary)">填 `0` 表示无限配额，不限制每日 Token 数。</div>
        </div>
        <div style="display: flex; gap: 8px; flex-wrap: wrap">
          <button class="btn btn-primary" :disabled="saving">{{ saving ? '创建中…' : '创建用户' }}</button>
          <button class="btn btn-secondary" type="button" @click="resetCreateForm">清空表单</button>
          <button v-if="selectedUserId" class="btn btn-ghost" type="button" @click="resumeEditing">返回编辑</button>
        </div>
      </form>

      <form v-else-if="selectedUser" class="field-grid" @submit.prevent="submit">
        <div class="field">
          <label>角色</label>
          <select v-model="editForm.role" class="select">
            <option value="user">普通用户</option>
            <option value="admin">管理员</option>
          </select>
        </div>
        <div class="field">
          <label>状态</label>
          <select v-model="editForm.status" class="select">
            <option value="active">正常</option>
            <option value="banned">封禁</option>
          </select>
        </div>
        <div class="field">
          <label>每日 Token 配额</label>
          <input v-model.number="editForm.dailyTokenLimit" class="input" type="number" min="0" />
          <div style="color: var(--text-secondary)">填 `0` 表示无限配额，不限制每日 Token 数。</div>
        </div>
        <div class="field">
          <label>重置密码</label>
          <input v-model="editForm.resetPassword" class="input" type="password" placeholder="留空则不修改密码" />
        </div>
        <div style="display: flex; gap: 8px; flex-wrap: wrap">
          <button class="btn btn-primary" :disabled="saving">{{ saving ? '保存中…' : '保存修改' }}</button>
          <button class="btn btn-secondary" type="button" @click="resetEditForm">恢复原值</button>
          <button class="btn btn-ghost" type="button" @click="startCreate">新增用户</button>
        </div>
      </form>

      <div v-else class="workspace-empty" style="padding: 0">左侧选择一个用户后即可编辑或重置密码。</div>
    </SectionCard>
  </div>
</template>

<script setup lang="ts">
import { computed, onMounted, reactive, ref, watch } from 'vue'

import SectionCard from '../components/SectionCard.vue'
import { useAdminStore } from '../stores/admin'
import { useUiStore } from '../stores/ui'

const DEFAULT_DAILY_TOKEN_LIMIT = 100000

const adminStore = useAdminStore()
const uiStore = useUiStore()
const keyword = ref('')
const saving = ref(false)
const mode = ref<'create' | 'edit'>('create')
const selectedUserId = ref<string | null>(null)

const createForm = reactive({
  username: '',
  password: '',
  role: 'user' as 'user' | 'admin',
  status: 'active' as 'active' | 'banned',
  dailyTokenLimit: DEFAULT_DAILY_TOKEN_LIMIT,
})

const editForm = reactive({
  role: 'user' as 'user' | 'admin',
  status: 'active' as 'active' | 'banned',
  dailyTokenLimit: DEFAULT_DAILY_TOKEN_LIMIT,
  resetPassword: '',
})

const filteredUsers = computed(() =>
  adminStore.users.filter((user) => user.username.toLowerCase().includes(keyword.value.trim().toLowerCase())),
)

const selectedUser = computed(() => adminStore.users.find((user) => user.id === selectedUserId.value) ?? null)

function formatDailyTokenLimit(value: number) {
  return value <= 0 ? '无限' : String(value)
}

watch(
  selectedUser,
  (user) => {
    if (!user) return
    hydrateEditForm(user)
  },
  { immediate: true },
)

onMounted(async () => {
  await adminStore.fetchUsers()
  if (adminStore.users.length > 0) {
    selectUser(adminStore.users[0].id)
  } else {
    startCreate()
  }
})

function hydrateEditForm(user: NonNullable<typeof selectedUser.value>) {
  editForm.role = user.role
  editForm.status = user.status
  editForm.dailyTokenLimit = user.dailyTokenLimit
  editForm.resetPassword = ''
}

function resetCreateForm() {
  createForm.username = ''
  createForm.password = ''
  createForm.role = 'user'
  createForm.status = 'active'
  createForm.dailyTokenLimit = DEFAULT_DAILY_TOKEN_LIMIT
}

function startCreate() {
  mode.value = 'create'
  resetCreateForm()
}

function selectUser(userId: string) {
  selectedUserId.value = userId
  mode.value = 'edit'
}

function resumeEditing() {
  if (!selectedUser.value) {
    return
  }

  mode.value = 'edit'
  hydrateEditForm(selectedUser.value)
}

function resetEditForm() {
  if (!selectedUser.value) {
    return
  }

  hydrateEditForm(selectedUser.value)
}

async function submit() {
  try {
    saving.value = true

    if (mode.value === 'create') {
      const created = await adminStore.createUser({
        username: createForm.username.trim(),
        password: createForm.password,
        role: createForm.role,
        status: createForm.status,
        dailyTokenLimit: createForm.dailyTokenLimit,
      })
      selectedUserId.value = created.id
      mode.value = 'edit'
      resetCreateForm()
      uiStore.pushToast({ tone: 'success', title: '用户已创建' })
      return
    }

    if (!selectedUser.value) {
      return
    }

    await adminStore.updateUser(selectedUser.value.id, {
      role: editForm.role,
      status: editForm.status,
      dailyTokenLimit: editForm.dailyTokenLimit,
      ...(editForm.resetPassword.trim() ? { resetPassword: editForm.resetPassword.trim() } : {}),
    })
    editForm.resetPassword = ''
    uiStore.pushToast({ tone: 'success', title: '用户信息已更新' })
  } catch (error) {
    uiStore.pushToast({ tone: 'error', title: mode.value === 'create' ? '创建失败' : '更新失败', body: error instanceof Error ? error.message : '请重试' })
  } finally {
    saving.value = false
  }
}

async function removeUser(userId: string, username: string) {
  if (!window.confirm(`确定删除用户 ${username} 吗？`)) {
    return
  }

  try {
    await adminStore.deleteUser(userId)
    const wasEditingDeletedUser = mode.value === 'edit' && selectedUserId.value === userId

    if (selectedUserId.value === userId) {
      selectedUserId.value = adminStore.users[0]?.id ?? null
    }

    if (wasEditingDeletedUser) {
      if (selectedUserId.value) {
        mode.value = 'edit'
      } else {
        startCreate()
      }
    }

    uiStore.pushToast({ tone: 'success', title: '用户已删除' })
  } catch (error) {
    uiStore.pushToast({ tone: 'error', title: '删除失败', body: error instanceof Error ? error.message : '请重试' })
  }
}
</script>
