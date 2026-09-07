import { describe, expect, it } from 'vitest'
import {
  COPY_FAILED_MESSAGE,
  COPY_UNSUPPORTED_MESSAGE,
  copyBlobToClipboard,
  createLatestRequestGuard,
} from '@/features/configuracion/lib/rate-card-share'

describe('createLatestRequestGuard', () => {
  it('el id pedido sigue vigente si no se pidió uno nuevo', () => {
    const guard = createLatestRequestGuard()
    const id = guard.start()
    expect(guard.isCurrent(id)).toBe(true)
  })

  it('cambiar los toggles pide un id nuevo y descarta el resultado del anterior', () => {
    const guard = createLatestRequestGuard()
    // ej. generar con format:'square'…
    const firstId = guard.start()
    // …el usuario cambia a format:'story' antes de que termine el primero.
    const secondId = guard.start()

    // El resultado del primer pedido llega tarde (fuera de orden): se descarta.
    expect(guard.isCurrent(firstId)).toBe(false)
    // El resultado del pedido vigente sí se aplica.
    expect(guard.isCurrent(secondId)).toBe(true)
  })
})

describe('copyBlobToClipboard', () => {
  const blob = new Blob(['fake'], { type: 'image/png' })

  it('devuelve unsupported cuando el navegador no tiene ClipboardItem', async () => {
    const result = await copyBlobToClipboard(blob, {
      isSupported: () => false,
      writeImage: () => Promise.resolve(),
    })
    expect(result).toEqual({ ok: false, reason: 'unsupported' })
  })

  it('devuelve failed sin lanzar cuando falla el permiso o la escritura', async () => {
    const result = await copyBlobToClipboard(blob, {
      isSupported: () => true,
      writeImage: () => Promise.reject(new Error('NotAllowedError')),
    })
    expect(result).toEqual({ ok: false, reason: 'failed' })
  })

  it('devuelve ok cuando la escritura tiene éxito', async () => {
    const result = await copyBlobToClipboard(blob, {
      isSupported: () => true,
      writeImage: () => Promise.resolve(),
    })
    expect(result).toEqual({ ok: true })
  })

  it('expone mensajes distintos para cada motivo de fallo', () => {
    expect(COPY_UNSUPPORTED_MESSAGE).not.toBe(COPY_FAILED_MESSAGE)
  })
})
