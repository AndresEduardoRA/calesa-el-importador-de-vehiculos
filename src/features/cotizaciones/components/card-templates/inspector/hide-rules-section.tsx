import { shouldHideRow } from '@/features/cotizaciones/components/quote-card-template/hide-rules'
import type {
  CardContext,
  HideRule,
} from '@/features/share/quote-card-definition'
import { Section } from './content-section'

const KNOWN_KINDS = new Set(['zero', 'absent', 'flagFalse', 'flagTrue'])

function describeRule(rule: HideRule): string {
  switch (rule.kind) {
    case 'zero':
      return `«${rule.variable}» vale 0 (o falta)`
    case 'absent':
      return `«${rule.variable}» no está en el contexto`
    case 'flagFalse':
      return `«${rule.variable}» está en falso (o falta)`
    case 'flagTrue':
      return `«${rule.variable}» está en verdadero`
  }
}

/**
 * "Cuándo se muestra" (§4.c): las reglas tal cual están guardadas, más el
 * resultado real contra la cotización de referencia — reusa `shouldHideRow`
 * del renderer, nunca reimplementa la evaluación.
 */
export function HideRulesSection({
  rules,
  context,
}: {
  rules: HideRule[] | undefined
  context: CardContext
}) {
  const list = rules ?? []
  const unknown = list.filter((r) => !KNOWN_KINDS.has(r.kind))
  const hidden = shouldHideRow(list, context)

  return (
    <Section title="Cuándo se muestra">
      {list.length === 0 ? (
        <p className="text-xs text-(--color-ink-soft)">Siempre (sin reglas).</p>
      ) : (
        <ul className="list-disc space-y-0.5 pl-4 text-xs text-(--color-ink-soft)">
          {list.map((rule, i) => (
            <li key={i}>
              {KNOWN_KINDS.has(rule.kind) ? (
                describeRule(rule)
              ) : (
                <span className="text-(--color-rust-ink)">
                  regla desconocida («{rule.kind}»)
                </span>
              )}
            </li>
          ))}
        </ul>
      )}
      <p
        className={
          hidden
            ? 'text-xs font-medium text-(--color-rust-ink)'
            : 'text-xs font-medium text-(--color-pine-ink)'
        }
      >
        Con esta referencia: {hidden ? 'no se ve' : 'se ve'}.
      </p>
      {unknown.length > 0 && (
        <p className="text-xs text-(--color-ink-faint)">
          Las reglas desconocidas no ocultan (ni el renderer las reconoce).
        </p>
      )}
    </Section>
  )
}
