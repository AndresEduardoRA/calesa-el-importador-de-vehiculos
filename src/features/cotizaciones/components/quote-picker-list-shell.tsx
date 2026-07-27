'use client'

/**
 * Card propia de un selector paginado del cotizador (vehículo, cliente…):
 * header fijo (orden/filtro), lista scrolleable en medio y footer fijo
 * (paginación) — para que el drawer/modal que la contiene nunca necesite
 * scroll estructural, solo la lista interna. Requiere que el contenedor
 * padre le dé una altura definida (`flex-1`/`h-full`).
 */
export function QuotePickerListShell({
  header,
  footer,
  children,
}: {
  header?: React.ReactNode
  footer: React.ReactNode
  children: React.ReactNode
}) {
  return (
    <div className="flex h-full min-h-0 flex-col overflow-hidden rounded-lg border border-(--color-line) bg-(--color-surface)">
      {header && (
        <div className="shrink-0 space-y-3 border-b border-(--color-line) p-3">
          {header}
        </div>
      )}

      <div className="min-h-0 flex-1 overflow-y-auto p-3">{children}</div>

      <div className="shrink-0 border-t border-(--color-line) p-3">
        {footer}
      </div>
    </div>
  )
}
