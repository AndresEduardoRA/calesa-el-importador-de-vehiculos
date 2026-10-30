import {
  scrapeVehicle,
  type CopartScrapedData,
} from '@/features/vehiculos/actions/actions-copart'
import type { ScrapeResult } from '@/features/vehiculos/lib/vehicle-auction/types'
import { detectAuctionPlatform } from '@/features/cotizaciones/usa/utils/url'
import { create } from 'zustand'

export type ScrapingStatus = 'idle' | 'loading' | 'waiting' | 'done' | 'error'

/**
 * Backoff DENTRO de una cadena de reintentos activa, entre un intento
 * fallido y el siguiente. Conceptualmente distinto de `COOLDOWN_MS` (abajo)
 * aunque hoy comparten valor.
 */
const RETRY_DELAY_MS = 5000
/** Intentos totales por cadena: 1 inicial + 4 reintentos. Nunca más. */
const MAX_ATTEMPTS = 5
/**
 * Cooldown tras un fallo YA LIQUIDADO (cadena terminada en 'error'): bloquea
 * un `importLot` NO forzado inmediato para el mismo lote. Mientras una
 * cadena sigue "ocupada" (`inFlight` tiene la clave, sea 'loading' o
 * 'waiting') este cooldown ni se consulta — cualquier llamada entrante se
 * resuelve contra `inFlight` antes de llegar a este chequeo. Los dos
 * mecanismos nunca compiten por la misma ventana de tiempo.
 */
const COOLDOWN_MS = 5000

export interface LotScrape {
  status: ScrapingStatus
  data: CopartScrapedData | null
  /** Plataforma resuelta por apibara (puede diferir de lo que asumió el UI). */
  source?: 'copart' | 'iaai' | undefined
  partial: boolean
  imagesError: boolean
  /** Año por debajo de MIN_VEHICLE_YEAR (vehiculos/lib/vehicle-auction/parse) — aviso, no bloquea. */
  yearWarning: boolean
  errorMessage: string | null
  errorKind?: ScrapeResult['errorKind'] | null
  /** Intento actual/último (1-based). Ausente en 'idle'/'done'. */
  attempt?: number
  /** Epoch ms del próximo intento automático — solo en status 'waiting'. */
  retryAt?: number
  /** true solo si se agotaron los MAX_ATTEMPTS intentos con provider_error. */
  retriesExhausted?: boolean
  /** Timestamp hasta el que se bloquea un reintento NO forzado tras fallo. */
  cooldownUntil: number
  /** Vehículo existente con el mismo VIN (capa 2 de duplicados) — aviso, no bloquea. */
  possibleDuplicate?: ScrapeResult['possibleDuplicate']
  /** La comprobación por VIN falló: no se sabe si ya está en la base. */
  duplicateCheckFailed?: true
}

const EMPTY_LOT: LotScrape = {
  status: 'idle',
  data: null,
  partial: false,
  imagesError: false,
  yearWarning: false,
  errorMessage: null,
  errorKind: null,
  cooldownUntil: 0,
}

export interface LotInput {
  lot: string
  /** URL completa tal cual la pegó el usuario, si la hay. */
  original?: string | undefined
}

/**
 * Clave de caché de `byLot`/`inFlight`/`tokens`. NO es solo el número de
 * lote: si hay `original` (URL pegada), incluye la plataforma detectada —
 * dos lotes con el mismo número en Copart y en IAAI no deben pisarse en la
 * caché de sesión. Sin `original` (lote suelto tecleado a mano) no hay
 * forma de saber la plataforma de antemano — límite real de apibara.tech
 * (`/vehicles/{slugVin}` no toma parámetro de plataforma) — así que la
 * clave es el lote desnudo en ese caso; queda un residuo irreducible (mismo
 * lote tecleado dos veces coincidiendo con vehículos reales de plataformas
 * distintas) que no se intenta resolver con heurísticas del lado cliente.
 */
export function lotCacheKey(input: LotInput): string {
  if (!input.original) {
    return input.lot
  }
  return `${detectAuctionPlatform(input.original) ?? 'unknown'}:${input.lot}`
}

/** Segundos que faltan hasta `retryAt` (0 si ya pasó o no hay ninguno). */
export function secondsUntil(
  retryAt: number | null | undefined,
  now: number,
): number {
  if (retryAt == null) {
    return 0
  }
  return Math.max(0, Math.ceil((retryAt - now) / 1000))
}

interface ScrapingState {
  /** Último lote consultado (para restaurar el modal al reabrir). */
  currentLot: string | null
  /**
   * Texto original pegado por el usuario (URL) asociado a `currentLot`, tal
   * cual — no una URL reconstruida del lote. `null` si tecleó solo el
   * número de lote (no hay URL de origen que guardar).
   */
  currentSourceUrl: string | null
  /** Resultado por lote (caché de sesión) — ver `lotCacheKey` para la clave. */
  byLot: Record<string, LotScrape>
  setCurrentLot: (lot: string | null) => void
  setCurrentSourceUrl: (url: string | null) => void
  importLot: (input: LotInput, opts?: { force?: boolean }) => Promise<void>
  /**
   * Cancela el reintento pendiente de una clave (si lo hay). Seguro de
   * llamar para una clave sin cadena viva (no-op) — cubre tanto el botón
   * "Cancelar" explícito como el cleanup automático al cerrar el modal o
   * cambiar de lote.
   */
  cancelRetry: (key: string) => void
  clearLot: (key: string) => void
}

// Dedup de peticiones en vuelo: fuera del estado reactivo (a nivel de
// módulo, así sobrevive al desmontaje del modal). Representa "ocupado"
// durante TODA la cadena de reintentos, incluidas las esperas entre
// intentos — no solo el fetch individual.
const inFlight = new Map<string, Promise<void>>()

// Token de cancelación/salto por clave. Mismo ciclo de vida que `inFlight`:
// se crean juntos al arrancar una cadena (en `importLot`), se borran juntos
// en su `finally`. Si tocás uno, tocá el otro.
interface RetryToken {
  cancelled: boolean
  /** Despierta la espera actual (setTimeout) SIN marcar `cancelled`. */
  skip?: (() => void) | undefined
}
const tokens = new Map<string, RetryToken>()

function isRetryable(kind: ScrapeResult['errorKind']): boolean {
  // Único kind que puede mejorar solo con el tiempo (5xx, red caída, JSON
  // inválido). not_found/unauthorized/quota_exceeded/bad_request/validation
  // son definitivos — reintentarlos es hacer esperar por una respuesta que
  // ya se tiene.
  return kind === 'provider_error'
}

function buildErrorEntry(
  result: { error?: string; errorKind?: ScrapeResult['errorKind'] },
  attempt: number,
  retriesExhausted: boolean,
): LotScrape {
  return {
    ...EMPTY_LOT,
    status: 'error',
    errorMessage: result.error ?? 'No se pudo importar el vehículo.',
    errorKind: result.errorKind ?? null,
    attempt,
    retriesExhausted,
    cooldownUntil: Date.now() + COOLDOWN_MS,
  }
}

function buildDoneEntry(result: ScrapeResult): LotScrape {
  return {
    status: 'done',
    data: result.data!,
    ...(result.source ? { source: result.source } : {}),
    ...(result.possibleDuplicate
      ? { possibleDuplicate: result.possibleDuplicate }
      : {}),
    ...(result.duplicateCheckFailed
      ? { duplicateCheckFailed: true as const }
      : {}),
    partial: result.partial ?? false,
    imagesError: result.imagesError ?? false,
    yearWarning: result.yearWarning ?? false,
    errorMessage: null,
    errorKind: null,
    cooldownUntil: 0,
  }
}

/**
 * Store del importador de vehículos (apibara.tech: Copart + IAAI), resiliente
 * al cierre del modal (vive a nivel de módulo). Guarda el resultado por
 * lote/plataforma (caché), deduplica peticiones en vuelo, reintenta
 * automáticamente los fallos de proveedor (hasta 5 intentos, 5s de espera
 * entre cada uno) y aplica cooldown tras un fallo liquidado — para no
 * gastar llamadas a la API cara en vano.
 */
export const useScrapingStore = create<ScrapingState>((set, get) => {
  /** Cadena completa de reintentos para una clave. Una sola promesa por clave. */
  async function runRetryLoop(
    key: string,
    input: LotInput,
    token: RetryToken,
  ): Promise<void> {
    for (let attempt = 1; attempt <= MAX_ATTEMPTS; attempt++) {
      set((s) => ({
        byLot: {
          ...s.byLot,
          [key]: { ...EMPTY_LOT, status: 'loading', attempt },
        },
      }))

      const result = await scrapeVehicle(input)
      const success = !!result.data && !result.error

      if (success) {
        set((s) => ({ byLot: { ...s.byLot, [key]: buildDoneEntry(result) } }))
        return
      }

      // Checkpoint 2: cancelar nunca fabrica un resultado para un intento ya
      // en vuelo. El fetch falló de verdad — se escribe como error terminal
      // (si no, la entrada quedaría atascada en 'loading' para siempre) pero
      // el loop retorna sin agendar nada más, sin importar el errorKind.
      if (token.cancelled) {
        set((s) => ({
          byLot: { ...s.byLot, [key]: buildErrorEntry(result, attempt, false) },
        }))
        return
      }

      const retryable = isRetryable(result.errorKind)
      const isLastAttempt = attempt === MAX_ATTEMPTS
      if (!retryable || isLastAttempt) {
        set((s) => ({
          byLot: {
            ...s.byLot,
            [key]: buildErrorEntry(result, attempt, retryable && isLastAttempt),
          },
        }))
        return
      }

      const retryAt = Date.now() + RETRY_DELAY_MS
      set((s) => ({
        byLot: {
          ...s.byLot,
          [key]: {
            ...EMPTY_LOT,
            status: 'waiting',
            errorMessage: result.error ?? 'No se pudo importar el vehículo.',
            errorKind: result.errorKind ?? null,
            attempt,
            retryAt,
          },
        },
      }))

      // Checkpoint 1: espera cancelable/saltable. `token.skip` la despierta
      // ya sea por cancelación (cancelRetry) o por un force que quiere
      // saltar la espera sin reiniciar el contador.
      await new Promise<void>((resolve) => {
        const t = setTimeout(resolve, RETRY_DELAY_MS)
        token.skip = () => {
          clearTimeout(t)
          resolve()
        }
      })
      token.skip = undefined
      if (token.cancelled) {
        // cancelRetry ya dejó la entrada en 'error' al cancelar — no hay
        // nada más que escribir acá.
        return
      }
    }
  }

  return {
    currentLot: null,
    currentSourceUrl: null,
    byLot: {},

    setCurrentLot: (lot) => set({ currentLot: lot }),
    setCurrentSourceUrl: (url) => set({ currentSourceUrl: url }),

    clearLot: (key) =>
      set((s) => {
        const { [key]: _drop, ...rest } = s.byLot
        return { byLot: rest }
      }),

    cancelRetry: (key) => {
      const token = tokens.get(key)
      if (!token || token.cancelled) {
        return
      }
      const cur = get().byLot[key]
      if (cur?.status === 'waiting') {
        token.cancelled = true
        token.skip?.()
        set((s) => {
          const { retryAt: _drop, ...rest } = s.byLot[key]!
          return { byLot: { ...s.byLot, [key]: { ...rest, status: 'error' } } }
        })
      } else if (cur?.status === 'loading') {
        // No se toca el store todavía: no hay nada real que escribir. El
        // checkpoint 2 de runRetryLoop escribe el resultado real cuando el
        // fetch en vuelo resuelva, sin agendar nada más.
        token.cancelled = true
      }
      // Cualquier otro estado ('idle'/'done'/'error' ya terminal): no-op.
    },

    importLot: async (input, opts) => {
      const force = opts?.force ?? false
      const key = lotCacheKey(input)
      const entry = get().byLot[key]
      const now = Date.now()

      // Caché de sesión: misma clave ya resuelta → no re-llama.
      if (!force && entry?.status === 'done' && entry.data) {
        return
      }

      const running = inFlight.get(key)
      if (running) {
        if (!force) {
          // Dedup en vuelo: reutiliza la cadena ya corriendo.
          return running
        }
        const token = tokens.get(key)
        if (token && !token.cancelled) {
          // Cadena viva: saltar la espera actual (si la hay) sin reiniciar
          // el contador — nunca dos llamadas encimadas.
          token.skip?.()
          return running
        }
        // Cadena cancelada pero todavía no terminó de limpiar
        // inFlight/tokens (ventana de microtask): esperar a que liquide y
        // recién ahí arrancar una cadena nueva de verdad. Así "cancelar"
        // siempre gana sobre "forzar" si se invocaron en algún punto de la
        // secuencia.
        await running
        return get().importLot(input, { force: true })
      }

      if (!force && entry && entry.cooldownUntil > now) {
        return
      }

      const token: RetryToken = { cancelled: false }
      tokens.set(key, token)
      const p = runRetryLoop(key, input, token)
      inFlight.set(key, p)
      try {
        await p
      } finally {
        if (tokens.get(key) === token) {
          tokens.delete(key)
        }
        if (inFlight.get(key) === p) {
          inFlight.delete(key)
        }
      }
    },
  }
})
