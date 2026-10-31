import { sourceKeyFromUrl } from '@/features/vehiculos/lib/source-key'
import {
  COPART_NO_VIN,
  COPART_OTHER_VIN,
  COPART_RICH,
  COPART_SPARSE,
  IAAI_RICH,
} from './fixtures/apibara-recorded'
import type { ApibaraVehicle, ProviderFetchResult } from './types'

/**
 * Modo fixture del scrape: respuestas grabadas en lugar de llamar a apibara.tech
 * (cada llamada es paga y el e2e no puede simularlas por la red: el `fetch` sale
 * del servidor de Next). Existe SÓLO para el e2e compilado.
 *
 * Hacen falta las dos variables: `E2E_PROD` la pone `pnpm test:e2e` y
 * `APIBARA_FIXTURE` sólo `playwright.config.ts`, y sólo cuando corre sobre lo
 * compilado. Con una sola (o ninguna) el scrape es el real; un despliegue no
 * las tiene.
 *
 * Reemplaza únicamente el transporte (`fetch.ts`): el mapeo (`parse.ts`), el
 * chequeo por VIN y el resto de `scrapeVehicle` corren de verdad.
 */
export function apibaraFixtureEnabled(
  env: Record<string, string | undefined> = process.env,
): boolean {
  return env['APIBARA_FIXTURE'] === '1' && env['E2E_PROD'] === '1'
}

/** Por clave de origen (la URL pegada) o, sin URL, por el lote suelto. */
const BY_KEY: Record<string, ApibaraVehicle> = {
  'copart:51015256': COPART_RICH,
  'copart:98436375': COPART_SPARSE,
  'iaai:45862440': IAAI_RICH,
  'copart:51015257': COPART_NO_VIN,
  'copart:51015258': COPART_OTHER_VIN,
}

const ALL = Object.values(BY_KEY)

export function fixtureFetch(target: {
  lot: string
  original?: string | undefined
}): ProviderFetchResult {
  const key = sourceKeyFromUrl(target.original)
  const vehicle = key
    ? BY_KEY[key]
    : ALL.find((v) => v.lot_number === target.lot)
  return vehicle ? { kind: 'ok', vehicle } : { kind: 'not_found' }
}
