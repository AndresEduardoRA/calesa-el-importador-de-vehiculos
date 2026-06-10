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
  images?: string[];
  // Fechas ya convertidas a hora de Bolivia (UTC-4)
  auction_date?: string; // YYYY-MM-DD
  auction_end_at?: string; // YYYY-MM-DDTHH:mm
  // Campos ampliados
  engine_type?: string;
  drivetrain?: string;
  fuel_type?: string;
  title_code?: string;
  run_and_drive?: boolean;
};

// ──────────────────────────────────────────────────────────────────────────────
// VALIDACIÓN DE TÍTULO
// ──────────────────────────────────────────────────────────────────────────────

const REJECTED_TITLE_KEYWORDS = [
  "mv-907a",
  "bill of sale",
  "parts only",
  "junk",
  "junked",
  "duplicate",
  "scrap",
  "flood",
  "absent",
  "tbo",
  "vin altered",
  "applied with 1799",
  "owner attested",
  "repossession",
  "claim paid",
  "title pending",
  "nonrepairable",
  "non-repairable",
  "papers only",
];

function validateTitleCode(titleCode?: string): string | null {
  if (!titleCode) return null;
  const lower = titleCode.toLowerCase();
  for (const kw of REJECTED_TITLE_KEYWORDS) {
    if (lower.includes(kw)) {
      return `Título rechazado: "${titleCode}". Este tipo de documento no se acepta.`;
    }
  }
  return null;
}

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
// FUNCIÓN UNIFICADA — detecta Copart vs IAAI
// ──────────────────────────────────────────────────────────────────────────────

export async function scrapeVehicle(
  url: string,
): Promise<{ data?: CopartScrapedData; error?: string }> {
  if (url.toLowerCase().includes("iaai.com")) {
    return scrapeIaaiVehicle(url);
  }
  return scrapeCopartVehicle(url);
}

// ──────────────────────────────────────────────────────────────────────────────
// SCRAPING COPART
// ──────────────────────────────────────────────────────────────────────────────

export async function scrapeCopartVehicle(
  copartUrl: string,
): Promise<{ data?: CopartScrapedData; error?: string }> {
  const auth = process.env.DECODO_BASIC_AUTH;
  if (!auth) return { error: "Servicio de importación no configurado." };

  const lot = extractCopartLot(copartUrl);

  // ── 1 + 2. Camino rápido: endpoints JSON internos ──────────────────────────
  if (lot) {
    try {
      const fast = await scrapeViaCopartJsonApi(lot, auth);
      if (fast?.name) {
        const titleErr = validateTitleCode(fast.title_code);
        if (titleErr) return { error: titleErr };
        return { data: fast };
      }
    } catch {
      // sigue al fallback
    }
  }

  // ── 3. Fallback: render del HTML completo ────────────────────────────────
  try {
    const raw = await decodoFetch(copartUrl, auth, { headless: true });
    if (!raw) return { error: "El servicio de importación no respondió." };
    const html = extractDecodoBody(raw);
    if (!html) return { error: "Respuesta vacía del servicio de importación." };
    const data = extractFromCopartHtml(html);
    if (!data.name) {
      return { error: "No se pudo extraer la información del lote." };
    }
    const titleErr = validateTitleCode(data.title_code);
    if (titleErr) return { error: titleErr };
    return { data };
  } catch {
    return { error: "Error de conexión con el servicio de importación." };
  }
}

// ──────────────────────────────────────────────────────────────────────────────
// SCRAPING IAAI
// ──────────────────────────────────────────────────────────────────────────────

async function scrapeIaaiVehicle(
  iaaiUrl: string,
): Promise<{ data?: CopartScrapedData; error?: string }> {
  const auth = process.env.DECODO_BASIC_AUTH;
  if (!auth) return { error: "Servicio de importación no configurado." };

  try {
    const raw = await decodoFetch(iaaiUrl, auth, { headless: true });
    if (!raw) return { error: "El servicio de importación no respondió." };
    const html = extractDecodoBody(raw);
    if (!html) return { error: "Respuesta vacía del servicio de importación." };
    const data = extractFromIaaiHtml(html);
    if (!data.name) {
      return { error: "No se pudo extraer la información del lote IAAI." };
    }
    const titleErr = validateTitleCode(data.title_code);
    if (titleErr) return { error: titleErr };
    return { data };
  } catch {
    return { error: "Error de conexión con el servicio de importación." };
  }
}

// ──────────────────────────────────────────────────────────────────────────────
// API JSON DE COPART
// ──────────────────────────────────────────────────────────────────────────────

async function scrapeViaCopartJsonApi(
  lot: string,
  auth: string,
): Promise<CopartScrapedData | null> {
  const detailsUrl = `https://www.copart.com/public/data/lotdetails/solr/${lot}`;
  const imagesUrl = `https://www.copart.com/public/data/lotdetails/solr/lotImages/${lot}`;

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

async function decodoFetchJson(
  url: string,
  auth: string,
): Promise<Record<string, unknown> | null> {
  let raw = await decodoFetch(url, auth, { headless: false });
  let payload = raw ? extractJsonPayload(raw) : null;
  if (isGoodPayload(payload)) return payload;

  raw = await decodoFetch(url, auth, { headless: true });
  payload = raw ? extractJsonPayload(raw) : null;
  return isGoodPayload(payload) ? payload : null;
}

function isGoodPayload(
  p: Record<string, unknown> | null,
): p is Record<string, unknown> {
  if (!p) return false;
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
// EXTRACCIÓN DEL BODY DE DECODO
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
      return JSON.stringify(content);
    }
    if (typeof first.body === "string") return first.body;
  }
  if (typeof r.body === "string") return r.body;
  if (typeof r.content === "string") return r.content;
  return "";
}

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
// PARSEO DEL JSON SOLR DE COPART
// Campos conocidos:
//   ld=nombre  lcy=año  mkn=marca  lm=modelo  clr=color  tsmn=transmisión
//   yn=patio   orr=odómetro  ad=fecha subasta
//   egn=motor  drv=tren motriz  ft=combustible  tcd=título  rd=run&drive
// ──────────────────────────────────────────────────────────────────────────────

function parseLotDetailsJson(
  payload: Record<string, unknown>,
): CopartScrapedData {
  const data = payload.data as Record<string, unknown> | undefined;
  const lot = (data?.lotDetails ?? data ?? payload) as Record<string, unknown>;
  const result: CopartScrapedData = {};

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

  const ad = num(lot.ad);
  if (ad && ad > 0) {
    const d = new Date(ad);
    if (!isNaN(d.getTime())) {
      const bv = toBoliviaIso(ad);
      result.auction_date = bv.date;
      result.auction_end_at = bv.datetime;
    }
  }

  // ── Campos ampliados ──────────────────────────────────────────────────────
  const egn = str(lot.egn);
  if (egn) result.engine_type = toTitleCase(egn);

  const drv = str(lot.drv);
  if (drv) result.drivetrain = drv.toUpperCase();

  const ft = str(lot.ft);
  if (ft) result.fuel_type = toTitleCase(ft);

  const tcd = str(lot.tcd) ?? str(lot.titl) ?? str(lot.td);
  if (tcd) result.title_code = tcd;

  const rdVal = lot.rd;
  if (rdVal !== undefined && rdVal !== null) {
    if (typeof rdVal === "boolean") {
      result.run_and_drive = rdVal;
    } else {
      const rdStr = String(rdVal).toLowerCase();
      if (rdStr === "yes" || rdStr === "y" || rdStr === "true" || rdStr === "1") {
        result.run_and_drive = true;
      } else if (rdStr === "no" || rdStr === "n" || rdStr === "false" || rdStr === "0") {
        result.run_and_drive = false;
      }
    }
  }

  return result;
}

function pickOdometer(lot: Record<string, unknown>): number | undefined {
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
// PARSEO DE IMÁGENES COPART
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
// PARSEO DE HTML DE COPART (fallback)
// ──────────────────────────────────────────────────────────────────────────────

function extractFromCopartHtml(html: string): CopartScrapedData {
  const result: CopartScrapedData = {};

  const solrMatch = html.match(
    /cachedSolrLotDetailsStr\s*:\s*"((?:[^"\\]|\\.)*)"/,
  );
  if (solrMatch) {
    try {
      const solrJson = JSON.parse('"' + solrMatch[1] + '"');
      const solr = JSON.parse(solrJson) as Record<string, unknown>;
      Object.assign(result, parseLotDetailsJson({ data: solr }));

      const thumbUrls: string[] = [];
      collectCopartImageUrls(solr, thumbUrls);
      if (thumbUrls.length) result.images = deduplicateImageUrls(thumbUrls);
    } catch (e) {
      console.warn("Failed to parse cachedSolrLotDetailsStr:", e);
    }
  }

  if (!result.images?.length) {
    const cdn = extractCopartCdnUrls(html);
    if (cdn.length) result.images = deduplicateImageUrls(cdn);
  } else if (result.images.length < 5) {
    const cdn = extractCopartCdnUrls(html);
    result.images = deduplicateImageUrls([...result.images, ...cdn]);
  }

  if (!result.name) {
    for (const m of html.matchAll(
      /<script[^>]+type="application\/ld\+json"[^>]*>([\s\S]*?)<\/script>/gi,
    )) {
      try {
        const obj = JSON.parse(m[1]) as Record<string, unknown>;
        const items = Array.isArray(obj["@graph"]) ? obj["@graph"] : [obj];
        for (const item of items as Record<string, unknown>[]) {
          if (!result.name && typeof item.name === "string" && item.name.trim()) {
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

  if (!result.mileage) {
    const odoMatch = html.match(/odometer[^<]{0,30}?([\d,]+)\s*mi/i);
    if (odoMatch) {
      const m = parseInt(odoMatch[1].replace(/,/g, ""), 10);
      if (m > 0) result.mileage = m;
    }
  }

  if (!result.name) {
    const t = html.match(/<title[^>]*>([^<]+)<\/title>/i)?.[1];
    if (t) {
      const cleaned = decodeEntities(t.split("|")[0]).trim();
      if (cleaned) result.name = toTitleCase(cleaned);
    }
  }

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

function extractCopartCdnUrls(html: string): string[] {
  const re = /https:\/\/cs\.copart\.com\/[^\s"'\\<>]+?\.(?:jpe?g|png|webp)/gi;
  const found: string[] = [];
  for (const m of html.matchAll(re)) found.push(m[0]);
  return found;
}

// ──────────────────────────────────────────────────────────────────────────────
// PARSEO DE HTML DE IAAI
// ──────────────────────────────────────────────────────────────────────────────

function extractFromIaaiHtml(html: string): CopartScrapedData {
  const result: CopartScrapedData = {};

  // 1. __NEXT_DATA__ JSON (Next.js SPA)
  const ndMatch = html.match(
    /<script[^>]+id="__NEXT_DATA__"[^>]*>([\s\S]*?)<\/script>/i,
  );
  if (ndMatch) {
    try {
      const nd = JSON.parse(ndMatch[1]) as Record<string, unknown>;
      const vehicle = findIaaiVehicleNode(nd);
      if (vehicle) {
        Object.assign(result, parseIaaiVehicleNode(vehicle));
      }
    } catch {
      // continue to fallback
    }
  }

  // 2. JSON-LD fallback
  if (!result.name) {
    for (const m of html.matchAll(
      /<script[^>]+type="application\/ld\+json"[^>]*>([\s\S]*?)<\/script>/gi,
    )) {
      try {
        const obj = JSON.parse(m[1]) as Record<string, unknown>;
        const items = Array.isArray(obj["@graph"]) ? obj["@graph"] : [obj];
        for (const item of items as Record<string, unknown>[]) {
          if (!result.name && typeof item.name === "string" && item.name.trim()) {
            result.name = toTitleCase(item.name.trim());
          }
          if (!result.images?.length) {
            const img = Array.isArray(item.image) ? item.image[0] : item.image;
            if (typeof img === "string" && img.startsWith("https://")) {
              result.images = [img];
            }
          }
        }
      } catch {
        // ignore
      }
    }
  }

  // 3. Year from name
  if (!result.year && result.name) {
    const y = parseInt(result.name.match(/\b((?:19|20)\d{2})\b/)?.[1] ?? "", 10);
    const now = new Date().getFullYear();
    if (y >= 1990 && y <= now + 2) result.year = y;
  }

  // 4. Images from CDN patterns
  if (!result.images?.length) {
    const cdn = extractIaaiImageUrls(html);
    if (cdn.length) result.images = cdn;
  }

  return result;
}

/** Recursively searches a Next.js data tree for an IAAI vehicle detail object. */
function findIaaiVehicleNode(
  node: unknown,
  depth = 0,
): Record<string, unknown> | null {
  if (depth > 8 || !node || typeof node !== "object") return null;
  const obj = node as Record<string, unknown>;

  // Look for objects that have vehicle-like fields
  if (
    (typeof obj.stockNumber === "string" || typeof obj.autoId === "number") &&
    (typeof obj.make === "string" || typeof obj.title === "string")
  ) {
    return obj;
  }

  for (const v of Object.values(obj)) {
    if (Array.isArray(v)) {
      for (const item of v) {
        const found = findIaaiVehicleNode(item, depth + 1);
        if (found) return found;
      }
    } else {
      const found = findIaaiVehicleNode(v, depth + 1);
      if (found) return found;
    }
  }
  return null;
}

function parseIaaiVehicleNode(v: Record<string, unknown>): CopartScrapedData {
  const result: CopartScrapedData = {};

  // Name
  const title = str(v.title) ?? str(v.vehicleTitle);
  if (title) {
    result.name = toTitleCase(title);
  } else {
    const parts = [
      num(v.year) ?? num(v.modelYear),
      str(v.make),
      str(v.model),
      str(v.trim),
    ].filter(Boolean);
    if (parts.length) result.name = toTitleCase(parts.join(" "));
  }

  const year = num(v.year) ?? num(v.modelYear);
  if (year && year > 1980) result.year = year;

  const color = str(v.color) ?? str(v.primaryColor);
  if (color) result.color = toTitleCase(color);

  const transmission = str(v.transmission) ?? str(v.transmissionDescription);
  if (transmission) result.transmission = normTransmission(transmission);

  const location = str(v.location) ?? str(v.branchName) ?? str(v.auctionLocation);
  if (location) result.location = location;

  const odometer = num(v.odometer) ?? num(v.mileage) ?? num(v.odometerReading);
  if (odometer && odometer > 0) result.mileage = Math.round(odometer);

  // Auction date
  const saleDate =
    str(v.saleDateTime) ?? str(v.saleDate) ?? str(v.auctionDate) ?? str(v.endDate);
  if (saleDate) {
    const d = new Date(saleDate);
    if (!isNaN(d.getTime())) {
      const bv = toBoliviaIso(d.getTime());
      result.auction_date = bv.date;
      result.auction_end_at = bv.datetime;
    }
  }

  // Extended fields
  const engine = str(v.engineType) ?? str(v.engine) ?? str(v.engineDescription);
  if (engine) result.engine_type = toTitleCase(engine);

  const drv = str(v.driveType) ?? str(v.drivetrain) ?? str(v.driveDescription);
  if (drv) result.drivetrain = drv.toUpperCase();

  const fuel = str(v.fuelType) ?? str(v.fuel);
  if (fuel) result.fuel_type = toTitleCase(fuel);

  const titleCode =
    str(v.titleType) ?? str(v.titleCode) ?? str(v.documentType);
  if (titleCode) result.title_code = titleCode;

  const rad = v.runAndDrive ?? v.runsDrives;
  if (rad !== undefined && rad !== null) {
    if (typeof rad === "boolean") {
      result.run_and_drive = rad;
    } else {
      const s = String(rad).toLowerCase();
      result.run_and_drive = s === "yes" || s === "y" || s === "true" || s === "1";
    }
  }

  // Images
  const images = collectIaaiImages(v);
  if (images.length) result.images = images;

  return result;
}

function collectIaaiImages(node: unknown): string[] {
  const urls: string[] = [];
  collectIaaiImageUrls(node, urls);
  return [...new Set(urls)];
}

function collectIaaiImageUrls(node: unknown, acc: string[]): void {
  if (typeof node === "string") {
    if (isIaaiImageUrl(node)) acc.push(node);
    return;
  }
  if (Array.isArray(node)) {
    for (const item of node) collectIaaiImageUrls(item, acc);
    return;
  }
  if (node && typeof node === "object") {
    for (const v of Object.values(node)) collectIaaiImageUrls(v, acc);
  }
}

function isIaaiImageUrl(u: string): boolean {
  return (
    (u.includes("iaai.com") || u.includes("iaa.") || u.includes("iaa-ins.")) &&
    /\.(?:jpe?g|png|webp)(?:\?|$)/i.test(u)
  );
}

function extractIaaiImageUrls(html: string): string[] {
  const re = /https:\/\/[^\s"'<>]*?iaa[^\s"'<>]*?\.(?:jpe?g|png|webp)/gi;
  const found: string[] = [];
  for (const m of html.matchAll(re)) found.push(m[0]);
  return [...new Set(found)];
}

// ──────────────────────────────────────────────────────────────────────────────
// HELPERS DE IMÁGENES
// ──────────────────────────────────────────────────────────────────────────────

function toHighRes(url: string): string {
  return url.replace(/_thb(\.[a-z]+)$/i, "_hrs$1");
}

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

const BOLIVIA_OFFSET_MS = -4 * 60 * 60 * 1000;

function toBoliviaIso(utcMs: number): { date: string; datetime: string } {
  const local = new Date(utcMs + BOLIVIA_OFFSET_MS);
  return {
    date: local.toISOString().slice(0, 10),
    datetime: local.toISOString().slice(0, 16),
  };
}

function extractCopartLot(input: string): string | null {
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
