'use client'

import { useId, useState } from 'react'
import { useRouter } from 'next/navigation'
import { Check, Clock, Loader2, Lock, X } from 'lucide-react'
import { toast } from 'sonner'
import { Drawer } from '@/components/ui/drawer'
import { TypedUploadButton } from '@/features/vehiculos/components/vehicle-detail/document-checklist'
import { useVehicleDocuments } from '@/features/vehiculos/hooks/use-vehicle-documents'
import type {
  VehicleDocumentRequirement,
  VehicleDocumentRow,
} from '@/features/vehiculos/queries/vehicle-logistics'
import type { VehicleState } from '@/types/database'
import { latestDocumentByType } from '../../lib/document-progress'
import {
  buildAdvancePlan,
  type AdvanceStep,
  type AdvanceStepState,
} from '../../lib/advance-panel'
import type { DecisionRequirementRow } from '../../lib/decision-card'

const STEP_ICON: Record<
  AdvanceStepState,
  React.ComponentType<{ size?: number }>
> = {
  aprobado: Check,
  en_revision: Clock,
  rechazado: X,
  falta: Lock,
}

/**
 * El paso guiado: un panel lateral que valida los requisitos de la fase
 * DESTINO, deja resolver ahí mismo lo que frena y recién entonces confirma el
 * movimiento.
 *
 * **Nada se mueve hasta confirmar.** Subir (o aprobar) un documento es una
 * mutación sobre `vehicle_documents` y nada más: la fase cambia únicamente en
 * el `onConfirm` del pie, que llama a la misma action de siempre
 * (`changeVehicleStatePhase` → `change_vehicle_state()`).
 *
 * **La guarda de pantalla no reemplaza al servidor.** `canConfirm` deshabilita
 * el botón mientras quede algo frenando, pero el rechazo del RPC se muestra
 * igual —en el panel, sin cerrarlo y sin perder la nota— porque el mapa de
 * requisitos puede haber quedado viejo entre el render y el clic. Mismo
 * criterio que el `disabledReason` de `StateChanger`: adelantar el motivo, no
 * sustituir la validación.
 *
 * **Ninguna regla nueva y ninguna segunda lectura de los requisitos.** Entra
 * `rows`, las filas que `buildDecisionCard` ya resolvió para la tarjeta que
 * abre este panel; `buildAdvancePlan` solo les pega el documento vigente al
 * lado. Si el panel armara su propia lista podría contradecir a la tarjeta.
 *
 * **Subir no destraba; aprobar sí.** `uploadVehicleDocument` inserta con
 * `status = 'uploaded'` y `change_vehicle_state()` exige `'approved'`, así que
 * una fila recién subida pasa a "esperando revisión" y **sigue frenando**.
 * Por eso el panel ofrece también «Aprobar» sobre el mismo
 * `useVehicleDocuments` que ya usa el checklist (mismo permiso,
 * `logistics.document.write`, que el de subir): sin eso el paso guiado sería
 * un callejón sin salida que obliga a abrir el cajón *Documentos* en la mitad.
 *
 * **La subida se reusa, no se reescribe**: `TypedUploadButton` +
 * `useVehicleDocuments` → `uploadVehicleDocument`, el mismo camino del
 * checklist, con su validación de MIME/tamaño y su rollback de Storage. Que un
 * componente de `logistica` monte uno de `vehiculos` es composición de UI, la
 * excepción que `CLAUDE.md` contempla y que la tarjeta `Ahora` ya documentaba.
 *
 * Tras subir o aprobar, el hook cae a `router.refresh()`: los datos bajan del
 * Server Component, así que las filas se actualizan **con el panel abierto** —
 * el estado del `Drawer` y la nota son estado de cliente y sobreviven al
 * refresh.
 *
 * Solo escritorio (`side="right"`), igual que `VehicleDrawerGrid`: la hoja
 * inferior de teléfono es el commit siguiente.
 */
export function AdvancePanel({
  vehicleId,
  target,
  rows,
  documents,
  canWriteDocuments,
  onConfirm,
}: {
  vehicleId: string
  /** La fase destino, ya verificada alcanzable por `isAdvanceTargetReachable`. */
  target: VehicleState
  /** `DecisionCardData.rows`: los requisitos BLOQUEANTES del destino, ya
   *  resueltos en frena/no frena por `buildDecisionCard`. */
  rows: DecisionRequirementRow<VehicleDocumentRequirement>[]
  /** Documentos del vehículo, `created_at desc`. */
  documents: VehicleDocumentRow[]
  canWriteDocuments: boolean
  /** El mismo `changeVehicleStatePhase` que usa `StateChanger`. */
  onConfirm: (
    toStateId: string,
    note: string | null,
  ) => Promise<{ ok?: boolean; error?: string }>
}) {
  const router = useRouter()
  const noteId = useId()
  const [open, setOpen] = useState(false)
  const [note, setNote] = useState('')
  const [error, setError] = useState<string | null>(null)
  const [pending, setPending] = useState(false)
  const { uploadingTypeId, reviewingId, handleUpload, handleReview, dialog } =
    useVehicleDocuments(vehicleId)

  const plan = buildAdvancePlan({
    rows,
    latestByType: latestDocumentByType(documents),
  })

  async function confirm() {
    setPending(true)
    setError(null)
    const res = await onConfirm(target.id, note.trim() || null)
    setPending(false)
    if (res.error) {
      // Se queda abierto y con la nota puesta: el rechazo del RPC casi siempre
      // es accionable desde acá mismo (falta un documento que alguien borró,
      // el rol no alcanza), y perder lo escrito obligaría a redactarlo de nuevo.
      setError(res.error)
      return
    }
    setOpen(false)
    setNote('')
    toast.success(`Movido a ${target.name}`)
    router.refresh()
  }

  return (
    <>
      <button
        type="button"
        onClick={() => setOpen(true)}
        className="btn btn-copper"
      >
        {plan.canConfirm ? `Avanzar a ${target.name}` : 'Destrabar y avanzar'}
      </button>

      <Drawer
        open={open}
        onClose={() => setOpen(false)}
        title="Paso guiado"
        size="md"
        footer={
          <div className="space-y-2">
            {error && (
              <p
                role="alert"
                className="rounded-lg border border-(--color-rust-ink)/35 bg-(--color-rust-soft) px-3 py-2 text-xs text-(--color-rust-ink)"
              >
                {error}
              </p>
            )}
            <button
              type="button"
              onClick={confirm}
              disabled={!plan.canConfirm || pending}
              title={
                plan.canConfirm
                  ? undefined
                  : 'Falta al menos un documento aprobado que pide la fase destino'
              }
              className="btn btn-copper w-full"
            >
              {pending && <Loader2 size={14} className="animate-spin" />}
              Confirmar y mover a {target.name}
            </button>
            <p className="text-center text-[11.5px] text-(--color-ink-faint)">
              {plan.canConfirm
                ? 'Recién acá se mueve la fase.'
                : `${plan.blockingCount} requisito${plan.blockingCount === 1 ? '' : 's'} sin aprobar todavía.`}
            </p>
          </div>
        }
      >
        {dialog}

        <div className="space-y-5">
          <div>
            <p className="text-[10.5px] font-semibold tracking-[0.12em] text-(--color-copper-ink) uppercase">
              Se va a mover a
            </p>
            <h3 className="mt-1 text-lg leading-tight font-semibold text-(--color-ink)">
              {target.name}
            </h3>
            <p className="mt-1 text-[12.5px] leading-relaxed text-(--color-ink-soft)">
              Estos son los documentos que pide{' '}
              <strong className="font-semibold">{target.name}</strong> — la fase
              destino, no la actual. Son los mismos que valida el servidor al
              confirmar.
            </p>
          </div>

          {plan.steps.length === 0 ? (
            <p className="rounded-lg border border-(--color-line) bg-(--color-surface-2) px-3.5 py-3 text-[12.5px] text-(--color-ink-soft)">
              {target.name} no pide ningún documento obligatorio. Confirmá para
              mover el vehículo.
            </p>
          ) : (
            <div className="flex flex-col gap-2">
              {plan.steps.map((step) => (
                <AdvanceStepRow
                  key={step.requirement.documentTypeId}
                  step={step}
                  targetName={target.name}
                  canWrite={canWriteDocuments}
                  uploading={
                    uploadingTypeId === step.requirement.documentTypeId
                  }
                  reviewingId={reviewingId}
                  onUpload={handleUpload}
                  onApprove={(id) => handleReview(id, 'approved')}
                />
              ))}
            </div>
          )}

          <div>
            <label htmlFor={noteId} className="label">
              Nota (opcional)
            </label>
            <textarea
              id={noteId}
              value={note}
              onChange={(e) => setNote(e.target.value)}
              rows={3}
              placeholder="Queda en el historial del vehículo."
              className="textarea"
            />
          </div>
        </div>
      </Drawer>
    </>
  )
}

/** El motivo de una fila, redactado. Lo que la deja pasar es siempre lo mismo:
 *  un documento **aprobado** de ese tipo. */
function stepNote(
  step: AdvanceStep<VehicleDocumentRequirement, VehicleDocumentRow>,
  targetName: string,
): string {
  switch (step.state) {
    case 'aprobado':
      return `Aprobado. No frena el paso a ${targetName}.`
    case 'en_revision':
      return 'Hay uno subido esperando revisión. Sigue frenando hasta que se apruebe.'
    case 'rechazado':
      return step.document?.notes
        ? `El anterior se rechazó: ${step.document.notes}`
        : 'El anterior se rechazó. Hay que volver a subirlo.'
    case 'falta':
      return `Falta. Sin este documento aprobado, el servidor rechaza el paso a ${targetName}.`
  }
}

function AdvanceStepRow({
  step,
  targetName,
  canWrite,
  uploading,
  reviewingId,
  onUpload,
  onApprove,
}: {
  step: AdvanceStep<VehicleDocumentRequirement, VehicleDocumentRow>
  /** El nombre de la FASE destino — lo que el motivo de la fila nombra. */
  targetName: string
  canWrite: boolean
  uploading: boolean
  reviewingId: string | null
  onUpload: (documentTypeId: string, file: File) => void
  onApprove: (documentId: string) => void
}) {
  const Icon = STEP_ICON[step.state]
  // En local, no como `step.document` narrowed: TypeScript no conserva el
  // estrechamiento de un acceso a propiedad dentro del callback del `onClick`.
  const reviewable = step.state === 'en_revision' ? step.document : undefined
  const tone = step.blocking
    ? 'border-(--color-rust-ink)/35 bg-(--color-rust-soft)'
    : 'border-(--color-pine-ink)/28 bg-(--color-pine-soft)'
  const inkTone = step.blocking
    ? 'text-(--color-rust-ink)'
    : 'text-(--color-pine-ink)'

  return (
    <div className={`rounded-lg border px-3.5 py-2.5 ${tone}`}>
      <div className="flex items-start gap-2.5">
        <span className={`mt-0.5 shrink-0 ${inkTone}`}>
          <Icon size={15} />
        </span>
        <div className="min-w-0 flex-1">
          <p className="text-[13.5px] font-semibold text-(--color-ink)">
            {step.requirement.documentTypeName}
          </p>
          <p
            className={`mt-0.5 text-[11.5px] leading-relaxed ${
              step.blocking ? inkTone : 'text-(--color-ink-soft)'
            }`}
          >
            {stepNote(step, targetName)}
          </p>
        </div>
        <span
          className={`shrink-0 text-[10.5px] font-semibold tracking-[0.09em] uppercase ${inkTone}`}
        >
          {step.blocking ? 'Frena' : 'Subido'}
        </span>
      </div>

      {/* Sin `logistics.document.write` la fila sigue diciendo qué falta —que
       *  es la mitad del trabajo del panel— y no ofrece una acción que la RLS
       *  rechazaría. */}
      {canWrite && step.blocking && (
        <div className="mt-2 flex items-center justify-end gap-2">
          {reviewable && (
            <button
              type="button"
              onClick={() => onApprove(reviewable.id)}
              disabled={reviewingId === reviewable.id}
              className="btn btn-secondary btn-sm"
            >
              {reviewingId === reviewable.id ? (
                <Loader2 size={13} className="animate-spin" />
              ) : (
                <Check size={13} />
              )}
              Aprobar
            </button>
          )}
          <TypedUploadButton
            documentTypeId={step.requirement.documentTypeId}
            label={
              step.state === 'rechazado'
                ? 'Volver a subir'
                : step.state === 'en_revision'
                  ? 'Reemplazar'
                  : 'Subir'
            }
            onUpload={onUpload}
            uploading={uploading}
            className="btn btn-secondary btn-sm"
            icon
          />
        </div>
      )}
    </div>
  )
}
