'use server'

import { revalidatePath } from 'next/cache'
import { createClient } from '@/lib/supabase/server'
import { checkAdminOrOwner } from '@/features/auth/lib/auth'
import { recalculateUsaVehiclePublicPrice } from '@/features/cotizaciones/public-price-actions'
import type { PublishResult } from '@/components/ui/publish-to-web/types'

/**
 * Publicar / despublicar un vehículo de inventario USA en
 * `elimportadordevehiculos.com` (`vehicles.is_public`).
 *
 * **Por qué el gate de rol vive acá y no sólo en la RLS.** La policy
 * `"vehicles: editar"` deja escribir también al asesor que creó el vehículo
 * (`created_by = auth.uid()`), lo cual es correcto para el resto de la ficha y
 * NO lo es para esto: mandar algo a internet no es una edición más. El
 * `checkAdminOrOwner()` es, para esta columna, la regla real — la RLS es más
 * ancha a propósito.
 *
 * El `.select()` + comprobar la fila cubre el otro lado: la policy de lectura
 * es `USING (deleted_at IS NULL)`, así que un `UPDATE` rechazado devuelve cero
 * filas sin error. Sin el chequeo, un rechazo se vería como «Publicado».
 *
 * `is_public` por sí solo no publica nada: `web.vehiculos_usa` exige además
 * que la fase actual tenga `is_public_listing` (y esté activa) y que
 * `web_settings.show_usa` esté prendido. Eso lo explica la pantalla
 * (`usaWebVisibility`), no esta action.
 *
 * El aviso al sitio para que tire su caché lo dispara
 * `notify_web_content_revalidate()` por trigger de sentencia sobre `vehicles`
 * (`20260917110000_web_revalidate_vehiculos.sql`).
 */
export async function setVehiclePublishing(
  id: string,
  patch: { is_public?: boolean },
): Promise<PublishResult> {
  const denied = await checkAdminOrOwner()
  if (denied) {
    return { error: denied }
  }

  if (patch.is_public === undefined) {
    return { ok: true }
  }

  const supabase = await createClient()
  const {
    data: { user },
  } = await supabase.auth.getUser()

  const { data, error } = await supabase
    .from('vehicles')
    .update({
      is_public: patch.is_public,
      updated_by: user?.id ?? null,
      updated_at: new Date().toISOString(),
    })
    .eq('id', id)
    .is('deleted_at', null)
    .select('id')
    .maybeSingle()

  if (error) {
    return { error: error.message }
  }
  if (!data) {
    return {
      error:
        'No se pudo guardar: no tenés permiso para publicar este vehículo, o la ficha ya no existe.',
    }
  }

  await recalculateUsaVehiclePublicPrice(id)
  revalidatePath('/vehiculos')
  revalidatePath(`/vehiculos/usa/${id}`)
  return { ok: true }
}
