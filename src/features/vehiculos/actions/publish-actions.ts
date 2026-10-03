'use server'

import { revalidatePath } from 'next/cache'
import { createClient } from '@/lib/supabase/server'
import { recalculateUsaVehiclePublicPrice } from '@/features/cotizaciones/public-price-actions'
import type { PublishResult } from '@/components/ui/publish-to-web/types'

/**
 * Publicar / despublicar un vehículo de inventario USA en
 * `elimportadordevehiculos.com`, y editar su precio público (`vehicles`).
 *
 * **Quién puede: la clave `vehicles.showcase.write`, no el rol.** Antes el gate
 * era `checkAdminOrOwner()` y la RLS de `"vehicles: editar"` sólo dejaba escribir
 * al asesor que creó el vehículo. Ahora la escritura va por la RPC
 * `set_vehicle_showcase`, que valida la clave real de la persona (la perspectiva
 * es simulación de UI y no entra) y escribe **sólo** las cuatro columnas de
 * vitrina: la política de UPDATE de la fila entera no se abrió.
 *
 * Esta action no repite el chequeo de la clave: la RPC es el único punto de
 * enforcement y su mensaje («No tenés permiso…», «El vehículo está en la
 * papelera…») llega tal cual a la pantalla. Un vehículo en la papelera no se
 * publica aunque alguien tenga la ficha abierta en otra pestaña.
 *
 * `is_public` por sí solo no publica nada: `web.vehiculos_usa` exige además
 * que la fase actual tenga `is_public_listing` (y esté activa) y que
 * `web_settings.show_usa` esté prendido. Eso lo explica la pantalla
 * (`usaWebVisibility`), no esta action — y ninguno de los dos es de esta
 * action tocarlo.
 *
 * `public_price_usd` es el override de la BASE del precio público (no del
 * resultado): calcado de `setCatalogVehiclePublishing` (China), el criterio de
 * convivencia con el recálculo automático vive en `usaBase()`
 * (`public-price-actions.ts`), no acá. El recálculo que sigue a la escritura
 * también funciona para quien no creó el vehículo (ver `writePublicPrice`).
 *
 * El aviso al sitio para que tire su caché lo dispara
 * `notify_web_content_revalidate()` por trigger de sentencia sobre `vehicles`
 * (`20260917110000_web_revalidate_vehiculos.sql`).
 */
export interface VehiclePublishPatch {
  is_public?: boolean
  public_highlight?: boolean
  public_price_usd?: number | null
  public_price_note?: string | null
}

function invalidPublicPrice(usd: number | null | undefined): string | null {
  if (usd == null) {
    return null
  }
  if (!Number.isFinite(usd) || usd < 0) {
    return 'El precio público tiene que ser un número no negativo.'
  }
  return null
}

export async function setVehiclePublishing(
  id: string,
  patch: VehiclePublishPatch,
): Promise<PublishResult> {
  const invalid = invalidPublicPrice(patch.public_price_usd)
  if (invalid) {
    return { error: invalid }
  }

  const supabase = await createClient()

  // La condición es `!== undefined`, no la verdad del valor: `is_public:
  // false` y `public_price_usd: null` son escrituras reales (despublicar,
  // borrar el override) y tienen que viajar. La RPC trata una clave presente
  // con `null` como escritura y una ausente como «no tocar».
  const { error } = await supabase.rpc('set_vehicle_showcase', {
    p_origin: 'usa',
    p_id: id,
    p_patch: {
      ...(patch.is_public !== undefined ? { is_public: patch.is_public } : {}),
      ...(patch.public_highlight !== undefined
        ? { public_highlight: patch.public_highlight }
        : {}),
      ...(patch.public_price_usd !== undefined
        ? { public_price_usd: patch.public_price_usd }
        : {}),
      ...(patch.public_price_note !== undefined
        ? { public_price_note: patch.public_price_note }
        : {}),
    },
  })
  if (error) {
    return { error: error.message }
  }

  await recalculateUsaVehiclePublicPrice(id)
  revalidatePath('/vehiculos')
  revalidatePath(`/vehiculos/usa/${id}`)
  return { ok: true }
}
