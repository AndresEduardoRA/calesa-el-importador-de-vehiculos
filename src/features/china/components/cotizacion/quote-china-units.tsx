'use client'

import { useId, useState, useTransition } from 'react'
import Link from 'next/link'
import { Factory, Loader2 } from 'lucide-react'
import { toast } from 'sonner'
import { withReturnTo } from '@/lib/return-to'
import {
  createChinaUnits,
  setChinaQuoteUnits,
} from '../../actions/quote-units-actions'
import {
  MAX_QUOTE_UNITS,
  clampCreateCount,
  describeCoverage,
  describeProgress,
  remainingUnits,
  sortByOrdinal,
} from '../../lib/quote-units'
import { describeOrdinal } from '../../lib/unit-ordinal'
import type { QuoteChinaUnitsState } from '../../hooks/use-quote-china-units'
import type { ChinaState, QuoteChinaAccess } from '../../types'

/**
 * El bloque «Unidades China» del detalle de una cotización China final (docs/flujos-por-origen.md
 * §2.2, §2.7). **El wizard no cambia**: todo esto vive en el detalle, no en el cotizador.
 *
 *  · Con `china.unit.read`: «Unidades China: 2 de 3» y un enlace a cada una (que vuelve acá por
 *    `returnTo`).
 *  · Sin ella: sólo «Esta venta cubre 3 unidades» — la cantidad es de la cotización y la lee su
 *    asesor; contar las unidades creadas es de quien lee unidades.
 *  · Con `china.unit.write`, y sólo si la venta puede crear unidades (activa, sin unidad de Oficina):
 *    el panel «Esta venta cubre [N] unidades» y, si faltan, «Crear unidades China», con la cantidad
 *    ya puesta en lo que falta y editable hacia abajo (2 hoy y 1 cuando llegue el otro embarque).
 *    **Si la cotización no tiene lead pide el nombre del cliente**: el cliente es un dato propio de la
 *    unidad, con vínculo opcional al lead. Con más de una fase inicial activa pide en cuál entran.
 *
 * Quien tiene sólo `china.unit.write` (sin leer unidades) no ve cuántas hay creadas: el panel propone
 * todo lo que cubre la venta y es la base la que rechaza, con los números, lo que se pase de largo.
 *
 * Presentacional respecto de la carga: `state` viene del hook de la superficie (el drawer también lo
 * usa para rotular el monto «por unidad × N»). Las acciones son las de `actions/quote-units-actions`.
 */
export function QuoteChinaUnits({
  quoteId,
  hasLead,
  canCreate,
  access,
  state,
  returnTo,
}: {
  quoteId: string
  /** La cotización tiene un lead vinculado: el cliente de las unidades sale de él. */
  hasLead: boolean
  /** La venta puede crear unidades: China, final, activa, sin unidad de Oficina. */
  canCreate: boolean
  access: QuoteChinaAccess
  state: QuoteChinaUnitsState
  returnTo: string
}) {
  const { data, loading, error, reload } = state
  const created = data?.units.length ?? 0
  const declared = data?.declared ?? 1

  return (
    <section
      aria-label="Unidades China"
      data-testid="quote-china-units"
      className="card space-y-3 p-4"
    >
      {/* El título es el propio «Unidades China: 2 de 3» cuando se lo puede contar (con
          `china.unit.read`); si no, «Unidades China» a secas y debajo lo que cubre la venta. */}
      <h3
        {...(data && access.canRead
          ? { 'data-testid': 'china-units-progress' }
          : {})}
        className="m-0 flex items-center gap-2 text-sm font-semibold text-(--color-ink)"
      >
        <Factory size={15} className="text-(--color-copper-ink)" />
        {data && access.canRead
          ? describeProgress(created, declared)
          : 'Unidades China'}
      </h3>

      {loading && !data && (
        <p className="m-0 flex items-center gap-2 text-[12.5px] text-(--color-ink-faint)">
          <Loader2 size={13} className="animate-spin" /> Cargando las unidades…
        </p>
      )}

      {error && (
        <p
          role="alert"
          className="m-0 rounded-md border border-(--color-rust)/40 bg-(--color-rust)/10 px-3 py-2 text-[12.5px] text-(--color-rust-ink)"
        >
          {error}
        </p>
      )}

      {data && (
        <>
          {access.canRead ? (
            <div className="space-y-1.5">
              {created > 0 && (
                <ul className="m-0 list-none space-y-1 p-0">
                  {sortByOrdinal(data.units).map((u) => (
                    <li key={u.id} className="text-[12.5px]">
                      <Link
                        href={withReturnTo(`/china/unidades/${u.id}`, returnTo)}
                        className="font-medium text-(--color-copper-ink) hover:underline"
                      >
                        {describeOrdinal(u.ordinal)}
                      </Link>
                      {data.stateNames[u.stateId] && (
                        <span className="ml-2 text-(--color-ink-faint)">
                          {data.stateNames[u.stateId]}
                        </span>
                      )}
                    </li>
                  ))}
                </ul>
              )}
            </div>
          ) : (
            <p
              data-testid="china-units-coverage"
              className="m-0 text-sm font-medium text-(--color-ink)"
            >
              {describeCoverage(declared)}
            </p>
          )}

          {access.canWrite && canCreate && (
            <div className="space-y-3 border-t border-(--color-line) pt-3">
              <DeclarePanel
                key={`declare-${declared}`}
                quoteId={quoteId}
                declared={declared}
                onDone={reload}
              />
              {remainingUnits(declared, created) > 0 && (
                <CreatePanel
                  key={`create-${declared}-${created}`}
                  quoteId={quoteId}
                  hasLead={hasLead}
                  remaining={remainingUnits(declared, created)}
                  initialStates={data.initialStates}
                  onDone={reload}
                />
              )}
            </div>
          )}
        </>
      )}
    </section>
  )
}

/** «Esta venta cubre [N] unidades»: la cantidad que anota quien crea las unidades. */
function DeclarePanel({
  quoteId,
  declared,
  onDone,
}: {
  quoteId: string
  declared: number
  onDone: () => void
}) {
  const inputId = useId()
  const [value, setValue] = useState(String(declared))
  const [pending, startTransition] = useTransition()
  const parsed = Number.parseInt(value, 10)
  const valid =
    Number.isInteger(parsed) && parsed >= 1 && parsed <= MAX_QUOTE_UNITS

  function save() {
    if (!valid || parsed === declared || pending) {
      return
    }
    startTransition(async () => {
      const res = await setChinaQuoteUnits(quoteId, parsed)
      if ('error' in res) {
        toast.error(res.error)
        return
      }
      toast.success(
        parsed === 1
          ? 'La venta cubre 1 unidad.'
          : `La venta cubre ${parsed} unidades.`,
      )
      onDone()
    })
  }

  return (
    <form
      className="flex flex-wrap items-center gap-2 text-sm"
      onSubmit={(e) => {
        e.preventDefault()
        save()
      }}
    >
      <label htmlFor={inputId} className="text-(--color-ink-soft)">
        Esta venta cubre
      </label>
      <input
        id={inputId}
        type="number"
        min={1}
        max={MAX_QUOTE_UNITS}
        value={value}
        onChange={(e) => setValue(e.target.value)}
        aria-label="Cantidad de unidades que cubre la venta"
        className="input h-8 w-20"
        disabled={pending}
      />
      <span className="text-(--color-ink-soft)">
        {parsed === 1 ? 'unidad' : 'unidades'}
      </span>
      <button
        type="submit"
        disabled={!valid || parsed === declared || pending}
        className="btn btn-sm"
      >
        {pending && <Loader2 size={13} className="animate-spin" />} Guardar
      </button>
    </form>
  )
}

/** «Crear unidades China»: de a una o de a varias, hasta lo que falta. */
function CreatePanel({
  quoteId,
  hasLead,
  remaining,
  initialStates,
  onDone,
}: {
  quoteId: string
  hasLead: boolean
  remaining: number
  initialStates: ChinaState[]
  onDone: () => void
}) {
  const countId = useId()
  const nameId = useId()
  const stateId = useId()
  const [count, setCount] = useState(String(remaining))
  const [clientName, setClientName] = useState('')
  const [toState, setToState] = useState('')
  const [pending, startTransition] = useTransition()

  const parsed = Number.parseInt(count, 10)
  const validCount =
    Number.isInteger(parsed) && parsed >= 1 && parsed <= remaining
  // Sin lead, el nombre del cliente es obligatorio; con lead se ignora (la base usa el del lead).
  const needsName = !hasLead
  const needsState = initialStates.length > 1
  const ready =
    validCount &&
    (!needsName || clientName.trim() !== '') &&
    (!needsState || toState !== '')

  function create() {
    if (!ready || pending) {
      return
    }
    startTransition(async () => {
      const res = await createChinaUnits({
        quoteId,
        count: clampCreateCount(parsed, remaining),
        stateId: needsState ? toState : null,
        clientName: needsName ? clientName.trim() : null,
      })
      if ('error' in res) {
        toast.error(res.error)
        return
      }
      toast.success(
        parsed === 1 ? 'Se creó 1 unidad.' : `Se crearon ${parsed} unidades.`,
      )
      onDone()
    })
  }

  return (
    <form
      aria-label="Crear unidades China"
      className="space-y-2"
      onSubmit={(e) => {
        e.preventDefault()
        create()
      }}
    >
      <div className="flex flex-wrap items-end gap-2">
        <div>
          <label
            htmlFor={countId}
            className="mb-1 block text-[12px] text-(--color-ink-soft)"
          >
            Cantidad a crear (faltan {remaining})
          </label>
          <input
            id={countId}
            type="number"
            min={1}
            max={remaining}
            value={count}
            onChange={(e) => setCount(e.target.value)}
            className="input h-8 w-24"
            disabled={pending}
          />
        </div>

        {needsState && (
          <div>
            <label
              htmlFor={stateId}
              className="mb-1 block text-[12px] text-(--color-ink-soft)"
            >
              Fase inicial
            </label>
            <select
              id={stateId}
              value={toState}
              onChange={(e) => setToState(e.target.value)}
              className="select h-8"
              disabled={pending}
            >
              <option value="">Elegí la fase…</option>
              {initialStates.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.name}
                </option>
              ))}
            </select>
          </div>
        )}

        <button
          type="submit"
          disabled={!ready || pending}
          className="btn btn-copper btn-sm"
        >
          {pending && <Loader2 size={13} className="animate-spin" />} Crear
          unidades China
        </button>
      </div>

      {needsName && (
        <div>
          <label
            htmlFor={nameId}
            className="mb-1 block text-[12px] text-(--color-ink-soft)"
          >
            Nombre del cliente
          </label>
          <input
            id={nameId}
            type="text"
            value={clientName}
            maxLength={200}
            onChange={(e) => setClientName(e.target.value)}
            placeholder="Esta cotización no tiene un cliente vinculado"
            className="input h-8 w-full"
            disabled={pending}
          />
          <p className="m-0 mt-1 text-[11.5px] text-(--color-ink-faint)">
            Cada unidad lleva el nombre de su cliente. Se puede corregir después
            en la ficha de la unidad.
          </p>
        </div>
      )}
    </form>
  )
}
