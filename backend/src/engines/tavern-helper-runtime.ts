import { randomUUID } from 'node:crypto'
import vm from 'node:vm'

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

function createDomLikeElement(tagName = 'DIV') {
  const element: Record<string, any> = {
    tagName,
    style: {},
    dataset: {},
    classList: {
      add() {},
      remove() {},
      toggle() {},
      contains() {
        return false
      },
    },
    parentElement: null,
    children: [] as unknown[],
    appendChild(child: unknown) {
      ;(element.children as unknown[]).push(child)
      return child
    },
    removeChild() {},
    remove() {},
    setAttribute() {},
    getAttribute() {
      return null
    },
    removeAttribute() {},
    querySelector() {
      return null
    },
    querySelectorAll() {
      return []
    },
    closest() {
      return null
    },
    addEventListener() {},
    removeEventListener() {},
    innerHTML: '',
    textContent: '',
  }

  return element
}

function createDocumentStub() {
  const body = createDomLikeElement('BODY')
  const head = createDomLikeElement('HEAD')

  return {
    body,
    head,
    documentElement: createDomLikeElement('HTML'),
    createElement(tagName: string) {
      return createDomLikeElement(String(tagName || 'DIV').toUpperCase())
    },
    createTextNode(text: string) {
      return { nodeType: 3, textContent: text }
    },
    getElementById() {
      return null
    },
    querySelector() {
      return null
    },
    querySelectorAll() {
      return []
    },
    addEventListener() {},
    removeEventListener() {},
  }
}

function createJQueryStub() {
  const chain = {
    on() {
      return chain
    },
    off() {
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

  return (arg?: unknown) => {
    if (typeof arg === 'function') {
      queueMicrotask(() => {
        try {
          arg()
        } catch {
          // Ignore browser-only ready callbacks in the server runtime.
        }
      })
      return chain
    }

    return chain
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

export function createTavernHelperRuntime(input: {
  preset: ParsedPreset
  promptContext: PromptContext
  action: string
}) {
  const listeners = new Map<string, RuntimeListener[]>()
  const timeouts = new Set<ReturnType<typeof setTimeout>>()
  const diagnostics: HelperDiagnostic[] = []
  const documentStub = createDocumentStub()
  const chatState: Array<Record<string, unknown>> = []
  const globalHelperVariables = cloneRecord(input.preset.lingjingContext.helperVariables)
  const scriptVariableStore = new Map<string, Record<string, unknown>>()
  const helperButtonEvents = new Map<string, string>()
  const helperScriptInfo = new Map<string, string>()
  const fallbackFetch =
    typeof fetch === 'function'
      ? fetch.bind(globalThis)
      : async () => new Response('', { status: 204, statusText: 'No Fetch Available' })
  const windowRef = {
    frameElement: {
      parentElement: documentStub.body,
    },
    document: documentStub,
    parent: null as unknown,
    top: null as unknown,
    chat: chatState,
    fetch: fallbackFetch,
    updateMessageBlock(messageId: number, message: Record<string, unknown>) {
      chatState[messageId] = message
    },
  } as Record<string, unknown>
  windowRef.parent = windowRef
  windowRef.top = windowRef

  const runtimeState = {
    reasoning: {
      auto_parse: true,
      prefix: '<think>',
      suffix: '</think>',
      auto_expand: true,
    },
  }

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

  function createTimer(handler: (...args: any[]) => void, timeout = 0, ...args: any[]) {
    const timer = setTimeout(() => {
      timeouts.delete(timer)
      handler(...args)
    }, timeout)
    timeouts.add(timer)
    return timer
  }

  const compatibilityContext = {
    powerUserSettings: {
      reasoning: runtimeState.reasoning,
    },
    preset: {
      name: input.promptContext.preset?.name ?? '',
      action: input.action,
    },
    novel: {
      title: input.promptContext.novel.title,
      description: input.promptContext.novel.description,
    },
    chapter: {
      title: input.promptContext.chapter.title,
      plotDirective: input.promptContext.chapter.plotDirective,
    },
  }

  const jqueryStub = createJQueryStub()

  function getVariables(scriptId: string, options?: { type?: string }) {
    if (options?.type === 'script') {
      const current = scriptVariableStore.get(scriptId) ?? {}
      scriptVariableStore.set(scriptId, current)
      return current
    }

    return globalHelperVariables
  }

  function updateVariablesWith(
    scriptId: string,
    updater: (value: Record<string, unknown>) => Record<string, unknown> | null | undefined,
    options?: { type?: string },
  ) {
    const current = getVariables(scriptId, options)
    const next = cloneRecord(updater(cloneRecord(current)))

    if (options?.type === 'script') {
      scriptVariableStore.set(scriptId, next)
      return next
    }

    replaceRecordContents(globalHelperVariables, next)
    return globalHelperVariables
  }

  function getButtonEvent(buttonName: string) {
    const key = String(buttonName ?? '').trim() || 'unnamed'
    const existing = helperButtonEvents.get(key)
    if (existing) {
      return existing
    }

    const eventName = `helper_button:${key}`
    helperButtonEvents.set(key, eventName)
    return eventName
  }

  function appendInexistentScriptButtons(buttons: Array<{ name?: string }>) {
    for (const button of buttons) {
      getButtonEvent(String(button?.name ?? ''))
    }
  }

  function notify(type: string, message: string) {
    const logger = type === 'error' ? console.error : type === 'warning' ? console.warn : console.log
    logger(`[tavern_helper]`, message)
  }

  function replaceScriptInfo(scriptId: string, message: string) {
    helperScriptInfo.set(scriptId, String(message ?? ''))
  }

  for (const script of input.preset.lingjingContext.helperScripts.filter((item) => item.enabled && item.content.trim())) {
    try {
      const nativeDiagnostic = createNativeCompatibilityDiagnostic(script)
      if (nativeDiagnostic && isNativeCompatibleHelperScript(script)) {
        diagnostics.push(nativeDiagnostic)
        continue
      }

      const sandbox: Record<string, unknown> = {
        console,
        globalThis: null,
        window: windowRef,
        self: windowRef,
        document: documentStub,
        navigator: { userAgent: 'Lingjing2.0 Helper Runtime' },
        location: { href: 'https://lingjing.local/runtime' },
        SillyTavern: {
          extensionSettings: {
            tavern_helper: {
              variables: globalHelperVariables,
            },
          },
          POPUP_TYPE: {
            TEXT: 'text',
          },
          POPUP_RESULT: {
            AFFIRMATIVE: true,
            NEGATIVE: false,
          },
          chat: chatState,
          getContext: () => compatibilityContext,
          async callGenericPopup(
            _content: unknown,
            _popupType: unknown,
            _initialValue: unknown,
            options?: { onOpen?: (popup: { content: unknown }) => unknown | Promise<unknown> },
          ) {
            await options?.onOpen?.({ content: documentStub.body })
            return false
          },
          updateMessageBlock(messageId: number, message: Record<string, unknown>) {
            chatState[messageId] = message
          },
        },
        tavern_events: tavernEventTypes,
        iframe_events: helperIframeEventTypes,
        eventOn: (event: string, handler: (...args: any[]) => unknown) => addListener(event, handler),
        eventOnce: (event: string, handler: (...args: any[]) => unknown) =>
          addListener(event, handler, { once: true }),
        eventMakeFirst: (event: string, handler: (...args: any[]) => unknown) =>
          addListener(event, handler, { priority: -1_000 }),
        eventMakeLast: (event: string, handler: (...args: any[]) => unknown) =>
          addListener(event, handler, { priority: 1_000 }),
        eventEmit: emit,
        getScriptId: () => script.id,
        getST: () => ({
          getContext: () => compatibilityContext,
        }),
        getVariables: (options?: { type?: string }) => getVariables(script.id, options),
        updateVariablesWith: (
          updater: (value: Record<string, unknown>) => Record<string, unknown> | null | undefined,
          options?: { type?: string },
        ) => updateVariablesWith(script.id, updater, options),
        appendInexistentScriptButtons,
        getButtonEvent,
        replaceScriptInfo: (message: string) => replaceScriptInfo(script.id, message),
        notify,
        log: (...args: unknown[]) => {
          console.debug(`[tavern_helper:${script.name}]`, ...args)
        },
        fetch: fallbackFetch,
        Response,
        Headers,
        Request,
        TextDecoder,
        TransformStream,
        MutationObserver: class {
          observe() {}
          disconnect() {}
          takeRecords() {
            return []
          }
        },
        requestAnimationFrame: (handler: (...args: any[]) => void) => createTimer(handler, 0),
        cancelAnimationFrame: clearTimeout,
        setTimeout: createTimer,
        clearTimeout,
        setInterval: createTimer,
        clearInterval: clearTimeout,
        $: jqueryStub,
        jQuery: jqueryStub,
      }

      sandbox.globalThis = sandbox

      const context = vm.createContext(sandbox)
      const compiled = new vm.Script(String(script.content), {
        filename: `tavern-helper-${script.id}.js`,
      })
      compiled.runInContext(context, { timeout: 1_000 })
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
