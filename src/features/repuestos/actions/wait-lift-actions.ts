'use server'

import { createClient } from '@/lib/supabase/server'
import { toWaitLiftLines, type WaitLiftLine } from '../lib/wait-lift'
import { denyUnlessCanEditParts } from '../queries/parts-permissions'

const UUID_RE =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

export type WaitLiftPreviewResult =
  { lines: WaitLiftLine[] } | { error: string }

/**
 * El «¿a quién destraba esto?» de Repuestos (H10, docs/auditoria-coherencia.md): antes de **cerrar un
 * proyecto** (sin `itemId`) o de **pasar a stock un repuesto** (con `itemId`), qué vehículos USA o
 * unidades China en curso dejarían de estar frenados por una espera suya. Una pregunta de sólo lectura:
 * cero líneas = no destraba a nadie y la pantalla actúa como siempre.
 *
 * Lo calcula la base (`part_wait_lift_preview`, el mismo cálculo que la bitácora guarda al actuar); acá no
 * se evalúa nada. El candado de afuera es el de editar repuestos —es una pregunta de quien está por
 * escribir—; el de adentro es el gate de la RPC (`parts.project.read`). La confirmación es de la
 * pantalla: la base no la exige al escribir.
 */
export async function previewPartWaitLift(input: {
  projectId: string
  itemId?: string
}): Promise<WaitLiftPreviewResult> {
  const denied = await denyUnlessCanEditParts()
  if (denied) {
    return { error: denied }
  }
  if (!UUID_RE.test(input.projectId)) {
    return { error: 'El proyecto no es válido. Recargá la página.' }
  }
  if (input.itemId != null && !UUID_RE.test(input.itemId)) {
    return { error: 'El repuesto no es válido. Recargá la página.' }
  }

  const supabase = await createClient()
  const { data, error } = await supabase.rpc('part_wait_lift_preview', {
    p_project_id: input.projectId,
    ...(input.itemId != null ? { p_item_id: input.itemId } : {}),
  })
  if (error) {
    return { error: error.message }
  }
  return { lines: toWaitLiftLines(data ?? []) }
}
