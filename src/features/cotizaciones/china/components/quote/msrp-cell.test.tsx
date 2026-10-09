// @vitest-environment jsdom
import { act, useState } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import {
  chinaPurchase,
  type ChinaInputs,
} from '@/features/cotizaciones/china/lib/build-quote-china'
import {
  withMsrpFrozenPurchase,
  withMsrpLinkedPurchase,
} from '@/features/cotizaciones/china/lib/china-prices'
import { LiveProvider } from '@/features/live/components/live-provider'
import { MsrpCell } from './msrp-cell'

// Mismo criterio que policy-cell.test.tsx: `ChinaQuote` no se monta, se prueba
// la celda con su modal y un Harness que hace de `useChinaQuote.applyMsrp`.

;(
  globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }
).IS_REACT_ACT_ENVIRONMENT = true

type Prices = Pick<ChinaInputs, 'fob_or_msrp' | 'purchase_china'>

function Harness({
  initial,
  label = 'VALOR TABLA MSRP',
  log,
}: {
  initial: Prices
  label?: string
  log: string[]
}) {
  const [prices, setPrices] = useState(initial)
  return (
    <>
      <MsrpCell
        label={label}
        value={prices.fob_or_msrp}
        purchase={chinaPurchase(prices)}
        onApply={(v, affects) => {
          log.push(`${v}:${affects}`)
          setPrices((prev) =>
            affects
              ? withMsrpLinkedPurchase(prev, v)
              : withMsrpFrozenPurchase(prev, v),
          )
        }}
      />
      <output data-testid="state">{`${prices.fob_or_msrp}|${prices.purchase_china}|${chinaPurchase(prices)}`}</output>
    </>
  )
}

describe('MsrpCell', () => {
  let container: HTMLDivElement
  let root: Root
  let log: string[]

  beforeEach(() => {
    container = document.createElement('div')
    document.body.appendChild(container)
    root = createRoot(container)
    log = []
  })
  afterEach(() => {
    act(() => root.unmount())
    container.remove()
    document.body.innerHTML = ''
  })

  const LINKED: Prices = { fob_or_msrp: 10000, purchase_china: null }
  const UNLINKED: Prices = { fob_or_msrp: 10000, purchase_china: 8000 }

  const render = (initial: Prices, label?: string, live = false) =>
    act(() =>
      root.render(
        <LiveProvider initialLive={live}>
          <Harness
            initial={initial}
            {...(label !== undefined ? { label } : {})}
            log={log}
          />
        </LiveProvider>,
      ),
    )

  const button = (name: string) =>
    Array.from(document.body.querySelectorAll('button')).find(
      (b) => b.textContent?.trim() === name,
    ) ?? null
  const modal = () => document.body.querySelector('h2')
  /** MSRP | compra fijada | compra vigente. */
  const state = () =>
    document.body.querySelector('[data-testid="state"]')!.textContent

  function typeInCell(value: string, label = 'VALOR TABLA MSRP') {
    act(() => {
      document.body
        .querySelector<HTMLButtonElement>(`button[aria-label="${label}"]`)!
        .click()
    })
    const input = document.body.querySelector<HTMLInputElement>(
      `input[aria-label="${label}"]`,
    )!
    act(() => {
      Object.getOwnPropertyDescriptor(
        HTMLInputElement.prototype,
        'value',
      )!.set!.call(input, value)
      input.dispatchEvent(new Event('input', { bubbles: true }))
    })
    act(() => {
      input.dispatchEvent(
        new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }),
      )
    })
  }

  it('editar a un valor distinto abre el modal y no aplica nada todavía', () => {
    render(LINKED)
    typeInCell('12000')
    expect(modal()?.textContent).toBe('Cambio de VALOR TABLA MSRP')
    expect(log).toEqual([])
    expect(state()).toBe('10000|null|10000')
    // La celda sigue mostrando el MSRP actual.
    expect(
      document.body.querySelector('button[aria-label="VALOR TABLA MSRP"]')
        ?.textContent,
    ).toContain('10,000')
  })

  it('salir de la celda sin cambiar el valor no abre el modal', () => {
    render(LINKED)
    typeInCell('10000')
    expect(modal()).toBeNull()
    expect(log).toEqual([])
  })

  it('«Sí» con la compra vinculada: MSRP nuevo, compra sigue vinculada', () => {
    render(LINKED)
    typeInCell('12000')
    act(() => button('Sí')!.click())
    expect(log).toEqual(['12000:true'])
    expect(state()).toBe('12000|null|12000')
    expect(modal()).toBeNull()
  })

  it('«Sí» con la compra desvinculada: MSRP nuevo y la compra se revincula', () => {
    render(UNLINKED)
    typeInCell('12000')
    act(() => button('Sí')!.click())
    expect(state()).toBe('12000|null|12000')
  })

  it('«No» con la compra vinculada: MSRP nuevo y la compra queda congelada en el valor previo', () => {
    render(LINKED)
    typeInCell('12000')
    act(() => button('No')!.click())
    expect(log).toEqual(['12000:false'])
    expect(state()).toBe('12000|10000|10000')
    expect(modal()).toBeNull()
  })

  it('«No» con la compra desvinculada: MSRP nuevo y la compra intacta', () => {
    render(UNLINKED)
    typeInCell('12000')
    act(() => button('No')!.click())
    expect(state()).toBe('12000|8000|8000')
  })

  it.each([
    [
      'la X',
      () =>
        act(() =>
          document.body
            .querySelector<HTMLButtonElement>('button[aria-label="Cerrar"]')!
            .click(),
        ),
    ],
    [
      'Escape',
      () =>
        act(() => {
          document.dispatchEvent(
            new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }),
          )
        }),
    ],
    [
      'un clic afuera',
      () =>
        act(() =>
          document.body
            .querySelector<HTMLElement>('div.fixed.inset-0')!
            .click(),
        ),
    ],
  ])('cerrar con %s no aplica nada', (_n, close) => {
    render(UNLINKED)
    typeInCell('12000')
    expect(modal()).not.toBeNull()
    close()
    expect(modal()).toBeNull()
    expect(log).toEqual([])
    expect(state()).toBe('10000|8000|8000')
  })

  it('los textos nombran la celda y muestran los importes de cada opción', () => {
    render(UNLINKED)
    typeInCell('12000')
    const text = document.body.textContent ?? ''
    expect(text).toContain(
      '¿El cambio de VALOR TABLA MSRP a $12,000.00 también afecta a «Compra en china»?',
    )
    expect(text).toContain('Sí: la compra pasa a valer $12,000.00.')
    expect(text).toContain(
      'No: la compra se queda en $8,000.00; la póliza sigue al nuevo VALOR TABLA MSRP.',
    )
  })

  it('en Live usa «PRECIO BASE» y no muestra símbolo de moneda', () => {
    render(UNLINKED, 'PRECIO BASE', true)
    typeInCell('12000', 'PRECIO BASE')
    expect(modal()?.textContent).toBe('Cambio de PRECIO BASE')
    const text = document.body.textContent ?? ''
    expect(text).toContain('Sí: la compra pasa a valer 12,000.00.')
    expect(text).toContain(
      'No: la compra se queda en 8,000.00; la póliza sigue al nuevo PRECIO BASE.',
    )
    expect(text).not.toContain('$')
    act(() => button('No')!.click())
    expect(state()).toBe('12000|8000|8000')
  })
})
