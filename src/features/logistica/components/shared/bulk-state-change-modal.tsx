'use client'

import { useEffect, useState } from 'react'
import { useRouter } from 'next/navigation'
import { CheckCircle2, Loader2, XCircle } from 'lucide-react'
import { Field } from '@/components/ui/ui'
import { Modal } from '@/components/ui/modal'
import { usePrompt } from '@/components/ui/use-confirm'
import { VEHICLE_NOTE_MAX_BODY } from '../../lib/vehicle-timeline'
import { nameTransitionBlock } from '../../lib/state-transition'
import type {
  BulkTransitionApplyInput,
  BulkTransitionPreviewRow,
  BulkTransitionResultRow,
  BulkTransitionVehicleInput,
  EntityVehicleRow,
} from '../../types'
import type { VehicleState } from '@/types/database'

type Step = 'select' | 'preview' | 'result'

/**
 * Cambio de estado en lote, compartido por embarques y nacionalización: las
 * dos entidades agrupan vehículos y necesitan exactamente la misma mecánica
 * de 3 pasos — preview sin mutar nada, elegir avanzar solo con los vehículos
 * elegibles o cancelar, aplicar y reportar el resultado vehículo por
 * vehículo (nunca ejecuta parcialmente sin avisar). Qué RPC llamar y qué
 * `revalidatePath` disparar es responsabilidad de cada feature — este
 * componente no sabe de qué entidad viene `vehicles`, solo recibe
 * `onPreview`/`onApply` ya resueltos.
 *
 * **Opera sobre lo que le pasen, no sobre "todos los activos"** (G7). Eso ya
 * era cierto de la firma —`vehicles` siempre fue una prop— pero el copy decía
 * otra cosa; `scopeLabel` lo arregla sin obligar a las dos features a decir lo
 * mismo. Con `presetToStateId` el paso de elegir fase se saltea: el pie de
 * selección de la página ya nombró el destino, y volver a pedirlo sería
 * preguntar dos veces.
 */
export function BulkStateChangeModal({
  open,
  onClose,
  vehicles,
  states,
  onPreview,
  onApply,
  onApplied,
  presetToStateId,
  scopeLabel = 'activos',
  warning,
  title = 'Cambiar fase en lote',
  noStatesMessage,
}: {
  open: boolean
  onClose: () => void
  vehicles: EntityVehicleRow[]
  states: VehicleState[]
  onPreview: (
    vehicles: BulkTransitionVehicleInput[],
    toStateId: string,
  ) => Promise<BulkTransitionPreviewRow[]>
  onApply: (
    vehicles: BulkTransitionApplyInput[],
    toStateId: string,
    note: string | null,
  ) => Promise<BulkTransitionResultRow[]>
  /** Se llama tras un apply con al menos un vehículo movido. La página lo usa
   *  para limpiar la selección: dejar marcados los que ya avanzaron deja un
   *  pie que ofrece moverlos otra vez. */
  onApplied?: (movedVehicleIds: string[]) => void
  /** Fase destino ya elegida. Si viene, el modal arranca en el preview. */
  presetToStateId?: string | undefined
  /** Cómo llamar al conjunto sobre el que se valida: `activos`, `seleccionados`. */
  scopeLabel?: string
  /** Advertencia de la feature, mostrada arriba del preview. **No bloquea**:
   *  existe para los hechos que el servidor no frena pero conviene decir —el
   *  caso que la estrenó es cerrar una DUI con los tributos sin pagar, donde
   *  el comprobante es un requisito `is_blocking = false` de la fase y
   *  `change_vehicle_state()` deja pasar el lote igual (§C.4). Fabricar acá un
   *  bloqueo que la BD no tiene sería mentir sobre lo que va a ocurrir. */
  warning?: string | undefined
  /** El título del modal. «Marcar llegó» del embarque usa el mismo lote. */
  title?: string
  /** Lo que se dice cuando `states` llega vacío (ej. el grafo no deja ir a
   *  ninguna fase desde las de estos vehículos). Sin él, el selector vacío. */
  noStatesMessage?: string
}) {
  const router = useRouter()
  const [step, setStep] = useState<Step>('select')
  const [toStateId, setToStateId] = useState('')
  const [loading, setLoading] = useState(false)
  // `null` = todavía no se pidió. Es el estado "cargando" del preview
  // automático: derivarlo evita un `setState` síncrono en el cuerpo del
  // efecto, que dispara el warning de cascading-render (mismo criterio que
  // usaban los drawers de esta feature).
  const [preview, setPreview] = useState<BulkTransitionPreviewRow[] | null>(
    null,
  )
  const [results, setResults] = useState<BulkTransitionResultRow[]>([])
  const { promptText, dialog } = usePrompt()

  // El preview es una llamada al servidor, así que corre al abrir y no en el
  // click del pie: el modal tiene que estar montado para mostrar su spinner.
  useEffect(() => {
    if (!open || !presetToStateId) {
      return
    }
    let canceled = false
    runPreview(presetToStateId).then((rows) => {
      if (!canceled) {
        setPreview(rows)
      }
    })
    return () => {
      canceled = true
    }
    // `vehicles` cambia de identidad en cada render del padre; lo que define
    // este efecto es abrir el modal con un destino ya elegido.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, presetToStateId])

  // El destino y el paso se DERIVAN del preset; NO se inicializan con él. El
  // modal está montado desde el primer render de la página —es `open` lo que
  // lo muestra—, así que un `useState(presetToStateId ?? …)` congelaría el
  // valor de cuando todavía no había nada seleccionado y no volvería a
  // mirarlo nunca.
  const targetStateId = presetToStateId ?? toStateId
  // Con destino ya elegido el paso de elegirlo no existe: el pie de selección
  // de la página ya lo nombró, y volver a preguntarlo sería preguntar dos
  // veces.
  const effectiveStep: Step =
    presetToStateId && step === 'select' ? 'preview' : step

  function reset() {
    setStep('select')
    setToStateId('')
    setPreview(null)
    setResults([])
  }

  function handleClose() {
    reset()
    onClose()
    if (effectiveStep === 'result') {
      router.refresh()
    }
  }

  function runPreview(target: string): Promise<BulkTransitionPreviewRow[]> {
    return onPreview(
      vehicles.map((v) => ({
        id: v.vehicleId,
        lot: v.lot,
        name: v.name,
        currentStateId: v.currentStateId,
        currentStateName: v.currentStateName,
      })),
      target,
    )
  }

  async function handlePreview() {
    setLoading(true)
    const rows = await runPreview(targetStateId)
    setLoading(false)
    setPreview(rows)
    setStep('preview')
  }

  const previewRows = preview ?? []
  const previewLoading = preview == null

  async function handleApply() {
    const eligible = previewRows.filter((r) => !r.blocked)
    if (eligible.length === 0) {
      return
    }
    // `null` = canceló la ventana de la nota: no se mueve nada. La nota sigue siendo
    // opcional: «Mover sin nota» (o enviar vacío) devuelve `''`.
    const note = await promptText(
      `Nota para el cambio de estado de estos ${eligible.length} vehículo(s) (opcional):`,
      { skipLabel: 'Mover sin nota', maxLength: VEHICLE_NOTE_MAX_BODY },
    )
    if (note == null) {
      return
    }
    setLoading(true)
    const rows = await onApply(
      eligible.map((r) => ({
        id: r.vehicleId,
        lot: r.lot,
        name: r.name,
        // La fase que vio ESTE preview: el apply la reverifica contra la BD
        // antes de llamar al RPC (dos pestañas sobre el mismo vehículo).
        fromStateId: r.fromStateId,
      })),
      targetStateId,
      note || null,
    )
    setLoading(false)
    setResults(rows)
    setStep('result')
    const moved = rows.filter((r) => r.ok).map((r) => r.vehicleId)
    if (moved.length > 0) {
      onApplied?.(moved)
    }
  }

  const eligibleCount = previewRows.filter((r) => !r.blocked).length
  const blockedCount = previewRows.length - eligibleCount
  // `bulk-transition.ts` no tiene el nombre de la fase a mano (solo el id);
  // acá sí, así que la redacción con destino se compone en el render.
  const targetStateName =
    states.find((s) => s.id === targetStateId)?.name ?? null

  return (
    <Modal open={open} onClose={handleClose} title={title}>
      {dialog}
      <div className="space-y-3">
        {effectiveStep === 'select' && (
          <>
            <p className="text-sm text-(--color-ink-soft)">
              Se valida primero, sin mover nada, contra los {vehicles.length}{' '}
              vehículo(s) {scopeLabel}.
            </p>
            {states.length === 0 && noStatesMessage && (
              <p
                role="status"
                className="rounded-lg border border-(--color-line) bg-(--color-paper-soft) px-2.5 py-2 text-xs text-(--color-ink-soft)"
              >
                {noStatesMessage}
              </p>
            )}
            <Field label="Fase destino *">
              <select
                value={toStateId}
                onChange={(e) => setToStateId(e.target.value)}
                className="select"
              >
                <option value="" disabled>
                  Elegir fase…
                </option>
                {states.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.name}
                  </option>
                ))}
              </select>
            </Field>
            <div className="flex gap-2 border-t border-(--color-line) pt-3">
              <button
                type="button"
                onClick={handlePreview}
                disabled={loading || !toStateId}
                className="btn btn-copper btn-sm"
              >
                {loading && <Loader2 size={14} className="animate-spin" />} Ver
                vista previa
              </button>
              <button
                type="button"
                onClick={handleClose}
                className="btn btn-ghost btn-sm"
              >
                Cancelar
              </button>
            </div>
          </>
        )}

        {effectiveStep === 'preview' && previewLoading && (
          <div className="flex items-center justify-center gap-2 py-8 text-sm text-(--color-ink-faint)">
            <Loader2 size={16} className="animate-spin" /> Validando sin mover
            nada…
          </div>
        )}

        {effectiveStep === 'preview' && !previewLoading && (
          <>
            {warning && (
              <p className="rounded-lg border border-(--color-rust-ink)/40 bg-(--color-rust-soft) px-2.5 py-2 text-xs text-(--color-rust-ink)">
                {warning}
              </p>
            )}
            <p className="text-sm">
              <span className="font-semibold text-(--color-pine-ink)">
                {eligibleCount}
              </span>{' '}
              pueden avanzar,{' '}
              <span className="font-semibold text-(--color-rust-ink)">
                {blockedCount}
              </span>{' '}
              no.
            </p>
            {/* El lote es parcial a propósito: `change_vehicle_state()` se
                llama una vez por vehículo, sin transacción, así que "o todos o
                ninguno" sería una promesa que el servidor no puede sostener.
                Lo que sí se puede es decir qué va a pasar ANTES de confirmar,
                y esta línea es esa promesa escrita. */}
            {blockedCount > 0 && (
              <p className="text-xs text-(--color-ink-soft)">
                {eligibleCount > 0
                  ? `Al confirmar avanzan solo ${eligibleCount}. Los ${blockedCount} bloqueados no se tocan: se quedan en su fase, con lo que les falta.`
                  : `Ninguno puede avanzar todavía. No se va a mover nada.`}
              </p>
            )}
            <div className="max-h-64 space-y-1.5 overflow-y-auto rounded border border-(--color-line) p-2">
              {previewRows.map((r) => (
                <div
                  key={r.vehicleId}
                  className="flex items-start gap-2 text-sm"
                >
                  {r.blocked ? (
                    <XCircle
                      size={14}
                      className="mt-0.5 shrink-0 text-(--color-rust)"
                    />
                  ) : (
                    <CheckCircle2
                      size={14}
                      className="mt-0.5 shrink-0 text-(--color-pine)"
                    />
                  )}
                  <span className="min-w-0">
                    <span className="font-medium">{r.name}</span>{' '}
                    <span className="text-(--color-ink-faint)">
                      · lote {r.lot}
                    </span>
                    {r.blocked && r.reason && (
                      <p className="text-xs text-(--color-rust-ink)">
                        {nameTransitionBlock(r.reason, targetStateName)}
                      </p>
                    )}
                  </span>
                </div>
              ))}
            </div>
            <div className="flex gap-2 border-t border-(--color-line) pt-3">
              <button
                type="button"
                onClick={handleApply}
                disabled={loading || eligibleCount === 0}
                className="btn btn-copper btn-sm"
                title={
                  eligibleCount === 0
                    ? 'Ningún vehículo puede avanzar todavía'
                    : undefined
                }
              >
                {loading && <Loader2 size={14} className="animate-spin" />}{' '}
                Avanzar con {eligibleCount} vehículo(s)
              </button>
              <button
                type="button"
                onClick={handleClose}
                className="btn btn-ghost btn-sm"
              >
                Cancelar
              </button>
            </div>
          </>
        )}

        {effectiveStep === 'result' && (
          <>
            <div className="max-h-64 space-y-1.5 overflow-y-auto rounded border border-(--color-line) p-2">
              {results.map((r) => (
                <div
                  key={r.vehicleId}
                  className="flex items-start gap-2 text-sm"
                >
                  {r.ok ? (
                    <CheckCircle2
                      size={14}
                      className="mt-0.5 shrink-0 text-(--color-pine)"
                    />
                  ) : (
                    <XCircle
                      size={14}
                      className="mt-0.5 shrink-0 text-(--color-rust)"
                    />
                  )}
                  <span className="min-w-0">
                    <span className="font-medium">{r.name}</span>{' '}
                    <span className="text-(--color-ink-faint)">
                      · lote {r.lot}
                    </span>
                    {!r.ok && r.error && (
                      <p className="text-xs text-(--color-rust-ink)">
                        {r.error}
                      </p>
                    )}
                  </span>
                </div>
              ))}
            </div>
            <div className="border-t border-(--color-line) pt-3">
              <button
                type="button"
                onClick={handleClose}
                className="btn btn-secondary btn-sm"
              >
                Cerrar
              </button>
            </div>
          </>
        )}
      </div>
    </Modal>
  )
}
