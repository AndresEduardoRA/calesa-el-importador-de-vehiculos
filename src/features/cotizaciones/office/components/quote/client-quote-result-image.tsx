import type { CSSProperties } from 'react'
import type { QuoteExportData } from '@/features/share/quote-export'

// ─────────────────────────────────────────────────────────────────────────
// Tarjeta exportable para cotizaciones de OFICINA (venta en plaza).
//
// Un ÚNICO grupo de pago —contado, al TC paralelo— así que no hereda del molde
// de China ni las bandas alternadas ni la rama oficial/paralelo: no hay entre
// qué alternar. Tampoco lleva fila de garantía de participación (eso es de
// subasta USA).
//
// Acento verde propio para que no se confunda de un vistazo con una cotización
// de importación: USA es teal (#31869b) y China navy + dorado. El ámbar quedó
// descartado por chocar con el dorado #E7B717 de China.
// Reutiliza el contrato de datos (`QuoteExportData`).
// ─────────────────────────────────────────────────────────────────────────

// ── Paleta ────────────────────────────────────────────────────────────────
const GREEN = '#1E6B3A' // título del vehículo / cabecera "Tipo $ Cambio"
const GREEN_LIGHT = '#E3F5E9' // banda de ítems / total en dólares
const GREEN_DARK = '#14512B' // total en bolivianos
const YELLOW = '#FFFF00' // cabecera "Plazos Pagos"
const GRAY = '#D8D8D8' // nota del total
const ORANGE = '#F4B183' // valor con `valueAccent: 'orange'` (descuento)
const GRID = '#1a1a1a'
const INK = '#1a1a1a'
const FONT = 'Arial, Helvetica, sans-serif'

// anchos de columna (suman 960) — los mismos que la tarjeta China, para que las
// tres se lean como de la misma familia.
// [etiqueta, valor, descripción, cambio, TC, plazo]
const COLS = [325, 113, 309, 72, 50, 91]

// ── Formato de números ──────────────────────────────────────────────────
const n = (v: number) => Math.round(v).toLocaleString('en-US')
const fmtRate = (v: number) =>
  v.toLocaleString('en-US', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  })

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
  background: GREEN,
  color: '#ffffff',
  fontWeight: 900,
  fontSize: 24,
  letterSpacing: '0.01em',
  textAlign: 'center',
  padding: '8px 14px',
}

const tipoCambioHeader: CSSProperties = {
  ...base,
  background: GREEN,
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

// Celdas de fila. Un solo grupo ⇒ una sola banda; lo único que varía es el
// color del VALOR, que el descuento pinta en naranja vía `valueAccent`.
const labelCell: CSSProperties = {
  ...base,
  background: GREEN_LIGHT,
  color: INK,
  fontSize: 17,
  fontWeight: 400,
}

function valueCellStyle(accent: string | undefined): CSSProperties {
  return {
    ...base,
    background: accent === 'orange' ? ORANGE : GREEN_LIGHT,
    color: INK,
    fontSize: 17,
    fontWeight: 700,
    textAlign: 'right',
    fontVariantNumeric: 'tabular-nums',
    whiteSpace: 'nowrap',
  }
}

const descCell: CSSProperties = {
  ...base,
  background: GREEN_LIGHT,
  color: INK,
  fontSize: 12.5,
  fontWeight: 700,
  lineHeight: 1.2,
}

const exchangeCell: CSSProperties = {
  ...base,
  background: GREEN_LIGHT,
  color: INK,
  fontSize: 14,
  fontWeight: 800,
  textAlign: 'center',
}

const plazoCell: CSSProperties = {
  ...base,
  background: GREEN_LIGHT,
  color: INK,
  fontSize: 13,
  fontWeight: 800,
  textAlign: 'center',
  lineHeight: 1.15,
}

// Totales / notas ──────────────────────────────────────────────────────────
const totalLabelCell: CSSProperties = {
  ...base,
  background: GREEN_LIGHT,
  color: '#111',
  fontSize: 18,
  fontWeight: 900,
  textAlign: 'left',
  padding: '12px 10px',
}

const totalValueCell: CSSProperties = {
  ...base,
  background: GREEN_LIGHT,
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
  background: GREEN_DARK,
  color: '#ffffff',
  fontSize: 16,
  fontWeight: 900,
  textAlign: 'left',
}

const bobValueCell: CSSProperties = {
  ...base,
  background: GREEN_DARK,
  color: '#ffffff',
  fontSize: 16,
  fontWeight: 900,
  textAlign: 'center',
  fontVariantNumeric: 'tabular-nums',
}

const noteCell: CSSProperties = {
  ...base,
  background: GREEN,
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

export function OfficeQuoteExportCard({ data: d }: { data: QuoteExportData }) {
  const hide = d.hideCurrency ?? false
  const fmtItem = (v: number) => (hide ? n(v) : `${n(v)} $`)
  const fmtUsd = (v: number) => (hide ? n(v) : `$${n(v)}`)
  const fmtBob = (v: number) => (hide ? n(v) : `Bs${n(v)}`)
  const showBob = d.showBob ?? true
  // En modo 'both' sí hay dos bolivianos que mostrar (uno por TC), aunque
  // nunca haya dos dólares — ver el docblock original de esta sección.
  const hasOfficialBob = d.exchangeMode === 'both' && d.totalBobOfficial != null
  const totalRowSpan = showBob ? (hasOfficialBob ? 3 : 2) : 1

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

        {/* ── Filas de ítems ───────────────────────────────────────────── */}
        {/*
          Siempre se emiten las TRES celdas de la derecha (tipo de cambio ·
          valor del TC · plazo), a diferencia de China, que en sus grupos
          paralelos funde las dos primeras con colSpan. Mostrar el TC numérico
          es deliberado: es lo que le permite al cliente verificar
          `total dólares × TC = total bolivianos`, una igualdad que acá es
          exacta por construcción (ver `computeOfficeQuote`).
        */}
        {d.groups.map((g, gi) =>
          g.items.map((it, ii) => (
            <tr key={`${gi}-${ii}`}>
              <td style={labelCell}>{it.label}</td>
              <td style={valueCellStyle(it.valueAccent)}>
                {fmtItem(it.value)}
              </td>
              <td style={descCell}>{it.description}</td>
              {ii === 0 && (
                <>
                  <td rowSpan={g.items.length} style={exchangeCell}>
                    {g.tipoCambio}
                  </td>
                  <td rowSpan={g.items.length} style={exchangeCell}>
                    {fmtRate(g.rate)}
                  </td>
                  <td rowSpan={g.items.length} style={plazoCell}>
                    {g.plazo}
                  </td>
                </>
              )}
            </tr>
          )),
        )}

        {/* ── Total dólares + nota + logo ─────────────────────────────── */}
        {/*
          Sin rama "oficial" para el DÓLAR: en una venta a precio cerrado no
          existe un total al tipo de cambio oficial distinto del acordado
          (la tarjeta China conserva un ternario cuyas dos ramas son
          idénticas; acá no se hereda). El BOLIVIANO sí varía según el TC, así
          que en modo 'both' se agrega una segunda fila de Bs (ver
          `hasOfficialBob`) — el único punto donde Oficina desdobla un total.
        */}
        <tr>
          <td style={totalLabelCell}>TOTAL DÓLARES:</td>
          <td style={totalValueCell}>{fmtUsd(d.totalUsd)}</td>
          <td colSpan={2} rowSpan={totalRowSpan} style={totalNoteCell}>
            {d.totalNote}
          </td>
          <td colSpan={2} rowSpan={totalRowSpan} style={logoCell}>
            <BrandLogo logoUrl={d.logoUrl} />
          </td>
        </tr>
        {showBob && (
          <tr>
            <td style={bobLabelCell}>
              {hasOfficialBob
                ? 'TOTAL BOLIVIANOS (PARALELO):'
                : 'TOTAL BOLIVIANOS:'}
            </td>
            <td style={bobValueCell}>{fmtBob(d.totalBob)}</td>
          </tr>
        )}
        {showBob && hasOfficialBob && (
          <tr>
            <td style={bobLabelCell}>TOTAL BOLIVIANOS (OFICIAL):</td>
            <td style={bobValueCell}>
              {fmtBob(d.totalBobOfficial ?? d.totalBob)}
            </td>
          </tr>
        )}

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
