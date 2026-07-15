import type { CSSProperties } from 'react'
import type {
  QuoteExportData,
  QuoteGroup,
} from '@/features/cotizaciones/usa/components/quote/client-quote-result-image'

// ─────────────────────────────────────────────────────────────────────────
// Tarjeta exportable para cotizaciones CHINA.
// Diseño "bandas por grupo": cada grupo de pago pinta toda su fila
// (etiqueta + valor + descripción + cambio + plazo) de un mismo color.
//   · 1er grupo paralelo  → gris  (#D8D8D8)
//   · 2do grupo paralelo  → azul  (#6FA8DC)
//   · grupo oficial       → dorado(#E7B717)  + muestra el TC al lado
// Cabeceras: título azul marino, "Tipo $ Cambio" rojo, "Plazos Pagos" amarillo.
// Reutiliza el contrato de datos (`QuoteExportData`).
// ─────────────────────────────────────────────────────────────────────────

// ── Paleta ────────────────────────────────────────────────────────────────
const NAVY = '#17365D' // título del vehículo
const RED = '#C00000' // cabecera "Tipo $ Cambio" / nota inferior
const YELLOW = '#FFFF00' // cabecera "Plazos Pagos" / total dólares
const GRAY = '#D8D8D8' // 1er grupo paralelo / nota total
const BLUE = '#6FA8DC' // 2do grupo paralelo
const GOLD = '#E7B717' // grupo oficial
const MAROON = '#953734' // total bolivianos
const GRID = '#1a1a1a'
const INK = '#1a1a1a'
const FONT = 'Arial, Helvetica, sans-serif'

// anchos de columna (suman 960) — derivados de la maqueta de referencia
// [etiqueta, valor, descripción, cambio, TC, plazo]
const COLS = [325, 113, 309, 72, 50, 91]

// ── Formato de números ──────────────────────────────────────────────────
const n = (v: number) => Math.round(v).toLocaleString('en-US')
const fmtRate = (v: number) =>
  v.toLocaleString('en-US', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  })

// ── Color de banda de un grupo ───────────────────────────────────────────
// El grupo oficial siempre es dorado; los paralelos alternan gris → azul.
function bandColor(
  accent: QuoteGroup['accent'],
  parallelIndex: number,
): string {
  if (accent === 'official') {
    return GOLD
  }
  return parallelIndex === 0 ? GRAY : BLUE
}

// ── Estilos de celda ────────────────────────────────────────────────────
const base: CSSProperties = {
  border: `1px solid ${GRID}`,
  padding: '5px 10px',
  fontFamily: FONT,
  verticalAlign: 'middle',
}

const headerCell: CSSProperties = {
  ...base,
  background: '#ffffff',
  fontWeight: 700,
  fontSize: 15,
  color: '#111',
  whiteSpace: 'nowrap',
}

const titleCell: CSSProperties = {
  ...base,
  background: NAVY,
  color: '#ffffff',
  fontWeight: 900,
  fontSize: 24,
  letterSpacing: '0.01em',
  textAlign: 'center',
  padding: '8px 14px',
}

const tipoCambioHeader: CSSProperties = {
  ...base,
  background: RED,
  color: '#ffffff',
  fontWeight: 800,
  fontSize: 14,
  textAlign: 'center',
}

const plazosHeader: CSSProperties = {
  ...base,
  background: YELLOW,
  color: '#111',
  fontWeight: 800,
  fontSize: 13,
  textAlign: 'center',
  lineHeight: 1.15,
}

// Celdas de fila (todas comparten el color de banda del grupo) ─────────────
function labelCellStyle(band: string): CSSProperties {
  return {
    ...base,
    background: band,
    color: INK,
    fontSize: 17,
    fontWeight: 400,
  }
}

function valueCellStyle(band: string): CSSProperties {
  return {
    ...base,
    background: band,
    color: INK,
    fontSize: 17,
    fontWeight: 700,
    textAlign: 'right',
    fontVariantNumeric: 'tabular-nums',
    whiteSpace: 'nowrap',
  }
}

function descCellStyle(band: string): CSSProperties {
  return {
    ...base,
    background: band,
    color: INK,
    fontSize: 12.5,
    fontWeight: 700,
    lineHeight: 1.2,
  }
}

function exchangeCell(band: string): CSSProperties {
  return {
    ...base,
    background: band,
    color: INK,
    fontSize: 14,
    fontWeight: 800,
    textAlign: 'center',
  }
}

function plazoCellStyle(band: string): CSSProperties {
  return {
    ...base,
    background: band,
    color: INK,
    fontSize: 13,
    fontWeight: 800,
    textAlign: 'center',
    lineHeight: 1.15,
  }
}

// Totales / notas ──────────────────────────────────────────────────────────
const totalLabelCell: CSSProperties = {
  ...base,
  background: YELLOW,
  color: '#111',
  fontSize: 18,
  fontWeight: 900,
  textAlign: 'left',
  padding: '12px 10px',
}

const totalValueCell: CSSProperties = {
  ...base,
  background: YELLOW,
  color: '#111',
  fontSize: 18,
  fontWeight: 900,
  textAlign: 'center',
  fontVariantNumeric: 'tabular-nums',
}

const totalNoteCell: CSSProperties = {
  ...base,
  background: GRAY,
  color: '#111',
  fontSize: 14,
  fontWeight: 800,
  textAlign: 'center',
  lineHeight: 1.25,
}

const logoCell: CSSProperties = {
  ...base,
  background: '#ffffff',
  textAlign: 'center',
}

const bobLabelCell: CSSProperties = {
  ...base,
  background: MAROON,
  color: '#ffffff',
  fontSize: 16,
  fontWeight: 900,
  textAlign: 'left',
}

const bobValueCell: CSSProperties = {
  ...base,
  background: MAROON,
  color: '#ffffff',
  fontSize: 16,
  fontWeight: 900,
  textAlign: 'center',
  fontVariantNumeric: 'tabular-nums',
}

const noteCell: CSSProperties = {
  ...base,
  background: RED,
  color: '#ffffff',
  fontSize: 13,
  fontWeight: 700,
  textAlign: 'center',
  lineHeight: 1.3,
}

function BrandLogo({ logoUrl }: { logoUrl?: string | null | undefined }) {
  if (logoUrl) {
    return (
      // eslint-disable-next-line @next/next/no-img-element -- html-to-image necesita un <img> real para rasterizar la tarjeta de exportación
      <img
        src={logoUrl}
        alt="El Importador"
        style={{ height: 54, objectFit: 'contain', display: 'inline-block' }}
      />
    )
  }
  return null
}

// ─────────────────────────────────────────────────────────────────────────
// COMPONENTE
// ─────────────────────────────────────────────────────────────────────────
export function ChinaQuoteExportCard({ data: d }: { data: QuoteExportData }) {
  const hide = d.hideCurrency ?? false
  const fmtItem = (v: number) => (hide ? n(v) : `${n(v)} $`)
  const fmtUsd = (v: number) => (hide ? n(v) : `$${n(v)}`)
  const fmtBob = (v: number) => (hide ? n(v) : `Bs${n(v)}`)
  // Índice de grupo paralelo (para alternar gris → azul), precalculado por
  // posición ya que los grupos oficiales no cuentan.
  const parallelIndexByGroup = d.groups.reduce<{
    indices: number[]
    seen: number
  }>(
    (acc, g) => {
      const isOfficial = g.accent === 'official'
      acc.indices.push(isOfficial ? 0 : acc.seen)
      return {
        indices: acc.indices,
        seen: isOfficial ? acc.seen : acc.seen + 1,
      }
    },
    { indices: [], seen: 0 },
  ).indices

  return (
    <table
      style={{
        width: 960,
        borderCollapse: 'collapse',
        background: '#ffffff',
        tableLayout: 'fixed',
        fontFamily: FONT,
      }}
    >
      <colgroup>
        {COLS.map((w, i) => (
          <col key={i} style={{ width: w }} />
        ))}
      </colgroup>

      <tbody>
        {/* ── Fila 1: fecha / categoría / asesor ──────────────────────── */}
        <tr>
          <td style={{ ...headerCell, textAlign: 'center' }}>{d.date}</td>
          <td
            colSpan={2}
            style={{
              ...headerCell,
              textAlign: 'center',
              fontSize: 13,
              whiteSpace: 'normal',
              lineHeight: 1.2,
            }}
          >
            {d.category}
          </td>
          <td colSpan={3} style={{ ...headerCell, textAlign: 'left' }}>
            Asesor:{d.asesor ? ` ${d.asesor}` : ''}
          </td>
        </tr>

        {/* ── Fila 2: título vehículo + cabeceras cambio/plazo ────────── */}
        <tr>
          <td colSpan={3} style={titleCell}>
            {d.title}
          </td>
          <td colSpan={2} style={tipoCambioHeader}>
            Tipo $ Cambio
          </td>
          <td style={plazosHeader}>Plazos Pagos</td>
        </tr>

        {/* ── Filas de ítems agrupadas ─────────────────────────────────── */}
        {d.groups.map((g, gi) => {
          const isOfficial = g.accent === 'official'
          const band = bandColor(
            g.accent,
            isOfficial ? 0 : (parallelIndexByGroup[gi] ?? 0),
          )

          return g.items.map((it, ii) => (
            <tr key={`${gi}-${ii}`}>
              <td style={labelCellStyle(band)}>{it.label}</td>
              <td style={valueCellStyle(band)}>{fmtItem(it.value)}</td>
              <td style={descCellStyle(band)}>{it.description}</td>
              {ii === 0 &&
                (isOfficial ? (
                  <>
                    <td rowSpan={g.items.length} style={exchangeCell(band)}>
                      {g.tipoCambio}
                    </td>
                    <td rowSpan={g.items.length} style={exchangeCell(band)}>
                      {fmtRate(g.rate)}
                    </td>
                    <td rowSpan={g.items.length} style={plazoCellStyle(band)}>
                      {g.plazo}
                    </td>
                  </>
                ) : (
                  <>
                    <td
                      rowSpan={g.items.length}
                      colSpan={2}
                      style={exchangeCell(band)}
                    >
                      {g.tipoCambio}
                    </td>
                    <td rowSpan={g.items.length} style={plazoCellStyle(band)}>
                      {g.plazo}
                    </td>
                  </>
                ))}
            </tr>
          ))
        })}

        {/* ── Total dólares + nota + logo ─────────────────────────────── */}
        {(() => {
          const mode = d.exchangeMode ?? 'both'
          const showOfficial = mode === 'official'
          const showBob = d.showBob ?? true
          const usdLabel = showOfficial ? 'TOTAL DÓLARES:' : 'TOTAL DÓLARES:'
          const usdValue = showOfficial
            ? fmtUsd(d.totalUsdOfficial ?? d.totalUsd)
            : fmtUsd(d.totalUsd)
          return (
            <>
              <tr>
                <td style={totalLabelCell}>{usdLabel}</td>
                <td style={totalValueCell}>{usdValue}</td>
                <td colSpan={2} rowSpan={showBob ? 2 : 1} style={totalNoteCell}>
                  {d.totalNote}
                </td>
                <td colSpan={2} rowSpan={showBob ? 2 : 1} style={logoCell}>
                  <BrandLogo logoUrl={d.logoUrl} />
                </td>
              </tr>
              {showBob && (
                <tr>
                  <td style={bobLabelCell}>TOTAL BOLIVIANOS:</td>
                  <td style={bobValueCell}>{fmtBob(d.totalBob)}</td>
                </tr>
              )}
            </>
          )
        })()}

        {/* ── Nota referencial ────────────────────────────────────────── */}
        <tr>
          <td colSpan={6} style={noteCell}>
            {d.disclaimer}
          </td>
        </tr>
      </tbody>
    </table>
  )
}
