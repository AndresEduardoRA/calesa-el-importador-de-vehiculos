import { describe, expect, it } from 'vitest'

import { bloqueoSesionesProbe } from './catalog'
import { BLOQUEO_SESIONES_CASES } from './bloqueo-sesiones-probe'

/**
 * Un bloqueo NUNCA falla por el cierre de sesiones (docs/DECISIONES.md, 2026-11-05). `set_user_blocked(id, true)` aplica el
 * bloqueo siempre; el borrado de `auth.sessions` va en su propio bloque con EXCEPTION, y si falla (por permisos o por otro error
 * del esquema `auth`) devuelve `false` en vez de abortar. La sonda (`bloqueo-sesiones-probe.ts`) simula la falta de permiso con
 * `REVOKE DELETE ON auth.sessions FROM postgres` dentro de un `BEGIN … ROLLBACK`, y otro error con un FK RESTRICT.
 *
 * El camino que queda cuando la base informa `false` es la pantalla de Equipo: GoTrue no tiene un endpoint admin que cierre las
 * sesiones de un usuario por id sin banearlo (ver la entrada de DECISIONES), así que el aviso queda visible para el dueño.
 *
 * No necesita una base levantada: lee el catálogo congelado.
 */

const { cells } = bloqueoSesionesProbe()
const cell = (c: string, d: string): string | undefined => cells[`${c}/${d}`]

describe('la sonda recorre los cinco casos', () => {
  it('cada caso tiene sus seis datos', () => {
    expect(Object.keys(cells)).toHaveLength(BLOQUEO_SESIONES_CASES.length * 6)
  })
})

describe('bloquear con permiso', () => {
  it('bloquea, cierra las dos sesiones del blanco con sus refresh tokens, no toca al testigo y lo dice (true)', () => {
    expect(cell('normal', 'devuelve')).toBe('true')
    expect(cell('normal', 'bloqueado')).toBe('true')
    expect(cell('normal', 'sesionesDelBlanco')).toBe('0')
    expect(cell('normal', 'refreshTokensDelBlanco')).toBe('0')
    expect(cell('normal', 'sesionesDelTestigo')).toBe('1')
    expect(cell('normal', 'auditoria')).toBe('true')
  })
})

describe.each(['sinPermiso', 'otroError'] as const)(
  'bloquear cuando el cierre de sesiones falla: %s',
  (c) => {
    it('el usuario queda BLOQUEADO igual, la función no levanta, devuelve false y la auditoría lo deja anotado', () => {
      expect(cell(c, 'devuelve'), 'no debe levantar').toBe('false')
      expect(cell(c, 'bloqueado')).toBe('true')
      expect(cell(c, 'auditoria')).toBe('false')
    })

    it('no cerró las sesiones (siguen las dos del blanco) y no tocó al testigo', () => {
      expect(cell(c, 'sesionesDelBlanco')).toBe('2')
      expect(cell(c, 'refreshTokensDelBlanco')).toBe('2')
      expect(cell(c, 'sesionesDelTestigo')).toBe('1')
    })
  },
)

describe.each(['desbloquearNormal', 'desbloquearSinPermiso'] as const)(
  'desbloquear: %s',
  (c) => {
    it('desbloquea, devuelve true (no queda nada pendiente), no intenta borrar y no toca sesiones', () => {
      expect(cell(c, 'devuelve')).toBe('true')
      expect(cell(c, 'bloqueado')).toBe('false')
      expect(cell(c, 'sesionesDelBlanco')).toBe('2')
      expect(cell(c, 'refreshTokensDelBlanco')).toBe('2')
      expect(cell(c, 'sesionesDelTestigo')).toBe('1')
    })
  },
)
