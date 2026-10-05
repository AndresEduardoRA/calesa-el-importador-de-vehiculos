/**
 * Lo que una fase pide para ENTRAR, evaluado en el cliente para ANTICIPARLO: la ficha dice «para
 * pasar a Embarcado falta el contenedor» antes de que la persona apriete «Mover». **La autoridad
 * es la base** (`change_china_unit_state` evalúa lo mismo al mover y rechaza con su motivo): esto
 * es el espejo de `_china_unit_field_is_set` y de la rama de espera, para mostrar el camino, no
 * para decidirlo. Si discrepan manda la base, y su motivo se muestra tal cual.
 *
 * Puro: sin I/O ni React.
 */

import { flowFieldLabel } from '@/features/configuracion/lib/flow-fields'
import {
  formatProgress,
  formatRequirementCaption,
  requirementProgress,
} from '@/features/repuestos/lib/item-documents'
import type { PhaseLock } from '@/lib/phase-lock'
import type { ChinaRequirement, UnitTransport, ChinaUnitWait } from '../types'
import type { ChinaDocument } from './unit-documents'

/** Lo que de una unidad decide si un dato está cargado. */
export interface UnitFacts {
  vin: string | null
  transport: UnitTransport
}

/** No vacío y, si es texto, no en blanco: la misma vara que `_china_unit_field_is_set`. */
function filled(value: string | null): boolean {
  return value != null && value.trim() !== ''
}

/**
 * ¿Está cargado el dato `fieldKey` (`unit.*`)? Espejo de `_china_unit_field_is_set`: una clave
 * que no existe da `false`, igual que allá. Una FK cuya fila se borró (la naviera o el puerto) ya
 * vuelve `null` desde la base, y deja el dato sin cargar sola.
 */
export function isUnitFieldSet(fieldKey: string, facts: UnitFacts): boolean {
  const t = facts.transport
  switch (fieldKey) {
    case 'unit.vin':
      return filled(facts.vin)
    case 'unit.carrier':
      return t.carrierId != null
    case 'unit.origin_port':
      return t.originPortId != null
    case 'unit.destination_port':
      return t.destinationPortId != null
    case 'unit.container_number':
      return filled(t.container)
    case 'unit.booking_reference':
      return filled(t.booking)
    case 'unit.departed_at':
      return t.departedAt != null
    case 'unit.eta':
      return t.eta != null
    default:
      return false
  }
}

/** Un renglón de «Qué pide para entrar». */
export interface RequirementCheck {
  id: string
  kind: 'field' | 'wait' | 'document'
  label: string
  /** Si falta, ¿impide entrar? Un requisito «sólo avisa» no bloquea. */
  blocking: boolean
  met: boolean
  /** Una espera pendiente: el texto con los números. Un documento: lo que pide y cuánto hay aprobado. */
  detail: string | null
}

/**
 * Los renglones de lo que pide `stateId` para entrar, en un orden estable (los que bloquean
 * primero, luego por etiqueta). Un dato que ya no está en el catálogo no bloquea (la base
 * tampoco lo evalúa) y no se lista. Un documento se cumple con la MISMA cuenta que usa la base
 * (`requirementProgress`: aprobados, vivos, del tipo y de un formato admitido, entre el mínimo y
 * el tope); `documents` son los archivos vivos de la unidad (la RLS no devuelve los borrados).
 */
export function checkEntering(
  stateId: string,
  requirements: readonly ChinaRequirement[],
  facts: UnitFacts,
  waits: readonly ChinaUnitWait[],
  knownFieldKeys: ReadonlySet<string>,
  documents: readonly ChinaDocument[] = [],
): RequirementCheck[] {
  const out: RequirementCheck[] = []
  for (const req of requirements) {
    if (req.stateId !== stateId) {
      continue
    }
    if (req.kind === 'document' && req.documentTypeId != null) {
      const requirement = {
        stateId: req.stateId,
        documentTypeId: req.documentTypeId,
        documentTypeName: req.documentTypeName ?? '—',
        minFiles: req.minFiles,
        maxFiles: req.maxFiles,
        allowedMimeTypes: req.allowedMimeTypes,
        isBlocking: req.isBlocking,
      }
      const progress = requirementProgress(requirement, documents)
      out.push({
        id: req.id,
        kind: 'document',
        label: requirement.documentTypeName,
        blocking: req.isBlocking,
        met: progress.met,
        detail: `${formatRequirementCaption(requirement)} · ${formatProgress(requirement, progress)}`,
      })
    } else if (req.kind === 'field' && req.fieldKey != null) {
      if (!knownFieldKeys.has(req.fieldKey)) {
        continue
      }
      out.push({
        id: req.id,
        kind: 'field',
        label: flowFieldLabel(req.fieldKey),
        blocking: req.isBlocking,
        met: isUnitFieldSet(req.fieldKey, facts),
        detail: null,
      })
    } else if (req.kind === 'wait') {
      // `china_unit_waits` sólo devuelve la espera que APLICA; sin fila se cumple.
      const wait = waits.find((w) => w.requirementId === req.id)
      out.push({
        id: req.id,
        kind: 'wait',
        label: 'Espera a Repuestos',
        blocking: req.isBlocking,
        met: wait == null || wait.pending === 0,
        detail: wait != null && wait.pending > 0 ? wait.label : null,
      })
    }
  }
  return out.sort(
    (a, b) =>
      Number(b.blocking) - Number(a.blocking) || a.label.localeCompare(b.label),
  )
}

/** Los que faltan Y bloquean: lo que la base rechazaría. */
export function blockingMissing(
  checks: readonly RequirementCheck[],
): RequirementCheck[] {
  return checks.filter((c) => c.blocking && !c.met)
}

/** «Falta: VIN, Contenedor» — o `null` si nada bloquea. */
export function describeMissing(
  checks: readonly RequirementCheck[],
): string | null {
  const missing = blockingMissing(checks)
  if (missing.length === 0) {
    return null
  }
  return `Falta: ${missing.map((m) => (m.detail ? `${m.label} (${m.detail})` : m.label)).join(', ')}`
}

/**
 * H2: los datos que la fase ACTUAL de la unidad pide como bloqueantes y por lo tanto no se pueden
 * vaciar mientras siga en ella. Sale de los mismos requisitos que ya usa la ficha para anticipar
 * el movimiento (`requirements`), no de una copia de la regla: el rechazo lo decide la base
 * (trigger `trg_china_unit_transport_phase_keep_*`) y esto sólo adelanta su aviso junto al campo.
 * `null` si la fase no pide ningún dato bloqueante.
 */
export function unitPhaseLock(
  stateId: string,
  states: readonly { id: string; name: string }[],
  requirements: readonly ChinaRequirement[],
): PhaseLock | null {
  const phase = states.find((s) => s.id === stateId)
  const fieldKeys = requirements.flatMap((r) =>
    r.stateId === stateId && r.kind === 'field' && r.isBlocking && r.fieldKey
      ? [r.fieldKey]
      : [],
  )
  return phase && fieldKeys.length > 0
    ? { phaseName: phase.name, fieldKeys }
    : null
}
