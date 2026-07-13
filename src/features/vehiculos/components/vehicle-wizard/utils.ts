import type { CopartScrapedData } from "@/features/vehiculos/actions/actions-copart";
import type { ParsedUrl, ParseResult, VehicleValues } from "./types";

export const MIN_YEAR = 2025;
export const MAX_YEAR = 2026;

// Words that indicate title type in the Copart URL slug, not vehicle name
const TITLE_KEYWORDS = new Set([
  "run",
  "and",
  "drive",
  "enhanced",
  "vehicle",
  "stationary",
  "unit",
  "parts",
  "only",
  "pure",
  "sale",
]);

// export function parseIaaiUrl(raw: string): ParseResult {
//   const trimmed = raw.trim();

//   let url: URL;
//   try {
//     url = new URL(trimmed);
//   } catch {
//     return { ok: false, error: "La URL no es válida." };
//   }

//   if (url.protocol !== "https:") {
//     return { ok: false, error: "La URL debe usar HTTPS." };
//   }

//   const match = url.pathname.match(/\/VehicleDetail\/(\d+)/i);

//   if (!match) {
//     return {
//       ok: false,
//       error: "No se pudo extraer el número de lote de la URL de IAAI.",
//     };
//   }

//   return {
//     ok: true,
//     data: {
//       lot: match[1],
//       name: "",
//       year: "",
//       location: "",
//     },
//     normalizedUrl: trimmed,
//   };
// }

export function parseAuctionUrl(raw: string): ParseResult {
  const trimmed = raw.trim();
  if (!trimmed) return { ok: false, error: "Ingresa una URL." };

  let url: URL;
  try {
    url = new URL(trimmed);
  } catch {
    return { ok: false, error: "La URL no es válida." };
  }

  const host = url.hostname.replace(/^www\./, "");
  if (host === "copart.com") return parseCopartUrl(raw);
  // if (host === "iaai.com") return parseIaaiUrl(raw);
  return { ok: false, error: "La URL debe ser de copart.com" };
}

export function parseCopartUrl(raw: string): ParseResult {
  const trimmed = raw.trim();
  if (!trimmed) return { ok: false, error: "Ingresa una URL." };

  let url: URL;
  try {
    url = new URL(trimmed);
  } catch {
    return { ok: false, error: "La URL no es válida." };
  }

  if (url.protocol !== "https:") {
    return { ok: false, error: "La URL debe usar HTTPS." };
  }

  const host = url.hostname.replace(/^www\./, "");
  if (host !== "copart.com") {
    return { ok: false, error: "La URL debe ser de copart.com." };
  }

  const lotMatch = url.pathname.match(/^\/lot\/(\d+)(?:\/([a-z0-9-]*))?/i);
  if (!lotMatch) {
    return {
      ok: false,
      error: "La URL debe tener el formato https://copart.com/lot/{número}.",
    };
  }

  const lot = lotMatch[1];
  const slug = lotMatch[2] ?? "";
  const parsed: ParsedUrl = { lot, name: "", year: "", location: "", source_url: "" };

  // Year must be >= MIN_YEAR (business rule)
  const yearStr = slug.match(/\b((?:19|20)\d{2})\b/)?.[1];
  if (yearStr) {
    const y = parseInt(yearStr, 10);
    if (y < MIN_YEAR) {
      return {
        ok: false,
        error: `El vehículo es del año ${y}. Solo se permiten vehículos ${MIN_YEAR} o más recientes.`,
      };
    }
    if (y <= MAX_YEAR) parsed.year = String(y);
  }

  // US state abbreviation at end of slug (e.g. "-fl", "-ca")
  const stateMatch = slug.match(/-([a-z]{2})$/i);
  if (stateMatch) parsed.location = stateMatch[1].toUpperCase();

  // Name: strip title-type prefixes and trailing state code
  if (slug) {
    const words = slug.split("-").filter(Boolean);
    let start = 0;
    while (
      start < words.length &&
      TITLE_KEYWORDS.has(words[start].toLowerCase())
    )
      start++;
    const nameWords = words.slice(start);
    if (
      nameWords.length > 2 &&
      /^[a-z]{2}$/i.test(nameWords[nameWords.length - 1])
    ) {
      nameWords.pop();
    }
    if (nameWords.length >= 1) {
      parsed.name = nameWords
        .map((w) => w.charAt(0).toUpperCase() + w.slice(1))
        .join(" ");
    }
  }

  const normalizedUrl = `https://www.copart.com/lot/${lot}${slug ? "/" + slug : ""}`;
  parsed.source_url = normalizedUrl;
  return { ok: true, data: parsed, normalizedUrl };
}

export function mergeData(
  urlData: ParsedUrl,
  scraped: CopartScrapedData | null,
): VehicleValues {
  const imgs = scraped?.images ?? [];
  return {
    lot: scraped?.lot ?? urlData.lot,
    name: scraped?.name ?? urlData.name ?? "",
    year: scraped?.year != null ? String(scraped.year) : urlData.year,
    transmission: scraped?.transmission ?? "",
    color: scraped?.color ?? "",
    mileage: scraped?.mileage != null ? String(scraped.mileage) : "",
    location: scraped?.location ?? urlData.location,
    engine_type: scraped?.engine_type ?? "",
    cylinders: scraped?.cylinders ?? "",
    drivetrain: scraped?.drivetrain ?? "",
    fuel_type: scraped?.fuel_type ?? "",
    has_key: scraped?.has_key != null ? String(scraped.has_key) : "",
    title_code: scraped?.title_code ?? "",
    run_and_drive: scraped?.run_and_drive != null ? String(scraped.run_and_drive) : "",
    buy_now_price: scraped?.buy_now_price != null ? String(scraped.buy_now_price) : "",
    estimated_retail_value: scraped?.estimated_retail_value != null ? String(scraped.estimated_retail_value) : "",
    primary_damage: scraped?.primary_damage ?? "",
    secondary_damage: scraped?.secondary_damage ?? "",
    vehicle_type: scraped?.vehicle_type ?? "",
    body_style: scraped?.body_style ?? "",
    source_url: urlData.source_url ?? "",
    image_url: imgs[0] ?? "",
    image_url_2: imgs[1] ?? "",
    image_url_3: imgs[2] ?? "",
    image_url_4: imgs[3] ?? "",
    image_url_5: imgs[4] ?? "",
    auction_date: scraped?.auction_date ?? "",
    auction_end_at: scraped?.auction_end_at ?? "",
    auction_auto_state_id: "",
    auction_note: "",
    sale_status: scraped?.sale_status ?? "UNKNOWN",
    sale_flags: scraped?.sale_flags ?? [],
    yard_time_zone: scraped?.yard_time_zone ?? "",
    current_state_id: "",
    all_images: imgs,
  };
}

export function validateVehicleForm(fd: FormData): Record<string, string> {
  const errors: Record<string, string> = {};
  const g = (k: string) => (fd.get(k) as string | null)?.trim() ?? "";

  if (!g("lot")) errors.lot = "El lote es obligatorio.";
  if (!g("name")) errors.name = "El nombre es obligatorio.";

  const yearStr = g("year");
  if (yearStr) {
    const y = parseInt(yearStr, 10);
    if (!Number.isInteger(y) || y < MIN_YEAR || y > MAX_YEAR) {
      errors.year = `El año debe estar entre ${MIN_YEAR} y ${MAX_YEAR}.`;
    }
  }

  const mileageStr = g("mileage");
  if (mileageStr) {
    const m = parseInt(mileageStr, 10);
    if (!Number.isInteger(m) || m < 0) {
      errors.mileage = "El kilometraje debe ser un número positivo.";
    }
  }

  const imgKeys = [
    "image_url",
    "image_url_2",
    "image_url_3",
    "image_url_4",
    "image_url_5",
  ] as const;
  for (const key of imgKeys) {
    const imgUrl = g(key);
    if (imgUrl) {
      try {
        const u = new URL(imgUrl);
        if (u.protocol !== "https:")
          errors[key] = "La URL de imagen debe usar HTTPS.";
      } catch {
        errors[key] = "La URL de imagen no es válida.";
      }
    }
  }

  const aDate = g("auction_date");
  if (aDate && isNaN(new Date(aDate).getTime())) {
    errors.auction_date = "Fecha de subasta inválida.";
  }

  const aEnd = g("auction_end_at");
  if (aEnd && isNaN(new Date(aEnd).getTime())) {
    errors.auction_end_at = "Fecha de fin de subasta inválida.";
  }

  return errors;
}
