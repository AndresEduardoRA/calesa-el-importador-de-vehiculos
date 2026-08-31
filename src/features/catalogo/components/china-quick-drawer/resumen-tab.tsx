'use client'

import { Pencil } from 'lucide-react'
import { fmtUsd } from '@/lib/utils'
import { PriceEditor } from '@/features/catalogo/components/price-editor'
import {
  CATALOG_DRIVETRAIN_LABEL,
  CATALOG_TRANSMISSION_LABEL,
  CATALOG_BODY_STYLE_LABEL,
} from '@/features/cotizaciones/china/lib/catalog-vehicle-options'
import type { CatalogVehicleCard } from '@/features/cotizaciones/types'

const CONDITION_LABEL: Record<string, string> = { new: 'Nuevo', used: 'Usado' }

export interface ChinaPriceDraft {
  purchase_price_china: number | null
  fob_usd: number | null
}

export function ResumenTab({
  vehicle: v,
  canManage,
  draft,
  editing,
  saving,
  error,
  onStartEdit,
  onCancelEdit,
  onFieldChange,
  onSave,
  onEdit,
}: {
  vehicle: CatalogVehicleCard
  canManage?: boolean | undefined
  draft: ChinaPriceDraft
  editing: boolean
  saving: boolean
  error: string | null
  onStartEdit: () => void
  onCancelEdit: () => void
  onFieldChange: (name: string, value: number | null) => void
  onSave: () => void
  onEdit?: (() => void) | undefined
}) {
  const rows: [string, string][] = [
    ...(v.brand ? [['Marca', v.brand] as [string, string]] : []),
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
    // Solo tiene sentido en usados: se ignora en 'new' aunque la columna
    // traiga un valor viejo de cuando el vehículo era usado.
    ...(v.condition === 'used' && v.mileage_km != null
      ? [
          ['Kilometraje', `${v.mileage_km.toLocaleString('es-BO')} km`] as [
            string,
            string,
          ],
        ]
      : []),
    ...(v.fuel_type ? [['Combustible', v.fuel_type] as [string, string]] : []),
    ...(v.displacement_cc != null
      ? [['Cilindrada', `${v.displacement_cc} cc`] as [string, string]]
      : []),
    ...(v.drivetrain
      ? [
          [
            'Tracción',
            CATALOG_DRIVETRAIN_LABEL[v.drivetrain] ?? v.drivetrain,
          ] as [string, string],
        ]
      : []),
    ...(v.transmission
      ? [
          [
            'Transmisión',
            CATALOG_TRANSMISSION_LABEL[v.transmission] ?? v.transmission,
          ] as [string, string],
        ]
      : []),
    ...(v.body_style
      ? [
          [
            'Carrocería',
            CATALOG_BODY_STYLE_LABEL[v.body_style] ?? v.body_style,
          ] as [string, string],
        ]
      : []),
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

      {canManage && onEdit && (
        <div className="flex justify-end">
          <button
            type="button"
            onClick={onEdit}
            className="btn btn-secondary btn-sm gap-1"
          >
            <Pencil size={13} /> Editar
          </button>
        </div>
      )}

      {!editing && (
        <div className="flex flex-wrap items-baseline gap-x-3 gap-y-1">
          {draft.purchase_price_china != null && (
            <span className="tabular text-2xl font-bold text-(--color-copper)">
              {fmtUsd(draft.purchase_price_china)}
            </span>
          )}
          {draft.fob_usd != null && (
            <span className="tabular text-sm text-(--color-ink-soft)">
              FOB {fmtUsd(draft.fob_usd)}
            </span>
          )}
        </div>
      )}

      {canManage && (
        <PriceEditor
          fields={[
            {
              name: 'purchase_price_china',
              label: 'Precio compra China',
              currency: 'USD',
              value: draft.purchase_price_china,
            },
            {
              name: 'fob_usd',
              label: 'FOB',
              currency: 'USD',
              value: draft.fob_usd,
            },
          ]}
          editing={editing}
          saving={saving}
          error={error}
          onStartEdit={onStartEdit}
          onCancelEdit={onCancelEdit}
          onFieldChange={onFieldChange}
          onSave={onSave}
        />
      )}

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
