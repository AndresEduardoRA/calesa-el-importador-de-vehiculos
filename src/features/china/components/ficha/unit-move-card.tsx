'use client'

import { useId, useMemo, useState, useTransition } from 'react'
import { useRouter } from 'next/navigation'
import { Check, CircleAlert, Loader2 } from 'lucide-react'
import { toast } from 'sonner'
import { StatePill } from '@/components/ui/ui'
import { CHINA_FLOW_FIELDS } from '@/features/configuracion/lib/flow-fields'
import { FLOW_STRUCTURE } from '@/features/configuracion/lib/flow-model'
import {
  containerAdvanceNotice,
  type ContainerWindow,
} from '@/lib/container-window'
import { moveChinaUnit } from '../../actions/unit-actions'
import {
  blockingMissing,
  checkEntering,
  isUnitFieldSet,
  type UnitFacts,
} from '../../lib/unit-requirements'
import type { ChinaDocument } from '../../lib/unit-documents'
import type {
  ChinaRequirement,
  ChinaState,
  ChinaTransition,
  ChinaUnitWait,
} from '../../types'

const KNOWN_FIELD_KEYS: ReadonlySet<string> = new Set(
  CHINA_FLOW_FIELDS.map((f) => f.fieldKey),
)

/**
 * La fase de la unidad y cómo moverla, **con lo que pide la próxima** a la vista (docs/flujos-por-origen.md
 * §2.7): al elegir una fase se listan sus requisitos con lo que ya está cargado (✓) y lo que falta
 * (✗), y el botón «Mover» no se ofrece mientras falte algo que bloquea. Se levanta cargando el dato
 * en las tarjetas de abajo (VIN, transporte) o subiendo y aprobando el documento en «Documentos»: al
 * guardar, la página se vuelve a leer y el requisito pasa a ✓.
 *
 * **La autoridad es la base.** `lib/unit-requirements` es un espejo para anticipar; el movimiento
 * lo evalúa `change_china_unit_state` (transición, roles de la fase sin exención, requisitos) y, si
 * lo rechaza, **su motivo se muestra tal cual** debajo del botón. Si otra persona la movió mientras
 * tanto, la base da PT409 y se ofrece recargar. Sólo con `china.unit.advance`; sin ella se ve la fase
 * y nada más.
 */
export function UnitMoveCard({
  unitId,
  current,
  states,
  transitions,
  requirements,
  waits,
  facts,
  documents = [],
  containerWindow = null,
  canAdvance,
}: {
  unitId: string
  current: ChinaState | undefined
  states: readonly ChinaState[]
  transitions: readonly ChinaTransition[]
  requirements: readonly ChinaRequirement[]
  waits: readonly ChinaUnitWait[]
  facts: UnitFacts
  /** Los archivos vivos de la unidad (C5): lo que cuenta un requisito de documento. */
  documents?: readonly ChinaDocument[]
  /** H9: si la fase actual deja asignar contenedor (`null` = sin fase que mirar). */
  containerWindow?: ContainerWindow | null
  canAdvance: boolean
}) {
  const router = useRouter()
  const stateId = useId()
  const noteId = useId()
  const [pending, startTransition] = useTransition()
  const [to, setTo] = useState('')
  const [note, setNote] = useState('')
  const [error, setError] = useState<{
    message: string
    conflict: boolean
  } | null>(null)

  const reachable = useMemo(
    () =>
      current
        ? transitions
            .filter((t) => t.fromStateId === current.id)
            .map((t) => states.find((s) => s.id === t.toStateId))
            .filter((s): s is ChinaState => s != null && s.isActive)
        : [],
    [current, transitions, states],
  )

  const checks = useMemo(
    () =>
      to
        ? checkEntering(
            to,
            requirements,
            facts,
            waits,
            KNOWN_FIELD_KEYS,
            documents,
          )
        : [],
    [to, requirements, facts, waits, documents],
  )
  const missing = blockingMissing(checks)

  // H9: la fase elegida pide el contenedor (o la referencia) y todavía falta, pero la actual no deja
  // asignarlo: sin esto el «Mover» queda deshabilitado y la persona no sabe por qué no puede cargarlo.
  const target = reachable.find((s) => s.id === to)
  const containerNotice = target
    ? containerAdvanceNotice({
        flow: 'china',
        window: containerWindow,
        targetName: target.name,
        targetNeedsContainer: requirements.some(
          (r) =>
            r.stateId === to &&
            r.kind === 'field' &&
            r.isBlocking &&
            r.fieldKey != null &&
            FLOW_STRUCTURE.china.containerAssignment.fieldKeys.includes(
              r.fieldKey,
            ) &&
            !isUnitFieldSet(r.fieldKey, facts),
        ),
      })
    : null

  function submit() {
    if (!to || !current || pending) {
      return
    }
    setError(null)
    startTransition(async () => {
      const result = await moveChinaUnit({
        unitId,
        toStateId: to,
        expectedStateId: current.id,
        note: note.trim() || null,
      })
      if ('error' in result) {
        setError({ message: result.error, conflict: result.conflict === true })
        return
      }
      toast.success('Unidad movida')
      setTo('')
      setNote('')
      router.refresh()
    })
  }

  return (
    <section aria-label="Fase de la unidad" className="card space-y-3 p-5">
      <div className="flex items-center gap-2 text-sm">
        <h2 className="m-0 text-sm font-semibold text-(--color-ink)">
          Fase actual
        </h2>
        <StatePill name={current?.name ?? null} color={current?.color} />
      </div>

      {!canAdvance ? (
        <p className="m-0 text-[12.5px] text-(--color-ink-faint)">
          No tenés permiso para mover unidades China de fase.
        </p>
      ) : reachable.length === 0 ? (
        <p className="m-0 text-[12.5px] text-(--color-ink-faint)">
          No hay movimientos posibles desde esta fase.
        </p>
      ) : (
        <form
          className="space-y-3"
          onSubmit={(e) => {
            e.preventDefault()
            submit()
          }}
        >
          <div className="flex flex-wrap items-end gap-2">
            <div className="min-w-44 flex-1">
              <label
                htmlFor={stateId}
                className="mb-1 block text-[12px] text-(--color-ink-soft)"
              >
                Avanzar a
              </label>
              <select
                id={stateId}
                value={to}
                onChange={(e) => {
                  setTo(e.target.value)
                  setError(null)
                }}
                className="select h-9 w-full"
              >
                <option value="">Elegí la fase…</option>
                {reachable.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.name}
                  </option>
                ))}
              </select>
            </div>
            <button
              type="submit"
              disabled={!to || pending || missing.length > 0}
              className="btn btn-copper btn-sm"
            >
              {pending && <Loader2 size={13} className="animate-spin" />} Mover
            </button>
          </div>

          {to && (
            <div data-testid="requirements" className="space-y-1.5">
              <p className="m-0 text-[12px] font-medium text-(--color-ink-soft)">
                Qué pide para entrar
              </p>
              {checks.length === 0 ? (
                <p className="m-0 text-[12.5px] text-(--color-ink-faint)">
                  No pide nada: se puede entrar directo.
                </p>
              ) : (
                <ul className="m-0 list-none space-y-1 p-0">
                  {checks.map((c) => (
                    <li
                      key={c.id}
                      data-met={c.met}
                      data-blocking={c.blocking}
                      className="flex items-center gap-2 text-[12.5px]"
                    >
                      {c.met ? (
                        <Check
                          size={13}
                          className="shrink-0 text-(--color-pine-ink)"
                          aria-hidden
                        />
                      ) : (
                        <CircleAlert
                          size={13}
                          className={
                            c.blocking
                              ? 'shrink-0 text-(--color-rust-ink)'
                              : 'shrink-0 text-(--color-ink-faint)'
                          }
                          aria-hidden
                        />
                      )}
                      <span
                        className={
                          c.met
                            ? 'text-(--color-ink-soft)'
                            : c.blocking
                              ? 'font-medium text-(--color-rust-ink)'
                              : 'text-(--color-ink-soft)'
                        }
                      >
                        {c.label}
                        {c.detail ? ` — ${c.detail}` : ''}
                        {!c.met &&
                          (c.blocking
                            ? c.kind === 'document'
                              ? ': falta, subilo y aprobalo en Documentos'
                              : ': falta, cargalo más abajo'
                            : ': falta (sólo avisa)')}
                      </span>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          )}

          {containerNotice && (
            <p
              role="status"
              data-testid="container-advance-notice"
              className="m-0 rounded-md border border-(--color-line) bg-(--color-paper-soft) px-3 py-2 text-[12.5px] leading-relaxed text-(--color-ink-soft)"
            >
              {containerNotice}
            </p>
          )}

          <div>
            <label
              htmlFor={noteId}
              className="mb-1 block text-[12px] text-(--color-ink-soft)"
            >
              Nota del movimiento (opcional)
            </label>
            <input
              id={noteId}
              type="text"
              value={note}
              maxLength={1000}
              onChange={(e) => setNote(e.target.value)}
              className="input h-9 w-full"
            />
          </div>
        </form>
      )}

      {error && (
        <div
          role="alert"
          className="space-y-1.5 rounded-md border border-(--color-rust)/40 bg-(--color-rust)/10 px-3 py-2 text-[12.5px] text-(--color-rust-ink)"
        >
          <p className="m-0">{error.message}</p>
          {error.conflict && (
            <button
              type="button"
              className="btn btn-sm"
              onClick={() => router.refresh()}
            >
              Recargar
            </button>
          )}
        </div>
      )}
    </section>
  )
}
