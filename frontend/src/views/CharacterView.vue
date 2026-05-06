<template>
  <div class="page-grid">
    <SectionCard title="角色卡资料库" subtitle="支持筛选、批量确认、批量状态整理，并且可以按当前作品自定义角色字段。">
      <template #header>
        <div class="panel-toolbar">
          <ManualExtractionTrigger :novel-id="novelId" target-label="角色卡" entity-type="character" @updated="reloadData" />
          <div class="panel-toolbar__actions">
            <button class="btn btn-primary btn-sm" @click="openCreateDialog">新增角色卡</button>
            <button class="btn btn-secondary btn-sm" @click="openTemplateDialog">编辑模板</button>
            <button class="btn btn-secondary btn-sm" :disabled="selectedIds.length === 0" @click="batchConfirm">批量确认</button>
            <button class="btn btn-ghost btn-sm" :disabled="selectedIds.length === 0" @click="batchUpdateStatus">批量改状态</button>
          </div>
        </div>
      </template>

      <div class="field-grid" style="margin-bottom: 16px">
        <div class="field">
          <label>搜索</label>
          <input v-model="filters.keyword" class="input" placeholder="按姓名、别名、描述或自定义资料筛选" />
        </div>
        <div class="field">
          <label>状态</label>
          <select v-model="filters.status" class="select">
            <option value="">全部状态</option>
            <option value="unknown">未知</option>
            <option value="active">活跃</option>
            <option value="deceased">已死亡</option>
            <option value="departed">已离场</option>
          </select>
        </div>
        <div class="field">
          <label>确认状态</label>
          <select v-model="filters.confirmed" class="select">
            <option value="all">全部</option>
            <option value="confirmed">已确认</option>
            <option value="pending">待确认</option>
          </select>
        </div>
        <div class="field">
          <label>批量目标状态</label>
          <select v-model="batchStatus" class="select">
            <option value="unknown">未知</option>
            <option value="active">活跃</option>
            <option value="deceased">已死亡</option>
            <option value="departed">已离场</option>
          </select>
        </div>
      </div>

      <div class="table-wrap">
        <table class="table">
          <thead>
            <tr>
              <th>
                <input type="checkbox" :checked="allVisibleSelected" @change="toggleSelectAll(($event.target as HTMLInputElement).checked)" />
              </th>
              <th>角色</th>
              <th>人物描述</th>
              <th>状态</th>
              <th>补充资料</th>
              <th>操作</th>
            </tr>
          </thead>
          <tbody v-if="loading">
            <tr v-for="n in 4" :key="'skel-'+n">
              <td colspan="6"><div class="skeleton skeleton--row" /></td>
            </tr>
          </tbody>
          <tbody v-else-if="filteredCharacters.length">
            <tr v-for="character in filteredCharacters" :key="character.id">
              <td><input v-model="selectedIds" type="checkbox" :value="character.id" /></td>
              <td>
                <div class="entity-cell">
                  <strong>{{ character.name }}</strong>
                  <span v-if="countLockedFields(character) > 0" class="entity-cell__meta">已锁定 {{ countLockedFields(character) }} 项</span>
                </div>
              </td>
              <td class="cell-clamp">{{ character.description || character.personality || '暂未填写' }}</td>
              <td>{{ statusLabel(character.status) }}</td>
              <td class="cell-clamp">{{ summarizeExtraProfile(character) }}</td>
              <td>
                <div style="display: flex; gap: 8px; flex-wrap: wrap">
                  <button class="btn btn-ghost btn-sm" @click="editCharacter(character)">编辑</button>
                  <button class="btn btn-danger btn-sm" @click="removeCharacter(character.id)">删除</button>
                  <button v-if="!character.isConfirmed" class="btn btn-secondary btn-sm" @click="confirmCharacter(character.id)">确认</button>
                </div>
              </td>
            </tr>
          </tbody>
          <tbody v-else>
            <tr><td colspan="6" style="text-align: center; padding: 24px; color: #666">暂无角色卡。保存章节后 AI 将自动抽取，也可以手动创建。</td></tr>
          </tbody>
        </table>
      </div>
    </SectionCard>
  </div>

  <Teleport to="body">
    <Transition name="dialog">
    <div v-if="editorOpen" class="dialog-backdrop" @click.self="closeDialog">
      <div class="dialog-card dialog-card--wide">
        <div class="dialog-card__header">
          <div>
            <h3>{{ editingCharacterId ? '编辑角色卡' : '新增角色卡' }}</h3>
            <p>这里的字段会跟随当前作品的角色卡模板变化，新加字段会自动应用到这本书的全部角色。锁定后，这个字段不会被保存修改、批量更新或抽取审核覆盖。</p>
          </div>
          <button class="btn btn-ghost btn-sm" type="button" @click="closeDialog">关闭</button>
        </div>

        <form class="field-grid" @submit.prevent="submit">
          <div class="field">
            <div class="field-label-inline">
              <label>姓名</label>
              <button class="btn btn-ghost btn-sm field-lock-toggle" :class="{ 'is-locked': isFieldLocked('name') }" type="button" @click="toggleFieldLock('name')">
                {{ isFieldLocked('name') ? '已锁定' : '未锁定' }}
              </button>
            </div>
            <input v-model="form.name" class="input" :disabled="isFieldLocked('name')" />
          </div>
          <div class="field">
            <div class="field-label-inline">
              <label>别名（逗号分隔）</label>
              <button class="btn btn-ghost btn-sm field-lock-toggle" :class="{ 'is-locked': isFieldLocked('aliases') }" type="button" @click="toggleFieldLock('aliases')">
                {{ isFieldLocked('aliases') ? '已锁定' : '未锁定' }}
              </button>
            </div>
            <input v-model="form.aliases" class="input" :disabled="isFieldLocked('aliases')" />
          </div>
          <div class="field">
            <div class="field-label-inline">
              <label>人物描述</label>
              <button
                class="btn btn-ghost btn-sm field-lock-toggle"
                :class="{ 'is-locked': isFieldLocked('description') }"
                type="button"
                @click="toggleFieldLock('description')"
              >
                {{ isFieldLocked('description') ? '已锁定' : '未锁定' }}
              </button>
            </div>
            <textarea v-model="form.description" class="textarea" :disabled="isFieldLocked('description')"></textarea>
          </div>
          <div class="field">
            <div class="field-label-inline">
              <label>性格</label>
              <button class="btn btn-ghost btn-sm field-lock-toggle" :class="{ 'is-locked': isFieldLocked('personality') }" type="button" @click="toggleFieldLock('personality')">
                {{ isFieldLocked('personality') ? '已锁定' : '未锁定' }}
              </button>
            </div>
            <input v-model="form.personality" class="input" :disabled="isFieldLocked('personality')" />
          </div>
          <div class="field">
            <div class="field-label-inline">
              <label>状态</label>
              <button class="btn btn-ghost btn-sm field-lock-toggle" :class="{ 'is-locked': isFieldLocked('status') }" type="button" @click="toggleFieldLock('status')">
                {{ isFieldLocked('status') ? '已锁定' : '未锁定' }}
              </button>
            </div>
            <select v-model="form.status" class="select" :disabled="isFieldLocked('status')">
              <option value="unknown">未知</option>
              <option value="active">活跃</option>
              <option value="deceased">已死亡</option>
              <option value="departed">已离场</option>
            </select>
          </div>

          <template v-for="field in extraTemplateFields" :key="field.key">
            <div class="field">
              <div class="field-label-inline">
                <label>{{ field.label }}</label>
                <button class="btn btn-ghost btn-sm field-lock-toggle" :class="{ 'is-locked': isFieldLocked(field.key) }" type="button" @click="toggleFieldLock(field.key)">
                  {{ isFieldLocked(field.key) ? '已锁定' : '未锁定' }}
                </button>
              </div>
              <textarea
                v-if="field.kind === 'multi_line'"
                v-model="form.extraProfile[field.key]"
                class="textarea"
                :disabled="isFieldLocked(field.key)"
              ></textarea>
              <input v-else v-model="form.extraProfile[field.key]" class="input" :disabled="isFieldLocked(field.key)" />
            </div>
          </template>

          <div style="display: flex; gap: 8px; flex-wrap: wrap; justify-content: flex-end">
            <button class="btn btn-secondary" type="button" @click="closeDialog">取消</button>
            <button class="btn btn-primary">{{ editingCharacterId ? '保存修改' : '保存角色' }}</button>
          </div>
        </form>
      </div>
    </div>
    </Transition>
  </Teleport>

  <Teleport to="body">
    <Transition name="dialog">
    <div v-if="templateEditorOpen" class="dialog-backdrop" @click.self="closeTemplateDialog">
      <div class="dialog-card dialog-card--wide">
        <div class="dialog-card__header">
          <div>
            <h3>编辑角色卡模板</h3>
            <p>默认字段是系统内置的，只影响当前这本书。你新增或删掉的字段，会同步到这本书的全部角色卡里。</p>
          </div>
          <button class="btn btn-ghost btn-sm" type="button" @click="closeTemplateDialog">关闭</button>
        </div>

        <div class="field-grid">
          <div class="panel-note">
            <strong>默认字段</strong>
            <p>{{ builtInTemplateLabels }}</p>
          </div>

          <div v-if="templateDraftExtras.length > 0" class="template-field-list">
            <div v-for="field in templateDraftExtras" :key="field.key" class="template-field-item">
              <div class="field">
                <label>字段名称</label>
                <input v-model="field.label" class="input" placeholder="例如：性别 / 口头禅 / 常用武器" />
              </div>
              <div class="field">
                <label>输入形式</label>
                <select v-model="field.kind" class="select">
                  <option value="single_line">单行</option>
                  <option value="multi_line">多行</option>
                </select>
              </div>
              <div style="display: flex; align-items: flex-end">
                <button class="btn btn-danger btn-sm" type="button" @click="removeTemplateField(field.key)">删除字段</button>
              </div>
            </div>
          </div>
          <div v-else class="workspace-empty" style="padding: 0">当前这本书还没有额外字段。你可以在下面继续添加。</div>

          <div style="display: flex; gap: 8px; flex-wrap: wrap; justify-content: space-between">
            <button class="btn btn-secondary" type="button" @click="addTemplateField">新增字段</button>
            <div style="display: flex; gap: 8px; flex-wrap: wrap">
              <button class="btn btn-ghost" type="button" @click="closeTemplateDialog">取消</button>
              <button class="btn btn-primary" type="button" :disabled="savingTemplate" @click="saveTemplate">
                {{ savingTemplate ? '保存中…' : '保存模板' }}
              </button>
            </div>
          </div>
        </div>
      </div>
    </div>
    </Transition>
  </Teleport>
</template>

<script setup lang="ts">
import { computed, onMounted, reactive, ref } from 'vue'
import { useRoute } from 'vue-router'

import ManualExtractionTrigger from '../components/ManualExtractionTrigger.vue'
import SectionCard from '../components/SectionCard.vue'
import { DEFAULT_CHARACTER_TEMPLATE } from '../constants/novel-config'
import { useCharacterStore } from '../stores/character'
import { useNovelStore } from '../stores/novel'
import { useUiStore } from '../stores/ui'
import type { Character, CharacterTemplateField } from '../types/models'

const route = useRoute()
const characterStore = useCharacterStore()
const novelStore = useNovelStore()
const uiStore = useUiStore()
const novelId = computed(() => route.params.id as string)
const editingCharacterId = ref<string | null>(null)
const editorOpen = ref(false)
const templateEditorOpen = ref(false)
const savingTemplate = ref(false)
const loading = ref(true)
const selectedIds = ref<string[]>([])
const batchStatus = ref<Character['status']>('active')
const templateDraft = ref<CharacterTemplateField[]>([])

const filters = reactive({
  keyword: '',
  status: '',
  confirmed: 'all' as 'all' | 'confirmed' | 'pending',
})

const form = reactive({
  name: '',
  aliases: '',
  description: '',
  personality: '',
  status: 'unknown' as Character['status'],
  extraProfile: {} as Record<string, string>,
  fieldLocks: {} as Record<string, boolean>,
})

const currentTemplate = computed(() =>
  novelStore.currentNovel?.characterTemplate?.length ? novelStore.currentNovel.characterTemplate : DEFAULT_CHARACTER_TEMPLATE,
)

const lockableFieldKeys = computed(() => currentTemplate.value.map((field) => field.key))
const extraTemplateFields = computed(() => currentTemplate.value.filter((field) => !field.builtIn))
const templateDraftExtras = computed(() => templateDraft.value.filter((field) => !field.builtIn))
const builtInTemplateLabels = computed(() => currentTemplate.value.filter((field) => field.builtIn).map((field) => field.label).join('、'))

const filteredCharacters = computed(() =>
  characterStore.characters.filter((character) => {
    const keyword = filters.keyword.trim().toLowerCase()
    const matchesKeyword =
      !keyword ||
      character.name.toLowerCase().includes(keyword) ||
      character.aliases.some((item) => item.toLowerCase().includes(keyword)) ||
      character.description.toLowerCase().includes(keyword) ||
      character.personality.toLowerCase().includes(keyword) ||
      Object.values(character.extraProfile).some((value) => value.toLowerCase().includes(keyword))
    const matchesStatus = !filters.status || character.status === filters.status
    const matchesConfirmed =
      filters.confirmed === 'all' ||
      (filters.confirmed === 'confirmed' ? character.isConfirmed : !character.isConfirmed)
    return matchesKeyword && matchesStatus && matchesConfirmed
  }),
)

const allVisibleSelected = computed(
  () => filteredCharacters.value.length > 0 && filteredCharacters.value.every((character) => selectedIds.value.includes(character.id)),
)

onMounted(() => {
  void reloadData()
})

async function reloadData() {
  loading.value = true
  try {
    await Promise.all([
      novelStore.fetchNovel(novelId.value),
      characterStore.fetch(novelId.value),
    ])
  } catch (error) {
    uiStore.pushToast({ tone: 'error', title: '加载角色卡失败', body: error instanceof Error ? error.message : '请刷新重试' })
  } finally {
    loading.value = false
  }
}

function statusLabel(status: Character['status']) {
  if (status === 'active') return '活跃'
  if (status === 'deceased') return '已死亡'
  if (status === 'departed') return '已离场'
  return '未知'
}

function summarizeExtraProfile(character: Character) {
  const summary = extraTemplateFields.value
    .map((field) => {
      const value = character.extraProfile[field.key]?.trim()
      return value ? `${field.label}：${value}` : ''
    })
    .filter(Boolean)
    .slice(0, 2)
    .join('；')

  return summary || '暂未填写'
}

function countLockedFields(character: Character) {
  return Object.values(character.fieldLocks).filter(Boolean).length
}

function syncFormExtraProfile(source: Record<string, string> = {}) {
  for (const key of Object.keys(form.extraProfile)) {
    delete form.extraProfile[key]
  }

  for (const field of extraTemplateFields.value) {
    form.extraProfile[field.key] = source[field.key] ?? ''
  }
}

function syncFormFieldLocks(source: Record<string, boolean> = {}) {
  for (const key of Object.keys(form.fieldLocks)) {
    delete form.fieldLocks[key]
  }

  for (const key of lockableFieldKeys.value) {
    form.fieldLocks[key] = source[key] === true
  }
}

function isFieldLocked(key: string) {
  return form.fieldLocks[key] === true
}

function toggleFieldLock(key: string) {
  form.fieldLocks[key] = !form.fieldLocks[key]
}

function toggleSelectAll(checked: boolean) {
  if (checked) {
    selectedIds.value = Array.from(new Set([...selectedIds.value, ...filteredCharacters.value.map((character) => character.id)]))
    return
  }

  const visibleIds = new Set(filteredCharacters.value.map((character) => character.id))
  selectedIds.value = selectedIds.value.filter((id) => !visibleIds.has(id))
}

function resetForm() {
  editingCharacterId.value = null
  form.name = ''
  form.aliases = ''
  form.description = ''
  form.personality = ''
  form.status = 'unknown'
  syncFormExtraProfile()
  syncFormFieldLocks()
}

function openCreateDialog() {
  resetForm()
  editorOpen.value = true
}

function closeDialog() {
  editorOpen.value = false
  resetForm()
}

function editCharacter(character: Character) {
  editingCharacterId.value = character.id
  form.name = character.name
  form.aliases = character.aliases.join(', ')
  form.description = character.description
  form.personality = character.personality
  form.status = character.status
  syncFormExtraProfile(character.extraProfile)
  syncFormFieldLocks(character.fieldLocks)
  editorOpen.value = true
}

function openTemplateDialog() {
  templateDraft.value = currentTemplate.value.map((field) => ({ ...field }))
  templateEditorOpen.value = true
}

function closeTemplateDialog() {
  templateEditorOpen.value = false
}

function addTemplateField() {
  templateDraft.value.push({
    key: `field_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
    label: '',
    kind: 'single_line',
    builtIn: false,
  })
}

function removeTemplateField(fieldKey: string) {
  templateDraft.value = templateDraft.value.filter((field) => field.key !== fieldKey)
}

async function saveTemplate() {
  const hasEmptyLabel = templateDraftExtras.value.some((field) => !field.label.trim())
  if (hasEmptyLabel) {
    uiStore.pushToast({ tone: 'warning', title: '还有字段名称没有填写' })
    return
  }

  try {
    savingTemplate.value = true
    await novelStore.updateNovel(novelId.value, {
      characterTemplate: templateDraft.value,
    })
    await reloadData()
    syncFormExtraProfile(form.extraProfile)
    syncFormFieldLocks(form.fieldLocks)
    templateEditorOpen.value = false
    uiStore.pushToast({
      tone: 'success',
      title: '角色卡模板已更新',
      body: '这本书现有的全部角色卡字段已经按新模板同步。',
    })
  } catch (error) {
    uiStore.pushToast({
      tone: 'error',
      title: '模板保存失败',
      body: error instanceof Error ? error.message : '请稍后重试',
    })
  } finally {
    savingTemplate.value = false
  }
}

async function confirmCharacter(characterId: string) {
  try {
    await characterStore.confirm(novelId.value, characterId)
    uiStore.pushToast({ tone: 'success', title: '角色卡已确认' })
  } catch (error) {
    uiStore.pushToast({ tone: 'error', title: '确认失败', body: error instanceof Error ? error.message : '请重试' })
  }
}

async function batchConfirm() {
  const ids = selectedIds.value.filter((id) => characterStore.characters.find((item) => item.id === id && !item.isConfirmed))
  if (ids.length === 0) return

  try {
    await Promise.all(ids.map((id) => characterStore.confirm(novelId.value, id)))
    selectedIds.value = []
    uiStore.pushToast({ tone: 'success', title: `已确认 ${ids.length} 个角色` })
  } catch (error) {
    uiStore.pushToast({ tone: 'error', title: '批量确认失败', body: error instanceof Error ? error.message : '请重试' })
  }
}

async function batchUpdateStatus() {
  if (selectedIds.value.length === 0) return

  try {
    await Promise.all(
      selectedIds.value.map((id) =>
        characterStore.update(novelId.value, id, {
          status: batchStatus.value,
        }),
      ),
    )
    selectedIds.value = []
    uiStore.pushToast({ tone: 'success', title: '批量状态已更新' })
  } catch (error) {
    uiStore.pushToast({ tone: 'error', title: '批量整理失败', body: error instanceof Error ? error.message : '请重试' })
  }
}

async function removeCharacter(characterId: string) {
  if (!window.confirm('确定删除这个角色吗？')) {
    return
  }

  try {
    await characterStore.remove(novelId.value, characterId)
    selectedIds.value = selectedIds.value.filter((id) => id !== characterId)
    if (editingCharacterId.value === characterId) {
      closeDialog()
    }
    uiStore.pushToast({ tone: 'success', title: '角色卡已删除' })
  } catch (error) {
    uiStore.pushToast({ tone: 'error', title: '删除失败', body: error instanceof Error ? error.message : '请重试' })
  }
}

async function submit() {
  try {
    const payload = {
      name: form.name,
      aliases: form.aliases.split(',').map((item) => item.trim()).filter(Boolean),
      description: form.description,
      personality: form.personality,
      status: form.status,
      extraProfile: { ...form.extraProfile },
      fieldLocks: Object.fromEntries(Object.entries(form.fieldLocks).filter(([, locked]) => locked)),
    }

    if (editingCharacterId.value) {
      await characterStore.update(novelId.value, editingCharacterId.value, payload)
      uiStore.pushToast({ tone: 'success', title: '角色卡已更新' })
    } else {
      await characterStore.create(novelId.value, payload)
      uiStore.pushToast({ tone: 'success', title: '角色卡已创建' })
    }

    closeDialog()
  } catch (error) {
    uiStore.pushToast({ tone: 'error', title: '保存失败', body: error instanceof Error ? error.message : '请重试' })
  }
}
</script>
