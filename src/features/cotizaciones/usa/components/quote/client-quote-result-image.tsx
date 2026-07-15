import type { CSSProperties } from 'react'

// ─────────────────────────────────────────────────────────────────────────
// TIPOS DE DATOS  (CRUD completo: edita / agrega / quita ítems y grupos)
// ─────────────────────────────────────────────────────────────────────────
export type QuoteLineItem = {
  /** Concepto (columna izquierda) */
  label: string
  /** Monto en USD */
  value: number
  /** Descripción (columna teal) */
  description: string
  /** Color de la celda de valor; si omitido usa defaultValueAccent del grupo */
  valueAccent?: 'yellow' | 'green' | 'orange'
}

export type QuoteGroup = {
  items: QuoteLineItem[]
  /** "Paralelo" | "Oficial" */
  tipoCambio: string
  /** Tipo de cambio numérico, ej. 9.6 / 6.97 */
  rate: number
  /** Plazo de pago, ej. "2 días" / "7 días" / "3½ a 4 meses" */
  plazo: string
  /** Acento de color para las celdas de cambio/plazo */
  accent: 'parallel' | 'official'
  /** Color por defecto para celdas de valor en el grupo */
  defaultValueAccent?: 'yellow' | 'green' | 'orange'
  /** Color de las celdas de tipo de cambio (solo relevante para accent "parallel") */
  exchangeColor?: 'yellow' | 'green'
  /** Color de la celda de plazo (solo relevante para accent "parallel") */
  plazoColor?: 'yellow' | 'green'
  /** Color de las celdas de descripción del grupo; omitido = teal oscuro */
  descAccent?: 'light'
}

export type QuoteExportData = {
  /** Para nombre del archivo descargado */
  quoteId: string
  logoUrl?: string | null | undefined
  /** Fecha ya formateada, ej. "Sunday, June 07, 2026" */
  date: string
  /** Título superior centrado, ej. "COTIZACIÓN HÍBRIDOS Y ELÉCTRICOS" */
  category: string
  /** Título del vehículo, ej. "2025 TOYOTA COROLLA LE (HIBRIDO)" */
  title: string
  /** Iniciales / nombre del asesor, ej. "D.B." */
  asesor: string
  groups: QuoteGroup[]
  /** Total dólar paralelo */
  totalUsd: number
  /** Total dólar oficial (USD) */
  totalUsdOfficial?: number | undefined
  /** Total dólar unificado */
  totalUnified?: number | undefined
  /** Total en bolivianos */
  totalBob: number
  /** Controla qué filas de total se muestran. Default: 'both' (paralelo + BOB). */
  exchangeMode?: 'official' | 'blue' | 'both' | undefined
  /** Override explícito de si se muestra el total en bolivianos. Si se omite, se deriva de exchangeMode. */
  showBob?: boolean | undefined
  /** Nota junto al total */
  totalNote: string
  /** Nota referencial inferior */
  disclaimer: string
  /** Etiqueta de garantía */
  garantiaLabel: string
  /** Monto de garantía en USD */
  garantiaValue: number
  /** Si es false, oculta la fila de garantía en el export. Default true. */
  showParticipationGuarantee?: boolean | undefined
  /** Modo Live: oculta los símbolos de moneda ($/Bs), conservando el número. */
  hideCurrency?: boolean | undefined
}

// ─────────────────────────────────────────────────────────────────────────
// PALETA (extraída de la imagen del nuevo diseño)
// ─────────────────────────────────────────────────────────────────────────
const TEAL = '#31869b' // título, headers de cambio/plazo, descripciones g1/g3, nota referencial
const TEAL_LIGHT = '#4BACC6' // descripciones g2 (logística)
const PALE_BLUE = '#daeef3' // fondo totalNote, garantía
const GREEN = '#92d050' // grupo 1 (Remate / Fees / Transferencia)
const YELLOW = '#ffff99' // grupo 2 (logística)
const ORANGE = '#ffc000' // grupo 3 (Nacionalización) y cambio "Oficial"
const YELLOW_BRIGHT = '#FFFF00' // fila TOTAL DÓLARES
const MAROON = '#963634' // fila TOTAL BOLIVIANOS
const GRID = '#1a1a1a' // líneas de la planilla
const FONT = 'Arial, Helvetica, sans-serif'

// anchos de columna (suman 960)
const COLS = [270, 110, 290, 95, 70, 125]

// ─────────────────────────────────────────────────────────────────────────
// FORMATO DE NÚMEROS  (a la usanza de la imagen)
// ─────────────────────────────────────────────────────────────────────────
const n = (v: number) => Math.round(v).toLocaleString('en-US')

// ─────────────────────────────────────────────────────────────────────────
// ESTILOS DE CELDA
// ─────────────────────────────────────────────────────────────────────────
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
  background: TEAL,
  color: '#ffffff',
  fontWeight: 900,
  fontSize: 24,
  textAlign: 'center',
  letterSpacing: '0.01em',
  padding: '8px 14px',
}

const tipoCambioHeader: CSSProperties = {
  ...base,
  background: TEAL,
  color: '#ffffff',
  fontWeight: 800,
  fontSize: 13,
  textAlign: 'center',
}

const plazosHeader: CSSProperties = {
  ...base,
  background: TEAL,
  color: '#ffffff',
  fontWeight: 800,
  fontSize: 13,
  textAlign: 'center',
}

function labelCellStyle(accent?: 'yellow' | 'green' | 'orange'): CSSProperties {
  return {
    ...base,
    background:
      accent === 'yellow'
        ? YELLOW
        : accent === 'green'
          ? GREEN
          : accent === 'orange'
            ? ORANGE
            : '#ffffff',
    color: '#1a1a1a',
    fontSize: 17,
    fontWeight: 400,
  }
}

function valueCellStyle(accent?: 'yellow' | 'green' | 'orange'): CSSProperties {
  return {
    ...base,
    background:
      accent === 'yellow' ? YELLOW : accent === 'green' ? GREEN : ORANGE,
    color: '#1a1a1a',
    fontSize: 16,
    fontWeight: 700,
    textAlign: 'right',
    fontVariantNumeric: 'tabular-nums',
    whiteSpace: 'nowrap',
  }
}

function descCellStyle(accent?: 'light'): CSSProperties {
  return {
    ...base,
    background: accent === 'light' ? TEAL_LIGHT : TEAL,
    color: accent === 'light' ? '#1a1a1a' : '#ffffff',
    fontSize: 12.5,
    fontWeight: 700,
  }
}

function exchangeCell(
  accent: QuoteGroup['accent'],
  exchangeColor?: 'yellow' | 'green',
): CSSProperties {
  return {
    ...base,
    background:
      accent === 'official'
        ? ORANGE
        : exchangeColor === 'green'
          ? GREEN
          : YELLOW,
    color: '#1a1a1a',
    fontSize: 14,
    fontWeight: 800,
    textAlign: 'center',
  }
}

function plazoCellStyle(
  accent: QuoteGroup['accent'],
  plazoColor?: 'yellow' | 'green',
): CSSProperties {
  return {
    ...base,
    background:
      accent === 'official' ? ORANGE : plazoColor === 'yellow' ? YELLOW : GREEN,
    color: '#1a1a1a',
    fontSize: 13,
    fontWeight: 800,
    textAlign: 'center',
  }
}

const totalLabelCell: CSSProperties = {
  ...base,
  background: YELLOW_BRIGHT,
  color: '#111',
  fontSize: 19,
  fontWeight: 900,
  textAlign: 'center',
  padding: '14px 10px',
}

const totalValueCell: CSSProperties = {
  ...base,
  background: YELLOW_BRIGHT,
  color: '#111',
  fontSize: 19,
  fontWeight: 900,
  textAlign: 'center',
  fontVariantNumeric: 'tabular-nums',
}

const totalNoteCell: CSSProperties = {
  ...base,
  background: PALE_BLUE,
  color: '#111',
  fontSize: 14,
  fontWeight: 700,
  textAlign: 'center',
  lineHeight: 1.25,
}

const logoCell: CSSProperties = {
  ...base,
  background: '#ffffff',
  textAlign: 'center',
}

const noteCell: CSSProperties = {
  ...base,
  background: TEAL,
  color: '#ffffff',
  fontSize: 12.5,
  fontWeight: 700,
  lineHeight: 1.35,
}

const bobLabelCell: CSSProperties = {
  ...base,
  background: MAROON,
  color: '#ffffff',
  fontSize: 14,
  fontWeight: 900,
  textAlign: 'center',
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

const emptyCell: CSSProperties = {
  ...base,
  background: '#ffffff',
}

const garantiaLabelCell: CSSProperties = {
  ...base,
  background: PALE_BLUE,
  color: '#111',
  fontSize: 13,
  fontWeight: 800,
  textAlign: 'center',
}

const garantiaValueCell: CSSProperties = {
  ...base,
  background: PALE_BLUE,
  color: '#111',
  fontSize: 16,
  fontWeight: 900,
  textAlign: 'center',
  fontVariantNumeric: 'tabular-nums',
}

// ─────────────────────────────────────────────────────────────────────────
// LOGO (fallback de marca si no se pasa logoUrl)
// ─────────────────────────────────────────────────────────────────────────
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
export function QuoteExportCard({ data: d }: { data: QuoteExportData }) {
  const hide = d.hideCurrency ?? false
  const fmtItem = (v: number) => (hide ? n(v) : `${n(v)} $`)
  const fmtUsd = (v: number) => (hide ? n(v) : `$${n(v)}`)
  const fmtBob = (v: number) => (hide ? n(v) : `Bs${n(v)}`)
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
          <td style={headerCell}>{d.date}</td>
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
          <td style={{ ...headerCell, textAlign: 'right' }}>Asesor:</td>
          <td
            colSpan={2}
            style={{ ...headerCell, textAlign: 'center', fontSize: 18 }}
          >
            {d.asesor}
          </td>
        </tr>

        {/* ── Fila 2: título vehículo + headers de cambio/plazo ───────── */}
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
        {d.groups.map((g, gi) =>
          g.items.map((it, ii) => (
            <tr key={`${gi}-${ii}`}>
              <td
                style={labelCellStyle(it.valueAccent ?? g.defaultValueAccent)}
              >
                {it.label}
              </td>
              <td
                style={valueCellStyle(it.valueAccent ?? g.defaultValueAccent)}
              >
                {fmtItem(it.value)}
              </td>
              <td style={descCellStyle(g.descAccent)}>{it.description}</td>
              {ii === 0 && (
                <>
                  <td
                    rowSpan={g.items.length}
                    colSpan={2}
                    style={{
                      ...exchangeCell(g.accent, g.exchangeColor),
                      textAlign: 'center',
                    }}
                  >
                    {g.tipoCambio}
                  </td>
                  <td
                    rowSpan={g.items.length}
                    style={plazoCellStyle(g.accent, g.plazoColor)}
                  >
                    {g.plazo}
                  </td>
                </>
              )}
            </tr>
          )),
        )}

        {/* ── Filas de totales según exchangeMode ── */}
        {(() => {
          const mode = d.exchangeMode ?? 'both'
          const showBlue = mode === 'both' || mode === 'blue'
          const showOfficial = mode === 'official'
          const showBob = d.showBob ?? mode === 'both'

          const totalRows = [
            showBlue && {
              label: 'TOTAL DÓLARES:',
              value: fmtUsd(d.totalUsd),
              style: totalValueCell,
              labelStyle: totalLabelCell,
            },
            showOfficial && {
              label: 'TOTAL DÓLARES:',
              value: fmtUsd(d.totalUsdOfficial ?? d.totalUsd),
              style: totalValueCell,
              labelStyle: totalLabelCell,
            },
            showBob && {
              label: 'TOTAL BOLIVIANOS:',
              value: fmtBob(d.totalBob),
              style: bobValueCell,
              labelStyle: bobLabelCell,
            },
          ].filter(Boolean) as {
            label: string
            value: string
            style: CSSProperties
            labelStyle: CSSProperties
          }[]

          return totalRows.map((row, i) => (
            <tr key={row.label}>
              <td style={row.labelStyle}>{row.label}</td>
              <td style={row.style}>{row.value}</td>
              {i === 0 && (
                <>
                  <td rowSpan={totalRows.length} style={totalNoteCell}>
                    {d.totalNote}
                  </td>
                  <td rowSpan={totalRows.length} colSpan={3} style={logoCell}>
                    <BrandLogo logoUrl={d.logoUrl} />
                  </td>
                </>
              )}
            </tr>
          ))
        })()}

        {/* ── Nota referencial (ancho completo, fondo teal) ────────────── */}
        <tr>
          <td colSpan={6} style={noteCell}>
            {d.disclaimer}
          </td>
        </tr>

        {/* ── Garantía ─────────────────────────────────────────────────── */}
        {d.showParticipationGuarantee !== false && (
          <tr>
            <td colSpan={2} style={emptyCell} />
            <td colSpan={2} style={garantiaLabelCell}>
              {d.garantiaLabel}
            </td>
            <td colSpan={2} style={garantiaValueCell}>
              {fmtUsd(d.garantiaValue)}
            </td>
          </tr>
        )}
      </tbody>
    </table>
  )
}
