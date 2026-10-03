'use server'

import { revalidatePath } from 'next/cache'
import { createClient } from '@/lib/supabase/server'
import { conflictFlag } from '@/lib/db-conflict'
import { escapeLikePattern, quoteFilterValue } from '@/lib/search-pattern'
import {
  toMoveParams,
  validateStockMove,
  validateSurplusNote,
  type StockMoveForm,
} from '../lib/stock'
import { LOOSE_SALE_LABEL, projectKindOf } from '../lib/vehicle-display'
import { denyUnlessCanEditParts } from '../queries/parts-permissions'
import type { ItemActionResult, MoveStockResult, ProjectChoice } from '../types'

const UUID_RE =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i
const PROJECT_PAGE = 30

function refresh() {
  revalidatePath('/repuestos')
  revalidatePath('/repuestos/stock')
  revalidatePath('/repuestos/contenedores')
  revalidatePath('/repuestos/proyectos/[id]', 'page')
  revalidatePath('/repuestos/compras')
}

/**
 * Pasa un repuesto a stock (`mark_part_item_surplus`, B8): `surplus_at` y una nota
 * **obligatoria**. Con `parts.project.write` (la RPC lo vuelve a exigir). No toca
 * la fase ni el proyecto: el repuesto sigue en su proyecto, con sus compras, hasta
 * que sale por `moveStockItem`.
 */
export async function markPartItemSurplus(input: {
  itemId: string
  note: string
}): Promise<ItemActionResult> {
  const denied = await denyUnlessCanEditParts()
  if (denied) {
    return { error: denied }
  }
  if (!UUID_RE.test(input.itemId)) {
    return { error: 'El repuesto no es válido. Recargá la página.' }
  }
  const note = validateSurplusNote(input.note)
  if (!note.ok) {
    return { error: note.error }
  }

  const supabase = await createClient()
  const { error } = await supabase.rpc('mark_part_item_surplus', {
    p_item_id: input.itemId,
    p_note: note.note,
  })
  if (error) {
    return { error: error.message }
  }
  refresh()
  return { ok: true }
}

/**
 * Saca un repuesto del stock **moviéndolo a otro proyecto**
 * (`move_part_item_to_project`): reasignarlo a un proyecto existente, o venderlo
 * suelto —a una venta suelta que ya existe, o a una nueva con su cliente— con el
 * precio y la moneda de la venta. Las compras ligadas al repuesto viajan con él.
 *
 * `expectedProjectId` es el proyecto en el que la persona vio el repuesto (el
 * bloqueo optimista): si otra persona ya lo movió, la base da `PT409` y vuelve
 * `conflict: true`, que se reconoce por el código y no por el texto.
 *
 * Con `parts.project.write`, **no** con `parts.item.advance`: la fase no se toca.
 * `purchasesMoved` sólo viene con `parts.cost.read` (la base no cuenta compras a
 * quien no puede verlas).
 */
export async function moveStockItem(input: {
  itemId: string
  expectedProjectId: string
  form: StockMoveForm
}): Promise<MoveStockResult> {
  const denied = await denyUnlessCanEditParts()
  if (denied) {
    return { error: denied }
  }
  if (
    !UUID_RE.test(input.itemId) ||
    !UUID_RE.test(input.expectedProjectId) ||
    (input.form.targetProjectId != null &&
      !UUID_RE.test(input.form.targetProjectId))
  ) {
    return { error: 'La selección no es válida. Recargá la página.' }
  }
  const problem = validateStockMove(input.form)
  if (problem) {
    return { error: problem }
  }

  const supabase = await createClient()
  const { data, error } = await supabase.rpc('move_part_item_to_project', {
    p_item_id: input.itemId,
    p_expected_project_id: input.expectedProjectId,
    ...toMoveParams(input.form),
  })
  if (error) {
    return { error: error.message, ...conflictFlag(error) }
  }

  const result = (data ?? {}) as {
    project_id?: string
    created_project?: boolean
    purchases_moved?: number | null
  }
  refresh()
  return {
    ok: true,
    ...(result.project_id ? { projectId: result.project_id } : {}),
    createdProject: result.created_project === true,
    purchasesMoved: result.purchases_moved ?? null,
  }
}

/**
 * Busca proyectos abiertos a los que se puede mandar un sobrante (el selector del
 * modal de `/repuestos/stock`). Por la RLS de quien busca (`parts.project.read`);
 * un proyecto cerrado no recibe repuestos, así que no se ofrece. `kind` separa los
 * proyectos de un vehículo de las ventas sueltas; `excludeId` saca el proyecto de
 * origen (volver a él es otro botón).
 */
export async function searchPartProjects(
  query: string,
  offset: number,
  kind: 'vehicle' | 'loose_sale',
  excludeId: string | null,
): Promise<{ projects: ProjectChoice[]; hasMore: boolean }> {
  const supabase = await createClient()
  let q = supabase
    .from('part_projects')
    .select('id, kind, vehicle_label, client_name')
    .eq('kind', kind)
    .is('closed_at', null)
    .order('created_at', { ascending: false })
    .order('id')
    .range(offset, offset + PROJECT_PAGE - 1)
  if (excludeId && UUID_RE.test(excludeId)) {
    q = q.neq('id', excludeId)
  }
  const term = query.trim().slice(0, 100)
  if (term) {
    const pattern = quoteFilterValue(`%${escapeLikePattern(term)}%`)
    q = q.or(
      [
        `vehicle_label.ilike.${pattern}`,
        `client_name.ilike.${pattern}`,
        `vin.ilike.${pattern}`,
      ].join(','),
    )
  }
  const { data, error } = await q
  if (error) {
    return { projects: [], hasMore: false }
  }
  const projects: ProjectChoice[] = (data ?? []).map((p) => {
    const k = projectKindOf(p.kind)
    return {
      id: p.id,
      kind: k,
      label: k === 'loose_sale' ? LOOSE_SALE_LABEL : p.vehicle_label,
      clientName: p.client_name,
    }
  })
  return { projects, hasMore: projects.length === PROJECT_PAGE }
}
