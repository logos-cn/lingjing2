import { defineStore } from 'pinia'

import type { ToastMessage } from '../types/models'

const APP_SIDEBAR_STORAGE_KEY = 'lingjing.appSidebarCollapsed'

function createToastId() {
  if (typeof globalThis.crypto?.randomUUID === 'function') {
    return globalThis.crypto.randomUUID()
  }

  return `toast-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`
}

function readStoredBoolean(key: string, fallback: boolean) {
  if (typeof window === 'undefined') {
    return fallback
  }

  const raw = window.localStorage.getItem(key)
  if (raw == null) {
    return fallback
  }

  return raw === 'true'
}

function writeStoredBoolean(key: string, value: boolean) {
  if (typeof window === 'undefined') {
    return
  }

  window.localStorage.setItem(key, String(value))
}

export const useUiStore = defineStore('ui', {
  state: () => ({
    appSidebarCollapsed: readStoredBoolean(APP_SIDEBAR_STORAGE_KEY, false),
    leftCollapsed: false,
    rightCollapsed: false,
    writingTab: 'worldbook',
    toasts: [] as ToastMessage[],
  }),
  actions: {
    toggleAppSidebar() {
      this.appSidebarCollapsed = !this.appSidebarCollapsed
      writeStoredBoolean(APP_SIDEBAR_STORAGE_KEY, this.appSidebarCollapsed)
    },
    toggleLeft() {
      this.leftCollapsed = !this.leftCollapsed
    },
    toggleRight() {
      this.rightCollapsed = !this.rightCollapsed
    },
    setWritingTab(tab: string) {
      this.writingTab = tab
    },
    pushToast(input: Omit<ToastMessage, 'id'>) {
      const toast = { id: createToastId(), ...input }
      this.toasts.push(toast)
      setTimeout(() => {
        this.toasts = this.toasts.filter((item) => item.id !== toast.id)
      }, 3200)
    },
    removeToast(id: string) {
      this.toasts = this.toasts.filter((item) => item.id !== id)
    },
  },
})
