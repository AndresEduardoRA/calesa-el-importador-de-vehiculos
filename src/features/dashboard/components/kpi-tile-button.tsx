'use client'

import { useUrlState } from '@/hooks/use-url-state'
import { cn } from '@/lib/utils'
import { PANEL_PARAM } from './section-drawer/panel-param'

const TONE_CLASS = {
  default: '',
  rust: 'text-(--color-rust)',
  amber: 'text-(--color-amber-ink)',
} as const

/**
 * Tarjeta-número clicable de la fila de KPI: abre el `SectionDrawer` de esa
 * sección. Es a `SectionDrawerButton` lo que la tarjeta entera es al botón
 * "Ver detalle" — mismo mecanismo (`?panel=`), otra superficie de disparo.
 */
export function KpiTileButton({
  value,
  label,
  panelId,
  tone = 'default',
}: {
  value: string
  label: string
  panelId: string
  tone?: keyof typeof TONE_CLASS
}) {
  const [, setOpen] = useUrlState(PANEL_PARAM, { history: 'push' })

  return (
    <button
      type="button"
      onClick={() => setOpen(panelId)}
      className="min-w-0 rounded-xl border border-(--color-line) bg-(--color-surface) px-5 py-4 text-left transition-colors hover:border-(--color-line-strong) hover:bg-(--color-surface-2)"
    >
      <p
        className={cn(
          'tabular text-3xl font-semibold tracking-tight',
          TONE_CLASS[tone],
        )}
      >
        {value}
      </p>
      <p className="mt-2 text-xs text-(--color-ink-faint)">{label}</p>
    </button>
  )
}
