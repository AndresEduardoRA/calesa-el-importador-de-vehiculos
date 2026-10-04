'use server'

import { revalidatePath } from 'next/cache'
import { createClient } from '@/lib/supabase/server'
import { conflictFlag } from '@/lib/db-conflict'
import type { FlowKind } from '@/features/configuracion/lib/flow-model'
import type { FlowTransportOfferInput } from '@/features/configuracion/lib/flow-transport'
import type { FlowSettingsActionResult } from './flow-settings-actions'

/**
 * La oferta de transporte de un flujo (docs/flujos-por-origen.md §5.2): qué
 * puertos de origen, qué puertos de destino y qué navieras ofrecen sus selectores,
 * y con qué flujo comparte la oferta. Se edita desde `/configuracion/flujos` →
 * «Ajustes del flujo» → Transporte.
 *
 * Acá no hay ninguna regla: `set_flow_transport_offer` pide la clave de configurar
 * ESE flujo (`42501`), rechaza un puerto o una naviera que ya no existe (`22023`),
 * rechaza encadenar la oferta compartida (`23514`) y levanta `PT409` si la fila
 * cambió desde que se leyó. Reemplaza la oferta ENTERA en una transacción y su
 * mensaje llega tal cual a la pantalla.
 *
 * Revalida el layout entero: la oferta cambia los selectores de la tarjeta
 * «Transporte» de las fichas de vehículo y del drawer de un repuesto, repartidos
 * entre grupos de ruta.
 */
export async function setFlowTransportOffer(
  flow: FlowKind,
  offer: FlowTransportOfferInput,
  expectedUpdatedAt?: string | null,
): Promise<FlowSettingsActionResult> {
  const supabase = await createClient()
  const { error } = await supabase.rpc('set_flow_transport_offer', {
    p_flow: flow,
    p_origin_port_ids: offer.originPortIds,
    p_destination_port_ids: offer.destinationPortIds,
    p_carrier_ids: offer.carrierIds,
    ...(offer.shareFrom ? { p_share_from: offer.shareFrom } : {}),
    ...(expectedUpdatedAt ? { p_expected_updated_at: expectedUpdatedAt } : {}),
  })
  if (error) {
    return { error: error.message, ...conflictFlag(error) }
  }

  revalidatePath('/configuracion/flujos')
  revalidatePath('/', 'layout')
  return { ok: true }
}
