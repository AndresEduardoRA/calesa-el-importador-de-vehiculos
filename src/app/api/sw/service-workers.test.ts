import fs from 'node:fs'
import path from 'node:path'
import { describe, expect, it, vi } from 'vitest'

import { refHref } from '@/features/notificaciones/lib/notification-href'
import { GET } from './route'

/**
 * El service worker existe en DOS fuentes: `public/sw.js` (desarrollo) y la ruta `/api/sw`
 * (producción, por el rewrite de `next.config.ts`). El clic en un aviso tiene que abrir el mismo
 * destino en las dos: es lo que D1 (docs/flujos-por-origen.md §12) pide para la demora de China,
 * `/china/unidades/[id]`, también desde el service worker.
 *
 * Se EJECUTAN los dos scripts con un `self` falso y se dispara `notificationclick`, en vez de leer
 * el texto: así se mide a qué URL abre cada uno y no que contenga una cadena. Los avisos de `vehicles`
 * abren `/vehiculos/usa/{id}` en los dos —el mismo destino que `refHref`—: `public/sw.js` abría
 * `/vehiculos/{id}`, una ruta que no existe (cerrado el 2026-10-05, docs/PLAN.md).
 */

type Listener = (event: unknown) => void

interface Opened {
  /** La URL a la que abrió una ventana nueva, o `null` si enfocó y navegó una existente. */
  openWindow: string | null
  navigate: string | null
}

async function click(
  script: string,
  data: { ref_table?: string; ref_id?: string },
  existingClient = false,
): Promise<Opened> {
  const listeners = new Map<string, Listener>()
  const opened: Opened = { openWindow: null, navigate: null }
  const client = {
    url: 'http://localhost/',
    focus: vi.fn().mockResolvedValue(undefined),
    navigate: vi.fn((url: string) => {
      opened.navigate = url
      return Promise.resolve()
    }),
  }
  const fakeSelf = {
    addEventListener: (type: string, fn: Listener) => {
      listeners.set(type, fn)
    },
    skipWaiting: vi.fn(),
    registration: { scope: 'http://localhost/' },
    clients: {
      matchAll: vi.fn().mockResolvedValue(existingClient ? [client] : []),
      openWindow: vi.fn((url: string) => {
        opened.openWindow = url
        return Promise.resolve()
      }),
      claim: vi.fn(),
    },
  }
  new Function('self', 'caches', script)(fakeSelf, {
    keys: () => Promise.resolve([]),
    delete: () => Promise.resolve(true),
  })

  const pending: Promise<unknown>[] = []
  listeners.get('notificationclick')!({
    notification: { close: vi.fn(), data },
    waitUntil: (p: Promise<unknown>) => pending.push(p),
  })
  await Promise.all(pending)
  return opened
}

const publicSw = fs.readFileSync(
  path.resolve(import.meta.dirname, '../../../../public/sw.js'),
  'utf8',
)

async function routeSw(): Promise<string> {
  return (await GET()).text()
}

describe.each([
  ['public/sw.js (desarrollo)', async () => publicSw],
  ['/api/sw (producción)', routeSw],
])('el service worker %s', (_name, load) => {
  const UNIT = '5b1f0c2e-2d3a-4b9c-8d41-7a6f9e0c1d22'

  it('el aviso de una unidad China abre /china/unidades/[id]', async () => {
    const script = await load()
    const opened = await click(script, {
      ref_table: 'china_units',
      ref_id: UNIT,
    })
    expect(opened.openWindow).toBe(`/china/unidades/${UNIT}`)
  })

  it('con la app ya abierta, enfoca esa ventana y navega al mismo destino', async () => {
    const script = await load()
    const opened = await click(
      script,
      { ref_table: 'china_units', ref_id: UNIT },
      true,
    )
    expect(opened.navigate).toBe(`/china/unidades/${UNIT}`)
    expect(opened.openWindow).toBeNull()
  })

  it('un aviso de unidad sin id no inventa un destino: cae a /notificaciones', async () => {
    const script = await load()
    const opened = await click(script, { ref_table: 'china_units' })
    expect(opened.openWindow).toBe('/notificaciones')
  })

  it('el aviso de plazo de tributos abre /logistica/declaraciones/[id], y sin id cae a /notificaciones', async () => {
    const script = await load()
    expect(
      (await click(script, { ref_table: 'customs_declarations', ref_id: 'D1' }))
        .openWindow,
    ).toBe('/logistica/declaraciones/D1')
    expect(
      (await click(script, { ref_table: 'customs_declarations' })).openWindow,
    ).toBe('/notificaciones')
  })

  it('lo que ya apuntaba a otro lado sigue igual: leads, agenda y un destino desconocido', async () => {
    const script = await load()
    expect(
      (await click(script, { ref_table: 'leads', ref_id: 'L1' })).openWindow,
    ).toBe('/leads/L1')
    expect((await click(script, { ref_table: 'events' })).openWindow).toBe(
      '/agenda',
    )
    expect((await click(script, { ref_table: 'otra_cosa' })).openWindow).toBe(
      '/notificaciones',
    )
  })

  it('el aviso de un vehículo abre /vehiculos/usa/[id] —el destino de refHref—, y sin id cae a /notificaciones', async () => {
    const script = await load()
    const VEHICLE = '9c2d7a10-3b4e-4f6a-8a15-2e7d1c0b9f33'
    const opened = await click(script, {
      ref_table: 'vehicles',
      ref_id: VEHICLE,
    })
    expect(opened.openWindow).toBe(`/vehiculos/usa/${VEHICLE}`)
    expect(opened.openWindow).toBe(
      refHref({ ref_table: 'vehicles', ref_id: VEHICLE }),
    )
    expect((await click(script, { ref_table: 'vehicles' })).openWindow).toBe(
      '/notificaciones',
    )
  })

  it('con la app ya abierta, el aviso de un vehículo navega al mismo destino', async () => {
    const script = await load()
    const opened = await click(
      script,
      { ref_table: 'vehicles', ref_id: 'V1' },
      true,
    )
    expect(opened.navigate).toBe('/vehiculos/usa/V1')
    expect(opened.openWindow).toBeNull()
  })
})
