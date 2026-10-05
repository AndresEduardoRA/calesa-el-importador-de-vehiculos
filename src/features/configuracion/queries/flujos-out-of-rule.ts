import 'server-only'
import type { createClient } from '@/lib/supabase/server'
import { readWithRetry } from '@/lib/supabase/read-retry'
import {
  OUT_OF_RULE_PHASE_LIMIT,
  type OutOfRuleByPhase,
  type OutOfRuleEntity,
} from '@/lib/phase-out-of-rule'
import {
  chinaEntityName,
  outOfRuleHref,
  usaEntityName,
} from '@/features/configuracion/lib/phase-out-of-rule'
import type { FlowKind } from '@/features/configuracion/lib/flow-model'

type SupabaseServerClient = Awaited<ReturnType<typeof createClient>>

interface Row {
  state_id: string
  total: number
  entity: OutOfRuleEntity
}

/** Agrupa las filas por fase: el `total` de cada fila es el de su fase entera (antes del límite). */
function groupByPhase(rows: readonly Row[]): OutOfRuleByPhase {
  const out: Record<string, { total: number; items: OutOfRuleEntity[] }> = {}
  for (const r of rows) {
    const phase = (out[r.state_id] ??= { total: Number(r.total), items: [] })
    phase.items.push(r.entity)
  }
  return out
}

/**
 * Quiénes están «fuera de regla» en cada fase de un flujo (H3, docs/auditoria-coherencia.md), para el
 * inspector de `/configuracion/flujos`: una sola llamada, con `OUT_OF_RULE_PHASE_LIMIT` nombres por fase
 * y el total de la fase entera.
 *
 * **Lo evalúa la base**, con el mismo evaluador que la RPC de cambio de fase, y **sólo devuelve lo que
 * quien mira puede ver** (USA: por vehículo, el alcance de la logística; China: `china.unit.read`;
 * Repuestos: `parts.project.read`). Esto NO es el conteo de entidades de la fase (`vehicleCounts`, que
 * sale de otro lector): no cuenta ni nombra lo que la persona no ve.
 *
 * **Un error lanza**, no cae a «nadie»: un cero porque la lectura falló se leería como «todos cumplen».
 */
export async function getOutOfRuleByPhase(
  supabase: SupabaseServerClient,
  kind: FlowKind,
): Promise<OutOfRuleByPhase> {
  if (kind === 'usa') {
    const rows = await readWithRetry('vehicle_out_of_rule', () =>
      supabase.rpc('vehicle_out_of_rule', { p_limit: OUT_OF_RULE_PHASE_LIMIT }),
    )
    return groupByPhase(
      (rows ?? []).map((r) => ({
        state_id: r.state_id,
        total: r.total,
        entity: {
          id: r.vehicle_id,
          name: usaEntityName(r.vehicle_name, r.lot),
          href: outOfRuleHref.usa(r.vehicle_id),
          fields: r.missing_fields,
          docs: r.missing_docs,
        },
      })),
    )
  }
  if (kind === 'china') {
    const rows = await readWithRetry('china_unit_out_of_rule', () =>
      supabase.rpc('china_unit_out_of_rule', {
        p_limit: OUT_OF_RULE_PHASE_LIMIT,
      }),
    )
    return groupByPhase(
      (rows ?? []).map((r) => ({
        state_id: r.state_id,
        total: r.total,
        entity: {
          id: r.unit_id,
          name: chinaEntityName(r.model_label, r.vin),
          href: outOfRuleHref.china(r.unit_id),
          fields: r.missing_fields,
          docs: r.missing_docs,
        },
      })),
    )
  }
  const rows = await readWithRetry('part_item_out_of_rule', () =>
    supabase.rpc('part_item_out_of_rule', { p_limit: OUT_OF_RULE_PHASE_LIMIT }),
  )
  return groupByPhase(
    (rows ?? []).map((r) => ({
      state_id: r.state_id,
      total: r.total,
      entity: {
        id: r.item_id,
        name: r.description,
        href: outOfRuleHref.parts(r.project_id, r.item_id),
        fields: r.missing_fields,
        docs: r.missing_docs,
      },
    })),
  )
}
