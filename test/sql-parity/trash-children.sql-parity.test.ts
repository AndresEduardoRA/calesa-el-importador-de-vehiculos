import { describe, expect, it } from 'vitest'

import { trashChildrenProbe } from './catalog'
import { restrictiveTrashChildren } from './manifest'
import { TRASH_CHILD_WRITERS } from './trash-children-probe'

/**
 * Los hijos de la papelera (docs/papelera-vehiculos.md §2.2, etapa 3b), por
 * comportamiento: lo que midió `trash-children-probe.ts` dentro de un
 * `BEGIN … ROLLBACK`. Un hijo está en la papelera porque su padre lo está: lo
 * esconde una RESTRICTIVE con un EXISTS al padre. El texto de esas políticas
 * lo fija la Red 3 (`trash-policies.sql-parity.test.ts`); esto fija qué ve
 * cada usuario, y qué hacen con un hijo escondido el cron y las RPC que
 * escriben hijos.
 *
 * El orden es a propósito: primero el hijo de un padre VIVO, que es el 99 %
 * de las filas. Esconder de más es peor que esconder de menos: un pago que
 * desaparece de /finanzas sin que nadie haya borrado nada.
 *
 * No necesita una base levantada: ver la cabecera de `catalog.ts`.
 */

const probe = trashChildrenProbe()
const children = restrictiveTrashChildren()

describe('Hijos — un padre vivo se sigue viendo exactamente igual', () => {
  it.each(children)(
    '$table: el diferencial sobre toda la base no esconde ninguna fila de un padre vivo, para ningún usuario',
    ({ table }) => {
      const diff = probe.differential[table]
      expect(
        diff,
        `La sonda no midió ${table}: ¿está en TRASH_FOREIGN_KEYS como restrictiva?`,
      ).toBeDefined()
      expect(
        diff?.compared,
        `Ningún usuario vio una fila de ${table} ni sin las RESTRICTIVE: el diferencial no comparó nada. Ajustá el fixture en test/sql-parity/trash-children-probe.ts.`,
      ).toBe(true)
      expect(
        diff?.liveParentRowsHidden,
        `Las RESTRICTIVE de padre le esconden a algún usuario una fila de ${table} cuyo padre está VIVO: alguien dejó de ver algo que veía. ¿Cambió la lectura del padre (el EXISTS corre con su RLS)?`,
      ).toBe(false)
    },
  )

  it('el diferencial se hizo con cada rol del seed, no sólo con un admin', () => {
    expect(probe.rolesCompared).toEqual(
      expect.arrayContaining(['owner', 'admin', 'advisor']),
    )
  })

  it.each(children)(
    '$table: el fixture de un padre vivo se ve antes y después (control positivo incluido)',
    ({ table }) => {
      expect(probe.children[table]?.live).toEqual({ before: true, after: true })
    },
  )
})

describe('Hijos — un padre en la papelera se lleva a sus hijos', () => {
  it.each(children)(
    '$table: el fixture se ve antes de la papelera y no después',
    ({ table }) => {
      const cell = probe.children[table]?.trashed
      expect(
        cell?.before,
        `El fixture de ${table} no se vio ANTES de mandar su padre a la papelera: el «después: ausente» no prueba nada. Ajustá el fixture en test/sql-parity/trash-children-probe.ts (le falta algo que su lectura exige). No saques el hijo de la sonda.`,
      ).toBe(true)
      expect(cell?.after).toBe(false)
    },
  )

  it.each(children)(
    '$table: el diferencial vio esconderse las filas del padre en la papelera (control positivo)',
    ({ table }) => {
      expect(probe.differential[table]?.trashedParentRowsHidden).toBe(true)
    },
  )
})

describe('Hijos — los notificadores de cron, sin usuario', () => {
  it.each([
    ['notify_customs_tax_due', 'customsTaxDue'],
    ['notify_shipment_eta_due', 'shipmentEtaDue'],
  ] as const)('%s corrió sin auth.uid(), como desde pg_cron', (_fn, key) => {
    expect(probe.cron[key].withoutUser).toBe(true)
  })

  it.each([
    ['notify_customs_tax_due', 'customsTaxDue'],
    ['notify_shipment_eta_due', 'shipmentEtaDue'],
  ] as const)(
    '%s: antes de la papelera cuenta los dos vehículos y notifica al solitario (control positivo)',
    (_fn, key) => {
      expect(probe.cron[key].before).toEqual({
        mixedCount: 2,
        onlyTrashedNotified: true,
      })
    },
  )

  it.each([
    ['notify_customs_tax_due', 'customsTaxDue'],
    ['notify_shipment_eta_due', 'shipmentEtaDue'],
  ] as const)(
    '%s: después cuenta sólo el vivo, y no notifica lo que sólo ampara vehículos de la papelera',
    (_fn, key) => {
      expect(probe.cron[key].after).toEqual({
        mixedCount: 1,
        onlyTrashedNotified: false,
      })
    },
  )
})

describe('Hijos — las RPC que escriben un hijo miran al padre', () => {
  it.each(TRASH_CHILD_WRITERS)(
    '%s: sobre el hijo de un vehículo vivo, anda (control positivo)',
    (fn) => {
      expect(probe.writers[fn].live).toBe('ok')
    },
  )

  it.each(TRASH_CHILD_WRITERS)(
    '%s: sobre el hijo de un vehículo en la papelera, rechaza con un mensaje que lo dice',
    (fn) => {
      // No un update silencioso a la fila escondida: siendo DEFINER, la RLS
      // no la frena, y restaurar devolvería algo que nadie vio cambiar.
      expect(probe.writers[fn].trashed).not.toBe('ok')
      expect(probe.writers[fn].trashed).toMatch(/papelera/)
    },
  )
})
