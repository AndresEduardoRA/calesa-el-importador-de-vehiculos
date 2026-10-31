'use server'

import { fetchApibaraVehicle } from '@/features/vehiculos/lib/vehicle-auction/fetch'
import {
  mapApibaraVehicleToScrapedData,
  validateTitleCode,
  isYearBelowMinimum,
} from '@/features/vehiculos/lib/vehicle-auction/parse'
import { detectPlatformFromUrl } from '@/features/vehiculos/lib/vehicle-auction/platform'
import {
  apibaraFixtureEnabled,
  fixtureFetch,
} from '@/features/vehiculos/lib/vehicle-auction/fixture'
import type { ScrapeResult } from '@/features/vehiculos/lib/vehicle-auction/types'
import { lookupVehicleByVin } from '@/features/vehiculos/actions/vehicle-crud'
import { normalizedVinOrNull } from '@/features/vehiculos/lib/duplicate-detection'
import { auctionLotOf } from '@/features/vehiculos/lib/source-key'

// Re-export del tipo para mantener estable `@/features/vehiculos/actions/actions-copart`
// como origen de `CopartScrapedData` (lo importan cotizaciones y este módulo).
export type { CopartScrapedData } from '@/features/vehiculos/lib/vehicle-auction/types'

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
    try {
      new URL(input.original)
    } catch {
      return { error: 'URL inválida.', errorKind: 'bad_request' }
    }
    if (detectPlatformFromUrl(input.original) == null) {
      return {
        error: 'La URL debe ser de copart.com o iaai.com.',
        errorKind: 'bad_request',
      }
    }
  }

  // Sólo el e2e compilado (`fixture.ts`): respuestas grabadas, sin clave ni red.
  const fixture = apibaraFixtureEnabled() ? fixtureFetch(input) : null

  const apiKey = process.env.APIBARA_API_KEY
  if (!fixture && !apiKey) {
    return {
      error: 'Servicio de importación no configurado.',
      errorKind: 'unauthorized',
    }
  }

  const fetched = fixture ?? (await fetchApibaraVehicle(input, apiKey!))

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
    // El número que viene del input solo es un lote si no es el itemID de una
    // URL de IAAI (ahí `vehicles.lot` guarda el lot_number y el itemID es otra
    // cosa). Sin lote, el formulario lo pide: `imported-incomplete`.
    const lot = auctionLotOf(input)
    if (lot) {
      data.lot = lot
    }
  }
  if (!data.name) {
    return {
      error: 'El lote no devolvió información válida.',
      errorKind: 'validation',
    }
  }

  const titleErr = validateTitleCode(data.title_code)
  if (titleErr) {
    return { error: titleErr, errorKind: 'validation' }
  }

  // Capa 2 de duplicados: por VIN, la identidad real del vehículo — agarra
  // el mismo auto pegado desde Copart y desde IAAI, que la capa 1 (por URL,
  // ver checkExisting en vehicle-quick-find.tsx) no puede cruzar. Solo
  // cuesta la llamada extra cuando apibara trajo VIN. Avisa, no bloquea: el
  // caller decide con el vehículo existente a la vista.
  const vin = normalizedVinOrNull(data.vin)
  const duplicate = vin
    ? await lookupVehicleByVin(vin)
    : { vehicle: null, error: undefined }

  const imagesOk = (data.images?.length ?? 0) > 0
  return {
    data,
    ...(fetched.vehicle.platform ? { source: fetched.vehicle.platform } : {}),
    partial: !imagesOk,
    imagesError: !imagesOk,
    yearWarning: isYearBelowMinimum(data.year),
    ...(duplicate.vehicle ? { possibleDuplicate: duplicate.vehicle } : {}),
    // No se sabe si el VIN ya está en la base: se dice, no se calla.
    ...(duplicate.error ? { duplicateCheckFailed: true as const } : {}),
  }
}
