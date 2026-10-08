'use server'

import { revalidatePath } from 'next/cache'
import { createClient } from '@/lib/supabase/server'
import { conflictFlag } from '@/lib/db-conflict'
import { denyUnlessCanWriteCatalog } from '@/features/configuracion/queries/state-config-permissions'
import type { FlowSettingsActionResult } from './flow-settings-actions'

/**
 * Qué tipo de documento vence (paso 5 de «chapería, llegadas y vencimientos»; docs/DECISIONES.md
 * 2026-10-08): `set_document_type_expiry`. `mode` `null` = no vence (y entonces sin días).
 * `expectedUpdatedAt` es el `updated_at` del tipo que la pantalla leyó: si otro lo cambió en otra
 * pestaña, la base responde PT409 y se marca `conflict` para ofrecer «Recargar». La base decide todo
 * lo demás (42501, 22023, 23514); el candado de afuera sólo falla rápido y en castellano.
 *
 * Revalida el layout entero: el modo del tipo lo leen el cajón Documentos (fecha obligatoria, «Vence
 * en N d», «Renovar» / «Pedir renovación») y la tarjeta del requisito.
 */
export async function setDocumentTypeExpiry(
  documentTypeId: string,
  mode: 'renew' | 'request' | null,
  validityDays: number | null,
  warnDays: number | null,
  expectedUpdatedAt: string,
): Promise<FlowSettingsActionResult> {
  const denied = await denyUnlessCanWriteCatalog()
  if (denied) {
    return { error: denied }
  }

  const supabase = await createClient()
  const { error } = await supabase.rpc('set_document_type_expiry', {
    p_id: documentTypeId,
    // Vacío = no vence: la RPC lo recorta a NULL.
    p_mode: mode ?? '',
    ...(mode && validityDays != null ? { p_validity_days: validityDays } : {}),
    ...(mode && warnDays != null ? { p_warn_days: warnDays } : {}),
    p_expected_updated_at: expectedUpdatedAt,
  })
  if (error) {
    return { error: error.message, ...conflictFlag(error) }
  }

  revalidatePath('/configuracion/flujos')
  revalidatePath('/', 'layout')
  return { ok: true }
}
