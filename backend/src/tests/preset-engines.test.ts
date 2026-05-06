import { describe, expect, it } from 'vitest'

import { renderMacroText } from '../engines/macro-engine.js'
import { assemblePrompt } from '../engines/prompt-assembler.js'
import { parsePreset } from '../engines/preset-parser.js'
import { presetHasExplicitLengthRule } from '../engines/word-target.js'
import { toPresetDto, toPresetListItemDto } from '../models/mappers.js'
import { sanitizeGeneratedOutput } from '../engines/regex-engine.js'
import { applyNativePromptCompatibility, applyNativeStopRules, collectNativeStopRules } from '../engines/tavern-helper-native.js'
import { createTavernHelperRuntime } from '../engines/tavern-helper-runtime.js'

describe('preset engines', () => {
  it('parses SillyTavern style preset JSON into internal structure', () => {
    const parsed = parsePreset({
      prompts: [
        {
          identifier: 'style',
          name: 'Style',
          enabled: true,
          role: 'system',
          content: 'Write about {{novel_title}}',
        },
        {
          identifier: 'SPresetSettings',
          name: 'SPreset 配置',
          enabled: false,
          role: 'system',
          content: JSON.stringify({
            ChatSquash: {
              stop_string: 'Chaoxi:',
              enable_stop_string: true,
            },
          }),
        },
      ],
      prompt_order: [
        {
          character_id: 100001,
          order: [{ identifier: 'style', enabled: true }],
        },
      ],
      extensions: {
        SPreset: {
          RegexBinding: {
            regexes: [
              {
                id: 'regex-1',
                scriptName: '包裹输入',
                findRegex: '/([\\s\\S]*)/',
                replaceString: '<interactive_input>$1</interactive_input>',
                placement: [1],
              },
            ],
          },
        },
        tavern_helper: {
          scripts: [
            {
              id: 'helper-1',
              name: '酒馆助手',
              enabled: true,
              info: '<p>提示词助手</p>',
              content: 'console.log("helper")',
            },
          ],
        },
      },
      temperature: 0.7,
      seed: -1,
    })

    expect(parsed.prompts).toHaveLength(2)
    expect(parsed.promptOrder).toEqual(['style', 'SPresetSettings'])
    expect(parsed.promptOrderEntries[0]).toEqual({
      identifier: 'style',
      enabled: true,
    })
    expect(parsed.modelParams.temperature).toBe(0.7)
    expect(parsed.modelParams.seed).toBeNull()
    expect(parsed.modelParams.stopStrings).toEqual(['Chaoxi:'])
    expect(parsed.regexScripts).toHaveLength(1)
    expect(parsed.lingjingContext.helperScripts[0]?.name).toBe('酒馆助手')
    expect(parsed.lingjingContext.helperScripts[0]?.content).toContain('console.log')
    expect(parsed.lingjingContext.helperVariables).toEqual({})
  })

  it('assembles messages with nested macros and fallback writing context', () => {
    const baseContext = {
      novel: {
        id: 'n1',
        userId: 'u1',
        title: '星海长夜',
        description: 'desc',
        styleGuide: '',
        presetId: null,
        wordCountTarget: 5000,
        status: 'drafting' as const,
        characterTemplate: [],
        createdAt: new Date().toISOString(),
        updatedAt: new Date().toISOString(),
      },
      chapter: {
        id: 'c1',
        novelId: 'n1',
        orderIndex: 3,
        title: '风暴前夜',
        content: '',
        plotDirective: '推进冲突',
        wordCount: 0,
        status: 'outline' as const,
        generationLog: null,
        createdAt: new Date().toISOString(),
        updatedAt: new Date().toISOString(),
      },
      previousChapters: [],
      worldEntries: [],
      characters: [],
      events: [],
      authorName: '明月',
      userMessage: '请继续写',
    }

    const rendered = renderMacroText(
      '{{setvar::title::{{novel_title}}}}{{addvar::title:: / 第{{chapter_num}}章}}{{getvar::title}}{{trim}}',
      baseContext,
    )

    expect(rendered).toContain('星海长夜')
    expect(rendered).toContain('第3章')

    const prompt = assemblePrompt({
      context: {
        novel: baseContext.novel,
        chapter: {
          ...baseContext.chapter,
          orderIndex: 1,
        },
        previousChapters: [],
        worldEntries: [],
        characters: [],
        events: [
          {
            id: 'e1',
            novelId: 'n1',
            title: '风暴迫近',
            keywords: ['风暴', '海域'],
            summary: '海域风暴逼近，船队必须提前转向。',
            sourceChapter: 'c0',
            autoExtracted: true,
            confidence: 0.9,
            isConfirmed: true,
            createdAt: new Date().toISOString(),
            updatedAt: new Date().toISOString(),
          },
        ],
        authorName: '明月',
      },
      action: 'generate_chapter',
    })

    expect(prompt.messages.length).toBeGreaterThan(0)
    expect(prompt.messages.some((message) => message.content.includes('风暴迫近'))).toBe(true)
    expect(prompt.messages.at(-1)?.content).toContain('直接写出本章完整正文')
    expect(prompt.preset.regexScripts).toEqual([])
  })

  it('strips leaked hidden wrapper tags after output regex is applied', () => {
    const visible = sanitizeGeneratedOutput(
      '<think>隐藏确认</think><content>正文第一段</content>',
      [
        {
          id: 'regex-1',
          scriptName: '头部思维链标签',
          findRegex: '/([\\s\\S]*)/',
          replaceString: '<基础确认>\n$1',
          placement: [2],
          minDepth: null,
          maxDepth: null,
          markdownOnly: false,
          promptOnly: false,
          runOnEdit: false,
          trimStrings: [],
          substituteRegex: 0,
          disabled: false,
          source: 'preset',
        },
      ],
    )

    expect(visible).toContain('正文第一段')
    expect(visible).not.toContain('<基础确认>')
    expect(visible).not.toContain('<think>')
  })

  it('strips full-width thinking markers from the final visible output', () => {
    const visible = sanitizeGeneratedOutput(
      '<｜begin_of_thinking｜>先分析结构，再输出正文。<｜end_of_thinking｜><content>真正的正文</content>',
      [],
    )

    expect(visible).toBe('真正的正文')
    expect(visible).not.toContain('begin_of_thinking')
    expect(visible).not.toContain('先分析结构')
  })

  it('extracts content from structured json output and drops thinking fields', () => {
    const visible = sanitizeGeneratedOutput(
      JSON.stringify({
        thinking: '先分析，再输出正文。',
        content: '# 第五十六章\n\n真正的正文',
      }),
      [],
    )

    expect(visible).toBe('# 第五十六章\n\n真正的正文')
    expect(visible).not.toContain('"thinking"')
    expect(visible).not.toContain('先分析，再输出正文。')
  })

  it('extracts visible content from end_output and nested message payloads', () => {
    const endOutputVisible = sanitizeGeneratedOutput(
      JSON.stringify({
        thinking: '这里是思考过程。',
        end_output: '# 正文标题\n\n真正的正文',
      }),
      [],
    )
    const nestedMessageVisible = sanitizeGeneratedOutput(
      '```json\n{"thinking":{"content":"不该出现"},"message":{"content":"嵌套正文"}}\n```',
      [],
    )

    expect(endOutputVisible).toBe('# 正文标题\n\n真正的正文')
    expect(endOutputVisible).not.toContain('思考过程')
    expect(nestedMessageVisible).toBe('嵌套正文')
  })

  it('does not apply markdown-only output regex to persisted visible content', () => {
    const visible = sanitizeGeneratedOutput('真正的正文', [
      {
        id: 'regex-2',
        scriptName: '仅展示折叠块',
        findRegex: '/([\\s\\S]*)/',
        replaceString: '<details><summary>思维链</summary>$1</details>',
        placement: [2],
        minDepth: null,
        maxDepth: null,
        markdownOnly: true,
        promptOnly: false,
        runOnEdit: false,
        trimStrings: [],
        substituteRegex: 0,
        disabled: false,
        source: 'preset',
      },
    ])

    expect(visible).toBe('真正的正文')
    expect(visible).not.toContain('<details>')
  })

  it('treats preset explicit length rules as higher priority than novel word target injection', () => {
    const rawPreset = {
      prompts: [
        {
          identifier: 'system',
          name: '系统',
          enabled: true,
          role: 'system',
          content: '你是写作助手。',
        },
        {
          identifier: 'chapter',
          name: '章节要求',
          enabled: true,
          role: 'user',
          content: '本章字数必须控制在1600-2500字之间，直接输出正文。',
        },
      ],
      prompt_order: ['system', 'chapter'],
    }
    const preset = toPresetDto({
      id: 'preset-1',
      user_id: 'u1',
      name: '显式字数预设',
      description: '',
      raw_json: rawPreset,
      parsed_config: parsePreset(rawPreset),
      model_params: {},
      is_default: false,
      created_at: new Date(),
      updated_at: new Date(),
    })

    const prompt = assemblePrompt({
      context: {
        novel: {
          id: 'n1',
          userId: 'u1',
          title: '长夜',
          description: 'desc',
          styleGuide: '',
          presetId: preset.id,
          wordCountTarget: 100000,
          status: 'drafting',
          characterTemplate: [],
          createdAt: new Date().toISOString(),
          updatedAt: new Date().toISOString(),
        },
        chapter: {
          id: 'c1',
          novelId: 'n1',
          orderIndex: 1,
          title: '第一章',
          content: '',
          plotDirective: '推进剧情',
          wordCount: 0,
          status: 'outline',
          generationLog: null,
          createdAt: new Date().toISOString(),
          updatedAt: new Date().toISOString(),
        },
        previousChapters: [],
        worldEntries: [],
        characters: [],
        events: [],
        preset,
      },
      preset,
      action: 'generate_chapter',
    })

    expect(presetHasExplicitLengthRule(preset.parsedConfig)).toBe(true)
    expect(prompt.messages.map((message) => message.content).join('\n')).not.toContain('目标字数：100000')
  })

  it('keeps novel word target injection when preset has no explicit length rule', () => {
    const prompt = assemblePrompt({
      context: {
        novel: {
          id: 'n1',
          userId: 'u1',
          title: '长夜',
          description: 'desc',
          styleGuide: '',
          presetId: null,
          wordCountTarget: 100000,
          status: 'drafting',
          characterTemplate: [],
          createdAt: new Date().toISOString(),
          updatedAt: new Date().toISOString(),
        },
        chapter: {
          id: 'c1',
          novelId: 'n1',
          orderIndex: 1,
          title: '第一章',
          content: '',
          plotDirective: '推进剧情',
          wordCount: 0,
          status: 'outline',
          generationLog: null,
          createdAt: new Date().toISOString(),
          updatedAt: new Date().toISOString(),
        },
        previousChapters: [],
        worldEntries: [],
        characters: [],
        events: [],
      },
      action: 'generate_chapter',
    })

    expect(prompt.messages.map((message) => message.content).join('\n')).toContain('目标字数：100000')
  })

  it('runs tavern helper scripts on generation hooks and allows prompt mutation', async () => {
    const parsed = parsePreset({
      prompts: [
        {
          identifier: 'system',
          name: '系统',
          enabled: true,
          role: 'system',
          content: '原始系统提示',
        },
      ],
      prompt_order: ['system'],
      extensions: {
        tavern_helper: {
          variables: {
            mode: 'chapter',
          },
          scripts: [
            {
              id: 'helper-1',
              type: 'script',
              name: '消息改写器',
              enabled: true,
              info: 'test',
              content:
                "eventOn(tavern_events.CHAT_COMPLETION_PROMPT_READY, (payload) => { payload.chat.unshift({ role: 'system', content: '来自脚本的附加提示' }) })",
            },
          ],
        },
      },
    })

    const helper = createTavernHelperRuntime({
      preset: parsed,
      promptContext: {
        novel: {
          id: 'n1',
          userId: 'u1',
          title: '星海长夜',
          description: '',
          styleGuide: '',
          presetId: null,
          wordCountTarget: 5000,
          status: 'drafting',
          characterTemplate: [],
          createdAt: new Date().toISOString(),
          updatedAt: new Date().toISOString(),
        },
        chapter: {
          id: 'c1',
          novelId: 'n1',
          orderIndex: 1,
          title: '第一章',
          content: '',
          plotDirective: '推进冲突',
          wordCount: 0,
          status: 'outline',
          generationLog: null,
          createdAt: new Date().toISOString(),
          updatedAt: new Date().toISOString(),
        },
        previousChapters: [],
        worldEntries: [],
        characters: [],
        events: [],
        authorName: '作者',
        action: 'generate_chapter',
      },
      action: 'generate_chapter',
    })

    const payload = {
      chat: [{ role: 'user' as const, content: '原始正文请求' }],
      dryRun: false,
    }
    await helper.emit(helper.tavernEventTypes.CHAT_COMPLETION_PROMPT_READY, payload)

    // P0 security: VM execution removed. Non-native scripts produce diagnostic warnings.
    expect(helper.diagnostics).toHaveLength(1)
    expect(helper.diagnostics[0]?.level).toBe('warning')
    expect(helper.diagnostics[0]?.error).toContain('[已禁用]')
    helper.destroy()
  })

  it('provides basic tavern helper compatibility APIs for script variables and buttons', async () => {
    const parsed = parsePreset({
      prompts: [
        {
          identifier: 'system',
          name: '系统',
          enabled: true,
          role: 'system',
          content: '原始系统提示',
        },
      ],
      prompt_order: ['system'],
      extensions: {
        tavern_helper: {
          scripts: [
            {
              id: 'helper-compat-1',
              type: 'script',
              name: '兼容 API 测试',
              enabled: true,
              info: 'test',
              content: `
                updateVariablesWith((vars) => ({ ...vars, marker: '初始化完成' }), { type: 'script' })
                appendInexistentScriptButtons([{ name: '缓存优化设置', visible: true }])
                notify('info', 'runtime ready')
                eventOn(getButtonEvent('缓存优化设置'), () => {
                  updateVariablesWith((vars) => ({ ...vars, marker: '按钮已触发' }), { type: 'script' })
                })
                eventOn(tavern_events.CHAT_COMPLETION_PROMPT_READY, (payload) => {
                  const vars = getVariables({ type: 'script' })
                  payload.chat.unshift({ role: 'system', content: String(vars.marker || 'missing') })
                })
              `,
            },
          ],
        },
      },
    })

    const helper = createTavernHelperRuntime({
      preset: parsed,
      promptContext: {
        novel: {
          id: 'n1',
          userId: 'u1',
          title: '星海长夜',
          description: '',
          styleGuide: '',
          presetId: null,
          wordCountTarget: 5000,
          status: 'drafting',
          characterTemplate: [],
          createdAt: new Date().toISOString(),
          updatedAt: new Date().toISOString(),
        },
        chapter: {
          id: 'c1',
          novelId: 'n1',
          orderIndex: 1,
          title: '第一章',
          content: '',
          plotDirective: '推进冲突',
          wordCount: 0,
          status: 'outline',
          generationLog: null,
          createdAt: new Date().toISOString(),
          updatedAt: new Date().toISOString(),
        },
        previousChapters: [],
        worldEntries: [],
        characters: [],
        events: [],
        authorName: '作者',
        action: 'generate_chapter',
      },
      action: 'generate_chapter',
    })

    await helper.emit('helper_button:缓存优化设置')

    // P0 security: VM execution removed. Non-native scripts produce diagnostic warnings.
    expect(helper.diagnostics).toHaveLength(1)
    expect(helper.diagnostics[0]?.level).toBe('warning')
    expect(helper.diagnostics[0]?.error).toContain('[已禁用]')
    helper.destroy()
  })

  it('applies native compatibility for module-style tavern helper scripts', () => {
    const parsed = parsePreset({
      prompts: [
        {
          identifier: 'system',
          name: '系统',
          enabled: true,
          role: 'system',
          content: '系统设定',
        },
        {
          identifier: 'history-open',
          name: '历史开始',
          enabled: true,
          role: 'user',
          content: '<dream_history>',
        },
        {
          identifier: 'history-1',
          name: '历史 1',
          enabled: true,
          role: 'system',
          content: '第一段前情',
        },
        {
          identifier: 'history-2',
          name: '历史 2',
          enabled: true,
          role: 'system',
          content: '第二段前情',
        },
        {
          identifier: 'history-close',
          name: '历史结束',
          enabled: true,
          role: 'user',
          content: '</dream_history>',
        },
        {
          identifier: 'dx',
          name: 'DX',
          enabled: true,
          role: 'user',
          content: '<dream_dx_setting>\n{{压缩相邻消息::above_dx}}\n{{压缩相邻消息::below_dx}}\n</dream_dx_setting>',
        },
      ],
      prompt_order: ['system', 'history-open', 'history-1', 'history-2', 'history-close', 'dx'],
      extensions: {
        tavern_helper: {
          scripts: [
            {
              id: 'helper-native-1',
              type: 'script',
              name: '压缩相邻消息',
              enabled: true,
              info: 'test',
              content: "import 'https://testingcf.jsdelivr.net/gh/StageDog/tavern_resource/dist/酒馆助手/压缩相邻消息/index.js'",
              data: {
                delimiter: {
                  type: 'double newline',
                  value: '\n\n',
                },
                stop_string: '/(?:</observed_pice>|<\\|im_end\\|>)/',
                depth_injection: {
                  threshold: 10,
                  above: {
                    enabled: true,
                    type: 'placeholder',
                    placeholder: '{{压缩相邻消息::above_dx}}',
                  },
                  below: {
                    enabled: true,
                    type: 'placeholder',
                    placeholder: '{{压缩相邻消息::below_dx}}',
                  },
                },
                chat_history: {
                  type: 'squash_into_one',
                  squash_role: 'user',
                  user_prefix: '<observed_piece class="下段剧情指令">\n',
                  user_suffix: '\n</observed_piece>',
                  assistant_prefix: '<observed_piece class="剧情">\n',
                  assistant_suffix: '\n</observed_piece>',
                  system_prefix: '<observed_piece class="设定">\n',
                  system_suffix: '\n</observed_piece>',
                },
              },
            },
          ],
        },
      },
    })

    const preset = {
      id: 'preset-native-1',
      userId: 'user-1',
      name: '模块 helper 预设',
      description: '',
      rawJson: {},
      parsedConfig: parsed,
      modelParams: parsed.modelParams,
      isDefault: false,
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
    }

    const prompt = assemblePrompt({
      context: {
        novel: {
          id: 'n1',
          userId: 'u1',
          title: '星海长夜',
          description: '',
          styleGuide: '',
          presetId: null,
          wordCountTarget: 5000,
          status: 'drafting',
          characterTemplate: [],
          createdAt: new Date().toISOString(),
          updatedAt: new Date().toISOString(),
        },
        chapter: {
          id: 'c1',
          novelId: 'n1',
          orderIndex: 1,
          title: '第一章',
          content: '',
          plotDirective: '推进冲突',
          wordCount: 0,
          status: 'outline',
          generationLog: null,
          createdAt: new Date().toISOString(),
          updatedAt: new Date().toISOString(),
        },
        previousChapters: [],
        worldEntries: [],
        characters: [],
        events: [],
        authorName: '作者',
        action: 'generate_chapter',
      },
      preset,
      action: 'generate_chapter',
    })

    const transformed = applyNativePromptCompatibility({
      preset: prompt.preset,
      messages: prompt.messages,
    })
    const stopRules = collectNativeStopRules({ preset: prompt.preset })

    expect(transformed.length).toBeLessThan(prompt.messages.length)
    expect(transformed.some((message) => message.content.includes('<observed_piece class="设定">\n第一段前情'))).toBe(true)
    expect(transformed.every((message) => !message.content.includes('{{压缩相邻消息::above_dx}}'))).toBe(true)
    expect(transformed.every((message) => !message.content.includes('{{压缩相邻消息::below_dx}}'))).toBe(true)
    expect(applyNativeStopRules('正文内容<|im_end|>后续内容', stopRules)).toBe('正文内容')
  })

  it('rebuilds preset dto from raw json when stored parsed config is stale', () => {
    const rawJson = {
      prompts: [
        {
          identifier: 'system',
          name: '系统',
          enabled: true,
          role: 'system',
          content: '原始系统提示',
        },
      ],
      prompt_order: ['system'],
      extensions: {
        tavern_helper: {
          scripts: [
            {
              id: 'helper-1',
              type: 'script',
              name: '消息改写器',
              enabled: true,
              info: 'test',
              content: 'console.log("fresh helper")',
            },
          ],
        },
      },
    } satisfies Record<string, unknown>

    const staleParsedConfig = parsePreset({
      prompts: rawJson.prompts,
      prompt_order: rawJson.prompt_order,
    })

    const dto = toPresetDto({
      id: 'preset-1',
      user_id: 'user-1',
      name: '浮生 Soul',
      description: '',
      raw_json: rawJson,
      parsed_config: staleParsedConfig,
      model_params: staleParsedConfig.modelParams,
      is_default: false,
      created_at: new Date(),
      updated_at: new Date(),
    })

    expect(dto.parsedConfig.lingjingContext.helperScripts).toHaveLength(1)
    expect(dto.parsedConfig.lingjingContext.helperScripts[0]?.content).toContain('fresh helper')
    expect(dto.modelParams).toEqual(dto.parsedConfig.modelParams)
  })

  it('builds a compact preset list dto for list pages', () => {
    const rawJson = {
      prompts: [
        {
          identifier: 'system',
          name: '系统',
          enabled: true,
          role: 'system',
          content: '列表页不需要整包预设',
        },
      ],
      prompt_order: ['system'],
    } satisfies Record<string, unknown>

    const parsedConfig = parsePreset(rawJson)
    const dto = toPresetListItemDto({
      id: 'preset-list-1',
      user_id: 'user-1',
      name: '轻量预设',
      description: '只给列表页展示摘要',
      raw_json: rawJson,
      parsed_config: parsedConfig,
      model_params: parsedConfig.modelParams,
      is_default: true,
      created_at: new Date(),
      updated_at: new Date(),
    })

    expect(dto.promptCount).toBe(1)
    expect(dto.isDefault).toBe(true)
    expect('rawJson' in dto).toBe(false)
    expect('parsedConfig' in dto).toBe(false)
  })
})
