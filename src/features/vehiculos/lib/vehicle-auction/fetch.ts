import 'server-only'

/**
 * Transporte del proveedor de datos de subasta (apibara.tech, Copart+IAAI):
 * un único GET autenticado con `X-API-Key`. A diferencia de Decodo, apibara
 * devuelve JSON limpio directamente — no hay ningún sobre que desempacar. El
 * mapeo del contenido vive en `parse.ts`.
 */

import type { ApibaraVehicle, ProviderFetchResult } from './types'

const BASE_URL = 'https://apibara.tech/api/v1/vehicle-auction'

/**
 * Pide un vehículo a apibara.tech. `target.original` (la URL completa que
 * pegó el usuario, de Copart o IAAI) tiene prioridad y se resuelve vía
 * `GET /vehicles/urltodetails`; si falta (el usuario tipeó solo un número de
 * lote), se pide por lote suelto vía `GET /vehicles/{lot}` — apibara no
 * distingue plataforma para un lote suelto, es una limitación real de su API.
 *
 * El spec de apibara no documenta el shape del body de error para
 * 400/401/404/429/500 — la única señal confiable es el status code, nunca un
 * shape de body específico.
 */
export async function fetchApibaraVehicle(
  target: { lot: string; original?: string | undefined },
  apiKey: string,
): Promise<ProviderFetchResult> {
  const url = target.original
    ? `${BASE_URL}/vehicles/urltodetails?${new URLSearchParams({ url: target.original }).toString()}`
    : `${BASE_URL}/vehicles/${encodeURIComponent(target.lot)}`

  let res: Response
  try {
    res = await fetch(url, {
      headers: { 'X-API-Key': apiKey, Accept: 'application/json' },
      cache: 'no-store',
    })
  } catch {
    return { kind: 'provider_error' }
  }

  if (res.status === 404) {
    return { kind: 'not_found' }
  }
  if (res.status === 401) {
    return { kind: 'unauthorized' }
  }
  if (res.status === 429) {
    return { kind: 'quota_exceeded' }
  }
  if (res.status === 400) {
    return { kind: 'bad_request' }
  }
  if (!res.ok) {
    await logProviderError(res)
    return { kind: 'provider_error' }
  }

  const body: unknown = await res.json().catch(() => null)
  const vehicle =
    body && typeof body === 'object'
      ? (body as { data?: unknown }).data
      : undefined
  if (!vehicle || typeof vehicle !== 'object') {
    return { kind: 'provider_error' }
  }
  return { kind: 'ok', vehicle: vehicle as ApibaraVehicle }
}

/** Best-effort: apibara no garantiza un shape de error, solo se loguea si aparece. */
async function logProviderError(res: Response): Promise<void> {
  const body: unknown = await res.json().catch(() => null)
  const message =
    body &&
    typeof body === 'object' &&
    typeof (body as { message?: unknown }).message === 'string'
      ? (body as { message: string }).message
      : null
  console.error(
    `[apibara] ${res.status}${message ? `: ${message}` : ' (sin mensaje en el body)'}`,
  )
}
