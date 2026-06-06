"use server";

import { createClient } from "@/lib/supabase/server";

// ──────────────────────────────────────────────────────────────────────────────
// TIPOS
// ──────────────────────────────────────────────────────────────────────────────

export type CopartScrapedData = {
  name?: string;
  year?: number;
  color?: string;
  transmission?: "automatic" | "manual" | "cvt" | "other";
  mileage?: number;
  location?: string;
  vin?: string;
  images?: string[];
  // Fechas ya convertidas a hora de Bolivia (UTC-4)
  auction_date?: string; // YYYY-MM-DD
  auction_end_at?: string; // YYYY-MM-DDTHH:mm
};

// ──────────────────────────────────────────────────────────────────────────────
// VERIFICAR LOTE EXISTENTE
// ──────────────────────────────────────────────────────────────────────────────

export async function checkLotExists(
  lot: string,
): Promise<{ exists: boolean; error?: string }> {
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("vehicles")
    .select("id")
    .eq("lot", lot)
    .is("deleted_at", null)
    .maybeSingle();
  if (error) return { exists: false, error: error.message };
  return { exists: !!data };
}

// ──────────────────────────────────────────────────────────────────────────────
// SCRAPING PRINCIPAL
//
// Estrategia (de más rápido/barato a más confiable):
//   1. Endpoints JSON internos de Copart vía request "raw" (sin headless).
//      Son respuestas pequeñas (~2-4 KB) y traen TODO: datos + galería completa.
//   2. Si Copart bloquea la request raw → se reintenta el JSON con headless.
//   3. Si el JSON falla del todo → fallback al render del HTML completo (lento)
//      y parseo del SOLR embebido.
// ──────────────────────────────────────────────────────────────────────────────

export async function scrapeCopartVehicle(
  copartUrl: string,
): Promise<{ data?: CopartScrapedData; error?: string }> {
  const auth = process.env.DECODO_BASIC_AUTH;
  if (!auth) return { error: "Servicio de importación no configurado." };

  const lot = extractLotNumber(copartUrl);

  // ── 1 + 2. Camino rápido: endpoints JSON internos ──────────────────────────
  if (lot) {
    try {
      const fast = await scrapeViaJsonApi(lot, auth);
      if (fast?.name) return { data: fast };
    } catch {
      // sigue al fallback
    }
  }

  // ── 3. Fallback: render del HTML completo + parseo del SOLR embebido ────────
  try {
    const raw = await decodoFetch(copartUrl, auth, { headless: true });
    if (!raw) return { error: "El servicio de importación no respondió." };
    const html = extractDecodoBody(raw);
    if (!html) return { error: "Respuesta vacía del servicio de importación." };
    const data = extractFromCopartHtml(html);
    if (!data.name) {
      return { error: "No se pudo extraer la información del lote." };
    }
    return { data };
  } catch {
    return { error: "Error de conexión con el servicio de importación." };
  }
}

// ──────────────────────────────────────────────────────────────────────────────
// CAMINO RÁPIDO: API JSON DE COPART
// ──────────────────────────────────────────────────────────────────────────────

async function scrapeViaJsonApi(
  lot: string,
  auth: string,
): Promise<CopartScrapedData | null> {
  const detailsUrl = `https://www.copart.com/public/data/lotdetails/solr/${lot}`;
  const imagesUrl = `https://www.copart.com/public/data/lotdetails/solr/lotImages/${lot}`;

  // Las dos llamadas en paralelo.
  const [detailsPayload, imagesPayload] = await Promise.all([
    decodoFetchJson(detailsUrl, auth),
    decodoFetchJson(imagesUrl, auth),
  ]);

  if (!detailsPayload) return null;

  const result = parseLotDetailsJson(detailsPayload);
  if (!result.name) return null;

  if (imagesPayload) {
    const imgs = parseLotImagesJson(imagesPayload);
    if (imgs.length) result.images = imgs;
  }

  return result;
}

/**
 * Pide un endpoint JSON de Copart a través de Decodo.
 * Primero intenta "raw" (rápido y barato). Si no devuelve JSON válido
 * (típicamente porque Copart respondió con un muro anti-bot), reintenta
 * con headless.
 *
 * 👉 Si tu plan de Decodo ya pasa el muro en raw, puedes comentar el bloque
 *    del reintento headless para ahorrar créditos.
 */
async function decodoFetchJson(
  url: string,
  auth: string,
): Promise<Record<string, unknown> | null> {
  // 1) raw — la opción más rápida
  let raw = await decodoFetch(url, auth, { headless: false });
  let payload = raw ? extractJsonPayload(raw) : null;
  if (isGoodPayload(payload)) return payload;

  // 2) reintento con headless (Copart bloqueó el raw)
  raw = await decodoFetch(url, auth, { headless: true });
  payload = raw ? extractJsonPayload(raw) : null;
  return isGoodPayload(payload) ? payload : null;
}

function isGoodPayload(
  p: Record<string, unknown> | null,
): p is Record<string, unknown> {
  if (!p) return false;
  // Las respuestas válidas de Copart traen returnCode === 1 y/o data.
  return p.returnCode === 1 || p.data != null;
}

// ──────────────────────────────────────────────────────────────────────────────
// LLAMADA A DECODO
// ──────────────────────────────────────────────────────────────────────────────

async function decodoFetch(
  targetUrl: string,
  auth: string,
  { headless }: { headless: boolean },
): Promise<unknown | null> {
  const body: Record<string, unknown> = {
    url: targetUrl,
    proxy_pool: "premium",
    geo: "United States",
    locale: "en-us",
  };
  // Sin headless = request "raw": más rápida y barata.
  if (headless) body.headless = "html";

  let res: Response;
  try {
    res = await fetch("https://scraper-api.decodo.com/v2/scrape", {
      method: "POST",
      headers: {
        Authorization: `Basic ${auth}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify(body),
      cache: "no-store",
    });
  } catch {
    return null;
  }

  if (!res.ok) return null;
  return res.json().catch(() => null);
}

// ──────────────────────────────────────────────────────────────────────────────
// EXTRACCIÓN DEL BODY QUE DEVUELVE DECODO
// Estructura v2: { results: [{ content: <string|object>, ... }] }
// ──────────────────────────────────────────────────────────────────────────────

function extractDecodoBody(raw: unknown): string {
  if (!raw || typeof raw !== "object") return "";
  const r = raw as Record<string, unknown>;

  if (Array.isArray(r.results) && r.results.length > 0) {
    const first = r.results[0] as Record<string, unknown>;
    const content = first.content;
    if (typeof content === "string") return content;
    if (content && typeof content === "object") {
      const c = content as Record<string, unknown>;
      if (typeof c.body === "string") return c.body;
      return JSON.stringify(content); // Decodo ya parseó el JSON
    }
    if (typeof first.body === "string") return first.body;
  }
  if (typeof r.body === "string") return r.body;
  if (typeof r.content === "string") return r.content;
  return "";
}

/** Toma la respuesta de Decodo de un endpoint JSON y devuelve el objeto parseado. */
function extractJsonPayload(raw: unknown): Record<string, unknown> | null {
  const body = extractDecodoBody(raw);
  if (!body) return null;

  const jsonStr = extractJsonString(body);
  try {
    const parsed = JSON.parse(jsonStr);
    return parsed && typeof parsed === "object"
      ? (parsed as Record<string, unknown>)
      : null;
  } catch {
    return null;
  }
}

/** El JSON puede venir limpio o envuelto en HTML (<pre>) si se renderizó headless. */
function extractJsonString(s: string): string {
  const trimmed = s.trim();
  if (trimmed.startsWith("{") || trimmed.startsWith("[")) return trimmed;

  const pre = trimmed.match(/<pre[^>]*>([\s\S]*?)<\/pre>/i);
  if (pre) return decodeEntities(pre[1]).trim();

  const start = trimmed.indexOf("{");
  const end = trimmed.lastIndexOf("}");
  if (start >= 0 && end > start) return trimmed.slice(start, end + 1);
  return trimmed;
}

// ──────────────────────────────────────────────────────────────────────────────
// PARSEO DEL JSON DE DETALLES (lotdetails/solr/{lot})
//
// Campos SOLR de Copart:
//   ld   = descripción del lote (nombre)      lcy = año
//   mkn  = marca       lm = modelo            clr = color
//   tsmn = transmisión yn  = yard (ubicación) orr = odómetro (millas)
//   fv   = VIN         ad  = fecha de remate (epoch ms, UTC)
// ──────────────────────────────────────────────────────────────────────────────

function parseLotDetailsJson(
  payload: Record<string, unknown>,
): CopartScrapedData {
  const data = payload.data as Record<string, unknown> | undefined;
  const lot = (data?.lotDetails ?? data ?? payload) as Record<string, unknown>;
  const result: CopartScrapedData = {};

  // Nombre: preferir `ld`; si no, armarlo con año + marca + modelo.
  const ld = str(lot.ld);
  if (ld) {
    result.name = toTitleCase(ld);
  } else {
    const parts = [num(lot.lcy), str(lot.mkn), str(lot.lm)].filter(Boolean);
    if (parts.length) result.name = toTitleCase(parts.join(" "));
  }

  const year = num(lot.lcy);
  if (year && year > 1980) result.year = year;

  const clr = str(lot.clr);
  if (clr) result.color = toTitleCase(clr);

  const tsmn = str(lot.tsmn);
  if (tsmn) result.transmission = normTransmission(tsmn);

  const yn = str(lot.yn);
  if (yn) result.location = yn;

  const odo = pickOdometer(lot);
  if (odo) result.mileage = odo;

  const vin = str(lot.fv);
  if (vin) result.vin = vin.toUpperCase();

  const ad = num(lot.ad);
  if (ad && ad > 0) {
    const d = new Date(ad);
    if (!isNaN(d.getTime())) {
      const bv = toBoliviaIso(ad);
      result.auction_date = bv.date;
      result.auction_end_at = bv.datetime;
    }
  }

  return result;
}

function pickOdometer(lot: Record<string, unknown>): number | undefined {
  // `orr` (odometer reading received) es el campo correcto en el SOLR.
  for (const key of ["orr", "ord", "odometer", "odo"]) {
    const v = lot[key];
    if (typeof v === "number" && v > 0) return Math.round(v);
    if (typeof v === "string") {
      const m = parseInt(v.replace(/[^0-9]/g, ""), 10);
      if (m > 0) return m;
    }
  }
  return undefined;
}

// ──────────────────────────────────────────────────────────────────────────────
// PARSEO DEL JSON DE IMÁGENES (lotdetails/solr/lotImages/{lot})
//
// La estructura tiene variantes en el tiempo, así que se recolectan TODAS las
// URLs de imágenes del CDN de Copart de forma recursiva: robusto ante cambios.
// ──────────────────────────────────────────────────────────────────────────────

function parseLotImagesJson(payload: Record<string, unknown>): string[] {
  const urls: string[] = [];
  collectCopartImageUrls(payload, urls);
  return deduplicateImageUrls(urls);
}

function collectCopartImageUrls(node: unknown, acc: string[]): void {
  if (typeof node === "string") {
    if (isCopartImageUrl(node)) acc.push(node);
    return;
  }
  if (Array.isArray(node)) {
    for (const item of node) collectCopartImageUrls(item, acc);
    return;
  }
  if (node && typeof node === "object") {
    for (const v of Object.values(node)) collectCopartImageUrls(v, acc);
  }
}

function isCopartImageUrl(u: string): boolean {
  return (
    u.startsWith("https://cs.copart.com/") &&
    /\.(?:jpe?g|png|webp)(?:\?|$)/i.test(u)
  );
}

// ──────────────────────────────────────────────────────────────────────────────
// FALLBACK: PARSEO DEL HTML COMPLETO (cuando el API JSON no responde)
// ──────────────────────────────────────────────────────────────────────────────

function extractFromCopartHtml(html: string): CopartScrapedData {
  const result: CopartScrapedData = {};

  // ── 1. Fuente principal: cachedSolrLotDetailsStr ──────────────────────────
  const solrMatch = html.match(
    /cachedSolrLotDetailsStr\s*:\s*"((?:[^"\\]|\\.)*)"/,
  );
  if (solrMatch) {
    try {
      const solrJson = JSON.parse('"' + solrMatch[1] + '"');
      const solr = JSON.parse(solrJson) as Record<string, unknown>;
      Object.assign(result, parseLotDetailsJson({ data: solr }));

      // Galería embebida (suele traer solo la principal).
      const thumbUrls: string[] = [];
      collectCopartImageUrls(solr, thumbUrls);
      if (thumbUrls.length) result.images = deduplicateImageUrls(thumbUrls);
    } catch (e) {
      console.warn("Failed to parse cachedSolrLotDetailsStr:", e);
    }
  }

  // ── 2. Buscar URLs del CDN en el HTML crudo ──────────────────────────────
  if (!result.images?.length) {
    const cdn = extractCopartCdnUrls(html);
    if (cdn.length) result.images = deduplicateImageUrls(cdn);
  } else if (result.images.length < 5) {
    const cdn = extractCopartCdnUrls(html);
    result.images = deduplicateImageUrls([...result.images, ...cdn]);
  }

  // ── 3. Fallback: JSON-LD ─────────────────────────────────────────────────
  if (!result.name) {
    for (const m of html.matchAll(
      /<script[^>]+type="application\/ld\+json"[^>]*>([\s\S]*?)<\/script>/gi,
    )) {
      try {
        const obj = JSON.parse(m[1]) as Record<string, unknown>;
        const items = Array.isArray(obj["@graph"]) ? obj["@graph"] : [obj];
        for (const item of items as Record<string, unknown>[]) {
          if (
            !result.name &&
            typeof item.name === "string" &&
            item.name.trim()
          ) {
            result.name = toTitleCase(item.name.trim());
          }
          if (!result.images?.length) {
            const img = Array.isArray(item.image) ? item.image[0] : item.image;
            if (typeof img === "string" && img.startsWith("https://")) {
              result.images = [img];
            }
          }
          if (!result.auction_end_at && item["@type"] === "Event") {
            const end = item.endDate ?? item.startDate;
            if (typeof end === "string") {
              const d = new Date(end);
              if (!isNaN(d.getTime())) {
                const bv = toBoliviaIso(d.getTime());
                result.auction_date = bv.date;
                result.auction_end_at = bv.datetime;
              }
            }
          }
        }
      } catch {
        // JSON-LD malformado — ignorar
      }
    }
  }

  // ── 4. Odómetro: "Odometer: XX,XXX mi" en el texto ───────────────────────
  if (!result.mileage) {
    const odoMatch = html.match(/odometer[^<]{0,30}?([\d,]+)\s*mi/i);
    if (odoMatch) {
      const m = parseInt(odoMatch[1].replace(/,/g, ""), 10);
      if (m > 0) result.mileage = m;
    }
  }

  // ── 5. <title> para el nombre ────────────────────────────────────────────
  if (!result.name) {
    const t = html.match(/<title[^>]*>([^<]+)<\/title>/i)?.[1];
    if (t) {
      const cleaned = decodeEntities(t.split("|")[0]).trim();
      if (cleaned) result.name = toTitleCase(cleaned);
    }
  }

  // ── 6. Año desde el nombre ───────────────────────────────────────────────
  if (!result.year && result.name) {
    const y = parseInt(
      result.name.match(/\b((?:19|20)\d{2})\b/)?.[1] ?? "",
      10,
    );
    const now = new Date().getFullYear();
    if (y >= 1990 && y <= now + 2) result.year = y;
  }

  return result;
}

/** Escanea HTML crudo buscando thumbnails del CDN de Copart. */
function extractCopartCdnUrls(html: string): string[] {
  const re = /https:\/\/cs\.copart\.com\/[^\s"'\\<>]+?\.(?:jpe?g|png|webp)/gi;
  const found: string[] = [];
  for (const m of html.matchAll(re)) found.push(m[0]);
  return found;
}

// ──────────────────────────────────────────────────────────────────────────────
// HELPERS DE IMÁGENES
// ──────────────────────────────────────────────────────────────────────────────

/** Convierte una URL de thumbnail del CDN a su variante de alta resolución. */
function toHighRes(url: string): string {
  return url.replace(/_thb(\.[a-z]+)$/i, "_hrs$1");
}

/** Quita duplicados, pasa todo a alta resolución y prefiere _hrs sobre _thb. */
function deduplicateImageUrls(urls: string[]): string[] {
  const bases = new Map<string, string>();
  for (const raw of urls) {
    const hr = toHighRes(raw);
    const base = hr.replace(/_(?:thb|hrs|ful)(\.[a-z]+)$/i, "$1");
    if (!bases.has(base)) bases.set(base, hr);
  }
  return Array.from(bases.values());
}

// ──────────────────────────────────────────────────────────────────────────────
// HELPERS GENÉRICOS
// ──────────────────────────────────────────────────────────────────────────────

// Bolivia es permanentemente UTC-4 (sin horario de verano).
const BOLIVIA_OFFSET_MS = -4 * 60 * 60 * 1000;

function toBoliviaIso(utcMs: number): { date: string; datetime: string } {
  const local = new Date(utcMs + BOLIVIA_OFFSET_MS);
  return {
    date: local.toISOString().slice(0, 10),
    datetime: local.toISOString().slice(0, 16),
  };
}

function extractLotNumber(input: string): string | null {
  const path = input.match(/\/lot\/(\d{6,})/);
  if (path) return path[1];
  const query = input.match(/[?&]lot(?:Number)?=(\d{6,})/i);
  if (query) return query[1];
  const bare = input.trim().match(/^(\d{6,})$/);
  if (bare) return bare[1];
  return null;
}

function normTransmission(
  raw: string,
): "automatic" | "manual" | "cvt" | "other" {
  const t = raw.toLowerCase();
  if (t.includes("auto")) return "automatic";
  if (t.includes("cvt")) return "cvt";
  if (t.includes("manual")) return "manual";
  return "other";
}

function str(v: unknown): string | undefined {
  if (typeof v === "string" && v.trim()) return v.trim();
  if (typeof v === "number") return String(v);
  return undefined;
}

function num(v: unknown): number | undefined {
  if (typeof v === "number" && Number.isFinite(v)) return v;
  if (typeof v === "string") {
    const n = Number(v.replace(/[^0-9.]/g, ""));
    if (Number.isFinite(n)) return n;
  }
  return undefined;
}

function toTitleCase(s: string): string {
  return s.toLowerCase().replace(/\b\w/g, (c) => c.toUpperCase());
}

function decodeEntities(s: string): string {
  return s
    .replace(/&amp;/g, "&")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/&nbsp;/g, " ");
}
