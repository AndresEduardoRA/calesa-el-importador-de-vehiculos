'use client'

import {
  CURRENCY_OPTIONS,
  isPartCurrency,
  type PartCurrency,
} from '@/features/repuestos/lib/money'

/** El selector de moneda de una celda de la configuración: USD primero. */
export function CurrencySelect({
  group,
  value,
  disabled = false,
  onChange,
}: {
  group: string
  value: PartCurrency
  disabled?: boolean
  onChange: (currency: PartCurrency) => void
}) {
  return (
    <select
      aria-label={group}
      value={value}
      disabled={disabled}
      onChange={(e) => {
        if (isPartCurrency(e.target.value)) {
          onChange(e.target.value)
        }
      }}
      className="h-8 w-full rounded-md border border-(--color-line) bg-(--color-surface) px-2 text-[13px] outline-none focus:border-(--color-copper)"
    >
      {CURRENCY_OPTIONS.map((o) => (
        <option key={o.value} value={o.value}>
          {o.label}
        </option>
      ))}
    </select>
  )
}
