import type { ReactNode } from 'react'
import type {
  Cell,
  CardContext,
  Content,
  FixedRow,
  Group,
  ItemRow,
  QuoteCardDefinition,
  StyleOverride,
} from '@/features/share/quote-card-definition'
import { formatCellValue } from './format'
import { resolveColSpan, itemRoleStyleId } from './grid'
import { shouldHideRow } from './hide-rules'
import { interpolateText } from './interpolate'
import { resolveCellStyle, type StyleShape } from './style'

// ─────────────────────────────────────────────────────────────────────────
// Renderer único de la tarjeta de cotización (docs/plantillas-cotizacion.md
// §5). Reemplaza las tres `client-quote-result-image.tsx`: TODA la geometría,
// paleta y textos vienen de `definition`; el único código que sigue en
// TypeScript es la resolución de spans/hideWhen/formatos, que es lo mismo
// para los tres orígenes.
//
// Defensivo (§9.3): nunca lanza, nunca pinta `NaN`. Una variable ausente
// muestra «—» si la celda no tiene `hideWhen` que la oculte; un `StyleId`/
// `ColorToken` desconocido degrada a un valor neutro (ver `style.ts`).
// ─────────────────────────────────────────────────────────────────────────

function BrandLogo({ logoUrl }: { logoUrl?: string | null | undefined }) {
  if (!logoUrl) {
    return null
  }
  return (
    // eslint-disable-next-line @next/next/no-img-element -- html-to-image necesita un <img> real para rasterizar la tarjeta de exportación
    <img
      src={logoUrl}
      alt="El Importador"
      style={{ height: 54, objectFit: 'contain', display: 'inline-block' }}
    />
  )
}

function renderContent(
  content: Content,
  definition: QuoteCardDefinition,
  context: CardContext,
  hideCurrency: boolean,
  logoUrl: string | null | undefined,
): ReactNode {
  switch (content.kind) {
    case 'text':
      return interpolateText(
        resolveExchangeLabelText(content.text, context),
        definition,
        context,
        hideCurrency,
      )
    case 'value': {
      const v = context[content.variable]
      return typeof v === 'number'
        ? formatCellValue(v, content.format, hideCurrency)
        : '—'
    }
    case 'logo':
      return <BrandLogo logoUrl={logoUrl} />
    case 'blank':
      return null
  }
}

/**
 * Las plantillas existentes ya guardadas tenían "Paralelo"/"Oficial" como
 * texto literal. Las etiquetas son copy de presentación, no parte de la
 * versión de la plantilla ni de una cotización, así que se resuelven acá al
 * renderizar: una reexportación de una tarjeta vieja usa el nombre actual sin
 * mutar ni publicar otra versión de su plantilla.
 *
 * Se reemplaza también dentro de frases (p. ej. `TOTAL BOLIVIANOS
 * (PARALELO)`), pero sólo con las tres variantes de mayúsculas que traen las
 * semillas. Texto ajeno no se toca.
 */
function resolveExchangeLabelText(text: string, context: CardContext): string {
  const official =
    typeof context.exchange_label_official === 'string'
      ? context.exchange_label_official
      : 'Oficial'
  const blue =
    typeof context.exchange_label_blue === 'string'
      ? context.exchange_label_blue
      : 'Paralelo'
  const unified =
    typeof context.exchange_label_unified === 'string'
      ? context.exchange_label_unified
      : 'Unificado'
  const customs =
    typeof context.exchange_label_customs === 'string'
      ? context.exchange_label_customs
      : 'Aduanero'

  return text
    .replaceAll('PARALELO', blue.toUpperCase())
    .replaceAll('Paralelo', blue)
    .replaceAll('paralelo', blue.toLowerCase())
    .replaceAll('OFICIAL', official.toUpperCase())
    .replaceAll('Oficial', official)
    .replaceAll('oficial', official.toLowerCase())
    .replaceAll('UNIFICADO', unified.toUpperCase())
    .replaceAll('Unificado', unified)
    .replaceAll('unificado', unified.toLowerCase())
    .replaceAll('ADUANERO', customs.toUpperCase())
    .replaceAll('Aduanero', customs)
    .replaceAll('aduanero', customs.toLowerCase())
}

function FixedCell({
  cell,
  definition,
  context,
  hideCurrency,
  logoUrl,
  rowSpan,
  shape = 'body',
  colSpanFirst = false,
}: {
  cell: Cell
  definition: QuoteCardDefinition
  context: CardContext
  hideCurrency: boolean
  logoUrl: string | null | undefined
  rowSpan?: number | undefined
  shape?: StyleShape
  /**
   * Orden de los atributos `colSpan`/`rowSpan` en el HTML serializado —
   * `renderToStaticMarkup` respeta el orden en que se escriben en el JSX
   * (verificado empíricamente), y las tres tarjetas legadas no son
   * consistentes entre sí: el aside de un grupo siempre escribe `rowSpan`
   * antes que `colSpan`; el aside del bloque de totales lo hace igual en USA
   * pero al revés en China/Oficina. El test de paridad (§7.2) exige
   * reproducirlo exacto.
   */
  colSpanFirst?: boolean
}) {
  const colSpan = resolveColSpan(definition.columns, cell.span)
  const style = resolveCellStyle(
    definition,
    cell.style,
    cell.override,
    cell.content.kind,
    shape,
  )
  const spanProps = colSpanFirst
    ? { colSpan: colSpan > 1 ? colSpan : undefined, rowSpan }
    : { rowSpan, colSpan: colSpan > 1 ? colSpan : undefined }
  return (
    <td {...spanProps} style={style}>
      {renderContent(cell.content, definition, context, hideCurrency, logoUrl)}
    </td>
  )
}

function renderFixedRow(
  row: FixedRow,
  definition: QuoteCardDefinition,
  context: CardContext,
  hideCurrency: boolean,
  logoUrl: string | null | undefined,
  shape: StyleShape = 'body',
): ReactNode {
  if (shouldHideRow(row.hideWhen, context)) {
    return null
  }
  return (
    <tr key={row.id}>
      {row.cells.map((cell, i) => (
        <FixedCell
          key={i}
          cell={cell}
          definition={definition}
          shape={shape}
          context={context}
          hideCurrency={hideCurrency}
          logoUrl={logoUrl}
        />
      ))}
    </tr>
  )
}

function resolveItemOverride(
  itemBg: string | undefined,
  band: string | undefined,
  itemFg: string | undefined,
): StyleOverride {
  const bg = itemBg ?? band
  return {
    ...(bg != null ? { bg } : {}),
    ...(itemFg != null ? { fg: itemFg } : {}),
  }
}

function renderItemRow(
  group: Group,
  row: ItemRow,
  isFirstVisible: boolean,
  visibleCount: number,
  definition: QuoteCardDefinition,
  context: CardContext,
  hideCurrency: boolean,
  logoUrl: string | null | undefined,
): ReactNode {
  return (
    <tr key={row.id}>
      {definition.columns
        .filter((col) => col.id in row.cells)
        .map((col) => {
          const itemCell = row.cells[col.id]!
          const styleId = itemRoleStyleId(col.id)
          const override = resolveItemOverride(
            itemCell.override?.bg,
            group.band,
            itemCell.override?.fg,
          )
          const style = resolveCellStyle(
            definition,
            styleId,
            override,
            itemCell.content.kind,
          )
          return (
            <td key={col.id} style={style}>
              {renderContent(
                itemCell.content,
                definition,
                context,
                hideCurrency,
                logoUrl,
              )}
            </td>
          )
        })}
      {isFirstVisible &&
        group.aside.map((cell, i) => (
          <FixedCell
            key={i}
            cell={cell}
            definition={definition}
            context={context}
            hideCurrency={hideCurrency}
            logoUrl={logoUrl}
            rowSpan={cell.rowSpan === 'block' ? visibleCount : undefined}
          />
        ))}
    </tr>
  )
}

function renderGroup(
  group: Group,
  definition: QuoteCardDefinition,
  context: CardContext,
  hideCurrency: boolean,
  logoUrl: string | null | undefined,
): ReactNode[] {
  const visibleRows = group.rows.filter(
    (row) => !shouldHideRow(row.hideWhen, context),
  )
  if (visibleRows.length === 0) {
    return []
  }
  return visibleRows.map((row, i) =>
    renderItemRow(
      group,
      row,
      i === 0,
      visibleRows.length,
      definition,
      context,
      hideCurrency,
      logoUrl,
    ),
  )
}

function renderTotalsBlock(
  definition: QuoteCardDefinition,
  context: CardContext,
  hideCurrency: boolean,
  logoUrl: string | null | undefined,
): ReactNode[] {
  const visibleRows = definition.totals.rows.filter(
    (row) => !shouldHideRow(row.hideWhen, context),
  )
  return visibleRows.map((row, i) => (
    <tr key={row.id}>
      {row.cells.map((cell, ci) => (
        <FixedCell
          key={ci}
          cell={cell}
          definition={definition}
          context={context}
          hideCurrency={hideCurrency}
          logoUrl={logoUrl}
        />
      ))}
      {i === 0 &&
        definition.totals.aside.map((cell, ai) => (
          <FixedCell
            key={ai}
            cell={cell}
            definition={definition}
            context={context}
            hideCurrency={hideCurrency}
            logoUrl={logoUrl}
            rowSpan={cell.rowSpan === 'block' ? visibleRows.length : undefined}
            colSpanFirst={definition.source !== 'usa'}
          />
        ))}
    </tr>
  ))
}

export interface QuoteCardProps {
  definition: QuoteCardDefinition
  context: CardContext
  logoUrl?: string | null | undefined
}

/** Renderer único de la tarjeta de cotización — `QuoteCard(definition, context)`
 *  de docs/plantillas-cotizacion.md §5.1. */
export function QuoteCard({ definition, context, logoUrl }: QuoteCardProps) {
  const hideCurrency = context.hide_currency === true

  return (
    <table
      style={{
        width: definition.width,
        borderCollapse: 'collapse',
        background: '#ffffff',
        tableLayout: 'fixed',
        fontFamily: definition.fontFamily,
      }}
    >
      <colgroup>
        {definition.columns.map((c, i) => (
          <col key={i} style={{ width: c.width }} />
        ))}
      </colgroup>
      <tbody>
        {definition.header.map((row, i) =>
          renderFixedRow(
            row,
            definition,
            context,
            hideCurrency,
            logoUrl,
            i === 0 ? 'header-meta' : 'header-title',
          ),
        )}
        {definition.groups.flatMap((group) =>
          renderGroup(group, definition, context, hideCurrency, logoUrl),
        )}
        {renderTotalsBlock(definition, context, hideCurrency, logoUrl)}
        {definition.footer.map((row) =>
          renderFixedRow(row, definition, context, hideCurrency, logoUrl),
        )}
      </tbody>
    </table>
  )
}
