'use client'

import { AlertTriangle, Car, Check, Loader2 } from 'lucide-react'
import { cn } from '@/lib/utils'
import type {
  QuickFindAction,
  QuickFindSituation,
  QuickFindTone,
} from '@/features/cotizaciones/usa/utils/quick-find-situation'

interface ToneStyle {
  box: string
  title: string
  icon: 'spinner' | 'warning' | 'check' | null
  iconClass: string
}

/**
 * Un tono por situación. Los hues del tema como color de TEXTO van con su
 * token `-ink` (los base se caen por debajo de 4.5:1 en oscuro); el ámbar
 * mantiene la receta literal que ya usa el resto del repo, porque no tiene
 * token de tema.
 */
const TONES: Record<QuickFindTone, ToneStyle> = {
  progress: {
    box: 'border-(--color-line) bg-(--color-surface) text-(--color-ink-soft)',
    title: 'text-(--color-ink)',
    icon: 'spinner',
    iconClass: 'text-(--color-copper)',
  },
  neutral: {
    box: 'border-(--color-line) bg-(--color-surface) text-(--color-ink-soft)',
    title: 'text-(--color-ink)',
    icon: null,
    iconClass: '',
  },
  warn: {
    box: 'border-amber-300/70 bg-amber-50 text-amber-700 dark:border-amber-700/50 dark:bg-amber-900/20 dark:text-amber-300/90',
    title: 'text-amber-800 dark:text-amber-200',
    icon: 'warning',
    iconClass: 'text-amber-600 dark:text-amber-400',
  },
  error: {
    box: 'border-(--color-rust-ink)/30 bg-(--color-rust-soft) text-(--color-rust-ink)',
    title: 'text-(--color-rust-ink)',
    icon: 'warning',
    iconClass: 'text-(--color-rust)',
  },
  success: {
    box: 'border-(--color-pine-ink)/30 bg-(--color-pine-soft) text-(--color-pine-ink)',
    title: 'text-(--color-pine-ink)',
    icon: 'check',
    iconClass: 'text-(--color-pine)',
  },
}

function ToneIcon({ tone }: { tone: QuickFindTone }) {
  const style = TONES[tone]
  if (style.icon === 'spinner') {
    return (
      <Loader2
        size={14}
        className={cn('shrink-0 animate-spin', style.iconClass)}
      />
    )
  }
  if (style.icon === 'warning') {
    return (
      <AlertTriangle size={14} className={cn('shrink-0', style.iconClass)} />
    )
  }
  if (style.icon === 'check') {
    return <Check size={14} className={cn('shrink-0', style.iconClass)} />
  }
  return null
}

/**
 * Pinta **una** `QuickFindSituation` del importador: una frase de qué pasó y
 * como mucho dos acciones, la principal siempre a la izquierda y con peso
 * visual distinto de la secundaria.
 *
 * Es puramente presentacional: no conoce el store ni los handlers, solo emite
 * el id de la acción que el asesor tocó. Toda la decisión de qué situación
 * mostrar vive en `resolveQuickFindSituation` (pura y testeada).
 */
export function QuickFindStatusPanel({
  situation,
  busy,
  onAction,
}: {
  situation: QuickFindSituation
  /** Hay trabajo en vuelo: bloquea el doble submit de las acciones. */
  busy?: boolean
  onAction: (action: QuickFindAction) => void
}) {
  if (situation.kind === 'none') {
    return null
  }

  const tone = TONES[situation.tone]
  // Con la píldora de estado ya resuelta ("Ya seleccionado"), la única acción
  // que queda no es una llamada a la acción: se pinta discreta.
  const quietPrimary = situation.badge != null

  return (
    <div
      className={cn(
        'mt-3 flex flex-wrap items-center gap-x-3 gap-y-2 rounded-md border p-2.5 text-xs',
        tone.box,
      )}
    >
      {situation.thumb ? (
        situation.thumb.imageUrl ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img
            src={situation.thumb.imageUrl}
            alt=""
            className="h-11 w-14 shrink-0 rounded object-cover"
          />
        ) : (
          <div className="flex h-11 w-14 shrink-0 items-center justify-center rounded bg-(--color-surface-3) text-(--color-ink-faint)">
            <Car size={16} />
          </div>
        )
      ) : (
        <ToneIcon tone={situation.tone} />
      )}

      {/* `min-w-[10rem]`: si las acciones no entran al lado (la etiqueta larga de
          «Sacar de la papelera y reintentar»), bajan a otra línea en vez de
          estrujar el texto a una columna de una palabra. */}
      <div className="min-w-[10rem] flex-1">
        {/* Con miniatura el título es el nombre del vehículo (se recorta en
            una línea); sin ella es la frase de qué pasó, que tiene que poder
            leerse entera. */}
        <p
          className={cn(
            'text-sm font-medium',
            situation.thumb && 'truncate',
            tone.title,
          )}
        >
          {situation.title}
        </p>
        {situation.detail && <p className="mt-0.5">{situation.detail}</p>}
        {situation.note && (
          <p className="mt-0.5 opacity-80">{situation.note}</p>
        )}
      </div>

      {situation.badge && (
        <span className="shrink-0 whitespace-nowrap rounded-full bg-(--color-copper)/15 px-2.5 py-1 text-xs font-medium text-(--color-copper-ink)">
          {situation.badge}
        </span>
      )}

      {(situation.primary || situation.secondary) && (
        // Las acciones van juntas: si no entran al lado del texto, bajan las dos a la
        // línea siguiente (alineadas a la derecha), no una sola.
        <div className="ml-auto flex shrink-0 items-center gap-3">
          {situation.primary && (
            <button
              type="button"
              onClick={() => onAction(situation.primary!.action)}
              disabled={busy}
              className={cn(
                'btn btn-sm shrink-0',
                quietPrimary ? 'btn-ghost' : 'btn-copper',
              )}
            >
              {situation.primary.label}
            </button>
          )}
          {situation.secondary && (
            <button
              type="button"
              onClick={() => onAction(situation.secondary!.action)}
              disabled={busy}
              className="btn btn-ghost btn-sm shrink-0"
            >
              {situation.secondary.label}
            </button>
          )}
        </div>
      )}
    </div>
  )
}
