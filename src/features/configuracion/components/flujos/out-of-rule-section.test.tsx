// @vitest-environment jsdom
import { act } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import type { PhaseOutOfRule } from '@/lib/phase-out-of-rule'
import { OutOfRuleSection } from './out-of-rule-section'

/**
 * «Fuera de regla» cuando quien mira no ve a todos los de la fase: una lista que no nombra a nadie
 * junto a «5 están acá» se leería como «los 5 cumplen». El bloque lo dice, sin nombrar ni contar de más.
 */

let container: HTMLDivElement
let root: Root

beforeEach(() => {
  container = document.createElement('div')
  document.body.appendChild(container)
  root = createRoot(container)
})
afterEach(() => {
  act(() => root.unmount())
  container.remove()
})

function render(props: Parameters<typeof OutOfRuleSection>[0]) {
  act(() => root.render(<OutOfRuleSection {...props} />))
}

const ONE: PhaseOutOfRule = {
  total: 1,
  items: [
    {
      id: 'u1',
      name: 'Montacargas X',
      href: '/china/unidades/u1',
      fields: ['Contenedor'],
      docs: [],
    },
  ],
}

describe('OutOfRuleSection · lo que quien mira no ve', () => {
  it('sin la clave de leer el flujo y con unidades en la fase, el bloque existe vacío y lo dice', () => {
    render({ kind: 'china', outOfRule: null, visibility: 'none', present: 5 })
    const block = container.querySelector('[data-testid="out-of-rule"]')
    expect(block).not.toBeNull()
    expect(
      container.querySelector('[data-testid="out-of-rule-unseen"]')
        ?.textContent,
    ).toBe(
      'Hay 5 unidades acá que no ves con tus permisos: esta lista no puede decir si cumplen lo que pide la fase.',
    )
    expect(container.querySelector('a')).toBeNull()
    expect(container.textContent).not.toContain('fuera de regla')
  })

  it('viendo todo y sin nadie fuera de regla no se monta (nada que decir)', () => {
    render({ kind: 'china', outOfRule: null, visibility: 'all', present: 5 })
    expect(container.querySelector('[data-testid="out-of-rule"]')).toBeNull()
  })

  it('sin nadie en la fase no se monta, aunque no vea a todos', () => {
    render({ kind: 'china', outOfRule: null, visibility: 'none', present: 0 })
    expect(container.querySelector('[data-testid="out-of-rule"]')).toBeNull()
  })

  it('con fuera de regla a la vista y viendo sólo algo (USA), la lista sigue y aclara que puede haber más', () => {
    render({ kind: 'usa', outOfRule: ONE, visibility: 'some', present: 4 })
    expect(container.querySelector('a')?.getAttribute('href')).toBe(
      '/china/unidades/u1',
    )
    expect(
      container.querySelector('[data-testid="out-of-rule-unseen"]')
        ?.textContent,
    ).toContain('puede haber más vehículos acá que no ves')
  })

  it('viendo todo, la lista de siempre no suma ninguna nota', () => {
    render({ kind: 'china', outOfRule: ONE, visibility: 'all', present: 3 })
    expect(
      container.querySelector('[data-testid="out-of-rule-unseen"]'),
    ).toBeNull()
  })
})
