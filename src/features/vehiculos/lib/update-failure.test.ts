import { describe, expect, it } from 'vitest'
import {
  classifyUpdateError,
  diagnoseZeroRows,
  updateBlockFor,
  type UpdateActor,
} from './update-failure'

const ADVISOR: UpdateActor = { id: 'u-adv', role: 'advisor', isBlocked: false }
const ADMIN: UpdateActor = { id: 'u-adm', role: 'admin', isBlocked: false }
const OWNER: UpdateActor = { id: 'u-own', role: 'owner', isBlocked: false }

describe('updateBlockFor (espeja la policy "vehicles: editar")', () => {
  it('el asesor creador puede', () => {
    expect(updateBlockFor(ADVISOR, 'u-adv')).toBeUndefined()
  })

  it('el asesor que no lo creó no puede', () => {
    expect(updateBlockFor(ADVISOR, 'u-otro')).toBe('not_owner')
  })

  it('un vehículo sin creador tampoco lo edita un asesor', () => {
    expect(updateBlockFor(ADVISOR, null)).toBe('not_owner')
  })

  it('admin y owner editan el de cualquiera', () => {
    expect(updateBlockFor(ADMIN, 'u-otro')).toBeUndefined()
    expect(updateBlockFor(OWNER, 'u-otro')).toBeUndefined()
  })

  it('el bloqueo manda sobre el rol, también para el dueño', () => {
    expect(updateBlockFor({ ...ADVISOR, isBlocked: true }, 'u-adv')).toBe(
      'blocked',
    )
    expect(updateBlockFor({ ...OWNER, isBlocked: true }, 'u-otro')).toBe(
      'blocked',
    )
  })
})

describe('diagnoseZeroRows', () => {
  it('sin fila visible es la papelera (o purgado)', () => {
    expect(diagnoseZeroRows(ADVISOR, null)).toBe('trashed')
    expect(diagnoseZeroRows(null, null)).toBe('trashed')
  })

  it('un bloqueado no ve la fila (la base le cierra la lectura): es el bloqueo, no la papelera', () => {
    expect(diagnoseZeroRows({ ...ADVISOR, isBlocked: true }, null)).toBe(
      'blocked',
    )
    expect(diagnoseZeroRows({ ...OWNER, isBlocked: true }, null)).toBe(
      'blocked',
    )
  })

  it('con la fila visible: bloqueado, luego otro dueño', () => {
    expect(
      diagnoseZeroRows(
        { ...ADVISOR, isBlocked: true },
        { created_by: 'u-otro' },
      ),
    ).toBe('blocked')
    expect(diagnoseZeroRows(ADVISOR, { created_by: 'u-otro' })).toBe(
      'not_owner',
    )
  })

  it('si nada lo explica no inventa un motivo', () => {
    expect(diagnoseZeroRows(ADVISOR, { created_by: 'u-adv' })).toBe('unknown')
    expect(diagnoseZeroRows(ADMIN, { created_by: 'u-otro' })).toBe('unknown')
    expect(diagnoseZeroRows(null, { created_by: 'u-adv' })).toBe('unknown')
  })
})

describe('classifyUpdateError', () => {
  it('23505 es el índice único (plataforma, lote)', () => {
    expect(
      classifyUpdateError({
        code: '23505',
        message:
          'duplicate key value violates unique constraint "idx_vehicles_platform_lot_active"',
      }),
    ).toBe('duplicate_lot')
  })

  it('23514 del trigger H2 (el mensaje que arma _phase_keep_message)', () => {
    expect(
      classifyUpdateError({
        code: '23514',
        message:
          'El vehículo «Honda Civic» (lote 12345678) está en «Embarcado», que pide el dato VIN: no se puede dejar vacío mientras siga en esa fase. No se guardó el cambio. Cargá otro valor, o mové el vehículo de fase antes.',
      }),
    ).toBe('phase_keep')
  })

  it('23514 de un CHECK de tabla no es H2', () => {
    expect(
      classifyUpdateError({
        code: '23514',
        message:
          'new row for relation "vehicles" violates check constraint "vehicles_mileage_chk"',
      }),
    ).toBeNull()
  })

  it('cualquier otro error no se clasifica', () => {
    expect(
      classifyUpdateError({ code: '42501', message: 'permission denied' }),
    ).toBeNull()
    expect(classifyUpdateError({ message: 'boom' })).toBeNull()
  })
})
