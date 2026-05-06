import { mount } from '@vue/test-utils'
import { describe, expect, it, vi } from 'vitest'

import RichTextEditor from '../components/RichTextEditor.vue'

type RichTextEditorExpose = {
  getHtml: () => string
  setHtml: (value: string) => void
  setPlainText: (value: string) => void
  insertDivider: () => void
  normalizeChineseTypography: () => void
  toggleHeading: (level: 2 | 3) => void
  toggleBlockquote: () => void
}

describe('RichTextEditor', () => {
  it('keeps HTML structure when plain text is set imperatively', async () => {
    const wrapper = mount(RichTextEditor, {
      props: {
        modelValue: '',
      },
    })

    ;(wrapper.vm as unknown as RichTextEditorExpose).setPlainText('第一段\n\n第二段')
    await wrapper.vm.$nextTick()

    const updates = wrapper.emitted('update:modelValue')
    expect(updates?.[updates.length - 1]?.[0]).toBe('<p>第一段</p><p>第二段</p>')
  })

  it('emits a save request on Ctrl/Cmd+S', async () => {
    const wrapper = mount(RichTextEditor, {
      props: {
        modelValue: '测试正文',
      },
      attachTo: document.body,
    })

    await vi.waitFor(() => {
      expect(wrapper.find('.ProseMirror').exists()).toBe(true)
    })

    const editable = wrapper.get('.ProseMirror')
    editable.element.dispatchEvent(
      new KeyboardEvent('keydown', {
        key: 's',
        ctrlKey: true,
        bubbles: true,
        cancelable: true,
      }),
    )
    await wrapper.vm.$nextTick()

    expect(wrapper.emitted('request-save')).toBeTruthy()
    wrapper.unmount()
  })

  it('preserves rich text blocks when typography normalization runs', async () => {
    const wrapper = mount(RichTextEditor, {
      props: {
        modelValue: '<h2>标题...</h2><blockquote><p>"你好..."</p></blockquote>',
      },
      attachTo: document.body,
    })

    await vi.waitFor(() => {
      expect(wrapper.find('.ProseMirror').exists()).toBe(true)
    })

    ;(wrapper.vm as unknown as RichTextEditorExpose).normalizeChineseTypography()
    await wrapper.vm.$nextTick()

    const html = (wrapper.vm as unknown as RichTextEditorExpose).getHtml()
    expect(html).toContain('<h2>标题……</h2>')
    expect(html).toContain('<blockquote>')
    expect(html).toContain('“你好……”')
    wrapper.unmount()
  })

  it('inserts a real horizontal rule divider instead of flattening to plain text', async () => {
    const wrapper = mount(RichTextEditor, {
      props: {
        modelValue: '<p>场景一</p>',
      },
      attachTo: document.body,
    })

    await vi.waitFor(() => {
      expect(wrapper.find('.ProseMirror').exists()).toBe(true)
    })

    ;(wrapper.vm as unknown as RichTextEditorExpose).insertDivider()
    await wrapper.vm.$nextTick()

    const html = (wrapper.vm as unknown as RichTextEditorExpose).getHtml()
    expect(html).toContain('<hr')
    wrapper.unmount()
  })

  it('supports heading and blockquote rich text commands without losing structure', async () => {
    const wrapper = mount(RichTextEditor, {
      props: {
        modelValue: '<p>段落内容</p>',
      },
      attachTo: document.body,
    })

    await vi.waitFor(() => {
      expect(wrapper.find('.ProseMirror').exists()).toBe(true)
    })

    const exposed = wrapper.vm as unknown as RichTextEditorExpose
    exposed.setHtml('<p>段落内容</p>')
    exposed.toggleHeading(2)
    await wrapper.vm.$nextTick()
    expect(exposed.getHtml()).toContain('<h2>段落内容</h2>')

    exposed.toggleBlockquote()
    await wrapper.vm.$nextTick()
    expect(exposed.getHtml()).toContain('<blockquote>')
    wrapper.unmount()
  })
})
