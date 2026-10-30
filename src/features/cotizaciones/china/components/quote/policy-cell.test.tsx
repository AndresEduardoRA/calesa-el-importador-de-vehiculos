// @vitest-environment jsdom
import { act, useState } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import {
  defaultChinaInputs,
  type ChinaInputs,
} from '@/features/cotizaciones/china/lib/build-quote-china'
import type { ChinaFormulaParams } from '@/features/configuracion/lib/quote-formula'
import type { ChinaState } from '@/features/cotizaciones/china/types'
import { AdvancedChinaConfig } from './advanced-china-config'
import {
  POLICY_MANUAL_DISABLED_REASON,
  PolicyCell,
  policyManualCellProps,
} from '@/features/cotizaciones/components/policy-cell'

/**
 * `ChinaQuote` entero no se monta en un test (server actions, queries del
 * catálogo, router, varios providers), así que se prueba lo que cambia con la
 * póliza manual: la celda de póliza con su modal y su aviso (`PolicyCell`), la
 * configuración avanzada, y el helper que deshabilita el resto de las celdas.
 */

;(
  globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }
).IS_REACT_ACT_ENVIRONMENT = true

const FORMULA_VALUE = 1000

/** Hace de `useChinaQuote`: la póliza vigente depende de si es manual. */
function Harness({
  initialManual = null,
  log,
}: {
  initialManual?: number | null
  log: string[]
}) {
  const [manual, setManual] = useState<number | null>(initialManual)
  const [purchase, setPurchase] = useState(10000)
  return (
    <>
      <PolicyCell
        value={manual ?? FORMULA_VALUE}
        manual={manual !== null}
        onMakeManual={(v) => {
          log.push(`manual:${v}`)
          setManual(v)
        }}
        onAdjustPurchase={(v) => {
          log.push(`compra:${v}`)
          setPurchase(purchase + v)
        }}
        onRecalculate={() => {
          log.push('recalcular')
          setManual(null)
        }}
      />
      <output data-testid="state">{`${manual}|${purchase}`}</output>
    </>
  )
}

describe('PolicyCell', () => {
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

  const render = (initialManual: number | null = null) =>
    act(() => root.render(<Harness initialManual={initialManual} log={log} />))

  const button = (name: string) =>
    Array.from(document.body.querySelectorAll('button')).find(
      (b) => b.textContent?.trim() === name,
    ) ?? null
  const modal = () => document.body.querySelector('h2')
  const state = () =>
    document.body.querySelector('[data-testid="state"]')!.textContent

  /** Abre la celda, tipea y confirma con Enter. */
  function typeInCell(value: string) {
    act(() => {
      document.body
        .querySelector<HTMLButtonElement>('button[aria-label="Póliza (USD)"]')!
        .click()
    })
    const input = document.body.querySelector<HTMLInputElement>(
      'input[aria-label="Póliza (USD)"]',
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

  describe('póliza por fórmula', () => {
    it('editar la celda abre el modal y no aplica nada todavía', () => {
      render()
      typeInCell('2500')
      expect(modal()?.textContent).toBe('Póliza independiente')
      expect(log).toEqual([])
      expect(state()).toBe('null|10000')
    })

    it('«Sí» fija la póliza manual con el valor tipeado y no toca la compra', () => {
      render()
      typeInCell('2500')
      act(() => button('Sí')!.click())
      expect(log).toEqual(['manual:2500'])
      expect(state()).toBe('2500|10000')
      expect(modal()).toBeNull()
      // Ya en manual: el aviso está.
      expect(document.body.textContent).toContain(
        'La póliza es manual: no depende de la compra ni de la fórmula.',
      )
    })

    it('«No» hace lo de siempre (ajustar la compra) y no deja póliza manual', () => {
      render()
      typeInCell('2500')
      act(() => button('No')!.click())
      expect(log).toEqual(['compra:2500'])
      expect(state()).toBe('null|12500')
      expect(modal()).toBeNull()
      expect(document.body.textContent).not.toContain('La póliza es manual')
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
    ])(
      'cerrar con %s no aplica nada y la celda vuelve a su valor',
      (_n, close) => {
        render()
        typeInCell('2500')
        expect(modal()).not.toBeNull()
        close()
        expect(modal()).toBeNull()
        expect(log).toEqual([])
        expect(state()).toBe('null|10000')
        // La celda sigue mostrando el valor de la fórmula.
        expect(
          document.body.querySelector('button[aria-label="Póliza (USD)"]')
            ?.textContent,
        ).toContain('1,000')
      },
    )

    it('salir de la celda sin cambiar el valor no abre el modal', () => {
      render()
      typeInCell(String(FORMULA_VALUE))
      expect(modal()).toBeNull()
      expect(log).toEqual([])
    })

    it('sin póliza manual no hay aviso', () => {
      render()
      expect(button('Volver a calcular póliza')).toBeNull()
    })
  })

  describe('póliza manual', () => {
    it('abre con el aviso visible', () => {
      render(1800)
      expect(document.body.textContent).toContain(
        'La póliza es manual: no depende de la compra ni de la fórmula.',
      )
      expect(button('Volver a calcular póliza')).not.toBeNull()
    })

    it('editar la celda actualiza el valor directo, sin modal', () => {
      render(1800)
      typeInCell('2200')
      expect(modal()).toBeNull()
      expect(log).toEqual(['manual:2200'])
      expect(state()).toBe('2200|10000')
    })

    it('«Volver a calcular póliza» vuelve a la fórmula y saca el aviso', () => {
      render(1800)
      act(() => button('Volver a calcular póliza')!.click())
      expect(log).toEqual(['recalcular'])
      expect(state()).toBe('null|10000')
      expect(document.body.textContent).not.toContain('La póliza es manual')
    })
  })
})

describe('celdas que sólo alimentan la póliza', () => {
  it('policyManualCellProps: con póliza manual da el motivo, sin ella no agrega nada', () => {
    expect(policyManualCellProps(true)).toEqual({
      disabledReason: 'No aplica: la póliza es manual',
    })
    expect(policyManualCellProps(true).disabledReason).toBe(
      POLICY_MANUAL_DISABLED_REASON,
    )
    expect(policyManualCellProps(false)).toEqual({})
  })

  describe('AdvancedChinaConfig', () => {
    let container: HTMLDivElement
    let root: Root

    const PARAMS = {
      quote_gasoline_dp_factor: 0.8,
      quote_china_export_docs: 200,
      quote_transfer_percent: 0.05,
      quote_china_crane: 300,
      quote_china_deconsolidation: 900,
      quote_china_land_transport: 600,
      quote_china_logistics_commission: 500,
      quote_china_entry_docs: 100,
      quote_sure_percent: 0.02,
      quote_flete: 600,
      quote_gto_pto: 50,
      quote_gto_garage: 100,
      quote_utility: 20,
      quote_china_ga_percent: 0.05,
      quote_china_iva_percent: 0.13,
      quote_china_ice_percent: 0.1,
      quote_policy_garage_invoice: 100,
      quote_policy_agencia: 150,
      quote_policy_gas_and_sao: 70,
      quote_policy_sales_invoice: 300,
      quote_policy_storage: 160,
    } as unknown as ChinaFormulaParams
    const defaults: ChinaInputs = defaultChinaInputs(PARAMS, {
      blue_dollar: 12.6,
      official_dollar: 12.26,
    } as Parameters<typeof defaultChinaInputs>[1])
    const state = {
      ...defaults,
      title: '',
    } as unknown as ChinaState

    beforeEach(() => {
      container = document.createElement('div')
      document.body.appendChild(container)
      root = createRoot(container)
    })
    afterEach(() => {
      act(() => root.unmount())
      container.remove()
      document.body.innerHTML = ''
    })

    function open(policyManual: boolean) {
      const updates: Array<Partial<ChinaState>> = []
      let resets = 0
      act(() =>
        root.render(
          <AdvancedChinaConfig
            state={state}
            defaults={defaults}
            update={(u) => updates.push(u)}
            cif={20000}
            policyTotal={780}
            modified
            onReset={() => {
              resets += 1
            }}
            policyManual={policyManual}
          />,
        ),
      )
      act(() => {
        Array.from(document.body.querySelectorAll('button'))
          .find((b) => b.textContent?.includes('avanzado'))!
          .click()
      })
      return { updates, resets: () => resets }
    }

    const cellButtons = () =>
      Array.from(
        document.body.querySelectorAll<HTMLButtonElement>(
          'button[aria-label]:not([aria-label="Cerrar"])',
        ),
      )
    const reset = () =>
      Array.from(document.body.querySelectorAll('button')).find((b) =>
        b.textContent?.includes('Restablecer'),
      )!

    it('con póliza manual: las diez celdas y «Restablecer» están deshabilitadas, con el motivo', () => {
      const { resets } = open(true)
      const cells = cellButtons()
      expect(cells).toHaveLength(10)
      expect(cells.every((b) => b.disabled)).toBe(true)
      expect(
        document.body.querySelectorAll(
          `[title="${POLICY_MANUAL_DISABLED_REASON}"]`,
        ).length,
      ).toBeGreaterThanOrEqual(10)

      expect(reset().disabled).toBe(true)
      act(() => reset().click())
      expect(resets()).toBe(0)
    })

    it('al volver a calcular, todo se habilita con los valores que tenía', () => {
      open(false)
      expect(cellButtons().every((b) => !b.disabled)).toBe(true)
      expect(reset().disabled).toBe(false)
      expect(
        document.body.querySelector(
          `[title="${POLICY_MANUAL_DISABLED_REASON}"]`,
        ),
      ).toBeNull()
      // Los valores no se tocaron.
      expect(cellButtons()[0]!.textContent).toContain('600')
    })
  })
})
