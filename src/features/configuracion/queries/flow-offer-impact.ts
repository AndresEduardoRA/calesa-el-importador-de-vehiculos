import 'server-only'
import { createClient } from '@/lib/supabase/server'
import { readWithRetry } from '@/lib/supabase/read-retry'
import type { FlowKind } from '@/features/configuracion/lib/flow-model'
import {
  NO_SHARES,
  flowsThatOffer,
  isFlowKind,
  type FlowShares,
} from '@/features/configuracion/lib/flow-transport'

/**
 * Los flujos en cuya oferta de transporte aparece un puerto o una naviera
 * (docs/flujos-por-origen.md §5.2): los que lo tienen en su lista propia y los que
 * comparten la oferta con alguno de ellos. Alimenta el «se ofrece en N flujos» del
 * mensaje de impacto al borrar un puerto o la ficha de una empresa.
 *
 * Las dos tablas de la oferta y `flow_settings` son de lectura abierta a
 * `authenticated`, así que la cuenta no depende de quién borre. Un error lanza:
 * un aviso que falta porque la lectura falló se leería como «no se ofrece en
 * ninguno».
 */
export async function getOfferingFlows(
  target: { port: string } | { company: string },
): Promise<FlowKind[]> {
  const supabase = await createClient()

  const [rows, settings] = await Promise.all([
    'port' in target
      ? readWithRetry('flow_transport_ports (impacto)', () =>
          supabase
            .from('flow_transport_ports')
            .select('flow_key')
            .eq('port_id', target.port),
        )
      : readWithRetry('flow_transport_carriers (impacto)', () =>
          supabase
            .from('flow_transport_carriers')
            .select('flow_key')
            .eq('company_id', target.company),
        ),
    readWithRetry('flow_settings (impacto)', () =>
      supabase.from('flow_settings').select('flow_key, transport_offer_from'),
    ),
  ])

  const direct = (rows ?? []).map((r) => r.flow_key).filter(isFlowKind)
  const shares: FlowShares = { ...NO_SHARES }
  for (const row of settings ?? []) {
    if (isFlowKind(row.flow_key) && isFlowKind(row.transport_offer_from)) {
      shares[row.flow_key] = row.transport_offer_from
    }
  }
  return flowsThatOffer(direct, shares)
}
