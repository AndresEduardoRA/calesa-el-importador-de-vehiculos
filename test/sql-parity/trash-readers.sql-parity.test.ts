import { describe, expect, it } from 'vitest'

import { trashProbe, trashReaders } from './catalog'
import { TRASH_READERS, type TrashReaderDecision } from './trash-readers'
import { VEHICLE_ORIGINS } from './trash-probe'

/**
 * Red 2 de la papelera (docs/papelera-vehiculos.md §1.6): toda función
 * `SECURITY DEFINER` que nombra una tabla de la papelera tiene una decisión
 * escrita en `trash-readers.ts`. Corren como `postgres`, así que la RLS de la
 * papelera no las toca: si no filtran ellas, nadie filtra.
 *
 * Es una red de PROCESO, no de corrección: obliga a decidir, y la decisión
 * queda a la vista. Ver la cabecera de `trash-readers.ts`.
 *
 * No necesita una base levantada: ver la cabecera de `catalog.ts`.
 */

const readers = trashReaders()
const definers = Object.entries(readers).filter(([, r]) => r.securityDefiner)
const decisions = Object.entries(TRASH_READERS)

/**
 * Las etapas de §11 ya cerradas. Una `'pendiente'` de una de éstas es deuda
 * que la etapa se olvidó de cerrar. Al terminar una etapa, se suma acá.
 */
const CLOSED_STAGES: readonly string[] = [
  '0',
  '1',
  '2',
  '3a',
  '3b',
  '4',
  '5',
  '6',
  '7',
]

function ofKind<K extends TrashReaderDecision['kind']>(
  kind: K,
): [string, Extract<TrashReaderDecision, { kind: K }>][] {
  return decisions.filter(
    (entry): entry is [string, Extract<TrashReaderDecision, { kind: K }>] =>
      entry[1].kind === kind,
  )
}

describe('Red 2 — funciones SECURITY DEFINER que leen la papelera', () => {
  it('la población no está vacía (el regex del snapshot sigue matcheando)', () => {
    expect(definers.length).toBeGreaterThan(0)
  })

  it('toda DEFINER que nombra una tabla de la papelera está clasificada', () => {
    const unclassified = definers
      .filter(([name]) => !(name in TRASH_READERS))
      .map(([name, r]) => `${name} (nombra ${r.tables.join(', ')})`)
    expect(
      unclassified,
      'Clasificalas en test/sql-parity/trash-readers.ts: corren como postgres y la RLS de la papelera no las toca. ¿Filtran, ven la papelera a propósito, o no leen filas?',
    ).toEqual([])
  })

  it('toda clasificación apunta a una DEFINER que existe y nombra la papelera', () => {
    const stale = decisions
      .filter(([name]) => readers[name]?.securityDefiner !== true)
      .map(([name]) =>
        readers[name] == null
          ? `${name}: ya no existe o ya no nombra ninguna tabla de la papelera`
          : `${name}: ya no es SECURITY DEFINER (la RLS la cubre)`,
      )
    expect(stale, 'Sacalas de test/sql-parity/trash-readers.ts').toEqual([])
  })

  it.each(decisions)(
    '%s: la decisión se tomó sobre las tablas que nombra hoy',
    (name, decision) => {
      // Si una función empieza a leer otra tabla de la papelera, su
      // clasificación se tomó sin esa tabla: hay que volver a decidir.
      expect(readers[name]?.tables).toEqual([...decision.tables].sort())
    },
  )
})

describe('Red 2 — lo que cada categoría promete', () => {
  it.each(ofKind('filtra'))(
    '%s (filtra): nombra deleted_at fuera de un comentario',
    (name) => {
      expect(readers[name]?.mentionsDeletedAt).toBe(true)
    },
  )

  it.each(ofKind('filtra-via'))(
    '%s (filtra-via): nombra la vista en la que delega, y esa vista pasa la sonda de la Red 1',
    (name, decision) => {
      const view = decision.via.replace(/^web\./, '')
      expect(readers[name]?.webRelations).toContain(view)
      // Delegar sólo vale si la vista está probada por comportamiento: la
      // mostró antes y no después, para cada origen de vehículo.
      const probed = trashProbe().views[view]
      expect(probed).toBeDefined()
      for (const origin of VEHICLE_ORIGINS) {
        expect(probed?.origins[origin]).toEqual({ before: true, after: false })
      }
    },
  )

  it('ninguna pendiente es de una etapa ya cerrada', () => {
    // La 3b cerró las cinco que tenía (notificadores de cron, y las tres RPC
    // que escribían un hijo sin mirar al padre): la categoría quedó vacía.
    const overdue = ofKind('pendiente')
      .filter(([, d]) => CLOSED_STAGES.includes(d.etapa))
      .map(([name, d]) => `${name} (etapa ${d.etapa})`)
    expect(
      overdue,
      'Estas funciones eran deuda de una etapa que ya se cerró: que miren la papelera y pasen a «filtra», o que la etapa se reabra.',
    ).toEqual([])
  })

  it('toda decisión que no filtra lleva un porqué escrito', () => {
    const missing = decisions
      .filter(([, d]) => d.kind !== 'filtra' && d.why.trim().length < 20)
      .map(([name]) => name)
    expect(missing).toEqual([])
  })
})
