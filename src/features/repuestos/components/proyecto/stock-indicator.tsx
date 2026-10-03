'use client'

import { Package } from 'lucide-react'

/**
 * La marca de «está en stock» (B8) de un repuesto en la hoja del proyecto: una caja
 * junto al botón de abrir. Un repuesto en stock sigue en la hoja de su proyecto
 * (con su precio y sus compras, que cuentan en el margen) hasta que sale por
 * `/repuestos/stock`; la marca abre el drawer, donde se ve desde cuándo y por qué.
 * Presentacional.
 */
export function StockIndicator({
  itemName,
  note,
  onOpen,
}: {
  itemName: string
  note: string | null
  onOpen: () => void
}) {
  const label = `${itemName} está en stock${note ? `: ${note}` : ''}`
  return (
    <button
      type="button"
      data-stock-indicator
      aria-label={label}
      title={label}
      onClick={onOpen}
      className="flex h-8 w-7 items-center justify-center rounded-md text-(--color-copper-ink) outline-none hover:bg-(--color-paper-soft) focus-visible:ring-2 focus-visible:ring-(--color-copper)"
    >
      <Package size={13} aria-hidden />
    </button>
  )
}
