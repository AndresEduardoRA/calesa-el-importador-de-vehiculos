import { readFileSync } from 'node:fs'
import path from 'node:path'
import { describe, expect, it } from 'vitest'

import {
  columnUpdateGrants,
  partStockProbe,
  sqlCheckConstraint,
  sqlFunction,
  sqlPolicy,
  sqlTrigger,
} from '../../../../test/sql-parity/catalog'

/**
 * B8 de `docs/repuestos-y-flujos.md` §6.2, §10.2, §12 y la decisión #6 de §14:
 * el stock de repuestos (sobrantes), sus dos salidas —reasignar a otro proyecto o
 * vender suelto—, los contenedores de la hoja de llegada marítima y el borrado de
 * una empresa que es proveedor de compras. Cada caso sale de la sonda de
 * comportamiento (`test/sql-parity/part-stock-probe.ts`: actores reales, RPC
 * reales, dentro de un `BEGIN … ROLLBACK`); la forma de las funciones se fija
 * contra el catálogo.
 *
 * No necesita una base levantada: ver la cabecera de `test/sql-parity/catalog.ts`.
 */

const probe = partStockProbe()

const OK = { sqlstate: null, message: null }
const reject = (sqlstate: string, message?: string) =>
  message === undefined
    ? { sqlstate, message: expect.any(String) }
    : { sqlstate, message }

describe('pasar un repuesto a stock (mark_part_item_surplus)', () => {
  it('con una nota obligatoria: vacía o en blanco da 22023', () => {
    expect(probe.mark.noNote).toMatchObject(
      reject(
        '22023',
        'Escribí por qué el repuesto pasa a stock: la nota es obligatoria.',
      ),
    )
    expect(probe.mark.longNote.sqlstate).toBe('22023')
  })

  it('pide parts.project.write (42501) y el repuesto tiene que existir (23503)', () => {
    expect(probe.mark.readOnly).toMatchObject(
      reject('42501', 'No tenés permiso para editar repuestos.'),
    )
    expect(probe.mark.missing.sqlstate).toBe('23503')
  })

  it('lo pasa a stock: surplus_at y su nota, sin tocar la fase ni el proyecto', () => {
    expect(probe.mark.ok).toMatchObject(OK)
    expect(probe.marked).toMatchObject({
      surplusSet: true,
      note: 'El cliente no lo quiso',
      project: 'A',
      phaseUnchanged: true,
    })
  })

  it('deja el historial («sin cambio de fase») y la auditoría, con la nota', () => {
    expect(probe.marked.history).toEqual({
      rows: 1,
      sameState: true,
      note: 'Pasó a stock: El cliente no lo quiso',
    })
    expect(probe.marked.audit).toEqual({
      rows: 1,
      note: 'El cliente no lo quiso',
    })
  })

  it('uno que ya está en stock da 23514', () => {
    expect(probe.mark.twice).toMatchObject(
      reject('23514', 'Ese repuesto ya está en stock.'),
    )
  })

  it('la API no escribe el stock: ni UPDATE de surplus_*, ni un alta que nazca en stock', () => {
    expect(probe.mark.directUpdate).toMatchObject(reject('42501'))
    expect(probe.mark.directUpdate.message).toMatch(/permission denied/)
    expect(probe.mark.directInsert).toMatchObject(reject('42501'))
    expect(probe.mark.directInsert.message).toMatch(/row-level security/)
    expect(probe.grants.surplusColumnsGranted).toEqual([])
    expect(columnUpdateGrants('part_items')).not.toContain('surplus_at')
    expect(columnUpdateGrants('part_items')).not.toContain('surplus_note')
  })

  it('la política de INSERT de part_items exige surplus_at nulo, además de lo de siempre', () => {
    const insert = sqlPolicy('part_items: insertar')
    expect(insert.withCheck).toMatch(/has_permission\('parts\.project\.write'/)
    expect(insert.withCheck).toMatch(/surplus_at IS NULL/)
    expect(insert.withCheck).toMatch(/is_initial/)
    expect(insert.roles).toEqual(['authenticated'])
  })

  it('un sobrante sin nota no existe: lo fija un CHECK', () => {
    expect(sqlCheckConstraint('part_items_surplus_note_chk')).toMatchObject({
      table: 'part_items',
    })
    expect(
      sqlCheckConstraint('part_items_surplus_note_chk').definition,
    ).toMatch(/surplus_at IS NULL OR/)
  })
})

describe('las dos salidas del stock (move_part_item_to_project)', () => {
  describe('lo que rechaza', () => {
    const r = probe.moveRejected

    it('un repuesto que no está en stock (23514)', () => {
      expect(r.notInStock).toMatchObject(
        reject(
          '23514',
          'Sólo se mueve un repuesto que está en stock. Pasalo a stock primero.',
        ),
      )
    })

    it('el proyecto que se veía ya no es el actual: PT409, nunca 40001', () => {
      expect(r.stale.sqlstate).toBe('PT409')
      expect(r.stale.message).toMatch(/cambió de proyecto/)
    })

    it('un destino, y uno solo: ni ninguno ni los dos (22023)', () => {
      expect(r.neither.sqlstate).toBe('22023')
      expect(r.both.sqlstate).toBe('22023')
      expect(r.neither.message).toBe(r.both.message)
    })

    it('una venta suelta, nueva o existente, exige el precio', () => {
      expect(r.saleNoPrice).toMatchObject(
        reject('22023', 'Una venta suelta necesita el precio de la venta.'),
      )
      expect(r.existingSaleNoPrice).toMatchObject(
        reject('22023', 'Una venta suelta necesita el precio de la venta.'),
      )
    })

    it('la moneda va con el precio, es USD o BOB, y el precio no es negativo', () => {
      expect(r.currencyWithoutPrice.sqlstate).toBe('22023')
      expect(r.badCurrency.sqlstate).toBe('22023')
      expect(r.negativePrice.sqlstate).toBe('22023')
    })

    it('sin parts.project.write, 42501', () => {
      expect(r.readOnly).toMatchObject(
        reject('42501', 'No tenés permiso para editar repuestos.'),
      )
    })

    it('un proyecto cerrado no recibe (23514) y uno que no existe da 23503', () => {
      expect(r.closedTarget.sqlstate).toBe('23514')
      expect(r.closedTarget.message).toMatch(/está cerrado/)
      expect(r.missingTarget.sqlstate).toBe('23503')
    })
  })

  describe('reasignar a un proyecto existente, hecho por el admin (SIN parts.cost.read)', () => {
    const re = probe.reassign

    it('funciona igual sin parts.cost.read ni parts.item.advance, y no cuenta compras en su respuesta', () => {
      expect(re.call).toMatchObject({
        sqlstate: null,
        message: null,
        value: { created_project: false, purchases_moved: null },
      })
    })

    it('el repuesto pasa a B, limpia el stock, conserva su precio y su fase', () => {
      expect(re.item).toEqual({
        project: 'B',
        surplusCleared: true,
        price: 50,
        currency: 'USD',
        phaseUnchanged: true,
      })
    })

    it('SUS COMPRAS SE MUEVEN CON ÉL (las dos monedas)', () => {
      expect(re.purchases).toEqual([
        { project: 'B', description: 'compra de A2 en BOB' },
        { project: 'B', description: 'compra de A2 en USD' },
      ])
    })

    it('deja la nota en su historial y audita, con la cuenta de compras movidas', () => {
      expect(re.history.rows).toBe(2)
      expect(re.history.last).toBe(
        'Salió del stock: reasignado al proyecto «Sonda B8 B» (cliente Cliente B). Va al auto de B',
      )
      expect(re.audit).toEqual({ rows: 1, purchasesMoved: 2 })
    })
  })

  describe('vender suelto, hecho por el dueño: una venta suelta nueva con su cliente, precio y moneda', () => {
    const ls = probe.looseSale

    it('crea el proyecto de venta suelta en la misma transacción y cuenta las compras (tiene parts.cost.read)', () => {
      expect(ls.call).toMatchObject({
        sqlstate: null,
        message: null,
        value: { created_project: true, purchases_moved: 1 },
      })
    })

    it('el proyecto no tiene vehículo: «Venta suelta», con su cliente y su teléfono', () => {
      expect(ls.project).toEqual({
        kind: 'loose_sale',
        label: 'Venta suelta',
        vehicleIdNull: true,
        vinNull: true,
        client: 'Comprador Suelto',
        phone: '70012345',
      })
    })

    it('el repuesto queda con el precio y la moneda de la venta, y su compra se fue con él', () => {
      expect(ls.item).toEqual({ project: 'C', price: 70, currency: 'BOB' })
      expect(ls.purchases).toEqual([
        { project: 'C', description: 'compra de A1' },
      ])
    })

    it('una segunda venta va a la MISMA venta suelta existente (no crea otra)', () => {
      expect(probe.looseSaleExisting.call).toMatchObject({
        sqlstate: null,
        value: { created_project: false },
      })
      expect(probe.looseSaleExisting.projectsOfKind).toBe(1)
    })
  })

  it('volver al proyecto de origen saca el repuesto del stock sin mover sus compras', () => {
    expect(probe.returnToOrigin.call).toMatchObject(OK)
    expect(probe.returnToOrigin.surplusCleared).toBe(true)
    expect(probe.returnToOrigin.purchasesStayed).toBe(true)
  })

  it('los pagos del cliente no viajan con el repuesto: son del proyecto', () => {
    expect(probe.paymentsStay).toEqual({ inA: 1, inOthers: 0 })
  })

  describe('EL MARGEN DE LOS DOS PROYECTOS, antes y después (precios − compras, por moneda)', () => {
    // A: tres repuestos (100, 50 y 10 USD); compras: A1 15 USD, A2 30 USD y 70 BOB,
    // una suelta de 20 USD; un pago de 25 USD. B: un repuesto de 40 USD y una compra de 10.
    it('ANTES: A = 160 − 65 = 95 USD y −70 BOB; B = 40 − 10 = 30 USD', () => {
      expect(probe.marginBefore).toEqual([
        {
          project: 'A',
          currency: 'BOB',
          sales: 0,
          purchases: 70,
          payments: 0,
          margin: -70,
        },
        {
          project: 'A',
          currency: 'USD',
          sales: 160,
          purchases: 65,
          payments: 25,
          margin: 95,
        },
        {
          project: 'B',
          currency: 'USD',
          sales: 40,
          purchases: 10,
          payments: 0,
          margin: 30,
        },
      ])
    })

    it('DESPUÉS de reasignar A2 (50 USD, con sus compras de 30 USD y 70 BOB) a B: A = 110 − 35 = 75; B = 90 − 40 = 50 USD y −70 BOB', () => {
      expect(probe.marginAfterReassign).toEqual([
        {
          project: 'A',
          currency: 'USD',
          sales: 110,
          purchases: 35,
          payments: 25,
          margin: 75,
        },
        {
          project: 'B',
          currency: 'BOB',
          sales: 0,
          purchases: 70,
          payments: 0,
          margin: -70,
        },
        {
          project: 'B',
          currency: 'USD',
          sales: 90,
          purchases: 40,
          payments: 0,
          margin: 50,
        },
      ])
    })

    it('DESPUÉS de vender A1 suelto a C por 70 BOB (su compra de 15 USD viaja): A = 10 − 20 = −10; C = 70 BOB de ganancia y −15 USD', () => {
      expect(probe.marginAfterLooseSale).toEqual([
        {
          project: 'A',
          currency: 'USD',
          sales: 10,
          purchases: 20,
          payments: 25,
          margin: -10,
        },
        {
          project: 'B',
          currency: 'BOB',
          sales: 0,
          purchases: 70,
          payments: 0,
          margin: -70,
        },
        {
          project: 'B',
          currency: 'USD',
          sales: 90,
          purchases: 40,
          payments: 0,
          margin: 50,
        },
        {
          project: 'C',
          currency: 'BOB',
          sales: 70,
          purchases: 0,
          payments: 0,
          margin: 70,
        },
        {
          project: 'C',
          currency: 'USD',
          sales: 0,
          purchases: 15,
          payments: 0,
          margin: -15,
        },
      ])
    })

    it('la suma de cada moneda sobre los tres proyectos no cambió con la venta: la plata no se pierde ni se duplica', () => {
      const total = (rows: typeof probe.marginAfterLooseSale) =>
        rows.reduce<Record<string, { sales: number; purchases: number }>>(
          (acc, r) => {
            const t = acc[r.currency] ?? { sales: 0, purchases: 0 }
            acc[r.currency] = {
              sales: t.sales + r.sales,
              purchases: t.purchases + r.purchases,
            }
            return acc
          },
          {},
        )
      // Antes de vender (después de reasignar): USD 200 − 75; BOB 0 − 70, sin A1 en C.
      // Después: el A1 (100 USD) salió como 70 BOB: las ventas cambian de moneda
      // porque el precio es nuevo, pero las COMPRAS (el costo) suman lo mismo.
      const after = total(probe.marginAfterLooseSale)
      const before = total(probe.marginAfterReassign)
      expect(
        (after['USD']?.purchases ?? 0) + (after['BOB']?.purchases ?? 0),
      ).toBe((before['USD']?.purchases ?? 0) + (before['BOB']?.purchases ?? 0))
      expect(after['USD']?.purchases).toBe(75)
      expect(after['BOB']?.purchases).toBe(70)
    })
  })

  describe('la forma de las funciones', () => {
    it.each(['mark_part_item_surplus', 'move_part_item_to_project'] as const)(
      '%s es SECURITY DEFINER, fija el search_path y pide parts.project.write sin pedir parts.item.advance',
      (name) => {
        const fn = sqlFunction(name)
        expect(fn.securityDefiner).toBe(true)
        expect(fn.config).toContain('search_path=public')
        expect(fn.src).toMatch(/has_permission\('parts\.project\.write'\)/)
        expect(fn.src).not.toMatch(/parts\.item\.advance/)
        // Candados de sesión primero, la clave después.
        expect(fn.src.indexOf('assert_authenticated')).toBeLessThan(
          fn.src.indexOf('parts.project.write'),
        )
        // No mueve de fase: current_state_id no se escribe.
        expect(fn.src).not.toMatch(/set\s+current_state_id/i)
      },
    )

    it('el movimiento bloquea el repuesto, usa PT409 (no 40001) y mueve el ítem ANTES que sus compras', () => {
      const fn = sqlFunction('move_part_item_to_project')
      expect(fn.src).toMatch(/for update/i)
      expect(fn.src).toMatch(/PT409/)
      expect(fn.src.replace(/--[^\n]*/g, '')).not.toMatch(/40001/)
      const itemUpdate = fn.src.indexOf('update public.part_items')
      const purchasesUpdate = fn.src.indexOf('update public.part_purchases')
      expect(itemUpdate).toBeGreaterThan(-1)
      expect(purchasesUpdate).toBeGreaterThan(itemUpdate)
      // Sólo cuenta compras si hay clave; los pagos del cliente no se tocan.
      expect(fn.src).toMatch(/has_permission\('parts\.cost\.read'\)/)
      expect(fn.src).not.toMatch(/part_project_payments/)
    })
  })
})

describe('part_container_groups: la hoja de llegada marítima', () => {
  const c = probe.containers

  it('agrupa por contenedor sin distinguir mayúsculas ni espacios, y suma las escrituras reales', () => {
    expect(c.nonFinal).toEqual([
      {
        container: 'msku100',
        numbers: [' MSKU100 ', 'msku100'],
        item_count: 2,
        first_departed: '2026-10-01',
        last_departed: '2026-10-03',
        first_eta: '2026-11-10',
        last_eta: '2026-11-12',
        total_count: 2,
      },
      {
        container: 'TGHU200',
        numbers: ['TGHU200'],
        item_count: 1,
        first_departed: null,
        last_departed: null,
        first_eta: null,
        last_eta: null,
        total_count: 2,
      },
    ])
  })

  it('sólo cuenta los repuestos de las fases pedidas: con la final, el contenedor trae uno más', () => {
    expect(c.withFinal[0]).toMatchObject({
      item_count: 3,
      first_eta: '2026-11-01',
    })
    expect(c.nonFinal[0]).toMatchObject({ item_count: 2 })
  })

  it('el orden es la llegada estimada más próxima primero, y sin fecha al final', () => {
    expect(c.nonFinal.map((g) => g.container)).toEqual(['msku100', 'TGHU200'])
  })

  it('filtra por un patrón del número y pagina por contenedor (total_count es el total, no el de la página)', () => {
    expect(c.pattern.map((g) => g.container)).toEqual(['TGHU200'])
    expect(c.pattern[0]?.total_count).toBe(1)
    expect(c.page2.map((g) => g.container)).toEqual(['TGHU200'])
    expect(c.page2[0]?.total_count).toBe(2)
  })

  it('sin fases no hay contenedores, y sin parts.project.read da 42501', () => {
    expect(c.emptyStates).toEqual([])
    expect(c.noKey).toMatchObject(reject('42501'))
  })

  it('es SECURITY INVOKER (manda la RLS de part_items) y su gate está en el cuerpo', () => {
    const fn = sqlFunction('part_container_groups')
    expect(fn.securityDefiner).toBe(false)
    expect(fn.src).toMatch(/has_permission\('parts\.project\.read'\)/)
  })
})

describe('borrar una empresa que es proveedor de compras', () => {
  const co = probe.company

  it('la FK es RESTRICT: el historial de compras no pierde en silencio a quién se le compró', () => {
    expect(co.fkDeleteRule).toBe('r')
  })

  it('el borrado da un mensaje legible con la cuenta de compras, no el 23503 crudo de la FK', () => {
    expect(co.delete.sqlstate).toBe('23503')
    expect(co.delete.message).toBe(
      'No se puede eliminar «Sonda B8 proveedor»: es el proveedor de 2 compra(s) de repuestos. Cambiá el proveedor de esas compras antes (lo hace quien administra los costos de repuestos): así el historial de compras no pierde a quién se le compró.',
    )
    expect(co.delete.message).not.toMatch(/violates foreign key constraint/)
    expect(co.stillThere).toBe(true)
    expect(co.purchaseKeptSupplier).toBe(true)
  })

  it('la cuenta para el mensaje de impacto la da una RPC sin montos, también al admin (que no lee compras)', () => {
    expect(co.count).toEqual({ sqlstate: null, message: null, value: 2 })
    expect(co.countAfterClear).toEqual({
      sqlstate: null,
      message: null,
      value: 0,
    })
  })

  it('quien no puede gestionar esa empresa no la cuenta (42501)', () => {
    expect(co.countByAdvisor).toMatchObject(reject('42501'))
  })

  it('cuando ya no es proveedor de nada, la empresa se borra', () => {
    expect(co.deleteAfterClear).toMatchObject({ sqlstate: null, value: 1 })
    expect(co.gone).toBe(true)
  })

  it('el trigger es BEFORE DELETE de contact_companies y cuenta como DEFINER', () => {
    const t = sqlTrigger('trg_contact_companies_no_part_purchases')
    expect(t).toMatchObject({
      table: 'contact_companies',
      timing: 'BEFORE',
      execFunction: 'enforce_contact_company_no_part_purchases',
      enabled: true,
    })
    expect([...t.events]).toEqual(['DELETE'])
    expect(
      sqlFunction('enforce_contact_company_no_part_purchases').securityDefiner,
    ).toBe(true)
  })

  it('part_company_purchase_count sólo cuenta (devuelve un entero) y su gate es el de la empresa', () => {
    const fn = sqlFunction('part_company_purchase_count')
    expect(fn.securityDefiner).toBe(true)
    expect(fn.src).toMatch(/can_access_contact_company/)
    expect(fn.src).toMatch(/count\(\*\)/)
    // Ni una columna de monto.
    expect(fn.src).not.toMatch(/\b(total|unit_cost|amount)\b/)
  })
})

describe('un proyecto de venta suelta no tiene vehículo', () => {
  const k = probe.kind

  it('el tipo no cambia después de crear (23514)', () => {
    expect(k.changeKind).toMatchObject(reject('23514'))
    expect(k.changeKind.message).toMatch(/no se cambia/)
    expect(sqlTrigger('trg_part_projects_kind_immutable')).toMatchObject({
      table: 'part_projects',
      timing: 'BEFORE',
      enabled: true,
    })
  })

  it('una venta suelta con VIN o con vehículo vinculado viola el CHECK', () => {
    expect(k.looseSaleWithVin.sqlstate).toBe('23514')
    expect(k.looseSaleWithVin.message).toMatch(
      /part_projects_loose_sale_no_vehicle_chk/,
    )
    expect(k.looseSaleWithVehicle.sqlstate).toBe('23514')
    expect(
      sqlCheckConstraint('part_projects_loose_sale_no_vehicle_chk').definition,
    ).toMatch(/loose_sale/)
    expect(sqlCheckConstraint('part_projects_kind_chk').definition).toMatch(
      /vehicle.*loose_sale/,
    )
  })

  it('«Llegó el vehículo» se cumple en una venta suelta (no hay vehículo que llegue) y no en un proyecto que aún espera', () => {
    expect(k.vehicleArrivedInLooseSale).toBe(true)
    expect(k.vehicleArrivedInPendingProject).toBe(false)
  })
})

describe('la migración no lleva uuids literales', () => {
  const migration = readFileSync(
    path.resolve(
      import.meta.dirname,
      '../../../../supabase/migrations/20261002320000_part_stock.sql',
    ),
    'utf8',
  )

  it('no repite uuids literales', () => {
    expect(migration).not.toMatch(
      /[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/i,
    )
  })
})
