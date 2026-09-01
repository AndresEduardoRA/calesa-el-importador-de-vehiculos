import {
  scrapeVehicle,
  type CopartScrapedData,
} from '@/features/vehiculos/actions/actions-copart'
import type { ScrapeResult } from '@/features/vehiculos/lib/vehicle-auction/types'
import { detectAuctionPlatform } from '@/features/cotizaciones/usa/utils/url'
import { create } from 'zustand'

export type ScrapingStatus = 'idle' | 'loading' | 'done' | 'error'

/** Cooldown tras un fallo: bloquea reintentos inmediatos en bucle. */
const COOLDOWN_MS = 5000

export interface LotScrape {
  status: ScrapingStatus
  data: CopartScrapedData | null
  /** Plataforma resuelta por apibara (puede diferir de lo que asumió el UI). */
  source?: 'copart' | 'iaai' | undefined
  partial: boolean
  imagesError: boolean
  errorMessage: string | null
  errorKind?: ScrapeResult['errorKind'] | null
  /** Timestamp hasta el que se bloquea un reintento tras fallo. */
  cooldownUntil: number
}

const EMPTY_LOT: LotScrape = {
  status: 'idle',
  data: null,
  partial: false,
  imagesError: false,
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
 * Clave de caché de `byLot`/`inFlight`. NO es solo el número de lote: si hay
 * `original` (URL pegada), incluye la plataforma detectada — dos lotes con
 * el mismo número en Copart y en IAAI no deben pisarse en la caché de
 * sesión. Sin `original` (lote suelto tecleado a mano) no hay forma de saber
 * la plataforma de antemano — límite real de apibara.tech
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
  clearLot: (key: string) => void
}

// Deduplicación de peticiones en vuelo: fuera del estado reactivo (a nivel de
// módulo, así sobrevive al desmontaje del modal). Si ya hay un scrape corriendo
// para una clave, no se dispara otro.
const inFlight = new Map<string, Promise<void>>()

/**
 * Store del importador de vehículos (apibara.tech: Copart + IAAI), resiliente
 * al cierre del modal (vive a nivel de módulo). Guarda el resultado por
 * lote/plataforma (caché), deduplica peticiones en vuelo y aplica cooldown
 * tras fallo — para no gastar llamadas a la API cara en vano.
 */
export const useScrapingStore = create<ScrapingState>((set, get) => ({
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

  importLot: async (input, opts) => {
    const force = opts?.force ?? false
    const key = lotCacheKey(input)
    const entry = get().byLot[key]
    const now = Date.now()

    // Caché de sesión: misma clave ya resuelta → no re-llama.
    if (!force && entry?.status === 'done' && entry.data) {
      return
    }
    // Dedup en vuelo: reutiliza la petición ya corriendo.
    const running = inFlight.get(key)
    if (running) {
      return running
    }
    // Cooldown tras fallo: no reintenta de inmediato.
    if (!force && entry && entry.cooldownUntil > now) {
      return
    }

    set((s) => ({
      byLot: { ...s.byLot, [key]: { ...EMPTY_LOT, status: 'loading' } },
    }))

    const p = (async () => {
      const result = await scrapeVehicle(input)
      set((s) => ({
        byLot: {
          ...s.byLot,
          [key]:
            result.error || !result.data
              ? {
                  ...EMPTY_LOT,
                  status: 'error',
                  errorMessage:
                    result.error ?? 'No se pudo importar el vehículo.',
                  errorKind: result.errorKind ?? null,
                  cooldownUntil: Date.now() + COOLDOWN_MS,
                }
              : {
                  status: 'done',
                  data: result.data,
                  source: result.source,
                  partial: result.partial ?? false,
                  imagesError: result.imagesError ?? false,
                  errorMessage: null,
                  errorKind: null,
                  cooldownUntil: 0,
                },
        },
      }))
    })()

    inFlight.set(key, p)
    try {
      await p
    } finally {
      inFlight.delete(key)
    }
  },
}))
