import { fmtUsd } from "@/lib/utils";
import { AMBER, AMBER_TEXT, BLUE, CTA_GRADIENT } from "./constants";
import type { VProps } from "./types";
import { AuctionLine } from "./AuctionLine";

// ── Bloque de contenido claro (nombre → subasta → precio → CTA → asesor) ──────
// Compartido por la tarjeta vertical (LightVariant) y el panel horizontal
// (HorizontalLayout, con `compact`). Sustituye al antiguo DarkContent: ya no hay
// modo oscuro.

export function LightContent(p: VProps) {
  const sc = p.dims.scale;
  const n = (v: number) => Math.round(v * sc);
  const nameFz = p.withThumbs ? 56 : 70;
  const priceFz = p.withThumbs ? 68 : 84;

  return (
    <>
      {/* Nombre del vehículo */}
      <div
        style={{
          color: BLUE,
          fontSize: n(nameFz),
          fontWeight: 800,
          lineHeight: 1.08,
          letterSpacing: "-0.02em",
          marginBottom: n(18),
          paddingTop: p.compact ? 0 : n(48),
        }}
      >
        {p.vehicleName}
      </div>

      {/* Fecha de subasta — textual, debajo del nombre, con acento ámbar */}
      {p.dateStr && (
        <AuctionLine dateStr={p.dateStr} timeStr={p.timeStr} scale={sc} />
      )}

      {/* Divider azul */}
      <div
        style={{
          width: n(80),
          height: Math.max(2, n(4)),
          background: BLUE,
          borderRadius: 3,
          marginBottom: n(24),
        }}
      />

      {/* Miniaturas (solo collage y no en panel angosto) */}
      {!p.compact && p.withThumbs && p.thumbnails.length > 0 && (
        <div
          style={{
            display: "flex",
            flexWrap: "wrap",
            gap: p.dims.THUMB_GAP,
            marginBottom: n(24),
          }}
        >
          {p.thumbnails.map((url, i) => (
            // eslint-disable-next-line @next/next/no-img-element
            <img
              key={i}
              src={url}
              alt=""
              style={{
                width: p.dims.THUMB_W,
                height: p.dims.THUMB_H,
                objectFit: "cover",
                borderRadius: 10,
                border: "1px solid #e2e8f0",
                display: "block",
              }}
            />
          ))}
        </div>
      )}

      {/* Separador */}
      <div style={{ height: 1, background: "#e2e8f0", marginBottom: n(22) }} />

      {/* Precio — tarjeta ámbar, máximo contraste sobre fondo blanco */}
      <div style={{ marginBottom: n(24) }}>
        <div
          style={{
            color: "#94a3b8",
            fontSize: n(20),
            fontWeight: 500,
            letterSpacing: "0.07em",
            textTransform: "uppercase",
            marginBottom: n(10),
          }}
        >
          Costo aprox. puesto en Bolivia
        </div>
        <div
          style={{
            display: "inline-block",
            background: AMBER,
            borderRadius: n(14),
            padding: `${n(12)}px ${n(20)}px`,
          }}
        >
          <div
            style={{
              color: AMBER_TEXT,
              fontSize: n(priceFz),
              fontWeight: 900,
              letterSpacing: "-0.03em",
              lineHeight: 1,
            }}
          >
            {fmtUsd(p.price)}
          </div>
        </div>
      </div>

      {/* CTA */}
      <div
        style={{
          background: CTA_GRADIENT,
          color: "#ffffff",
          fontSize: n(28),
          fontWeight: 800,
          letterSpacing: "0.05em",
          textTransform: "uppercase",
          padding: `${n(22)}px ${n(40)}px`,
          borderRadius: 14,
          textAlign: "center",
          marginBottom: p.withThumbs ? n(22) : n(32),
          display: "flex",
          alignItems: "center",
          justifyContent: "center",
          gap: n(10),
          boxShadow: "0 8px 22px rgba(70,95,255,0.28)",
        }}
      >
        <span>Cotiza ahora</span>
        <span style={{ fontSize: n(30), lineHeight: 1 }}>→</span>
      </div>

      {/* Asesor */}
      {(p.advisorName || p.cleanPhone) && (
        <div style={{ borderTop: "1px solid #e2e8f0", paddingTop: n(18) }}>
          {/* <div
            style={{
              color: "#94a3b8",
              fontSize: n(18),
              fontWeight: 600,
              letterSpacing: "0.1em",
              textTransform: "uppercase",
              marginBottom: n(6),
            }}
          >
            Tu asesor
          </div> */}
          {p.advisorName && (
            <div
              style={{
                color: "#1e293b",
                fontSize: n(30),
                fontWeight: 600,
                marginBottom: n(4),
              }}
            >
              {p.advisorName}
            </div>
          )}
          {p.cleanPhone && (
            <div style={{ color: "#64748b", fontSize: n(26) }}>
              +{p.cleanPhone}
            </div>
          )}
        </div>
      )}
    </>
  );
}
