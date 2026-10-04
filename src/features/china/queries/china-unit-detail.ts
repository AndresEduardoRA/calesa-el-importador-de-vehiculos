import 'server-only'

import { createClient } from '@/lib/supabase/server'
import { readWithRetry } from '@/lib/supabase/read-retry'
import { getFlowTransportOptions } from '@/features/configuracion/queries/flow-transport'
import type { FlowTransportOptions } from '@/features/configuracion/lib/flow-transport'
import type { DocumentTypeOption } from '@/features/repuestos/lib/item-documents'
import { buildTransport, oneRow, type TransportRow } from '../lib/unit-model'
import { declaredUnits, unitOrdinals } from '../lib/unit-ordinal'
import type { ChinaDocument } from '../lib/unit-documents'
import {
  getChinaRequirements,
  getChinaStates,
  getChinaTransitions,
} from './china-flow'
import { readNames } from './china-units'
import { getDocumentTypes, getUnitDocuments } from './unit-documents'
import type {
  ChinaHistoryEntry,
  ChinaRequirement,
  ChinaState,
  ChinaTransition,
  ChinaUnitWait,
  UnitOrdinal,
  UnitTransport,
} from '../types'

/** Tope de filas del historial: una unidad no se acerca. */
const MAX_HISTORY = 500

export interface ChinaUnitDetail {
  id: string
  quoteId: string | null
  catalogVehicleId: string | null
  modelLabel: string
  vin: string | null
  leadId: string | null
  clientName: string
  clientPhone: string | null
  notes: string | null
  stateId: string
  createdAt: string
  transport: UnitTransport
  /** «Unidad 2 de 3»; `null` si la unidad ya no tiene cotización. */
  ordinal: UnitOrdinal | null
  history: ChinaHistoryEntry[]
  waits: ChinaUnitWait[]
  states: ChinaState[]
  transitions: ChinaTransition[]
  requirements: ChinaRequirement[]
  /** Los archivos vivos de la unidad (C5; la RLS no devuelve los borrados). */
  documents: ChinaDocument[]
  /** Los tipos de documento ACTIVOS del catálogo de China, para elegir al subir. */
  documentTypes: DocumentTypeOption[]
  /** Lo que ofrece HOY el flujo China en los selectores de transporte; `null` sin `china.unit.write`. */
  transportOffer: FlowTransportOptions | null
}

interface UnitRow {
  id: string
  quote_id: string | null
  catalog_vehicle_id: string | null
  model_label: string
  vin: string | null
  lead_id: string | null
  client_name: string
  client_phone: string | null
  notes: string | null
  current_state_id: string
  created_at: string
  china_unit_transport: TransportRow | TransportRow[] | null
}

/**
 * La ficha de una unidad: sus datos, su transporte **a la vista**, su historial, su lugar entre las
 * de su venta y lo que pide cada fase a la que puede pasar. Todo por la RLS de quien mira
 * (`china.unit.read`); una unidad que no existe o que no se ve es `null` (la página hace `notFound()`).
 *
 * Las esperas a Repuestos vienen de `china_unit_waits` (DEFINER, acotada a esta unidad): hoy ninguna
 * aplica (el vínculo con los proyectos es de C6), así que la lista sale vacía.
 *
 * `canWrite` decide si se pide la oferta de transporte (`flow_transport_options('china')` pide
 * `china.unit.write`): quien sólo lee no tiene selectores que alimentar.
 */
export async function getChinaUnitDetail(
  id: string,
  canWrite: boolean,
): Promise<ChinaUnitDetail | null> {
  const supabase = await createClient()

  const unit = await readWithRetry(
    'china_units (ficha)',
    () =>
      supabase
        .from('china_units')
        .select(
          'id, quote_id, catalog_vehicle_id, model_label, vin, lead_id, client_name, client_phone, notes, current_state_id, created_at, china_unit_transport(carrier_company_id, origin_port_id, destination_port_id, container_number, booking_reference, departed_at, eta, notes)',
        )
        .eq('id', id)
        .maybeSingle<UnitRow>(),
    // «No existe» (o no se ve) es una respuesta, no una falla.
    { tolerate: (e) => e.code === 'PGRST116' || e.code === '22P02' },
  )
  if (!unit) {
    return null
  }

  const [
    states,
    transitions,
    requirements,
    documents,
    documentTypes,
    history,
    waits,
    siblings,
    offer,
  ] = await Promise.all([
    getChinaStates(),
    getChinaTransitions(),
    getChinaRequirements(),
    getUnitDocuments(supabase, id),
    getDocumentTypes(supabase),
    supabase
      .from('china_unit_state_history')
      .select('id, from_state_id, to_state_id, note, changed_at, changed_by')
      .eq('unit_id', id)
      .order('changed_at', { ascending: false })
      .limit(MAX_HISTORY),
    supabase.rpc('china_unit_waits', { p_unit_ids: [id] }),
    readSiblings(supabase, unit.quote_id),
    canWrite ? getFlowTransportOptions('china') : Promise.resolve(null),
  ])
  if (history.error) {
    throw new Error(
      `No se pudo leer el historial de la unidad: ${history.error.message}`,
    )
  }
  if (waits.error) {
    throw new Error(
      `No se pudieron leer las esperas de la unidad: ${waits.error.message}`,
    )
  }

  const authorIds = [
    ...new Set(
      (history.data ?? [])
        .map((h) => h.changed_by)
        .filter((a): a is string => a != null),
    ),
  ]
  const [profiles, names] = await Promise.all([
    authorIds.length > 0
      ? supabase.from('profiles').select('id, full_name').in('id', authorIds)
      : null,
    readNames(supabase, [unit]),
  ])
  const authorName = new Map(
    (profiles?.data ?? []).map((p) => [p.id, p.full_name]),
  )

  return {
    id: unit.id,
    quoteId: unit.quote_id,
    catalogVehicleId: unit.catalog_vehicle_id,
    modelLabel: unit.model_label,
    vin: unit.vin,
    leadId: unit.lead_id,
    clientName: unit.client_name,
    clientPhone: unit.client_phone,
    notes: unit.notes,
    stateId: unit.current_state_id,
    createdAt: unit.created_at,
    transport: buildTransport(oneRow(unit.china_unit_transport), names),
    ordinal: siblings.get(unit.id) ?? null,
    history: (history.data ?? []).map((h) => ({
      id: h.id,
      fromStateId: h.from_state_id,
      toStateId: h.to_state_id,
      note: h.note,
      changedAt: h.changed_at,
      changedByName: h.changed_by
        ? (authorName.get(h.changed_by) ?? null)
        : null,
    })),
    waits: (waits.data ?? []).map((w) => ({
      requirementId: w.requirement_id,
      stateId: w.state_id,
      isBlocking: w.is_blocking,
      pending: w.pending,
      label: w.label,
    })),
    states,
    transitions,
    requirements,
    documents,
    documentTypes,
    transportOffer: offer,
  }
}

/** El lugar de cada unidad de una venta (acotado a ESA venta). */
async function readSiblings(
  supabase: Awaited<ReturnType<typeof createClient>>,
  quoteId: string | null,
) {
  if (quoteId == null) {
    return new Map<string, UnitOrdinal>()
  }
  const [siblings, declared] = await Promise.all([
    supabase
      .from('china_units')
      .select('id, quote_id, created_at')
      .eq('quote_id', quoteId)
      .order('created_at')
      .order('id'),
    supabase
      .from('china_quote_units')
      .select('quote_id, units_count')
      .eq('quote_id', quoteId),
  ])
  if (siblings.error) {
    throw new Error(
      `No se pudieron leer las unidades de la venta: ${siblings.error.message}`,
    )
  }
  if (declared.error) {
    throw new Error(
      `No se pudo leer cuántas unidades cubre la venta: ${declared.error.message}`,
    )
  }
  return unitOrdinals(
    (siblings.data ?? []).map((s) => ({
      id: s.id,
      quoteId: s.quote_id,
      createdAt: s.created_at,
    })),
    new Map(
      (declared.data ?? []).map((d) => [
        d.quote_id,
        declaredUnits(d.units_count),
      ]),
    ),
  )
}
