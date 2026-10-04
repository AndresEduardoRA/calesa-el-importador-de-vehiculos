'use server'

import { createClient } from '@/lib/supabase/server'
import { escapeLikePattern, quoteFilterValue } from '@/lib/search-pattern'
import { unitLabel } from '../lib/unit-label'
import { readOrdinals } from '../queries/china-units'
import type { ChinaUnitSearchPage } from '../types'

const UNIT_SEARCH_PAGE_SIZE = 20

interface UnitSearchRow {
  id: string
  model_label: string
  vin: string | null
  client_name: string
  quote_id: string | null
  current_state:
    { name: string; color: string } | { name: string; color: string }[] | null
  part_projects: { id: string }[] | null
}

/**
 * Busca unidades China para vincular a un proyecto de repuestos (C6, docs/flujos-por-origen.md
 * §3.1): por modelo, VIN o cliente, de a veinte. Por la RLS de quien busca: **sólo las ve quien
 * tiene `china.unit.read`** (o la unidad ya vinculada, con `parts.project.read`); sin la clave
 * vuelve vacío, y la base lo vuelve a exigir al vincular (`trg_part_projects_china_unit`, 42501).
 *
 * El rótulo trae «Unidad 2 de 3» cuando la venta cubre varias (el lugar se lee acotado a las
 * ventas de la página, CLAUDE.md «Acotar una query de seguimiento…»). Una unidad que ya tiene
 * proyecto se ofrece igual con `hasProject`: se ve por qué no se elige.
 */
export async function searchChinaUnits(
  query: string,
  offset = 0,
): Promise<ChinaUnitSearchPage> {
  const clean = query.trim()
  const supabase = await createClient()
  let request = supabase
    .from('china_units')
    .select(
      'id, model_label, vin, client_name, quote_id, current_state:china_unit_states(name, color), part_projects(id)',
    )
    .order('created_at', { ascending: false })
    .order('id')
    .range(offset, offset + UNIT_SEARCH_PAGE_SIZE)

  if (clean) {
    const pattern = quoteFilterValue(`%${escapeLikePattern(clean)}%`)
    request = request.or(
      `model_label.ilike.${pattern},vin.ilike.${pattern},client_name.ilike.${pattern}`,
    )
  }

  const { data, error } = await request.returns<UnitSearchRow[]>()
  if (error) {
    throw new Error(`No se pudieron buscar las unidades: ${error.message}`)
  }
  const rows = (data ?? []).slice(0, UNIT_SEARCH_PAGE_SIZE)
  const ordinals = await readOrdinals(supabase, rows)

  return {
    items: rows.map((row) => {
      const state = Array.isArray(row.current_state)
        ? row.current_state[0]
        : row.current_state
      return {
        id: row.id,
        label: unitLabel(row.model_label, ordinals.get(row.id)),
        vin: row.vin,
        clientName: row.client_name,
        stateName: state?.name ?? null,
        stateColor: state?.color ?? null,
        hasProject: (row.part_projects ?? []).length > 0,
      }
    }),
    hasMore: (data ?? []).length > UNIT_SEARCH_PAGE_SIZE,
  }
}
