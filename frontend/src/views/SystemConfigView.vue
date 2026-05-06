<template>
  <div class="page-grid columns-2">
    <SectionCard title="核心配置" subtitle="维护模式、注册策略、邀请码、默认限流和公告的快捷入口。">
      <form class="field-grid" @submit.prevent="saveQuickConfig">
        <div class="field">
          <label>维护模式</label>
          <select v-model="quickForm.maintenanceMode" class="select">
            <option :value="false">关闭</option>
            <option :value="true">开启</option>
          </select>
        </div>
        <div class="field">
          <label>注册开关</label>
          <select v-model="quickForm.registrationOpen" class="select">
            <option :value="true">开启注册</option>
            <option :value="false">关闭注册</option>
          </select>
        </div>
        <div class="field">
          <label>注册模式</label>
          <select v-model="quickForm.registrationMode" class="select">
            <option value="open">公开注册</option>
            <option value="invite">邀请码注册</option>
          </select>
        </div>
        <div class="field">
          <label>邀请码</label>
          <input v-model="quickForm.inviteCode" class="input" placeholder="registration_mode=invite 时生效" />
        </div>
        <div class="field">
          <label>每分钟默认限流</label>
          <input v-model.number="quickForm.defaultRateLimit" class="input" type="number" min="1" />
        </div>
        <div class="field">
          <label>默认每日额度</label>
          <input v-model.number="quickForm.defaultDailyTokenLimit" class="input" type="number" min="0" />
          <div style="color: var(--text-secondary)">填 `0` 表示新用户默认无限配额。</div>
        </div>
        <div class="field">
          <label>默认模型</label>
          <input v-model="quickForm.defaultModel" class="input" />
        </div>
        <div class="field">
          <label>系统公告</label>
          <textarea v-model="quickForm.announcement" class="textarea"></textarea>
        </div>
        <button class="btn btn-primary" :disabled="savingQuick">{{ savingQuick ? '保存中…' : '保存快捷配置' }}</button>
      </form>
    </SectionCard>

    <SectionCard title="高级配置编辑" subtitle="按键名写入任意 JSON 配置，适合 models 列表等复杂值。">
      <form class="field-grid" @submit.prevent="submitAdvanced">
        <div class="field">
          <label>Key</label>
          <input v-model="advancedForm.key" class="input" />
        </div>
        <div class="field">
          <label>Description</label>
          <input v-model="advancedForm.description" class="input" />
        </div>
        <div class="field">
          <label>JSON Value</label>
          <textarea v-model="advancedForm.value" class="textarea mono"></textarea>
        </div>
        <div style="display: flex; gap: 8px; flex-wrap: wrap">
          <button class="btn btn-primary" :disabled="savingAdvanced">{{ savingAdvanced ? '保存中…' : '保存高级配置' }}</button>
          <button class="btn btn-secondary" type="button" @click="hydrateFromSelected">载入当前 Key</button>
        </div>
      </form>
    </SectionCard>

    <SectionCard title="当前配置表" subtitle="所有系统配置真实来自数据库。">
      <div class="table-wrap">
        <table class="table">
          <thead>
            <tr>
              <th>键</th>
              <th>值</th>
              <th>说明</th>
            </tr>
          </thead>
          <tbody>
            <tr v-for="item in adminStore.config" :key="item.id">
              <td>{{ item.key }}</td>
              <td><pre class="code-block">{{ JSON.stringify(item.value, null, 2) }}</pre></td>
              <td>{{ item.description }}</td>
            </tr>
          </tbody>
        </table>
      </div>
    </SectionCard>
  </div>
</template>

<script setup lang="ts">
import { onMounted, reactive, ref, watch } from 'vue'

import SectionCard from '../components/SectionCard.vue'
import { useAdminStore } from '../stores/admin'
import { useUiStore } from '../stores/ui'

const adminStore = useAdminStore()
const uiStore = useUiStore()
const savingQuick = ref(false)
const savingAdvanced = ref(false)

const quickForm = reactive({
  maintenanceMode: false,
  registrationOpen: true,
  registrationMode: 'open' as 'open' | 'invite',
  inviteCode: '',
  defaultRateLimit: 60,
  defaultDailyTokenLimit: 100000,
  defaultModel: 'deepseek-chat',
  announcement: '',
})

const advancedForm = reactive({
  key: 'available_models',
  description: 'Models visible to users in settings.',
  value: JSON.stringify(
    [
      { provider: 'deepseek', model: 'deepseek-chat', label: 'DeepSeek Chat' },
      { provider: 'openai', model: 'gpt-4.1-mini', label: 'GPT-4.1 Mini' },
    ],
    null,
    2,
  ),
})

onMounted(() => {
  void adminStore.fetchConfig()
})

watch(
  () => adminStore.config,
  (items) => {
    const read = <T,>(key: string, fallback: T) => (items.find((item) => item.key === key)?.value as T | undefined) ?? fallback
    quickForm.maintenanceMode = read('maintenance_mode', false)
    quickForm.registrationOpen = read('registration_open', true)
    quickForm.registrationMode = read('registration_mode', 'open')
    quickForm.inviteCode = read('invite_code', '')
    quickForm.defaultRateLimit = read('default_rate_limit', 60)
    quickForm.defaultDailyTokenLimit = read('default_daily_token_limit', 100000)
    quickForm.defaultModel = read('default_model', 'deepseek-chat')
    quickForm.announcement = read('system_announcement', '')
  },
  { immediate: true },
)

async function updateConfig(key: string, value: unknown, description: string) {
  await adminStore.updateConfig({ key, value, description })
}

async function saveQuickConfig() {
  try {
    savingQuick.value = true
    await Promise.all([
      updateConfig('maintenance_mode', quickForm.maintenanceMode, 'If true, only admins should access the system.'),
      updateConfig('registration_open', quickForm.registrationOpen, 'Whether public registration is available.'),
      updateConfig('registration_mode', quickForm.registrationMode, 'Registration mode: open or invite.'),
      updateConfig('invite_code', quickForm.inviteCode, 'Invite code required when registration_mode=invite.'),
      updateConfig('default_rate_limit', quickForm.defaultRateLimit, 'Default request rate limit per minute.'),
      updateConfig('default_daily_token_limit', quickForm.defaultDailyTokenLimit, 'Default daily token limit for new users.'),
      updateConfig('default_model', quickForm.defaultModel, 'Default model name for platform calls.'),
      updateConfig('system_announcement', quickForm.announcement, 'Banner text shown in the UI.'),
    ])
    uiStore.pushToast({ tone: 'success', title: '核心配置已保存' })
  } catch (error) {
    uiStore.pushToast({ tone: 'error', title: '保存失败', body: error instanceof Error ? error.message : '请重试' })
  } finally {
    savingQuick.value = false
  }
}

async function submitAdvanced() {
  try {
    savingAdvanced.value = true
    await adminStore.updateConfig({
      key: advancedForm.key,
      description: advancedForm.description,
      value: JSON.parse(advancedForm.value),
    })
    uiStore.pushToast({ tone: 'success', title: '高级配置已更新' })
  } catch (error) {
    uiStore.pushToast({ tone: 'error', title: '配置更新失败', body: error instanceof Error ? error.message : '请检查 JSON' })
  } finally {
    savingAdvanced.value = false
  }
}

function hydrateFromSelected() {
  const found = adminStore.config.find((item) => item.key === advancedForm.key)
  if (!found) return
  advancedForm.description = found.description
  advancedForm.value = JSON.stringify(found.value, null, 2)
}
</script>
