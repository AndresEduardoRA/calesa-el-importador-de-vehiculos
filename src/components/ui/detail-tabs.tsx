'use client'

import { useEffect, useRef, useState } from 'react'
import { useUrlState } from '@/hooks/use-url-state'
import { cn } from '@/lib/utils'

export interface DetailTabItem {
  key: string
  label: string
  icon: React.ReactNode
  count?: number
  /**
   * Estado de completitud del tab (opcional). Cuando se define, pinta un punto
   * de estado: apagado = incompleto, check copper = completo. El tab sigue
   * siendo clickeable en ambos casos.
   */
  complete?: boolean
  showLabel?: boolean
  content: React.ReactNode
}

/**
 * Tabs de una columna de detalle: un contenido voluminoso visible a la vez.
 *
 * Con `urlParam` el tab activo se guarda en la URL, de modo que volver a la
 * pantalla (o recargar, o compartir el enlace) reabre el mismo tab. Sin él,
 * el estado es local como siempre. Se gobierna aquí dentro —y no con
 * `value`/`onChange`— para que también puedan activarlo las páginas que son
 * Server Components.
 */
export function DetailTabs({
  tabs,
  ariaLabel,
  defaultKey,
  urlParam,
}: {
  tabs: DetailTabItem[]
  ariaLabel: string
  /** Tab inicial (por defecto, el primero). La URL gana sobre este valor. */
  defaultKey?: string | undefined
  /** Param de la URL donde guardar el tab activo (p. ej. `'qtab'`). */
  urlParam?: string | undefined
}) {
  const initialKey =
    defaultKey && tabs.some((t) => t.key === defaultKey)
      ? defaultKey
      : tabs[0]?.key
  const [urlActive, setUrlActive] = useUrlState(urlParam ?? null)
  const [internalActive, setInternalActive] = useState(initialKey)

  const active = urlParam ? (urlActive ?? initialKey) : internalActive
  const setActive = urlParam ? setUrlActive : setInternalActive
  const current = tabs.find((t) => t.key === active) ?? tabs[0]

  // La tira se desplaza dentro de su propio contenedor; la pestaña activa se trae a la vista al cargar y al cambiar.
  // Se mueve el `scrollLeft` de la tira a mano (y no `scrollIntoView`): éste además desplazaría la página.
  const stripRef = useRef<HTMLDivElement>(null)
  const currentKey = current?.key
  useEffect(() => {
    const strip = stripRef.current
    const tab = strip?.querySelector<HTMLElement>('[aria-selected="true"]')
    if (!strip || !tab) {
      return
    }
    const left = tab.offsetLeft - (strip.clientWidth - tab.offsetWidth) / 2
    strip.scrollLeft = Math.max(0, left)
  }, [currentKey])

  return (
    <div className="space-y-3">
      <h2 className="text-sm md:text-md font-semibold text-center">
        {current?.label}
      </h2>
      <hr />

      {/*
        `w-0 min-w-full`: la tira ocupa el ancho de su columna pero NO aporta su contenido al ancho mínimo de ella. Con
        `overflow-x-auto` solo, un contenedor de scroll sigue aportando el ancho de todas sus pestañas, y en una grilla
        o un flex la columna crecía hasta ahí (la ficha del lead medía 586 px en un viewport de 390).
      */}
      <div
        ref={stripRef}
        role="tablist"
        aria-label={ariaLabel}
        className="flex w-0 min-w-full gap-1 overflow-x-auto border-b border-(--color-line)"
      >
        {tabs.map((tab) => {
          const isActive = tab.key === current?.key
          return (
            <button
              key={tab.key}
              type="button"
              role="tab"
              aria-selected={isActive}
              onClick={() => setActive(tab.key)}
              className={cn(
                'flex flex-1 shrink-0 items-center justify-center gap-1.5 border-b-2 px-2.5 py-2.5 text-sm font-medium whitespace-nowrap transition-colors',
                isActive
                  ? 'border-(--color-copper) text-(--color-ink)'
                  : 'border-transparent text-(--color-ink-faint) hover:text-(--color-ink-soft)',
              )}
              title={tab.label}
            >
              {tab.complete != null &&
                (tab.complete ? (
                  <span className="inline-flex h-2 w-2 items-center justify-center rounded-full bg-(--color-copper) text-white" />
                ) : (
                  <span className="h-2 w-2 rounded-full bg-(--color-ink-faint)/50" />
                ))}
              {tab.icon}
              {tab.showLabel === false ? null : tab.label}
              {!!tab.count && (
                <span
                  className={cn(
                    'rounded-full px-1.5 py-0.5 text-xs',
                    isActive
                      ? 'bg-copper-soft text-(--color-copper-dark)'
                      : 'bg-(--color-surface-3) text-(--color-ink-soft)',
                  )}
                >
                  {tab.count}
                </span>
              )}
            </button>
          )
        })}
      </div>

      {current?.content}
    </div>
  )
}
