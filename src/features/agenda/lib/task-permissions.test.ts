import { describe, expect, it } from 'vitest'
import { canManageTask, resolveTaskStatusActions } from './task-permissions'

describe('canManageTask', () => {
  it('el responsable puede gestionar su propia tarea', () => {
    expect(
      canManageTask({ id: 'u1' }, { assignee_id: 'u1', created_by: 'u2' }),
    ).toBe(true)
  })

  it('el creador puede gestionar una tarea que asignó a otra persona', () => {
    expect(
      canManageTask({ id: 'u1' }, { assignee_id: 'u2', created_by: 'u1' }),
    ).toBe(true)
  })

  it('alguien que no es responsable ni creador no puede gestionar la tarea', () => {
    expect(
      canManageTask({ id: 'u3' }, { assignee_id: 'u1', created_by: 'u2' }),
    ).toBe(false)
  })

  it('el creador que además es el responsable puede gestionar (caso trivial)', () => {
    expect(
      canManageTask({ id: 'u1' }, { assignee_id: 'u1', created_by: 'u1' }),
    ).toBe(true)
  })

  it('no hay rama admin/owner: alguien ajeno a la tarea no puede gestionarla sin importar su rol — a diferencia de canManageEvent, es deliberado (el título puede citar un mensaje directo de chat)', () => {
    expect(
      canManageTask({ id: 'admin-1' }, { assignee_id: 'u1', created_by: 'u2' }),
    ).toBe(false)
  })

  it('canAccessViaChat=true habilita a alguien que no es responsable ni creador — la tercera rama de "tasks: editar" (can_access_task)', () => {
    expect(
      canManageTask(
        { id: 'u3' },
        { assignee_id: 'u1', created_by: 'u2' },
        true,
      ),
    ).toBe(true)
  })

  it('canAccessViaChat=false (el default) no cambia ningún resultado ya cubierto arriba', () => {
    expect(
      canManageTask(
        { id: 'u3' },
        { assignee_id: 'u1', created_by: 'u2' },
        false,
      ),
    ).toBe(false)
    expect(
      canManageTask(
        { id: 'u1' },
        { assignee_id: 'u1', created_by: 'u2' },
        false,
      ),
    ).toBe(true)
  })
})

describe('resolveTaskStatusActions', () => {
  it('pending ofrece marcar hecha', () => {
    expect(resolveTaskStatusActions('pending')).toEqual({
      target: 'completed',
      label: 'Marcar hecha',
    })
  })

  it('completed ofrece reabrir', () => {
    expect(resolveTaskStatusActions('completed')).toEqual({
      target: 'pending',
      label: 'Reabrir tarea',
    })
  })

  it('cancelled también ofrece reabrir, nunca "marcar hecha" directo — completitud defensiva del enum, aunque hoy ningún flujo produce una tarea cancelada', () => {
    expect(resolveTaskStatusActions('cancelled')).toEqual({
      target: 'pending',
      label: 'Reabrir tarea',
    })
  })
})
