import { mount } from '@vue/test-utils'
import { describe, expect, it } from 'vitest'

import NovelSectionNav from '../components/NovelSectionNav.vue'

describe('NovelSectionNav', () => {
  it('renders the dedicated event library link for a novel workspace', () => {
    const wrapper = mount(NovelSectionNav, {
      props: {
        novelId: 'novel-42',
      },
      global: {
        stubs: {
          RouterLink: {
            props: ['to'],
            template: '<a :href="to"><slot /></a>',
          },
        },
      },
    })

    expect(wrapper.text()).toContain('事件库')
    expect(wrapper.html()).toContain('/novels/novel-42/events')
  })
})
