// @vitest-environment jsdom
import { readFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import path from 'node:path'
import { act } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import AppError from '@/app/error'

/**
 * «Reintentar» de las pantallas de error de ruta. Next le pasa a cada `error.tsx` la función
 * que vuelve a pedir el contenido al servidor, y su nombre cambió entre versiones
 * (`unstable_retry` hasta 16.2, `retry` desde 16.3, PR vercel/next.js#94623). Con el nombre
 * viejo el botón llamaba a `undefined` y ningún test lo notaba: este lo fija de los dos lados,
 * en lo que pasa el Next instalado y en lo que hace el botón con eso.
 */

;(
  globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }
).IS_REACT_ACT_ENVIRONMENT = true

describe('el Next instalado pasa `retry` a los error.tsx', () => {
  it('su error boundary arma las props con `retry`, no `unstable_retry`', () => {
    const require = createRequire(import.meta.url)
    const nextDir = path.dirname(require.resolve('next/package.json'))
    const source = readFileSync(
      path.join(nextDir, 'dist/client/components/error-boundary.js'),
      'utf8',
    )
    expect(source).toMatch(/\bretry: this\.retry\b/)
    expect(source).not.toContain('unstable_retry')
  })
})

describe('«Reintentar»', () => {
  let container: HTMLDivElement
  let root: Root

  beforeEach(() => {
    container = document.createElement('div')
    document.body.appendChild(container)
    root = createRoot(container)
    vi.spyOn(console, 'error').mockImplementation(() => {})
  })

  afterEach(() => {
    act(() => root.unmount())
    container.remove()
    vi.restoreAllMocks()
  })

  it('llama a la `retry` que pasa Next, una vez por clic', () => {
    const retry = vi.fn()
    const reset = vi.fn()
    // Las props tal como las arma el error boundary de Next: `error`, `reset` y `retry`.
    const nextProps = { error: new Error('falló'), reset, retry }
    act(() =>
      root.render(
        <AppError {...(nextProps as Parameters<typeof AppError>[0])} />,
      ),
    )

    const button = Array.from(container.querySelectorAll('button')).find(
      (b) => b.textContent?.trim() === 'Reintentar',
    )
    expect(button).toBeTruthy()
    act(() => button!.click())

    expect(retry).toHaveBeenCalledTimes(1)
    expect(reset).not.toHaveBeenCalled()
  })
})
