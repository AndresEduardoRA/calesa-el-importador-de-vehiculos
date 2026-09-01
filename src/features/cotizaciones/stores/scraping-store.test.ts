import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { scrapeVehicle } from '@/features/vehiculos/actions/actions-copart'
import { lotCacheKey, secondsUntil, useScrapingStore } from './scraping-store'
import type { ScrapeResult } from '@/features/vehiculos/lib/vehicle-auction/types'

vi.mock('@/features/vehiculos/actions/actions-copart', () => ({
  scrapeVehicle: vi.fn(),
}))

const scrapeVehicleMock = vi.mocked(scrapeVehicle)

const PROVIDER_ERROR: ScrapeResult = {
  error: 'Error de conexión con el servicio de importación.',
  errorKind: 'provider_error',
}
const NOT_FOUND: ScrapeResult = {
  error: 'El lote no existe o ya no está disponible.',
  errorKind: 'not_found',
}
function ok(lot: string): ScrapeResult {
  return { data: { lot, name: 'Vehículo de prueba' }, source: 'copart' }
}

beforeEach(() => {
  vi.useFakeTimers()
  scrapeVehicleMock.mockReset()
  useScrapingStore.setState({
    currentLot: null,
    currentSourceUrl: null,
    byLot: {},
  })
})

afterEach(() => {
  vi.useRealTimers()
})

describe('importLot — política de reintentos', () => {
  it('provider_error persistente: exactamente 5 intentos (1 + 4 reintentos), nunca 6', async () => {
    scrapeVehicleMock.mockResolvedValue(PROVIDER_ERROR)
    const input = { lot: '10000001' }
    const key = lotCacheKey(input)

    const p = useScrapingStore.getState().importLot(input)
    await vi.advanceTimersByTimeAsync(0)
    for (let i = 0; i < 4; i++) {
      await vi.advanceTimersByTimeAsync(RETRY_DELAY_MS)
    }
    await p

    expect(scrapeVehicleMock).toHaveBeenCalledTimes(5)
    const entry = useScrapingStore.getState().byLot[key]
    expect(entry?.status).toBe('error')
    expect(entry?.retriesExhausted).toBe(true)
    expect(entry?.attempt).toBe(5)

    // De sobra: avanzar más no dispara un 6to intento.
    await vi.advanceTimersByTimeAsync(RETRY_DELAY_MS)
    expect(scrapeVehicleMock).toHaveBeenCalledTimes(5)
  })

  it('un errorKind no reintentable corta en el primer intento', async () => {
    scrapeVehicleMock.mockResolvedValue(NOT_FOUND)
    const input = { lot: '10000002' }
    const key = lotCacheKey(input)

    await useScrapingStore.getState().importLot(input)
    // Avanzar de sobra no debería reintentar nada.
    await vi.advanceTimersByTimeAsync(4 * RETRY_DELAY_MS)

    expect(scrapeVehicleMock).toHaveBeenCalledTimes(1)
    const entry = useScrapingStore.getState().byLot[key]
    expect(entry?.status).toBe('error')
    expect(entry?.errorKind).toBe('not_found')
    expect(entry?.retriesExhausted).toBeFalsy()
  })

  it('éxito en el intento 3: no queda ningún rastro de reintento', async () => {
    scrapeVehicleMock
      .mockResolvedValueOnce(PROVIDER_ERROR)
      .mockResolvedValueOnce(PROVIDER_ERROR)
      .mockResolvedValueOnce(ok('10000003'))
    const input = { lot: '10000003' }
    const key = lotCacheKey(input)

    const p = useScrapingStore.getState().importLot(input)
    await vi.advanceTimersByTimeAsync(RETRY_DELAY_MS)
    await vi.advanceTimersByTimeAsync(RETRY_DELAY_MS)
    await p

    expect(scrapeVehicleMock).toHaveBeenCalledTimes(3)
    const entry = useScrapingStore.getState().byLot[key]
    expect(entry?.status).toBe('done')
    expect(entry?.data?.lot).toBe('10000003')
    expect(entry?.attempt).toBeUndefined()
    expect(entry?.retryAt).toBeUndefined()
    expect(entry?.retriesExhausted).toBeUndefined()
  })

  it('cancelar durante "waiting" no dispara el siguiente intento en background', async () => {
    scrapeVehicleMock.mockResolvedValue(PROVIDER_ERROR)
    const input = { lot: '10000004' }
    const key = lotCacheKey(input)

    const p = useScrapingStore.getState().importLot(input)
    await vi.advanceTimersByTimeAsync(0)
    expect(useScrapingStore.getState().byLot[key]?.status).toBe('waiting')
    expect(scrapeVehicleMock).toHaveBeenCalledTimes(1)

    useScrapingStore.getState().cancelRetry(key)
    expect(useScrapingStore.getState().byLot[key]?.status).toBe('error')

    await vi.advanceTimersByTimeAsync(4 * RETRY_DELAY_MS)
    await p

    expect(scrapeVehicleMock).toHaveBeenCalledTimes(1)
  })

  it('cancelar durante "loading" (checkpoint 2): escribe el resultado real pero no agenda más', async () => {
    let resolveFetch!: (r: ScrapeResult) => void
    scrapeVehicleMock.mockImplementationOnce(
      () =>
        new Promise((resolve) => {
          resolveFetch = resolve
        }),
    )
    const input = { lot: '10000005' }
    const key = lotCacheKey(input)

    const p = useScrapingStore.getState().importLot(input)
    await vi.advanceTimersByTimeAsync(0)
    expect(useScrapingStore.getState().byLot[key]?.status).toBe('loading')

    useScrapingStore.getState().cancelRetry(key)
    // 'loading' no se toca al cancelar — no hay nada real que escribir todavía.
    expect(useScrapingStore.getState().byLot[key]?.status).toBe('loading')

    resolveFetch(PROVIDER_ERROR)
    await vi.advanceTimersByTimeAsync(4 * RETRY_DELAY_MS)
    await p

    expect(scrapeVehicleMock).toHaveBeenCalledTimes(1)
    const entry = useScrapingStore.getState().byLot[key]
    expect(entry?.status).toBe('error')
    expect(entry?.retriesExhausted).toBe(false)
  })

  it('force durante "waiting": salta al siguiente intento sin reiniciar el contador ni duplicar', async () => {
    scrapeVehicleMock
      .mockResolvedValueOnce(PROVIDER_ERROR)
      .mockResolvedValueOnce(ok('10000006'))
    const input = { lot: '10000006' }
    const key = lotCacheKey(input)

    const p = useScrapingStore.getState().importLot(input)
    await vi.advanceTimersByTimeAsync(0)
    expect(useScrapingStore.getState().byLot[key]?.status).toBe('waiting')
    expect(scrapeVehicleMock).toHaveBeenCalledTimes(1)

    await useScrapingStore.getState().importLot(input, { force: true })
    await p

    expect(scrapeVehicleMock).toHaveBeenCalledTimes(2)
    expect(useScrapingStore.getState().byLot[key]?.status).toBe('done')

    // El setTimeout original de 5000ms queda realmente cancelado, no solo
    // "corrido" — avanzarlo no debe sumar una tercera llamada.
    await vi.advanceTimersByTimeAsync(RETRY_DELAY_MS)
    expect(scrapeVehicleMock).toHaveBeenCalledTimes(2)
  })

  it('force durante "loading": no duplica la llamada en vuelo', async () => {
    let resolveFetch!: (r: ScrapeResult) => void
    scrapeVehicleMock.mockImplementationOnce(
      () =>
        new Promise((resolve) => {
          resolveFetch = resolve
        }),
    )
    const input = { lot: '10000007' }
    const key = lotCacheKey(input)

    const p = useScrapingStore.getState().importLot(input)
    await vi.advanceTimersByTimeAsync(0)
    expect(useScrapingStore.getState().byLot[key]?.status).toBe('loading')

    const forceCall = useScrapingStore
      .getState()
      .importLot(input, { force: true })
    expect(scrapeVehicleMock).toHaveBeenCalledTimes(1)

    resolveFetch(ok('10000007'))
    await Promise.all([p, forceCall])

    expect(scrapeVehicleMock).toHaveBeenCalledTimes(1)
    expect(useScrapingStore.getState().byLot[key]?.status).toBe('done')
  })

  it('cambiar de lote cancela el reintento pendiente del viejo; el nuevo arranca en 1', async () => {
    scrapeVehicleMock.mockResolvedValue(PROVIDER_ERROR)
    const inputA = { lot: '10000008' }
    const inputB = { lot: '10000009' }
    const keyA = lotCacheKey(inputA)
    const keyB = lotCacheKey(inputB)

    const pA = useScrapingStore.getState().importLot(inputA)
    await vi.advanceTimersByTimeAsync(0)
    expect(useScrapingStore.getState().byLot[keyA]?.status).toBe('waiting')
    expect(scrapeVehicleMock).toHaveBeenCalledTimes(1)

    // Simula lo que hace el useEffect de cleanup de VehicleQuickFind al
    // cambiar de lote: cancela la clave vieja antes de arrancar la nueva.
    useScrapingStore.getState().cancelRetry(keyA)
    await pA

    scrapeVehicleMock.mockClear()
    scrapeVehicleMock.mockResolvedValue(ok('10000009'))
    await useScrapingStore.getState().importLot(inputB)

    expect(scrapeVehicleMock).toHaveBeenCalledTimes(1)
    expect(useScrapingStore.getState().byLot[keyB]?.status).toBe('done')

    await vi.advanceTimersByTimeAsync(4 * RETRY_DELAY_MS)
    expect(useScrapingStore.getState().byLot[keyA]?.status).toBe('error')
    expect(scrapeVehicleMock).toHaveBeenCalledTimes(1)
  })

  it('el contador es por lote: dos claves en "waiting" a la vez no se cruzan', async () => {
    const inputA = { lot: '10000010' }
    const inputB = { lot: '10000011' }
    const keyA = lotCacheKey(inputA)
    const keyB = lotCacheKey(inputB)

    scrapeVehicleMock.mockResolvedValue(PROVIDER_ERROR)
    const pA = useScrapingStore.getState().importLot(inputA)
    const pB = useScrapingStore.getState().importLot(inputB)
    await vi.advanceTimersByTimeAsync(0)

    expect(useScrapingStore.getState().byLot[keyA]?.attempt).toBe(1)
    expect(useScrapingStore.getState().byLot[keyB]?.attempt).toBe(1)

    // A se agota del todo (4 esperas más); B solo avanza 1 espera más.
    await vi.advanceTimersByTimeAsync(RETRY_DELAY_MS)
    expect(useScrapingStore.getState().byLot[keyA]?.attempt).toBe(2)
    expect(useScrapingStore.getState().byLot[keyB]?.attempt).toBe(2)

    for (let i = 0; i < 3; i++) {
      await vi.advanceTimersByTimeAsync(RETRY_DELAY_MS)
    }
    await pA
    await pB

    const entryA = useScrapingStore.getState().byLot[keyA]
    const entryB = useScrapingStore.getState().byLot[keyB]
    expect(entryA?.retriesExhausted).toBe(true)
    expect(entryB?.retriesExhausted).toBe(true)
    expect(entryA?.attempt).toBe(5)
    expect(entryB?.attempt).toBe(5)
  })

  it('regresión de fuga: tras liquidar y pasar el cooldown, un import nuevo (no forzado) sí vuelve a llamar', async () => {
    scrapeVehicleMock.mockResolvedValue(NOT_FOUND)
    const input = { lot: '10000012' }
    const key = lotCacheKey(input)

    await useScrapingStore.getState().importLot(input)
    expect(scrapeVehicleMock).toHaveBeenCalledTimes(1)

    // Antes del cooldown: no reintenta (comportamiento ya existente, sin cambios).
    await useScrapingStore.getState().importLot(input)
    expect(scrapeVehicleMock).toHaveBeenCalledTimes(1)

    // Pasado el cooldown: si inFlight/tokens quedaron con basura, esta
    // llamada se dedup-earía contra la cadena vieja para siempre.
    vi.advanceTimersByTime(COOLDOWN_MS + 1)
    await useScrapingStore.getState().importLot(input)
    expect(scrapeVehicleMock).toHaveBeenCalledTimes(2)

    const entry = useScrapingStore.getState().byLot[key]
    expect(entry?.status).toBe('error')
  })
})

describe('secondsUntil', () => {
  it('sin retryAt: 0', () => {
    expect(secondsUntil(undefined, Date.now())).toBe(0)
    expect(secondsUntil(null, Date.now())).toBe(0)
  })

  it('redondea hacia arriba los segundos restantes', () => {
    const now = 1_000_000
    expect(secondsUntil(now + 4001, now)).toBe(5)
    expect(secondsUntil(now + 1, now)).toBe(1)
  })

  it('ya pasó: 0, nunca negativo', () => {
    const now = 1_000_000
    expect(secondsUntil(now - 5000, now)).toBe(0)
  })
})

// Espejo de las constantes internas del store (no exportadas a propósito —
// son detalle de implementación) para que los tests no queden con "5000"
// mágicos sueltos.
const RETRY_DELAY_MS = 5000
const COOLDOWN_MS = 5000
