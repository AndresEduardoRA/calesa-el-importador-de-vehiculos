"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";

function s(v: FormDataEntryValue | null): string | null {
  const t = (v as string | null)?.trim();
  return t ? t : null;
}
function n(v: FormDataEntryValue | null): number | null {
  const t = s(v);
  if (t == null) return null;
  const num = Number(t);
  return Number.isFinite(num) ? num : null;
}

export async function createVehicle(formData: FormData) {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) redirect("/auth/login");

  const payload = {
    lot: s(formData.get("lot")) ?? "",
    name: s(formData.get("name")) ?? "",
    price: n(formData.get("price")),
    year: n(formData.get("year")),
    transmission: s(formData.get("transmission")) as never,
    color: s(formData.get("color")),
    vin: s(formData.get("vin")),
    location: s(formData.get("location")),
    auction_note: s(formData.get("auction_note")),
    image_url: s(formData.get("image_url")),
    image_url_2: s(formData.get("image_url_2")),
    image_url_3: s(formData.get("image_url_3")),
    image_url_4: s(formData.get("image_url_4")),
    image_url_5: s(formData.get("image_url_5")),
    auction_date: s(formData.get("auction_date")),
    auction_end_at: s(formData.get("auction_end_at")),
    auction_auto_state_id: s(formData.get("auction_auto_state_id")),
    created_by: user.id,
  };

  const { data, error } = await supabase
    .from("vehicles")
    .insert(payload)
    .select("id")
    .single();

  if (error) throw new Error(error.message);

  const initialState = s(formData.get("current_state_id"));
  if (initialState && data) {
    await supabase.rpc("change_vehicle_state", {
      p_vehicle_id: data.id,
      p_to_state_id: initialState,
      p_note: "Estado inicial",
    });
  }

  revalidatePath("/vehiculos");
  redirect(`/vehiculos/${data!.id}`);
}

export async function updateVehicle(id: string, formData: FormData) {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) redirect("/auth/login");

  const { error } = await supabase
    .from("vehicles")
    .update({
      lot: s(formData.get("lot")) ?? "",
      name: s(formData.get("name")) ?? "",
      price: n(formData.get("price")),
      year: n(formData.get("year")),
      transmission: s(formData.get("transmission")) as never,
      color: s(formData.get("color")),
      vin: s(formData.get("vin")),
      location: s(formData.get("location")),
      auction_note: s(formData.get("auction_note")),
      image_url: s(formData.get("image_url")),
      image_url_2: s(formData.get("image_url_2")),
      image_url_3: s(formData.get("image_url_3")),
      image_url_4: s(formData.get("image_url_4")),
      image_url_5: s(formData.get("image_url_5")),
      auction_date: s(formData.get("auction_date")),
      auction_end_at: s(formData.get("auction_end_at")),
      auction_auto_state_id: s(formData.get("auction_auto_state_id")),
      updated_by: user.id,
    })
    .eq("id", id);

  if (error) throw new Error(error.message);
  revalidatePath(`/vehiculos/${id}`);
  redirect(`/vehiculos/${id}`);
}

export async function changeVehicleState(
  vehicleId: string,
  toStateId: string,
  note: string | null,
) {
  const supabase = await createClient();
  const { error } = await supabase.rpc("change_vehicle_state", {
    p_vehicle_id: vehicleId,
    p_to_state_id: toStateId,
    p_note: note,
  });
  if (error) return { error: error.message };
  revalidatePath(`/vehiculos/${vehicleId}`);
  return { ok: true };
}

export async function linkVehicleToLead(
  vehicleId: string,
  leadId: string,
  notes: string | null,
) {
  const supabase = await createClient();
  const { error } = await supabase.rpc("link_vehicle_to_lead", {
    p_vehicle_id: vehicleId,
    p_lead_id: leadId,
    p_notes: notes,
  });
  if (error) return { error: error.message };
  revalidatePath(`/vehiculos/${vehicleId}`);
  return { ok: true };
}

export async function unlinkVehicleFromLead(
  vehicleId: string,
  notes: string | null,
) {
  const supabase = await createClient();
  const { error } = await supabase.rpc("unlink_vehicle_from_lead", {
    p_vehicle_id: vehicleId,
    p_notes: notes,
  });
  if (error) return { error: error.message };
  revalidatePath(`/vehiculos/${vehicleId}`);
  return { ok: true };
}

export async function addVehiclePayment(vehicleId: string, formData: FormData) {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return { error: "No autenticado" };

  const { error } = await supabase.from("vehicle_payments").insert({
    vehicle_id: vehicleId,
    lead_id: s(formData.get("lead_id")) ?? "",
    concept: s(formData.get("concept")) ?? "",
    amount_usd: n(formData.get("amount_usd")),
    amount_bob: n(formData.get("amount_bob")),
    payment_method: (s(formData.get("payment_method")) ?? "cash") as never,
    payment_date: s(formData.get("payment_date")) ?? new Date().toISOString().slice(0, 10),
    reference: s(formData.get("reference")),
    note: s(formData.get("note")),
    is_confirmed: formData.get("is_confirmed") === "on",
    created_by: user.id,
  });
  if (error) return { error: error.message };
  revalidatePath(`/vehiculos/${vehicleId}`);
  return { ok: true };
}

export async function addVehicleFollowUp(vehicleId: string, formData: FormData) {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return { error: "No autenticado" };

  const isReminder = formData.get("is_reminder") === "on";
  const { error } = await supabase.from("vehicle_follow_ups").insert({
    vehicle_id: vehicleId,
    created_by: user.id,
    type: (s(formData.get("type")) ?? "note") as never,
    visibility: (s(formData.get("visibility")) ?? "private") as never,
    summary: s(formData.get("summary")) ?? "",
    detail: s(formData.get("detail")),
    is_reminder: isReminder,
    reminder_at: isReminder ? s(formData.get("reminder_at")) : null,
  });
  if (error) return { error: error.message };
  revalidatePath(`/vehiculos/${vehicleId}`);
  return { ok: true };
}

// ─── Copart import helpers ────────────────────────────────────────────────────

export type CopartScrapedData = {
  name?: string;
  year?: number;
  vin?: string;
  color?: string;
  transmission?: "automatic" | "manual" | "cvt" | "other";
  price?: number;
  location?: string;
  image_url?: string;
  image_url_2?: string;
  image_url_3?: string;
  image_url_4?: string;
  image_url_5?: string;
  auction_date?: string;
  auction_end_at?: string;
};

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

export async function scrapeCopartVehicle(
  copartUrl: string,
): Promise<{ data?: CopartScrapedData; error?: string }> {
  const auth = process.env.DECODO_BASIC_AUTH;
  if (!auth) return { error: "Servicio de importación no configurado." };

  let res: Response;
  try {
    res = await fetch("https://scraper-api.decodo.com/v2/scrape", {
      method: "POST",
      headers: {
        Authorization: `Basic ${auth}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        url: copartUrl,
        proxy_pool: "premium",
        headless: "html",
        geo: "United States",
        locale: "en-us",
      }),
      cache: "no-store",
    });
  } catch {
    return { error: "Error de conexión con el servicio de importación." };
  }

  if (!res.ok) {
    return { error: `El servicio de importación respondió con error ${res.status}.` };
  }

  let body: unknown;
  try {
    body = await res.json();
  } catch {
    return { error: "Respuesta inválida del servicio de importación." };
  }

  return { data: parseDecodoResponse(body) };
}

// ─── Private parsing helpers ──────────────────────────────────────────────────

function parseDecodoResponse(raw: unknown): CopartScrapedData {
  if (!raw || typeof raw !== "object") return {};
  const r = raw as Record<string, unknown>;

  let html = "";

  // Estructura Decodo v2: { results: [{ content: { ... }, status_code: 200, ... }] }
  if (Array.isArray(r.results) && r.results.length > 0) {
    const first = r.results[0] as Record<string, unknown>;
    const content = first.content as Record<string, unknown> | undefined;
    if (content && typeof content.body === "string") {
      html = content.body;
    } else if (typeof first.body === "string") {
      html = first.body;
    } else if (typeof first.content === "string") {
      html = first.content;
    }
  } else if (typeof r.body === "string") {
    html = r.body;
  } else if (typeof r.content === "string") {
    html = r.content;
  }

  if (!html) {
    console.warn("Decodo response structure unrecognized:", JSON.stringify(r).slice(0, 500));
    return {};
  }

  return extractFromCopartHtml(html);
}

function extractFromCopartHtml(html: string): CopartScrapedData {
  const result: CopartScrapedData = {};

  // ── 1. FUENTE PRINCIPAL: cachedSolrLotDetailsStr ─────────────────────────
  const solrMatch = html.match(/cachedSolrLotDetailsStr\s*:\s*"((?:[^"\\]|\\.)*)"/);
  if (solrMatch) {
    try {
      const solrJson = JSON.parse('"' + solrMatch[1] + '"');
      const solr = JSON.parse(solrJson) as Record<string, unknown>;

      if (typeof solr.ld === "string" && solr.ld.trim()) {
        result.name = toTitleCase(solr.ld.trim());
      }

      if (typeof solr.fv === "string" && solr.fv.length >= 10) {
        result.vin = solr.fv.toUpperCase();
      }

      if (typeof solr.clr === "string") {
        result.color = toTitleCase(solr.clr);
      }

      if (typeof solr.tsmn === "string") {
        const t = solr.tsmn.toLowerCase();
        if (t.includes("auto")) result.transmission = "automatic";
        else if (t.includes("cvt")) result.transmission = "cvt";
        else if (t.includes("manual")) result.transmission = "manual";
        else result.transmission = "other";
      }

      const dynamic = solr.dynamicLotDetails as Record<string, unknown> | undefined;
      if (dynamic) {
        const bid = Number(dynamic.currentBid ?? dynamic.buyTodayBid ?? 0);
        if (bid > 0) result.price = bid;
      }

      if (typeof solr.lcy === "number" && solr.lcy > 1980) {
        result.year = solr.lcy;
      }

      if (typeof solr.yn === "string") {
        result.location = solr.yn;
      }

      if (typeof solr.ad === "number" && solr.ad > 0) {
        const d = new Date(solr.ad);
        if (!isNaN(d.getTime())) {
          result.auction_date = d.toISOString().slice(0, 10);
          result.auction_end_at = d.toISOString().slice(0, 16);
        }
      }

      // Collect gallery images from solr: tims = primary thumbnail,
      // imgs/thumbnails may be arrays of additional images.
      const thumbUrls: string[] = [];
      if (typeof solr.tims === "string" && solr.tims.startsWith("https://")) {
        thumbUrls.push(solr.tims);
      }

      // "imgs" is sometimes an array of image objects with a url/tims field
      const rawImgs = solr.imgs ?? solr.thumbnails ?? solr.imageUrls;
      if (Array.isArray(rawImgs)) {
        for (const item of rawImgs) {
          if (typeof item === "string" && item.startsWith("https://")) {
            thumbUrls.push(item);
          } else if (item && typeof item === "object") {
            const obj = item as Record<string, unknown>;
            const u = obj.url ?? obj.tims ?? obj.src ?? obj.href;
            if (typeof u === "string" && u.startsWith("https://")) thumbUrls.push(u);
          }
        }
      }

      assignImageUrls(result, thumbUrls);
    } catch (e) {
      console.warn("Failed to parse cachedSolrLotDetailsStr:", e);
    }
  }

  // ── 2. Scan raw HTML for additional Copart CDN thumbnail URLs ────────────
  if (!result.image_url || countImages(result) < 5) {
    const cdnUrls = extractCopartCdnUrls(html);
    const existing = collectImageUrls(result);
    const merged = deduplicateImageUrls([...existing, ...cdnUrls]);
    assignImageUrls(result, merged);
  }

  // ── 3. FALLBACK: JSON-LD ─────────────────────────────────────────────────
  if (!result.name || !result.vin) {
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
          if (!result.vin && typeof item.vehicleIdentificationNumber === "string") {
            result.vin = item.vehicleIdentificationNumber.toUpperCase();
          }
          if (!result.image_url) {
            const img = Array.isArray(item.image) ? item.image[0] : item.image;
            if (typeof img === "string" && img.startsWith("https://")) {
              result.image_url = img;
            }
          }
          if (!result.price && item.offers) {
            const offers = item.offers as Record<string, unknown>;
            const p = Number(offers.price);
            if (p > 0) result.price = p;
          }
          if (!result.auction_end_at && item["@type"] === "Event") {
            const end = item.endDate ?? item.startDate;
            if (typeof end === "string") {
              const d = new Date(end);
              if (!isNaN(d.getTime())) {
                result.auction_date = d.toISOString().slice(0, 10);
                result.auction_end_at = d.toISOString().slice(0, 16);
              }
            }
          }
        }
      } catch {
        // JSON-LD malformado — ignorar
      }
    }
  }

  // ── 4. FALLBACK: <title> para el nombre ─────────────────────────────────
  if (!result.name) {
    const t = html.match(/<title[^>]*>([^<]+)<\/title>/i)?.[1];
    if (t) {
      const cleaned = decodeEntities(t.split("|")[0]).trim();
      if (cleaned) result.name = toTitleCase(cleaned);
    }
  }

  // ── 5. Año desde el nombre si no vino del solr ──────────────────────────
  if (!result.year && result.name) {
    const y = parseInt(result.name.match(/\b((?:19|20)\d{2})\b/)?.[1] ?? "", 10);
    const now = new Date().getFullYear();
    if (y >= 1990 && y <= now + 2) result.year = y;
  }

  return result;
}

// ─── Image URL helpers ────────────────────────────────────────────────────────

const IMAGE_KEYS = [
  "image_url",
  "image_url_2",
  "image_url_3",
  "image_url_4",
  "image_url_5",
] as const;

/** Convert a Copart CDN thumbnail URL to its high-resolution variant. */
function toHighRes(url: string): string {
  // _thb → _hrs, _ful → keep (full is fine), others stay as-is
  return url.replace(/_thb(\.[a-z]+)$/i, "_hrs$1");
}

/** Scan raw HTML for Copart CDN thumbnail URLs. */
function extractCopartCdnUrls(html: string): string[] {
  // Copart CDN pattern: https://cs.copart.com/... ending with _thb, _hrs, or _ful extension
  const re = /https:\/\/cs\.copart\.com\/[^\s"'\\<>]+?_(?:thb|hrs|ful)\.[a-z]{3,4}/gi;
  const found: string[] = [];
  for (const m of html.matchAll(re)) {
    found.push(m[0]);
  }
  return found;
}

/** Remove duplicates, convert all to high-res, prefer _hrs over _thb for same base. */
function deduplicateImageUrls(urls: string[]): string[] {
  const bases = new Map<string, string>(); // base → best URL
  for (const raw of urls) {
    const hr = toHighRes(raw);
    // base = URL with resolution suffix stripped for comparison
    const base = hr.replace(/_(?:thb|hrs|ful)(\.[a-z]+)$/i, "$1");
    if (!bases.has(base)) {
      bases.set(base, hr);
    }
  }
  return Array.from(bases.values());
}

function collectImageUrls(data: CopartScrapedData): string[] {
  return IMAGE_KEYS.map((k) => data[k] ?? "").filter(Boolean) as string[];
}

function countImages(data: CopartScrapedData): number {
  return IMAGE_KEYS.filter((k) => !!data[k]).length;
}

/** Assign up to 5 image URLs to the result object in order. */
function assignImageUrls(result: CopartScrapedData, urls: string[]): void {
  const deduped = deduplicateImageUrls(urls).slice(0, 5);
  for (let i = 0; i < deduped.length; i++) {
    result[IMAGE_KEYS[i]] = deduped[i];
  }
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
