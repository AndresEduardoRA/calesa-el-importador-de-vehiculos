// @vitest-environment jsdom
import { act } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import {
  CUSTOMS_AFORO_LOCK_HINT,
  customsEditNotice,
  customsWindowHint,
} from '../lib/customs-window'
import type {
  AddableCustomsDeclaration,
  VehicleCustomsDeclaration,
} from '../queries/vehicle-customs'
import type { ActionResult } from '../types'
import {
  VehicleCustomsCard,
  type VehicleCustomsCardProps,
} from './vehicle-customs-card'

/**
 * La tarjeta «Declaración de aduana» de `/logistica/vehiculo/[id]`: la DUI se gestiona desde la ficha
 * como el transporte. Acá se fija lo que la pantalla ofrece según el permiso, la fase (H8) y el canal
 * de aforo, y que un rechazo de la base se muestra ENTERO. El rechazo mismo (23505, 23514) es de la
 * base: lo mide `e2e/declaracion-ficha.spec.ts` y `pnpm verify:leaks`.
 */

const toastError = vi.fn()
const toastSuccess = vi.fn()
vi.mock('sonner', () => ({
  toast: {
    error: (...a: unknown[]) => toastError(...a),
    success: (...a: unknown[]) => toastSuccess(...a),
  },
}))
const refresh = vi.fn()
vi.mock('next/navigation', () => ({
  useRouter: () => ({ refresh, push: vi.fn(), replace: vi.fn() }),
}))

const BROKERS = [{ id: 'b1', name: 'Despachante Uno' }]

function declaration(
  over: Partial<VehicleCustomsDeclaration> = {},
): VehicleCustomsDeclaration {
  return {
    id: 'd1',
    entityVehicleId: 'link1',
    duiNumber: 'DUI-2026-001',
    aforoChannel: null,
    acceptedAt: null,
    taxDueDate: null,
    brokerCompanyId: 'b1',
    brokerName: 'Despachante Uno',
    customsWarehouse: 'Recinto Norte',
    notes: null,
    vehicleCount: 3,
    canEdit: true,
    ...over,
  }
}

const ADDABLE: AddableCustomsDeclaration[] = [
  {
    id: 'd2',
    duiNumber: 'DUI-2026-002',
    createdAt: '2026-09-01T12:00:00Z',
    vehicleCount: 2,
  },
  {
    id: 'd3',
    duiNumber: null,
    createdAt: '2026-09-02T12:00:00Z',
    vehicleCount: 0,
  },
]

const OK = (): Promise<ActionResult> => Promise.resolve({ ok: true })

let container: HTMLDivElement
let root: Root

beforeEach(() => {
  toastError.mockClear()
  toastSuccess.mockClear()
  refresh.mockClear()
  container = document.createElement('div')
  document.body.appendChild(container)
  root = createRoot(container)
})

afterEach(() => {
  act(() => root.unmount())
  container.remove()
  document.body.innerHTML = ''
})

async function render(props: Partial<VehicleCustomsCardProps> = {}) {
  await act(async () => {
    root.render(
      <VehicleCustomsCard
        vehicleId="veh-1"
        declaration={null}
        addable={[]}
        brokers={BROKERS}
        canWrite
        onCreate={OK}
        onAdd={OK}
        onUpdate={OK}
        onRemove={OK}
        {...props}
      />,
    )
    await Promise.resolve()
  })
}

function text(): string {
  return document.body.textContent ?? ''
}

/** El botón con ese texto: el exacto si lo hay (el «Sacar» del diálogo), si no el primero que lo contiene. */
function button(label: string): HTMLButtonElement | undefined {
  const all = Array.from(document.body.querySelectorAll('button'))
  return (
    all.find((b) => b.textContent?.trim() === label) ??
    all.find((b) => b.textContent?.includes(label))
  )
}

async function click(label: string): Promise<void> {
  const b = button(label)
  if (!b) {
    throw new Error(`No hay un botón «${label}»`)
  }
  await act(async () => {
    b.click()
    await Promise.resolve()
  })
}

async function submitForm(): Promise<void> {
  const form = document.body.querySelector('form')
  if (!form) {
    throw new Error('No hay formulario abierto')
  }
  await act(async () => {
    form.requestSubmit()
    await Promise.resolve()
    await Promise.resolve()
  })
}

describe('VehicleCustomsCard — sin permiso de escritura', () => {
  it('muestra la DUI y sus datos, sin ningún botón de gestión', async () => {
    await render({ canWrite: false, declaration: declaration() })
    expect(text()).toContain('DUI-2026-001')
    expect(text()).toContain('Recinto Norte')
    expect(document.body.querySelectorAll('button')).toHaveLength(0)
  })

  it('sin declaración dice que no tiene y no ofrece crear ni sumar', async () => {
    await render({ canWrite: false })
    expect(text()).toContain('Sin declaración asignada')
    expect(button('Crear con este vehículo')).toBeUndefined()
    expect(button('Sumar a una existente')).toBeUndefined()
  })

  it('no repite los avisos de la fase ni del aforo (no puede hacer nada de eso)', async () => {
    await render({
      canWrite: false,
      declaration: declaration({ aforoChannel: 'green' }),
      customsWindow: { phaseName: 'En subasta', allowed: false },
    })
    expect(text()).not.toContain(CUSTOMS_AFORO_LOCK_HINT)
    expect(text()).not.toContain('no se arma la declaración')
  })
})

describe('VehicleCustomsCard — sin declaración', () => {
  it('ofrece crear con este vehículo y sumarlo a una existente', async () => {
    await render({ addable: ADDABLE })
    expect(button('Crear con este vehículo')).toBeDefined()
    expect(button('Sumar a una existente')).toBeDefined()
  })

  it('sin declaraciones abiertas no ofrece sumar y dice por qué', async () => {
    await render({ addable: [] })
    expect(button('Crear con este vehículo')).toBeDefined()
    expect(button('Sumar a una existente')).toBeUndefined()
    expect(text()).toContain('No hay una declaración abierta')
  })

  it('con la ventana de la fase apagada no ofrece nada y nombra la fase', async () => {
    await render({
      addable: ADDABLE,
      customsWindow: { phaseName: 'En subasta', allowed: false },
    })
    expect(button('Crear con este vehículo')).toBeUndefined()
    expect(button('Sumar a una existente')).toBeUndefined()
    expect(text()).toContain(customsWindowHint('En subasta'))
  })

  it('con la ventana encendida no avisa nada de la fase', async () => {
    await render({
      addable: ADDABLE,
      customsWindow: { phaseName: 'En patio', allowed: true },
    })
    expect(text()).not.toContain('no se arma la declaración')
  })

  it('«Crear con este vehículo» abre el formulario de una DUI nueva y manda sus campos a onCreate', async () => {
    const onCreate = vi.fn((vehicleId: string, fd: FormData) => {
      void vehicleId
      void fd
      return OK()
    })
    await render({ onCreate })
    await click('Crear con este vehículo')
    expect(text()).toContain('Nueva declaración con este vehículo')
    const dui = document.body.querySelector<HTMLInputElement>(
      'input[name="dui_number"]',
    )
    expect(dui).not.toBeNull()
    await act(async () => {
      const setter = Object.getOwnPropertyDescriptor(
        HTMLInputElement.prototype,
        'value',
      )?.set
      setter?.call(dui, 'DUI-NUEVA')
      dui?.dispatchEvent(new Event('input', { bubbles: true }))
      await Promise.resolve()
    })
    await submitForm()
    expect(onCreate).toHaveBeenCalledTimes(1)
    const [vehicleId, fd] = onCreate.mock.calls[0] as [string, FormData]
    expect(vehicleId).toBe('veh-1')
    expect(fd.get('dui_number')).toBe('DUI-NUEVA')
    expect(toastSuccess).toHaveBeenCalledWith('Declaración creada')
  })

  it('un rechazo al crear (ventana de la fase, DUI repetida) se lee ENTERO y no cierra el formulario', async () => {
    const message =
      'El vehículo «Honda» (lote 1) está en «En subasta», una fase donde no se arma la declaración de aduana: no se puede meterlo en una declaración. Lo que ya tiene se conserva. No se guardó el cambio.'
    await render({ onCreate: () => Promise.resolve({ error: message }) })
    await click('Crear con este vehículo')
    await submitForm()
    expect(toastError).toHaveBeenCalledWith(
      message,
      expect.objectContaining({ duration: expect.any(Number) }),
    )
    expect(toastSuccess).not.toHaveBeenCalled()
    expect(text()).toContain('Nueva declaración con este vehículo')
  })

  it('«Sumar a una existente» lista las abiertas con su número y cuántos vehículos tienen, y manda la elegida a onAdd', async () => {
    const onAdd = vi.fn((declarationId: string, vehicleId: string) => {
      void declarationId
      void vehicleId
      return OK()
    })
    await render({ addable: ADDABLE, onAdd })
    await click('Sumar a una existente')
    const options = Array.from(
      document.body.querySelectorAll<HTMLOptionElement>(
        'select[name="declaration_id"] option',
      ),
    ).map((o) => o.textContent)
    expect(options).toEqual([
      'Elegí una declaración…',
      'DUI-2026-002 · 2 vehículos',
      expect.stringMatching(/^Sin número \(creada el .+\) · 0 vehículos$/),
    ])
    const select = document.body.querySelector<HTMLSelectElement>(
      'select[name="declaration_id"]',
    )
    if (select) {
      select.value = 'd2'
    }
    await submitForm()
    // En el orden de la action: primero la declaración elegida, después el vehículo de la ficha.
    expect(onAdd).toHaveBeenCalledWith('d2', 'veh-1')
    expect(toastSuccess).toHaveBeenCalledWith(
      'Vehículo sumado a la declaración',
    )
  })

  it('sin elegir declaración no llama a onAdd', async () => {
    const onAdd = vi.fn(OK)
    await render({ addable: ADDABLE, onAdd })
    await click('Sumar a una existente')
    await submitForm()
    expect(onAdd).not.toHaveBeenCalled()
    expect(toastError).toHaveBeenCalled()
  })

  it('un 23505 al sumar (ya está en otra DUI activa) se muestra con su mensaje', async () => {
    const message = 'Ese vehículo ya está en otra declaración activa.'
    await render({
      addable: ADDABLE,
      onAdd: () => Promise.resolve({ error: message }),
    })
    await click('Sumar a una existente')
    const select = document.body.querySelector<HTMLSelectElement>(
      'select[name="declaration_id"]',
    )
    if (select) {
      select.value = 'd2'
    }
    await submitForm()
    expect(toastError).toHaveBeenCalledWith(message)
  })
})

describe('VehicleCustomsCard — con declaración', () => {
  it('muestra el número como enlace a la declaración y cuántos vehículos ampara', async () => {
    await render({ declaration: declaration() })
    const link = document.body.querySelector('a')
    expect(link?.getAttribute('href')).toBe('/logistica/declaraciones/d1')
    expect(link?.textContent).toBe('DUI-2026-001')
    expect(text()).toContain('Vehículos en la declaración')
    expect(text()).toContain('3')
  })

  it('ofrece editar y sacar, y no ofrece borrar la declaración (eso sigue sólo en su pantalla)', async () => {
    await render({ declaration: declaration() })
    expect(button('Editar datos')).toBeDefined()
    expect(button('Sacar de la declaración')).toBeDefined()
    expect(button('Eliminar')).toBeUndefined()
    expect(button('Borrar')).toBeUndefined()
  })

  it('«Editar datos» avisa que el cambio alcanza a los N vehículos y manda los campos a onUpdate con el id', async () => {
    const onUpdate = vi.fn((id: string, fd: FormData) => {
      void id
      void fd
      return OK()
    })
    await render({ declaration: declaration({ vehicleCount: 3 }), onUpdate })
    await click('Editar datos')
    expect(text()).toContain(customsEditNotice(3))
    expect(text()).toContain('ampara a 3 vehículos')
    await submitForm()
    expect(onUpdate).toHaveBeenCalledTimes(1)
    const [id, fd] = onUpdate.mock.calls[0] as [string, FormData]
    expect(id).toBe('d1')
    expect(fd.get('dui_number')).toBe('DUI-2026-001')
    expect(fd.get('customs_warehouse')).toBe('Recinto Norte')
    expect(toastSuccess).toHaveBeenCalledWith('Declaración actualizada')
  })

  it('con un solo vehículo el aviso dice que ampara sólo a éste', async () => {
    await render({ declaration: declaration({ vehicleCount: 1 }) })
    await click('Editar datos')
    expect(text()).toContain('ampara sólo a este vehículo')
  })

  it('un número de DUI duplicado al editar se muestra con su mensaje', async () => {
    const message = 'Ya existe una declaración con ese número de DUI.'
    await render({
      declaration: declaration(),
      onUpdate: () => Promise.resolve({ error: message }),
    })
    await click('Editar datos')
    await submitForm()
    expect(toastError).toHaveBeenCalledWith(message)
  })

  it('«Sacar» pide confirmación, nombra la DUI y cuántos quedan, y llama a onRemove con la fila puente', async () => {
    const onRemove = vi.fn((id: string) => {
      void id
      return OK()
    })
    await render({ declaration: declaration({ vehicleCount: 3 }), onRemove })
    await click('Sacar de la declaración')
    expect(text()).toContain('¿Sacar este vehículo de DUI-2026-001?')
    expect(text()).toContain('Los otros 2 vehículos siguen en ella')
    expect(onRemove).not.toHaveBeenCalled()
    await click('Sacar')
    expect(onRemove).toHaveBeenCalledWith('link1')
    expect(toastSuccess).toHaveBeenCalledWith(
      'Vehículo sacado de la declaración',
    )
    // La action revalida: la respuesta ya trae la pantalla nueva.
    expect(refresh).not.toHaveBeenCalled()
  })

  it('cancelar la confirmación no saca nada', async () => {
    const onRemove = vi.fn(OK)
    await render({ declaration: declaration(), onRemove })
    await click('Sacar de la declaración')
    await click('Cancelar')
    expect(onRemove).not.toHaveBeenCalled()
  })

  it('si era el único vehículo la confirmación avisa que la declaración queda vacía', async () => {
    await render({ declaration: declaration({ vehicleCount: 1 }) })
    await click('Sacar de la declaración')
    expect(text()).toContain('Era el único: la declaración queda vacía')
  })

  it('un 23514 al sacar (lo dejaría sin «Tiene DUI» en una fase que lo exige) se lee entero', async () => {
    const message =
      'El vehículo «Honda» (lote 1) está en «Nacionalización», que pide «Tiene DUI»: este cambio se lo quitaría, y no se puede mientras siga en esa fase. No se guardó el cambio. Mové el vehículo de fase antes, o hacé que la fase deje de exigirlo (Configuración → Flujos).'
    await render({
      declaration: declaration(),
      onRemove: () => Promise.resolve({ error: message }),
    })
    await click('Sacar de la declaración')
    await click('Sacar')
    expect(toastError).toHaveBeenCalledWith(
      message,
      expect.objectContaining({ duration: expect.any(Number) }),
    )
    expect(toastSuccess).not.toHaveBeenCalled()
  })
})

describe('VehicleCustomsCard — lo que traba una acción se dice, no se esconde', () => {
  it('con canal de aforo se editan los datos pero no se saca, y lo explica', async () => {
    await render({ declaration: declaration({ aforoChannel: 'yellow' }) })
    expect(button('Editar datos')).toBeDefined()
    expect(button('Sacar de la declaración')).toBeUndefined()
    expect(text()).toContain(CUSTOMS_AFORO_LOCK_HINT)
    expect(text()).toContain('Amarillo')
  })

  it('con la ventana de la fase apagada se editan los datos pero no se saca, y nombra la fase', async () => {
    await render({
      declaration: declaration(),
      customsWindow: { phaseName: 'En subasta', allowed: false },
    })
    expect(button('Editar datos')).toBeDefined()
    expect(button('Sacar de la declaración')).toBeUndefined()
    expect(text()).toContain(customsWindowHint('En subasta'))
  })

  it('con las dos trabas dice la de la fase (la que se arregla configurando) y no repite la otra', async () => {
    await render({
      declaration: declaration({ aforoChannel: 'red' }),
      customsWindow: { phaseName: 'En subasta', allowed: false },
    })
    expect(text()).toContain(customsWindowHint('En subasta'))
    expect(text()).not.toContain(CUSTOMS_AFORO_LOCK_HINT)
  })

  it('si no ve todos los vehículos de la DUI no ofrece editar (la base no tocaría ninguna fila) y lo dice', async () => {
    await render({ declaration: declaration({ canEdit: false }) })
    expect(button('Editar datos')).toBeUndefined()
    expect(button('Sacar de la declaración')).toBeDefined()
    expect(text()).toContain('vehículos que no están a tu alcance')
  })
})
