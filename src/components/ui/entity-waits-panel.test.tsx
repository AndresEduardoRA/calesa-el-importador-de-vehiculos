// @vitest-environment jsdom
import { act } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import type { WaitEntry } from '@/lib/entity-waits'
import { EntityWaitsPanel } from './entity-waits-panel'

/**
 * El panel de esperas de la ficha (H10): dice, por espera, si frena, si se cumple, si sólo avisa o si no
 * aplica y por qué. Presentacional: lo que muestra viene redactado de `buildWaitEntries`.
 */

describe('EntityWaitsPanel', () => {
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

  function render(entries: WaitEntry[]) {
    act(() => root.render(<EntityWaitsPanel entries={entries} />))
    return container.querySelector<HTMLElement>('[data-testid="entity-waits"]')
  }

  const ENTRIES: WaitEntry[] = [
    {
      id: 'r1',
      kind: 'blocks',
      title: 'Para entrar a «Chapería finalizada»',
      detail: 'Frena: Repuestos en «Instalado» (llegaron 0 de 2).',
    },
    {
      id: 'r2',
      kind: 'late-pending',
      title: '«Arribado» espera repuestos en «Pedido»',
      detail: 'Hoy faltan 1 de 3 (llegaron 2): …',
    },
    {
      id: 'r3',
      kind: 'warns',
      title: 'Para entrar a «Entregado»',
      detail: 'Sólo avisa, no frena: llegaron 1 de 2.',
    },
    {
      id: 'r4',
      kind: 'not-applicable',
      title: 'Para entrar a «Nacionalización»',
      detail: 'No aplica: no tiene proyecto de repuestos.',
    },
    {
      id: 'r5',
      kind: 'met',
      title: 'Para entrar a «Taller»',
      detail: 'Se cumple: llegaron 2 de 2.',
    },
  ]

  it('sin entradas no renderiza nada', () => {
    expect(render([])).toBeNull()
    expect(container.innerHTML).toBe('')
  })

  it('es una sección con nombre accesible y un título «Esperas a Repuestos»', () => {
    const el = render(ENTRIES)!
    expect(el.tagName).toBe('SECTION')
    expect(el.getAttribute('aria-label')).toBe('Esperas a Repuestos')
    expect(el.querySelector('h3')?.textContent).toBe('Esperas a Repuestos')
    expect(el.querySelector('ul')).not.toBeNull()
  })

  it('una entrada por espera, en el orden que llega, cada una con su clase', () => {
    const el = render(ENTRIES)!
    const items = [
      ...el.querySelectorAll<HTMLElement>('[data-testid="entity-wait"]'),
    ]
    expect(items.map((li) => li.tagName)).toEqual(Array(5).fill('LI'))
    expect(items.map((li) => li.getAttribute('data-kind'))).toEqual([
      'blocks',
      'late-pending',
      'warns',
      'not-applicable',
      'met',
    ])
  })

  it('cada entrada dice su título en negrita y su detalle debajo', () => {
    const el = render(ENTRIES)!
    const first = el.querySelector<HTMLElement>('[data-kind="blocks"]')!
    const [title, detail] = [...first.querySelectorAll('p')]
    expect(title?.textContent).toBe('Para entrar a «Chapería finalizada»')
    expect(title?.className).toContain('font-semibold')
    expect(detail?.textContent).toBe(
      'Frena: Repuestos en «Instalado» (llegaron 0 de 2).',
    )

    expect(
      el.querySelector('[data-kind="not-applicable"]')?.textContent,
    ).toContain('No aplica: no tiene proyecto de repuestos.')
    expect(el.querySelector('[data-kind="met"]')?.textContent).toContain(
      'Se cumple: llegaron 2 de 2.',
    )
    expect(el.querySelector('[data-kind="warns"]')?.textContent).toContain(
      'Sólo avisa, no frena: llegaron 1 de 2.',
    )
    expect(
      el.querySelector('[data-kind="late-pending"]')?.textContent,
    ).toContain('«Arribado» espera repuestos en «Pedido»')
  })

  it('los íconos son decorativos y el color de cada clase es un token -ink', () => {
    const el = render(ENTRIES)!
    const iconOf = (kind: string) =>
      el.querySelector<SVGElement>(`[data-kind="${kind}"] svg`)!
    for (const kind of [
      'blocks',
      'late-pending',
      'warns',
      'not-applicable',
      'met',
    ]) {
      expect(iconOf(kind).getAttribute('aria-hidden')).toBe('true')
    }
    expect(iconOf('blocks').getAttribute('class')).toContain('rust-ink')
    expect(iconOf('late-pending').getAttribute('class')).toContain('copper-ink')
    expect(iconOf('met').getAttribute('class')).toContain('pine-ink')
    // Sin color de acento en los neutros.
    expect(iconOf('warns').getAttribute('class')).not.toMatch(
      /rust|copper|pine/,
    )
    expect(iconOf('not-applicable').getAttribute('class')).not.toMatch(
      /rust|copper|pine/,
    )
  })

  it('no frena nada ni ofrece acciones: no hay botones ni enlaces', () => {
    const el = render(ENTRIES)!
    expect(el.querySelector('button')).toBeNull()
    expect(el.querySelector('a')).toBeNull()
  })

  it('acepta una clase extra para acomodarse en la ficha', () => {
    act(() =>
      root.render(<EntityWaitsPanel entries={ENTRIES} className="mt-4" />),
    )
    expect(
      container.querySelector('[data-testid="entity-waits"]')?.className,
    ).toContain('mt-4')
  })
})
