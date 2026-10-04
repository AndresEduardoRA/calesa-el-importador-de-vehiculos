// @vitest-environment jsdom
import { act } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { ItemOptions, ProjectItem } from '../../types'
import { ITEM_FIELDS, type ItemFieldKey } from '../../lib/item-fields'
import { ItemFieldsPanel } from './item-fields-panel'
import { TravelsWithVehicle } from './travels-with-vehicle'

/**
 * T2 (§5.4 de `docs/flujos-por-origen.md`): el interruptor «Viaja con el vehículo» del
 * grupo «Transporte» del drawer, y lo que le hace a los campos: con el interruptor
 * encendido, la naviera, los puertos, el contenedor, la salida y la llegada estimada son
 * los del vehículo y se ven de sólo lectura; la vía y el transportista siguen siendo del
 * repuesto.
 */

const EMPTY_OPTIONS = {
  types: [],
  conditions: [],
  modes: [{ value: 'm1', label: 'Marítimo' }],
  countries: [],
  originPorts: [{ value: 'p-hou', label: 'Port of Houston' }],
  destinationPorts: [{ value: 'p-sav', label: 'Port of Savannah' }],
  supplier: [],
  usWarehouse: [],
  courier: [{ value: 'cr1', label: 'DHL' }],
  carrier: [{ value: 'c-veh', label: 'Naviera del vehículo' }],
  workshop: [],
} satisfies ItemOptions

function makeItem(
  transport: ProjectItem['transport'],
  values: Partial<Record<ItemFieldKey, string | number | null>> = {},
): ProjectItem {
  const base = Object.fromEntries(
    ITEM_FIELDS.map((f) => [f.key, f.key === 'priceCurrency' ? 'USD' : null]),
  ) as ProjectItem['values']
  return {
    id: 'i1',
    stateId: 's1',
    surplusAt: null,
    surplusNote: null,
    values: { ...base, description: 'Faro', quantity: 1, ...values },
    transport,
    createdAt: '2026-01-01T00:00:00Z',
    createdBy: null,
  }
}

describe('TravelsWithVehicle y el panel de campos', () => {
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

  function renderToggle(over: {
    transport?: ProjectItem['transport']
    vehicleLinked?: boolean
    canEdit?: boolean
    onChange?: (v: boolean) => void
  }) {
    act(() => {
      root.render(
        <TravelsWithVehicle
          transport={over.transport ?? { follows: 'own', source: 'own' }}
          vehicleLinked={over.vehicleLinked ?? true}
          canEdit={over.canEdit ?? true}
          onChange={over.onChange ?? (() => {})}
        />,
      )
    })
  }

  const toggle = () =>
    container.querySelector<HTMLButtonElement>(
      '[role="switch"]',
    ) as HTMLButtonElement

  it('apagado con vehículo y permiso: se puede encender, y avisa con el valor nuevo', () => {
    const onChange = vi.fn()
    renderToggle({ onChange })
    expect(toggle().getAttribute('aria-checked')).toBe('false')
    expect(toggle().disabled).toBe(false)
    act(() => toggle().click())
    expect(onChange).toHaveBeenCalledWith(true)
  })

  it('encendido se puede apagar («separarlo»)', () => {
    const onChange = vi.fn()
    renderToggle({
      transport: { follows: 'vehicle', source: 'usa' },
      onChange,
    })
    expect(toggle().getAttribute('aria-checked')).toBe('true')
    act(() => toggle().click())
    expect(onChange).toHaveBeenCalledWith(false)
  })

  it('sin vehículo del sistema (externo o venta suelta) no se enciende, y dice por qué', () => {
    renderToggle({ vehicleLinked: false })
    expect(toggle().disabled).toBe(true)
    expect(container.textContent).toContain(
      'no tiene vehículo con el que viajar',
    )
  })

  it('un repuesto que ya viaja se puede separar aunque el vínculo se haya perdido', () => {
    renderToggle({
      transport: { follows: 'vehicle', source: 'missing' },
      vehicleLinked: false,
    })
    expect(toggle().disabled).toBe(false)
  })

  it('sin parts.project.write se ve y no se toca', () => {
    renderToggle({ canEdit: false })
    expect(toggle().disabled).toBe(true)
  })

  it('con source usa explica de dónde sale; con missing, por qué no hay nada que mostrar', () => {
    renderToggle({ transport: { follows: 'vehicle', source: 'usa' } })
    expect(container.textContent).toContain('Lo carga la ficha del vehículo')
    renderToggle({ transport: { follows: 'vehicle', source: 'missing' } })
    expect(container.textContent).toContain(
      'No hay transporte del vehículo para mostrar',
    )
  })

  describe('el panel', () => {
    function renderPanel(item: ProjectItem, canEdit = true) {
      act(() => {
        root.render(
          <ItemFieldsPanel
            item={item}
            options={EMPTY_OPTIONS}
            canEdit={canEdit}
            vehicleLinked
            onSaveField={() => {}}
            onSetTravelsWithVehicle={() => {}}
            onInvalid={() => {}}
          />,
        )
      })
    }
    const group = (label: string) =>
      Array.from(container.querySelectorAll('[role="group"]')).find((g) =>
        g.textContent?.startsWith(label),
      ) as HTMLElement

    it('el interruptor está en el grupo «Transporte»', () => {
      renderPanel(makeItem({ follows: 'own', source: 'own' }))
      const section = container.querySelector(
        'section[aria-label="Transporte"]',
      )
      expect(section?.querySelector('[role="switch"]')).not.toBeNull()
      expect(container.querySelectorAll('[role="switch"]')).toHaveLength(1)
    })

    it('propio: los campos de transporte se editan como siempre', () => {
      renderPanel(makeItem({ follows: 'own', source: 'own' }))
      for (const label of [
        'Naviera',
        'Puerto origen',
        'Puerto destino',
        'N° contenedor',
        'Fecha salida',
        'Llegada estimada',
      ]) {
        expect(group(label).querySelector('button'), label).not.toBeNull()
      }
    })

    it('viaja con el vehículo: las seis columnas heredadas muestran lo del vehículo y son de sólo lectura; la vía y el transportista siguen editables', () => {
      renderPanel(
        makeItem(
          { follows: 'vehicle', source: 'usa' },
          {
            carrier: 'c-veh',
            originPort: 'p-hou',
            destinationPort: 'p-sav',
            container: 'VEH-1',
            departedAt: '2030-01-05',
            eta: '2030-01-20',
          },
        ),
      )
      expect(group('Naviera').textContent).toContain('Naviera del vehículo')
      expect(group('Puerto origen').textContent).toContain('Port of Houston')
      expect(group('Puerto destino').textContent).toContain('Port of Savannah')
      expect(group('N° contenedor').textContent).toContain('VEH-1')
      for (const label of [
        'Naviera',
        'Puerto origen',
        'Puerto destino',
        'N° contenedor',
        'Fecha salida',
        'Llegada estimada',
      ]) {
        expect(group(label).querySelector('button'), label).toBeNull()
      }
      for (const label of ['Vía de transporte', 'Transportista']) {
        expect(group(label).querySelector('button'), label).not.toBeNull()
      }
    })
  })
})
