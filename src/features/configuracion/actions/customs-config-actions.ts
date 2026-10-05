'use server'

import { revalidatePath } from 'next/cache'
import { createClient } from '@/lib/supabase/server'
import { conflictFlag } from '@/lib/db-conflict'
import {
  denyUnlessCanConfigStates,
  denyUnlessCanWriteCatalog,
} from '@/features/configuracion/queries/state-config-permissions'
import type { FlowSettingsActionResult } from './flow-settings-actions'

/**
 * Lo que el paso de Nacionalización (H8, H13) deja configurar desde `/configuracion/flujos`:
 *
 * - **La ventana de la declaración** (`set_phase_customs_window`): en qué fases de USA se puede
 *   meter o sacar un vehículo de una declaración. Gemela de `setPhaseContainerWindow` (H9): RPC
 *   propia, `PT409` si la fase cambió desde que se leyó, sin cambio real no escribe ni audita.
 * - **«Se usa como»** de los dos catálogos: qué categoría de gasto son los tributos aduaneros
 *   (`set_expense_category_purpose`; decide «Tributos pagados») y con qué tipo de documento
 *   «Registrar pago» archiva el comprobante (`set_document_type_purpose`; no decide nada). Únicos
 *   por propósito, como en Contactos: si otro ya lo tiene, la base rechaza nombrándolo. Desmarcar
 *   la categoría pasa por la permanencia de las claves de aduana (23514 si deja a alguien sin
 *   «Tributos pagados» en una fase que la pide).
 *
 * Acá no hay ninguna regla: el candado de afuera falla rápido y en castellano, y la base decide.
 * Revalida el layout entero: la ventana la lee el buscador de la declaración, y la marca, la
 * hoja de declaraciones y la ficha del vehículo.
 */
function revalidateAll() {
  revalidatePath('/configuracion/flujos')
  revalidatePath('/', 'layout')
}

export async function setPhaseCustomsWindow(
  stateId: string,
  allows: boolean,
  expectedUpdatedAt?: string | null,
): Promise<FlowSettingsActionResult> {
  const denied = await denyUnlessCanConfigStates()
  if (denied) {
    return { error: denied }
  }

  const supabase = await createClient()
  const { error } = await supabase.rpc('set_phase_customs_window', {
    p_state_id: stateId,
    p_allows: allows,
    ...(expectedUpdatedAt ? { p_expected_updated_at: expectedUpdatedAt } : {}),
  })
  if (error) {
    return { error: error.message, ...conflictFlag(error) }
  }

  revalidateAll()
  return { ok: true }
}

export async function setExpenseCategoryPurpose(
  categoryId: string,
  purpose: string | null,
): Promise<FlowSettingsActionResult> {
  const denied = await denyUnlessCanWriteCatalog()
  if (denied) {
    return { error: denied }
  }

  const supabase = await createClient()
  const { error } = await supabase.rpc('set_expense_category_purpose', {
    p_id: categoryId,
    // Vacío = desmarcar: la RPC lo recorta a NULL.
    p_purpose: purpose ?? '',
  })
  if (error) {
    return { error: error.message }
  }

  revalidateAll()
  return { ok: true }
}

export async function setDocumentTypePurpose(
  documentTypeId: string,
  purpose: string | null,
): Promise<FlowSettingsActionResult> {
  const denied = await denyUnlessCanWriteCatalog()
  if (denied) {
    return { error: denied }
  }

  const supabase = await createClient()
  const { error } = await supabase.rpc('set_document_type_purpose', {
    p_id: documentTypeId,
    // Vacío = desmarcar: la RPC lo recorta a NULL.
    p_purpose: purpose ?? '',
  })
  if (error) {
    return { error: error.message }
  }

  revalidateAll()
  return { ok: true }
}
