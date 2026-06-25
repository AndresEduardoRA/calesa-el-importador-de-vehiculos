import type { CSSProperties } from "react";
import type { QuoteExportData, QuoteGroup } from "@/components/quote-export-card";

// ─────────────────────────────────────────────────────────────────────────
// Tarjeta exportable para cotizaciones CHINA.
// Espejo visual del export card de USA (`quote-export-card.tsx`), pero en su
// propio archivo para poder evolucionar de forma independiente sin tocar el
// de USA. Reutiliza el contrato de datos (`QuoteExportData`).
// ─────────────────────────────────────────────────────────────────────────

// ── Paleta ────────────────────────────────────────────────────────────────
const TEAL = "#31869b";
const TEAL_LIGHT = "#4BACC6";
const PALE_BLUE = "#daeef3";
const GREEN = "#92d050";
const YELLOW = "#ffff99";
const ORANGE = "#ffc000";
const YELLOW_BRIGHT = "#FFFF00";
const MAROON = "#963634";
const GRID = "#1a1a1a";
const FONT = "Arial, Helvetica, sans-serif";

// anchos de columna (suman 960)
const COLS = [270, 110, 290, 95, 70, 125];

// ── Formato de números ──────────────────────────────────────────────────
const n = (v: number) => Math.round(v).toLocaleString("en-US");
const fmtItem = (v: number) => `${n(v)} $`;
const fmtUsd = (v: number) => `$${n(v)}`;
const fmtBob = (v: number) => `Bs${n(v)}`;

// ── Estilos de celda ────────────────────────────────────────────────────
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
  background: TEAL,
  color: "#ffffff",
  fontWeight: 900,
  fontSize: 24,
  letterSpacing: "0.01em",
  padding: "8px 14px",
};

const tipoCambioHeader: CSSProperties = {
  ...base,
  background: TEAL,
  color: "#ffffff",
  fontWeight: 800,
  fontSize: 13,
  textAlign: "center",
};

const plazosHeader: CSSProperties = {
  ...base,
  background: TEAL,
  color: "#ffffff",
  fontWeight: 800,
  fontSize: 13,
  textAlign: "center",
};

function labelCellStyle(accent?: "yellow" | "green" | "orange"): CSSProperties {
  return {
    ...base,
    background:
      accent === "yellow"
        ? YELLOW
        : accent === "green"
          ? GREEN
          : accent === "orange"
            ? ORANGE
            : "#ffffff",
    color: "#1a1a1a",
    fontSize: 17,
    fontWeight: 400,
  };
}

function valueCellStyle(accent?: "yellow" | "green" | "orange"): CSSProperties {
  return {
    ...base,
    background:
      accent === "yellow" ? YELLOW : accent === "green" ? GREEN : ORANGE,
    color: "#1a1a1a",
    fontSize: 16,
    fontWeight: 700,
    textAlign: "right",
    fontVariantNumeric: "tabular-nums",
    whiteSpace: "nowrap",
  };
}

function descCellStyle(accent?: "light"): CSSProperties {
  return {
    ...base,
    background: accent === "light" ? TEAL_LIGHT : TEAL,
    color: accent === "light" ? "#1a1a1a" : "#ffffff",
    fontSize: 12.5,
    fontWeight: 700,
  };
}

function exchangeCell(
  accent: QuoteGroup["accent"],
  exchangeColor?: "yellow" | "green",
): CSSProperties {
  return {
    ...base,
    background:
      accent === "official"
        ? ORANGE
        : exchangeColor === "green"
          ? GREEN
          : YELLOW,
    color: "#1a1a1a",
    fontSize: 14,
    fontWeight: 800,
    textAlign: "center",
  };
}

function plazoCellStyle(
  accent: QuoteGroup["accent"],
  plazoColor?: "yellow" | "green",
): CSSProperties {
  return {
    ...base,
    background:
      accent === "official" ? ORANGE : plazoColor === "yellow" ? YELLOW : GREEN,
    color: "#1a1a1a",
    fontSize: 13,
    fontWeight: 800,
    textAlign: "center",
  };
}

const totalLabelCell: CSSProperties = {
  ...base,
  background: YELLOW_BRIGHT,
  color: "#111",
  fontSize: 19,
  fontWeight: 900,
  textAlign: "center",
  padding: "14px 10px",
};

const totalValueCell: CSSProperties = {
  ...base,
  background: YELLOW_BRIGHT,
  color: "#111",
  fontSize: 19,
  fontWeight: 900,
  textAlign: "center",
  fontVariantNumeric: "tabular-nums",
};

const totalNoteCell: CSSProperties = {
  ...base,
  background: PALE_BLUE,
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
  background: TEAL,
  color: "#ffffff",
  fontSize: 12.5,
  fontWeight: 700,
  lineHeight: 1.35,
};

const bobLabelCell: CSSProperties = {
  ...base,
  background: MAROON,
  color: "#ffffff",
  fontSize: 14,
  fontWeight: 900,
  textAlign: "center",
};

const bobValueCell: CSSProperties = {
  ...base,
  background: MAROON,
  color: "#ffffff",
  fontSize: 16,
  fontWeight: 900,
  textAlign: "center",
  fontVariantNumeric: "tabular-nums",
};

const emptyCell: CSSProperties = {
  ...base,
  background: "#ffffff",
};

const garantiaLabelCell: CSSProperties = {
  ...base,
  background: PALE_BLUE,
  color: "#111",
  fontSize: 13,
  fontWeight: 800,
  textAlign: "center",
};

const garantiaValueCell: CSSProperties = {
  ...base,
  background: PALE_BLUE,
  color: "#111",
  fontSize: 16,
  fontWeight: 900,
  textAlign: "center",
  fontVariantNumeric: "tabular-nums",
};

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
}

// ─────────────────────────────────────────────────────────────────────────
// COMPONENTE
// ─────────────────────────────────────────────────────────────────────────
export function ChinaQuoteExportCard({ data: d }: { data: QuoteExportData }) {
  return (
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
            style={{
              ...headerCell,
              textAlign: "center",
              fontSize: 13,
              whiteSpace: "normal",
              lineHeight: 1.2,
            }}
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
              <td style={labelCellStyle(it.valueAccent ?? g.defaultValueAccent)}>
                {it.label}
              </td>
              <td style={valueCellStyle(it.valueAccent ?? g.defaultValueAccent)}>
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
                      textAlign: "center",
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

        {/* ── Total dólares + nota + logo ─────────────────────────────── */}
        <tr>
          <td style={totalLabelCell}>TOTAL DOLARES:</td>
          <td style={totalValueCell}>{fmtUsd(d.totalUsd)}</td>
          <td rowSpan={2} style={totalNoteCell}>
            {d.totalNote}
          </td>
          <td rowSpan={2} colSpan={3} style={logoCell}>
            <BrandLogo logoUrl={d.logoUrl} />
          </td>
        </tr>

        {/* ── Total bolivianos ────────────────────────────────────────── */}
        <tr>
          <td style={bobLabelCell}>TOTAL BOLIVIANOS:</td>
          <td style={bobValueCell}>{fmtBob(d.totalBob)}</td>
        </tr>

        {/* ── Nota referencial ────────────────────────────────────────── */}
        <tr>
          <td colSpan={6} style={noteCell}>
            {d.disclaimer}
          </td>
        </tr>

        {/* ── Garantía ────────────────────────────────────────────────── */}
        <tr>
          <td colSpan={2} style={emptyCell} />
          <td colSpan={2} style={garantiaLabelCell}>
            {d.garantiaLabel}
          </td>
          <td colSpan={2} style={garantiaValueCell}>
            {fmtUsd(d.garantiaValue)}
          </td>
        </tr>
      </tbody>
    </table>
  );
}
