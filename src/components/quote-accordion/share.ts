import type { QuoteWithLinks } from "@/components/quote-list-item";
import type { Network } from "./types";

// ── Build rich vehicle text ─────────────────────────────────────────────────

export function buildVehicleText(quote: QuoteWithLinks): string {
  const v = quote.vehicle;
  if (!v) return quote.title ?? "Sin vehículo";

  const lines: string[] = [quote.title ?? v.name];

  if (v.source_url) {
    lines.push(`URL Copart: ${v.source_url}`);
  } else if (v.lot) {
    lines.push(`URL Copart: https://www.copart.com/lot/${v.lot}`);
  } else {
    lines.push("URL Copart: Falta poner número de lote del vehículo");
  }
  if (v.lot) lines.push(`Lote: ${v.lot}`);
  if (v.auction_date) lines.push(`Fecha de subasta: ${v.auction_date}`);

  const tech: string[] = [];
  if (v.year) tech.push(`Año: ${v.year}`);
  if (v.color) tech.push(`Color: ${v.color}`);
  if (v.transmission) tech.push(`Transmisión: ${v.transmission}`);
  if (v.mileage != null)
    tech.push(`Odómetro: ${v.mileage.toLocaleString("en-US")} mi`);
  if (v.engine_type) tech.push(`Motor: ${v.engine_type}`);
  if (v.drivetrain) tech.push(`Tracción: ${v.drivetrain}`);
  if (v.fuel_type) tech.push(`Combustible: ${v.fuel_type}`);
  if (v.run_and_drive != null)
    tech.push(`Run and drive: ${v.run_and_drive ? "Sí" : "No"}`);
  if (v.title_code) tech.push(`Título: ${v.title_code}`);

  if (tech.length > 0) lines.push(...tech);
  return lines.join("\n");
}

// ── Share helpers ───────────────────────────────────────────────────────────

/**
 * Fallback mínimo cuando la IA no está disponible. El copy real ahora lo genera
 * la IA por red (ver `/api/share/generate`); aquí sólo devolvemos el texto base
 * limpio para no quedarnos sin nada que mostrar.
 */
export function formatForNetwork(base: string): { text: string } {
  return { text: base.trim() };
}

/**
 * URL de compartir por red. El Estado de WhatsApp no tiene intent web (se pega
 * manualmente en el estado), por eso devuelve `null` y el caller copia el texto.
 */
export function buildShareUrl(
  net: Network,
  text: string,
  refUrl: string,
): string | null {
  const origin = typeof window !== "undefined" ? window.location.origin : "";
  const u = refUrl || origin;
  switch (net) {
    case "whatsapp":
      return `https://wa.me/?text=${encodeURIComponent(text)}`;
    case "wa_status":
      return null;
    case "facebook":
      return `https://www.facebook.com/sharer/sharer.php?u=${encodeURIComponent(u)}`;
    case "tiktok":
      return `https://twitter.com/intent/tweet?text=${encodeURIComponent(text)}`;
  }
}
