import { createClient } from '@/lib/supabase/client'

/** Una persona a la que se le puede pedir la renovación de un documento del vehículo. */
export interface RenewalRecipient {
  id: string
  fullName: string
  /** Registró el vehículo: la opción por defecto (el destinatario de `notify_vehicle_state_change`). */
  isVehicleCreator: boolean
}

/**
 * A quién se le puede pedir la renovación de un documento de este vehículo (paso 5 de «chapería,
 * llegadas y vencimientos», D7). Sale de `vehicle_document_renewal_recipients`, que aplica EL MISMO
 * alcance que `request_vehicle_document_renewal` (`_document_renewal_recipient_ok`: activa, no
 * bloqueada y con la logística del vehículo a su alcance): la lista no ofrece a nadie que la RPC
 * rechazaría. Sin quien pregunta; quien registró el vehículo, primero. Se pide desde el navegador al
 * abrir el diálogo, como el resto del cajón Documentos.
 */
export async function fetchDocumentRenewalRecipients(
  vehicleId: string,
): Promise<{ recipients: RenewalRecipient[]; error?: string }> {
  const supabase = createClient()
  const { data, error } = await supabase.rpc(
    'vehicle_document_renewal_recipients',
    { p_vehicle_id: vehicleId },
  )
  if (error) {
    return { recipients: [], error: error.message }
  }
  return {
    recipients: (data ?? []).map((r) => ({
      id: r.id,
      fullName: r.full_name,
      isVehicleCreator: r.is_vehicle_creator,
    })),
  }
}
