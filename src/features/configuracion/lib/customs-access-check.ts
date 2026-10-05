import type { UserRole } from '@/types/database'
import type { FlowCheck, FlowStateVM } from './flow-model'
import {
  BASE_ROLE_LABEL,
  joinNames,
  phaseEntries,
  type FlowRoleGrants,
} from './flow-role-rules'

/** Las dos claves de dato de aduana (H8): se cumplen leyendo la declaración del vehículo. */
export const CUSTOMS_FIELD_KEYS: readonly string[] = [
  'customs.dui',
  'customs.taxes_paid',
]

const SYSTEM_ROLES: readonly UserRole[] = ['owner', 'admin', 'advisor']

/**
 * **Quien mueve hacia una fase que pide datos de la declaración sin ver la logística del
 * vehículo queda frenado siempre** (H8). Las dos claves de aduana sólo se le cumplen a quien ve
 * la logística del vehículo (`_vehicle_customs_fact`: `logistics.read.all`, o el vehículo es
 * suyo o de un lead suyo): para el resto dan «no cumplida» pague la DUI o no —es lo que impide
 * que la RPC de cambio de fase sea un oráculo—. Así que si entre los roles que pueden mover hacia
 * esa fase hay alguno sin `logistics.read.all`, quien sólo tenga ese rol no va a poder entrar ahí
 * con los vehículos cuya logística no ve. Se avisa.
 *
 * Quién puede mover hacia P sale de la regla de cada entrada (`phaseEntries`, el espejo de lo que
 * lee `change_vehicle_state`): dueño y admin siempre, el asesor si la regla lo nombra, los roles
 * adicionales concedidos ahí, y quien tenga `logistics.state.transition.any`. Sólo fases activas,
 * no iniciales (nadie «entra» a una inicial por la RPC), con un requisito de aduana bloqueante.
 * Sin los permisos de los roles (`logisticsAccess`) no se avisa nada.
 */
export function buildCustomsAccessChecks(
  allStates: readonly FlowStateVM[],
  grants: FlowRoleGrants | undefined,
): FlowCheck[] {
  const access = grants?.logisticsAccess
  if (!grants || !access) {
    return []
  }
  const readsAll = (role: UserRole | string, system: boolean) =>
    system
      ? access.readAll.system.includes(role as UserRole)
      : access.readAll.roleIds.includes(role)

  const flagged: { vm: FlowStateVM; asks: string[]; blind: string[] }[] = []
  for (const vm of allStates) {
    if (!vm.state.is_active || vm.state.is_initial) {
      continue
    }
    const asks = vm.requirements
      .filter(
        (r) =>
          r.kind === 'field' &&
          r.isBlocking &&
          r.fieldKey != null &&
          CUSTOMS_FIELD_KEYS.includes(r.fieldKey),
      )
      .map((r) => r.fieldLabel ?? r.fieldKey ?? '')
    if (asks.length === 0) {
      continue
    }

    const entries = phaseEntries(vm, grants)
    const system = new Set<UserRole>([
      'owner',
      'admin',
      ...access.transitionAny.system,
    ])
    const extra = new Set<string>(access.transitionAny.roleIds)
    for (const e of entries) {
      if (e.rule.advisor) {
        system.add('advisor')
      }
      e.rule.roleIds.forEach((id) => extra.add(id))
    }

    const blind = [
      ...SYSTEM_ROLES.filter((r) => system.has(r) && !readsAll(r, true)).map(
        (r) => BASE_ROLE_LABEL[r],
      ),
      ...[...extra]
        .filter((id) => !readsAll(id, false))
        .map((id) => grants.roles.find((r) => r.id === id)?.name)
        .filter((n): n is string => n != null)
        .sort((a, b) => a.localeCompare(b, 'es')),
    ]
    if (blind.length > 0) {
      flagged.push({ vm, asks: [...new Set(asks)], blind })
    }
  }

  const first = flagged[0]
  if (!first) {
    return []
  }
  const quoted = (xs: readonly string[]) => joinNames(xs.map((x) => `«${x}»`))
  return [
    {
      key: 'aduana-sin-acceso',
      tone: 'rust',
      label:
        flagged.length === 1
          ? `«${first.vm.state.name}» pide ${quoted(first.asks)}, y ${joinNames(first.blind)} ${first.blind.length === 1 ? 'puede' : 'pueden'} mover hacia ahí sin ver toda la logística: con los vehículos cuya logística no ve, ese dato nunca se le cumple y queda frenado siempre`
          : `${flagged.length} fases piden datos de la declaración y las pueden mover roles que no ven toda la logística (${joinNames([...new Set(flagged.flatMap((f) => f.blind))])}): con los vehículos cuya logística no ven, quedan frenados siempre`,
    },
  ]
}
