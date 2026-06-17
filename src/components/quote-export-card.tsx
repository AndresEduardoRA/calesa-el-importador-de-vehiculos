import type { CSSProperties } from "react";

// ─────────────────────────────────────────────────────────────────────────
// TIPOS DE DATOS  (CRUD completo: edita / agrega / quita ítems y grupos)
// ─────────────────────────────────────────────────────────────────────────
export type QuoteLineItem = {
  /** Concepto (columna izquierda) */
  label: string;
  /** Monto en USD */
  value: number;
  /** Descripción (columna teal) */
  description: string;
  /** Color de la celda de valor; si omitido usa defaultValueAccent del grupo */
  valueAccent?: "yellow" | "green" | "orange";
};

export type QuoteGroup = {
  items: QuoteLineItem[];
  /** "Paralelo" | "Oficial" */
  tipoCambio: string;
  /** Tipo de cambio numérico, ej. 9.6 / 6.97 */
  rate: number;
  /** Plazo de pago, ej. "2 días" / "7 días" / "3½ a 4 meses" */
  plazo: string;
  /** Acento de color para las celdas de cambio/plazo */
  accent: "parallel" | "official";
  /** Color por defecto para celdas de valor en el grupo */
  defaultValueAccent?: "yellow" | "green" | "orange";
  /** Color de las celdas de tipo de cambio (solo relevante para accent "parallel") */
  exchangeColor?: "yellow" | "green";
  /** Color de la celda de plazo (solo relevante para accent "parallel") */
  plazoColor?: "yellow" | "green";
};

export type QuoteExportData = {
  /** Para nombre del archivo descargado */
  quoteId: string;
  logoUrl?: string | null;
  /** Foto del vehículo — se muestra como banner superior si se provee */
  // vehicleImageUrl?: string | null;
  /** Fecha ya formateada, ej. "Sunday, June 07, 2026" */
  date: string;
  /** Título superior centrado, ej. "COTIZACIÓN HÍBRIDOS Y ELÉCTRICOS" */
  category: string;
  /** Título del vehículo, ej. "2025 TOYOTA COROLLA LE (HIBRIDO)" */
  title: string;
  /** Iniciales / nombre del asesor, ej. "D.B." */
  asesor: string;
  groups: QuoteGroup[];
  /** Total en dólares, ej. 25720 */
  totalUsd: number;
  /** Total en bolivianos, ej. 246910 */
  totalBob: number;
  /** Nota junto al total, ej. "Todo con papeles, fuera de Aduana Nacional (No incluye reparación)" */
  totalNote: string;
  /** Nota referencial inferior */
  disclaimer: string;
  /** Etiqueta de garantía, ej. "15% GARANTIA PARA PARTICIPACION:" */
  garantiaLabel: string;
  /** Monto de garantía en USD, ej. 1500 */
  garantiaValue: number;
};

// ─────────────────────────────────────────────────────────────────────────
// PALETA (extraída de la imagen)
// ─────────────────────────────────────────────────────────────────────────
const NAVY = "#1e3a5f";
const ORANGE = "#f5a623"; // celdas de monto y cambio "Oficial"
const TEAL = "#31869B"; // celdas de descripción
const GREEN = "#92D050"; // cambio/plazo "Paralelo"
const RED = "#C0504D"; // header "Tipo $ Cambio"
const YELLOW_DARK = "#FFFF00"; // header "Plazos Pagos" — amarillo acentuado
const YELLOW = "#ffff99"; // celdas paralelo
const NOTE_BG = "#1F497D"; // barra de nota
const GRID = "#1a1a1a"; // líneas de la planilla
const FONT = "Arial, Helvetica, sans-serif";

// anchos de columna (suman 960)
const COLS = [270, 110, 290, 95, 70, 125];

// ─────────────────────────────────────────────────────────────────────────
// FORMATO DE NÚMEROS  (a la usanza de la imagen)
// ─────────────────────────────────────────────────────────────────────────
const n = (v: number) => Math.round(v).toLocaleString("en-US");
const fmtItem = (v: number) => `${n(v)} $`; // "10,000 $"
const fmtUsd = (v: number) => `$${n(v)}`; // "$25,720"
const fmtBob = (v: number) => `Bs${n(v)}`; // "Bs246,910"

// ─────────────────────────────────────────────────────────────────────────
// ESTILOS DE CELDA
// ─────────────────────────────────────────────────────────────────────────
const base: CSSProperties = {
  border: `1px solid ${GRID}`,
  padding: "5px 10px",
  fontFamily: FONT,
  verticalAlign: "middle",
};

const headerCell: CSSProperties = {
  ...base,
  background: "#ffffff",
  fontWeight: 700,
  fontSize: 15,
  color: "#111",
  whiteSpace: "nowrap",
};

const titleCell: CSSProperties = {
  ...base,
  background: NAVY,
  color: "#ffffff",
  fontWeight: 900,
  fontSize: 24,
  letterSpacing: "0.01em",
  padding: "8px 14px",
};

const tipoCambioHeader: CSSProperties = {
  ...base,
  background: RED,
  color: "#ffffff",
  fontWeight: 800,
  fontSize: 13,
  textAlign: "center",
};

const plazosHeader: CSSProperties = {
  ...base,
  background: YELLOW_DARK,
  color: "#1a1a1a",
  fontWeight: 800,
  fontSize: 13,
  textAlign: "center",
};

function labelCellStyle(accent?: "yellow" | "green" | "orange"): CSSProperties {
  return {
    ...base,
    background:
      accent === "yellow" ? YELLOW : accent === "green" ? GREEN : accent === "orange" ? ORANGE : "#ffffff",
    color: "#1a1a1a",
    fontSize: 17,
    fontWeight: 400,
  };
}

function valueCellStyle(accent?: "yellow" | "green" | "orange"): CSSProperties {
  return {
    ...base,
    background: accent === "yellow" ? YELLOW : accent === "green" ? GREEN : ORANGE,
    color: "#1a1a1a",
    fontSize: 16,
    fontWeight: 700,
    textAlign: "right",
    fontVariantNumeric: "tabular-nums",
    whiteSpace: "nowrap",
  };
}

const descCell: CSSProperties = {
  ...base,
  background: TEAL,
  color: "#ffffff",
  fontSize: 12.5,
  fontWeight: 700,
};

function exchangeCell(accent: QuoteGroup["accent"], exchangeColor?: "yellow" | "green"): CSSProperties {
  return {
    ...base,
    background: accent === "official" ? ORANGE : exchangeColor === "green" ? GREEN : YELLOW,
    color: "#1a1a1a",
    fontSize: 14,
    fontWeight: 800,
    textAlign: "center",
  };
}

function plazoCellStyle(accent: QuoteGroup["accent"], plazoColor?: "yellow" | "green"): CSSProperties {
  return {
    ...base,
    background: accent === "official" ? ORANGE : plazoColor === "yellow" ? YELLOW : GREEN,
    color: "#1a1a1a",
    fontSize: 13,
    fontWeight: 800,
    textAlign: "center",
  };
}

const totalLabelCell: CSSProperties = {
  ...base,
  background: "#ffffff",
  color: "#111",
  fontSize: 19,
  fontWeight: 900,
  textAlign: "center",
  padding: "14px 10px",
};

const totalValueCell: CSSProperties = {
  ...base,
  background: "#ffffff",
  color: "#111",
  fontSize: 19,
  fontWeight: 900,
  textAlign: "center",
  fontVariantNumeric: "tabular-nums",
};

const totalNoteCell: CSSProperties = {
  ...base,
  background: "#ffffff",
  color: "#111",
  fontSize: 14,
  fontWeight: 700,
  textAlign: "center",
  lineHeight: 1.25,
};

const logoCell: CSSProperties = {
  ...base,
  background: "#ffffff",
  textAlign: "center",
};

const noteCell: CSSProperties = {
  ...base,
  background: NOTE_BG,
  color: "#ffffff",
  fontSize: 12.5,
  fontWeight: 700,
  lineHeight: 1.35,
};

const bobLabelCell: CSSProperties = {
  ...base,
  background: "#fde9c8",
  color: "#1a1a1a",
  fontSize: 14,
  fontWeight: 900,
  textAlign: "center",
};

const bobValueCell: CSSProperties = {
  ...base,
  background: "#ffffff",
  color: "#111",
  fontSize: 16,
  fontWeight: 900,
  textAlign: "center",
  fontVariantNumeric: "tabular-nums",
};

const garantiaLabelCell: CSSProperties = {
  ...base,
  background: "#ffffff",
  color: "#111",
  fontSize: 13,
  fontWeight: 800,
  textAlign: "center",
};

const garantiaValueCell: CSSProperties = {
  ...base,
  background: "#ffffff",
  color: "#111",
  fontSize: 16,
  fontWeight: 900,
  textAlign: "center",
  fontVariantNumeric: "tabular-nums",
};

// ─────────────────────────────────────────────────────────────────────────
// LOGO (fallback de marca si no se pasa logoUrl)
// ─────────────────────────────────────────────────────────────────────────
function BrandLogo({ logoUrl }: { logoUrl?: string | null }) {
  if (logoUrl) {
    return (
      <img
        src={logoUrl}
        alt="El Importador"
        style={{ height: 54, objectFit: "contain", display: "inline-block" }}
      />
    );
  }
  return (
    <div
      style={{
        display: "inline-block",
        border: `2px solid ${NAVY}`,
        borderRadius: 4,
        padding: "4px 12px 6px",
        background: "#ffffff",
        textAlign: "center",
        lineHeight: 1,
      }}
    >
      <div
        style={{
          display: "flex",
          alignItems: "center",
          justifyContent: "center",
          gap: 5,
          marginBottom: 3,
        }}
      >
        {/* bandera Bolivia */}
        <span style={{ display: "inline-flex", border: "1px solid #999" }}>
          <span style={{ width: 8, height: 9, background: "#d52b1e" }} />
          <span style={{ width: 8, height: 9, background: "#f9e300" }} />
          <span style={{ width: 8, height: 9, background: "#007a33" }} />
        </span>
        <span
          style={{
            fontFamily: FONT,
            fontSize: 8,
            fontWeight: 700,
            letterSpacing: "0.12em",
            color: "#444",
          }}
        >
          BOLIVIA
        </span>
      </div>
      <div
        style={{
          fontFamily: "Georgia, 'Times New Roman', serif",
          fontSize: 20,
          fontWeight: 700,
          fontStyle: "italic",
          color: NAVY,
        }}
      >
        El Importador
      </div>
      <div
        style={{
          fontFamily: FONT,
          fontSize: 9,
          fontWeight: 600,
          letterSpacing: "0.3em",
          color: "#c0392b",
        }}
      >
        de vehículos
      </div>
    </div>
  );
}

// ─────────────────────────────────────────────────────────────────────────
// COMPONENTE
// ─────────────────────────────────────────────────────────────────────────
export function QuoteExportCard({ data: d }: { data: QuoteExportData }) {
  return (
    // <div style={{ width: 960, fontFamily: FONT, background: "#ffffff" }}>
    //   {d.vehicleImageUrl && (
    //     <img
    //       src={d.vehicleImageUrl}
    //       alt=""
    //       style={{ width: "100%", height: 380, objectFit: "cover", display: "block" }}
    //     />
    //   )}
    <table
      style={{
        width: 960,
        borderCollapse: "collapse",
        background: "#ffffff",
        tableLayout: "fixed",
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
            style={{ ...headerCell, textAlign: "center", fontSize: 16 }}
          >
            {d.category}
          </td>
          <td style={{ ...headerCell, textAlign: "right" }}>Asesor:</td>
          <td
            colSpan={2}
            style={{ ...headerCell, textAlign: "center", fontSize: 18 }}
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
              <td style={labelCellStyle(it.valueAccent ?? g.defaultValueAccent)}>{it.label}</td>
              <td style={valueCellStyle(it.valueAccent ?? g.defaultValueAccent)}>{fmtItem(it.value)}</td>
              <td style={descCell}>{it.description}</td>
              {ii === 0 && (
                <>
                  <td rowSpan={g.items.length} colSpan={2} style={{ ...exchangeCell(g.accent, g.exchangeColor), textAlign: "center" }}>
                    {g.tipoCambio}
                  </td>
                  <td rowSpan={g.items.length} style={plazoCellStyle(g.accent, g.plazoColor)}>
                    {g.plazo}
                  </td>
                </>
              )}
            </tr>
          )),
        )}

        {/* ── Total dólares + nota + logo ──────────────────────────────── */}
        <tr>
          <td style={totalLabelCell}>TOTAL DOLARES:</td>
          <td style={totalValueCell}>{fmtUsd(d.totalUsd)}</td>
          <td style={totalNoteCell}>{d.totalNote}</td>
          <td colSpan={3} style={logoCell}>
            <BrandLogo logoUrl={d.logoUrl} />
          </td>
        </tr>

        {/* ── Nota referencial ─────────────────────────────────────────── */}
        <tr>
          <td colSpan={6} style={noteCell}>
            {d.disclaimer}
          </td>
        </tr>

        {/* ── Total bolivianos + garantía ──────────────────────────────── */}
        <tr>
          <td style={bobLabelCell}>TOTAL APROX. BOLIVIANOS:</td>
          <td style={bobValueCell}>{fmtBob(d.totalBob)}</td>
          <td colSpan={2} style={garantiaLabelCell}>
            {d.garantiaLabel}
          </td>
          <td colSpan={2} style={garantiaValueCell}>
            {fmtUsd(d.garantiaValue)}
          </td>
        </tr>
      </tbody>
    </table>
    // </div>
  );
}
