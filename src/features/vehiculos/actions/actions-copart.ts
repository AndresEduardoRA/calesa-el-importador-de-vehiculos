'use server'

import { createClient } from '@/lib/supabase/server'
import { decodoFetchJson } from '@/features/vehiculos/lib/copart/fetch'
import {
  parseLotDetailsJson,
  parseLotImagesJson,
  extractCopartLot,
  validateTitleCode,
  MIN_VEHICLE_YEAR,
} from '@/features/vehiculos/lib/copart/parse'
import type {
  CopartScrapedData,
  ScrapeResult,
} from '@/features/vehiculos/lib/copart/types'

// Re-export del tipo para mantener estable `@/features/vehiculos/actions/actions-copart`
// como origen de `CopartScrapedData` (lo importan cotizaciones y este módulo).
export type { CopartScrapedData } from '@/features/vehiculos/lib/copart/types'

// ──────────────────────────────────────────────────────────────────────────────
// VERIFICAR LOTE EXISTENTE
// ──────────────────────────────────────────────────────────────────────────────

export async function checkLotExists(
  lot: string,
): Promise<{ exists: boolean; error?: string }> {
  const supabase = await createClient()
  const { data, error } = await supabase
    .from('vehicles')
    .select('id')
    .eq('lot', lot)
    .is('deleted_at', null)
    .maybeSingle()
  if (error) {
    return { exists: false, error: error.message }
  }
  return { exists: !!data }
}

// ──────────────────────────────────────────────────────────────────────────────
// ENTRY POINT PÚBLICO
// ──────────────────────────────────────────────────────────────────────────────

export async function scrapeVehicle(url: string): Promise<ScrapeResult> {
  let host: string
  try {
    host = new URL(url).hostname.replace(/^www\./, '')
  } catch {
    return { error: 'URL inválida.' }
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

  if (host === 'copart.com') {
    const result = await scrapeCopartVehicle(url)
    if (result.data) {
      const imagesOk = (result.data.images?.length ?? 0) > 0
      return {
        ...result,
        source: 'copart',
        partial: !imagesOk,
        imagesError: !imagesOk,
      }
    }
    return { ...result, source: 'copart', partial: false }
  }

  return { error: 'La URL debe ser de copart.com' }
}

// ──────────────────────────────────────────────────────────────────────────────
// SCRAPING COPART — solo endpoints JSON
// ──────────────────────────────────────────────────────────────────────────────

export async function scrapeCopartVehicle(
  copartUrl: string,
): Promise<{ data?: CopartScrapedData; error?: string }> {
  const auth = process.env.DECODO_BASIC_AUTH
  if (!auth) {
    return { error: 'Servicio de importación no configurado.' }
  }

  const lot = extractCopartLot(copartUrl)
  if (!lot) {
    return { error: 'No se pudo extraer el número de lote de la URL.' }
  }

  try {
    const result = await scrapeViaCopartJsonApi(lot, auth)
    if (!result?.name) {
      return { error: 'No se pudo obtener la información del lote.' }
    }

    const titleErr = validateTitleCode(result.title_code)
    if (titleErr) {
      return { error: titleErr }
    }

    if (result.year != null && result.year < MIN_VEHICLE_YEAR) {
      return {
        error: `Vehículo del año ${result.year} no permitido. Solo se importan vehículos del año ${MIN_VEHICLE_YEAR} en adelante.`,
      }
    }

    return { data: result }
  } catch {
    return { error: 'Error de conexión con el servicio de importación.' }
  }
}

/** Orquesta el scrape completo de un lote: detalles + imágenes (con reintento). */
async function scrapeViaCopartJsonApi(
  lot: string,
  auth: string,
): Promise<CopartScrapedData | null> {
  const detailsUrl = `https://www.copart.com/public/data/lotdetails/solr/${lot}`
  const imagesUrl = `https://www.copart.com/public/data/lotdetails/solr/lotImages/${lot}`

  const [detailsPayload, imagesPayload] = await Promise.all([
    decodoFetchJson(detailsUrl, auth),
    decodoFetchJson(imagesUrl, auth),
  ])

  if (!detailsPayload) {
    return null
  }

  const result = parseLotDetailsJson(detailsPayload)
  if (!result.name) {
    return null
  }
  if (!result.lot) {
    result.lot = lot
  }

  // Retry images once if the parallel fetch failed (transient Decodo error).
  const finalImagesPayload =
    imagesPayload ?? (await decodoFetchJson(imagesUrl, auth))
  if (finalImagesPayload) {
    const imgs = parseLotImagesJson(finalImagesPayload)
    if (imgs.length) {
      result.images = imgs
    }
  }

  return result
}

// ──────────────────────────────────────────────────────────────────────────────
// SCRAPING PARCIAL: solo imágenes / solo información
// ──────────────────────────────────────────────────────────────────────────────

/** Fetches only the images for an already-known Copart lot number. */
export async function scrapeCopartImagesOnly(
  lot: string,
): Promise<{ images: string[]; error?: string }> {
  const auth = process.env.DECODO_BASIC_AUTH
  if (!auth) {
    return { images: [], error: 'Servicio de importación no configurado.' }
  }

  const imagesUrl = `https://www.copart.com/public/data/lotdetails/solr/lotImages/${lot}`
  try {
    // Two attempts — first parallel, then serial retry.
    let payload = await decodoFetchJson(imagesUrl, auth)
    if (!payload) {
      payload = await decodoFetchJson(imagesUrl, auth)
    }
    if (!payload) {
      return {
        images: [],
        error: 'No se pudieron cargar las imágenes. Intenta nuevamente.',
      }
    }
    const images = parseLotImagesJson(payload)
    if (!images.length) {
      return {
        images: [],
        error: 'El lote no tiene imágenes disponibles en Copart.',
      }
    }
    return { images }
  } catch {
    return { images: [], error: 'Error de conexión al cargar imágenes.' }
  }
}

/** Fetches only the vehicle details (no images) for a Copart URL. */
export async function scrapeCopartInfoOnly(
  copartUrl: string,
): Promise<{ data?: CopartScrapedData; error?: string }> {
  const auth = process.env.DECODO_BASIC_AUTH
  if (!auth) {
    return { error: 'Servicio de importación no configurado.' }
  }

  const lot = extractCopartLot(copartUrl)
  if (!lot) {
    return { error: 'No se pudo extraer el número de lote de la URL.' }
  }

  const detailsUrl = `https://www.copart.com/public/data/lotdetails/solr/${lot}`
  try {
    const detailsPayload = await decodoFetchJson(detailsUrl, auth)
    if (!detailsPayload) {
      return { error: 'No se pudo obtener la información del lote.' }
    }

    const result = parseLotDetailsJson(detailsPayload)
    if (!result.name) {
      return { error: 'El lote no devolvió información válida.' }
    }

    const titleErr = validateTitleCode(result.title_code)
    if (titleErr) {
      return { error: titleErr }
    }

    if (result.year != null && result.year < MIN_VEHICLE_YEAR) {
      return {
        error: `Vehículo del año ${result.year} no permitido. Solo se importan vehículos del año ${MIN_VEHICLE_YEAR} en adelante.`,
      }
    }

    if (!result.lot) {
      result.lot = lot
    }
    return { data: result }
  } catch {
    return { error: 'Error de conexión con el servicio de importación.' }
  }
}

// function extractIaaiLot(url: string): string | null {
//   const match = url.match(/\/VehicleDetail\/(\d+)/i);
//   return match ? match[1] : null;
// }
