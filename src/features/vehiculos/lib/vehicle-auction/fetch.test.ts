import { afterEach, describe, expect, it, vi } from 'vitest'
import { fetchApibaraVehicle } from './fetch'

function mockFetchOnce(status: number, body?: unknown) {
  vi.stubGlobal(
    'fetch',
    vi.fn().mockResolvedValue({
      status,
      ok: status >= 200 && status < 300,
      json: async () => body,
    } as Response),
  )
}

afterEach(() => {
  vi.unstubAllGlobals()
  vi.restoreAllMocks()
})

describe('fetchApibaraVehicle', () => {
  it('200 con data → ok, sin importar el resto del body', () => {
    mockFetchOnce(200, { data: { platform: 'copart', lot_number: '123' } })
    return fetchApibaraVehicle({ lot: '123' }, 'k').then((result) => {
      expect(result).toEqual({
        kind: 'ok',
        vehicle: { platform: 'copart', lot_number: '123' },
      })
    })
  })

  // El shape del body de error NO está documentado por el spec — el `kind`
  // depende SOLO del status code, nunca de un shape de body específico.
  it('404 → not_found, sin importar el body (o su ausencia)', async () => {
    mockFetchOnce(404)
    expect(await fetchApibaraVehicle({ lot: '999' }, 'k')).toEqual({
      kind: 'not_found',
    })
  })

  it('404 con body arbitrario → sigue siendo not_found', async () => {
    mockFetchOnce(404, { totally: 'unexpected shape' })
    expect(await fetchApibaraVehicle({ lot: '999' }, 'k')).toEqual({
      kind: 'not_found',
    })
  })

  it('401 → unauthorized', async () => {
    mockFetchOnce(401, { ok: false, message: 'API key expired.' })
    expect(await fetchApibaraVehicle({ lot: '123' }, 'bad-key')).toEqual({
      kind: 'unauthorized',
    })
  })

  it('429 → quota_exceeded', async () => {
    mockFetchOnce(429)
    expect(await fetchApibaraVehicle({ lot: '123' }, 'k')).toEqual({
      kind: 'quota_exceeded',
    })
  })

  it('400 → bad_request', async () => {
    mockFetchOnce(400)
    expect(await fetchApibaraVehicle({ lot: '123' }, 'k')).toEqual({
      kind: 'bad_request',
    })
  })

  it('500 → provider_error', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {})
    mockFetchOnce(500)
    expect(await fetchApibaraVehicle({ lot: '123' }, 'k')).toEqual({
      kind: 'provider_error',
    })
  })

  it('200 sin `data` en el body → provider_error (respuesta inesperada)', async () => {
    mockFetchOnce(200, { unexpected: true })
    expect(await fetchApibaraVehicle({ lot: '123' }, 'k')).toEqual({
      kind: 'provider_error',
    })
  })

  it('red caída → provider_error', async () => {
    vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new Error('network down')))
    expect(await fetchApibaraVehicle({ lot: '123' }, 'k')).toEqual({
      kind: 'provider_error',
    })
  })

  it('con `original`: pide urltodetails con la URL completa como query param', async () => {
    const fetchSpy = vi.fn().mockResolvedValue({
      status: 200,
      ok: true,
      json: async () => ({ data: { platform: 'iaai' } }),
    } as Response)
    vi.stubGlobal('fetch', fetchSpy)

    await fetchApibaraVehicle(
      { lot: '999', original: 'https://www.iaai.com/VehicleDetail/999' },
      'k',
    )

    const calledUrl = fetchSpy.mock.calls[0]?.[0] as string
    expect(calledUrl).toContain('/vehicles/urltodetails?url=')
    expect(calledUrl).toContain(
      encodeURIComponent('https://www.iaai.com/VehicleDetail/999'),
    )
  })

  it('sin `original`: pide por lote suelto', async () => {
    const fetchSpy = vi.fn().mockResolvedValue({
      status: 200,
      ok: true,
      json: async () => ({ data: { platform: 'copart' } }),
    } as Response)
    vi.stubGlobal('fetch', fetchSpy)

    await fetchApibaraVehicle({ lot: '54321' }, 'k')

    const calledUrl = fetchSpy.mock.calls[0]?.[0] as string
    expect(calledUrl).toContain('/vehicles/54321')
    expect(calledUrl).not.toContain('urltodetails')
  })
})
