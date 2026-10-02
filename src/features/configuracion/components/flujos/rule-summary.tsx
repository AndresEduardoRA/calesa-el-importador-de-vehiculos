import {
  extraRoleNames,
  joinNames,
  type EntryRule,
  type FlowRoleOption,
} from '@/features/configuracion/lib/flow-role-rules'

/**
 * La regla efectiva de una entrada, leída sin ambigüedad: el primer renglón es
 * siempre el mismo y dice que dueño y admin pueden SIEMPRE — una lista
 * `{owner}` no deja afuera al admin, y no hay lista que lo haga. Después, lo
 * único que de verdad se configura: asesores y roles adicionales.
 */
export function RuleSummary({
  rule,
  roles,
}: {
  rule: EntryRule
  roles: readonly FlowRoleOption[]
}) {
  const extras = extraRoleNames(rule, roles)
  return (
    <dl className="m-0 grid grid-cols-[auto_1fr] gap-x-3 gap-y-1 text-[12px] leading-relaxed">
      <dt className="text-(--color-ink-faint)">Siempre pueden</dt>
      <dd className="m-0 text-(--color-ink)">Dueño y admin</dd>
      <dt className="text-(--color-ink-faint)">Asesores</dt>
      <dd className="m-0 text-(--color-ink)">
        {rule.advisor ? 'Sí pueden' : 'No pueden'}
      </dd>
      <dt className="text-(--color-ink-faint)">Roles adicionales</dt>
      <dd className="m-0 text-(--color-ink)">
        {extras.length > 0 ? joinNames(extras) : 'Ninguno'}
      </dd>
    </dl>
  )
}
