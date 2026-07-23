'use client'

import { useSyncExternalStore } from 'react'

const STORAGE_KEY = 'sidebar-collapsed'
const listeners = new Set<() => void>()

function subscribe(listener: () => void) {
  listeners.add(listener)
  return () => listeners.delete(listener)
}

function getSnapshot() {
  return localStorage.getItem(STORAGE_KEY) === '1'
}

function getServerSnapshot() {
  return false
}

/** Preferencia de sidebar comprimido/expandido (desktop), compartida entre
 * `Sidebar` (que la lee) y `TopbarApp` (que expone el botón que la cambia). */
export function useSidebarCollapsed() {
  return useSyncExternalStore(subscribe, getSnapshot, getServerSnapshot)
}

export function toggleSidebarCollapsed() {
  const next = localStorage.getItem(STORAGE_KEY) !== '1'
  localStorage.setItem(STORAGE_KEY, next ? '1' : '0')
  listeners.forEach((listener) => listener())
}
