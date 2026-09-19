import { interpolateText } from '@/features/cotizaciones/components/quote-card-template/interpolate'
import { formatCellValue } from '@/features/cotizaciones/components/quote-card-template/format'
import { ContentEditor } from '../card-template-field-controls'
import type {
  CardContext,
  Content,
  QuoteCardDefinition,
} from '@/features/share/quote-card-definition'
import type { CardVariableMeta } from '@/features/cotizaciones/lib/card-variables/types'

const KNOWN_KINDS = new Set(['text', 'value', 'logo', 'blank'])

/**
 * Contenido de una celda (§4.c): el mismo `ContentEditor` que componían los
 * paneles (Texto/Variable/Logo/Vacío), más «En la tarjeta» — con la
 * referencia actual, qué imprime. La resolución (`interpolateText`,
 * `formatCellValue`) se REUSA del renderer, nunca se reimplementa. Sin
 * `onChange` (viendo una versión que no es el borrador, §10 caso 6): sólo
 * lectura.
 */
export function ContentSection({
  definition,
  context,
  content,
  variables,
  onChange,
}: {
  definition: QuoteCardDefinition
  context: CardContext
  content: Content
  variables: Record<string, CardVariableMeta>
  onChange?: (content: Content) => void
}) {
  const hideCurrency = context.hide_currency === true

  if (!KNOWN_KINDS.has(content.kind)) {
    return (
      <Section title="Contenido">
        <p className="text-xs text-(--color-rust-ink)">
          Este contenido lo escribió una versión más nueva del editor (kind «
          {content.kind}»): se conserva, no se edita acá.
        </p>
        <pre className="mt-2 overflow-x-auto rounded bg-(--color-surface-2) p-2 text-[11px]">
          {JSON.stringify(content, null, 2)}
        </pre>
      </Section>
    )
  }

  return (
    <Section title="Contenido">
      {onChange && (
        <ContentEditor
          content={content}
          variables={variables}
          onChange={onChange}
        />
      )}
      {content.kind === 'text' && (
        <div className="space-y-1">
          {!onChange && (
            <Row label="Texto" value={content.text || '(vacío)'} mono />
          )}
          <Row
            label="En la tarjeta"
            value={
              interpolateText(
                content.text,
                definition,
                context,
                hideCurrency,
              ) || '(vacío)'
            }
          />
        </div>
      )}
      {content.kind === 'value' && (
        <div className="space-y-1">
          {!onChange && (
            <>
              <Row
                label="Variable"
                value={variables?.[content.variable]?.label ?? content.variable}
                mono
              />
              <Row label="Formato" value={content.format} mono />
            </>
          )}
          <Row
            label="En la tarjeta"
            value={
              typeof context[content.variable] === 'number'
                ? formatCellValue(
                    context[content.variable] as number,
                    content.format,
                    hideCurrency,
                  )
                : '— (la referencia no tiene esta variable)'
            }
          />
        </div>
      )}
      {content.kind === 'logo' && !onChange && (
        <p className="text-xs text-(--color-ink-soft)">Logo de la empresa.</p>
      )}
      {content.kind === 'blank' && !onChange && (
        <p className="text-xs text-(--color-ink-soft)">
          Vacío: no imprime nada.
        </p>
      )}
    </Section>
  )
}

export function Section({
  title,
  children,
}: {
  title: string
  children: React.ReactNode
}) {
  return (
    <div className="space-y-1.5 border-t border-(--color-line) pt-3 first:border-t-0 first:pt-0">
      <p className="text-xs font-semibold text-(--color-ink-soft)">{title}</p>
      {children}
    </div>
  )
}

export function Row({
  label,
  value,
  mono,
}: {
  label: string
  value: string
  mono?: boolean
}) {
  return (
    <div className="flex items-start justify-between gap-3 text-xs">
      <span className="shrink-0 text-(--color-ink-faint)">{label}</span>
      <span className={mono ? 'break-all text-right font-mono' : 'text-right'}>
        {value}
      </span>
    </div>
  )
}
