import { validateCardDefinition } from '@/features/cotizaciones/lib/card-template-validate'
import { diagnoseCardDefinition } from '@/features/cotizaciones/lib/card-templates/editor-diagnostics'
import type { NodeAddress } from '@/features/cotizaciones/lib/card-templates/address'
import type { QuoteCardDefinition } from '@/features/share/quote-card-definition'
import { Row, Section } from './content-section'
import { NodeActions } from './node-actions'

function Swatch({ hex }: { hex: string }) {
  return (
    <span
      className="inline-block size-3.5 rounded-sm border border-(--color-line) align-text-bottom"
      style={{ background: hex }}
    />
  )
}

/**
 * El resumen (§4.c, fila `card`): columnas, paleta, roles y validación —
 * todo lo que hoy vive repartido entre los ocho paneles y las dos listas de
 * arriba (`card-template-editor.tsx:34-64`). Versiones queda anotado como
 * pendiente: `card-template-history-list.tsx` se muda acá recién en el
 * commit 6 (§3.b), junto con la conexión de mutaciones.
 */
export function OverviewInspector({
  definition,
  allowedVariables,
  onSelect,
}: {
  definition: QuoteCardDefinition
  allowedVariables: readonly string[]
  onSelect: (address: NodeAddress) => void
}) {
  const widthSum = definition.columns.reduce((s, c) => s + c.width, 0)
  const validation = validateCardDefinition(
    definition,
    allowedVariables,
    definition.source,
  )
  const diagnostics = diagnoseCardDefinition(definition, allowedVariables)

  return (
    <div className="space-y-3">
      <Section title="Columnas">
        <ul className="space-y-1">
          {definition.columns.map((c) => (
            <li key={c.id}>
              <button
                type="button"
                onClick={() => onSelect({ kind: 'column', columnId: c.id })}
                className="flex w-full items-center justify-between gap-2 rounded px-1.5 py-1 text-left text-xs hover:bg-(--color-surface-2)"
              >
                <span>{c.label || c.id}</span>
                <span className="font-mono text-(--color-ink-faint)">
                  {c.width}px
                </span>
              </button>
            </li>
          ))}
        </ul>
        <Row
          label="Σ ancho"
          value={`${widthSum} / ${definition.width}px`}
          mono
        />
      </Section>

      <Section title="Paleta">
        <div className="grid grid-cols-2 gap-1.5">
          {Object.entries(definition.palette).map(([token, hex]) => (
            <div key={token} className="flex items-center gap-1.5 text-xs">
              <Swatch hex={hex} />
              <span className="truncate font-mono">{token}</span>
            </div>
          ))}
        </div>
        <Row label="Color de las líneas" value={definition.grid} mono />
      </Section>

      <Section title="Roles">
        <ul className="space-y-1">
          {Object.entries(definition.styles).map(([id, style]) => (
            <li key={id}>
              <button
                type="button"
                onClick={() => onSelect({ kind: 'role', styleId: id })}
                className="flex w-full items-center justify-between gap-2 rounded px-1.5 py-1 text-left text-xs hover:bg-(--color-surface-2)"
              >
                <span className="flex items-center gap-1.5">
                  <Swatch hex={definition.palette[style.bg] ?? '#ffffff'} />
                  <span className="font-mono">{id}</span>
                </span>
                <span className="text-(--color-ink-faint)">
                  {style.fontSize}px · {style.fontWeight}
                </span>
              </button>
            </li>
          ))}
        </ul>
      </Section>

      <Section title="Validación">
        {validation.errors.length === 0 && validation.warnings.length === 0 && (
          <p className="text-xs text-(--color-pine-ink)">Sin errores.</p>
        )}
        {validation.errors.map((e, i) => (
          <p key={`e${i}`} className="text-xs text-(--color-rust-ink)">
            {e}
          </p>
        ))}
        {validation.warnings.map((w, i) => (
          <p key={`w${i}`} className="text-xs text-(--color-amber-ink)">
            {w}
          </p>
        ))}
        {diagnostics.map((d) => (
          <button
            key={d.id}
            type="button"
            disabled={!d.address}
            onClick={() => d.address && onSelect(d.address)}
            className={
              d.severity === 'error'
                ? 'block w-full text-left text-xs text-(--color-rust-ink) hover:underline disabled:no-underline'
                : 'block w-full text-left text-xs text-(--color-amber-ink) hover:underline disabled:no-underline'
            }
          >
            {d.message}
          </button>
        ))}
      </Section>

      <NodeActions actions={['+ Grupo', '+ Columna']} />
      <Section title="Versiones">
        <p className="text-xs text-(--color-ink-faint)">
          Pendiente — el historial se muda acá en el commit 6.
        </p>
      </Section>
    </div>
  )
}
