/**
 * Clave de origen de un vehículo USA: `<plataforma>:<id del listado>` sacada de
 * su `source_url` (`copart:12345678`, `iaai:45862440`). Es lo que reemplaza la
 * comparación por host+path de antes: la guarda la base en `vehicles.source_key`
 * (trigger sobre `source_url`, índice parcial) y el lookup la busca por igualdad.
 *
 * ESPEJO de `public.vehicle_source_key` (migración `20261030150000`): las dos
 * regex son la misma. `source-key.sql-parity.test.ts` compara las dos funciones
 * sobre `source-key.cases.ts`, así que cambiar una sin la otra rompe el test.
 *
 * Qué tolera: http/https o sin esquema, `www.` y subdominios, puerto, mayúsculas,
 * query, hash, slug de Copart (`/lot/123/clean-title-…`), barra final y el sufijo
 * `~US` de IAAI. Qué no: dominios que solo terminan igual (`evilcopart.com`), la
 * forma `?lot=`, ids de menos de 6 o más de 9 dígitos (el mismo rango que
 * `normalizeCopartInput`). Con `[0-9]` y no `\d` para que ninguna regional cambie
 * lo que es un dígito.
 */
import { detectPlatformFromUrl } from '@/features/vehiculos/lib/vehicle-auction/platform'

const COPART_LOT_URL =
  /^(?:https?:\/\/)?(?:[a-z0-9-]+\.)*copart\.com(?::[0-9]+)?\/lot\/([0-9]{6,9})(?:[/?#~]|$)/i

const IAAI_ITEM_URL =
  /^(?:https?:\/\/)?(?:[a-z0-9-]+\.)*iaai\.com(?::[0-9]+)?\/vehicledetail\/([0-9]{6,9})(?:[/?#~]|$)/i

/** Lo único que se recorta: espacio, tab y saltos de línea (lo mismo que `btrim` en SQL). */
const EDGE_WHITESPACE = /^[ \t\r\n]+|[ \t\r\n]+$/g

/**
 * La clave del listado al que apunta `url`, o `null` si no identifica ninguno
 * (otra subasta, una búsqueda, un id fuera de rango, texto libre…). Nunca
 * explota con una entrada rota.
 */
export function sourceKeyFromUrl(
  url: string | null | undefined,
): string | null {
  if (!url) {
    return null
  }
  const clean = url.replace(EDGE_WHITESPACE, '')
  const copart = COPART_LOT_URL.exec(clean)
  if (copart) {
    return `copart:${copart[1]}`
  }
  const iaai = IAAI_ITEM_URL.exec(clean)
  if (iaai) {
    return `iaai:${iaai[1]}`
  }
  return null
}

/** El id del listado dentro de la clave (`copart:123` → `123`). */
export function listingIdOf(key: string): string {
  return key.slice(key.indexOf(':') + 1)
}

/**
 * El número que la subasta llama «lote» —lo que va en `vehicles.lot`— a partir
 * de lo que `normalizeCopartInput` devolvió, o `null` si no se puede saber sin
 * scrapear.
 *
 * En Copart el lote ES el número de la URL. En IAAI la URL trae el itemID del
 * listado y `vehicles.lot` guarda el `lot_number` (Stock #) que devuelve
 * apibara: son dos números distintos que se parecen (mismo rango), y tratar uno
 * como el otro encuentra el vehículo equivocado o ninguno. Un lote suelto, sin
 * URL, es siempre un lote.
 */
export function auctionLotOf(input: {
  lot: string
  original?: string | undefined
}): string | null {
  if (input.original && detectPlatformFromUrl(input.original) === 'iaai') {
    return null
  }
  return input.lot
}
