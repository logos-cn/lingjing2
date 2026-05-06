import { randomUUID } from 'node:crypto'

import { createNativeCompatibilityDiagnostic, isNativeCompatibleHelperScript } from './tavern-helper-native.js'
import type { HelperDiagnostic, ParsedPreset, PromptContext } from '../types/domain.js'

interface RuntimeListener {
  id: string
  event: string
  handler: (...args: any[]) => unknown
  once: boolean
  priority: number
  order: number
}

export const tavernEventTypes = {
  MESSAGE_RECEIVED: 'message_received',
  MESSAGE_UPDATED: 'message_updated',
  CHAT_CHANGED: 'chat_id_changed',
  CHARACTER_MESSAGE_RENDERED: 'character_message_rendered',
  OAI_PRESET_CHANGED_BEFORE: 'oai_preset_changed_before',
  OAI_PRESET_CHANGED_AFTER: 'oai_preset_changed_after',
  GENERATE_BEFORE_COMBINE_PROMPTS: 'generate_before_combine_prompts',
  GENERATE_AFTER_COMBINE_PROMPTS: 'generate_after_combine_prompts',
  GENERATE_AFTER_DATA: 'generate_after_data',
  CHAT_COMPLETION_PROMPT_READY: 'chat_completion_prompt_ready',
  GENERATION_STARTED: 'generation_started',
  GENERATION_STOPPED: 'generation_stopped',
  GENERATION_ENDED: 'generation_ended',
  STREAM_TOKEN_RECEIVED: 'stream_token_received',
  STREAM_REASONING_DONE: 'stream_reasoning_done',
} as const

export const helperIframeEventTypes = {
  GENERATION_STARTED: 'js_generation_started',
  STREAM_TOKEN_RECEIVED_FULLY: 'js_stream_token_received_fully',
  STREAM_TOKEN_RECEIVED_INCREMENTALLY: 'js_stream_token_received_incrementally',
  GENERATION_ENDED: 'js_generation_ended',
} as const

export function createTavernHelperRuntime(input: {
  preset: ParsedPreset
  promptContext: PromptContext
  action: string
}) {
  const listeners = new Map<string, RuntimeListener[]>()
  const timeouts = new Set<ReturnType<typeof setTimeout>>()
  const diagnostics: HelperDiagnostic[] = []
  let listenerOrder = 0

  function addListener(event: string, handler: (...args: any[]) => unknown, options?: { once?: boolean; priority?: number }) {
    const entry: RuntimeListener = {
      id: randomUUID(),
      event,
      handler,
      once: options?.once ?? false,
      priority: options?.priority ?? 0,
      order: listenerOrder++,
    }
    const bucket = listeners.get(event) ?? []
    bucket.push(entry)
    listeners.set(event, bucket)

    return {
      stop() {
        const current = listeners.get(event) ?? []
        listeners.set(
          event,
          current.filter((item) => item.id !== entry.id),
        )
      },
    }
  }

  async function emit(event: string, ...args: any[]) {
    const current = [...(listeners.get(event) ?? [])].sort((left, right) =>
      left.priority === right.priority ? left.order - right.order : left.priority - right.priority,
    )

    for (const listener of current) {
      try {
        await listener.handler(...args)
      } catch (error) {
        diagnostics.push({
          scriptId: `listener:${listener.id}`,
          scriptName: event,
          error: error instanceof Error ? error.message : String(error),
        })
      }

      if (listener.once) {
        const bucket = listeners.get(event) ?? []
        listeners.set(
          event,
          bucket.filter((item) => item.id !== listener.id),
        )
      }
    }
  }

  // P0 security: No runtime JS execution. Native-compatible scripts are handled
  // declaratively via applyNativePromptCompatibility / collectNativeStopRules.
  // Arbitrary helper script execution (vm.runInContext / new Function) has been
  // removed to prevent sandbox escape and code injection.
  for (const script of input.preset.lingjingContext.helperScripts.filter((item) => item.enabled && item.content.trim())) {
    try {
      const nativeDiagnostic = createNativeCompatibilityDiagnostic(script)
      if (nativeDiagnostic && isNativeCompatibleHelperScript(script)) {
        diagnostics.push(nativeDiagnostic)
        continue
      }

      diagnostics.push({
        scriptId: script.id,
        scriptName: script.name,
        error: `[已禁用] 脚本 "${script.name}" 使用了不支持的 API，已跳过执行。出于安全考虑，灵境不再执行不可信 Helper Script。请将脚本简化为纯事件注册和变量操作。`,
        level: 'warning',
      })
    } catch (error) {
      diagnostics.push({
        scriptId: script.id,
        scriptName: script.name,
        error: error instanceof Error ? error.message : String(error),
        level: 'error',
      })
    }
  }

  return {
    diagnostics,
    tavernEventTypes,
    helperIframeEventTypes,
    async emit(event: string, ...args: any[]) {
      await emit(event, ...args)
    },
    destroy() {
      for (const timer of timeouts) {
        clearTimeout(timer)
      }
      timeouts.clear()
      listeners.clear()
    },
  }
}
