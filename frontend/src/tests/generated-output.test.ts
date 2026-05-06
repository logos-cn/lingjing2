import { describe, expect, it } from 'vitest'

import { sanitizeGeneratedOutput } from '../utils/generated-output'

describe('sanitizeGeneratedOutput', () => {
  it('removes full-width thinking markers and content wrappers from final output', () => {
    const visible = sanitizeGeneratedOutput(
      '<｜begin_of_thinking｜>先列提纲，再输出正文。<｜end_of_thinking｜><content>真正的正文</content>',
    )

    expect(visible).toBe('真正的正文')
    expect(visible).not.toContain('begin_of_thinking')
    expect(visible).not.toContain('先列提纲')
  })

  it('extracts content from structured json output', () => {
    const visible = sanitizeGeneratedOutput(
      JSON.stringify({
        thinking: '先分析结构，再输出正文。',
        content: '# 第五十六章\n\n真正的正文',
      }),
    )

    expect(visible).toBe('# 第五十六章\n\n真正的正文')
    expect(visible).not.toContain('"thinking"')
    expect(visible).not.toContain('先分析结构，再输出正文。')
  })

  it('extracts content from end_output and nested message payloads', () => {
    const endOutputVisible = sanitizeGeneratedOutput(
      JSON.stringify({
        thinking: '先分析结构，再输出正文。',
        end_output: '# 第五十六章\n\n真正的正文',
      }),
    )
    const nestedMessageVisible = sanitizeGeneratedOutput(
      '```json\n{"thinking":{"content":"不该出现"},"message":{"content":"嵌套正文"}}\n```',
    )

    expect(endOutputVisible).toBe('# 第五十六章\n\n真正的正文')
    expect(endOutputVisible).not.toContain('先分析结构')
    expect(nestedMessageVisible).toBe('嵌套正文')
  })
})
