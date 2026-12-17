import { execFileSync } from 'node:child_process'

import { describe, expect, it } from 'vitest'

import { buildSnapshot } from './build-snapshot'
import { loadSnapshot, snapshotFreshnessProblem } from './catalog'
import { stackLocal } from '../../scripts/lib/stack-local.mjs'

/**
 * El guard del snapshot que leen los cuatro… cinco tests de `sql-parity`.
 *
 * Sin esto el mecanismo tendría el mismo agujero que tenía leer las migraciones
 * como texto: podría dejar de verificar sin que nadie se entere. Son dos capas,
 * en este orden a propósito:
 *
 *   1. **El digest** — siempre corre, en cualquier máquina, sin docker. Si las
 *      migraciones del disco no son las que se congelaron, esto falla en ROJO.
 *      O sea: no se puede cambiar el schema y dejar el snapshot atrás.
 *   2. **La base viva** — sólo cuando hay docker. Se regenera en memoria y se
 *      compara. Cubre el caso que el digest no puede ver: alguien tocó la base
 *      por fuera de una migración. Cuando no hay base, vitest lo marca
 *      SKIPPED y se ve en la salida; lo que nunca se skipea es la capa 1.
 */

const CONTAINER = process.env.DB_CONTAINER ?? stackLocal().contenedorDb

function dbReachable(): boolean {
  try {
    execFileSync(
      'docker',
      [
        'exec',
        '-i',
        CONTAINER,
        'psql',
        '-U',
        'postgres',
        '-d',
        'postgres',
        '-At',
        '-c',
        'select 1',
      ],
      { stdio: 'pipe', timeout: 15_000 },
    )
    return true
  } catch {
    return false
  }
}

describe('el snapshot del catálogo no puede quedar rancio', () => {
  it('está al día con supabase/migrations (corre siempre, con base o sin ella)', () => {
    expect(snapshotFreshnessProblem()).toBeNull()
  })

  it.skipIf(!dbReachable())(
    'es exactamente lo que dice la base local (sólo con docker levantado)',
    () => {
      // Si esto falla y el digest de arriba pasa, alguien cambió la base por
      // fuera de una migración: el snapshot y las migraciones concuerdan entre
      // sí y los dos mienten sobre lo que hay corriendo.
      expect(buildSnapshot()).toEqual(loadSnapshot())
    },
    // Regenerar corre las dos sondas de la papelera. La de hijos lee cada
    // hijo como cada usuario del seed, y para un asesor la permisiva de gastos
    // y documentos llama a can_access_vehicle_logistics() fila por fila: unos
    // 3,5 s solos, el doble con la suite entera en paralelo.
    60_000,
  )
})
