import type {
  DocumentType,
  VehicleState,
  VehicleStateRequirement,
  VehicleStateRequirementKind,
  UserRole,
  VehicleStateTransition,
} from '@/types/database'
import { flowFieldLabel } from './flow-fields'

/** Cuántos nodos por fila dibuja «El camino». Sale del prototipo. */
export const CHAIN_ROW_SIZE = 5

/**
 * Un requisito ya resuelto contra el catálogo de tipos de documento (`kind =
 * 'document'`) o el catálogo de campos (`kind = 'field'`, A6). Los campos del
 * otro tipo quedan en `null` — nunca los dos a la vez, el CHECK de la base lo
 * garantiza.
 */
export interface FlowRequirement {
  id: string
  kind: VehicleStateRequirementKind
  documentTypeId: string | null
  documentTypeName: string | null
  fieldKey: string | null
  fieldLabel: string | null
  isBlocking: boolean
  notes: string | null
  minFiles: number
  maxFiles: number | null
  allowedMimeTypes: string[] | null
}

/** El nombre a mostrar, sin importar el `kind`. */
export function requirementName(r: FlowRequirement): string {
  return r.documentTypeName ?? r.fieldLabel ?? '—'
}

export interface FlowStateVM {
  state: VehicleState
  vehicles: number
  /**
   * Vehículos que la tienen en su historial (`vehicle_state_history`, de
   * cualquiera de los dos lados: `from_state_id` o `to_state_id`) — una de
   * las razones por las que no se puede borrar.
   */
  inHistory: number
  /**
   * Vehículos que la usan como `auction_auto_state_id` (autoclasificación de
   * subasta). Esa FK es `RESTRICT`: borrar la fase con esto en más de cero
   * falla en la base, así que se cuenta para poder explicarlo antes.
   */
  autoAssignCount: number
  requirements: FlowRequirement[]
  blockingCount: number
  /**
   * `allowedRoles` es la lista propia de la transición (`null` = usa la regla
   * de la fase destino) — A7 de docs/repuestos-y-flujos.md §4.2.
   */
  incoming: {
    transitionId: string
    state: VehicleState
    allowedRoles: UserRole[] | null
  }[]
  outgoing: { transitionId: string; state: VehicleState }[]
  /** Promedio real de estadía, de `logistics_state_durations`. */
  avgDays: number | null
  /** Umbral vigente y si lo hereda del default de configuración. */
  staleDays: number
  staleInherited: boolean
  /** `sort_order` empatado con otra fase: la cadena no tiene orden estable. */
  duplicateOrder: boolean
}

export type CheckTone = 'rust' | 'copper' | 'pine'

export interface FlowCheck {
  key: string
  label: string
  tone: CheckTone
}

export interface FlowModel {
  /** Fases por las que pasa el vehículo: activas y no finales, en orden. */
  chain: FlowStateVM[]
  /** Estados finales activos: el vehículo se va de la cadena y no vuelve. */
  exits: FlowStateVM[]
  /** Jubilados (`is_active = false`). Siguen siendo estado real de vehículos. */
  retired: FlowStateVM[]
  byId: Map<string, FlowStateVM>
  checks: FlowCheck[]
  /** Filas de `CHAIN_ROW_SIZE` nodos, como las dibuja el prototipo. */
  chainRows: FlowStateVM[][]
  totalVehiclesInChain: number
}

export interface BuildFlowModelInput {
  states: VehicleState[]
  transitions: VehicleStateTransition[]
  requirements: VehicleStateRequirement[]
  documentTypes: DocumentType[]
  vehicleCounts: Record<string, number>
  historyCounts: Record<string, number>
  autoAssignCounts: Record<string, number>
  durations: { stateId: string; avgDays: number | null }[]
  staleDefaultDays: number
}

/**
 * Arma todo lo que la pantalla dibuja, a partir de las filas crudas. **Puro**:
 * sin I/O, sin React, testeable.
 *
 * El reparto en tres grupos sale de las banderas, no de una lista fija: la
 * cadena es `is_active ∧ ¬is_final`; las salidas son `is_active ∧ is_final`; y
 * los jubilados son `¬is_active`, que se muestran a propósito —siguen siendo
 * estado actual de vehículos históricos y la pantalla es el único lugar donde
 * se los puede ver (§E.1)—. El prototipo dibuja 13 fases y omite la cola
 * comercial; gana el código, que opera sobre los 24 estados reales.
 */
export function buildFlowModel(input: BuildFlowModelInput): FlowModel {
  const {
    states,
    transitions,
    requirements,
    documentTypes,
    vehicleCounts,
    historyCounts,
    autoAssignCounts,
    durations,
    staleDefaultDays,
  } = input

  const docById = new Map(documentTypes.map((d) => [d.id, d]))
  const stateById = new Map(states.map((s) => [s.id, s]))
  const avgByState = new Map(durations.map((d) => [d.stateId, d.avgDays]))

  // `sort_order` no tiene UNIQUE. Un empate deja la cadena sin orden estable y
  // hay que denunciarlo, no esconderlo: se marca cada fase involucrada.
  const orderSeen = new Map<number, number>()
  for (const s of states) {
    orderSeen.set(s.sort_order, (orderSeen.get(s.sort_order) ?? 0) + 1)
  }

  const vms: FlowStateVM[] = states.map((state) => {
    const reqs = requirements
      .filter((r) => r.state_id === state.id)
      .map((r) => ({
        id: r.id,
        kind: r.kind as VehicleStateRequirementKind,
        documentTypeId: r.document_type_id,
        documentTypeName: r.document_type_id
          ? (docById.get(r.document_type_id)?.name ?? '—')
          : null,
        fieldKey: r.field_key,
        fieldLabel: r.field_key ? flowFieldLabel(r.field_key) : null,
        isBlocking: r.is_blocking,
        notes: r.notes,
        minFiles: r.min_files,
        maxFiles: r.max_files,
        allowedMimeTypes: r.allowed_mime_types,
      }))
      .sort(
        (a, b) =>
          Number(b.isBlocking) - Number(a.isBlocking) ||
          requirementName(a).localeCompare(requirementName(b), 'es'),
      )

    const incoming = transitions
      .filter((t) => t.to_state_id === state.id)
      .flatMap((t) => {
        const from = stateById.get(t.from_state_id)
        return from
          ? [
              {
                transitionId: t.id,
                state: from,
                allowedRoles: t.allowed_roles,
              },
            ]
          : []
      })
      .sort((a, b) => a.state.sort_order - b.state.sort_order)

    const outgoing = transitions
      .filter((t) => t.from_state_id === state.id)
      .flatMap((t) => {
        const to = stateById.get(t.to_state_id)
        return to ? [{ transitionId: t.id, state: to }] : []
      })
      .sort((a, b) => a.state.sort_order - b.state.sort_order)

    return {
      state,
      vehicles: vehicleCounts[state.id] ?? 0,
      inHistory: historyCounts[state.id] ?? 0,
      autoAssignCount: autoAssignCounts[state.id] ?? 0,
      requirements: reqs,
      blockingCount: reqs.filter((r) => r.isBlocking).length,
      incoming,
      outgoing,
      avgDays: avgByState.get(state.id) ?? null,
      staleDays: state.stale_after_days ?? staleDefaultDays,
      staleInherited: state.stale_after_days == null,
      duplicateOrder: (orderSeen.get(state.sort_order) ?? 0) > 1,
    }
  })

  const chain = vms.filter((v) => v.state.is_active && !v.state.is_final)
  const exits = vms.filter((v) => v.state.is_active && v.state.is_final)
  const retired = vms.filter((v) => !v.state.is_active)

  const chainRows: FlowStateVM[][] = []
  for (let i = 0; i < chain.length; i += CHAIN_ROW_SIZE) {
    chainRows.push(chain.slice(i, i + CHAIN_ROW_SIZE))
  }

  return {
    chain,
    exits,
    retired,
    byId: new Map(vms.map((v) => [v.state.id, v])),
    checks: buildFlowChecks(chain),
    chainRows,
    totalVehiclesInChain: chain.reduce((acc, v) => acc + v.vehicles, 0),
  }
}

/**
 * La franja «Revisar».
 *
 * **Se cuenta sobre los mismos arrays que pinta la pantalla, nunca a mano.** Es
 * la regla que el propio prototipo deja escrita en su código: «un número que
 * contradice la fila de abajo es peor que no mostrarlo».
 *
 * Tono según `CLAUDE.md`: rojo = alerta, azul = informativo, verde = cerrado
 * bien. No hay ámbar porque no hay clase de badge ámbar en el tema, y el hue
 * suelto como texto no llega a 4.5:1 en oscuro.
 */
export function buildFlowChecks(chain: FlowStateVM[]): FlowCheck[] {
  const checks: FlowCheck[] = []

  const sinSalida = chain.filter((v) => v.outgoing.length === 0)
  if (sinSalida.length > 0) {
    checks.push({
      key: 'sin-salida',
      tone: 'rust',
      label:
        sinSalida.length === 1
          ? `«${sinSalida[0]?.state.name}» no tiene salida`
          : `${sinSalida.length} fases sin salida`,
    })
  } else {
    checks.push({
      key: 'sin-salida',
      tone: 'pine',
      label: 'Ninguna fase quedó sin salida',
    })
  }

  const duplicadas = chain.filter((v) => v.duplicateOrder)
  if (duplicadas.length > 0) {
    checks.push({
      key: 'orden-duplicado',
      tone: 'rust',
      label: `${duplicadas.length} fases comparten número de orden`,
    })
  }

  const inalcanzables = chain.filter(
    (v) => v.incoming.length === 0 && !v.state.is_initial,
  )
  if (inalcanzables.length > 0) {
    checks.push({
      key: 'inalcanzable',
      tone: 'rust',
      label:
        inalcanzables.length === 1
          ? `A «${inalcanzables[0]?.state.name}» no se llega desde ninguna fase`
          : `${inalcanzables.length} fases son inalcanzables`,
    })
  }

  const acumula = [...chain].sort((a, b) => b.vehicles - a.vehicles)[0]
  if (acumula && acumula.vehicles >= 20) {
    checks.push({
      key: 'acumula',
      tone: 'rust',
      label: `${acumula.state.name} acumula ${acumula.vehicles} vehículos`,
    })
  }

  const heredan = chain.filter((v) => v.staleInherited).length
  if (heredan > 0) {
    checks.push({
      key: 'umbral',
      tone: 'copper',
      label:
        heredan === chain.length
          ? `Las ${chain.length} fases usan el umbral por defecto`
          : `${heredan} de ${chain.length} fases usan el umbral por defecto`,
    })
  }

  const sinRequisito = chain.filter((v) => v.requirements.length === 0).length
  if (sinRequisito > 0) {
    checks.push({
      key: 'sin-requisito',
      tone: 'copper',
      label: `${sinRequisito} de ${chain.length} fases no piden ningún documento`,
    })
  }

  const soloAvisan = chain.filter(
    (v) => v.requirements.length > 0 && v.blockingCount === 0,
  ).length
  if (soloAvisan > 0) {
    checks.push({
      key: 'solo-avisan',
      tone: 'copper',
      label: `${soloAvisan} fases piden documentos que no bloquean nada`,
    })
  }

  return checks
}

/** Los tres grupos que `buildFlowModel` reparte, en el mismo orden que los pinta la pantalla. */
export type FlowGroup = 'chain' | 'exits' | 'retired'

/**
 * El orden mostrado de punta a punta: cadena, luego salidas, luego jubilados.
 * Es el mismo criterio que ya usaba `FlowList` armado a mano (`[...chain,
 * ...exits, ...retired]`); vive acá para que `flow-inspector.tsx` pueda
 * calcular con qué fases es "contigua" una fase dada (para el chequeo de
 * color de `flow-color.ts`) sin duplicar el criterio.
 */
export function flowDisplayOrder(model: FlowModel): FlowStateVM[] {
  return [...model.chain, ...model.exits, ...model.retired]
}

/**
 * Aplica un orden local (ids en el orden nuevo) sobre un grupo ya calculado
 * por `buildFlowModel`, para repintar el arrastre antes de que vuelva la
 * confirmación del servidor. `overrideIds` tiene que ser una permutación
 * completa de `vms` — si no lo es (no debería pasar: se arma a partir del
 * mismo grupo que se está reordenando), se ignora en vez de arriesgar perder
 * una fila.
 */
export function applyOrderOverride(
  vms: readonly FlowStateVM[],
  overrideIds: readonly string[],
): FlowStateVM[] {
  if (overrideIds.length !== vms.length) {
    return [...vms]
  }
  const byId = new Map(vms.map((v) => [v.state.id, v]))
  const reordered = overrideIds.flatMap((id) => {
    const vm = byId.get(id)
    return vm ? [vm] : []
  })
  return reordered.length === vms.length ? reordered : [...vms]
}

/** Una razón concreta por la que una fase no se puede borrar de verdad. */
export interface StateDeletionBlocker {
  key: 'initial' | 'vehicles' | 'history' | 'auto-assign'
  label: string
}

/**
 * Las cuatro condiciones que `delete_vehicle_state` exige, en TypeScript, para
 * que el diálogo pueda explicar el motivo con el número concreto ANTES de
 * llamar a la RPC — no para reemplazarla: la RPC reafirma las cuatro igual
 * (es la que de verdad decide, y la que cubre la carrera de "alguien la usó
 * entre el render y el click"), esto es sólo la vista previa.
 *
 * Vacío ⇒ se puede borrar de verdad.
 */
export function stateDeletionBlockers(vm: FlowStateVM): StateDeletionBlocker[] {
  const blockers: StateDeletionBlocker[] = []

  if (vm.state.is_initial) {
    blockers.push({
      key: 'initial',
      label: 'Es la fase inicial: todo vehículo nuevo entra por acá.',
    })
  }
  if (vm.vehicles > 0) {
    blockers.push({
      key: 'vehicles',
      label: `${vm.vehicles} vehículo${vm.vehicles === 1 ? '' : 's'} ${
        vm.vehicles === 1 ? 'está' : 'están'
      } acá ahora.`,
    })
  }
  if (vm.inHistory > 0) {
    blockers.push({
      key: 'history',
      label: `${vm.inHistory} vehículo${vm.inHistory === 1 ? '' : 's'} la ${
        vm.inHistory === 1 ? 'tiene' : 'tienen'
      } en su historial.`,
    })
  }
  if (vm.autoAssignCount > 0) {
    blockers.push({
      key: 'auto-assign',
      label: `${vm.autoAssignCount} vehículo${vm.autoAssignCount === 1 ? '' : 's'} la ${
        vm.autoAssignCount === 1 ? 'usa' : 'usan'
      } para autoclasificación de subasta.`,
    })
  }

  return blockers
}

/** Un tipo de documento con su uso real, para la administración del catálogo. */
export interface DocumentTypeUsage {
  id: string
  name: string
  description: string | null
  isActive: boolean
  sortOrder: number
  /** Fases que lo piden, bloqueante o no. */
  phaseCount: number
  /** De esas, cuántas lo piden como bloqueante — jubilar no las afloja. */
  blockingPhaseCount: number
  /** `vehicle_documents` no borrados que lo usan. */
  documentCount: number
  /** Todas las filas, incluso las ocultas por RLS; cero permite borrar. */
  documentReferenceCount: number
}

/**
 * El mismo predicado que reafirma `delete_document_type`: ningún requisito y
 * ninguna fila documental histórica. `documentCount` no alcanza porque RLS
 * omite borrados suaves y documentos de vehículos en papelera.
 */
export function canDeleteDocumentType(doc: DocumentTypeUsage): boolean {
  return doc.phaseCount === 0 && doc.documentReferenceCount === 0
}

/**
 * El catálogo completo de tipos de documento con su uso real, para
 * `/configuracion/flujos` → administrar catálogo. A diferencia de
 * `FlowStateVM.requirements` (que sólo ve los tipos que la fase SELECCIONADA
 * pide), esto recorre el catálogo entero — es lo que hace visibles los tipos
 * que ninguna fase pide hoy.
 *
 * Jubilar un tipo no afloja nada: `change_vehicle_state()` no mira
 * `document_types.is_active`, sólo `is_blocking` y si hay un
 * `vehicle_documents` aprobado. Por eso `blockingPhaseCount` es la cifra que
 * la pantalla tiene que mostrar ANTES de jubilar — no cambia el
 * comportamiento del motor, pero si nadie la ve, jubilar un tipo que 3 fases
 * piden como bloqueante parece "sin efecto" cuando en realidad esas 3 fases
 * lo van a seguir exigiendo igual.
 */
export function buildDocumentTypeCatalog(
  documentTypes: DocumentType[],
  requirements: VehicleStateRequirement[],
  documentUsageCounts: Record<string, number>,
  documentReferenceCounts: Record<string, number> = documentUsageCounts,
): DocumentTypeUsage[] {
  const phaseCounts = new Map<string, number>()
  const blockingCounts = new Map<string, number>()
  for (const r of requirements) {
    // Un requisito `kind = 'field'` (A5a) no tiene document_type_id: no suma
    // al catálogo de documentos.
    if (r.document_type_id == null) {
      continue
    }
    phaseCounts.set(
      r.document_type_id,
      (phaseCounts.get(r.document_type_id) ?? 0) + 1,
    )
    if (r.is_blocking) {
      blockingCounts.set(
        r.document_type_id,
        (blockingCounts.get(r.document_type_id) ?? 0) + 1,
      )
    }
  }

  return [...documentTypes]
    .sort(
      (a, b) =>
        a.sort_order - b.sort_order || a.name.localeCompare(b.name, 'es'),
    )
    .map((d) => ({
      id: d.id,
      name: d.name,
      description: d.description,
      isActive: d.is_active,
      sortOrder: d.sort_order,
      phaseCount: phaseCounts.get(d.id) ?? 0,
      blockingPhaseCount: blockingCounts.get(d.id) ?? 0,
      documentCount: documentUsageCounts[d.id] ?? 0,
      documentReferenceCount: documentReferenceCounts[d.id] ?? 0,
    }))
}

/** «Bill of Lading · Póliza de transporte (solo avisa)», como la vista Lista. */
export function formatRequirements(reqs: FlowRequirement[]): string {
  if (reqs.length === 0) {
    return 'Nada'
  }
  return reqs
    .map((r) =>
      r.isBlocking ? requirementName(r) : `${requirementName(r)} (solo avisa)`,
    )
    .join(' · ')
}
