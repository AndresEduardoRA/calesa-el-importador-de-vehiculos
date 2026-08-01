'use client'

import { useState } from 'react'
import { useRouter } from 'next/navigation'
import { CheckCircle2, Loader2, XCircle } from 'lucide-react'
import { Field } from '@/components/ui/ui'
import { Modal } from '@/components/ui/modal'
import { usePrompt } from '@/components/ui/use-confirm'
import {
  applyShipmentTransition,
  previewShipmentTransition,
} from '../../actions/shipments-actions'
import type { ShipmentVehicleRow } from '../../types'
import type { VehicleState } from '@/types/database'

type Step = 'select' | 'preview' | 'result'

/**
 * Cambio de estado en lote: primero valida contra las transiciones y
 * requisitos documentales SIN ejecutar nada (preview), deja elegir avanzar
 * solo con los vehículos elegibles o cancelar, y al final reporta el
 * resultado vehículo por vehículo — nunca ejecuta parcialmente sin avisar.
 */
export function BulkStateChangeModal({
  open,
  onClose,
  vehicles,
  states,
}: {
  open: boolean
  onClose: () => void
  vehicles: ShipmentVehicleRow[]
  states: VehicleState[]
}) {
  const router = useRouter()
  const [step, setStep] = useState<Step>('select')
  const [toStateId, setToStateId] = useState('')
  const [loading, setLoading] = useState(false)
  const [preview, setPreview] = useState<
    Awaited<ReturnType<typeof previewShipmentTransition>>
  >([])
  const [results, setResults] = useState<
    Awaited<ReturnType<typeof applyShipmentTransition>>
  >([])
  const { promptText, dialog } = usePrompt()

  function reset() {
    setStep('select')
    setToStateId('')
    setPreview([])
    setResults([])
  }

  function handleClose() {
    reset()
    onClose()
    if (step === 'result') {
      router.refresh()
    }
  }

  async function handlePreview() {
    setLoading(true)
    const rows = await previewShipmentTransition(
      vehicles.map((v) => ({
        id: v.vehicleId,
        lot: v.lot,
        name: v.name,
        currentStateId: v.currentStateId,
        currentStateName: v.currentStateName,
      })),
      toStateId,
    )
    setLoading(false)
    setPreview(rows)
    setStep('preview')
  }

  async function handleApply() {
    const eligible = preview.filter((r) => !r.blocked)
    if (eligible.length === 0) {
      return
    }
    const note = await promptText(
      `Nota para el cambio de estado de estos ${eligible.length} vehículo(s) (opcional):`,
    )
    setLoading(true)
    const rows = await applyShipmentTransition(
      eligible.map((r) => ({ id: r.vehicleId, lot: r.lot, name: r.name })),
      toStateId,
      note,
    )
    setLoading(false)
    setResults(rows)
    setStep('result')
  }

  const eligibleCount = preview.filter((r) => !r.blocked).length
  const blockedCount = preview.length - eligibleCount

  return (
    <Modal open={open} onClose={handleClose} title="Cambiar fase en lote">
      {dialog}
      <div className="space-y-3">
        {step === 'select' && (
          <>
            <p className="text-sm text-(--color-ink-soft)">
              Se valida primero, sin mover nada, contra los {vehicles.length}{' '}
              vehículo(s) activos del embarque.
            </p>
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

        {step === 'preview' && (
          <>
            <p className="text-sm">
              <span className="font-semibold text-(--color-pine)">
                {eligibleCount}
              </span>{' '}
              pueden avanzar,{' '}
              <span className="font-semibold text-(--color-rust)">
                {blockedCount}
              </span>{' '}
              no.
            </p>
            <div className="max-h-64 space-y-1.5 overflow-y-auto rounded border border-(--color-line) p-2">
              {preview.map((r) => (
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
                      <p className="text-xs text-(--color-rust)">{r.reason}</p>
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

        {step === 'result' && (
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
                      <p className="text-xs text-(--color-rust)">{r.error}</p>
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
