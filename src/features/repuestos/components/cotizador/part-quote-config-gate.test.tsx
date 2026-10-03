// @vitest-environment jsdom
import { act } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import {
  PART_QUOTE_NOT_CONFIGURED_TITLE,
  PartQuoteConfigGate,
  PartQuoteNotConfigured,
} from './part-quote-config-gate'

let container: HTMLDivElement
let root: Root

beforeEach(() => {
  ;(
    globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }
  ).IS_REACT_ACT_ENVIRONMENT = true
  container = document.createElement('div')
  document.body.appendChild(container)
  root = createRoot(container)
})

afterEach(() => {
  act(() => root.unmount())
  container.remove()
})

function render(node: React.ReactNode) {
  act(() => root.render(node))
}

describe('PartQuoteNotConfigured', () => {
  it('dice «Falta configurar el cotizador de repuestos»', () => {
    render(<PartQuoteNotConfigured canConfigure={false} />)
    expect(container.querySelector('h2')?.textContent).toBe(
      'Falta configurar el cotizador de repuestos',
    )
    expect(PART_QUOTE_NOT_CONFIGURED_TITLE).toBe(
      'Falta configurar el cotizador de repuestos',
    )
  })

  it('con parts.quote_config.write ofrece ir a la sección «Repuestos» de la configuración', () => {
    render(<PartQuoteNotConfigured canConfigure />)
    const link = container.querySelector('a')
    expect(link?.getAttribute('href')).toBe(
      '/configuracion/cotizacion#repuestos',
    )
    expect(link?.textContent).toBe('Configurar el cotizador')
  })

  it('sin la clave no hay enlace (llevaría a una pantalla que no puede abrir): manda a pedirlo', () => {
    render(<PartQuoteNotConfigured canConfigure={false} />)
    expect(container.querySelector('a')).toBeNull()
    expect(container.textContent).toContain('Pedile a quien administra')
  })
})

describe('PartQuoteConfigGate', () => {
  it('sin configuración muestra la tarjeta y NO el cotizador', () => {
    render(
      <PartQuoteConfigGate configured={false} canConfigure>
        <p data-testid="cotizador">el cotizador</p>
      </PartQuoteConfigGate>,
    )
    expect(
      container.querySelector('[data-testid="part-quote-not-configured"]'),
    ).not.toBeNull()
    expect(container.querySelector('[data-testid="cotizador"]')).toBeNull()
  })

  it('con configuración deja pasar al cotizador y no muestra la tarjeta', () => {
    render(
      <PartQuoteConfigGate configured canConfigure>
        <p data-testid="cotizador">el cotizador</p>
      </PartQuoteConfigGate>,
    )
    expect(container.querySelector('[data-testid="cotizador"]')).not.toBeNull()
    expect(
      container.querySelector('[data-testid="part-quote-not-configured"]'),
    ).toBeNull()
  })
})
