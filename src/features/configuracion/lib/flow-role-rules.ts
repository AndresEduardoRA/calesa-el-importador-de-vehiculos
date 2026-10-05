import type { UserRole, VehicleState } from '@/types/database'
import type { FlowStateVM } from './flow-model'

/**
 * La regla de roles de una entrada a una fase, tal como la lee
 * `change_vehicle_state()` (A7, docs/repuestos-y-flujos.md §4.2) — **la
 * pantalla no la reimplementa, la muestra**: esto es el espejo de lectura de
 * `passesRoleGate()` (`vehiculos/lib/state-targets.ts`), expresado sin sujeto
 * para poder describir la regla en vez de evaluarla.
 *
 *  · Dueño y admin siempre pueden (exención por `get_my_role()`). Una lista
 *    `{owner}` no excluye al admin, y `{}` no es «cualquiera»: es «nadie más».
 *  · Si la transición tiene lista propia (`allowed_roles` no `NULL`) manda
 *    ella y sus roles adicionales; si no, mandan los de la fase destino.
 *  · La fase manda también en la entrada inicial (vehículo sin fase): ahí no
 *    hay transición.
 */

export const BASE_ROLE_LABEL: Record<UserRole, string> = {
  owner: 'Dueño',
  admin: 'Admin',
  advisor: 'Asesor',
}

/** Un rol del catálogo, con lo que el inspector necesita para ofrecerlo. */
export interface FlowRoleOption {
  id: string
  key: string
  name: string
  isSystem: boolean
  /**
   * Dominancia (§4.5 del diseño RBAC): `permisos(rol) ⊆ permisos(yo)`, con los
   * permisos REALES. Es lo que exigen las dos RPC para dar o quitar el rol; la
   * base la aplica igual si esto miente.
   */
  isDominated: boolean
  /** Nombres de los permisos del rol que quien mira no tiene. Vacío si lo domina. */
  missingPermissions: string[]
}

/** Las concesiones de las dos tablas puente, por id de rol. */
export interface FlowRoleGrants {
  roles: FlowRoleOption[]
  /** `state_id` → ids de rol concedidos en la fase. */
  byState: Record<string, string[]>
  /** `transition_id` → ids de rol concedidos en la transición. */
  byTransition: Record<string, string[]>
  /**
   * Sólo en repuestos (§4.3): una entrada por persona activa que TIENE la clave
   * `parts.item.advance`, con los ids de todos sus roles. Es lo que permite
   * decir «nadie puede mover hasta acá» cuando una fase queda restringida a
   * roles que ninguna de esas personas tiene. Ausente en vehículos, donde dueño
   * y admin pueden siempre y la pregunta no tiene sentido.
   */
  advanceHolders?: readonly (readonly string[])[]
  /**
   * Sólo en vehículos (H8): qué roles ven TODA la logística (`logistics.read.all`) y cuáles
   * mueven a cualquier fase (`logistics.state.transition.any`), de sistema por su `key` y
   * adicionales por id. Lo lee el aviso de «Revisar» de las claves de aduana: quien mueve hacia
   * una fase que pide «Tiene DUI» o «Tributos pagados» sin ver la logística del vehículo queda
   * frenado siempre. Ausente = no se avisa.
   */
  logisticsAccess?: {
    readAll: { system: readonly UserRole[]; roleIds: readonly string[] }
    transitionAny: { system: readonly UserRole[]; roleIds: readonly string[] }
  }
}

export const NO_FLOW_ROLE_GRANTS: FlowRoleGrants = {
  roles: [],
  byState: {},
  byTransition: {},
}

/** Lo que el editor edita: asesor sí/no más los roles adicionales. */
export interface RoleRuleDraft {
  advisor: boolean
  roleIds: string[]
}

export interface EntryRule {
  /** Quién manda: la lista propia de la transición o la de la fase. */
  source: 'own' | 'phase'
  /** La lista del enum que manda (`allowed_roles`), tal cual está guardada. */
  baseRoles: UserRole[]
  advisor: boolean
  /** Roles adicionales concedidos DONDE MANDA la regla. */
  roleIds: string[]
}

export interface PhaseEntry {
  key: string
  /** «Entrada inicial» o el nombre de la fase de origen. */
  label: string
  /** `null` para la entrada inicial (no hay transición). */
  transitionId: string | null
  rule: EntryRule
}

export function hasAdvisor(list: readonly UserRole[]): boolean {
  return list.includes('advisor')
}

export function withAdvisor(
  list: readonly UserRole[],
  on: boolean,
): UserRole[] {
  const rest = list.filter((r) => r !== 'advisor')
  return on ? [...rest, 'advisor'] : rest
}

export function sameIds(a: readonly string[], b: readonly string[]): boolean {
  return a.length === b.length && a.every((id) => b.includes(id))
}

/** La regla de la fase: la que manda en sus transiciones sin lista propia y en la entrada inicial. */
export function phaseRule(
  state: Pick<VehicleState, 'id' | 'allowed_roles'>,
  grants: FlowRoleGrants,
): EntryRule {
  return {
    source: 'phase',
    baseRoles: state.allowed_roles,
    advisor: hasAdvisor(state.allowed_roles),
    roleIds: grants.byState[state.id] ?? [],
  }
}

/** La regla efectiva de UNA transición de entrada, con la precedencia de la base. */
export function transitionRule(
  state: Pick<VehicleState, 'id' | 'allowed_roles'>,
  incoming: FlowStateVM['incoming'][number],
  grants: FlowRoleGrants,
): EntryRule {
  if (incoming.allowedRoles == null) {
    return phaseRule(state, grants)
  }
  return {
    source: 'own',
    baseRoles: incoming.allowedRoles,
    advisor: hasAdvisor(incoming.allowedRoles),
    roleIds: grants.byTransition[incoming.transitionId] ?? [],
  }
}

/**
 * Todas las formas de entrar a la fase y la regla de cada una. La entrada
 * inicial sólo existe si la fase es inicial — `change_vehicle_state()` la usa
 * cuando el vehículo todavía no tiene fase.
 */
export function phaseEntries(
  vm: FlowStateVM,
  grants: FlowRoleGrants,
): PhaseEntry[] {
  const entries: PhaseEntry[] = vm.incoming.map((i) => ({
    key: i.transitionId,
    label: i.state.name,
    transitionId: i.transitionId,
    rule: transitionRule(vm.state, i, grants),
  }))
  if (vm.state.is_initial) {
    entries.unshift({
      key: 'initial',
      label: 'Entrada inicial (vehículo sin fase)',
      transitionId: null,
      rule: phaseRule(vm.state, grants),
    })
  }
  return entries
}

/** Sólo dueño y admin llegan por esta regla. */
export function isOwnerAdminOnly(rule: Pick<EntryRule, 'advisor' | 'roleIds'>) {
  return !rule.advisor && rule.roleIds.length === 0
}

/** Cuántas entradas siguen la regla de la fase y cuántas tienen lista propia. */
export function phaseGovernance(entries: readonly PhaseEntry[]): {
  followers: PhaseEntry[]
  own: PhaseEntry[]
} {
  return {
    followers: entries.filter((e) => e.rule.source === 'phase'),
    own: entries.filter((e) => e.rule.source === 'own'),
  }
}

function roleNames(ids: readonly string[], roles: readonly FlowRoleOption[]) {
  return ids
    .map((id) => roles.find((r) => r.id === id)?.name)
    .filter((n): n is string => n != null)
}

/** «Rol A y Rol B» / «Rol A, Rol B y Rol C». */
export function joinNames(names: readonly string[]): string {
  if (names.length <= 1) {
    return names[0] ?? ''
  }
  return `${names.slice(0, -1).join(', ')} y ${names[names.length - 1]}`
}

/** Nombres de los roles adicionales de una regla, ordenados. */
export function extraRoleNames(
  rule: Pick<EntryRule, 'roleIds'>,
  roles: readonly FlowRoleOption[],
): string[] {
  return roleNames(rule.roleIds, roles).sort((a, b) => a.localeCompare(b, 'es'))
}

/**
 * Lo que cambiaría en las entradas a la fase si la regla `scope` pasara a ser
 * `draft`. Devuelve los avisos de «sólo dueño y admin» — los que la pantalla
 * muestra ANTES de guardar. Sólo cuenta lo que **cambia**: una entrada que ya
 * era sólo de dueño y admin y sigue siéndolo no es noticia.
 */
export type RoleRuleScope =
  { kind: 'transition'; transitionId: string } | { kind: 'phase' }

export function ownerAdminOnlyWarnings({
  vm,
  grants,
  scope,
  draft,
}: {
  vm: FlowStateVM
  grants: FlowRoleGrants
  scope: RoleRuleScope
  draft: RoleRuleDraft
}): string[] {
  const before = phaseEntries(vm, grants)
  const after = before.map((e): PhaseEntry => {
    const affected =
      scope.kind === 'transition'
        ? e.transitionId === scope.transitionId
        : e.rule.source === 'phase'
    return affected
      ? {
          ...e,
          rule: {
            ...e.rule,
            // Una transición editada pasa a tener lista propia.
            source: scope.kind === 'transition' ? 'own' : e.rule.source,
            advisor: draft.advisor,
            roleIds: draft.roleIds,
          },
        }
      : e
  })

  const warnings: string[] = []
  const name = vm.state.name

  const turned = after.filter((e, i) => {
    const was = before[i]
    return (
      was != null && !isOwnerAdminOnly(was.rule) && isOwnerAdminOnly(e.rule)
    )
  })
  if (scope.kind === 'transition') {
    const t = turned[0]
    if (t) {
      warnings.push(
        t.transitionId == null
          ? ''
          : `Con este cambio, sólo dueño y admin van a poder mover un vehículo de «${t.label}» a «${name}»: ningún asesor ni rol adicional.`,
      )
    }
  } else if (turned.length > 0) {
    const labels = turned.map((e) => `«${e.label}»`)
    warnings.push(
      `Con este cambio, sólo dueño y admin van a poder llegar a «${name}» ${
        turned.length === 1 && turned[0]?.transitionId == null
          ? 'por la entrada inicial'
          : `desde ${joinNames(labels)}`
      }: ningún asesor ni rol adicional.`,
    )
  }

  const wasClosed =
    before.length > 0 && before.every((e) => isOwnerAdminOnly(e.rule))
  const nowClosed =
    after.length > 0 && after.every((e) => isOwnerAdminOnly(e.rule))
  if (nowClosed && !wasClosed) {
    warnings.push(
      `«${name}» queda cerrada: por ninguna de sus ${after.length === 1 ? 'entrada' : `${after.length} entradas`} puede llegar alguien que no sea dueño o admin.`,
    )
  }

  return warnings.filter((w) => w !== '')
}

/**
 * Qué cambia al volver una transición a «usar la regla de la fase»: se lee
 * antes de confirmar. `lines` va pensado para un único párrafo.
 */
export function revertImpact({
  vm,
  incoming,
  grants,
}: {
  vm: FlowStateVM
  incoming: FlowStateVM['incoming'][number]
  grants: FlowRoleGrants
}): { advisorBefore: boolean; advisorAfter: boolean; lines: string[] } {
  const now = transitionRule(vm.state, incoming, grants)
  const next = phaseRule(vm.state, grants)
  const edge = `«${incoming.state.name}» → «${vm.state.name}»`
  const lines: string[] = []

  if (now.advisor === next.advisor) {
    lines.push(
      next.advisor
        ? `Los asesores siguen pudiendo mover un vehículo de ${edge}.`
        : `Los asesores siguen sin poder mover un vehículo de ${edge}.`,
    )
  } else {
    lines.push(
      next.advisor
        ? `Los asesores pasan a poder mover un vehículo de ${edge} (hoy no pueden).`
        : `Los asesores dejan de poder mover un vehículo de ${edge} (hoy pueden).`,
    )
  }

  const roles = grants.roles
  const lose = roleNames(
    now.roleIds.filter((id) => !next.roleIds.includes(id)),
    roles,
  )
  const gain = roleNames(
    next.roleIds.filter((id) => !now.roleIds.includes(id)),
    roles,
  )
  if (lose.length > 0) {
    lines.push(
      `${joinNames(lose.map((n) => `«${n}»`))} deja${lose.length === 1 ? '' : 'n'} de poder moverlo.`,
    )
  }
  if (gain.length > 0) {
    lines.push(
      `${joinNames(gain.map((n) => `«${n}»`))} pasa${gain.length === 1 ? '' : 'n'} a poder moverlo, por la regla de la fase.`,
    )
  }
  if (isOwnerAdminOnly(next)) {
    lines.push('Con la regla de la fase sólo van a poder dueño y admin.')
  }

  return { advisorBefore: now.advisor, advisorAfter: next.advisor, lines }
}

// ── Historial ────────────────────────────────────────────────────────────────

interface RuleAuditSide {
  allowed_roles?: unknown
  extra_roles?: unknown
}

function roleList(v: unknown): string[] | null {
  return Array.isArray(v) ? v.map(String) : null
}

function quoted(names: readonly string[]): string {
  return joinNames(names.map((n) => `«${n}»`))
}

/**
 * Frases legibles para una fila de auditoría de la regla de roles, con el rol
 * y la transición/fase por nombre (el jsonb los guarda, no hay joins):
 *
 *  · `transition_updated` — `set_vehicle_transition_roles()`: lista propia,
 *    asesor y roles adicionales de «A → B».
 *  · `state_updated` con `extra_roles` — `set_vehicle_state_allowed_roles()`:
 *    los roles adicionales de la fase.
 *
 * Devuelve `[]` si la fila no es de esas (el historial cae al diff genérico).
 */
export function describeRuleAudit(row: {
  action: string
  /** `part_states` = el flujo de repuestos; cualquier otro valor, vehículos. */
  target_table?: string | null
  old_data: Record<string, unknown> | null
  new_data: Record<string, unknown> | null
}): string[] {
  const o = (row.old_data ?? {}) as RuleAuditSide & { name?: unknown }
  const n = (row.new_data ?? {}) as RuleAuditSide & { name?: unknown }
  const isTransition = row.action === 'transition_updated'
  const isPhaseGrant =
    row.action === 'state_updated' &&
    row.new_data != null &&
    'extra_roles' in row.new_data &&
    row.old_data != null &&
    'extra_roles' in row.old_data
  if (!isTransition && !isPhaseGrant) {
    return []
  }

  const subject = typeof n.name === 'string' ? n.name : null
  const isChina = row.target_table === 'china_unit_states'
  const byPhaseOnly = row.target_table === 'part_states' || isChina
  const thing = isChina
    ? 'una unidad China'
    : row.target_table === 'part_states'
      ? 'un repuesto'
      : 'un vehículo'
  const where = isTransition
    ? `mover ${thing} de «${subject ?? '?'}»`
    : byPhaseOnly
      ? `mover ${thing} hasta «${subject ?? '?'}»`
      : `mover ${thing} hasta «${subject ?? '?'}» (por la regla de la fase)`
  const out: string[] = []

  if (isTransition) {
    const oldEnum = roleList(o.allowed_roles)
    const newEnum = roleList(n.allowed_roles)
    if (oldEnum == null && newEnum != null) {
      out.push(
        `«${subject ?? '?'}» deja de usar la regla de la fase y pasa a tener su propia lista: ${
          hasAdvisor(newEnum as UserRole[])
            ? 'los asesores pueden'
            : 'los asesores no pueden'
        }.`,
      )
    } else if (oldEnum != null && newEnum == null) {
      out.push(`«${subject ?? '?'}» vuelve a usar la regla de la fase.`)
    } else if (oldEnum != null && newEnum != null) {
      const was = hasAdvisor(oldEnum as UserRole[])
      const is = hasAdvisor(newEnum as UserRole[])
      if (was !== is) {
        out.push(
          is
            ? `Los asesores ahora pueden ${where}.`
            : `Los asesores ya no pueden ${where}.`,
        )
      }
    }
  }

  const oldExtra = roleList(o.extra_roles) ?? []
  const newExtra = roleList(n.extra_roles) ?? []
  const added = newExtra.filter((r) => !oldExtra.includes(r))
  const removed = oldExtra.filter((r) => !newExtra.includes(r))
  if (added.length > 0) {
    out.push(
      `${quoted(added)} ${added.length === 1 ? 'ahora puede' : 'ahora pueden'} ${where}.`,
    )
  }
  if (removed.length > 0) {
    out.push(
      `${quoted(removed)} ${removed.length === 1 ? 'ya no puede' : 'ya no pueden'} ${where}.`,
    )
  }
  return out
}

/** `allowed_roles` del enum con etiquetas legibles («Dueño, Admin»). */
export function baseRoleListText(list: readonly unknown[]): string {
  return list.map((r) => BASE_ROLE_LABEL[r as UserRole] ?? String(r)).join(', ')
}
