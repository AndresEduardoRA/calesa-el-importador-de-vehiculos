'use client'

import { useId, useState } from 'react'
import { useRouter } from 'next/navigation'
import { Check, Clock, ExternalLink, Loader2, Lock, X } from 'lucide-react'
import { toast } from 'sonner'
import { Drawer } from '@/components/ui/drawer'
import { useMediaQuery } from '@/hooks/use-media-query'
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

/**
 * El botón de una fila de requisito. En teléfono ocupa 44 px de alto y se
 * reparte el ancho con su hermano (`flex-1`): es un objetivo de pulgar, no un
 * botón de escritorio achicado. En `≥lg` los tres `lg:` lo devuelven a
 * exactamente `btn btn-secondary btn-sm`, que es lo que había.
 */
const ROW_BUTTON =
  'btn btn-secondary h-11 flex-1 px-3 text-[13px] lg:h-auto lg:flex-none lg:py-1.5 lg:text-xs'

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
 * **Dos formas, una por ancho** (traducciones 3 y 4 de `2a`). En `≥lg` el
 * disparador vive en la tarjeta y el panel entra desde la derecha. En teléfono
 * el panel es **hoja por abajo** —mismo criterio que `FilterShell` y que los
 * cuatro cajones— y el disparador se **ancla** en una barra fija al pie, para
 * que la acción principal no dependa de dónde quedó el scroll. No compite con
 * ninguna nav: `LogisticsMobileNav` es el botón de hamburguesa de la cabecera
 * de `(logistica)`, no una barra inferior, así que abajo no hay nada más que
 * esta. La barra respeta `env(safe-area-inset-bottom)` y el detalle reserva su
 * alto con `pb-*` para que no tape la última tarjeta.
 *
 * **Toques de 44 px en teléfono**: los botones de la fila y el de confirmar
 * pasan a `h-11`/`h-12` por debajo de `lg` y vuelven al tamaño `btn-sm` /
 * `btn` de siempre en escritorio — nada se achica por debajo de lo legible ni
 * se esconde en un menú. Cada fila queda en **dos renglones**: estado arriba
 * (nombre + `FRENA`/`SUBIDO` + el motivo) y acciones abajo, que es lo único
 * que entra en 390 px sin recortar el nombre de un tipo de documento.
 */
export function AdvancePanel({
  vehicleId,
  target,
  rows,
  otherMissing,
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
  /** `DecisionCardData.otherMissing`: los datos y las esperas que frenan el destino y no se
   *  resuelven subiendo un documento. Se muestran y deshabilitan «Confirmar»; la base los
   *  rechazaba recién al confirmar. */
  otherMissing: string[]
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
  const isDesktop = useMediaQuery('(min-width: 64rem)')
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
    otherMissing,
  })
  const triggerLabel = plan.canConfirm
    ? `Avanzar a ${target.name}`
    : 'Destrabar y avanzar'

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
      {/* Escritorio: el CTA vive en la tarjeta de decisión, donde está el
          diagnóstico que lo justifica. */}
      <button
        type="button"
        onClick={() => setOpen(true)}
        className="btn btn-copper hidden lg:inline-flex"
      >
        {triggerLabel}
      </button>

      {/* Teléfono: la misma acción, anclada al pie. */}
      <div className="fixed inset-x-0 bottom-0 z-30 border-t border-(--color-line) bg-(--color-paper) px-4 pt-2.5 pb-[calc(0.75rem+env(safe-area-inset-bottom))] lg:hidden">
        <button
          type="button"
          onClick={() => setOpen(true)}
          className="btn btn-copper h-12 w-full"
        >
          {triggerLabel}
        </button>
        <p className="mt-1.5 text-center text-[11px] text-(--color-ink-faint)">
          Valida sin mover nada · podés dejar nota
        </p>
      </div>

      <Drawer
        open={open}
        onClose={() => setOpen(false)}
        title="Paso guiado"
        side={isDesktop ? 'right' : 'bottom'}
        size="md"
        handle={!isDesktop}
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
                  : plan.steps.some((step) => step.blocking)
                    ? 'Falta al menos un documento aprobado que pide la fase destino'
                    : 'Falta cumplir un dato o una espera que pide la fase destino'
              }
              // `.btn` trae `white-space: nowrap`: en 390 px el nombre de una
              // fase larga se recortaba dentro del botón. Envuelve en
              // teléfono (por eso `min-h` y no `h`), y en `≥lg` vuelve a ser
              // una línea de 38 px, que es lo que entraba en el panel de 448.
              className="btn btn-copper min-h-12 w-full whitespace-normal lg:min-h-0 lg:whitespace-nowrap"
            >
              {pending && <Loader2 size={14} className="animate-spin" />}
              Confirmar y mover a {target.name}
            </button>
            <p className="text-center text-[11.5px] text-(--color-ink-faint)">
              {plan.canConfirm
                ? 'Recién acá se mueve la fase.'
                : plan.otherMissing.length === 0
                  ? `${plan.blockingCount} requisito${plan.blockingCount === 1 ? '' : 's'} sin aprobar todavía.`
                  : `${plan.blockingCount} requisito${plan.blockingCount === 1 ? '' : 's'} sin cumplir todavía.`}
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
              Esto es lo que pide{' '}
              <strong className="font-semibold">{target.name}</strong> — la fase
              destino, no la actual. Es lo mismo que valida el servidor al
              confirmar.
            </p>
          </div>

          {plan.steps.length === 0 && plan.otherMissing.length === 0 ? (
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
              {plan.otherMissing.map((label) => (
                <div
                  key={label}
                  className="flex items-start gap-3 rounded-lg border border-(--color-rust-ink)/35 bg-(--color-rust-soft) px-3.5 py-2.5"
                >
                  <Lock
                    size={15}
                    className="mt-0.5 shrink-0 text-(--color-rust-ink)"
                  />
                  <div className="min-w-0 flex-1">
                    <p className="text-[13.5px] font-semibold text-(--color-ink)">
                      {label}
                    </p>
                    <p className="mt-0.5 text-[11.5px] text-(--color-rust-ink)">
                      {`Falta. No se resuelve subiendo un documento: sin esto, el servidor rechaza el paso a ${target.name}.`}
                    </p>
                  </div>
                  <span className="shrink-0 text-[10.5px] font-semibold tracking-[0.09em] text-(--color-rust-ink) uppercase">
                    Frena
                  </span>
                </div>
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
          className={`mt-0.5 shrink-0 text-[10.5px] font-semibold tracking-[0.09em] uppercase ${inkTone}`}
        >
          {step.blocking ? 'Frena' : 'Subido'}
        </span>
      </div>

      {/* Sin `logistics.document.write` la fila sigue diciendo qué falta —que
       *  es la mitad del trabajo del panel— y no ofrece una acción que la RLS
       *  rechazaría. */}
      {(step.document?.signedUrl || (canWrite && step.blocking)) && (
        <div className="mt-2 flex items-center gap-2 lg:justify-end">
          {step.document?.signedUrl && (
            <a
              href={step.document.signedUrl}
              target="_blank"
              rel="noopener noreferrer"
              className={ROW_BUTTON}
            >
              <ExternalLink size={13} />
              Ver archivo
            </a>
          )}
          {reviewable && (
            <button
              type="button"
              onClick={() => onApprove(reviewable.id)}
              disabled={reviewingId === reviewable.id}
              className={ROW_BUTTON}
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
            className={ROW_BUTTON}
            icon
          />
        </div>
      )}
    </div>
  )
}
