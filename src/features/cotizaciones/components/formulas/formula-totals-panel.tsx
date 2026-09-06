import { Card } from '@/components/ui/ui'
import { cn } from '@/lib/utils'
import type {
  DerivationToken,
  DerivationTotal,
  QuoteTotalsDerivation,
} from '@/features/cotizaciones/lib/quote-total-derivation'

/**
 * Panel "Totales": cada total con su derivación completa, siempre visible —
 * sin acordeón, sin hover, sin click. Reemplazó al resumen narrado que vivía
 * abajo de la grilla, que contaba lo mismo pero lejos de los números y con un
 * FOB fijo distinto del de la unidad de ejemplo.
 *
 * Este componente sólo presenta: los números y las notas ya vienen resueltos
 * por `lib/quote-total-derivation.ts`, que los toma del `computed` del motor.
 * Acá no se calcula ni se formatea ningún monto.
 *
 * Header rojo (`--color-rust`) y tintes ámbar/rust: mapeo directo de los hex
 * del prototipo a tokens reales.
 */

const TOTAL_BG: Record<DerivationTotal['id'], string> = {
  usd: 'color-mix(in oklab, var(--color-amber) 8%, var(--color-card-bg))',
  bob: 'var(--color-rust-soft)',
  guarantee:
    'color-mix(in oklab, var(--viz-status-warn) 10%, var(--color-card-bg))',
}

function TokenText({ token }: { token: DerivationToken }) {
  if (token.kind === 'op') {
    return <span className="px-1 text-(--color-ink-faint)">{token.text}</span>
  }
  return (
    <span className="whitespace-nowrap">
      <span
        className={
          token.origin === 'input'
            ? 'text-(--color-ink-soft)'
            : 'text-(--color-copper-ink)'
        }
        title={token.source}
      >
        {token.formatted}
      </span>
      {token.hint != null && (
        <span className="text-(--color-ink-faint)"> ({token.hint})</span>
      )}
    </span>
  )
}

export function FormulaTotalsPanel({
  derivation,
}: {
  derivation: QuoteTotalsDerivation | null
}) {
  return (
    <Card className="overflow-hidden p-0">
      <div className="bg-(--color-rust) px-3 py-1.5 text-[11px] font-bold tracking-wide text-white uppercase">
        Totales
      </div>

      {derivation == null ? (
        <p className="px-3 py-3 text-xs text-(--color-ink-faint)">
          Falta el tipo de cambio para calcular el ejemplo.
        </p>
      ) : (
        derivation.totals.map((total) => (
          <section
            key={total.id}
            className="border-b border-(--color-line) last:border-b-0"
          >
            <div
              className="flex flex-wrap items-baseline justify-between gap-x-2 gap-y-1 border-b border-(--color-line) px-3 py-2.5"
              style={{ background: TOTAL_BG[total.id] }}
            >
              <span className="text-[10.5px] font-semibold tracking-wide text-(--color-ink-faint) uppercase">
                {total.title}
              </span>
              <span
                className={cn(
                  'font-mono text-xl font-semibold tracking-tight',
                  total.currency === 'bob' && 'text-(--color-rust-ink)',
                  total.tone === 'warn' && 'text-(--viz-status-warn)',
                )}
              >
                {total.formatted}
              </span>
            </div>

            <ol>
              {total.steps.map((step) => (
                <li
                  key={step.id}
                  className="space-y-1 border-b border-(--color-line) px-3 py-2 last:border-b-0"
                >
                  <p className="text-[11px] font-medium text-(--color-ink-soft)">
                    {step.label}
                  </p>
                  {step.line.length > 0 && (
                    <p className="font-mono text-[11.5px] leading-relaxed break-words">
                      {step.line.map((token, i) => (
                        <TokenText key={i} token={token} />
                      ))}
                      {step.result != null && (
                        <>
                          <span className="px-1 text-(--color-ink-faint)">
                            =
                          </span>
                          <span
                            className="font-semibold whitespace-nowrap text-(--color-copper-ink)"
                            title={step.result.source}
                          >
                            {step.result.formatted}
                          </span>
                        </>
                      )}
                    </p>
                  )}
                  <p
                    className={cn(
                      'text-[11.5px] leading-relaxed text-(--color-ink-soft)',
                      total.tone === 'warn' && 'text-(--viz-status-warn)',
                    )}
                  >
                    {step.note}
                  </p>
                </li>
              ))}
            </ol>
          </section>
        ))
      )}
    </Card>
  )
}
