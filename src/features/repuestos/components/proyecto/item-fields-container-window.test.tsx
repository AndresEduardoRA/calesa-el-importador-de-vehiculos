// @vitest-environment jsdom
import { act } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { containerWindowHint } from '@/lib/container-window'
import { ITEM_FIELDS } from '../../lib/item-fields'
import type { ItemOptions, ProjectItem } from '../../types'
import { ItemFieldsPanel } from './item-fields-panel'
import { TravelsWithVehicle } from './travels-with-vehicle'

/**
 * H9 en el drawer del repuesto: con la marca «Se puede asignar contenedor» apagada en la fase del
 * repuesto, el campo «N° contenedor» queda de sólo lectura con el aviso (los demás campos del
 * transporte siguen editables) y el interruptor «Viaja con el vehículo» sólo deja encender si no
 * cambia el contenedor que el repuesto ve (regla (c): el propio contra el del vehículo).
 * Separarlo nunca se bloquea.
 */

const OPTIONS = {
  types: [],
  conditions: [],
  modes: [],
  countries: [],
  originPorts: [],
  destinationPorts: [],
  supplier: [],
  usWarehouse: [],
  courier: [],
  carrier: [],
  workshop: [],
} satisfies ItemOptions

const CLOSED = { phaseName: 'En puerto', allowed: false }
const OPEN = { phaseName: 'Comprando', allowed: true }
const HINT = containerWindowHint('En puerto')

function makeItem(
  follows: 'own' | 'vehicle',
  container: string | null,
): ProjectItem {
  const base = Object.fromEntries(
    ITEM_FIELDS.map((f) => [f.key, f.key === 'priceCurrency' ? 'USD' : null]),
  ) as ProjectItem['values']
  return {
    id: 'i1',
    stateId: 's1',
    surplusAt: null,
    surplusNote: null,
    values: { ...base, description: 'Faro', quantity: 1, container },
    transport: { follows, source: follows === 'vehicle' ? 'usa' : 'own' },
    createdAt: '2026-01-01T00:00:00Z',
    createdBy: null,
  }
}

describe('drawer: la marca de contenedor de la fase (H9)', () => {
  let host: HTMLDivElement
  let root: Root

  beforeEach(() => {
    host = document.createElement('div')
    document.body.appendChild(host)
    root = createRoot(host)
  })
  afterEach(() => {
    act(() => root.unmount())
    host.remove()
  })

  const onToggle = vi.fn()
  beforeEach(() => onToggle.mockReset())

  function renderPanel(over: {
    item?: ProjectItem
    window?: typeof CLOSED | typeof OPEN | null
    vehicleContainer?: string | null
    canEdit?: boolean
    vehicleLinked?: boolean
    phaseLock?: { phaseName: string; fieldKeys: readonly string[] } | null
  }) {
    act(() => {
      root.render(
        <ItemFieldsPanel
          item={over.item ?? makeItem('own', 'MSKU1')}
          options={OPTIONS}
          canEdit={over.canEdit ?? true}
          vehicleLinked={over.vehicleLinked ?? true}
          phaseLock={over.phaseLock ?? null}
          containerWindow={'window' in over ? (over.window ?? null) : CLOSED}
          vehicleContainer={over.vehicleContainer ?? null}
          onSaveField={() => {}}
          onSetTravelsWithVehicle={onToggle}
          onInvalid={() => {}}
        />,
      )
    })
  }

  const group = (label: string) =>
    Array.from(host.querySelectorAll('[role="group"]')).find((g) =>
      g.textContent?.startsWith(label),
    ) as HTMLElement
  const toggle = () =>
    host.querySelector<HTMLButtonElement>(
      '[role="switch"]',
    ) as HTMLButtonElement
  const lockNote = () => host.querySelector('[data-travels-locked]')

  describe('el campo «N° contenedor»', () => {
    it('con la marca apagada es de sólo lectura, con el aviso que nombra la fase; el valor sigue a la vista', () => {
      renderPanel({})
      const field = group('N° contenedor')
      expect(field.querySelector('button')).toBeNull()
      expect(field.textContent).toContain('MSKU1')
      expect(field.textContent).toContain(HINT)
    })

    it('los demás campos del transporte siguen editables', () => {
      renderPanel({})
      for (const label of [
        'Naviera',
        'Puerto origen',
        'Puerto destino',
        'Fecha salida',
        'Llegada estimada',
        'Vía de transporte',
      ]) {
        expect(group(label).querySelector('button'), label).not.toBeNull()
        expect(group(label).textContent, label).not.toContain('no se asigna')
      }
    })

    it('con la marca encendida se edita como siempre, sin aviso', () => {
      renderPanel({ window: OPEN })
      const field = group('N° contenedor')
      expect(field.querySelector('button')).not.toBeNull()
      expect(field.textContent).not.toContain('no se asigna contenedor')
    })

    it('un repuesto en stock (sin ventana) no se bloquea', () => {
      renderPanel({ window: null })
      expect(group('N° contenedor').querySelector('button')).not.toBeNull()
    })

    it('viajando con el vehículo el contenedor ya es el del vehículo, de sólo lectura, sin el aviso del propio', () => {
      renderPanel({ item: makeItem('vehicle', 'VEH-1') })
      const field = group('N° contenedor')
      expect(field.querySelector('button')).toBeNull()
      expect(field.textContent).toContain('VEH-1')
      expect(field.textContent).not.toContain('no se asigna contenedor')
    })

    it('sin permiso de editar no hay nada que explicar', () => {
      renderPanel({ canEdit: false })
      expect(group('N° contenedor').textContent).not.toContain(
        'no se asigna contenedor',
      )
    })

    it('manda sobre el aviso de H2 (que lo pide la fase): una sola explicación', () => {
      renderPanel({
        phaseLock: {
          phaseName: 'En puerto',
          fieldKeys: ['item.container_number'],
        },
      })
      const text = group('N° contenedor').textContent ?? ''
      expect(text).toContain(HINT)
      expect(text).not.toContain('no se puede dejar vacío')
    })
  })

  describe('el interruptor «Viaja con el vehículo» con la marca apagada', () => {
    it('propio igual al del vehículo: no cambia el contenedor, se puede encender', () => {
      renderPanel({ vehicleContainer: 'MSKU1' })
      expect(toggle().disabled).toBe(false)
      expect(lockNote()).toBeNull()
      act(() => toggle().click())
      expect(onToggle).toHaveBeenCalledWith('i1', true)
    })

    it('propio distinto del vehículo: deshabilitado, con la fase y los dos contenedores', () => {
      renderPanel({
        item: makeItem('own', 'AAA1'),
        vehicleContainer: 'BBB2',
      })
      expect(toggle().disabled).toBe(true)
      const note = lockNote()?.textContent ?? ''
      expect(note).toContain('En «En puerto» no se asigna contenedor')
      expect(note).toContain('cambiaría su contenedor «AAA1» por el «BBB2»')
      act(() => toggle().click())
      expect(onToggle).not.toHaveBeenCalled()
    })

    it('propio con contenedor y el vehículo sin ninguno: dice cuál perdería', () => {
      renderPanel({ item: makeItem('own', 'AAA1'), vehicleContainer: null })
      expect(toggle().disabled).toBe(true)
      expect(lockNote()?.textContent).toContain('perdería su contenedor «AAA1»')
    })

    it('propio vacío y el vehículo con contenedor: dice cuál pondría', () => {
      renderPanel({ item: makeItem('own', null), vehicleContainer: 'BBB2' })
      expect(toggle().disabled).toBe(true)
      expect(lockNote()?.textContent).toContain(
        'pasaría a tener el contenedor «BBB2» del vehículo',
      )
    })

    it('los dos vacíos: no cambia nada, se puede encender', () => {
      renderPanel({ item: makeItem('own', null), vehicleContainer: null })
      expect(toggle().disabled).toBe(false)
      expect(lockNote()).toBeNull()
    })

    it('separarlo nunca se bloquea, aunque los dos contenedores difieran', () => {
      renderPanel({
        item: makeItem('vehicle', 'BBB2'),
        vehicleContainer: 'BBB2',
      })
      expect(toggle().getAttribute('aria-checked')).toBe('true')
      expect(toggle().disabled).toBe(false)
      act(() => toggle().click())
      expect(onToggle).toHaveBeenCalledWith('i1', false)
    })

    it('con la marca encendida, aunque difieran, se puede', () => {
      renderPanel({
        item: makeItem('own', 'AAA1'),
        window: OPEN,
        vehicleContainer: 'BBB2',
      })
      expect(toggle().disabled).toBe(false)
      expect(lockNote()).toBeNull()
    })

    it('en stock, aunque difieran, se puede', () => {
      renderPanel({
        item: makeItem('own', 'AAA1'),
        window: null,
        vehicleContainer: 'BBB2',
      })
      expect(toggle().disabled).toBe(false)
    })

    it('sin vehículo del sistema sigue valiendo el aviso de siempre, no el de la fase', () => {
      renderPanel({
        item: makeItem('own', 'AAA1'),
        vehicleLinked: false,
        vehicleContainer: null,
      })
      expect(toggle().disabled).toBe(true)
      expect(lockNote()).toBeNull()
      expect(host.textContent).toContain('no tiene vehículo con el que viajar')
    })
  })
})

describe('TravelsWithVehicle con un motivo de la fase', () => {
  let host: HTMLDivElement
  let root: Root
  beforeEach(() => {
    host = document.createElement('div')
    document.body.appendChild(host)
    root = createRoot(host)
  })
  afterEach(() => {
    act(() => root.unmount())
    host.remove()
  })

  it('el interruptor queda deshabilitado y el motivo se lee entero', () => {
    const reason = 'En «En puerto» no se asigna contenedor, así que …'
    act(() => {
      root.render(
        <TravelsWithVehicle
          transport={{ follows: 'own', source: 'own' }}
          vehicleLinked
          canEdit
          lockReason={reason}
          onChange={() => {}}
        />,
      )
    })
    expect(
      host.querySelector<HTMLButtonElement>('[role="switch"]')?.disabled,
    ).toBe(true)
    expect(host.textContent).toContain(reason)
  })
})
