'use client'

import { useSyncExternalStore } from 'react'
import { ArrowLeft, ArrowRight } from 'lucide-react'

/**
 * Lo que se usa de la Navigation API, que la `lib.dom` de TypeScript todavía no
 * declara en `window`. Sus entradas son sólo las de este sitio: `canGoBack` en
 * `false` dice que volver saldría del panel (o que no hay nada atrás).
 */
type NavigationState = EventTarget & {
  readonly canGoBack: boolean
  readonly canGoForward: boolean
}

function navigationState(): NavigationState | undefined {
  return (window as Window & { navigation?: NavigationState }).navigation
}

function subscribe(onChange: () => void) {
  const navigation = navigationState()
  navigation?.addEventListener('currententrychange', onChange)
  return () => navigation?.removeEventListener('currententrychange', onChange)
}

// Sin Navigation API no se puede saber: los botones quedan activos.
const getCanGoBack = () => navigationState()?.canGoBack ?? true
const getCanGoForward = () => navigationState()?.canGoForward ?? true
const getServerSnapshot = () => true

const buttonClass =
  'h-11 w-11 shrink-0 items-center justify-center rounded-lg text-(--color-ink-soft) transition-colors enabled:hover:bg-(--color-surface-2) enabled:hover:text-foreground disabled:opacity-35 lg:h-9 lg:w-9'

/** Atrás y adelante del navegador, que la app instalada no muestra. */
export function HistoryButtons() {
  const canGoBack = useSyncExternalStore(
    subscribe,
    getCanGoBack,
    getServerSnapshot,
  )
  const canGoForward = useSyncExternalStore(
    subscribe,
    getCanGoForward,
    getServerSnapshot,
  )

  return (
    <>
      <button
        type="button"
        onClick={() => window.history.back()}
        disabled={!canGoBack}
        aria-label="Atrás"
        title="Atrás"
        className={`flex ${buttonClass}`}
      >
        <ArrowLeft size={18} />
      </button>
      {/* En celular no entra: queda sólo atrás. */}
      <button
        type="button"
        onClick={() => window.history.forward()}
        disabled={!canGoForward}
        aria-label="Adelante"
        title="Adelante"
        className={`hidden lg:flex ${buttonClass}`}
      >
        <ArrowRight size={18} />
      </button>
    </>
  )
}
