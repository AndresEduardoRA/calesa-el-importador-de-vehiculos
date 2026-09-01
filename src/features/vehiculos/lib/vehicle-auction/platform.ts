/**
 * Detección de plataforma de subasta (Copart/IAAI) a partir de la URL
 * pegada por el usuario — por hostname exacto o subdominio, único punto de
 * verdad para esta regla. La usan tanto la validación de `scrapeVehicle`
 * (¿la URL es de una plataforma soportada?) como la escritura de
 * `vehicles.platform` en `vehicle-crud.ts`/`actions.ts` — antes había dos
 * copias (esta y `detectAuctionPlatform` en `cotizaciones/usa/utils/url.ts`,
 * por substring en vez de hostname) que podían desincronizarse.
 *
 * `cotizaciones/usa/utils/url.ts` no se tocó: resuelve un problema distinto
 * (cache-key + label de UI, nunca escribe a la BD) y no vale la pena
 * unificarlo acá.
 */
import type { AuctionPlatform } from '@/types/database'

const PLATFORM_HOSTS: Record<AuctionPlatform, string> = {
  copart: 'copart.com',
  iaai: 'iaai.com',
}

/**
 * `null` si la URL no es parseable o su host no es de ninguna plataforma
 * soportada — nunca explota con una URL rota.
 */
export function detectPlatformFromUrl(
  url: string | null | undefined,
): AuctionPlatform | null {
  if (!url) {
    return null
  }
  let host: string
  try {
    host = new URL(url).hostname.replace(/^www\./, '').toLowerCase()
  } catch {
    return null
  }
  for (const [platform, h] of Object.entries(PLATFORM_HOSTS) as Array<
    [AuctionPlatform, string]
  >) {
    if (host === h || host.endsWith(`.${h}`)) {
      return platform
    }
  }
  return null
}
