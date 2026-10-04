import 'server-only'
import { createClient } from '@/lib/supabase/server'
import { readWithRetry } from '@/lib/supabase/read-retry'
import type { FlowKind } from '@/features/configuracion/lib/flow-model'
import {
  EMPTY_TRANSPORT_LISTS,
  NO_SHARES,
  isFlowKind,
  type FlowShares,
  type FlowTransportLists,
  type FlowTransportOptions,
  type OfferOption,
} from '@/features/configuracion/lib/flow-transport'

/**
 * Lo que ofrecen HOY los selectores de transporte de un flujo
 * (`flow_transport_options`, docs/flujos-por-origen.md §5.2): puertos de origen,
 * puertos de destino y navieras, ya filtrados por la oferta —propia o la del flujo
 * con el que comparte—, sin los puertos no disponibles ni las empresas privadas.
 *
 * Es de **quien edita el transporte de ese flujo**: la RPC pide
 * `logistics.transport.write` (USA) o `parts.project.write` (Repuestos), así que el
 * llamador sólo la pide con ese permiso. Quien sólo lee no tiene selectores que
 * alimentar: los nombres de lo guardado salen de otra lectura.
 *
 * **Un error lanza**, no cae a una lista vacía: un selector sin puertos porque la
 * lectura falló se leería como «este flujo no ofrece ninguno».
 */
export async function getFlowTransportOptions(
  flow: FlowKind,
): Promise<FlowTransportOptions> {
  const supabase = await createClient()
  const data = await readWithRetry(`flow_transport_options(${flow})`, () =>
    supabase.rpc('flow_transport_options', { p_flow: flow }),
  )
  return data as unknown as FlowTransportOptions
}

/** Un puerto de la lista de candidatos del modal: lo que hace falta para agruparlo por país. */
export interface OfferPort {
  id: string
  name: string
  country: string | null
  is_available: boolean
}

export interface FlowTransportData {
  /** Con qué flujo comparte la oferta cada uno (`null` = usa la propia). */
  shares: FlowShares
  /** Las listas PROPIAS de cada flujo (vacía = sin restricción). */
  lists: Record<FlowKind, FlowTransportLists>
  /** Todos los puertos, para elegir entre ellos (también los no disponibles). */
  ports: OfferPort[]
  /** Las navieras entre las que se elige: las compartidas de la categoría marcada. */
  carrierCandidates: OfferOption[]
  hasMarkedCategory: boolean
}

/**
 * Todo lo que el bloque «Transporte» de «Ajustes del flujo» necesita: la oferta de
 * cada flujo, con quién comparte cada uno, los puertos y las navieras candidatas.
 *
 * Los puertos y las dos tablas de la oferta son de lectura abierta; las empresas
 * no (admin y dueño por RLS), así que las candidatas salen de
 * `flow_transport_carrier_candidates`, que pide la clave de configurar el flujo o
 * ser dueño o admin: la misma gente que ve la pestaña. Cada lectura va por
 * `readWithRetry`: con un `?? []` un error se pintaría como «no ofrece ninguno».
 */
export async function getFlowTransportData(
  flow: FlowKind,
): Promise<FlowTransportData> {
  const supabase = await createClient()

  const [settings, offerPorts, offerCarriers, ports, candidates] =
    await Promise.all([
      readWithRetry('flow_settings (oferta)', () =>
        supabase.from('flow_settings').select('flow_key, transport_offer_from'),
      ),
      readWithRetry('flow_transport_ports', () =>
        supabase.from('flow_transport_ports').select('flow_key, port_id, role'),
      ),
      readWithRetry('flow_transport_carriers', () =>
        supabase.from('flow_transport_carriers').select('flow_key, company_id'),
      ),
      readWithRetry('ports (oferta)', () =>
        supabase
          .from('ports')
          .select('id, name, country, is_available')
          .order('name'),
      ),
      readWithRetry(`flow_transport_carrier_candidates(${flow})`, () =>
        supabase.rpc('flow_transport_carrier_candidates', { p_flow: flow }),
      ),
    ])

  const lists: Record<FlowKind, FlowTransportLists> = {
    usa: structuredClone(EMPTY_TRANSPORT_LISTS),
    china: structuredClone(EMPTY_TRANSPORT_LISTS),
    parts: structuredClone(EMPTY_TRANSPORT_LISTS),
  }
  for (const row of offerPorts ?? []) {
    if (!isFlowKind(row.flow_key)) {
      continue
    }
    if (row.role === 'origin') {
      lists[row.flow_key].originPortIds.push(row.port_id)
    } else if (row.role === 'destination') {
      lists[row.flow_key].destinationPortIds.push(row.port_id)
    }
  }
  for (const row of offerCarriers ?? []) {
    if (isFlowKind(row.flow_key)) {
      lists[row.flow_key].carrierIds.push(row.company_id)
    }
  }

  const shares: FlowShares = { ...NO_SHARES }
  for (const row of settings ?? []) {
    if (isFlowKind(row.flow_key) && isFlowKind(row.transport_offer_from)) {
      shares[row.flow_key] = row.transport_offer_from
    }
  }

  const candidatePayload = candidates as unknown as {
    options?: OfferOption[]
    hasMarkedCategory?: boolean
  } | null

  return {
    shares,
    lists,
    ports: ports ?? [],
    carrierCandidates: candidatePayload?.options ?? [],
    hasMarkedCategory: candidatePayload?.hasMarkedCategory ?? true,
  }
}
