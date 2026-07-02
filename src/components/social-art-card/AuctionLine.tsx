import { AMBER } from "./constants";

// ── Fecha de subasta — TEXTUAL, con acento ámbar (sin icono) ──────────────────
// Va debajo del nombre del vehículo. El objetivo es que el cliente entienda de
// un vistazo que hay una subasta y cuándo es: "SUBASTA · 10 de mayo · 03:20 PM".
// La barra ámbar es un acento tipográfico, no un icono (el 🔨 confundía).

export function AuctionLine({
  dateStr,
  timeStr,
  scale = 1,
}: {
  dateStr: string;
  timeStr: string | null;
  scale?: number;
}) {
  const n = (v: number) => Math.round(v * scale);
  const when = timeStr ? `${dateStr} · ${timeStr}` : dateStr;

  return (
    <div
      style={{
        display: "flex",
        alignItems: "stretch",
        gap: n(14),
        marginBottom: n(24),
      }}
    >
      {/* Barra de acento (no es icono) */}
      <div
        style={{
          width: n(5),
          borderRadius: n(3),
          background: AMBER,
          flexShrink: 0,
        }}
      />
      <div>
        <div
          style={{
            color: AMBER,
            fontSize: n(20),
            fontWeight: 800,
            letterSpacing: "0.14em",
            textTransform: "uppercase",
            lineHeight: 1,
            marginBottom: n(9),
          }}
        >
          Subasta
        </div>
        <div
          style={{
            color: "#0f172a",
            fontSize: n(34),
            fontWeight: 800,
            letterSpacing: "-0.01em",
            lineHeight: 1.05,
          }}
        >
          {when}
        </div>
      </div>
    </div>
  );
}
