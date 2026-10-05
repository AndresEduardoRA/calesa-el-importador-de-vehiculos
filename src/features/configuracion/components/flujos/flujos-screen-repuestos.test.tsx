// @vitest-environment jsdom
import { act } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { useRouter } from 'next/navigation'
import type { VehicleState } from '@/types/database'
import type { FlujosData } from '@/features/configuracion/queries/flujos'
import {
  partRequirementAsFlowRequirement,
  partStateAsFlowState,
  partTransitionAsFlowTransition,
  partDocumentTypeAsDocumentType,
} from '@/features/configuracion/lib/part-flow-data'
import { PART_FLOW_FIELDS } from '@/features/configuracion/lib/flow-fields'
import { FlujosScreen, type FlujosActions } from './flujos-screen'

/**
 * La pestaña **Repuestos** de `FlujosScreen` (B2b de
 * docs/repuestos-y-flujos.md §1.3, §4.3): qué secciones del inspector existen,
 * cuáles no, el diálogo de borrar con lo que se va en cascada, y la regla de
 * roles sólo por fase. Los tests de la pestaña de vehículos
 * (`flujos-screen.test.tsx`, `flow-inspector.test.tsx`) no cambian.
 */

vi.mock('next/navigation', () => ({ useRouter: vi.fn() }))

const NOW = '2026-10-02T00:00:00Z'

function part(id: string, over: Record<string, unknown> = {}): VehicleState {
  return partStateAsFlowState({
    id,
    name: id,
    description: null,
    color: '#336699',
    icon: null,
    is_initial: false,
    is_final: false,
    is_active: true,
    sort_order: 10,
    created_by: null,
    created_at: NOW,
    updated_at: NOW,
    updated_by: null,
    allows_container_assignment: true,
    ...over,
  })
}

function role(id: string, name: string, isSystem = false, isDominated = true) {
  return { id, key: id, name, isSystem, isDominated, missingPermissions: [] }
}

function makeData(): FlujosData {
  return {
    states: [
      part('Alfa', { sort_order: 10, is_initial: true }),
      part('Beta', { sort_order: 20 }),
      part('Gamma', { sort_order: 30, is_final: true }),
    ],
    transitions: [
      { id: 't1', from_state_id: 'Alfa', to_state_id: 'Beta' },
      { id: 't2', from_state_id: 'Beta', to_state_id: 'Gamma' },
    ].map((t) =>
      partTransitionAsFlowTransition({
        ...t,
        created_by: null,
        created_at: NOW,
      }),
    ),
    requirements: [
      partRequirementAsFlowRequirement({
        id: 'r1',
        state_id: 'Beta',
        kind: 'document',
        document_type_id: 'd1',
        field_key: null,
        min_files: 1,
        max_files: null,
        allowed_mime_types: null,
        is_blocking: false,
        notes: null,
        created_by: null,
        created_at: NOW,
        wait_vehicle_state_id: null,
        wait_china_state_id: null,
      }),
    ],
    documentTypes: [
      partDocumentTypeAsDocumentType({
        id: 'd1',
        name: 'Factura de compra',
        description: null,
        is_active: true,
        sort_order: 1,
        created_by: null,
        created_at: NOW,
        updated_at: NOW,
        updated_by: null,
      }),
      partDocumentTypeAsDocumentType({
        id: 'd2',
        name: 'Guía aérea',
        description: null,
        is_active: true,
        sort_order: 2,
        created_by: null,
        created_at: NOW,
        updated_at: NOW,
        updated_by: null,
      }),
    ],
    vehicleCounts: {},
    historyCounts: {},
    autoAssignCounts: {},
    documentUsageCounts: {},
    documentReferenceCounts: {},
    connections: { otherKind: 'usa', otherStates: [], incomingWaits: [] },
    durations: [],
    staleDefaultDays: 0,
    roleGrants: {
      roles: [
        role('r-adv', 'Asesor', true),
        role('r-enc', 'Encargado de repuestos'),
        role('r-aud', 'Auditor'),
      ],
      byState: {},
      byTransition: {},
      // Una persona con la clave de mover, que tiene Asesor + Encargado.
      advanceHolders: [['r-adv', 'r-enc']],
    },
  }
}

const ok = () => Promise.resolve({ ok: true as const })

function makeActions(over: Partial<FlujosActions> = {}): FlujosActions {
  return {
    onCreate: ok,
    onUpdate: ok,
    onAddTransition: ok,
    onRemoveTransition: ok,
    onSetStateRoleRule: ok,
    onDelete: ok,
    onAddRequirement: ok,
    onSetRequirementBlocking: ok,
    onSetRequirementShape: ok,
    onRemoveRequirement: ok,
    onReorder: ok,
    ...over,
  }
}

describe('FlujosScreen — pestaña Repuestos', () => {
  let container: HTMLDivElement
  let root: Root

  beforeEach(() => {
    container = document.createElement('div')
    document.body.appendChild(container)
    root = createRoot(container)
    vi.mocked(useRouter).mockReturnValue({
      refresh: vi.fn(),
      push: vi.fn(),
      replace: vi.fn(),
    } as unknown as ReturnType<typeof useRouter>)
  })

  afterEach(() => {
    act(() => root.unmount())
    container.remove()
    document.body.innerHTML = ''
    vi.clearAllMocks()
  })

  async function render(
    actions: FlujosActions,
    props: { canWrite?: boolean; documentCatalogHref?: string | null } = {},
  ) {
    await act(async () => {
      root.render(
        <FlujosScreen
          kind="parts"
          data={makeData()}
          audit={[]}
          canWrite={props.canWrite ?? true}
          canWriteCatalog={false}
          showUsa={false}
          documentCatalogHref={props.documentCatalogHref ?? null}
          actions={actions}
        />,
      )
      await Promise.resolve()
    })
  }

  async function select(name: string) {
    const node = Array.from(container.querySelectorAll('button')).find((b) =>
      b.textContent?.includes(name),
    )
    await act(async () => {
      node!.click()
      await Promise.resolve()
    })
  }

  function button(text: string): HTMLButtonElement {
    const found = Array.from(document.body.querySelectorAll('button')).find(
      (b) => b.textContent?.trim() === text,
    )
    if (!found) {
      throw new Error(`No hay botón «${text}»`)
    }
    return found
  }

  it('el inspector no tiene logística, demora, vitrina, portal ni «cuenta como llegada»', async () => {
    await render(makeActions())
    await select('Beta')
    const text = container.textContent ?? ''

    for (const absent of [
      'Participación en logística',
      'Es fase de logística',
      'Alerta por demora',
      'Vitrina del sitio público',
      'Fase vitrina',
      'Portal del cliente',
      'Visible para el cliente',
      /llegada/i,
    ]) {
      if (typeof absent === 'string') {
        expect(text, absent).not.toContain(absent)
      } else {
        expect(text).not.toMatch(absent)
      }
    }
    // Y lo que sí es de repuestos está.
    expect(text).toContain('Qué pide para entrar')
    expect(text).toContain('Quién puede mover un repuesto hasta acá')
    expect(text).toContain('De dónde llega y hacia dónde va')
  })

  it('«Revisar» no incluye el chequeo de umbral, y todo se nombra en repuestos', async () => {
    await render(makeActions())
    const text = container.textContent ?? ''
    expect(text).not.toContain('umbral')
    expect(text).not.toMatch(/vehículo/i)
    expect(text).toContain('repuesto')
  })

  it('«Qué pide para entrar» ofrece documento y dato (el catálogo item.* de repuestos), y no «Renombrar»', async () => {
    const onAddRequirement = vi.fn(ok)
    await render(makeActions({ onAddRequirement }))
    await select('Alfa')

    await act(async () => {
      button('Agregar').click()
      await Promise.resolve()
    })
    // Desde B3b el catálogo de datos de repuestos no está vacío: se elige
    // entre Documento y Dato, como en vehículos.
    const kindRadios = Array.from(
      container.querySelectorAll(
        '[aria-label="Tipo de requisito"] [role="radio"]',
      ),
    )
    expect(kindRadios.map((r) => r.textContent)).toEqual(['Documento', 'Dato'])
    const picker = container.querySelector<HTMLSelectElement>(
      '[aria-label="Tipo de documento"]',
    )
    expect(picker).not.toBeNull()
    expect(Array.from(picker!.options).map((o) => o.textContent)).toEqual([
      'Factura de compra',
      'Guía aérea',
    ])

    // Agregar manda un requisito de documento.
    await act(async () => {
      Array.from(container.querySelectorAll('button'))
        .filter((b) => b.textContent?.includes('Agregar'))
        .at(-1)!
        .click()
      await Promise.resolve()
    })
    expect(onAddRequirement).toHaveBeenCalledWith(
      'Alfa',
      expect.objectContaining({
        kind: 'document',
        documentTypeId: 'd1',
      }),
    )

    // «Dato» ofrece exactamente las claves del catálogo de repuestos, con sus
    // etiquetas, y agregar manda un requisito de dato.
    await act(async () => {
      button('Agregar').click()
      await Promise.resolve()
    })
    await act(async () => {
      Array.from(
        container.querySelectorAll<HTMLElement>(
          '[aria-label="Tipo de requisito"] [role="radio"]',
        ),
      )
        .find((r) => r.textContent === 'Dato')!
        .click()
      await Promise.resolve()
    })
    const fieldPicker = container.querySelector<HTMLSelectElement>(
      '[aria-label="Dato"]',
    )
    expect(fieldPicker).not.toBeNull()
    expect(Array.from(fieldPicker!.options).map((o) => o.textContent)).toEqual(
      PART_FLOW_FIELDS.map((f) => f.label),
    )
    await act(async () => {
      Array.from(container.querySelectorAll('button'))
        .filter((b) => b.textContent?.includes('Agregar'))
        .at(-1)!
        .click()
      await Promise.resolve()
    })
    expect(onAddRequirement).toHaveBeenLastCalledWith('Alfa', {
      kind: 'field',
      fieldKey: 'item.supplier',
    })

    // La fase que ya pide un documento no ofrece renombrar el tipo: el
    // catálogo de repuestos se edita en /repuestos/catalogos.
    await select('Beta')
    expect(
      Array.from(container.querySelectorAll('button')).some((b) =>
        b.textContent?.includes('Renombrar'),
      ),
    ).toBe(false)
    expect(container.textContent).toContain('Aparece como documento esperado')
  })

  it('borrar una fase cuenta ANTES cuántas transiciones y requisitos se van, y recién al confirmar llama a onDelete', async () => {
    const onDelete = vi.fn(ok)
    await render(makeActions({ onDelete }))
    await select('Beta')

    // El inspector ya lo anticipa.
    expect(container.textContent).toContain(
      'Al borrarla se van también 2 transiciones y 1 requisito',
    )

    await act(async () => {
      button('Borrar fase').click()
      await Promise.resolve()
    })
    expect(document.body.textContent).toContain(
      'Con ella se van 2 transiciones y 1 requisito.',
    )
    expect(onDelete).not.toHaveBeenCalled()

    // Cancelar no escribe.
    await act(async () => {
      button('Cancelar').click()
      await Promise.resolve()
    })
    expect(onDelete).not.toHaveBeenCalled()

    await act(async () => {
      button('Borrar fase').click()
      await Promise.resolve()
    })
    await act(async () => {
      button('Borrar').click()
      await Promise.resolve()
      await Promise.resolve()
    })
    expect(onDelete).toHaveBeenCalledWith('Beta')
  })

  it('la fase inicial no se borra y no se ofrece borrarla', async () => {
    await render(makeActions())
    await select('Alfa')
    expect(container.textContent).toContain(
      'Es la fase inicial: todo repuesto nuevo entra por acá.',
    )
    expect(
      Array.from(container.querySelectorAll('button')).some(
        (b) => b.textContent?.trim() === 'Borrar fase',
      ),
    ).toBe(false)
  })

  describe('roles: sólo por fase, sin exención', () => {
    it('no hay lista por transición ni casilla de asesor ni «dueño y admin siempre pueden»', async () => {
      await render(makeActions())
      await select('Beta')
      const text = container.textContent ?? ''

      expect(text).not.toContain('Transiciones de entrada')
      expect(text).not.toContain('Usar la regla de la fase')
      expect(text).not.toContain('Dueño y admin siempre pueden')
      expect(text).toContain('no hay excepción por rol')

      await act(async () => {
        button('Editar').click()
        await Promise.resolve()
      })
      const labels = Array.from(
        container.querySelectorAll<HTMLInputElement>('input[type="checkbox"]'),
      ).map((el) => el.closest('label')?.textContent ?? '')
      expect(labels.some((t) => t.includes('Los asesores pueden'))).toBe(false)
      // Cualquier rol se ofrece, también los de sistema.
      expect(labels.some((t) => t.includes('Asesor'))).toBe(true)
      expect(labels.some((t) => t.includes('Encargado de repuestos'))).toBe(
        true,
      )
    })

    it('restringir la fase a un rol que nadie con la clave tiene avisa «nadie puede mover hasta acá» y pide confirmar', async () => {
      const onSetStateRoleRule = vi.fn(ok)
      await render(makeActions({ onSetStateRoleRule }))
      await select('Beta')
      await act(async () => {
        button('Editar').click()
        await Promise.resolve()
      })
      const auditor = Array.from(
        container.querySelectorAll<HTMLInputElement>('input[type="checkbox"]'),
      ).find((el) => el.closest('label')?.textContent?.includes('Auditor'))!
      await act(async () => {
        auditor.click()
        await Promise.resolve()
      })
      expect(container.textContent).toContain(
        'Nadie puede mover repuestos hasta «Beta»',
      )

      await act(async () => {
        button('Guardar regla de la fase').click()
        await Promise.resolve()
      })
      // El último freno: un diálogo, y todavía no se escribió nada.
      expect(document.body.textContent).toContain('Nadie puede mover hasta acá')
      expect(onSetStateRoleRule).not.toHaveBeenCalled()

      await act(async () => {
        button('Guardar igual').click()
        await Promise.resolve()
        await Promise.resolve()
      })
      expect(onSetStateRoleRule).toHaveBeenCalledWith('Beta', {
        roleIds: ['r-aud'],
      })
    })

    it('un rol que alguien con la clave tiene se guarda sin aviso, y nunca manda el enum', async () => {
      const onSetStateRoleRule = vi.fn(ok)
      await render(makeActions({ onSetStateRoleRule }))
      await select('Beta')
      await act(async () => {
        button('Editar').click()
        await Promise.resolve()
      })
      const encargado = Array.from(
        container.querySelectorAll<HTMLInputElement>('input[type="checkbox"]'),
      ).find((el) =>
        el.closest('label')?.textContent?.includes('Encargado de repuestos'),
      )!
      await act(async () => {
        encargado.click()
        await Promise.resolve()
      })
      expect(container.textContent).not.toContain('Nadie puede mover')
      await act(async () => {
        button('Guardar regla de la fase').click()
        await Promise.resolve()
        await Promise.resolve()
      })
      expect(onSetStateRoleRule).toHaveBeenCalledWith('Beta', {
        roleIds: ['r-enc'],
      })
    })
  })

  it('en solo lectura no hay botones de edición y lo dice con la clave de repuestos', async () => {
    await render(makeActions(), { canWrite: false })
    await select('Beta')
    expect(container.textContent).toContain('Solo lectura')
    expect(container.textContent).toContain('configurar el flujo de repuestos')
    expect(
      Array.from(container.querySelectorAll('button')).some((b) =>
        ['Nueva fase', 'Editar', 'Borrar fase'].includes(
          b.textContent?.trim() ?? '',
        ),
      ),
    ).toBe(false)
  })

  it('«Catálogo de documentos» lleva a /repuestos/catalogos, y si no hay cómo llegar no se muestra', async () => {
    await render(makeActions(), { documentCatalogHref: '/repuestos/catalogos' })
    const link = Array.from(container.querySelectorAll('a')).find((a) =>
      a.textContent?.includes('Catálogo de documentos'),
    )
    expect(link?.getAttribute('href')).toBe('/repuestos/catalogos')
    // Y no abre el modal de vehículos.
    expect(document.body.textContent).not.toContain('Tipos de documento')

    act(() => root.unmount())
    root = createRoot(container)
    await render(makeActions(), { documentCatalogHref: null })
    expect(container.textContent).not.toContain('Catálogo de documentos')
  })
})
