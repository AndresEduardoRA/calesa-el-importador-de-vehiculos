'use client'

import { Pencil, Trash2 } from 'lucide-react'
import { fmtUsd } from '@/lib/utils'
import { PriceEditor } from '@/features/catalogo/components/price-editor'
import type { OfficeVehicleCard } from '@/features/catalogo/types'

const CONDITION_LABEL: Record<string, string> = { new: 'Nuevo', used: 'Usado' }

const TRANSMISSION_LABEL: Record<string, string> = {
  automatic: 'Automática',
  manual: 'Manual',
  cvt: 'CVT',
  other: 'Otra',
}

const FUEL_LABEL: Record<string, string> = {
  gasoline: 'Gasolina',
  diesel: 'Diésel',
  hybrid: 'Híbrido',
  plugin_hybrid: 'Híbrido enchufable',
  electric: 'Eléctrico',
  other: 'Otro',
}

function customFieldRows(cf: unknown): [string, string][] {
  if (!cf || typeof cf !== 'object' || Array.isArray(cf)) {
    return []
  }
  return Object.entries(cf as Record<string, unknown>).map(([k, v]) => [
    k,
    String(v ?? ''),
  ])
}

export interface OfficePriceDraft {
  price_usd: number | null
  price_bob: number | null
}

/**
 * Solo recibe `OfficeVehicleCard`, cuyo tipo NO incluye `note` ni
 * `min_price_usd` — los campos internos no pueden filtrarse acá ni por
 * descuido, porque no compilarían.
 */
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
  onDelete,
  deleteDisabled,
  deleteDisabledReason,
  busy,
}: {
  vehicle: OfficeVehicleCard
  canManage?: boolean | undefined
  draft: OfficePriceDraft
  editing: boolean
  saving: boolean
  error: string | null
  onStartEdit: () => void
  onCancelEdit: () => void
  onFieldChange: (name: string, value: number | null) => void
  onSave: () => void
  onEdit?: (() => void) | undefined
  onDelete?: (() => void) | undefined
  deleteDisabled?: boolean | undefined
  deleteDisabledReason?: string | null | undefined
  busy?: boolean | undefined
}) {
  const rows: [string, string][] = [
    ...(v.brand ? ([['Marca', v.brand]] as [string, string][]) : []),
    ...(v.model ? ([['Modelo', v.model]] as [string, string][]) : []),
    ...(v.year != null
      ? ([['Año', String(v.year)]] as [string, string][])
      : []),
    ...(v.color ? ([['Color', v.color]] as [string, string][]) : []),
    ...(v.condition
      ? ([['Condición', CONDITION_LABEL[v.condition] ?? v.condition]] as [
          string,
          string,
        ][])
      : []),
    ...(v.mileage_km != null
      ? ([['Kilometraje', `${v.mileage_km.toLocaleString('es-BO')} km`]] as [
          string,
          string,
        ][])
      : []),
    ...(v.transmission
      ? ([
          ['Transmisión', TRANSMISSION_LABEL[v.transmission] ?? v.transmission],
        ] as [string, string][])
      : []),
    ...(v.fuel_type
      ? ([['Combustible', FUEL_LABEL[v.fuel_type] ?? v.fuel_type]] as [
          string,
          string,
        ][])
      : []),
    ...(v.engine_type
      ? ([['Motor', v.engine_type]] as [string, string][])
      : []),
    ...(v.drivetrain
      ? ([['Tracción', v.drivetrain]] as [string, string][])
      : []),
    ...(v.body_style
      ? ([['Carrocería', v.body_style]] as [string, string][])
      : []),
    ...(v.doors != null
      ? ([['Puertas', String(v.doors)]] as [string, string][])
      : []),
    ...(v.passengers != null
      ? ([['Pasajeros', String(v.passengers)]] as [string, string][])
      : []),
    ...(v.plate ? ([['Placa', v.plate]] as [string, string][]) : []),
    ...(v.vin ? ([['VIN', v.vin]] as [string, string][]) : []),
    ...(v.location ? ([['Ubicación', v.location]] as [string, string][]) : []),
    ...(v.has_plates != null
      ? ([['Placado', v.has_plates ? 'Sí' : 'No']] as [string, string][])
      : []),
    ...customFieldRows(v.custom_fields),
  ]

  return (
    <div className="space-y-4">
      <div className="aspect-video overflow-hidden rounded-lg bg-(--color-surface-2)">
        {v.images[0]?.url && (
          // eslint-disable-next-line @next/next/no-img-element
          <img
            src={v.images[0].url}
            alt={v.title}
            className="h-full w-full object-cover"
          />
        )}
      </div>

      {canManage && (onEdit || onDelete) && (
        <div className="flex justify-end gap-2">
          {onEdit && (
            <button
              type="button"
              onClick={onEdit}
              className="btn btn-secondary btn-sm gap-1"
            >
              <Pencil size={13} /> Editar
            </button>
          )}
          {onDelete && (
            <button
              type="button"
              onClick={onDelete}
              disabled={busy || deleteDisabled}
              title={deleteDisabledReason ?? undefined}
              className="btn btn-secondary btn-sm gap-1 text-(--color-rust-ink)"
            >
              <Trash2 size={13} /> Eliminar
            </button>
          )}
        </div>
      )}

      {onDelete && deleteDisabled && deleteDisabledReason && (
        <p className="-mt-2 text-right text-xs text-(--color-rust-ink)">
          {deleteDisabledReason}
        </p>
      )}

      {!editing && (
        <div className="flex flex-wrap items-baseline gap-x-4 gap-y-1">
          <p className="tabular text-2xl font-bold text-(--color-copper)">
            {fmtUsd(draft.price_usd)}
          </p>
          {draft.price_bob != null && (
            <p className="tabular text-sm text-(--color-ink-soft)">
              Bs. {draft.price_bob.toLocaleString('es-BO')}
            </p>
          )}
          {v.is_negotiable && (
            <span className="rounded bg-(--color-surface-2) px-2 py-0.5 text-xs">
              Negociable
            </span>
          )}
          {v.accepts_trade_in && (
            <span className="rounded bg-(--color-surface-2) px-2 py-0.5 text-xs">
              Acepta permuta
            </span>
          )}
        </div>
      )}

      {canManage && (
        <PriceEditor
          fields={[
            {
              name: 'price_usd',
              label: 'Precio',
              currency: 'USD',
              value: draft.price_usd,
            },
            {
              name: 'price_bob',
              label: 'Precio',
              currency: 'BOB',
              value: draft.price_bob,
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

      {v.description && (
        <p className="whitespace-pre-line text-sm text-(--color-ink-soft)">
          {v.description}
        </p>
      )}

      {rows.length > 0 && (
        <dl className="grid grid-cols-2 gap-x-4 gap-y-2 border-t border-(--color-line) pt-4 text-sm sm:grid-cols-3">
          {rows.map(([label, value]) => (
            <div key={label}>
              <dt className="text-xs text-(--color-ink-faint)">{label}</dt>
              <dd className="font-medium">{value}</dd>
            </div>
          ))}
        </dl>
      )}
    </div>
  )
}
