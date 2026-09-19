import { ColorSwatches } from '../card-template-field-controls'
import { setOptional } from '@/features/cotizaciones/lib/card-templates/set-optional'
import type {
  ColorToken,
  QuoteCardDefinition,
  StyleOverride,
} from '@/features/share/quote-card-definition'
import { Section } from './content-section'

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

/** `{}` no es "sin override": `setOptional` sólo borra la clave que cambió,
 *  así que hay que colapsar el objeto vacío a `undefined` a mano (mismo
 *  criterio que el `OverrideEditor` de antes). */
function withoutEmpty(value: StyleOverride): StyleOverride | undefined {
  return Object.keys(value).length > 0 ? value : undefined
}

/**
 * Fondo/texto de una celda (§4.c, §9.b): "auto" dice qué hereda — el
 * `override` de la celda, si no la banda del grupo, si no el rol de la
 * columna/estilo — con muestras de color para fijar uno propio (el aspecto
 * del mockup, `:177-205`; misma mutación que el `OverrideEditor` de antes).
 * Sin `onChange` (viendo una versión que no es el borrador, §10 caso 6):
 * sólo lectura.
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
      <div className="space-y-1.5">
        <div className="flex items-center justify-between gap-3 text-xs">
          <span className="text-(--color-ink-faint)">Fondo</span>
          {!onChange && (
            <span className="flex items-center gap-1.5">
              <Swatch hex={bg.hex} /> {bg.label}
            </span>
          )}
        </div>
        {onChange ? (
          <ColorSwatches
            palette={definition.palette}
            value={override?.bg}
            inheritLabel="auto"
            inheritTitle="Heredar del estilo o de la banda"
            onChange={(bgToken) =>
              onChange(withoutEmpty(setOptional(override ?? {}, 'bg', bgToken)))
            }
          />
        ) : (
          <p className="text-[11px] text-(--color-ink-faint)">{bg.label}</p>
        )}
      </div>
      <div className="space-y-1.5">
        <div className="flex items-center justify-between gap-3 text-xs">
          <span className="text-(--color-ink-faint)">Texto</span>
          {!onChange && (
            <span className="flex items-center gap-1.5">
              <Swatch hex={fg.hex} /> {fg.label}
            </span>
          )}
        </div>
        {onChange ? (
          <ColorSwatches
            palette={definition.palette}
            value={override?.fg}
            inheritLabel="auto"
            inheritTitle="Heredar del estilo"
            onChange={(fgToken) =>
              onChange(withoutEmpty(setOptional(override ?? {}, 'fg', fgToken)))
            }
          />
        ) : (
          <p className="text-[11px] text-(--color-ink-faint)">{fg.label}</p>
        )}
      </div>
      {!style && (
        <p className="text-xs text-(--color-rust-ink)">
          Rol desconocido: cae al estilo neutro del renderer.
        </p>
      )}
    </Section>
  )
}
