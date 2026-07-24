'use client'

/**
 * Botón de acceso rápido a una sección de datos de la cotización (vehículo,
 * cliente, invoice, catálogo). Abre su modal correspondiente y refleja de un
 * vistazo si la sección está pendiente o completa (con el dato ya elegido).
 */
export function QuoteSectionButton({
  icon,
  label,
  complete,
  valueLabel,
  onClick,
}: {
  icon: React.ReactNode
  label: string
  complete?: boolean
  valueLabel?: string | null | undefined
  onClick: () => void
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      className="flex min-w-0 flex-1 items-center gap-2 rounded-lg border border-(--color-line) bg-(--color-surface-2) px-3 py-2 text-left text-sm transition-colors hover:border-(--color-copper)/60 hover:bg-(--color-surface)"
    >
      {complete != null &&
        (complete ? (
          <span className="inline-flex h-2 w-2 shrink-0 rounded-full bg-(--color-copper)" />
        ) : (
          <span className="h-2 w-2 shrink-0 rounded-full bg-(--color-ink-faint)/50" />
        ))}
      <span className="shrink-0 text-(--color-ink-faint)">{icon}</span>
      <span className="min-w-0 flex-1 truncate">
        <span className="font-medium">{label}</span>
        {valueLabel && (
          <span className="ml-1 truncate text-(--color-ink-faint)">
            · {valueLabel}
          </span>
        )}
      </span>
    </button>
  )
}
