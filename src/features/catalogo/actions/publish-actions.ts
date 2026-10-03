'use server'

import { revalidatePath } from 'next/cache'
import { createClient } from '@/lib/supabase/server'
import {
  recalculateChinaVehiclePublicPrice,
  recalculateOfficeVehiclePublicPrice,
} from '@/features/cotizaciones/public-price-actions'
import type { PublishResult } from '@/components/ui/publish-to-web/types'

/**
 * Publicar / despublicar una ficha de China o de Oficina en
 * `elimportadordevehiculos.com`.
 *
 * **Quién puede: la clave `vehicles.showcase.write`, no el rol.** Antes el gate
 * era `checkAdminOrOwner()` y las políticas de `catalog_vehicles` /
 * `office_vehicles` son `FOR ALL` de admin/owner. Ahora la escritura va por la
 * RPC `set_vehicle_showcase`, que valida la clave real de la persona y escribe
 * **sólo** las columnas de vitrina: no se abrió ningún UPDATE sobre la fila
 * entera, así que quien publica no gana editar la compra China, el FOB ni la
 * ficha técnica (eso sigue siendo `canManage`).
 *
 * **Acciones angostas, no un campo más del editor.** `updateVehicle`
 * (China) y `updateOfficeVehicle` (Oficina) mandan la ficha entera: meter
 * `is_public` ahí haría que corregir el kilometraje republicara —o
 * despublicara— el vehículo de rebote, con un formulario que se abrió minutos
 * antes. El precedente del repo para esto es `updateOfficeVehiclePrice`: una
 * action por concern, acotada a sus columnas.
 *
 * **El error de la RPC se muestra tal cual.** «No tenés permiso…», «El
 * vehículo está en la papelera: restauralo…» y «la ficha ya no existe» salen de
 * la base con su texto: antes un `UPDATE` rechazado por RLS devolvía cero filas
 * sin error y esta action tenía que adivinar el motivo.
 *
 * El aviso al sitio para que tire su caché no sale de acá: lo dispara
 * `notify_web_content_revalidate()` por trigger de sentencia sobre las dos
 * tablas (`20260917110000_web_revalidate_vehiculos.sql`). Así también cubre
 * las escrituras que no pasan por esta pantalla.
 */

const CATALOGO_PATH = '/vehiculos'

export interface CatalogPublishPatch {
  is_public?: boolean
  public_highlight?: boolean
  public_price_usd?: number | null
  public_price_note?: string | null
}

/** `office_vehicles` no tiene `public_price_usd`: su precio público es
 *  `price_usd`, que ya edita el editor de precio de la ficha. */
export interface OfficePublishPatch {
  is_public?: boolean
  public_highlight?: boolean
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

export async function setCatalogVehiclePublishing(
  id: string,
  patch: CatalogPublishPatch,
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
    p_origin: 'china',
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

  await recalculateChinaVehiclePublicPrice(id)
  revalidatePath(CATALOGO_PATH)
  revalidatePath(`/vehiculos/china/${id}`)
  return { ok: true }
}

export async function setOfficeVehiclePublishing(
  id: string,
  patch: OfficePublishPatch,
): Promise<PublishResult> {
  const supabase = await createClient()

  const { error } = await supabase.rpc('set_vehicle_showcase', {
    p_origin: 'office',
    p_id: id,
    p_patch: {
      ...(patch.is_public !== undefined ? { is_public: patch.is_public } : {}),
      ...(patch.public_highlight !== undefined
        ? { public_highlight: patch.public_highlight }
        : {}),
    },
  })
  if (error) {
    return { error: error.message }
  }

  await recalculateOfficeVehiclePublicPrice(id)
  revalidatePath(CATALOGO_PATH)
  revalidatePath(`/vehiculos/oficina/${id}`)
  return { ok: true }
}
