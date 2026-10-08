'use client'

import { useEffect, useId, useState } from 'react'
import { Loader2 } from 'lucide-react'
import { Modal } from '@/components/ui/modal'
import { formatExpiryDate } from '@/features/logistica/lib/document-expiry'
import {
  fetchDocumentRenewalRecipients,
  type RenewalRecipient,
} from '@/features/vehiculos/queries/document-renewal.client'

/** Tope de la nota que se escribe acá: el pedido entero (con el documento y la persona) va al bloc,
 *  que admite 2000; la base lo vuelve a medir. */
const NOTE_MAX = 1500

/**
 * «Pedir renovación» de un documento de un tipo que vence en modo «Pedir la renovación» (paso 5 de
 * «chapería, llegadas y vencimientos», D7): se elige UNA persona del equipo que ve la logística del
 * vehículo —por defecto, quien lo registró— y se escribe una nota opcional. Le llega el aviso a la
 * campanita y el pedido queda como nota en la Bitácora del vehículo, con autor quien pide. Sin tareas
 * de agenda ni contactos externos.
 *
 * La lista sale de `vehicle_document_renewal_recipients`, el mismo alcance que la RPC: no ofrece a
 * nadie que la base rechazaría.
 */
export function DocumentRenewalRequestDialog({
  vehicleId,
  documentTypeName,
  expiresOn,
  busy,
  onCancel,
  onConfirm,
}: {
  vehicleId: string
  documentTypeName: string
  /** La fecha que se renueva (la mayor entre los aprobados del tipo), si la hay. */
  expiresOn: string | null
  busy: boolean
  onCancel: () => void
  onConfirm: (choice: {
    recipientId: string
    recipientName: string
    note: string
  }) => void
}) {
  const selectId = useId()
  const noteId = useId()
  const [recipients, setRecipients] = useState<RenewalRecipient[] | null>(null)
  const [loadError, setLoadError] = useState<string | null>(null)
  const [recipientId, setRecipientId] = useState('')
  const [note, setNote] = useState('')

  useEffect(() => {
    let cancelled = false
    void fetchDocumentRenewalRecipients(vehicleId).then((res) => {
      if (cancelled) {
        return
      }
      setRecipients(res.recipients)
      setLoadError(res.error ?? null)
      const creator = res.recipients.find((r) => r.isVehicleCreator)
      setRecipientId(creator?.id ?? '')
    })
    return () => {
      cancelled = true
    }
  }, [vehicleId])

  const recipient = recipients?.find((r) => r.id === recipientId) ?? null

  return (
    <Modal open onClose={onCancel} title="Pedir renovación" size="sm">
      <div className="space-y-4">
        <p className="m-0 text-sm">
          <span className="font-medium">{documentTypeName}</span>
          {expiresOn && (
            <span className="text-(--color-ink-soft)">
              {' '}
              · vence el {formatExpiryDate(expiresOn)}
            </span>
          )}
        </p>

        <div>
          <label htmlFor={selectId} className="label">
            A quién se lo pedís
          </label>
          {recipients == null ? (
            <p className="m-0 flex items-center gap-2 text-sm text-(--color-ink-faint)">
              <Loader2 size={13} className="animate-spin" /> Cargando el equipo…
            </p>
          ) : (
            <select
              id={selectId}
              value={recipientId}
              onChange={(e) => setRecipientId(e.target.value)}
              disabled={busy}
              className="select text-sm"
            >
              <option value="">Elegí a alguien del equipo…</option>
              {recipients.map((r) => (
                <option key={r.id} value={r.id}>
                  {r.fullName}
                  {r.isVehicleCreator ? ' (registró el vehículo)' : ''}
                </option>
              ))}
            </select>
          )}
          <p className="m-0 mt-1 text-[12px] text-(--color-ink-faint)">
            Sólo aparecen quienes ven la logística de este vehículo. Le llega un
            aviso a la campanita, y el pedido queda en la Bitácora.
          </p>
          {loadError && (
            <p className="m-0 mt-1 text-[12.5px] text-(--color-rust-ink)">
              {loadError}
            </p>
          )}
          {recipients != null && recipients.length === 0 && !loadError && (
            <p className="m-0 mt-1 text-[12.5px] text-(--color-rust-ink)">
              No hay nadie más del equipo que vea este vehículo.
            </p>
          )}
        </div>

        <div>
          <label htmlFor={noteId} className="label">
            Nota (opcional)
          </label>
          <textarea
            id={noteId}
            value={note}
            rows={3}
            maxLength={NOTE_MAX}
            placeholder="Ej: llamar a la aseguradora antes del viernes"
            onChange={(e) => setNote(e.target.value)}
            disabled={busy}
            className="textarea"
          />
        </div>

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
            disabled={busy || !recipient}
            onClick={() =>
              recipient &&
              onConfirm({
                recipientId: recipient.id,
                recipientName: recipient.fullName,
                note,
              })
            }
          >
            {busy && <Loader2 size={13} className="animate-spin" />}
            Pedir renovación
          </button>
        </div>
      </div>
    </Modal>
  )
}
