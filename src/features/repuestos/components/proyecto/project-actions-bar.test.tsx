// @vitest-environment jsdom
import { act } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { WaitLiftLine } from '../../lib/wait-lift'

const mocks = vi.hoisted(() => ({
  previewPartWaitLift: vi.fn(),
  setPartProjectClosed: vi.fn(),
  refreshPartProjectVehicle: vi.fn(),
  refresh: vi.fn(),
  toast: { success: vi.fn(), error: vi.fn() },
}))

vi.mock('next/navigation', () => ({
  useRouter: () => ({ refresh: mocks.refresh, push: vi.fn() }),
}))
vi.mock('sonner', () => ({ toast: mocks.toast }))
vi.mock('../../actions/wait-lift-actions', () => ({
  previewPartWaitLift: (...args: unknown[]) =>
    mocks.previewPartWaitLift(...args),
}))
vi.mock('../../actions/project-detail-actions', () => ({
  setPartProjectClosed: (...args: unknown[]) =>
    mocks.setPartProjectClosed(...args),
  refreshPartProjectVehicle: (...args: unknown[]) =>
    mocks.refreshPartProjectVehicle(...args),
}))

import { ProjectActionsBar } from './project-actions-bar'

/**
 * H10: «Cerrar proyecto» pregunta a quién destraba ANTES de confirmar. Con líneas, el mismo diálogo las
 * lista; sin líneas es el de siempre; con error no cierra; reabrir no pregunta nada.
 */

const CLOSE_TEXT =
  'Cerrar el proyecto lo archiva: deja de verse en la hoja de pedidos (vuelve con «Incluir cerrados») y se puede reabrir cuando haga falta.'

const LINE: WaitLiftLine = {
  entityKind: 'vehicle',
  entityId: 'v1',
  entityLabel: 'Hilux · 12345',
  stateName: 'Embarcado',
  waitStateName: 'Instalado',
  total: 2,
  arrived: 0,
  pending: 2,
  label: 'x',
}
const CHINA_LINE: WaitLiftLine = {
  ...LINE,
  entityKind: 'china_unit',
  entityId: 'u1',
  entityLabel: 'Hiace (Ana Pérez)',
  stateName: 'Entregado',
  waitStateName: 'Recibido',
  total: 3,
  arrived: 1,
  pending: 2,
}

describe('ProjectActionsBar: cerrar y reabrir (H10)', () => {
  let host: HTMLDivElement
  let root: Root

  beforeEach(() => {
    ;(
      globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }
    ).IS_REACT_ACT_ENVIRONMENT = true
    for (const fn of [
      mocks.previewPartWaitLift,
      mocks.setPartProjectClosed,
      mocks.refreshPartProjectVehicle,
      mocks.refresh,
      mocks.toast.success,
      mocks.toast.error,
    ]) {
      fn.mockReset()
    }
    mocks.setPartProjectClosed.mockResolvedValue({ ok: true })
    host = document.createElement('div')
    document.body.appendChild(host)
    root = createRoot(host)
  })
  afterEach(() => {
    act(() => root.unmount())
    host.remove()
    document.body.innerHTML = ''
  })

  function render(closed = false) {
    act(() => {
      root.render(
        <ProjectActionsBar
          projectId="p1"
          closed={closed}
          hasLinkedVehicle={false}
          vehicleReadable
        />,
      )
    })
  }

  const button = (name: string) =>
    Array.from(document.body.querySelectorAll('button')).find(
      (b) => b.textContent?.trim() === name,
    )

  async function click(name: string) {
    const b = button(name)
    if (!b) {
      throw new Error(`No hay botón «${name}»`)
    }
    await act(async () => {
      b.click()
    })
  }

  const details = () =>
    Array.from(
      document.body.querySelectorAll('[data-testid="confirm-detail"]'),
    ).map((li) => li.textContent)
  // El diálogo es un portal en <body>, aparte del host donde se monta la barra.
  const dialogText = () =>
    Array.from(document.body.children)
      .filter((c) => c !== host)
      .map((c) => c.textContent)
      .join(' ')

  it('con líneas: lista a quién destraba en el mismo diálogo, con el aviso al final del mensaje', async () => {
    mocks.previewPartWaitLift.mockResolvedValue({ lines: [LINE, CHINA_LINE] })
    render()
    await click('Cerrar proyecto')

    expect(mocks.previewPartWaitLift).toHaveBeenCalledWith({ projectId: 'p1' })
    expect(details()).toEqual([
      'Destraba al vehículo Hilux · 12345, que espera «Instalado» para pasar a «Embarcado»: llegaron 0 de 2.',
      'Destraba a la unidad Hiace (Ana Pérez), que espera «Recibido» para pasar a «Entregado»: llegaron 1 de 3.',
    ])
    const text = dialogText()
    expect(text).toContain('Cerrar proyecto')
    expect(text).toContain(CLOSE_TEXT)
    expect(text).toContain(
      'Esto destraba a los que están en la lista: sus esperas dejan de frenar, y el vehículo o la unidad queda registrado en la bitácora.',
    )
    // Todavía no se cerró: falta confirmar.
    expect(mocks.setPartProjectClosed).not.toHaveBeenCalled()

    await click('Sí, cerrar')
    expect(mocks.setPartProjectClosed).toHaveBeenCalledWith({
      projectId: 'p1',
      closed: true,
    })
    expect(mocks.toast.success).toHaveBeenCalledWith('Proyecto cerrado.')
  })

  it('con líneas, cancelar no cierra', async () => {
    mocks.previewPartWaitLift.mockResolvedValue({ lines: [LINE] })
    render()
    await click('Cerrar proyecto')
    await click('Cancelar')
    expect(mocks.setPartProjectClosed).not.toHaveBeenCalled()
    expect(details()).toEqual([])
  })

  it('sin líneas: el diálogo es EXACTAMENTE el de hoy (mismo texto, sin lista)', async () => {
    mocks.previewPartWaitLift.mockResolvedValue({ lines: [] })
    render()
    await click('Cerrar proyecto')

    expect(document.body.querySelector('[data-testid="confirm-details"]')).toBe(
      null,
    )
    const message = Array.from(document.body.querySelectorAll('p')).find((p) =>
      p.textContent?.startsWith('Cerrar el proyecto lo archiva'),
    )
    expect(message?.textContent).toBe(CLOSE_TEXT)
    expect(button('Sí, cerrar')).toBeTruthy()
    expect(dialogText()).not.toContain('destraba')

    await click('Sí, cerrar')
    expect(mocks.setPartProjectClosed).toHaveBeenCalledWith({
      projectId: 'p1',
      closed: true,
    })
  })

  it('si la consulta da error: avisa y NO sigue (ni diálogo ni cierre)', async () => {
    mocks.previewPartWaitLift.mockResolvedValue({
      error: 'No tenés permiso para ver los proyectos de repuestos.',
    })
    render()
    await click('Cerrar proyecto')

    expect(mocks.toast.error).toHaveBeenCalledWith(
      'No tenés permiso para ver los proyectos de repuestos.',
    )
    expect(button('Sí, cerrar')).toBeUndefined()
    expect(mocks.setPartProjectClosed).not.toHaveBeenCalled()
    // Y el botón vuelve a quedar usable.
    expect(button('Cerrar proyecto')?.disabled).toBe(false)
  })

  it('si la consulta se cae (red): avisa, no sigue y el botón vuelve a quedar usable', async () => {
    mocks.previewPartWaitLift.mockRejectedValue(new Error('fetch failed'))
    render()
    await click('Cerrar proyecto')

    expect(mocks.toast.error).toHaveBeenCalledTimes(1)
    expect(mocks.setPartProjectClosed).not.toHaveBeenCalled()
    expect(button('Cerrar proyecto')?.disabled).toBe(false)
  })

  it('reabrir no consulta ni confirma: reabre directo', async () => {
    render(true)
    await click('Reabrir proyecto')

    expect(mocks.previewPartWaitLift).not.toHaveBeenCalled()
    expect(mocks.setPartProjectClosed).toHaveBeenCalledWith({
      projectId: 'p1',
      closed: false,
    })
    expect(mocks.toast.success).toHaveBeenCalledWith('Proyecto reabierto.')
  })
})
