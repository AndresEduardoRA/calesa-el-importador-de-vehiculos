import { OverrideEditor } from '../card-template-field-controls'
import type {
  ColorToken,
  QuoteCardDefinition,
  StyleOverride,
} from '@/features/share/quote-card-definition'
import { Row, Section } from './content-section'

function Swatch({ hex }: { hex: string | undefined }) {
  return (
    <span
      className="inline-block size-3.5 rounded-sm border border-(--color-line) align-text-bottom"
      style={{ background: hex ?? 'transparent' }}
    />
  )
}

function describe(
  definition: QuoteCardDefinition,
  token: ColorToken | undefined,
  source: string,
): { hex: string | undefined; label: string } {
  if (token == null) {
    return { hex: undefined, label: 'sin color' }
  }
  return { hex: definition.palette[token], label: `${source}: «${token}»` }
}

/**
 * Fondo/texto de una celda (§4.c): "auto" dice qué hereda — el `override`
 * de la celda, si no la banda del grupo, si no el rol de la columna/estilo —
 * más el `OverrideEditor` de siempre para fijar un color propio. Sin
 * `onChange` (viendo una versión que no es el borrador, §10 caso 6): sólo
 * lectura.
 */
export function ColorsSection({
  definition,
  styleId,
  override,
  bandToken,
  onChange,
}: {
  definition: QuoteCardDefinition
  styleId: string
  override: StyleOverride | undefined
  /** Sólo para celdas de ítem: la banda del grupo pisa el `bg` del rol. */
  bandToken?: ColorToken
  onChange?: (override: StyleOverride | undefined) => void
}) {
  const style = definition.styles[styleId]

  const bg =
    override?.bg != null
      ? describe(definition, override.bg, 'fijo en esta celda')
      : bandToken != null
        ? describe(definition, bandToken, 'hereda la banda')
        : describe(definition, style?.bg, `hereda el rol «${styleId}»`)

  const fg =
    override?.fg != null
      ? describe(definition, override.fg, 'fijo en esta celda')
      : describe(
          definition,
          style?.fg,
          bandToken != null
            ? `hereda el rol «${styleId}» (la banda no pisa el texto)`
            : `hereda el rol «${styleId}»`,
        )

  return (
    <Section title="Color">
      <div className="flex items-center justify-between gap-3 text-xs">
        <span className="text-(--color-ink-faint)">Fondo</span>
        <span className="flex items-center gap-1.5">
          <Swatch hex={bg.hex} /> {bg.label}
        </span>
      </div>
      <div className="flex items-center justify-between gap-3 text-xs">
        <span className="text-(--color-ink-faint)">Texto</span>
        <span className="flex items-center gap-1.5">
          <Swatch hex={fg.hex} /> {fg.label}
        </span>
      </div>
      {!style && (
        <Row
          label=""
          value="Rol desconocido: cae al estilo neutro del renderer."
        />
      )}
      {onChange && (
        <OverrideEditor
          palette={definition.palette}
          value={override}
          onChange={onChange}
        />
      )}
    </Section>
  )
}
