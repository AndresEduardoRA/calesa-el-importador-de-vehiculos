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

// ── Share formatters ────────────────────────────────────────────────────────

/**
 * Formatea el texto base para cada red. SIEMPRE parte de `base` (texto limpio)
 * para no acumular decoraciones al alternar entre redes.
 */
export function formatForNetwork(
  base: string,
  net: Network,
  ctx: { title: string },
): { text: string; subject?: string } {
  const t = base.trim();

  switch (net) {
    case "whatsapp":
      return {
        text: `👋 ¡Hola!

${t}

🚗 Si deseas conocer el precio estimado puesto en Bolivia, el proceso de importación o cómo participar en la subasta, escríbeme y con gusto te asesoro.

📲 David Bustos
WhatsApp: 78425433
https://wa.me/59178425433`,
      };

    case "facebook":
      return {
        text: t,
      };

    case "tiktok": {
      const tags = `

#AutosUSA
#Importación
#Bolivia
#Copart
#IAAI
#SubastasUSA
#AutosBolivia`;

      const limit = 2200;

      let body = t;

      if ((body + tags).length > limit) {
        body = body.slice(0, Math.max(0, limit - tags.length - 1)).trimEnd();

        const lastSpace = body.lastIndexOf(" ");
        if (lastSpace > 0) {
          body = body.slice(0, lastSpace);
        }

        body += "…";
      }

      return {
        text: body + tags,
      };
    }

    default:
      return {
        text: t,
      };
  }
}

export function buildShareUrl(
  net: Network,
  text: string,
  refUrl: string,
): string {
  const origin = typeof window !== "undefined" ? window.location.origin : "";
  const u = refUrl || origin;
  switch (net) {
    case "whatsapp":
      return `https://wa.me/?text=${encodeURIComponent(text)}`;
    case "facebook":
      return `https://www.facebook.com/sharer/sharer.php?u=${encodeURIComponent(u)}`;
    case "tiktok":
      return `https://twitter.com/intent/tweet?text=${encodeURIComponent(text)}`;
  }
}
