import { fmtUsd, fmtBob } from "@/lib/utils";

export type QuoteExportData = {
  logoUrl?: string | null;
  quoteId: string;
  createdAt: string;
  createdByHandle: string | null;
  createdByName: string | null;
  vehicle: {
    name: string;
    lot: string;
    year: number | null;
    image_url: string | null;
  } | null;
  lead: { full_name: string } | null;
  auction: number;
  fob_or_msrp: number;
  crane: number;
  transport: number;
  commission: number;
  documentation: number;
  hybrid_export_cost: number;
  blue_dollar: number;
  official_dollar: number;
  computed_fees: number | null;
  computed_transfer_usa: number | null;
  computed_cif: number | null;
  computed_tax_ga: number | null;
  computed_tax_iva: number | null;
  computed_tax_ice: number | null;
  computed_tax_total: number | null;
  computed_policy: number | null;
  computed_total_usd: number | null;
  computed_total_bob: number | null;
  computed_total_usd_blue: number | null;
};

// ── shared style tokens ────────────────────────────────────────────────────
const DARK = "#1e3a5f";
const GOLD = "#c8a002";
const LIGHT_BG = "#f7f9fb";
const BORDER = "#dde3ea";
const FONT = "Arial, Helvetica, sans-serif";
const FONT_HEADING = "Georgia, 'Times New Roman', serif";

// ── payment period accent colors ───────────────────────────────────────────
// 2 días → amber (urgente, paralelo)
const P2_COLOR = "#b45309"; // amber-700
const P2_BG = "#fffbeb";
const P2_BORDER = "#fcd34d";
// 7 días → teal (paralelo)
const P7_COLOR = "#0f766e"; // teal-700
const P7_BG = "#f0fdfa";
const P7_BORDER = "#5eead4";
// póliza → dark navy (oficial)
const PP_COLOR = DARK;
const PP_BG = "#eff6ff";
const PP_BORDER = "#93c5fd";

function fmt(n: number | null | undefined): string {
  if (n == null || n === 0) return "—";
  return fmtUsd(n);
}

function initials(name: string): string {
  return name
    .split(" ")
    .slice(0, 2)
    .map((w) => w[0])
    .join("")
    .toUpperCase();
}

/** Encabezado de columna con badge de plazo y tipo de cambio */
function ColTitle({
  children,
  badge,
  badgeBg,
  badgeColor,
  accentColor,
  tcLabel,
}: {
  children: string;
  badge: string;
  badgeBg: string;
  badgeColor: string;
  accentColor: string;
  tcLabel: string;
}) {
  return (
    <div
      style={{
        marginBottom: 10,
        paddingBottom: 8,
        borderBottom: `2px solid ${accentColor}`,
      }}
    >
      {/* plazo badge */}
      <span
        style={{
          display: "inline-block",
          background: badgeBg,
          color: badgeColor,
          fontSize: 9,
          fontWeight: 700,
          letterSpacing: "0.08em",
          textTransform: "uppercase",
          padding: "2px 8px",
          borderRadius: 10,
          border: `1px solid ${accentColor}`,
          fontFamily: FONT,
          marginBottom: 5,
        }}
      >
        {badge}
      </span>
      {/* col label */}
      <div
        style={{
          fontSize: 9,
          fontWeight: 700,
          letterSpacing: "0.1em",
          textTransform: "uppercase",
          color: "#8fa3b1",
          fontFamily: FONT,
        }}
      >
        {children}
      </div>
      {/* tipo de cambio label */}
      <div
        style={{
          fontSize: 9,
          color: badgeColor,
          fontWeight: 600,
          fontFamily: FONT,
          marginTop: 1,
        }}
      >
        {tcLabel}
      </div>
    </div>
  );
}

function Row({
  label,
  value,
  highlight = false,
}: {
  label: string;
  value: string;
  highlight?: boolean;
}) {
  return (
    <div
      style={{
        display: "flex",
        justifyContent: "space-between",
        alignItems: "baseline",
        padding: "4px 0",
        borderBottom: "1px solid #f0f3f5",
      }}
    >
      <span
        style={{
          fontSize: 11,
          color: highlight ? "#1a202c" : "#4a5568",
          fontWeight: highlight ? 700 : 400,
          fontFamily: FONT,
        }}
      >
        {label}
      </span>
      <span
        style={{
          fontSize: 11,
          color: highlight ? DARK : "#1a202c",
          fontWeight: 700,
          fontVariantNumeric: "tabular-nums",
          fontFamily: FONT,
        }}
      >
        {value}
      </span>
    </div>
  );
}

function TotalBlock({
  label,
  value,
  sub,
  gold = false,
}: {
  label: string;
  value: string;
  sub: string;
  gold?: boolean;
}) {
  return (
    <div
      style={{
        flex: 1,
        padding: "14px 18px",
        borderRight: `1px solid ${BORDER}`,
      }}
    >
      <div
        style={{
          fontSize: 9,
          fontWeight: 700,
          textTransform: "uppercase",
          letterSpacing: "0.1em",
          color: "#8fa3b1",
          marginBottom: 3,
          fontFamily: FONT,
        }}
      >
        {label}
      </div>
      <div
        style={{
          fontSize: 22,
          fontWeight: 900,
          color: gold ? GOLD : DARK,
          lineHeight: 1,
          fontFamily: FONT_HEADING,
          fontVariantNumeric: "tabular-nums",
        }}
      >
        {value}
      </div>
      <div
        style={{
          fontSize: 9,
          color: "#8fa3b1",
          marginTop: 3,
          fontFamily: FONT,
        }}
      >
        {sub}
      </div>
    </div>
  );
}

export function QuoteExportCard({ data: d }: { data: QuoteExportData }) {
  const shortId = d.quoteId.slice(0, 8).toUpperCase();
  const date = new Date(d.createdAt).toLocaleDateString("es-BO", {
    day: "2-digit",
    month: "short",
    year: "numeric",
  });

  const vehicleLabel = d.vehicle
    ? `${d.vehicle.name}${d.vehicle.year ? ` (${d.vehicle.year})` : ""}`
    : null;

  const advisorLine = d.createdByHandle
    ? `@${d.createdByHandle}`
    : (d.createdByName ?? "Asesor");

  return (
    <div
      style={{
        width: 960,
        backgroundColor: "#ffffff",
        fontFamily: FONT,
        color: "#1a1a1a",
        borderRadius: 12,
        overflow: "hidden",
        border: `1px solid ${BORDER}`,
      }}
    >
      {/* ── CLIENT BAR ──────────────────────────────────────────────────── */}
      {d.lead && (
        <div
          style={{
            background: "#eef4fa",
            borderBottom: `1px solid ${BORDER}`,
            padding: "7px 18px",
            display: "flex",
            alignItems: "center",
            gap: 10,
          }}
        >
          <div
            style={{
              width: 28,
              height: 28,
              borderRadius: "50%",
              background: DARK,
              display: "flex",
              alignItems: "center",
              justifyContent: "center",
              fontSize: 10,
              fontWeight: 700,
              color: "#f5c842",
              flexShrink: 0,
              fontFamily: FONT,
            }}
          >
            {initials(d.lead.full_name)}
          </div>
          <div>
            <div
              style={{
                fontSize: 12,
                fontWeight: 700,
                color: DARK,
                fontFamily: FONT,
              }}
            >
              {d.lead.full_name}
            </div>
            <div style={{ fontSize: 9, color: "#8fa3b1", fontFamily: FONT }}>
              Cliente · Cotización personalizada
            </div>
          </div>
          <div style={{ marginLeft: "auto" }}>
            <span
              style={{
                background: "#dce8f5",
                color: DARK,
                fontSize: 9,
                fontWeight: 700,
                padding: "2px 8px",
                borderRadius: 10,
                letterSpacing: "0.06em",
                textTransform: "uppercase",
                fontFamily: FONT,
              }}
            >
              Cotización referencial
            </span>
          </div>
        </div>
      )}

      {/* ── TOP: vehicle photo + dark header panel ──────────────────────── */}
      <div style={{ display: "flex", height: 210 }}>
        {d.vehicle?.image_url && (
          <div
            style={{
              width: 300,
              flexShrink: 0,
              position: "relative",
              overflow: "hidden",
              background: "linear-gradient(135deg, #1a1a2e, #16213e)",
            }}
          >
            <img
              src={d.vehicle.image_url}
              alt={vehicleLabel ?? "Vehículo"}
              style={{
                width: "100%",
                height: "100%",
                objectFit: "cover",
                display: "block",
                opacity: 0.92,
              }}
            />
            <div
              style={{
                position: "absolute",
                inset: 0,
                background:
                  "linear-gradient(90deg, transparent 55%, #1e3a5f 100%)",
              }}
            />
            <div
              style={{
                position: "absolute",
                top: 10,
                left: 10,
                background: "rgba(0,0,0,0.6)",
                color: "#f5c842",
                fontSize: 9,
                fontWeight: 700,
                letterSpacing: "0.1em",
                textTransform: "uppercase",
                padding: "3px 8px",
                borderRadius: 4,
                border: "1px solid rgba(245,200,66,0.35)",
                fontFamily: FONT,
              }}
            >
              Lote #{d.vehicle.lot}
            </div>
          </div>
        )}

        <div
          style={{
            flex: 1,
            background: `linear-gradient(135deg, ${DARK} 0%, #0d2137 100%)`,
            display: "flex",
            flexDirection: "column",
            justifyContent: "space-between",
            padding: "18px 24px",
            position: "relative",
            overflow: "hidden",
          }}
        >
          <div
            style={{
              position: "absolute",
              right: -20,
              top: -20,
              width: 140,
              height: 140,
              borderRadius: "50%",
              background: "rgba(255,255,255,0.04)",
            }}
          />
          <div
            style={{
              position: "absolute",
              right: 30,
              bottom: -30,
              width: 90,
              height: 90,
              borderRadius: "50%",
              background: "rgba(255,255,255,0.03)",
            }}
          />

          <div style={{ position: "relative" }}>
            <div
              style={{
                display: "inline-block",
                background: "#ffffff",
                borderRadius: 6,
                padding: "5px 10px",
                lineHeight: 0,
              }}
            >
              {d.logoUrl && (
                <img
                  src={d.logoUrl}
                  alt="El Importador"
                  style={{ height: 30, display: "block", objectFit: "contain" }}
                />
              )}
            </div>
          </div>

          <div style={{ position: "relative" }}>
            {vehicleLabel ? (
              <>
                <div
                  style={{
                    fontSize: 26,
                    fontWeight: 900,
                    color: "#ffffff",
                    lineHeight: 1.1,
                    letterSpacing: "-0.02em",
                    fontFamily: FONT_HEADING,
                  }}
                >
                  {vehicleLabel}
                </div>
                <div
                  style={{
                    fontSize: 11,
                    color: "rgba(255,255,255,0.45)",
                    marginTop: 3,
                    fontFamily: FONT,
                    fontWeight: 300,
                  }}
                >
                  Importación USA → Bolivia
                </div>
              </>
            ) : (
              <div
                style={{
                  fontSize: 20,
                  fontWeight: 700,
                  color: "#ffffff",
                  fontFamily: FONT_HEADING,
                }}
              >
                Cotización de importación
              </div>
            )}
          </div>

          <div
            style={{
              display: "flex",
              gap: 8,
              flexWrap: "wrap",
              position: "relative",
            }}
          >
            {[
              { icon: "📅", label: date },
              ...(d.blue_dollar > 0
                ? [{ icon: "🇺🇸", label: `Paralelo: ${d.blue_dollar} BOB` }]
                : []),
              ...(d.official_dollar > 0
                ? [{ icon: "🏦", label: `Oficial: ${d.official_dollar} BOB` }]
                : []),
            ].map((p, i) => (
              <div
                key={i}
                style={{
                  background: "rgba(255,255,255,0.08)",
                  border: "1px solid rgba(255,255,255,0.12)",
                  borderRadius: 20,
                  padding: "3px 10px",
                  fontSize: 10,
                  color: "rgba(255,255,255,0.75)",
                  display: "flex",
                  alignItems: "center",
                  gap: 5,
                  fontFamily: FONT,
                }}
              >
                <span>{p.icon}</span>
                <span>{p.label}</span>
              </div>
            ))}
          </div>

          <div
            style={{
              fontSize: 9,
              color: "rgba(255,255,255,0.3)",
              letterSpacing: "0.08em",
              textTransform: "uppercase",
              fontFamily: FONT,
              position: "relative",
            }}
          >
            Cotización #{shortId} · Referencial
          </div>
        </div>
      </div>

      {/* ── BODY: 3 columns por plazo de pago ───────────────────────────── */}
      <div style={{ display: "flex", borderTop: `1px solid ${BORDER}` }}>
        {/* ── Col 1: Pago en 2 días (paralelo) ────────────────────────── */}
        <div
          style={{
            flex: 1,
            padding: "14px 16px",
            borderRight: `1px solid ${BORDER}`,
            background: "#fff",
          }}
        >
          <ColTitle
            badge="Pago en 2 días"
            badgeBg={P2_BG}
            badgeColor={P2_COLOR}
            accentColor={P2_BORDER}
            tcLabel="T/C paralelo"
          >
            Compra en subasta
          </ColTitle>
          <Row label="Remate / Subasta" value={fmt(d.auction)} />
          <Row label="Fees de subasta" value={fmt(d.computed_fees)} />
          <Row
            label="Transferencia a USA"
            value={fmt(d.computed_transfer_usa)}
          />
        </div>

        {/* ── Col 2: Pago en 7 días (paralelo) ────────────────────────── */}
        <div
          style={{
            flex: 1,
            padding: "14px 16px",
            borderRight: `1px solid ${BORDER}`,
            background: "#fff",
          }}
        >
          <ColTitle
            badge="Pago en 7 días"
            badgeBg={P7_BG}
            badgeColor={P7_COLOR}
            accentColor={P7_BORDER}
            tcLabel="T/C paralelo"
          >
            Logística &amp; Servicios
          </ColTitle>
          <Row label="Grúa" value={fmt(d.crane)} />
          <Row label="Transporte" value={fmt(d.transport)} />
          {d.hybrid_export_cost > 0 && (
            <Row label="Recargo híbrido" value={fmt(d.hybrid_export_cost)} />
          )}
          <Row label="Comisión de gestión" value={fmt(d.commission)} />
          <Row label="Documentación (AP+IBM)" value={fmt(d.documentation)} />
        </div>

        {/* ── Col 3: Póliza — 4 a 4.5 meses (oficial) ─────────────────── */}
        <div
          style={{
            flex: 1,
            padding: "14px 16px",
            background: "#fff",
          }}
        >
          <ColTitle
            badge="Póliza: 4 – 4½ meses"
            badgeBg={PP_BG}
            badgeColor={PP_COLOR}
            accentColor={PP_BORDER}
            tcLabel="T/C oficial"
          >
            Aduana &amp; Impuestos
          </ColTitle>
          <Row label="Seguro (CIF)" value={fmt(d.computed_cif)} />
          <Row label="Póliza de despacho" value={fmt(d.computed_policy)} />
          <Row label="GA (Gravamen Aduanero)" value={fmt(d.computed_tax_ga)} />
          <Row label="IVA" value={fmt(d.computed_tax_iva)} />
          {d.computed_tax_ice != null && d.computed_tax_ice > 0 && (
            <Row label="ICE" value={fmt(d.computed_tax_ice)} />
          )}
          <Row
            label="Total impuestos"
            value={fmt(d.computed_tax_total)}
            highlight
          />

          {/* proceso info box — moved from col 2, slimmed down */}
          <div
            style={{
              marginTop: 10,
              background: LIGHT_BG,
              borderRadius: 6,
              padding: "8px 10px",
              borderLeft: `3px solid ${DARK}`,
            }}
          >
            <div
              style={{
                fontSize: 9,
                fontWeight: 700,
                color: DARK,
                textTransform: "uppercase",
                letterSpacing: "0.08em",
                marginBottom: 3,
                fontFamily: FONT,
              }}
            >
              ✓ Todo con papeles — Fuera de Aduana
            </div>
            <div
              style={{
                fontSize: 9,
                color: "#8fa3b1",
                fontFamily: FONT,
              }}
            >
              No incluye reparaciones
            </div>
          </div>
        </div>
      </div>

      {/* ── FOOTER: totals + advisor ─────────────────────────────────────── */}
      <div
        style={{
          display: "flex",
          borderTop: `2px solid ${DARK}`,
          background: LIGHT_BG,
        }}
      >
        <TotalBlock
          label="Total USD"
          value={fmt(d.computed_total_usd)}
          sub="Dólares americanos (oficial)"
        />
        <TotalBlock
          label="Total USD paralelo"
          value={fmt(d.computed_total_usd_blue)}
          sub={`Al cambio paralelo ${d.blue_dollar} BOB`}
        />
        <div
          style={{
            flex: 1,
            padding: "14px 18px",
            borderRight: `1px solid ${BORDER}`,
          }}
        >
          <div
            style={{
              fontSize: 9,
              fontWeight: 700,
              textTransform: "uppercase",
              letterSpacing: "0.1em",
              color: "#8fa3b1",
              marginBottom: 3,
              fontFamily: FONT,
            }}
          >
            Total BOB
          </div>
          <div
            style={{
              fontSize: 22,
              fontWeight: 900,
              color: GOLD,
              lineHeight: 1,
              fontFamily: FONT_HEADING,
              fontVariantNumeric: "tabular-nums",
            }}
          >
            {fmtBob(d.computed_total_bob)}
          </div>
          <div
            style={{
              fontSize: 9,
              color: "#8fa3b1",
              marginTop: 3,
              fontFamily: FONT,
            }}
          >
            Bolivianos · cambio paralelo {d.blue_dollar}
          </div>
        </div>

        <div
          style={{
            minWidth: 140,
            padding: "14px 18px",
            background: DARK,
            display: "flex",
            flexDirection: "column",
            justifyContent: "center",
            alignItems: "flex-end",
            gap: 2,
          }}
        >
          <div
            style={{
              fontSize: 9,
              color: "rgba(255,255,255,0.45)",
              letterSpacing: "0.08em",
              textTransform: "uppercase",
              fontFamily: FONT,
            }}
          >
            Asesor
          </div>
          <div
            style={{
              fontSize: 17,
              fontWeight: 900,
              color: "#f5c842",
              letterSpacing: "0.02em",
              fontFamily: FONT_HEADING,
              textAlign: "right",
            }}
          >
            {advisorLine}
          </div>
          {d.createdByHandle && d.createdByName && (
            <div
              style={{
                fontSize: 10,
                color: "rgba(255,255,255,0.5)",
                fontFamily: FONT,
                textAlign: "right",
              }}
            >
              {d.createdByName}
            </div>
          )}
          <div
            style={{
              fontSize: 9,
              color: "rgba(255,255,255,0.25)",
              fontFamily: FONT,
              marginTop: 4,
              textAlign: "right",
            }}
          >
            El Importador de vehículos · Bolivia
          </div>
        </div>
      </div>

      {/* ── DISCLAIMER ──────────────────────────────────────────────────── */}
      <div
        style={{
          background: "#eef2f6",
          borderTop: `1px solid ${BORDER}`,
          padding: "6px 18px",
          fontSize: 9,
          color: "#8fa3b1",
          lineHeight: 1.5,
          fontFamily: FONT,
        }}
      >
        ⓘ Cotización referencial generada el {date}. Los valores dependen del
        resultado final de la subasta y el tipo de cambio vigente al momento del
        pago. No incluye reparaciones ni modificaciones.
      </div>
    </div>
  );
}
