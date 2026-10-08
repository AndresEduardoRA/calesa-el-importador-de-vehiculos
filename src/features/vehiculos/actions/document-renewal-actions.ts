'use server'

import { revalidatePath } from 'next/cache'
import { createClient } from '@/lib/supabase/server'

export type RequestDocumentRenewalResult =
  { ok: true; notified: boolean } | { error: string }

/**
 * «Pedir la renovación» de un documento de un tipo que vence en modo 'request' (paso 5 de «chapería,
 * llegadas y vencimientos», D7): `request_vehicle_document_renewal` le manda el aviso a la persona
 * elegida y deja la nota en el bloc del vehículo, con autor quien pide. Las reglas son de la base
 * (42501 sin `logistics.document.write` o fuera de alcance; 22023 si el destinatario no ve el vehículo
 * o el tipo no es de pedir; 23514 si el texto pasa de 2000). `notified: false` = ya se le había pedido
 * lo mismo en las últimas 24 h: no se duplicó nada.
 *
 * Revalida la ficha logística: la nota aparece en la Bitácora.
 */
export async function requestDocumentRenewal(
  vehicleId: string,
  documentTypeId: string,
  recipientId: string,
  note: string,
): Promise<RequestDocumentRenewalResult> {
  const supabase = await createClient()
  const { data, error } = await supabase.rpc(
    'request_vehicle_document_renewal',
    {
      p_vehicle_id: vehicleId,
      p_document_type_id: documentTypeId,
      p_recipient_id: recipientId,
      ...(note.trim() ? { p_note: note } : {}),
    },
  )
  if (error) {
    return { error: error.message }
  }
  revalidatePath(`/logistica/vehiculo/${vehicleId}`)
  const notified =
    data != null &&
    typeof data === 'object' &&
    !Array.isArray(data) &&
    data['notified'] === true
  return { ok: true, notified }
}
