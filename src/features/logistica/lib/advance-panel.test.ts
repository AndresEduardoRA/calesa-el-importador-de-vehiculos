import { describe, expect, it } from 'vitest'
import type { VehicleState } from '@/types/database'
import {
  buildAdvancePlan,
  isAdvanceTargetReachable,
  type AdvanceDocument,
} from './advance-panel'
import { buildDecisionCard, type DecisionRequirementRow } from './decision-card'
import {
  approvedDocumentCounts,
  documentsByType,
  latestDocumentByType,
} from './document-progress'
import type { PhaseRequirement } from './vehicle-journey'

function state(id: string): VehicleState {
  return {
    id,
    name: id,
    description: null,
    color: '#111111',
    icon: null,
    is_initial: false,
    is_final: false,
    allowed_roles: [],
    sort_order: 30,
    created_by: 'u',
    updated_by: null,
    created_at: '2026-01-01T00:00:00Z',
    updated_at: '2026-01-01T00:00:00Z',
    is_active: true,
    is_logistics_phase: true,
    stale_after_days: null,
    is_public_listing: false,
    is_client_visible: false,
    client_label: null,
    client_description: null,
    counts_as_parts_arrival: false,
    allows_container_assignment: true,
    allows_customs_declaration: true,
  } as VehicleState
}

function row(
  id: string,
  name: string,
  blocking: boolean,
): DecisionRequirementRow<PhaseRequirement> {
  return {
    requirement: {
      documentTypeId: id,
      documentTypeName: name,
      isBlocking: true,
      minFiles: 1,
      maxFiles: 1,
    },
    blocking,
  }
}

function doc(status: string, notes: string | null = null): AdvanceDocument {
  return { status, notes, expires_on: null }
}

describe('buildAdvancePlan', () => {
  it('sin requisitos bloqueantes, deja confirmar', () => {
    const plan = buildAdvancePlan({
      rows: [],
      latestByType: new Map(),
      byType: new Map(),
    })
    expect(plan.steps).toEqual([])
    expect(plan.blockingCount).toBe(0)
    expect(plan.canConfirm).toBe(true)
  })

  it('copia el `blocking` de la tarjeta, no lo recalcula', () => {
    // La fila dice que NO frena aunque el vigente esté rechazado: quien manda
    // es `approvedTypeIds` (existe OTRO documento aprobado de ese tipo), igual
    // que en el RPC.
    const plan = buildAdvancePlan({
      rows: [row('dui', 'DUI', false)],
      latestByType: new Map([['dui', doc('rejected', 'ilegible')]]),
      byType: new Map(),
    })
    expect(plan.steps[0]?.blocking).toBe(false)
    expect(plan.steps[0]?.state).toBe('aprobado')
    expect(plan.canConfirm).toBe(true)
  })

  it('un documento recién subido queda en revisión y SIGUE frenando', () => {
    // El RPC exige `status = 'approved'`: subir no destraba, aprobar sí.
    const plan = buildAdvancePlan({
      rows: [row('mic', 'MIC/DTA', true)],
      latestByType: new Map([['mic', doc('uploaded')]]),
      byType: new Map(),
    })
    expect(plan.steps[0]?.state).toBe('en_revision')
    expect(plan.steps[0]?.blocking).toBe(true)
    expect(plan.blockingCount).toBe(1)
    expect(plan.canConfirm).toBe(false)
  })

  it('paso 4: un aprobado vencido es «vencido», no «aprobado» ni «falta», y no cuenta', () => {
    const vencido = {
      status: 'approved',
      notes: null,
      expires_on: '2026-10-01',
    }
    const plan = buildAdvancePlan({
      rows: [row('seguro', 'Seguro', true)],
      latestByType: new Map([['seguro', vencido]]),
      byType: new Map([['seguro', [vencido]]]),
      today: '2026-10-08',
    })
    expect(plan.steps[0]?.state).toBe('vencido')
    expect(plan.steps[0]?.approvedCount).toBe(0)
    expect(plan.canConfirm).toBe(false)
    // El mismo documento, vigente: cuenta.
    const vigente = { ...vencido, expires_on: '2026-10-08' }
    expect(
      buildAdvancePlan({
        rows: [row('seguro', 'Seguro', true)],
        latestByType: new Map([['seguro', vigente]]),
        byType: new Map([['seguro', [vigente]]]),
        today: '2026-10-08',
      }).steps[0]?.approvedCount,
    ).toBe(1)
  })

  it('distingue nunca subido de rechazado, y conserva el motivo', () => {
    const plan = buildAdvancePlan({
      rows: [row('mic', 'MIC/DTA', true), row('dui', 'DUI', true)],
      latestByType: new Map([['dui', doc('rejected', 'DUI ilegible')]]),
      byType: new Map(),
    })
    expect(plan.steps[0]?.state).toBe('falta')
    expect(plan.steps[0]?.document).toBeUndefined()
    expect(plan.steps[1]?.state).toBe('rechazado')
    expect(plan.steps[1]?.document?.notes).toBe('DUI ilegible')
    expect(plan.canConfirm).toBe(false)
  })

  it('con todo aprobado deja confirmar, y con uno solo pendiente no', () => {
    const rows = [row('mic', 'MIC/DTA', false), row('dui', 'DUI', false)]
    expect(
      buildAdvancePlan({
        rows,
        latestByType: new Map(),
        byType: new Map(),
      }).canConfirm,
    ).toBe(true)
    expect(
      buildAdvancePlan({
        rows: [...rows, row('ruat', 'RUAT', true)],
        latestByType: new Map(),
        byType: new Map(),
      }).canConfirm,
    ).toBe(false)
  })

  it('respeta el orden que trajo la tarjeta', () => {
    const plan = buildAdvancePlan({
      rows: [row('b', 'DUI', true), row('a', 'MIC/DTA', false)],
      latestByType: new Map(),
      byType: new Map(),
    })
    expect(plan.steps.map((s) => s.requirement.documentTypeId)).toEqual([
      'b',
      'a',
    ])
  })
})

describe('buildAdvancePlan — datos y esperas que faltan (otherMissing)', () => {
  it('sin ningún documento que frene pero con un dato o una espera, NO deja confirmar', () => {
    const plan = buildAdvancePlan({
      rows: [],
      latestByType: new Map<string, AdvanceDocument>(),
      byType: new Map(),
      otherMissing: ['Naviera'],
    })
    expect(plan.canConfirm).toBe(false)
    expect(plan.blockingCount).toBe(1)
    expect(plan.otherMissing).toEqual(['Naviera'])
    expect(plan.steps).toEqual([])
  })

  it('suma los documentos que frenan y lo que no es un documento', () => {
    const plan = buildAdvancePlan({
      rows: [row('mic', 'MIC/DTA', true), row('dui', 'DUI', false)],
      latestByType: new Map<string, AdvanceDocument>(),
      byType: new Map(),
      otherMissing: ['Naviera', 'Repuestos en «Instalado» (llegaron 2 de 3)'],
    })
    expect(plan.blockingCount).toBe(3)
    expect(plan.canConfirm).toBe(false)
  })

  it('sin otherMissing es exactamente lo de siempre', () => {
    const plan = buildAdvancePlan({
      rows: [row('mic', 'MIC/DTA', false)],
      latestByType: new Map<string, AdvanceDocument>(),
      byType: new Map(),
    })
    expect(plan.canConfirm).toBe(true)
    expect(plan.blockingCount).toBe(0)
    expect(plan.otherMissing).toEqual([])
  })
})

describe('isAdvanceTargetReachable', () => {
  const nacionalizacion = state('nacionalizacion')

  it('sin destino, no hay paso guiado', () => {
    expect(
      isAdvanceTargetReachable({ target: null, targets: [nacionalizacion] }),
    ).toBe(false)
  })

  it('alcanzable ≠ desbloqueado: el destino tiene que estar en `targets`', () => {
    // El riel y la tarjeta nombran la fase siguiente igual (son diagnóstico);
    // el botón, que es acción, no.
    expect(
      isAdvanceTargetReachable({
        target: nacionalizacion,
        targets: [state('otra')],
      }),
    ).toBe(false)
    expect(
      isAdvanceTargetReachable({ target: nacionalizacion, targets: [] }),
    ).toBe(false)
  })

  it('con el destino entre los targets, abre', () => {
    expect(
      isAdvanceTargetReachable({
        target: nacionalizacion,
        targets: [state('otra'), nacionalizacion],
      }),
    ).toBe(true)
  })
})

describe('buildAdvancePlan — requisito de varios archivos', () => {
  interface Doc extends AdvanceDocument {
    document_type_id: string
  }
  const fotos = (status: string, notes: string | null = null): Doc => ({
    document_type_id: 'fotos',
    status,
    notes,
    expires_on: null,
  })

  /** La tarjeta resuelve «frena/no frena» y el paso guiado la lee: así se
   *  arma en la pantalla (`created_at desc`, el más nuevo primero). */
  function planFor(
    requirement: { minFiles: number; maxFiles: number | null },
    documents: Doc[],
  ) {
    const card = buildDecisionCard({
      target: state('destino'),
      requirementsByDestination: [
        {
          documentTypeId: 'fotos',
          documentTypeName: 'Fotos',
          isBlocking: true,
          ...requirement,
        },
      ],
      approvedCounts: approvedDocumentCounts(documents),
    })
    return buildAdvancePlan({
      rows: card.rows,
      latestByType: latestDocumentByType(documents),
      byType: documentsByType(documents),
    })
  }

  it('sin tope con 3 aprobados no frena y los lista a los tres', () => {
    const plan = planFor({ minFiles: 1, maxFiles: null }, [
      fotos('approved'),
      fotos('approved'),
      fotos('approved'),
    ])
    const step = plan.steps[0]!
    expect(step.multi).toBe(true)
    expect(step.blocking).toBe(false)
    expect(step.state).toBe('aprobado')
    expect(step.approvedCount).toBe(3)
    expect(step.documents).toHaveLength(3)
    expect(plan.canConfirm).toBe(true)
  })

  it('mín 2 con 1 aprobado + 1 en revisión frena y sigue en revisión', () => {
    const plan = planFor({ minFiles: 2, maxFiles: 4 }, [
      fotos('uploaded'),
      fotos('approved'),
    ])
    const step = plan.steps[0]!
    expect(step.blocking).toBe(true)
    expect(step.state).toBe('en_revision')
    expect(step.approvedCount).toBe(1)
    expect(plan.canConfirm).toBe(false)
  })

  it('un rechazado más nuevo no tapa a otro que sigue esperando revisión', () => {
    const plan = planFor({ minFiles: 2, maxFiles: 4 }, [
      fotos('rejected', 'borrosa'),
      fotos('uploaded'),
      fotos('approved'),
    ])
    expect(plan.steps[0]?.state).toBe('en_revision')
  })

  it('uno rechazado entre varios aprobados: no frena y el rechazado queda en la lista', () => {
    const plan = planFor({ minFiles: 2, maxFiles: 4 }, [
      fotos('rejected', 'borrosa'),
      fotos('approved'),
      fotos('approved'),
    ])
    const step = plan.steps[0]!
    expect(step.blocking).toBe(false)
    expect(step.state).toBe('aprobado')
    expect(step.documents.map((d) => d.status)).toEqual([
      'rejected',
      'approved',
      'approved',
    ])
    expect(plan.canConfirm).toBe(true)
  })

  it('sin ninguno aprobado y sólo rechazados, hay que volver a subir', () => {
    const plan = planFor({ minFiles: 2, maxFiles: null }, [
      fotos('rejected', 'borrosa'),
    ])
    expect(plan.steps[0]?.state).toBe('rechazado')
    expect(plan.canConfirm).toBe(false)
  })

  it('pasarse del tope frena y lo dice como «excedido»', () => {
    const plan = planFor({ minFiles: 1, maxFiles: 2 }, [
      fotos('approved'),
      fotos('approved'),
      fotos('approved'),
    ])
    expect(plan.steps[0]?.state).toBe('excedido')
    expect(plan.steps[0]?.blocking).toBe(true)
    expect(plan.canConfirm).toBe(false)
  })

  it('«un archivo» (mín 1, máx 1) no es de varios', () => {
    const plan = planFor({ minFiles: 1, maxFiles: 1 }, [fotos('uploaded')])
    expect(plan.steps[0]?.multi).toBe(false)
    expect(plan.steps[0]?.state).toBe('en_revision')
  })
})
