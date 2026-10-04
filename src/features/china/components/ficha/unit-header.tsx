import Link from 'next/link'
import { StatePill } from '@/components/ui/ui'
import { fmtDate } from '@/lib/dates'
import { describeOrdinal } from '../../lib/unit-ordinal'
import type { UnitOrdinal } from '../../types'

/**
 * La cabecera de la ficha de una unidad (docs/flujos-por-origen.md §2.7): el modelo (con enlace al
 * catálogo de modelos China si todavía existe), «Unidad 2 de 3» de su venta, el cliente, el VIN y la
 * cotización de la que nació. Presentacional, sin estado.
 *
 * El modelo se muestra por su **foto** (`model_label`): sobrevive aunque el modelo se haya borrado
 * (`catalog_vehicle_id` pasa a `NULL`). La cotización es un enlace al listado con el drawer abierto
 * (`/cotizaciones?quote=`); si ya no existe, la unidad no tiene a dónde apuntar y no se dibuja.
 */
export function UnitHeader({
  modelLabel,
  catalogVehicleId,
  ordinal,
  clientName,
  clientPhone,
  vin,
  quoteId,
  stateName,
  stateColor,
  createdAt,
}: {
  modelLabel: string
  catalogVehicleId: string | null
  ordinal: UnitOrdinal | null
  clientName: string
  clientPhone: string | null
  vin: string | null
  quoteId: string | null
  stateName: string | null
  stateColor: string | undefined
  createdAt: string
}) {
  return (
    <header className="card space-y-2 p-5">
      <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
        <h1 className="m-0 text-xl font-semibold text-(--color-ink)">
          {catalogVehicleId ? (
            <Link
              href={`/vehiculos/china/${catalogVehicleId}`}
              className="hover:text-(--color-copper-ink) hover:underline"
            >
              {modelLabel}
            </Link>
          ) : (
            modelLabel
          )}
        </h1>
        {ordinal && ordinal.total > 1 && (
          <span
            data-testid="unit-ordinal"
            className="badge text-(--color-ink-soft)"
          >
            {describeOrdinal(ordinal)}
          </span>
        )}
        <StatePill name={stateName} color={stateColor} />
      </div>

      <dl className="m-0 grid gap-x-6 gap-y-1 text-sm sm:grid-cols-2">
        <div className="flex gap-2">
          <dt className="text-(--color-ink-faint)">Cliente</dt>
          <dd className="m-0 font-medium">
            {clientName}
            {clientPhone ? (
              <span className="ml-2 font-normal text-(--color-ink-soft)">
                {clientPhone}
              </span>
            ) : null}
          </dd>
        </div>
        <div className="flex gap-2">
          <dt className="text-(--color-ink-faint)">VIN</dt>
          <dd className="tabular m-0 font-medium">{vin ?? '—'}</dd>
        </div>
        <div className="flex gap-2">
          <dt className="text-(--color-ink-faint)">Alta</dt>
          <dd className="m-0">{fmtDate(createdAt)}</dd>
        </div>
        {quoteId && (
          <div className="flex gap-2">
            <dt className="text-(--color-ink-faint)">Cotización</dt>
            <dd className="m-0">
              <Link
                href={`/cotizaciones?quote=${quoteId}`}
                className="font-medium text-(--color-copper-ink) hover:underline"
              >
                Ver la venta
              </Link>
            </dd>
          </div>
        )}
      </dl>
    </header>
  )
}
