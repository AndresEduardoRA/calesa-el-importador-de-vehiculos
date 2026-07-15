'use client'

import { cn } from '@/lib/utils'
import { Moon, Sun } from 'lucide-react'
import { useEffect, useSyncExternalStore } from 'react'

const listeners = new Set<() => void>()

function notify() {
  listeners.forEach((listener) => listener())
}

function subscribe(listener: () => void) {
  listeners.add(listener)
  return () => listeners.delete(listener)
}

function getSnapshot() {
  return document.documentElement.classList.contains('dark')
}

function getServerSnapshot() {
  return false
}

function applyTheme(dark: boolean) {
  document.documentElement.classList.toggle('dark', dark)
  localStorage.setItem('theme', dark ? 'dark' : 'light')
  notify()
}

export function ThemeToggle() {
  const dark = useSyncExternalStore(subscribe, getSnapshot, getServerSnapshot)

  // Aplica el tema inicial (localStorage o preferencia del SO) una vez montado
  // en cliente: evita leer localStorage/matchMedia durante el render del server.
  useEffect(() => {
    const stored = localStorage.getItem('theme')
    const prefersDark = window.matchMedia(
      '(prefers-color-scheme: dark)',
    ).matches
    const isDark = stored ? stored === 'dark' : prefersDark
    applyTheme(isDark)
  }, [])

  function toggle() {
    applyTheme(!dark)
  }

  return (
    <button
      type="button"
      onClick={toggle}
      aria-label={dark ? 'Cambiar a modo claro' : 'Cambiar a modo oscuro'}
      aria-pressed={dark}
      className={cn(
        'inline-flex items-center justify-center gap-2 w-11 h-11 rounded-full border px-3 py-2 text-sm font-medium transition-colors duration-200',
        dark
          ? 'border-brand-600 bg-brand-500 text-white'
          : 'border-(--color-line-strong) bg-(--color-surface) text-foreground',
      )}
    >
      {dark ? <Sun size={16} /> : <Moon size={16} />}
    </button>
  )
}
