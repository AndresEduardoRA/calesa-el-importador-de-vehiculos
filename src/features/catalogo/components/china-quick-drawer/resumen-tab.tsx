'use client'

import { fmtUsd } from '@/lib/utils'
import type { CatalogVehicleCard } from '@/features/cotizaciones/types'

const CONDITION_LABEL: Record<string, string> = { new: 'Nuevo', used: 'Usado' }

export function ResumenTab({ vehicle: v }: { vehicle: CatalogVehicleCard }) {
  const rows: [string, string][] = [
    ...(v.model ? [['Modelo', v.model] as [string, string]] : []),
    ...(v.year != null ? [['Año', String(v.year)] as [string, string]] : []),
    ...(v.condition
      ? [
          ['Condición', CONDITION_LABEL[v.condition] ?? v.condition] as [
            string,
            string,
          ],
        ]
      : []),
    ...(v.fuel_type ? [['Combustible', v.fuel_type] as [string, string]] : []),
    ...(v.dimensions
      ? [['Dimensiones', v.dimensions] as [string, string]]
      : []),
    ...(v.qty_per_40hq != null
      ? [['Uds. por 40HQ', String(v.qty_per_40hq)] as [string, string]]
      : []),
  ]

  return (
    <div className="space-y-4">
      <div className="aspect-video overflow-hidden rounded-lg bg-(--color-surface-2)">
        {v.images[0]?.url && (
          // eslint-disable-next-line @next/next/no-img-element
          <img
            src={v.images[0].url}
            alt={v.description}
            className="h-full w-full object-cover"
          />
        )}
      </div>

      <div className="flex flex-wrap items-baseline gap-x-3 gap-y-1">
        {v.purchase_price_china != null && (
          <span className="tabular text-2xl font-bold text-(--color-copper)">
            {fmtUsd(v.purchase_price_china)}
          </span>
        )}
        {v.fob_usd != null && (
          <span className="tabular text-sm text-(--color-ink-soft)">
            FOB {fmtUsd(v.fob_usd)}
          </span>
        )}
      </div>

      {rows.length > 0 && (
        <dl className="grid grid-cols-2 gap-x-4 gap-y-2 border-t border-(--color-line) pt-4 text-sm">
          {rows.map(([label, value]) => (
            <div key={label} className="min-w-0">
              <dt className="text-xs text-(--color-ink-faint)">{label}</dt>
              <dd className="truncate font-medium">{value}</dd>
            </div>
          ))}
        </dl>
      )}

      {v.note && (
        <p className="rounded-lg border border-(--color-line) bg-(--color-surface-2) p-3 text-sm text-(--color-ink-soft)">
          {v.note}
        </p>
      )}
    </div>
  )
}
