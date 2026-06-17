"use server";

import { createClient } from "@/lib/supabase/server";

// ──────────────────────────────────────────────────────────────────────────────
// TIPOS
// ──────────────────────────────────────────────────────────────────────────────

export type CopartScrapedData = {
  lot?: string;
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
  // Campos de detalle del lote
  engine_type?: string;
  drivetrain?: string;
  fuel_type?: string;
  title_code?: string;
  run_and_drive?: boolean;
  // Precios y daños
  price?: number; // currentBid (puja actual)
  buy_now_price?: number;
  estimated_retail_value?: number;
  primary_damage?: string;
  secondary_damage?: string;
  // Características del vehículo
  cylinders?: string;
  has_key?: boolean;
  vehicle_type?: string;
  body_style?: string;
};

export type ScrapeResult = {
  data?: CopartScrapedData;
  error?: string;
  /** true when vehicle info loaded but images failed to fetch */
  partial?: boolean;
  imagesError?: boolean;
  source?: "copart";
};

const MIN_VEHICLE_YEAR = 2025;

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
// ENTRY POINT PÚBLICO
// ──────────────────────────────────────────────────────────────────────────────

export async function scrapeVehicle(url: string): Promise<ScrapeResult> {
  let host: string;
  try {
    host = new URL(url).hostname.replace(/^www\./, "");
  } catch {
    return { error: "URL inválida." };
  }

  // if (host === "iaai.com") {
  //   const lot = extractIaaiLot(url);
  //   if (!lot)
  //     return { error: "No se pudo extraer el número de lote de la URL de IAAI." };

  //   const auth = process.env.DECODO_BASIC_AUTH;
  //   if (!auth) return { error: "Servicio de importación no configurado." };

  //   try {
  //     const result = await scrapeViaCopartJsonApi(lot, auth);
  //     if (result?.name) {
  //       const titleErr = validateTitleCode(result.title_code);
  //       if (titleErr) return { error: titleErr };
  //       if (!result.lot) result.lot = lot;
  //       return { data: result, source: "iaai", partial: false };
  //     }
  //   } catch {
  //     // fall through to partial
  //   }
  //   return { data: { lot }, partial: true, source: "iaai" };
  // }

  if (host === "copart.com") {
    const result = await scrapeCopartVehicle(url);
    if (result.data) {
      const imagesOk = (result.data.images?.length ?? 0) > 0;
      return { ...result, source: "copart", partial: !imagesOk, imagesError: !imagesOk };
    }
    return { ...result, source: "copart", partial: false };
  }

  return { error: "La URL debe ser de copart.com" };
}

// ──────────────────────────────────────────────────────────────────────────────
// SCRAPING COPART — solo endpoints JSON
// ──────────────────────────────────────────────────────────────────────────────

export async function scrapeCopartVehicle(
  copartUrl: string,
): Promise<{ data?: CopartScrapedData; error?: string }> {
  const auth = process.env.DECODO_BASIC_AUTH;
  if (!auth) return { error: "Servicio de importación no configurado." };

  const lot = extractCopartLot(copartUrl);
  if (!lot) return { error: "No se pudo extraer el número de lote de la URL." };

  try {
    const result = await scrapeViaCopartJsonApi(lot, auth);
    if (!result?.name)
      return { error: "No se pudo obtener la información del lote." };

    const titleErr = validateTitleCode(result.title_code);
    if (titleErr) return { error: titleErr };

    if (result.year != null && result.year < MIN_VEHICLE_YEAR) {
      return {
        error: `Vehículo del año ${result.year} no permitido. Solo se importan vehículos del año ${MIN_VEHICLE_YEAR} en adelante.`,
      };
    }

    return { data: result };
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
  if (!result.lot) result.lot = lot;

  // Retry images once if the parallel fetch failed (transient Decodo error).
  const finalImagesPayload = imagesPayload ?? await decodoFetchJson(imagesUrl, auth);
  if (finalImagesPayload) {
    const imgs = parseLotImagesJson(finalImagesPayload);
    if (imgs.length) result.images = imgs;
  }

  return result;
}

async function decodoFetchJson(
  url: string,
  auth: string,
): Promise<Record<string, unknown> | null> {
  const raw = await decodoFetch(url, auth);
  const payload = raw ? extractJsonPayload(raw) : null;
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
): Promise<unknown | null> {
  const body = {
    url: targetUrl,
    proxy_pool: "premium",
    geo: "United States",
    locale: "en-us",
  };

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
//   dd=daño primario  sdd/sddr=daño secundario  cy=cilindros  hk=llave
//   vehTypDesc=tipo vehículo  bstl=carrocería
//   hb=puja actual  bnp=precio buy-now  lotPlugAcv=valor retail estimado
//   dynamicLotDetails.currentBid=puja actual  dynamicLotDetails.buyTodayBid=buy now
// ──────────────────────────────────────────────────────────────────────────────

function parseLotDetailsJson(
  payload: Record<string, unknown>,
): CopartScrapedData {
  const data = payload.data as Record<string, unknown> | undefined;
  const lot = (data?.lotDetails ?? data ?? payload) as Record<string, unknown>;
  const dld = (data?.dynamicLotDetails ?? {}) as Record<string, unknown>;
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

  const egn = str(lot.egn);
  if (egn) result.engine_type = toTitleCase(egn);

  const drv = str(lot.drv);
  if (drv) result.drivetrain = drv.toUpperCase();

  const ft = str(lot.ft);
  if (ft) result.fuel_type = toTitleCase(ft);

  const tcd = str(lot.tcd) ?? str(lot.titl) ?? str(lot.td);
  if (tcd) result.title_code = tcd;

  const rdVal = lot.rd ?? dld.rd;
  if (rdVal != null && rdVal !== "") {
    if (typeof rdVal === "boolean") {
      result.run_and_drive = rdVal;
    } else if (typeof rdVal === "number") {
      result.run_and_drive = rdVal !== 0;
    } else {
      const rdStr = String(rdVal).toLowerCase().trim();
      if (/^(yes|y|true|1)$/.test(rdStr)) {
        result.run_and_drive = true;
      } else if (/^(no|n|false|0)$/.test(rdStr)) {
        result.run_and_drive = false;
      }
    }
  }

  // ── Precios ──────────────────────────────────────────────────────────────
  const currentBid = num(dld.currentBid) ?? num(lot.hb);
  if (currentBid && currentBid > 0) result.price = currentBid;

  const bnp = num(lot.bnp) ?? num(dld.buyTodayBid);
  if (bnp && bnp > 0) result.buy_now_price = bnp;

  const acv = num(lot.lotPlugAcv);
  if (acv && acv > 0) result.estimated_retail_value = acv;

  // ── Daños ────────────────────────────────────────────────────────────────
  const dd = str(lot.dd);
  if (dd) result.primary_damage = toTitleCase(dd);

  const sdd = str(lot.sdd) ?? str(lot.sddr);
  if (sdd) result.secondary_damage = toTitleCase(sdd);

  // ── Características ──────────────────────────────────────────────────────
  const cy = str(lot.cy);
  if (cy) result.cylinders = cy;

  const hk = str(lot.hk);
  if (hk !== undefined) result.has_key = hk.toUpperCase() === "YES";

  const vehType = str(lot.vehTypDesc) ?? str(lot.vehicleTypeCode);
  if (vehType) result.vehicle_type = toTitleCase(vehType);

  const bstl = str(lot.bstl);
  if (bstl) result.body_style = toTitleCase(bstl);

  const ln = str(lot.ln);
  if (ln) result.lot = ln;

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
  const data = payload.data as Record<string, unknown> | undefined;
  const imagesList = data?.imagesList as Record<string, unknown> | undefined;
  const content = imagesList?.content;
  if (!Array.isArray(content)) return [];

  const sorted = [...content].sort((a, b) => {
    const aSeq =
      typeof (a as Record<string, unknown>)?.imageSeqNumber === "number"
        ? ((a as Record<string, unknown>).imageSeqNumber as number)
        : 0;
    const bSeq =
      typeof (b as Record<string, unknown>)?.imageSeqNumber === "number"
        ? ((b as Record<string, unknown>).imageSeqNumber as number)
        : 0;
    return aSeq - bSeq;
  });

  const urls: string[] = [];
  for (const item of sorted) {
    if (!item || typeof item !== "object") continue;
    const img = item as Record<string, unknown>;
    const url =
      (typeof img.highResUrl === "string" && img.highResUrl) ||
      (typeof img.fullUrl === "string" && img.fullUrl) ||
      (typeof img.thumbnailUrl === "string" && img.thumbnailUrl) ||
      "";
    if (url && isCopartImageUrl(url)) urls.push(url);
  }
  return urls;
}

function isCopartImageUrl(u: string): boolean {
  return u.startsWith("https://cs.copart.com/") && u.length > 40;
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

// ──────────────────────────────────────────────────────────────────────────────
// SCRAPING PARCIAL: solo imágenes / solo información
// ──────────────────────────────────────────────────────────────────────────────

/** Fetches only the images for an already-known Copart lot number. */
export async function scrapeCopartImagesOnly(
  lot: string,
): Promise<{ images: string[]; error?: string }> {
  const auth = process.env.DECODO_BASIC_AUTH;
  if (!auth) return { images: [], error: "Servicio de importación no configurado." };

  const imagesUrl = `https://www.copart.com/public/data/lotdetails/solr/lotImages/${lot}`;
  try {
    // Two attempts — first parallel, then serial retry.
    let payload = await decodoFetchJson(imagesUrl, auth);
    if (!payload) payload = await decodoFetchJson(imagesUrl, auth);
    if (!payload) return { images: [], error: "No se pudieron cargar las imágenes. Intenta nuevamente." };
    const images = parseLotImagesJson(payload);
    if (!images.length) return { images: [], error: "El lote no tiene imágenes disponibles en Copart." };
    return { images };
  } catch {
    return { images: [], error: "Error de conexión al cargar imágenes." };
  }
}

/** Fetches only the vehicle details (no images) for a Copart URL. */
export async function scrapeCopartInfoOnly(
  copartUrl: string,
): Promise<{ data?: CopartScrapedData; error?: string }> {
  const auth = process.env.DECODO_BASIC_AUTH;
  if (!auth) return { error: "Servicio de importación no configurado." };

  const lot = extractCopartLot(copartUrl);
  if (!lot) return { error: "No se pudo extraer el número de lote de la URL." };

  const detailsUrl = `https://www.copart.com/public/data/lotdetails/solr/${lot}`;
  try {
    const detailsPayload = await decodoFetchJson(detailsUrl, auth);
    if (!detailsPayload) return { error: "No se pudo obtener la información del lote." };

    const result = parseLotDetailsJson(detailsPayload);
    if (!result.name) return { error: "El lote no devolvió información válida." };

    const titleErr = validateTitleCode(result.title_code);
    if (titleErr) return { error: titleErr };

    if (result.year != null && result.year < MIN_VEHICLE_YEAR) {
      return {
        error: `Vehículo del año ${result.year} no permitido. Solo se importan vehículos del año ${MIN_VEHICLE_YEAR} en adelante.`,
      };
    }

    if (!result.lot) result.lot = lot;
    return { data: result };
  } catch {
    return { error: "Error de conexión con el servicio de importación." };
  }
}

// function extractIaaiLot(url: string): string | null {
//   const match = url.match(/\/VehicleDetail\/(\d+)/i);
//   return match ? match[1] : null;
// }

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
