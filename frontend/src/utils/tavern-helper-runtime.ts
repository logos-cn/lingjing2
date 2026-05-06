import type { HelperDiagnostic, Preset } from '../types/models'
import {
  applyNativeStopRules,
  collectNativeStopRules,
  createNativeCompatibilityDiagnostic,
  isNativeCompatibleHelperScript,
  type NativeStopRule,
} from './tavern-helper-native'

interface RuntimeListener {
  id: string
  event: string
  handler: (...args: unknown[]) => unknown
  once: boolean
  priority: number
  order: number
}

interface RuntimeChatMessage {
  mes: string
  is_user: boolean
  name?: string
  extra?: Record<string, unknown>
  gen_started?: boolean
  swipe_id?: number
  [key: string]: unknown
}

export interface TavernHelperMessageState {
  messageId: number
  visibleText: string
  reasoningText: string
  reasoningState: 'none' | 'thinking' | 'done'
}

const tavernEventTypes = {
  MESSAGE_RECEIVED: 'message_received',
  MESSAGE_UPDATED: 'message_updated',
  CHAT_CHANGED: 'chat_id_changed',
  CHARACTER_MESSAGE_RENDERED: 'character_message_rendered',
  STREAM_TOKEN_RECEIVED: 'stream_token_received',
  OAI_PRESET_CHANGED_AFTER: 'oai_preset_changed_after',
  GENERATION_STARTED: 'generation_started',
  GENERATION_ENDED: 'generation_ended',
  GENERATION_STOPPED: 'generation_stopped',
} as const

const helperIframeEventTypes = {
  GENERATION_STARTED: 'js_generation_started',
  STREAM_TOKEN_RECEIVED_FULLY: 'js_stream_token_received_fully',
  STREAM_TOKEN_RECEIVED_INCREMENTALLY: 'js_stream_token_received_incrementally',
  GENERATION_ENDED: 'js_generation_ended',
} as const

function createChainableJQueryStub(runtimeWindow: Window & Record<string, unknown>) {
  const bindTarget = (value: unknown) => {
    const eventTarget = value && typeof value === 'object' && 'addEventListener' in (value as Record<string, unknown>)
      ? (value as EventTarget)
      : null

    const chain = {
      on(eventName: string, handler: EventListenerOrEventListenerObject) {
        eventTarget?.addEventListener?.(eventName, handler)
        return chain
      },
      off(eventName: string, handler: EventListenerOrEventListenerObject) {
        eventTarget?.removeEventListener?.(eventName, handler)
        return chain
      },
      append() {
        return chain
      },
      appendTo() {
        return chain
      },
      remove() {
        return chain
      },
      val() {
        return ''
      },
      prop() {
        return chain
      },
      trigger() {
        return chain
      },
      find() {
        return chain
      },
      text() {
        return ''
      },
      html() {
        return ''
      },
      attr() {
        return ''
      },
      addClass() {
        return chain
      },
      removeClass() {
        return chain
      },
      toggleClass() {
        return chain
      },
      each() {
        return chain
      },
      css() {
        return chain
      },
      length: 0,
    }

    return chain
  }

  return (value?: unknown) => {
    if (typeof value === 'function') {
      queueMicrotask(() => {
        value()
      })
      return bindTarget(runtimeWindow)
    }

    return bindTarget(value ?? runtimeWindow)
  }
}

function cloneRecord(value: unknown) {
  return value && typeof value === 'object' && !Array.isArray(value) ? { ...(value as Record<string, unknown>) } : {}
}

function replaceRecordContents(target: Record<string, unknown>, next: Record<string, unknown>) {
  for (const key of Object.keys(target)) {
    delete target[key]
  }

  Object.assign(target, next)
}

export class TavernHelperBrowserRuntime {
  private listeners = new Map<string, RuntimeListener[]>()

  private listenerOrder = 0

  private chat: RuntimeChatMessage[] = []

  private accumulatedText = ''

  private accumulatedReasoning = ''

  private assistantMessageId = 0

  private diagnostics: HelperDiagnostic[] = []

  private nativeStopRules: NativeStopRule[] = []

  private scriptVariables = new Map<string, Record<string, unknown>>()

  private buttonEvents = new Map<string, string>()

  private scriptInfo = new Map<string, string>()

  private contextState = {
    powerUserSettings: {
      reasoning: {
        auto_parse: true,
        prefix: '<think>',
        suffix: '</think>',
        auto_expand: true,
      },
    },
    preset: {
      name: '',
      action: '',
    },
    novel: {
      title: '',
      description: '',
    },
    chapter: {
      title: '',
      plotDirective: '',
    },
  }

  private runtimeWindow: Window & Record<string, unknown>

  private runtimeDocument: Document

  private helperVariables: Record<string, unknown>

  private activePresetName = ''

  constructor(private preset: Preset) {
    this.runtimeDocument = window.document
    this.helperVariables = cloneRecord(preset.parsedConfig.lingjingContext.helperVariables)
    this.activePresetName = preset.name
    this.runtimeWindow = Object.create(window) as Window & Record<string, unknown>
    const runtimeWindowRecord = this.runtimeWindow as Record<string, unknown>
    runtimeWindowRecord.frameElement = { parentElement: document.body }
    runtimeWindowRecord.parent = window
    runtimeWindowRecord.top = window
    runtimeWindowRecord.fetch = window.fetch.bind(window)
    runtimeWindowRecord.chat = this.chat
    runtimeWindowRecord.updateMessageBlock = (messageId: number, message: RuntimeChatMessage) => {
      this.chat[messageId] = message
    }
    this.nativeStopRules = collectNativeStopRules(preset)

    this.bootstrapScripts()
  }

  getDiagnostics() {
    return this.diagnostics
  }

  consumeDiagnostics() {
    const diagnostics = [...this.diagnostics]
    this.diagnostics.length = 0
    return diagnostics
  }

  async startGeneration(input: {
    action: string
    novelTitle: string
    novelDescription?: string
    chapterTitle: string
    plotDirective?: string
  }) {
    this.contextState = {
      powerUserSettings: this.contextState.powerUserSettings,
      preset: {
        name: this.activePresetName,
        action: input.action,
      },
      novel: {
        title: input.novelTitle,
        description: input.novelDescription ?? '',
      },
      chapter: {
        title: input.chapterTitle,
        plotDirective: input.plotDirective ?? '',
      },
    }
    this.accumulatedText = ''
    this.accumulatedReasoning = ''
    this.chat.length = 0
    this.chat.push({
      mes: '',
      is_user: false,
      name: 'assistant',
      extra: {},
      gen_started: true,
    })

    await this.emit(tavernEventTypes.OAI_PRESET_CHANGED_AFTER)
    await this.emit(tavernEventTypes.CHAT_CHANGED, `${input.chapterTitle}:${Date.now()}`)
    await this.emit(tavernEventTypes.GENERATION_STARTED, input.action, {}, false)
    await this.emit(helperIframeEventTypes.GENERATION_STARTED, this.assistantMessageId)
    await this.emit(tavernEventTypes.MESSAGE_RECEIVED, this.assistantMessageId, 'generation')
    await this.emit(tavernEventTypes.CHARACTER_MESSAGE_RENDERED, this.assistantMessageId, 'generation')

    return this.readMessageState()
  }

  async applyToken(input: {
    text?: string
    reasoning?: string
    mode?: 'append' | 'replace'
  }) {
    const message = this.chat[this.assistantMessageId]
    if (!message) {
      return null
    }

    const nextMode = input.mode ?? 'append'
    const nextAccumulatedText = nextMode === 'replace' ? input.text ?? '' : `${this.accumulatedText}${input.text ?? ''}`
    this.accumulatedText = applyNativeStopRules(nextAccumulatedText, this.nativeStopRules)
    this.accumulatedReasoning =
      nextMode === 'replace' && input.reasoning ? input.reasoning : `${this.accumulatedReasoning}${input.reasoning ?? ''}`

    message.mes = this.accumulatedText
    message.gen_started = true
    message.extra = {
      ...(message.extra ?? {}),
      ...(this.accumulatedReasoning
        ? {
            reasoning: this.accumulatedReasoning,
            reasoning_type: 'parsed',
            reasoning_state: 'thinking',
          }
        : {}),
    }

    await this.emit(helperIframeEventTypes.STREAM_TOKEN_RECEIVED_INCREMENTALLY, {
      incrementalText: input.text ?? '',
      fullText: this.accumulatedText,
      visibleText: this.accumulatedText,
      reasoning: this.accumulatedReasoning,
      generationId: this.assistantMessageId,
    })
    await this.emit(tavernEventTypes.STREAM_TOKEN_RECEIVED, this.assistantMessageId)
    await this.emit(tavernEventTypes.MESSAGE_UPDATED, this.assistantMessageId)

    return this.readMessageState()
  }

  async finishGeneration() {
    const message = this.chat[this.assistantMessageId]
    if (!message) {
      return null
    }

    message.extra = {
      ...(message.extra ?? {}),
      ...(this.accumulatedReasoning
        ? {
            reasoning: this.accumulatedReasoning,
            reasoning_type: 'parsed',
            reasoning_state: 'done',
            reasoning_duration: 1,
          }
        : {}),
    }

    await this.emit(helperIframeEventTypes.STREAM_TOKEN_RECEIVED_FULLY, {
      text: message.mes,
      rawText: message.mes,
      reasoning: this.accumulatedReasoning,
      generationId: this.assistantMessageId,
    })
    await this.emit(helperIframeEventTypes.GENERATION_ENDED, {
      text: message.mes,
      rawText: message.mes,
      reasoning: this.accumulatedReasoning,
      generationId: this.assistantMessageId,
    })
    await this.emit(tavernEventTypes.MESSAGE_UPDATED, this.assistantMessageId)
    await this.emit(tavernEventTypes.CHARACTER_MESSAGE_RENDERED, this.assistantMessageId, 'generation')
    await this.emit(tavernEventTypes.GENERATION_ENDED, {
      text: message.mes,
      rawText: message.mes,
      reasoning: this.accumulatedReasoning,
      generationId: this.assistantMessageId,
    })

    return this.readMessageState()
  }

  destroy() {
    this.listeners.clear()
  }

  private getVariables(scriptId: string, options?: { type?: string }) {
    if (options?.type === 'script') {
      const current = this.scriptVariables.get(scriptId) ?? {}
      this.scriptVariables.set(scriptId, current)
      return current
    }

    return this.helperVariables
  }

  private updateVariablesWith(
    scriptId: string,
    updater: (value: Record<string, unknown>) => Record<string, unknown> | null | undefined,
    options?: { type?: string },
  ) {
    const current = this.getVariables(scriptId, options)
    const next = cloneRecord(updater(cloneRecord(current)))

    if (options?.type === 'script') {
      this.scriptVariables.set(scriptId, next)
      return next
    }

    replaceRecordContents(this.helperVariables, next)
    return this.helperVariables
  }

  private getButtonEvent(buttonName: string) {
    const key = String(buttonName ?? '').trim() || 'unnamed'
    const existing = this.buttonEvents.get(key)
    if (existing) {
      return existing
    }

    const eventName = `helper_button:${key}`
    this.buttonEvents.set(key, eventName)
    return eventName
  }

  private appendInexistentScriptButtons(buttons: Array<{ name?: string }>) {
    for (const button of buttons) {
      this.getButtonEvent(String(button?.name ?? ''))
    }
  }

  private notify(type: string, message: string) {
    const logger = type === 'error' ? console.error : type === 'warning' ? console.warn : console.log
    logger('[TavernHelper]', message)
  }

  private replaceScriptInfo(scriptId: string, message: string) {
    this.scriptInfo.set(scriptId, String(message ?? ''))
  }

  private bootstrapScripts() {
    for (const script of this.preset.parsedConfig.lingjingContext.helperScripts.filter((item) => item.enabled && item.content)) {
      const nativeDiagnostic = createNativeCompatibilityDiagnostic(script)
      if (nativeDiagnostic && isNativeCompatibleHelperScript(script)) {
        this.diagnostics.push(nativeDiagnostic)
        continue
      }

      this.diagnostics.push({
        scriptId: script.id,
        scriptName: script.name,
        error: '出于安全考虑，浏览器端不支持运行自定义 helper 脚本。该脚本已在服务端处理。',
        level: 'warning',
      })
    }
  }

  private addListener(event: string, handler: (...args: unknown[]) => unknown, options?: { once?: boolean; priority?: number }) {
    const entry: RuntimeListener = {
      id: globalThis.crypto?.randomUUID?.() ?? `listener-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
      event,
      handler,
      once: options?.once ?? false,
      priority: options?.priority ?? 0,
      order: this.listenerOrder++,
    }
    const bucket = this.listeners.get(event) ?? []
    bucket.push(entry)
    this.listeners.set(event, bucket)
  }

  private async emit(event: string, ...args: unknown[]) {
    const bucket = [...(this.listeners.get(event) ?? [])].sort((left, right) =>
      left.priority === right.priority ? left.order - right.order : left.priority - right.priority,
    )

    for (const listener of bucket) {
      try {
        await listener.handler(...args)
      } catch (error) {
        this.diagnostics.push({
          scriptId: listener.id,
          scriptName: listener.event,
          error: error instanceof Error ? error.message : String(error),
          level: 'error',
        })
      }

      if (listener.once) {
        const current = this.listeners.get(event) ?? []
        this.listeners.set(
          event,
          current.filter((item) => item.id !== listener.id),
        )
      }
    }
  }

  private readMessageState(): TavernHelperMessageState {
    const message = this.chat[this.assistantMessageId]
    const extra = (message?.extra ?? {}) as Record<string, unknown>
    const reasoningState = String(extra.reasoning_state ?? 'none')

    return {
      messageId: this.assistantMessageId,
      visibleText: String(message?.mes ?? ''),
      reasoningText: typeof extra.reasoning === 'string' ? extra.reasoning : '',
      reasoningState:
        reasoningState === 'thinking' || reasoningState === 'done'
          ? reasoningState
          : 'none',
    }
  }
}
