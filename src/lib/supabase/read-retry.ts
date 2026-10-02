/**
 * Lectura de Supabase que **no convierte una falla transitoria en «vacío»**.
 *
 * El patrón que reemplaza: `const { data } = await supabase.rpc(...)` seguido
 * de `data ?? []`. Un 502 del gateway deja `data` en `null` y el llamante lo
 * lee como «sin permisos» o «sin roles», sin ningún registro: el dueño veía
 * «Solo lectura» o un 404 en las rutas que se cierran por clave, y nada en los
 * logs explicaba por qué.
 *
 * Qué hace, y nada más:
 *
 *   1. **Registra** cada intento fallido con un prefijo buscable
 *      (`[supabase-read]`), el estado y el código.
 *   2. **Un único reintento** si el fallo es transitorio: 502/503/504 o error
 *      de red (`status: 0` en supabase-js, que no lanza). Va por llamada y no
 *      por cliente a propósito: sólo se usa en lecturas (`STABLE`, sin
 *      efectos), y reintentar un POST que escribe no es seguro.
 *   3. **Lanza** `SupabaseReadError` si el reintento también falla, o si el
 *      error no era transitorio (RLS, función inexistente, SQL roto): eso no
 *      mejora reintentando, y es justo lo que no debe pasar por «vacío». El
 *      error boundary lo muestra con un botón de reintentar.
 *
 * `tolerate` es la salida para el error que **es** una respuesta legítima: el
 * `PGRST116` de un `.single()` sin filas, o un 4xx de auth que significa «sin
 * sesión». Esos devuelven `data: null` sin registrar ni reintentar.
 */

export interface SupabaseReadFailure {
  message?: string | undefined
  code?: string | null | undefined
}

export interface SupabaseReadResult<T> {
  data: T | null
  error: SupabaseReadFailure | null
  status: number
}

export interface ReadRetryOptions {
  /** Un error que es una respuesta válida, no una falla. */
  tolerate?: (error: SupabaseReadFailure, status: number) => boolean
  /** Espera antes del único reintento. */
  retryDelayMs?: number
}

export const READ_ERROR_PREFIX = '[supabase-read]'

const DEFAULT_RETRY_DELAY_MS = 200
const MAX_MESSAGE_CHARS = 300

export class SupabaseReadError extends Error {
  readonly label: string
  readonly status: number
  readonly code: string | null

  constructor(
    label: string,
    status: number,
    code: string | null,
    detail: string,
  ) {
    super(
      `${label} falló (estado ${status}${code ? `, código ${code}` : ''}): ${detail}`,
    )
    this.name = 'SupabaseReadError'
    this.label = label
    this.status = status
    this.code = code
  }
}

/** 502/503/504, o `0`: supabase-js devuelve así un fallo de red (no lanza). */
export function isTransientStatus(status: number): boolean {
  return status === 0 || status === 502 || status === 503 || status === 504
}

const sleep = (ms: number) =>
  new Promise<void>((resolve) => setTimeout(resolve, ms))

/**
 * Ejecuta `run` y devuelve su `data`. `null` sólo si `tolerate` aceptó el
 * error; en cualquier otra falla lanza `SupabaseReadError`.
 */
export async function readWithRetry<T>(
  label: string,
  run: () => PromiseLike<SupabaseReadResult<T>>,
  options: ReadRetryOptions = {},
): Promise<T | null> {
  const { tolerate, retryDelayMs = DEFAULT_RETRY_DELAY_MS } = options

  for (let attempt = 1; ; attempt++) {
    const { data, error, status } = await run()
    if (!error) {
      return data
    }
    if (tolerate?.(error, status)) {
      return null
    }

    const code = error.code ? error.code : null
    // Un 502 trae el HTML del gateway como `message`: se recorta.
    const message = (error.message ?? '').slice(0, MAX_MESSAGE_CHARS)
    const willRetry = attempt === 1 && isTransientStatus(status)
    console.error(READ_ERROR_PREFIX, label, {
      status,
      code,
      message,
      attempt,
      willRetry,
    })

    if (!willRetry) {
      throw new SupabaseReadError(label, status, code, message)
    }
    await sleep(retryDelayMs)
  }
}
