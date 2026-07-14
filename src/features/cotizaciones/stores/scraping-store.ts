import {
  scrapeVehicle,
  scrapeCopartImagesOnly,
  scrapeCopartInfoOnly,
  type CopartScrapedData,
} from '@/features/vehiculos/actions/actions-copart'
import { create } from 'zustand'

export type ScrapingStatus = 'idle' | 'loading' | 'done' | 'error'

interface ScrapingState {
  status: ScrapingStatus
  data: CopartScrapedData | null
  partial: boolean
  imagesError: boolean
  errorMessage: string | null
  source: 'copart' | null
  startScraping: (url: string) => Promise<void>
  scrapeImagesOnly: (lot: string) => Promise<void>
  scrapeInfoOnly: (url: string) => Promise<void>
  reset: () => void
}

const IDLE: Pick<
  ScrapingState,
  'status' | 'data' | 'partial' | 'imagesError' | 'errorMessage' | 'source'
> = {
  status: 'idle',
  data: null,
  partial: false,
  imagesError: false,
  errorMessage: null,
  source: null,
}

export const useScrapingStore = create<ScrapingState>((set, get) => ({
  ...IDLE,

  startScraping: async (url: string) => {
    set({ ...IDLE, status: 'loading' })
    const result = await scrapeVehicle(url)
    if (result.error || !result.data) {
      set({
        status: 'error',
        errorMessage: result.error ?? 'No se pudo importar el vehículo.',
        data: null,
        partial: false,
        imagesError: false,
        source: null,
      })
    } else {
      set({
        status: 'done',
        data: result.data,
        partial: result.partial ?? false,
        imagesError: result.imagesError ?? false,
        errorMessage: null,
        source: result.source ?? null,
      })
    }
  },

  scrapeImagesOnly: async (lot: string) => {
    set({ status: 'loading' })
    const result = await scrapeCopartImagesOnly(lot)
    if (result.error || !result.images.length) {
      set({
        status: 'error',
        errorMessage: result.error ?? 'No se pudieron cargar las imágenes.',
      })
    } else {
      const current = get().data
      set({
        status: 'done',
        data: current
          ? { ...current, images: result.images }
          : { images: result.images },
        partial: false,
        imagesError: false,
        errorMessage: null,
      })
    }
  },

  scrapeInfoOnly: async (url: string) => {
    set({ ...IDLE, status: 'loading' })
    const result = await scrapeCopartInfoOnly(url)
    if (result.error || !result.data) {
      set({
        status: 'error',
        errorMessage: result.error ?? 'No se pudo importar la información.',
        data: null,
        partial: false,
        imagesError: false,
        source: null,
      })
    } else {
      set({
        status: 'done',
        data: result.data,
        partial: true,
        imagesError: true,
        errorMessage: null,
        source: 'copart',
      })
    }
  },

  reset: () => set(IDLE),
}))
