'use client'

import { Pencil } from 'lucide-react'
import { FLOW_WRITE_KEY } from '@/features/configuracion/lib/flow-access'
import {
  FLOW_STRUCTURE,
  type FlowKind,
} from '@/features/configuracion/lib/flow-model'
import {
  FLOW_NAME,
  effectiveLists,
  isUnrestricted,
} from '@/features/configuracion/lib/flow-transport'
import type { FlowTransportData } from '@/features/configuracion/queries/flow-transport'

/**
 * «Ajustes del flujo» → **Transporte** (docs/flujos-por-origen.md §5.3): qué
 * puertos de origen, qué puertos de destino y qué navieras ofrecen los selectores
 * del flujo —o «Sin restricción»—, y si la oferta es de otro flujo. Siempre a la
 * vista. Presentacional: el padre abre el modal y guarda.
 *
 *  · Una lista vacía se dice «Sin restricción»: se ofrece todo lo disponible. No es
 *    «no ofrece nada».
 *  · Compartida: la oferta que se ve es la del otro flujo, que es la que lee el
 *    selector; las listas propias quedan guardadas.
 *  · Un puerto de la lista que está no disponible se ve igual, marcado: el
 *    selector no lo ofrece mientras lo esté.
 */
export function FlowTransportBlock({
  kind,
  data,
  canWrite,
  busy,
  onEdit,
}: {
  kind: FlowKind
  data: FlowTransportData
  canWrite: boolean
  busy: boolean
  onEdit: () => void
}) {
  const shareFrom = data.shares[kind]
  const lists = effectiveLists(kind, shareFrom, data.lists)
  const portById = new Map(data.ports.map((p) => [p.id, p]))
  const carrierById = new Map(data.carrierCandidates.map((c) => [c.id, c]))

  const originNames = lists.originPortIds.flatMap((id) => {
    const port = portById.get(id)
    return port
      ? [port.is_available ? port.name : `${port.name} (no disponible)`]
      : []
  })
  const destinationNames = lists.destinationPortIds.flatMap((id) => {
    const port = portById.get(id)
    return port
      ? [port.is_available ? port.name : `${port.name} (no disponible)`]
      : []
  })
  // Sólo las que siguen siendo candidatas: una naviera que dejó la categoría ya
  // no se ofrece, y listarla sería decir lo contrario de lo que hace el selector.
  const carrierNames = lists.carrierIds.flatMap((id) => {
    const carrier = carrierById.get(id)
    return carrier ? [carrier.name] : []
  })

  const sharedBy = (Object.keys(data.shares) as FlowKind[]).filter(
    (f) => data.shares[f] === kind,
  )

  const rows: { label: string; ids: readonly string[]; names: string[] }[] = [
    {
      label: 'Puertos de origen',
      ids: lists.originPortIds,
      names: originNames,
    },
    {
      label: 'Puertos de destino',
      ids: lists.destinationPortIds,
      names: destinationNames,
    },
    { label: 'Navieras', ids: lists.carrierIds, names: carrierNames },
  ]

  return (
    <div
      aria-labelledby="flow-transport-title"
      role="group"
      className="border-t border-(--color-line) px-4 py-3"
    >
      <div className="mb-1 flex items-center justify-between gap-3">
        <h3
          id="flow-transport-title"
          className="m-0 text-[10.5px] font-semibold tracking-[0.1em] text-(--color-ink-faint) uppercase"
        >
          Transporte
        </h3>
        {canWrite && (
          <button
            type="button"
            onClick={onEdit}
            disabled={busy}
            className="btn btn-ghost btn-sm"
          >
            <Pencil size={13} /> Editar la oferta
          </button>
        )}
      </div>
      <p className="m-0 text-[12px] leading-relaxed text-(--color-ink-faint)">
        Qué puertos y navieras ofrecen los selectores de transporte de este
        flujo. Lo ya guardado en cada {FLOW_STRUCTURE[kind].noun.one} se respeta
        aunque salga de la oferta.
      </p>

      {shareFrom && (
        <p className="m-0 mt-2 rounded-lg bg-(--color-paper-soft) px-3 py-2 text-[12.5px] leading-relaxed text-(--color-ink-soft)">
          <strong>Compartida con {FLOW_NAME[shareFrom]}:</strong> este flujo usa
          la oferta de {FLOW_NAME[shareFrom]}. Si cambia la de{' '}
          {FLOW_NAME[shareFrom]}, cambia ésta.
        </p>
      )}
      {sharedBy.length > 0 && (
        <p className="m-0 mt-2 rounded-lg bg-(--color-paper-soft) px-3 py-2 text-[12.5px] leading-relaxed text-(--color-ink-soft)">
          {sharedBy.map((f) => FLOW_NAME[f]).join(' y ')} usa
          {sharedBy.length > 1 ? 'n' : ''} esta oferta.
        </p>
      )}

      <dl className="m-0 mt-2 divide-y divide-(--color-line)">
        {rows.map((row) => (
          <div
            key={row.label}
            className="flex flex-col gap-0.5 py-2 sm:flex-row sm:items-baseline sm:gap-4"
          >
            <dt className="w-40 flex-none text-[13px] font-semibold text-(--color-ink)">
              {row.label}
            </dt>
            <dd className="m-0 min-w-0 text-[12.5px] leading-relaxed text-(--color-ink-soft)">
              {isUnrestricted(row.ids) ? (
                <span className="text-(--color-ink-faint)">
                  Sin restricción: se ofrece todo lo disponible.
                </span>
              ) : row.names.length === 0 ? (
                <span className="text-(--color-ink-faint)">
                  Ninguna de las elegidas se puede ofrecer hoy.
                </span>
              ) : (
                row.names.join(', ')
              )}
            </dd>
          </div>
        ))}
      </dl>

      {!data.hasMarkedCategory && (
        <p className="m-0 mt-1 text-[12px] text-(--color-ink-faint)">
          Ninguna categoría de Contactos está marcada como «Naviera»: se ofrecen
          todas las empresas compartidas.
        </p>
      )}
      {!canWrite && (
        <p className="m-0 mt-1 text-[12px] text-(--color-ink-faint)">
          Para cambiar la oferta hace falta el permiso{' '}
          <code className="font-mono">{FLOW_WRITE_KEY[kind]}</code>.
        </p>
      )}
    </div>
  )
}
