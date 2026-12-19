import { describe, expect, it } from 'vitest'

import {
  partLeadLinkProbe,
  sqlFunction,
  sqlTrigger,
} from '../../../../test/sql-parity/catalog'

/**
 * B4a de `docs/DECISIONES.md` › «Repuestos»: lo que dejó B3a. Un proyecto de
 * repuestos sólo vincula un lead que **quien escribe puede ver**, y la base no
 * confirma si el uuid existe. Cada caso sale de la sonda de comportamiento
 * (`test/sql-parity/part-lead-link-probe.ts`: un asesor con un rol aditivo que
 * lee y escribe repuestos, dentro de un `BEGIN … ROLLBACK`); la forma del
 * trigger y de la función se fija contra el catálogo.
 *
 * No necesita una base levantada: ver la cabecera de `test/sql-parity/catalog.ts`.
 */

const probe = partLeadLinkProbe()

const OK = { sqlstate: null, message: null }
const REJECTED = {
  sqlstate: '42501',
  message: 'No podés vincular ese lead: no existe o no tenés acceso a él.',
}

describe('la premisa de la sonda', () => {
  it('el asesor ve el lead que creó y no ve el del owner', () => {
    expect(probe.premise).toEqual({
      advisorSeesOwn: true,
      advisorSeesOwners: false,
    })
  })
})

describe('un proyecto sólo vincula un lead que quien escribe puede ver', () => {
  it('alta con un lead visible: pasa', () => {
    expect(probe.insertVisible).toEqual(OK)
  })

  it('alta con un lead que el asesor no ve (es del owner): se rechaza', () => {
    expect(probe.insertInvisible).toEqual(REJECTED)
  })

  it('un lead propio en el borrado suave tampoco se ve: se rechaza', () => {
    expect(probe.insertDeletedLead).toEqual(REJECTED)
  })

  it('cambiar el vínculo (UPDATE) a un lead invisible se rechaza; a uno visible, pasa', () => {
    expect(probe.updateToInvisible).toEqual(REJECTED)
    expect(probe.updateToVisible).toEqual(OK)
  })

  it('control positivo: el owner vincula cualquier lead', () => {
    expect(probe.ownerLinksAny).toEqual(OK)
  })
})

describe('la base no confirma si el uuid existe', () => {
  it('«no existe» y «existe pero no lo ves» dan el mismo SQLSTATE y el mismo mensaje', () => {
    expect(probe.insertNonexistent).toEqual(REJECTED)
    expect(probe.updateToNonexistent).toEqual(REJECTED)
    expect(probe.sameMessage).toBe(true)
  })

  it('el mensaje no es el de la FK ni nombra el uuid', () => {
    for (const r of [probe.insertInvisible, probe.insertNonexistent]) {
      expect(r.message).not.toMatch(
        /foreign key|violates|part_projects_lead_id_fkey|[0-9a-f]{8}-[0-9a-f]{4}/i,
      )
    }
  })
})

describe('el guardia no estorba lo que no cambia el vínculo', () => {
  it('editar otro campo de un proyecto vinculado a un lead que el asesor no ve NO se rechaza', () => {
    expect(probe.unrelatedUpdateKeeps).toEqual(OK)
  })

  it('quitar el vínculo siempre se puede', () => {
    expect(probe.unlink).toEqual(OK)
  })
})

describe('la forma del trigger y de la función', () => {
  it('BEFORE INSERT OR UPDATE de part_projects, sobre enforce_part_project_lead_visible', () => {
    const t = sqlTrigger('trg_part_projects_lead_visible')
    expect(t).toMatchObject({
      table: 'part_projects',
      timing: 'BEFORE',
      execFunction: 'enforce_part_project_lead_visible',
      enabled: true,
    })
    expect([...t.events].sort()).toEqual(['INSERT', 'UPDATE'])
    expect(probe.trigger.exists).toBe(true)
  })

  it('la función es SECURITY INVOKER (una DEFINER saltearía la RLS de leads) y fija el search_path', () => {
    const fn = sqlFunction('enforce_part_project_lead_visible')
    expect(fn.securityDefiner).toBe(false)
    expect(probe.trigger.securityDefiner).toBe(false)
    expect(fn.config).toContain('search_path=public')
  })

  it('consulta leads sin filtro propio: la visibilidad la decide la RLS de leads, no una copia', () => {
    const { src } = sqlFunction('enforce_part_project_lead_visible')
    expect(src).toMatch(/from public\.leads/)
    expect(src).not.toMatch(/deleted_at|created_by|can_access_lead|get_my_role/)
  })
})

describe('part_flow_counts (conteos por fase de la pestaña Repuestos de flujos)', () => {
  it('SECURITY DEFINER con search_path fijo; candados de sesión y luego una de las dos claves', () => {
    const { src, securityDefiner, config } = sqlFunction('part_flow_counts')
    expect(securityDefiner).toBe(true)
    expect(config).toContain('search_path=public')
    const session = src.indexOf('assert_authenticated')
    const blocked = src.indexOf('assert_not_blocked')
    const flows = src.indexOf("has_permission('flows.parts.write')")
    const read = src.indexOf("has_permission('parts.project.read')")
    expect(session).toBeGreaterThanOrEqual(0)
    expect(blocked).toBeGreaterThan(session)
    expect(flows).toBeGreaterThan(blocked)
    expect(read).toBeGreaterThan(blocked)
  })

  it('devuelve sólo agregados por fase: ningún id de repuesto ni dato de cliente', () => {
    const { src } = sqlFunction('part_flow_counts')
    expect(src).not.toMatch(/part_projects|client_|lead_|vin\b/)
    expect(src).not.toMatch(/select\s+i\.id\b/)
  })

  it('no nombra tablas de la papelera', () => {
    const { src } = sqlFunction('part_flow_counts')
    expect(src).not.toMatch(/vehicles|quotes/)
  })
})
