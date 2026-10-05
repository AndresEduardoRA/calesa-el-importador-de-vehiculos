import type {
  PermissionKey,
  VehicleState,
  VehicleStateTransition,
} from '@/types/database'
import {
  passesRoleGate,
  type StateRoleGrants,
} from '@/features/vehiculos/lib/state-targets'
import { joinNames } from './flow-role-rules'
import type { FlowKind } from './flow-model'

/**
 * «Qué puede y qué no» un rol en cada flujo (docs/flujos-por-origen.md §6.4):
 * el bloque «Flujos» de `/configuracion/roles`. **Describe, no decide**: lo que
 * manda es la base (`change_vehicle_state()`, `change_part_item_state()`, las
 * políticas). Si esto se equivocara se pierde la explicación, no el candado; por
 * eso cada regla se calcula con la misma función pura que ya espeja su RPC
 * (`passesRoleGate` para USA) y está testeada contra la matriz de
 * `state_transition` de la baseline (`role-flows.baseline.test.ts`).
 *
 * «Siempre» en USA sale de ser dueño o admin (por rol) o de tener la clave
 * `logistics.state.transition.any` (R2, §6.2): «Siempre (por la clave)». China y
 * Repuestos no tienen esa exención: mover pide la clave de avanzar y, si la fase
 * tiene lista de roles, además estar en ella (también dueño y admin).
 *
 * Una función pura, sin I/O ni React: la usa un componente de cliente.
 */

/** Los flujos que el bloque describe, en el orden en que se ofrecen (§1.3). */
export const ROLE_FLOWS = [
  'usa',
  'china',
  'parts',
] as const satisfies readonly FlowKind[]

export type RoleFlowKind = (typeof ROLE_FLOWS)[number]

const FLOW_LABEL: Record<RoleFlowKind, string> = {
  usa: 'USA',
  china: 'China',
  parts: 'Repuestos',
}

/**
 * Las claves de la tabla «Logística» del bloque (H11 de la auditoría de
 * coherencia, la sección se abre por clave). Una sola vez, para que no deriven
 * del gate del layout de `(logistica)`, del menú (`visibleLogisticsNav`) ni de
 * la base.
 */
export const LOGISTICS_KEYS = {
  section: 'logistics.section.read',
  readAll: 'logistics.read.all',
  transport: 'logistics.transport.write',
  customs: 'logistics.customs.write',
} as const satisfies Record<string, PermissionKey>

/** Las pantallas que abre `logistics.section.read`, en el orden del menú. */
export const LOGISTICS_SECTION_SCREENS = [
  'Bandeja del día',
  'La cadena',
  '¿Dónde está?',
  'Embarques',
  'Declaraciones',
  'Archivos',
] as const

/** Las claves de cada columna del bloque. Una sola vez, para que no deriven. */
export const FLOW_KEYS = {
  usa: {
    readAll: 'logistics.read.all',
    configure: 'logistics.state_config.write',
    moveAny: 'logistics.state.transition.any',
  },
  china: {
    read: 'china.unit.read',
    configure: 'flows.china.write',
    advance: 'china.unit.advance',
  },
  parts: {
    read: 'parts.project.read',
    configure: 'flows.parts.write',
    advance: 'parts.item.advance',
  },
} as const satisfies Record<string, Record<string, PermissionKey>>

// ── Entrada ───────────────────────────────────────────────────────────────────

/** Una fase de USA, con lo que el gate de rol mira. */
export type RoleFlowsUsaPhase = Pick<
  VehicleState,
  'id' | 'name' | 'allowed_roles' | 'is_active' | 'is_initial' | 'sort_order'
>

export type RoleFlowsUsaTransition = Pick<
  VehicleStateTransition,
  'id' | 'from_state_id' | 'to_state_id' | 'allowed_roles'
>

/** Una fase de un flujo con lista de roles por fase (Repuestos y China). */
export interface RoleFlowsListPhase {
  id: string
  name: string
  isActive: boolean
  sortOrder: number
}

export type RoleFlowsPartPhase = RoleFlowsListPhase
export type RoleFlowsChinaPhase = RoleFlowsListPhase

/**
 * Lo que se lee de la base para describir los roles de los tres flujos. Las
 * concesiones de las tablas puente van **por id de rol** (`roles.id`), tal como
 * salen de la tabla: `passesRoleGate` sólo compara cadenas.
 */
export interface RoleFlowsData {
  usa: {
    phases: RoleFlowsUsaPhase[]
    transitions: RoleFlowsUsaTransition[]
    /** `state_id` → ids de rol concedidos en la fase. */
    stateGrants: Readonly<Record<string, readonly string[]>>
    /** `transition_id` → ids de rol concedidos en la transición. */
    transitionGrants: Readonly<Record<string, readonly string[]>>
  }
  china: {
    phases: RoleFlowsChinaPhase[]
    /** `state_id` → ids de rol concedidos en la fase (`china_unit_state_allowed_roles`). */
    stateGrants: Readonly<Record<string, readonly string[]>>
  }
  parts: {
    phases: RoleFlowsPartPhase[]
    /** `state_id` → ids de rol concedidos en la fase. */
    stateGrants: Readonly<Record<string, readonly string[]>>
  }
}

export interface RoleFlowsRole {
  id: string
  /** `roles.key`: para un rol de sistema es también el valor de `profiles.role`. */
  key: string
  name: string
  isSystem: boolean
  permissionKeys: readonly string[]
}

export interface DescribeRoleInFlowsInput {
  role: RoleFlowsRole
  data: RoleFlowsData
  /** `roles.id` → nombre visible, para decir «restringida a Encargado de repuestos». */
  roleNames: Readonly<Record<string, string>>
  /** `permissions.key` → nombre del catálogo. */
  permissionNames: Readonly<Record<string, string>>
}

// ── Salida ────────────────────────────────────────────────────────────────────

/** De dónde sale lo que una celda dice. */
export type FlowSource =
  | { kind: 'key'; key: PermissionKey; name: string }
  | { kind: 'role'; text: string }
  | { kind: 'grants'; text: string }
  | { kind: 'none' }

export interface FlowCell {
  /** `true` = el rol puede (aunque sea sólo lo propio); `false` = no. */
  granted: boolean
  label: string
  source: FlowSource
}

export interface PhaseVerdict {
  id: string
  name: string
  reachable: boolean
  reason: string
}

export interface FlowEntryVerdict {
  /** Id de la transición, o `null` para la entrada inicial (vehículo sin fase). */
  transitionId: string | null
  /** Nombre de la fase de origen, o «Entrada inicial». */
  label: string
  passes: boolean
}

export interface UsaPhaseVerdict extends PhaseVerdict {
  /** Una por forma de entrar a la fase; es lo que se contrasta con la matriz. */
  entries: FlowEntryVerdict[]
}

export interface MoveCell extends FlowCell {
  /** Cuántas fases activas alcanza el rol, de cuántas hay. */
  reached: number
  total: number
  /** Vacío cuando falta la clave: no hay nada que detallar fase por fase. */
  phases: PhaseVerdict[]
}

export interface RoleFlowRow {
  flow: RoleFlowKind
  label: string
  view: FlowCell
  configure: FlowCell
  move: MoveCell
}

/** Una fila de la tabla «Logística»: qué ve en la sección y qué puede editar. */
export interface RoleLogisticsRow {
  key: 'section' | 'transport' | 'shipments' | 'customs'
  label: string
  /** Los títulos de las dos columnas: «Entra»/«Alcance» en la fila de la
   *  sección, «Ve»/«Edita» en las demás. */
  titles: readonly [string, string]
  /** En la sección: si entra (o si ve esto) y con qué alcance. */
  view: FlowCell
  /** Qué puede editar, y desde dónde. */
  write: FlowCell
}

export interface RoleFlowsDescription {
  rows: RoleFlowRow[]
  /** La sección Logística y lo que el rol hace en ella, por clave. */
  logistics: RoleLogisticsRow[]
  /** Lo que sigue decidido por rol y no por clave, dicho donde importa. */
  notes: string[]
  /**
   * Un rol aditivo suma a lo que la persona ya tenga por su rol de sistema: lo
   * que dice el bloque es sólo lo que aporta este rol.
   */
  additive: boolean
}

// ── Implementación ────────────────────────────────────────────────────────────

const SYSTEM_BASE_ROLES: readonly string[] = ['owner', 'admin', 'advisor']

/** `''` no coincide con ningún valor del enum `allowed_roles`: «sin rol de sistema». */
const NO_BASE_ROLE = ''

const BASE_ROLE_NAME: Record<string, string> = {
  owner: 'dueño',
  admin: 'admin',
  advisor: 'asesor',
}

function keyCell(
  key: PermissionKey,
  names: Readonly<Record<string, string>>,
  has: ReadonlySet<string>,
  labels: { on: string; off: string },
): FlowCell {
  const granted = has.has(key)
  return {
    granted,
    label: granted ? labels.on : labels.off,
    source: { kind: 'key', key, name: names[key] ?? key },
  }
}

function sameSet(a: readonly string[], b: readonly string[]): boolean {
  return a.length === b.length && a.every((x) => b.includes(x))
}

/** `{owner, admin}`: la lista de las reglas sembradas, que no incluye a nadie más. */
function isOwnerAdminList(list: readonly string[]): boolean {
  return sameSet(list, ['owner', 'admin'])
}

function describeUsaMove(input: DescribeRoleInFlowsInput): Pick<
  MoveCell,
  'phases' | 'reached' | 'total'
> & {
  label: string
  granted: boolean
  source: FlowSource
} {
  const { role, data, permissionNames } = input
  const usa = data.usa
  const baseRole =
    SYSTEM_BASE_ROLES.includes(role.key) && role.isSystem
      ? role.key
      : NO_BASE_ROLE
  // Dueño y admin: la exención por `get_my_role()`. R2 (docs/flujos-por-origen.md
  // §6.2) suma la clave `logistics.state.transition.any`: quien la tiene tampoco
  // pasa por las listas. Si además es dueño o admin, manda el rol: es lo que
  // sigue valiendo si un día se le quita la clave.
  const exempt = baseRole === 'owner' || baseRole === 'admin'
  const moveAnyKey = FLOW_KEYS.usa.moveAny
  const byKey = !exempt && role.permissionKeys.includes(moveAnyKey)
  const moveAnyName = permissionNames[moveAnyKey] ?? moveAnyKey
  const grants: StateRoleGrants = {
    byState: new Map(Object.entries(usa.stateGrants)),
    byTransition: new Map(Object.entries(usa.transitionGrants)),
  }
  const subject = {
    baseRole,
    roleKeys: [role.id],
    canTransitionAny: role.permissionKeys.includes(moveAnyKey),
  }

  const activePhases = usa.phases
    .filter((p) => p.is_active)
    .sort((a, b) => a.sort_order - b.sort_order || a.name.localeCompare(b.name))
  const phaseName = new Map(usa.phases.map((p) => [p.id, p.name]))

  const phases: UsaPhaseVerdict[] = activePhases.map((phase) => {
    const entries: FlowEntryVerdict[] = []
    const incoming = usa.transitions.filter((t) => t.to_state_id === phase.id)
    if (phase.is_initial) {
      entries.push({
        transitionId: null,
        label: 'Entrada inicial',
        passes: passesRoleGate(subject, phase, null, grants),
      })
    }
    for (const t of incoming) {
      entries.push({
        transitionId: t.id,
        label: phaseName.get(t.from_state_id) ?? '?',
        passes: passesRoleGate(subject, phase, t, grants),
      })
    }
    const reachable = entries.some((e) => e.passes)
    return {
      id: phase.id,
      name: phase.name,
      reachable,
      entries,
      reason: usaPhaseReason({
        phase,
        incoming,
        entries,
        reachable,
        exempt,
        byKey,
        moveAnyName,
        baseRole,
        roleName: role.name,
      }),
    }
  })

  const reached = phases.filter((p) => p.reachable).length
  const total = phases.length

  if (exempt) {
    return {
      granted: true,
      label: 'Siempre',
      source: { kind: 'role', text: `Por ser ${BASE_ROLE_NAME[baseRole]}` },
      phases,
      reached,
      total,
    }
  }
  if (byKey) {
    return {
      granted: true,
      label: 'Siempre (por la clave)',
      source: { kind: 'key', key: moveAnyKey, name: moveAnyName },
      phases,
      reached,
      total,
    }
  }
  const base = {
    source: {
      kind: 'grants',
      text:
        baseRole === 'advisor'
          ? 'Por la regla de cada fase y de cada transición (el asesor figura en el enum)'
          : 'Por las concesiones de cada fase y de cada transición',
    } as FlowSource,
    phases,
    reached,
    total,
  }
  if (reached === 0) {
    return {
      ...base,
      granted: false,
      label: 'Ninguna',
      source: { kind: 'none' },
    }
  }
  return {
    ...base,
    granted: true,
    label:
      reached === total
        ? `Todas las fases (${total})`
        : `Hasta ${reached} de ${total} fases`,
  }
}

function usaPhaseReason({
  phase,
  incoming,
  entries,
  reachable,
  exempt,
  byKey,
  moveAnyName,
  baseRole,
  roleName,
}: {
  phase: RoleFlowsUsaPhase
  incoming: RoleFlowsUsaTransition[]
  entries: FlowEntryVerdict[]
  reachable: boolean
  exempt: boolean
  byKey: boolean
  moveAnyName: string
  baseRole: string
  roleName: string
}): string {
  if (entries.length === 0) {
    return 'Ninguna transición llega a esta fase'
  }
  const passing = entries.filter((e) => e.passes)
  if (reachable) {
    if (exempt) {
      return `Por ser ${BASE_ROLE_NAME[baseRole]}`
    }
    if (byKey) {
      return `Por la clave «${moveAnyName}»`
    }
    // La primera entrada que pasa explica el porqué; el resto suma la cuenta.
    const first = passing[0]
    const t = incoming.find((i) => i.id === first?.transitionId) ?? null
    const own = t?.allowed_roles ?? null
    const list: readonly string[] = own ?? phase.allowed_roles
    const how = list.includes(baseRole)
      ? `la regla ${own != null ? 'de la transición' : 'de la fase'} incluye al ${BASE_ROLE_NAME[baseRole]}`
      : `«${roleName}» está concedido ${own != null ? 'en la transición' : 'en la fase'}`
    return entries.length > 1
      ? `${capitalize(how)} (${passing.length} de ${entries.length} entradas)`
      : capitalize(how)
  }
  // Rechazada: si todas las entradas se rechazan por el mismo motivo, se dice;
  // si no, una frase general.
  const reasons = new Set(
    entries.map((e) => {
      const t = incoming.find((i) => i.id === e.transitionId) ?? null
      const own = t?.allowed_roles ?? null
      const list: readonly string[] = own ?? phase.allowed_roles
      const scope =
        own != null ? 'la lista de la transición' : 'la lista de la fase'
      return isOwnerAdminList(list)
        ? `${capitalize(scope)} es sólo dueño y admin`
        : `${capitalize(scope)} no incluye a este rol ni se le concedió`
    }),
  )
  return reasons.size === 1
    ? ([...reasons][0] as string)
    : `Ninguna de sus ${entries.length} entradas lo deja pasar`
}

function capitalize(text: string): string {
  return text.charAt(0).toUpperCase() + text.slice(1)
}

/**
 * «Mover» en un flujo con lista de roles por fase, sin exención por rol:
 * Repuestos (`part_state_allowed_roles`, `change_part_item_state()`) y China
 * (`china_unit_state_allowed_roles`, gemela suya). Sin la clave de avanzar no
 * hay nada que detallar; con ella, una fase sin lista la mueve cualquiera y una
 * con lista pide además estar en ella —dueño y admin incluidos—.
 */
function describeListedMove(
  input: DescribeRoleInFlowsInput,
  has: ReadonlySet<string>,
  flow: {
    key: PermissionKey
    phases: RoleFlowsListPhase[]
    grants: Readonly<Record<string, readonly string[]>>
  },
): MoveCell {
  const { role, roleNames, permissionNames } = input
  const { key } = flow
  const source: FlowSource = {
    kind: 'key',
    key,
    name: permissionNames[key] ?? key,
  }

  if (!has.has(key)) {
    return {
      granted: false,
      label: 'Falta la clave',
      source,
      reached: 0,
      total: 0,
      phases: [],
    }
  }

  const active = flow.phases
    .filter((p) => p.isActive)
    .sort((a, b) => a.sortOrder - b.sortOrder || a.name.localeCompare(b.name))

  const phases: PhaseVerdict[] = active.map((p) => {
    const list = flow.grants[p.id] ?? []
    if (list.length === 0) {
      return {
        id: p.id,
        name: p.name,
        reachable: true,
        reason: 'Sin lista: la mueve cualquiera que tenga la clave',
      }
    }
    if (list.includes(role.id)) {
      return {
        id: p.id,
        name: p.name,
        reachable: true,
        reason: `«${role.name}» está en la lista de la fase`,
      }
    }
    const names = list
      .map((id) => roleNames[id])
      .filter((n): n is string => n != null)
      .sort((a, b) => a.localeCompare(b, 'es'))
    return {
      id: p.id,
      name: p.name,
      reachable: false,
      reason: `Restringida a ${joinNames(names)}`,
    }
  })

  const reached = phases.filter((p) => p.reachable).length
  const total = phases.length
  const restricted = total - reached
  const label =
    reached === 0
      ? 'Ninguna'
      : restricted === 0
        ? 'Todas las fases'
        : `${reached} de ${total} (${restricted} restringida${restricted === 1 ? '' : 's'} a otros roles)`
  return { granted: reached > 0, label, source, reached, total, phases }
}

function describePartsMove(
  input: DescribeRoleInFlowsInput,
  has: ReadonlySet<string>,
): MoveCell {
  const { parts } = input.data
  return describeListedMove(input, has, {
    key: FLOW_KEYS.parts.advance,
    phases: parts.phases,
    grants: parts.stateGrants,
  })
}

/** Gemela de `describePartsMove`: `china.unit.advance` y `china_unit_state_allowed_roles`. */
function describeChinaMove(
  input: DescribeRoleInFlowsInput,
  has: ReadonlySet<string>,
): MoveCell {
  const { china } = input.data
  return describeListedMove(input, has, {
    key: FLOW_KEYS.china.advance,
    phases: china.phases,
    grants: china.stateGrants,
  })
}

export function describeRoleInFlows(
  input: DescribeRoleInFlowsInput,
): RoleFlowsDescription {
  const { role, permissionNames } = input
  const has: ReadonlySet<string> = new Set(role.permissionKeys)
  const additive = !role.isSystem

  const usaMove = describeUsaMove(input)
  const usaView = keyCell(FLOW_KEYS.usa.readAll, permissionNames, has, {
    on: 'De todos',
    off: 'Sólo los suyos',
  })

  const rows: RoleFlowRow[] = [
    {
      flow: 'usa',
      label: FLOW_LABEL.usa,
      // La fase de cada vehículo la ve cualquiera, sin clave; la clave decide
      // si además se ve la logística (documentos, transporte, gastos) de todos.
      view: { ...usaView, granted: true },
      configure: keyCell(FLOW_KEYS.usa.configure, permissionNames, has, {
        on: 'Sí',
        off: 'No',
      }),
      move: usaMove,
    },
    {
      flow: 'china',
      label: FLOW_LABEL.china,
      view: keyCell(FLOW_KEYS.china.read, permissionNames, has, {
        on: 'Sí',
        off: 'No',
      }),
      configure: keyCell(FLOW_KEYS.china.configure, permissionNames, has, {
        on: 'Sí',
        off: 'No',
      }),
      move: describeChinaMove(input, has),
    },
    {
      flow: 'parts',
      label: FLOW_LABEL.parts,
      view: keyCell(FLOW_KEYS.parts.read, permissionNames, has, {
        on: 'Sí',
        off: 'No',
      }),
      configure: keyCell(FLOW_KEYS.parts.configure, permissionNames, has, {
        on: 'Sí',
        off: 'No',
      }),
      move: describePartsMove(input, has),
    },
  ]

  const logistics = describeRoleInLogistics(has, permissionNames)
  const opensLogistics = has.has(LOGISTICS_KEYS.section)
  const notes = [
    opensLogistics
      ? 'La sección Logística se abre por la clave «Entrar a la sección Logística». Este rol entra.'
      : 'La sección Logística se abre por la clave «Entrar a la sección Logística». Este rol no entra.',
  ]

  return { rows, logistics, notes, additive }
}

/**
 * La tabla «Logística» (H11): espeja el gate del layout de `(logistica)`
 * (`logistics.section.read`), el ítem Medición (`logistics.read.all`), el
 * alcance de las lecturas (`can_access_vehicle_logistics`: los propios, o
 * todos con `read.all`) y las políticas de escritura de `vehicle_transport` y
 * de las declaraciones (la clave Y el vehículo al alcance; editar una DUI,
 * todos sus vehículos). Lo mide `e2e/logistica-por-clave.spec.ts` contra la
 * pantalla y F43 de `pnpm verify:leaks` contra la base.
 */
function describeRoleInLogistics(
  has: ReadonlySet<string>,
  names: Readonly<Record<string, string>>,
): RoleLogisticsRow[] {
  const enters = has.has(LOGISTICS_KEYS.section)
  const readsAll = has.has(LOGISTICS_KEYS.readAll)
  const scope = readsAll ? 'de todos los vehículos' : 'de sus vehículos'
  const sectionSource: FlowSource = {
    kind: 'key',
    key: LOGISTICS_KEYS.section,
    name: names[LOGISTICS_KEYS.section] ?? LOGISTICS_KEYS.section,
  }
  const noSection: FlowCell = {
    granted: false,
    label: 'No: falta la clave de la sección',
    source: sectionSource,
  }
  const inSection = (what: string): FlowCell =>
    enters
      ? { granted: true, label: `${what}, ${scope}`, source: sectionSource }
      : noSection

  const screens = [
    ...LOGISTICS_SECTION_SCREENS,
    ...(readsAll ? ['Medición'] : []),
  ]

  const writeCell = (
    key: PermissionKey,
    on: string,
    onWithoutSection: string,
  ): FlowCell => {
    const granted = has.has(key)
    return {
      granted,
      label: !granted ? 'No' : enters ? on : onWithoutSection,
      source: { kind: 'key', key, name: names[key] ?? key },
    }
  }

  return [
    {
      key: 'section',
      label: 'Sección',
      titles: ['Entra', 'Alcance'],
      view: enters
        ? {
            granted: true,
            label: `Entra: ${joinNames(screens)}`,
            source: sectionSource,
          }
        : { granted: false, label: 'No entra', source: sectionSource },
      write: keyCell(LOGISTICS_KEYS.readAll, names, has, {
        on: 'Todos los vehículos (y Medición)',
        off: 'Sólo sus vehículos',
      }),
    },
    {
      key: 'transport',
      titles: ['Ve', 'Edita'],
      label: 'Transporte',
      view: inSection('Ve el transporte'),
      write: writeCell(
        LOGISTICS_KEYS.transport,
        `Edita el transporte ${scope}`,
        `Edita el transporte ${scope}, sólo desde la ficha del vehículo`,
      ),
    },
    {
      key: 'shipments',
      titles: ['Ve', 'Edita'],
      label: 'Embarques',
      view: inSection('Ve los embarques'),
      write: writeCell(
        LOGISTICS_KEYS.transport,
        'Crea embarques, suma o saca vehículos y edita el transporte del grupo (si ve todos sus vehículos)',
        'No: sin la clave de la sección no hay pantalla de embarques',
      ),
    },
    {
      key: 'customs',
      titles: ['Ve', 'Edita'],
      label: 'Declaraciones',
      view: inSection('Ve las declaraciones'),
      write: writeCell(
        LOGISTICS_KEYS.customs,
        'Crea declaraciones, suma o saca sus vehículos y edita las que ampara enteras; recibe el aviso de tributos',
        'No: sin la clave de la sección no hay pantalla de declaraciones',
      ),
    },
  ]
}
