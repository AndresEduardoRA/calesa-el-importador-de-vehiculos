'use server'

import { fetchApibaraVehicle } from '@/features/vehiculos/lib/vehicle-auction/fetch'
import {
  mapApibaraVehicleToScrapedData,
  validateTitleCode,
  MIN_VEHICLE_YEAR,
} from '@/features/vehiculos/lib/vehicle-auction/parse'
import type { ScrapeResult } from '@/features/vehiculos/lib/vehicle-auction/types'
import { lookupVehicleByVin } from '@/features/vehiculos/actions/vehicle-crud'
import { normalizedVinOrNull } from '@/features/vehiculos/lib/duplicate-detection'

// Re-export del tipo para mantener estable `@/features/vehiculos/actions/actions-copart`
// como origen de `CopartScrapedData` (lo importan cotizaciones y este módulo).
export type { CopartScrapedData } from '@/features/vehiculos/lib/vehicle-auction/types'

const SUPPORTED_HOSTS = ['copart.com', 'iaai.com']

// ──────────────────────────────────────────────────────────────────────────────
// ENTRY POINT PÚBLICO
// ──────────────────────────────────────────────────────────────────────────────

/**
 * Importa un vehículo desde apibara.tech (Copart o IAAI). `input.original`
 * (URL completa pegada por el usuario) tiene prioridad; si falta, se busca
 * por `input.lot` suelto. `normalizeCopartInput` (`cotizaciones/usa/utils/`)
 * ya validó el shape del input del lado del cliente — acá se revalida el
 * host por las dudas, porque una server action es un endpoint público.
 */
export async function scrapeVehicle(input: {
  lot: string
  original?: string | undefined
}): Promise<ScrapeResult> {
  if (input.original) {
    let host: string
    try {
      host = new URL(input.original).hostname.replace(/^www\./, '')
    } catch {
      return { error: 'URL inválida.', errorKind: 'bad_request' }
    }
    if (!SUPPORTED_HOSTS.some((h) => host === h || host.endsWith(`.${h}`))) {
      return {
        error: 'La URL debe ser de copart.com o iaai.com.',
        errorKind: 'bad_request',
      }
    }
  }

  const apiKey = process.env.APIBARA_API_KEY
  if (!apiKey) {
    return {
      error: 'Servicio de importación no configurado.',
      errorKind: 'unauthorized',
    }
  }

  const fetched = await fetchApibaraVehicle(input, apiKey)

  switch (fetched.kind) {
    case 'not_found':
      return {
        error: 'El lote no existe o ya no está disponible.',
        errorKind: 'not_found',
      }
    case 'unauthorized':
      return {
        error: 'La clave de apibara.tech no es válida.',
        errorKind: 'unauthorized',
      }
    case 'quota_exceeded':
      return {
        error: 'Se agotó la cuota de apibara.tech de este mes.',
        errorKind: 'quota_exceeded',
      }
    case 'bad_request':
      return {
        error: 'No se pudo leer esa URL o lote.',
        errorKind: 'bad_request',
      }
    case 'provider_error':
      return {
        error: 'Error de conexión con el servicio de importación.',
        errorKind: 'provider_error',
      }
  }

  const data = mapApibaraVehicleToScrapedData(fetched.vehicle)
  if (!data.lot) {
    data.lot = input.lot
  }
  if (!data.name) {
    return {
      error: 'El lote no devolvió información válida.',
      errorKind: 'provider_error',
    }
  }

  const titleErr = validateTitleCode(data.title_code)
  if (titleErr) {
    return { error: titleErr, errorKind: 'validation' }
  }

  if (data.year != null && data.year < MIN_VEHICLE_YEAR) {
    return {
      error: `Vehículo del año ${data.year} no permitido. Solo se importan vehículos del año ${MIN_VEHICLE_YEAR} en adelante.`,
      errorKind: 'validation',
    }
  }

  // Capa 2 de duplicados: por VIN, la identidad real del vehículo — agarra
  // el mismo auto pegado desde Copart y desde IAAI, que la capa 1 (por URL,
  // ver checkExisting en vehicle-quick-find.tsx) no puede cruzar. Solo
  // cuesta la llamada extra cuando apibara trajo VIN. Avisa, no bloquea: el
  // caller decide con el vehículo existente a la vista.
  const vin = normalizedVinOrNull(data.vin)
  const duplicate = vin ? await lookupVehicleByVin(vin) : { vehicle: null }

  const imagesOk = (data.images?.length ?? 0) > 0
  return {
    data,
    ...(fetched.vehicle.platform ? { source: fetched.vehicle.platform } : {}),
    partial: !imagesOk,
    imagesError: !imagesOk,
    ...(duplicate.vehicle ? { possibleDuplicate: duplicate.vehicle } : {}),
  }
}
