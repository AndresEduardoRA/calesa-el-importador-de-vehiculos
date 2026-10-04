import { describe, expect, it } from 'vitest'
import { visibleNav } from './nav'

/**
 * El ítem «China» de la nav principal (docs/flujos-por-origen.md §2.7) va por CLAVE, no por rol:
 * `china.unit.read`. Con la perspectiva en «asesor» `my_effective_permissions()` ya no trae la
 * clave, así que el ítem desaparece sin lógica propia.
 */
describe('nav principal: China', () => {
  const hrefs = (role: string, permissions: string[]) =>
    visibleNav(role, permissions).flatMap((s) => s.items.map((i) => i.href))

  it('lo ve quien tiene china.unit.read, sea cual sea su rol base', () => {
    expect(hrefs('owner', ['china.unit.read'])).toContain('/china')
    expect(hrefs('advisor', ['china.unit.read'])).toContain('/china')
  })

  it('no lo ve quien no la tiene, ni siquiera siendo dueño (perspectiva de asesor)', () => {
    expect(hrefs('owner', [])).not.toContain('/china')
    expect(hrefs('advisor', [])).not.toContain('/china')
  })

  it('tener sólo la clave de escribir o la de mover no alcanza para entrar a la sección', () => {
    expect(
      hrefs('advisor', ['china.unit.write', 'china.unit.advance']),
    ).not.toContain('/china')
  })
})
