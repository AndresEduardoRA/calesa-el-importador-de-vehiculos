'use client'

import { useState } from 'react'
import { Loader2 } from 'lucide-react'
import { Modal } from '@/components/ui/modal'
import { Field } from '@/components/ui/ui'
import { DateTimePicker } from '@/components/ui/date-time-picker'
import { parseDateOnly, serializeDateOnly } from '@/lib/dates'
import {
  formatExpiryDate,
  isDocumentInForce,
  suggestedExpiry,
  type DocumentTypeExpiry,
} from '@/features/logistica/lib/document-expiry'

export interface ApproveDialogDocument {
  id: string
  document_type_name: string
  filename: string | null
  expires_on: string | null
  /** Paso 5: desde acá se cuenta la vigencia sugerida si el tipo vence y no trae fecha. */
  issued_at?: string | null
}

/**
 * Aprobar un documento cuando hay algo que decir al hacerlo (paso 4 de «chapería, llegadas y
 * vencimientos»): trae «Vence el» —se muestra y se puede corregir antes de aprobar— o hay otro
 * aprobado y vigente del mismo tipo en un requisito de un archivo, y entonces ofrece «Archivar el
 * anterior». Sin nada de eso, aprobar sigue siendo un clic (`useVehicleDocuments`). Paso 5: un
 * documento de un tipo que vence siempre pasa por acá, con «Vence el» obligatorio.
 *
 * El orden lo pone quien confirma: primero se aprueba el nuevo y DESPUÉS se archiva el anterior
 * (`delete_vehicle_document`, el borrado suave de siempre). Al revés, la permanencia de fase (H2)
 * rechaza el borrado si la fase actual lo pide: «Subí el reemplazo y aprobalo antes de borrar este».
 */
export function DocumentApproveDialog({
  document,
  previous,
  typeExpiry = null,
  busy,
  onCancel,
  onConfirm,
}: {
  document: ApproveDialogDocument
  /** Paso 5: si el tipo vence, «Vence el» es obligatorio (la base lo exige igual: «Cargá la fecha de
   *  vencimiento antes de aprobar») y viene prellenado con la vigencia sugerida. */
  typeExpiry?: DocumentTypeExpiry | null
  /** El aprobado y vigente del mismo tipo que quedaría de más («hay 2, máx. 1»). */
  previous: ApproveDialogDocument | null
  busy: boolean
  onCancel: () => void
  onConfirm: (choice: {
    expiresOn: string | null
    archivePreviousId: string | null
  }) => void
}) {
  const [expiry, setExpiry] = useState<Date | null>(() =>
    parseDateOnly(
      document.expires_on ??
        (typeExpiry
          ? suggestedExpiry(document.issued_at ?? null, typeExpiry.validityDays)
          : null),
    ),
  )
  const [archive, setArchive] = useState(true)
  const expiresOn = expiry ? serializeDateOnly(expiry) : null
  const alreadyExpired = !isDocumentInForce(expiresOn)

  return (
    <Modal open onClose={onCancel} title="Aprobar documento" size="sm">
      <div className="space-y-4">
        <p className="m-0 text-sm">
          <span className="font-medium">{document.document_type_name}</span>
          {document.filename && (
            <span className="break-words text-(--color-ink-soft)">
              {' '}
              · {document.filename}
            </span>
          )}
        </p>

        <div>
          <Field
            label={typeExpiry ? 'Vence el *' : 'Vence el'}
            hint={
              typeExpiry
                ? 'Obligatorio: este tipo de documento vence. Vale todo ese día en hora de La Paz; desde el día siguiente no cuenta para pasar de fase.'
                : 'Opcional. Vale todo ese día en hora de La Paz; desde el día siguiente no cuenta para pasar de fase.'
            }
          >
            <DateTimePicker
              mode="date"
              value={expiry}
              onChange={setExpiry}
              placeholder="Sin vencimiento"
            />
          </Field>
          {alreadyExpired && expiresOn && (
            <p className="m-0 mt-1.5 text-[12px] text-(--color-rust-ink)">
              Con esta fecha ya está vencido: se aprueba, pero no cuenta para
              pasar de fase.
            </p>
          )}
        </div>

        {previous && (
          <label className="flex items-start gap-2 rounded-lg border border-(--color-line) bg-(--color-paper-soft) p-2.5 text-[13px]">
            <input
              type="checkbox"
              checked={archive}
              onChange={(e) => setArchive(e.target.checked)}
              className="mt-0.5"
            />
            <span>
              <span className="font-medium">Archivar el anterior</span> (
              {[
                previous.filename,
                previous.expires_on
                  ? `vence el ${formatExpiryDate(previous.expires_on)}`
                  : 'sin vencimiento',
              ]
                .filter(Boolean)
                .join(', ')}
              )
              <span className="mt-0.5 block text-[12px] text-(--color-ink-soft)">
                El requisito pide un solo archivo: con los dos vigentes, la fase
                frena («hay 2, máx. 1»). Se archiva después de aprobar este.
              </span>
            </span>
          </label>
        )}

        <div className="flex justify-end gap-2">
          <button
            type="button"
            className="btn btn-ghost btn-sm"
            onClick={onCancel}
            disabled={busy}
          >
            Cancelar
          </button>
          <button
            type="button"
            className="btn btn-copper btn-sm"
            disabled={busy || (typeExpiry != null && expiresOn == null)}
            onClick={() =>
              onConfirm({
                expiresOn,
                archivePreviousId: previous && archive ? previous.id : null,
              })
            }
          >
            {busy && <Loader2 size={13} className="animate-spin" />}
            Aprobar
          </button>
        </div>
      </div>
    </Modal>
  )
}
