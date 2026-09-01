import {
  scrapeVehicle,
  scrapeCopartImagesOnly,
  type CopartScrapedData,
} from '@/features/vehiculos/actions/actions-copart'
import { toCopartUrl } from '@/features/cotizaciones/usa/utils/url'
import { create } from 'zustand'

export type ScrapingStatus = 'idle' | 'loading' | 'done' | 'error'

/** Cooldown tras un fallo: bloquea reintentos inmediatos en bucle. */
const COOLDOWN_MS = 5000

export interface LotScrape {
  status: ScrapingStatus
  data: CopartScrapedData | null
  partial: boolean
  imagesError: boolean
  errorMessage: string | null
  /** Timestamp hasta el que se bloquea un reintento tras fallo. */
  cooldownUntil: number
}

const EMPTY_LOT: LotScrape = {
  status: 'idle',
  data: null,
  partial: false,
  imagesError: false,
  errorMessage: null,
  cooldownUntil: 0,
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
  /** Resultado por lote (caché de sesión). */
  byLot: Record<string, LotScrape>
  setCurrentLot: (lot: string | null) => void
  setCurrentSourceUrl: (url: string | null) => void
  importLot: (lot: string, opts?: { force?: boolean }) => Promise<void>
  scrapeImages: (lot: string) => Promise<void>
  clearLot: (lot: string) => void
}

// Deduplicación de peticiones en vuelo: fuera del estado reactivo (a nivel de
// módulo, así sobrevive al desmontaje del modal). Si ya hay un scrape corriendo
// para un lote, no se dispara otro.
const inFlight = new Map<string, Promise<void>>()

/**
 * Store del scraping de Copart, resiliente al cierre del modal (vive a nivel de
 * módulo). Guarda el resultado por lote (caché), deduplica peticiones en vuelo y
 * aplica cooldown tras fallo — para no gastar llamadas a la API cara en vano.
 */
export const useScrapingStore = create<ScrapingState>((set, get) => ({
  currentLot: null,
  currentSourceUrl: null,
  byLot: {},

  setCurrentLot: (lot) => set({ currentLot: lot }),
  setCurrentSourceUrl: (url) => set({ currentSourceUrl: url }),

  clearLot: (lot) =>
    set((s) => {
      const { [lot]: _drop, ...rest } = s.byLot
      return { byLot: rest }
    }),

  importLot: async (lot, opts) => {
    const force = opts?.force ?? false
    const entry = get().byLot[lot]
    const now = Date.now()

    // Caché de sesión: mismo lote ya resuelto → no re-llama.
    if (!force && entry?.status === 'done' && entry.data) {
      return
    }
    // Dedup en vuelo: reutiliza la petición ya corriendo.
    const running = inFlight.get(lot)
    if (running) {
      return running
    }
    // Cooldown tras fallo: no reintenta de inmediato.
    if (!force && entry && entry.cooldownUntil > now) {
      return
    }

    set((s) => ({
      byLot: { ...s.byLot, [lot]: { ...EMPTY_LOT, status: 'loading' } },
    }))

    const p = (async () => {
      const result = await scrapeVehicle(toCopartUrl(lot))
      set((s) => ({
        byLot: {
          ...s.byLot,
          [lot]:
            result.error || !result.data
              ? {
                  ...EMPTY_LOT,
                  status: 'error',
                  errorMessage:
                    result.error ?? 'No se pudo importar el vehículo.',
                  cooldownUntil: Date.now() + COOLDOWN_MS,
                }
              : {
                  status: 'done',
                  data: result.data,
                  partial: result.partial ?? false,
                  imagesError: result.imagesError ?? false,
                  errorMessage: null,
                  cooldownUntil: 0,
                },
        },
      }))
    })()

    inFlight.set(lot, p)
    try {
      await p
    } finally {
      inFlight.delete(lot)
    }
  },

  scrapeImages: async (lot) => {
    const key = `img:${lot}`
    const running = inFlight.get(key)
    if (running) {
      return running
    }

    set((s) => ({
      byLot: {
        ...s.byLot,
        [lot]: { ...(s.byLot[lot] ?? EMPTY_LOT), status: 'loading' },
      },
    }))

    const p = (async () => {
      const result = await scrapeCopartImagesOnly(lot)
      set((s) => {
        const cur = s.byLot[lot] ?? EMPTY_LOT
        if (result.error || !result.images.length) {
          return {
            byLot: {
              ...s.byLot,
              [lot]: {
                ...cur,
                status: cur.data ? 'done' : 'error',
                imagesError: true,
                errorMessage:
                  result.error ?? 'No se pudieron cargar las imágenes.',
              },
            },
          }
        }
        return {
          byLot: {
            ...s.byLot,
            [lot]: {
              ...cur,
              status: 'done',
              imagesError: false,
              partial: false,
              errorMessage: null,
              data: cur.data
                ? { ...cur.data, images: result.images }
                : ({ images: result.images } as CopartScrapedData),
            },
          },
        }
      })
    })()

    inFlight.set(key, p)
    try {
      await p
    } finally {
      inFlight.delete(key)
    }
  },
}))
