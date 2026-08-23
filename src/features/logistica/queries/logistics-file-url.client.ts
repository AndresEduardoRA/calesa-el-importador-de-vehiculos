import type { SignedLogisticsFile } from '../types'

/**
 * Margen de seguridad sobre la caducidad: una URL a la que le quedan menos de
 * 5 minutos se considera vencida y se vuelve a firmar. Cubre el reloj
 * desfasado del cliente, la latencia y el archivo grande que tarda en cargar.
 */
const EXPIRY_MARGIN_MS = 5 * 60 * 1000

/**
 * Caché de URLs firmadas por id de documento, a nivel de módulo (vive lo que
 * viva la pestaña).
 *
 * Existe para que reabrir la misma previsualización dos veces seguidas no pida
 * dos firmas, no para ahorrarse la última: una entrada solo se reusa si le
 * quedan más de `EXPIRY_MARGIN_MS`. Por eso una pestaña abierta tres horas
 * nunca sirve una URL vencida — refirma.
 */
const cache = new Map<string, SignedLogisticsFile>()

/**
 * URL firmada de un archivo del explorador, on-demand.
 *
 * A diferencia del resto de los `*.client.ts` de esta feature, no va contra
 * PostgREST con `@/lib/supabase/client` sino contra `/api/logistica/file-url`.
 * La razón está en el comentario de ese route handler y es de alcance, no de
 * comodidad: firmar en el browser exigiría tener el `storage_path`, y la policy
 * del bucket no discrimina por vehículo — con un path cualquiera, cualquier
 * autenticado firma cualquier objeto.
 *
 * Nunca se llama al renderizar una grilla: se llama al abrir UNA
 * previsualización. Una página de 24 archivos hace cero requests de firma.
 *
 * Devuelve el error como excepción para que el modal que la pidió lo muestre en
 * su propio recuadro con un botón de reintento.
 */
export async function fetchLogisticsFileUrl(
  documentId: string,
  { force = false }: { force?: boolean } = {},
): Promise<SignedLogisticsFile> {
  if (!force) {
    const hit = cache.get(documentId)
    if (hit && hit.expiresAt - Date.now() > EXPIRY_MARGIN_MS) {
      return hit
    }
  }

  const res = await fetch(
    `/api/logistica/file-url?doc=${encodeURIComponent(documentId)}`,
  )
  if (!res.ok) {
    const body = (await res.json().catch(() => null)) as {
      error?: string
    } | null
    throw new Error(body?.error ?? 'No se pudo abrir el archivo.')
  }

  const signed = (await res.json()) as SignedLogisticsFile
  cache.set(documentId, signed)
  return signed
}

/**
 * Descarta la URL cacheada de un documento. La llama la previsualización cuando
 * el navegador falla al cargar el archivo: el motivo más probable es que la
 * firma haya caducado, así que la siguiente lectura tiene que pedir una nueva
 * en vez de devolver la misma URL muerta.
 */
export function invalidateLogisticsFileUrl(documentId: string): void {
  cache.delete(documentId)
}
