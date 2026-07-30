'use client'

import { createContext, useContext, useSyncExternalStore } from 'react'

/**
 * Estado del tema claro/oscuro. La fuente de verdad es la clase `dark` en
 * `<html>` (Tailwind 4 usa dark por clase: `@custom-variant dark (&:is(.dark *))`),
 * con `localStorage` como persistencia.
 *
 * El store es module-level y **quién aplica el tema inicial es el script
 * bloqueante del `<head>`** (ver `src/app/layout.tsx`), no un efecto de este
 * componente. Por eso el tema no depende de que un toggle esté montado: montar
 * este provider en el layout raíz basta para que cualquier control pueda leerlo
 * y escribirlo, y cerrar el menú que contiene el toggle no pierde nada.
 */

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

// El server no puede conocer la clase; el script del <head> ya la aplicó cuando
// React hidrata, así que useSyncExternalStore corrige en el primer commit.
function getServerSnapshot() {
  return false
}

function applyTheme(dark: boolean) {
  document.documentElement.classList.toggle('dark', dark)
  localStorage.setItem('theme', dark ? 'dark' : 'light')
  notify()
}

interface ThemeContextValue {
  dark: boolean
  toggle: () => void
  setDark: (dark: boolean) => void
}

const ThemeContext = createContext<ThemeContextValue | null>(null)

export function ThemeProvider({ children }: { children: React.ReactNode }) {
  const dark = useSyncExternalStore(subscribe, getSnapshot, getServerSnapshot)

  const value: ThemeContextValue = {
    dark,
    toggle: () => applyTheme(!dark),
    setDark: applyTheme,
  }

  return <ThemeContext.Provider value={value}>{children}</ThemeContext.Provider>
}

export function useTheme(): ThemeContextValue {
  const ctx = useContext(ThemeContext)
  if (!ctx) {
    throw new Error('useTheme debe usarse dentro de <ThemeProvider>')
  }
  return ctx
}
