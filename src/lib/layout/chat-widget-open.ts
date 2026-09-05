'use client'

import { useSyncExternalStore } from 'react'

const STORAGE_KEY = 'chat-widget-open'
const listeners = new Set<() => void>()

function subscribe(listener: () => void) {
  listeners.add(listener)
  return () => listeners.delete(listener)
}

function getSnapshot() {
  return sessionStorage.getItem(STORAGE_KEY) === '1'
}

function getServerSnapshot() {
  return false
}

/**
 * Abierto/cerrado del widget de chat flotante. `sessionStorage`, no
 * `localStorage` como `sidebar-collapsed.ts`: que el panel reaparezca solo
 * en una pestaña nueva, días después, es peor sorpresa que perder una
 * preferencia de sidebar — mismo criterio que `use-filter-memory.ts`.
 * Sobrevive un F5 dentro de la misma pestaña, no una sesión de browser
 * nueva.
 */
export function useChatWidgetOpen() {
  return useSyncExternalStore(subscribe, getSnapshot, getServerSnapshot)
}

export function setChatWidgetOpen(next: boolean) {
  sessionStorage.setItem(STORAGE_KEY, next ? '1' : '0')
  listeners.forEach((listener) => listener())
}
