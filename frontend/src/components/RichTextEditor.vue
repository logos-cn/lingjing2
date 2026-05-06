<template>
  <div class="editor-shell">
    <div class="editor-toolbar">
      <button class="btn btn-ghost btn-sm" :class="{ 'is-active': isNodeActive('paragraph') }" title="Ctrl/Cmd+Alt+0" @click="setParagraph">正文</button>
      <button class="btn btn-ghost btn-sm" :class="{ 'is-active': isNodeActive('heading', { level: 2 }) }" title="Ctrl/Cmd+Alt+2" @click="toggleHeading(2)">小标题</button>
      <button class="btn btn-ghost btn-sm" :class="{ 'is-active': isNodeActive('heading', { level: 3 }) }" title="Ctrl/Cmd+Alt+3" @click="toggleHeading(3)">次标题</button>
      <button class="btn btn-ghost btn-sm" :class="{ 'is-active': isMarkActive('bold') }" title="Ctrl/Cmd+B" @click="toggleBold">加粗</button>
      <button class="btn btn-ghost btn-sm" :class="{ 'is-active': isMarkActive('italic') }" title="Ctrl/Cmd+I" @click="toggleItalic">斜体</button>
      <button class="btn btn-ghost btn-sm" :class="{ 'is-active': isMarkActive('strike') }" title="Ctrl/Cmd+Shift+X" @click="toggleStrike">删除线</button>
      <button class="btn btn-ghost btn-sm" :class="{ 'is-active': isNodeActive('blockquote') }" title="Ctrl/Cmd+Shift+B" @click="toggleBlockquote">引用</button>
      <button class="btn btn-ghost btn-sm" :class="{ 'is-active': isNodeActive('bulletList') }" title="Ctrl/Cmd+Shift+8" @click="toggleBullet">列表</button>
      <button class="btn btn-ghost btn-sm" :class="{ 'is-active': isNodeActive('orderedList') }" title="Ctrl/Cmd+Shift+7" @click="toggleOrdered">编号</button>
      <button class="btn btn-ghost btn-sm" :class="{ 'is-active': isNodeActive('heading', { level: 1 }) }" title="Ctrl/Cmd+Alt+1" @click="toggleHeading1">大标题</button>
      <button class="btn btn-ghost btn-sm" :class="{ 'is-active': isNodeActive('codeBlock') }" title="Ctrl/Cmd+Shift+C" @click="toggleCodeBlock">代码块</button>
      <button class="btn btn-ghost btn-sm" :class="{ 'is-active': isMarkActive('underline') }" title="Ctrl/Cmd+U" @click="toggleUnderline">下划线</button>
      <button class="btn btn-ghost btn-sm" :class="{ 'is-active': isMarkActive('highlight') }" title="Ctrl/Cmd+Shift+H" @click="toggleHighlight">高亮</button>
      <button class="btn btn-ghost btn-sm" title="Ctrl/Cmd+Space" @click="clearFormatting">清除格式</button>
      <button class="btn btn-ghost btn-sm" title="Ctrl/Cmd+Shift+T" @click="insertTable">表格</button>
      <button class="btn btn-ghost btn-sm" title="Alt+Shift+D" @click="insertDivider">分隔线</button>
      <button class="btn btn-ghost btn-sm" title="Ctrl/Cmd+Z" @click="undo">撤销</button>
      <button class="btn btn-ghost btn-sm" title="Ctrl/Cmd+Shift+Z" @click="redo">重做</button>
      <span class="editor-meta">快捷键：保存 / 样式 / 标题 / 列表 / 引用 / 排版 · {{ characterCount }} 字</span>
    </div>
    <EditorContent v-if="editor" class="editor-canvas" :editor="editor" @mousedown="focusEditorFromCanvas" />
  </div>
</template>

<script setup lang="ts">
import { Extension, type Editor as TiptapEditor } from '@tiptap/core'
import { EditorContent, useEditor } from '@tiptap/vue-3'
import CharacterCount from '@tiptap/extension-character-count'
import Placeholder from '@tiptap/extension-placeholder'
import StarterKit from '@tiptap/starter-kit'
import Underline from '@tiptap/extension-underline'
import Highlight from '@tiptap/extension-highlight'
import { Table } from '@tiptap/extension-table'
import TableRow from '@tiptap/extension-table-row'
import TableCell from '@tiptap/extension-table-cell'
import TableHeader from '@tiptap/extension-table-header'
import { computed, onBeforeUnmount, ref, watch } from 'vue'
import {
  plainTextToHtml,
  plainTextFragmentToHtml,
  resolveEditorContent,
  useMarkdownPaste,
} from '../composables/useMarkdownPaste'

const props = defineProps<{
  modelValue: string
  placeholder?: string
}>()

const emit = defineEmits<{
  (event: 'update:modelValue', value: string): void
  (event: 'selection-change', value: { from: number; to: number; text: string }): void
  (event: 'request-save'): void
}>()

function transformHtmlTextNodes(html: string, transform: (text: string) => string) {
  if (typeof DOMParser === 'undefined' || typeof NodeFilter === 'undefined') {
    return html
  }

  const parser = new DOMParser()
  const doc = parser.parseFromString(`<body>${html}</body>`, 'text/html')
  const walker = doc.createTreeWalker(doc.body, NodeFilter.SHOW_TEXT)
  let node = walker.nextNode()

  while (node) {
    if (node.nodeValue) {
      node.nodeValue = transform(node.nodeValue)
    }
    node = walker.nextNode()
  }

  return doc.body.innerHTML || '<p></p>'
}

function normalizeChineseTypographyText(text: string) {
  return text
    .replace(/\.\.\./g, '……')
    .replace(/,\s*(?=[\u4e00-\u9fff])/g, '，')
    .replace(/:\s*(?=[\u4e00-\u9fff])/g, '：')
    .replace(/;\s*(?=[\u4e00-\u9fff])/g, '；')
    .replace(/!\s*(?=[\u4e00-\u9fff])/g, '！')
    .replace(/\?\s*(?=[\u4e00-\u9fff])/g, '？')
    .replace(/"\s*([^"]+)\s*"/g, '“$1”')
    .replace(/'\s*([^']+)\s*'/g, '‘$1’')
    .replace(/\(\s*([^)]+)\s*\)/g, '（$1）')
}

function normalizeChineseTypographyHtml(html: string) {
  return transformHtmlTextNodes(html, normalizeChineseTypographyText)
}

let editorRef: TiptapEditor | null = null

const shortcutExtension = Extension.create({
  name: 'lingjing-shortcuts',
  addKeyboardShortcuts() {
    return {
      'Mod-s': () => {
        emit('request-save')
        return true
      },
      'Mod-b': () => editorRef?.chain().focus().toggleBold().run() ?? false,
      'Mod-i': () => editorRef?.chain().focus().toggleItalic().run() ?? false,
      'Mod-Shift-x': () => editorRef?.chain().focus().toggleStrike().run() ?? false,
      'Mod-Shift-b': () => editorRef?.chain().focus().toggleBlockquote().run() ?? false,
      'Mod-Shift-8': () => editorRef?.chain().focus().toggleBulletList().run() ?? false,
      'Mod-Shift-7': () => editorRef?.chain().focus().toggleOrderedList().run() ?? false,
      'Mod-Alt-0': () => editorRef?.chain().focus().setParagraph().run() ?? false,
      'Mod-Alt-2': () => editorRef?.chain().focus().toggleHeading({ level: 2 }).run() ?? false,
      'Mod-Alt-3': () => editorRef?.chain().focus().toggleHeading({ level: 3 }).run() ?? false,
      'Mod-z': () => editorRef?.chain().focus().undo().run() ?? false,
      'Mod-Shift-z': () => editorRef?.chain().focus().redo().run() ?? false,
      'Mod-y': () => editorRef?.chain().focus().redo().run() ?? false,
      'Shift-Enter': () => editorRef?.chain().focus().setHardBreak().run() ?? false,
      'Alt-Shift-d': () => {
        insertDivider()
        return true
      },
      'Alt-Shift-t': () => {
        normalizeChineseTypography()
        return true
      },
      'Mod-Shift-c': () => editorRef?.chain().focus().toggleCodeBlock().run() ?? false,
      'Mod-u': () => editorRef?.chain().focus().toggleUnderline().run() ?? false,
      'Mod-Shift-h': () => editorRef?.chain().focus().toggleHighlight().run() ?? false,
      'Mod-Space': () => editorRef?.chain().focus().clearNodes().unsetAllMarks().run() ?? false,
      'Mod-Alt-1': () => editorRef?.chain().focus().toggleHeading({ level: 1 }).run() ?? false,
      'Mod-Shift->': () => editorRef?.chain().focus().sinkListItem('listItem').run() ?? false,
      'Mod-Shift-<': () => editorRef?.chain().focus().liftListItem('listItem').run() ?? false,
      'Mod-Shift-t': () => {
        insertTable()
        return true
      },
    }
  },
})

function syncHtmlValue() {
  if (!editor.value) {
    return
  }

  emit('update:modelValue', editor.value.getHTML())
}

function autoNormalizeParagraph(editor: TiptapEditor) {
  const { state } = editor
  const { from, to, $from } = state.selection
  // Normalize current paragraph on composition end
  const paragraphStart = $from.start()
  const paragraphEnd = $from.end()
  const paragraphText = state.doc.textBetween(paragraphStart, paragraphEnd, '\n')
  const normalized = normalizeChineseTypographyText(paragraphText)
  if (normalized !== paragraphText) {
    editor
      .chain()
      .setTextSelection({ from: paragraphStart, to: paragraphEnd })
      .insertContent(normalized)
      .setTextSelection(Math.min(from, normalized.length))
      .run()
  }
}

const composing = ref(false)
const { transformPastedText } = useMarkdownPaste()

const editor = useEditor({
  content: resolveEditorContent(props.modelValue || ''),
  extensions: [
    StarterKit,
    Underline,
    Highlight,
    Table.configure({ resizable: true }),
    TableRow,
    TableCell,
    TableHeader,
    Placeholder.configure({
      placeholder: props.placeholder ?? '开始写作……',
    }),
    CharacterCount,
    shortcutExtension,
  ],
  editorProps: {
    handlePaste(_view, event) {
      const text = event.clipboardData?.getData('text/plain')
      if (!text) return false
      const html = event.clipboardData?.getData('text/html')
      if (html) return false
      // transformPastedText runs later in the transform pipeline,
      // so we let the default paste proceed and transform in transformPasted
      return false
    },
    transformPastedText(text) {
      return transformPastedText(text)
    },
    handleDOMEvents: {
      compositionstart(view) {
        composing.value = true
        const { state } = view
        const { $from } = state.selection
        const paragraphEl = view.dom.querySelector('.ProseMirror')?.querySelector('[data-composing]')
        // Add composing class to current paragraph
        if ($from.node(1)) {
          const pos = $from.before(1) + 1
          const resolved = state.doc.resolve(pos)
          const node = resolved.node()
          if (node) {
            view.dom.querySelector('.ProseMirror p.is-composing')?.classList.remove('is-composing')
          }
        }
        return false
      },
      compositionend(view) {
        composing.value = false
        // Auto-normalize Chinese punctuation after composition ends
        setTimeout(() => {
          if (editorRef) {
            autoNormalizeParagraph(editorRef)
          }
        }, 50)
        return false
      },
    },
  },
  onCreate: ({ editor }) => {
    editorRef = editor
  },
  onDestroy: () => {
    editorRef = null
  },
  onUpdate: ({ editor }) => {
    emit('update:modelValue', editor.getHTML())
  },
  onSelectionUpdate: ({ editor }) => {
    const { from, to } = editor.state.selection
    emit('selection-change', {
      from,
      to,
      text: editor.state.doc.textBetween(from, to, '\n'),
    })
  },
})

watch(
  () => props.modelValue,
  (value) => {
    if (!editor.value) {
      return
    }

    const resolved = resolveEditorContent(value || '')
    if (editor.value.getHTML() !== resolved) {
      editor.value.commands.setContent(resolved, false)
    }
  },
)

const characterCount = computed(() => editor.value?.storage.characterCount.characters() ?? 0)

function toggleBold() {
  editor.value?.chain().focus().toggleBold().run()
}

function toggleItalic() {
  editor.value?.chain().focus().toggleItalic().run()
}

function toggleStrike() {
  editor.value?.chain().focus().toggleStrike().run()
}

function toggleHeading(level: 2 | 3) {
  editor.value?.chain().focus().toggleHeading({ level }).run()
}

function setParagraph() {
  editor.value?.chain().focus().setParagraph().run()
}

function toggleBlockquote() {
  editor.value?.chain().focus().toggleBlockquote().run()
}

function toggleBullet() {
  editor.value?.chain().focus().toggleBulletList().run()
}

function toggleOrdered() {
  editor.value?.chain().focus().toggleOrderedList().run()
}

function insertDivider() {
  editor.value?.chain().focus().insertContent('<hr /><p></p>').run()
}

function insertTable() {
  editor.value
    ?.chain()
    .focus()
    .insertTable({ rows: 3, cols: 3, withHeaderRow: true })
    .run()
}

function toggleHeading1() {
  editor.value?.chain().focus().toggleHeading({ level: 1 }).run()
}

function toggleCodeBlock() {
  editor.value?.chain().focus().toggleCodeBlock().run()
}

function toggleUnderline() {
  editor.value?.chain().focus().toggleUnderline().run()
}

function toggleHighlight() {
  editor.value?.chain().focus().toggleHighlight().run()
}

function clearFormatting() {
  editor.value?.chain().focus().clearNodes().unsetAllMarks().run()
}

function focusEditorFromCanvas(event: MouseEvent) {
  const target = event.target as HTMLElement | null

  if (!editor.value || target?.closest('.ProseMirror')) {
    return
  }

  editor.value.chain().focus('end').run()
}

function undo() {
  editor.value?.chain().focus().undo().run()
}

function redo() {
  editor.value?.chain().focus().redo().run()
}

function getSelectedText() {
  if (!editor.value) {
    return ''
  }

  const { from, to } = editor.value.state.selection
  return editor.value.state.doc.textBetween(from, to, '\n')
}

function getPlainText() {
  return editor.value?.getText({ blockSeparator: '\n\n' }) ?? ''
}

function getHtml() {
  return editor.value?.getHTML() ?? ''
}

function setHtml(value: string) {
  if (!editor.value) {
    return
  }

  editor.value.commands.setContent(resolveEditorContent(value), false)
  syncHtmlValue()
}

function setPlainText(value: string) {
  if (!editor.value) {
    return
  }

  editor.value.commands.setContent(plainTextToHtml(value), false)
  syncHtmlValue()
}

function appendPlainText(value: string) {
  if (!editor.value) {
    return
  }

  editor.value.chain().focus('end').insertContent(plainTextFragmentToHtml(value)).run()
  syncHtmlValue()
}

function replaceSelectionRange(from: number, to: number, value: string) {
  if (!editor.value) {
    return
  }

  editor.value.commands.insertContentAt({ from, to }, plainTextFragmentToHtml(value))
  syncHtmlValue()
}

function normalizeChineseTypography() {
  if (!editor.value) {
    return
  }

  const normalizedHtml = normalizeChineseTypographyHtml(getHtml())
  editor.value.commands.setContent(normalizedHtml, false)
  syncHtmlValue()
}

function isMarkActive(name: string) {
  return editor.value?.isActive(name) ?? false
}

function isNodeActive(name: string, attrs?: Record<string, unknown>) {
  return editor.value?.isActive(name, attrs) ?? false
}

defineExpose({
  getHtml,
  getPlainText,
  getSelectedText,
  setHtml,
  setPlainText,
  appendPlainText,
  replaceSelectionRange,
  normalizeChineseTypography,
  toggleBold,
  toggleItalic,
  toggleStrike,
  toggleHeading,
  setParagraph,
  toggleBlockquote,
  toggleBullet,
  toggleOrdered,
  insertDivider,
  insertTable,
  toggleHeading1,
  toggleCodeBlock,
  toggleUnderline,
  toggleHighlight,
  clearFormatting,
  undo,
  redo,
})

onBeforeUnmount(() => {
  editor.value?.destroy()
})
</script>
