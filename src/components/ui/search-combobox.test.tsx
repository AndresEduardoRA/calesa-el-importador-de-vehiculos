// @vitest-environment jsdom
import { act } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { Modal } from './modal'
import { SearchCombobox } from './search-combobox'

interface Item {
  id: string
  label: string
}

describe('SearchCombobox', () => {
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

  it('abre las opciones iniciales en un drawer y selecciona una fila', async () => {
    const onChange = vi.fn()
    const onSearch = vi.fn(async () => ({
      items: [{ id: 'v1', label: 'Toyota Hilux' }],
      hasMore: false,
    }))

    act(() => {
      root.render(
        <SearchCombobox<Item, Item>
          value={null}
          onChange={onChange}
          onSearch={onSearch}
          minChars={0}
          toValue={(item) => item}
          renderItem={(item) => item.label}
          getTriggerLabel={(item) => item.label}
          triggerIcon={<span aria-hidden>V</span>}
          triggerPlaceholder="Elegir vehículo…"
          drawerTitle="Elegir vehículo"
          nullOptionLabel="Sin vehículo"
          searchPlaceholder="Buscar vehículo…"
          emptyLabel="Sin resultados"
        />,
      )
    })

    const trigger = [...document.body.querySelectorAll('button')].find((b) =>
      (b.textContent ?? '').includes('Elegir vehículo…'),
    )
    await act(async () => trigger?.click())
    await act(async () => {
      await new Promise((resolve) => setTimeout(resolve, 0))
    })

    expect(document.body.querySelector('[role="dialog"]')).not.toBeNull()
    expect(onSearch).toHaveBeenCalledWith('', 0)

    const option = [...document.body.querySelectorAll('button')].find((b) =>
      (b.textContent ?? '').includes('Toyota Hilux'),
    )
    act(() => option?.click())

    expect(onChange).toHaveBeenCalledWith({ id: 'v1', label: 'Toyota Hilux' })
  })

  it('si vive dentro de un modal, Escape cierra el drawer de arriba', async () => {
    const onModalClose = vi.fn()

    act(() => {
      root.render(
        <Modal open onClose={onModalClose} title="Modal padre">
          <SearchCombobox<Item, Item>
            value={null}
            onChange={() => {}}
            onSearch={async () => ({ items: [], hasMore: false })}
            minChars={0}
            toValue={(item) => item}
            renderItem={(item) => item.label}
            getTriggerLabel={(item) => item.label}
            triggerIcon={<span aria-hidden>V</span>}
            triggerPlaceholder="Elegir vehículo…"
            drawerTitle="Elegir vehículo"
            nullOptionLabel="Sin vehículo"
            searchPlaceholder="Buscar vehículo…"
            emptyLabel="Sin resultados"
          />
        </Modal>,
      )
    })

    const trigger = [...document.body.querySelectorAll('button')].find((b) =>
      (b.textContent ?? '').includes('Elegir vehículo…'),
    )
    await act(async () => trigger?.click())
    await act(async () => {
      await new Promise((resolve) => setTimeout(resolve, 0))
    })

    act(() => {
      document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }))
    })

    expect(onModalClose).not.toHaveBeenCalled()
    expect(trigger?.getAttribute('aria-expanded')).toBe('false')
  })
})
