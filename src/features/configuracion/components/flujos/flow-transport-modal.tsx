'use client'

import { useMemo, useState, useTransition } from 'react'
import Link from 'next/link'
import { useRouter } from 'next/navigation'
import { Loader2, RotateCw, TriangleAlert } from 'lucide-react'
import { Modal } from '@/components/ui/modal'
import type { FlowKind } from '@/features/configuracion/lib/flow-model'
import {
  FLOW_NAME,
  SHARE_CANDIDATES,
  keepCandidates,
  sameOffer,
  shareBlockedReason,
  type FlowTransportOfferInput,
} from '@/features/configuracion/lib/flow-transport'
import { groupPortsByCountry } from '@/features/configuracion/lib/ports-country'
import type {
  FlowTransportData,
  OfferPort,
} from '@/features/configuracion/queries/flow-transport'

type ActionResult = { ok?: boolean; error?: string; conflict?: boolean }

function toggle(list: readonly string[], id: string, on: boolean): string[] {
  return on ? [...new Set([...list, id])] : list.filter((x) => x !== id)
}

/**
 * Una lista de puertos agrupada por país, con una casilla por puerto. Sin ninguna
 * marcada = sin restricción: se ofrece todo lo disponible.
 */
function PortColumn({
  title,
  testId,
  ports,
  selected,
  disabled,
  onChange,
}: {
  title: string
  testId: string
  ports: readonly OfferPort[]
  selected: readonly string[]
  disabled: boolean
  onChange: (next: string[]) => void
}) {
  const groups = useMemo(() => groupPortsByCountry(ports), [ports])
  return (
    <fieldset
      data-testid={testId}
      disabled={disabled}
      className="m-0 min-w-0 border-0 p-0"
    >
      <legend className="mb-1 p-0 text-[13px] font-semibold text-(--color-ink)">
        {title}
      </legend>
      <p className="m-0 mb-2 text-[12px] text-(--color-ink-faint)">
        {selected.length === 0
          ? 'Sin restricción: se ofrece todo lo disponible.'
          : `${selected.length} elegido${selected.length === 1 ? '' : 's'}.`}
      </p>
      <div className="max-h-72 space-y-3 overflow-y-auto rounded-lg border border-(--color-line) p-3">
        {groups.length === 0 && (
          <p className="m-0 text-[12px] text-(--color-ink-faint)">
            Todavía no hay puertos cargados.
          </p>
        )}
        {groups.map((group) => (
          <div key={group.country}>
            <p className="m-0 mb-1 text-[10.5px] font-semibold tracking-[0.1em] text-(--color-ink-faint) uppercase">
              {group.country}
            </p>
            <ul className="m-0 list-none space-y-1 p-0">
              {group.ports.map((port) => (
                <li key={port.id}>
                  <label className="flex cursor-pointer items-center gap-2 text-[13px] text-(--color-ink)">
                    <input
                      type="checkbox"
                      checked={selected.includes(port.id)}
                      onChange={(e) =>
                        onChange(toggle(selected, port.id, e.target.checked))
                      }
                    />
                    <span>{port.name}</span>
                    {!port.is_available && (
                      <span className="text-[11px] text-(--color-ink-faint)">
                        (no disponible)
                      </span>
                    )}
                  </label>
                </li>
              ))}
            </ul>
          </div>
        ))}
      </div>
    </fieldset>
  )
}

/**
 * El modal de «Editar la oferta» (docs/flujos-por-origen.md §5.3): los puertos
 * agrupados por país en dos columnas, origen y destino, y las navieras de la
 * categoría marcada. Reemplaza la oferta ENTERA (`set_flow_transport_offer`).
 *
 * El estado es del modal y se descarta al cerrar: la pantalla lo monta sólo
 * mientras está abierto. Guardar manda sólo lo que la pantalla mostró (las navieras
 * elegidas que dejaron de ser candidatas no se mandan: la base rechaza una
 * empresa privada y el selector ya no las ofrece).
 *
 * Con la oferta compartida, las listas propias se ven apagadas pero **se
 * conservan** y se mandan tal cual: dejar de compartir las recupera.
 */
export function FlowTransportModal({
  kind,
  data,
  onClose,
  onSave,
}: {
  kind: FlowKind
  data: FlowTransportData
  onClose: () => void
  onSave: (offer: FlowTransportOfferInput) => Promise<ActionResult>
}) {
  const router = useRouter()
  const [pending, startTransition] = useTransition()
  const own = data.lists[kind]

  const initial: FlowTransportOfferInput = useMemo(
    () => ({
      shareFrom: data.shares[kind],
      originPortIds: keepCandidates(own.originPortIds, data.ports),
      destinationPortIds: keepCandidates(own.destinationPortIds, data.ports),
      carrierIds: keepCandidates(own.carrierIds, data.carrierCandidates),
    }),
    [data, kind, own],
  )

  const [draft, setDraft] = useState(initial)
  const [error, setError] = useState<string | null>(null)
  const [stale, setStale] = useState(false)

  const sharing = draft.shareFrom != null
  const unchanged = sameOffer(draft, initial)
  const candidates = SHARE_CANDIDATES[kind]

  function save() {
    setError(null)
    startTransition(async () => {
      const res = await onSave(draft)
      if (res.error) {
        setError(res.error)
        setStale(res.conflict === true)
        return
      }
      router.refresh()
      onClose()
    })
  }

  return (
    <Modal
      open
      onClose={onClose}
      title="Oferta de transporte"
      subtitle={`Flujo de ${FLOW_NAME[kind]}`}
      size="xl"
    >
      <div className="space-y-4">
        {candidates.length > 0 && (
          <fieldset className="m-0 min-w-0 space-y-1.5 border-0 p-0">
            <legend className="mb-1 p-0 text-[13px] font-semibold text-(--color-ink)">
              De quién es la oferta
            </legend>
            <label className="flex items-center gap-2 text-[13px]">
              <input
                type="radio"
                name="offer-owner"
                checked={!sharing}
                onChange={() => setDraft({ ...draft, shareFrom: null })}
              />
              Propia de {FLOW_NAME[kind]}
            </label>
            {candidates.map((source) => {
              const blocked = shareBlockedReason(kind, source, data.shares)
              return (
                <div key={source}>
                  <label
                    className={`flex items-center gap-2 text-[13px] ${
                      blocked ? 'text-(--color-ink-faint)' : ''
                    }`}
                  >
                    <input
                      type="radio"
                      name="offer-owner"
                      checked={draft.shareFrom === source}
                      disabled={blocked != null}
                      onChange={() => setDraft({ ...draft, shareFrom: source })}
                    />
                    Usar la oferta de {FLOW_NAME[source]}
                  </label>
                  {blocked && (
                    <p className="m-0 ml-6 text-[12px] text-(--color-ink-faint)">
                      {blocked}
                    </p>
                  )}
                </div>
              )
            })}
          </fieldset>
        )}

        {sharing && draft.shareFrom && (
          <p className="m-0 rounded-lg bg-(--color-paper-soft) px-3 py-2 text-[12.5px] leading-relaxed text-(--color-ink-soft)">
            Este flujo usa la oferta de {FLOW_NAME[draft.shareFrom]}: sus listas
            se cambian en esa pestaña. Las que tenga acá quedan guardadas, pero
            no se leen mientras comparta.
          </p>
        )}

        <div className="grid gap-4 md:grid-cols-2">
          <PortColumn
            title="Puertos de origen"
            testId="offer-origin"
            ports={data.ports}
            selected={draft.originPortIds}
            disabled={sharing || pending}
            onChange={(originPortIds) => setDraft({ ...draft, originPortIds })}
          />
          <PortColumn
            title="Puertos de destino"
            testId="offer-destination"
            ports={data.ports}
            selected={draft.destinationPortIds}
            disabled={sharing || pending}
            onChange={(destinationPortIds) =>
              setDraft({ ...draft, destinationPortIds })
            }
          />
        </div>

        <fieldset
          data-testid="offer-carriers"
          disabled={sharing || pending}
          className="m-0 min-w-0 border-0 p-0"
        >
          <legend className="mb-1 p-0 text-[13px] font-semibold text-(--color-ink)">
            Navieras
          </legend>
          <p className="m-0 mb-2 text-[12px] text-(--color-ink-faint)">
            {draft.carrierIds.length === 0
              ? 'Sin restricción: se ofrece toda la categoría «Naviera».'
              : `${draft.carrierIds.length} elegida${draft.carrierIds.length === 1 ? '' : 's'}.`}
          </p>
          {!data.hasMarkedCategory && (
            <p className="m-0 mb-2 text-[12px] text-(--color-ink-faint)">
              Ninguna categoría de Contactos está marcada como «Naviera»: se
              ofrecen todas las empresas compartidas.
            </p>
          )}
          <div className="max-h-48 space-y-1 overflow-y-auto rounded-lg border border-(--color-line) p-3">
            {data.carrierCandidates.length === 0 && (
              <p className="m-0 text-[12px] text-(--color-ink-faint)">
                No hay empresas compartidas para elegir.
              </p>
            )}
            {data.carrierCandidates.map((c) => (
              <label
                key={c.id}
                className="flex cursor-pointer items-center gap-2 text-[13px] text-(--color-ink)"
              >
                <input
                  type="checkbox"
                  checked={draft.carrierIds.includes(c.id)}
                  onChange={(e) =>
                    setDraft({
                      ...draft,
                      carrierIds: toggle(
                        draft.carrierIds,
                        c.id,
                        e.target.checked,
                      ),
                    })
                  }
                />
                {c.name}
              </label>
            ))}
          </div>
        </fieldset>

        <p className="m-0 text-[12px] text-(--color-ink-faint)">
          Crear lo que falta sigue siendo de dueño y admin:{' '}
          <Link href="/configuracion/puertos" className="underline">
            Administrar puertos
          </Link>{' '}
          ·{' '}
          <Link href="/configuracion/contactos" className="underline">
            Administrar navieras
          </Link>
          .
        </p>

        {error && (
          <div
            role="alert"
            className="flex flex-wrap items-center gap-2.5 rounded-xl border border-(--color-rust-ink)/30 bg-(--color-rust-soft) px-3.5 py-2.5"
          >
            <TriangleAlert
              size={15}
              className="flex-none text-(--color-rust-ink)"
            />
            <p className="m-0 min-w-0 flex-1 text-[12.5px] text-(--color-rust-ink)">
              {error}
            </p>
            {stale && (
              <button
                type="button"
                onClick={() => {
                  router.refresh()
                  onClose()
                }}
                className="btn btn-ghost btn-sm"
              >
                <RotateCw size={13} /> Recargar
              </button>
            )}
          </div>
        )}

        <div className="flex gap-2 border-t border-(--color-line) pt-3">
          <button
            type="button"
            onClick={save}
            disabled={pending || unchanged}
            className="btn btn-copper btn-sm"
          >
            {pending && <Loader2 size={14} className="animate-spin" />} Guardar
          </button>
          <button
            type="button"
            onClick={onClose}
            disabled={pending}
            className="btn btn-ghost btn-sm"
          >
            Cancelar
          </button>
        </div>
      </div>
    </Modal>
  )
}
