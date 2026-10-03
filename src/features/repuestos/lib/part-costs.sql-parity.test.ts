import fs from 'node:fs'
import path from 'node:path'
import { describe, expect, it } from 'vitest'

import {
  MIGRATIONS_DIR,
  columnUpdateGrants,
  costReaders,
  partCostProbe,
  sqlCheckConstraint,
  sqlFunction,
  sqlPolicy,
  sqlTrigger,
  tablePolicies,
} from '../../../../test/sql-parity/catalog'
import { COST_READERS } from '../../../../test/sql-parity/cost-readers'
import { PURCHASE_FIELDS, PAYMENT_FIELDS } from './cost-fields'
import { marginByCurrency, PART_CURRENCIES } from './money'
import { PART_FLOW_FIELDS } from '../../configuracion/lib/flow-fields'

/**
 * B7 de `docs/repuestos-y-flujos.md` (§2.3, §5.1, §6.5, §6.7, §12, §14 #2 y #9): las
 * compras, los pagos del cliente, el margen por moneda y el requisito
 * `project.client_paid`. Todo lo que se puede probar por comportamiento sale de la
 * sonda (`test/sql-parity/part-cost-probe.ts`: actores reales, RPC reales, dentro de
 * un `BEGIN … ROLLBACK`); lo que una sonda no puede probar —que cada función que
 * nombra las tablas de costos esté clasificada, que la concesión sea sólo de owner,
 * que el espejo TS use los mismos números— se fija contra el catálogo y el texto.
 *
 * LA REGLA: sin `parts.cost.read` ninguna llamada a la API devuelve un costo.
 *
 * No necesita una base levantada: ver la cabecera de `test/sql-parity/catalog.ts`.
 */

const probe = partCostProbe()
const OK = { sqlstate: null, message: null }

const MIGRATION = '20261002300000_part_costs.sql'
const migrationText = fs.readFileSync(
  path.join(MIGRATIONS_DIR, MIGRATION),
  'utf8',
)

/** El mensaje de un movimiento rechazado por «el cliente pagó» (§2.5): la etiqueta, y nada más. */
const NOT_PAID =
  'Faltan datos obligatorios para "Sonda B7 pide pago": El cliente pagó'

const WITHOUT_COST_READ = ['admin', 'writer', 'none'] as const
const WITH_COST_READ = ['owner', 'reader'] as const

describe('sin parts.cost.read NINGUNA llamada a la API devuelve un costo', () => {
  describe('el barrido del catálogo: toda tabla y vista de public y web, como cada actor', () => {
    it('recorre el catálogo entero y no deja huecos (ninguna relación falló al leerse)', () => {
      for (const actor of [...WITHOUT_COST_READ, ...WITH_COST_READ]) {
        const sweep = probe.sweep[actor]
        expect(sweep.errors, `${actor}: relaciones que fallaron`).toEqual([])
        // Son más de cien tablas y vistas: no es un barrido de un puñado.
        expect(sweep.checked, actor).toBeGreaterThan(100)
      }
      // Todos recorren lo mismo: el barrido no se achica según el actor.
      const counts = new Set(
        [...WITHOUT_COST_READ, ...WITH_COST_READ].map(
          (a) => probe.sweep[a].checked + probe.sweep[a].skipped,
        ),
      )
      expect(counts.size).toBe(1)
    })

    it.each(WITHOUT_COST_READ)(
      '%s (sin parts.cost.read): ninguna relación contiene un monto ni una descripción de costo',
      (actor) => {
        expect(probe.sweep[actor].hits).toEqual([])
      },
    )

    it('control positivo: con la clave el barrido VE los costos, y sólo en las dos tablas', () => {
      for (const actor of WITH_COST_READ) {
        expect(probe.sweep[actor].hits, actor).toEqual([
          'public.part_project_payments',
          'public.part_purchases',
        ])
      }
    })

    it('el escritor (parts.cost.write sin parts.cost.read) no lee nada de lo que puede escribir', () => {
      expect(probe.sweep.writer.hits).toEqual([])
      expect(probe.reads.writer).toEqual({
        purchases: 0,
        payments: 0,
        purchaseById: 0,
      })
      expect(probe.table.writes.writerReadsBack).toBe(0)
    })
  })

  describe('lectura directa y join (lo que haría un select=*,part_purchases(*) de PostgREST)', () => {
    it.each(WITHOUT_COST_READ)('%s: 0 compras, 0 pagos, 0 por id', (actor) => {
      expect(probe.reads[actor]).toEqual({
        purchases: 0,
        payments: 0,
        purchaseById: 0,
      })
    })

    it.each(WITHOUT_COST_READ)(
      '%s: el join con proyectos no trae ninguna fila',
      (actor) => {
        expect(probe.embed[actor]).toBe(0)
      },
    )

    it('con la clave se ve todo lo sembrado (5 compras y 2 pagos), también sin parts.project.read', () => {
      for (const actor of ['owner', 'reader', 'costonly'] as const) {
        expect(probe.reads[actor], actor).toEqual({
          purchases: 5,
          payments: 2,
          purchaseById: 1,
        })
      }
      expect(probe.embed.owner).toBeGreaterThan(0)
      expect(probe.embed.reader).toBeGreaterThan(0)
    })
  })

  describe('la RPC del margen', () => {
    it.each(['admin', 'writer', 'none', 'costonly'] as const)(
      '%s: 42501, no un margen de «precios menos cero»',
      (actor) => {
        expect(probe.functions.margin[actor]).toEqual({
          error: '42501',
          message: 'No tenés permiso para ver los costos de repuestos.',
        })
      },
    )

    it('pide las DOS claves: ver costos y ver repuestos (costonly no ve los precios y no recibe un margen falso)', () => {
      const src = sqlFunction('part_projects_margin').src
      expect(src).toContain("has_permission('parts.cost.read')")
      expect(src).toContain("has_permission('parts.project.read')")
      expect(probe.functions.margin.costonly).toMatchObject({ error: '42501' })
    })

    it('es SECURITY INVOKER (la RLS de las tablas manda además) y sólo la ejecuta authenticated', () => {
      expect(sqlFunction('part_projects_margin').securityDefiner).toBe(false)
      const reader = costReaders().functions['public.part_projects_margin']
      expect(reader?.authenticatedExecute).toBe(true)
      expect(reader?.anonExecute).toBe(false)
    })
  })

  describe('part_projects_vehicle_status y las lecturas existentes de repuestos', () => {
    it('part_projects_vehicle_status no devuelve ninguna columna de costo ni ningún valor sembrado', () => {
      expect(probe.functions.vehicleStatus.leaksSentinel).toBe(false)
      expect(probe.functions.vehicleStatus.rows).toBe(4)
      for (const column of probe.functions.vehicleStatus.columns) {
        expect(column, column).not.toMatch(
          /cost|price|amount|total|margin|paid|pay|purchase|sale/i,
        )
      }
    })

    it('el nombre del proveedor de una compra no se revela sin la clave (parts_contact_names)', () => {
      const names = probe.functions.contactNames
      // El admin y el escritor siguen viendo al proveedor de un REPUESTO (nada cambió)…
      expect(names.admin).toEqual(['Sonda B7 proveedor de repuesto'])
      expect(names.writer).toEqual(['Sonda B7 proveedor de repuesto'])
      // …pero no al que sólo referencia una compra.
      for (const actor of ['admin', 'writer'] as const) {
        expect(JSON.stringify(names[actor])).not.toContain('de compra')
      }
      // Con la clave, sí.
      expect(names.owner).toEqual([
        'Sonda B7 proveedor de compra',
        'Sonda B7 proveedor de repuesto',
      ])
      expect(names.reader).toEqual(names.owner)
      // Y sin parts.project.read la función entera se niega, como siempre.
      expect(names.costonly).toMatchObject({ error: '42501' })
    })
  })

  describe('cada punto de lectura del catálogo está clasificado (cost-readers.ts)', () => {
    const readers = costReaders()

    it('toda función que nombra una tabla de costos está clasificada, y no sobra ninguna', () => {
      expect(Object.keys(readers.functions).sort()).toEqual(
        Object.keys(COST_READERS).sort(),
      )
    })

    it('NINGUNA vista y NINGUNA política de otra tabla nombra las tablas de costos', () => {
      expect(readers.views).toEqual([])
      expect(readers.policies).toEqual([])
    })

    it.each(Object.entries(COST_READERS))(
      '%s cumple su clasificación',
      (name, decision) => {
        const fn = readers.functions[name]
        expect(
          fn,
          `${name} ya no existe o ya no nombra una tabla de costos`,
        ).toBeDefined()
        if (!fn) {
          return
        }
        // Ninguna la ejecuta anon.
        expect(fn.anonExecute, `${name}: anon la ejecuta`).toBe(false)
        switch (decision.kind) {
          case 'gated-rpc':
            expect(fn.gatedByCostRead).toBe(true)
            expect(fn.authenticatedExecute).toBe(true)
            expect(fn.securityDefiner).toBe(false)
            break
          case 'gated-branch':
            expect(fn.gatedByCostRead).toBe(true)
            expect(fn.securityDefiner).toBe(true)
            break
          case 'boolean-only':
            expect(fn.returns).toBe('boolean')
            expect(fn.authenticatedExecute).toBe(false)
            break
          case 'trigger':
            expect(fn.returns).toBe('trigger')
            break
          case 'count-only':
            expect(fn.returns).toBe('integer')
            expect(fn.securityDefiner).toBe(true)
            expect(fn.authenticatedExecute).toBe(true)
            break
        }
      },
    )
  })
})

describe('las dos tablas: RLS, privilegios y quién escribe qué', () => {
  const TABLES = ['part_purchases', 'part_project_payments'] as const

  it.each(TABLES)(
    '%s: RLS activa, anon sin NADA, authenticated sin INSERT/UPDATE de tabla entera',
    (table) => {
      const s = probe.table.structure[table]
      expect(s.rls).toBe(true)
      expect(s.anon).toEqual({
        select: false,
        insert: false,
        update: false,
        delete: false,
      })
      // SELECT y DELETE de tabla; INSERT y UPDATE sólo por columna.
      expect(s.authenticatedTable).toEqual({
        select: true,
        insert: false,
        update: false,
        delete: true,
      })
    },
  )

  it('GRANT por columna: el cliente no escribe created_by/updated_by/created_at y no mueve una compra de proyecto', () => {
    const purchases = probe.table.structure.part_purchases
    expect(purchases.columnInsert).toEqual([
      'currency',
      'description',
      'item_id',
      'notes',
      'project_id',
      'purchased_on',
      'quantity',
      'supplier_company_id',
      'total',
      'unit_cost',
    ])
    expect(purchases.columnUpdate).toEqual([
      'currency',
      'description',
      'item_id',
      'notes',
      'purchased_on',
      'quantity',
      'supplier_company_id',
      'total',
      'unit_cost',
    ])
    const payments = probe.table.structure.part_project_payments
    expect(payments.columnInsert).toEqual([
      'amount',
      'currency',
      'notes',
      'paid_on',
      'project_id',
    ])
    expect(payments.columnUpdate).toEqual([
      'amount',
      'currency',
      'notes',
      'paid_on',
    ])
    // Y el catálogo lo confirma (el snapshot guarda el UPDATE por columna).
    expect(columnUpdateGrants('part_purchases')).toEqual(purchases.columnUpdate)
    expect(columnUpdateGrants('part_project_payments')).toEqual(
      payments.columnUpdate,
    )
  })

  it('las FK: el proyecto y el proveedor RESTRICT (el proveedor desde B8: era SET NULL), el repuesto SET NULL', () => {
    expect(probe.table.structure.part_purchases.foreignKeys).toEqual({
      created_by: 'n',
      item_id: 'n',
      project_id: 'r',
      supplier_company_id: 'r',
      updated_by: 'n',
    })
    expect(probe.table.structure.part_project_payments.foreignKeys).toEqual({
      created_by: 'n',
      project_id: 'r',
      updated_by: 'n',
    })
  })

  it('las políticas: exactamente cuatro por tabla, todas TO authenticated, leer con cost.read y escribir con cost.write', () => {
    for (const table of TABLES) {
      expect(
        tablePolicies(table)
          .map((p) => `${p.command}:${p.permissive}`)
          .sort(),
      ).toEqual([
        'DELETE:PERMISSIVE',
        'INSERT:PERMISSIVE',
        'SELECT:PERMISSIVE',
        'UPDATE:PERMISSIVE',
      ])
      expect(sqlPolicy(`${table}: leer`).using).toContain('parts.cost.read')
      expect(sqlPolicy(`${table}: leer`).roles).toEqual(['authenticated'])
      expect(sqlPolicy(`${table}: insertar`).withCheck).toContain(
        'parts.cost.write',
      )
      const edit = sqlPolicy(`${table}: editar`)
      expect(edit.using).toContain('parts.cost.write')
      expect(edit.withCheck).toContain('parts.cost.write')
      expect(sqlPolicy(`${table}: borrar`).using).toContain('parts.cost.write')
      for (const verb of ['leer', 'insertar', 'editar', 'borrar']) {
        const p = sqlPolicy(`${table}: ${verb}`)
        expect(p.roles, `${table}: ${verb}`).toEqual(['authenticated'])
        // Ninguna política abre los costos con otra clave que las de costos.
        expect(`${p.using ?? ''} ${p.withCheck ?? ''}`).not.toMatch(
          /parts\.project|parts\.document|logistics/,
        )
      }
    }
  })

  it('los triggers: quién registró lo pone la base y el repuesto de una compra es del mismo proyecto', () => {
    expect(probe.table.structure.part_purchases.triggers).toEqual([
      'trg_part_purchases_item_project',
      'trg_part_purchases_stamp',
      'trg_part_purchases_upd',
    ])
    expect(probe.table.structure.part_project_payments.triggers).toEqual([
      'trg_part_project_payments_stamp',
      'trg_part_project_payments_upd',
    ])
    expect(sqlTrigger('trg_part_purchases_stamp').execFunction).toContain(
      'stamp_part_cost_row',
    )
    expect(
      sqlTrigger('trg_part_project_payments_stamp').execFunction,
    ).toContain('stamp_part_cost_row')
    expect(
      sqlTrigger('trg_part_purchases_item_project').execFunction,
    ).toContain('enforce_part_purchase_item_project')
  })

  it('escribir: sólo con parts.cost.write; el lector, el admin y nadie no insertan (42501)', () => {
    const insert = probe.table.writes.insert
    expect(insert.writer).toEqual(OK)
    expect(insert.owner).toEqual(OK)
    for (const actor of ['reader', 'admin', 'none'] as const) {
      expect(insert[actor].sqlstate, actor).toBe('42501')
    }
  })

  it('editar y borrar: el dueño sí (1 fila); el lector y el admin no tocan nada; el escritor, que no lee, tampoco', () => {
    expect(probe.table.writes.update).toEqual({
      owner: 1,
      reader: 0,
      admin: 0,
      writer: 0,
    })
    expect(probe.table.writes.delete).toEqual({
      owner: 1,
      reader: 0,
      admin: 0,
      writer: 0,
    })
  })

  it('quién registró lo sella la base: el actor, sin que el cliente lo pueda falsear ni mover la compra de proyecto', () => {
    expect(probe.table.writes.stamped).toEqual({
      createdByIsActor: true,
      updatedByIsActor: true,
    })
    expect(probe.table.writes.spoofCreatedBy.sqlstate).toBe('42501')
    expect(probe.table.writes.moveToOtherProject.sqlstate).toBe('42501')
  })

  describe('los CHECK y las guardas', () => {
    const c = probe.table.checks

    it('la moneda es USD o BOB en las tres tablas, igual que PART_CURRENCIES', () => {
      expect(c.badCurrency.sqlstate).toBe('23514')
      expect(c.paymentBadCurrency.sqlstate).toBe('23514')
      expect(probe.table.priceCurrency.invalid.sqlstate).toBe('23514')
      for (const name of [
        'part_items_price_currency_chk',
        'part_purchases_currency_chk',
        'part_project_payments_currency_chk',
      ]) {
        const def = sqlCheckConstraint(name).definition
        for (const currency of PART_CURRENCIES) {
          expect(def, name).toContain(`'${currency}'`)
        }
        // Y ninguna otra.
        expect(def.match(/'[A-Z]{3}'/g)?.length, name).toBe(
          PART_CURRENCIES.length,
        )
      }
    })

    it('part_items.price_currency nace USD (DEFAULT constante, sin backfill) y se puede editar por columna', () => {
      expect(probe.table.priceCurrency.defaultValue).toBe("'USD'::text")
      expect(probe.table.priceCurrency.insertedDefault).toBe('USD')
      expect(probe.table.priceCurrency.columnUpdate).toBe(true)
    })

    it('un monto negativo, una descripción en blanco o cantidad 0 se rechazan; un pago es mayor que 0', () => {
      for (const key of [
        'negativeTotal',
        'negativeUnitCost',
        'blankDescription',
        'zeroQuantity',
        'paymentZero',
        'paymentNegative',
      ] as const) {
        expect(c[key].sqlstate, key).toBe('23514')
      }
      expect(c.paymentOk).toEqual(OK)
    })

    it('una compra sólo se liga a un repuesto del MISMO proyecto, con un mensaje legible', () => {
      expect(c.itemOfAnotherProject).toEqual({
        sqlstate: '23514',
        message:
          'El repuesto elegido no es de este proyecto. Una compra sólo puede ligarse a un repuesto del mismo vehículo.',
      })
      expect(c.itemOfSameProject).toEqual(OK)
    })

    it('los campos que la UI edita son exactamente las columnas con GRANT UPDATE', () => {
      const editable = (defs: readonly { column: string }[]) =>
        defs.map((d) => d.column).sort()
      expect(editable(PURCHASE_FIELDS)).toEqual(
        probe.table.structure.part_purchases.columnUpdate,
      )
      expect(editable(PAYMENT_FIELDS)).toEqual(
        probe.table.structure.part_project_payments.columnUpdate,
      )
    })
  })
})

describe('el margen: por moneda, y cuadra con compras y precios', () => {
  // Los fixtures de la sonda: P1 tiene precios USD 100 y BOB 700, compras USD 60 y
  // BOB 300 y un pago USD 50; P2, sólo centinelas (compra USD 91234,56, pago BOB 83456,78).
  const owner = probe.functions.margin.owner as Record<
    string,
    { sales: number; purchases: number; payments: number; margin: number }
  >

  it('P1: DOS márgenes, uno por moneda, que NO se restan entre sí', () => {
    expect(owner['Sonda B7 P1|USD']).toEqual({
      sales: 100,
      purchases: 60,
      payments: 50,
      margin: 40,
    })
    expect(owner['Sonda B7 P1|BOB']).toEqual({
      sales: 700,
      purchases: 300,
      payments: 0,
      margin: 400,
    })
    // Mezclar monedas daría (100 + 700) − (60 + 300) = 440: no existe en ninguna fila.
    expect(Object.values(owner).some((r) => r.margin === 440)).toBe(false)
  })

  it('P2: un margen negativo es un número, no un error; P3 (sin movimientos) no tiene filas', () => {
    expect(owner['Sonda B7 P2|USD']?.margin).toBe(-91234.56)
    expect(owner['Sonda B7 P2|BOB']).toEqual({
      sales: 0,
      purchases: 0,
      payments: 83456.78,
      margin: 0,
    })
    expect(Object.keys(owner).some((k) => k.startsWith('Sonda B7 P3'))).toBe(
      false,
    )
  })

  it('un lector aditivo (parts.cost.read + parts.project.read) ve los mismos números que el dueño', () => {
    expect(probe.functions.margin.reader).toEqual(probe.functions.margin.owner)
  })

  it('el espejo TS (marginByCurrency) hace la misma cuenta que la base', () => {
    const rows = marginByCurrency(
      { USD: 100, BOB: 700 },
      { USD: 60, BOB: 300 },
      { USD: 50 },
    )
    expect(rows).toEqual([
      { currency: 'USD', sales: 100, purchases: 60, payments: 50, margin: 40 },
      { currency: 'BOB', sales: 700, purchases: 300, payments: 0, margin: 400 },
    ])
    expect(rows.map((r) => r.margin)).toEqual([
      owner['Sonda B7 P1|USD']?.margin,
      owner['Sonda B7 P1|BOB']?.margin,
    ])
  })

  it('las columnas de la RPC son las que lee la query (project_id, currency, sales, purchases, payments, margin)', () => {
    expect(probe.functions.marginColumns).toEqual([
      'currency',
      'margin',
      'payments',
      'project_id',
      'purchases',
      'sales',
    ])
  })
})

describe('el requisito project.client_paid', () => {
  it('está en el catálogo de datos de repuestos, con su etiqueta, y su rama en el evaluador', () => {
    expect(PART_FLOW_FIELDS).toContainEqual({
      fieldKey: 'project.client_paid',
      label: 'El cliente pagó',
    })
    expect(sqlFunction('_part_item_field_is_set').src).toContain(
      "WHEN 'project.client_paid'",
    )
  })

  it('un ítem de un proyecto SIN pagos no avanza, y el mensaje es la etiqueta y nada más', () => {
    expect(probe.evaluator.blockedNoPayment).toEqual({
      sqlstate: 'P0001',
      message: NOT_PAID,
    })
    expect(probe.evaluator.otherProjectPayment).toEqual({
      sqlstate: 'P0001',
      message: NOT_PAID,
    })
  })

  it('el mensaje no filtra montos ni descripciones de compras', () => {
    expect(probe.evaluator.messageLeaksAmount).toBe(false)
    for (const reason of probe.evaluator.batch.map((b) => b.reason)) {
      expect(reason ?? '').not.toMatch(/\d+[.,]\d{2}|SENTINELA/)
    }
  })

  it('el admin, que NO lee pagos, mueve un ítem de un proyecto con pagos (el evaluador corre como DEFINER)', () => {
    expect(probe.reads.admin.payments).toBe(0)
    expect(probe.evaluator.paidMoveAsAdmin).toEqual(OK)
  })

  it('el lote lo evalúa ítem por ítem: el del proyecto pagado pasa y el otro no', () => {
    expect(probe.evaluator.batch).toEqual([
      { ok: true, code: null, reason: null },
      { ok: false, code: 'P0001', reason: NOT_PAID },
    ])
  })

  it('bloquea HASTA registrar un pago: quien registra el pago (parts.cost.write) desbloquea el mismo ítem', () => {
    expect(probe.evaluator.blockedThenWriterPays).toEqual({
      before: { sqlstate: 'P0001', message: NOT_PAID },
      payment: OK,
      after: OK,
    })
  })

  it('el evaluador sigue sin ser llamable por la API (es un booleano interno)', () => {
    const reader = costReaders().functions['public._part_item_field_is_set']
    expect(reader?.authenticatedExecute).toBe(false)
    expect(reader?.anonExecute).toBe(false)
    expect(reader?.returns).toBe('boolean')
    // Pregunta por la EXISTENCIA de un pago, no por un monto.
    expect(sqlFunction('_part_item_field_is_set').src).toMatch(
      /WHEN 'project\.client_paid'\s+THEN EXISTS \(\s*SELECT 1 FROM public\.part_project_payments/,
    )
  })
})

describe('las FK y el borrado', () => {
  it('borrar un repuesto no borra la compra: queda con item_id NULL', () => {
    expect(probe.references.itemDeletedPurchaseKept).toEqual({
      deleteItem: OK,
      purchaseItemIsNull: true,
    })
  })

  it('borrar el proveedor de una compra se frena con un mensaje legible (B8: era SET NULL en silencio) y la compra conserva su proveedor', () => {
    expect(probe.references.supplierDeletedKept).toEqual({
      delete: {
        sqlstate: '23503',
        message:
          'No se puede eliminar «Sonda B7 proveedor de compra»: es el proveedor de 1 compra(s) de repuestos. Cambiá el proveedor de esas compras antes (lo hace quien administra los costos de repuestos): así el historial de compras no pierde a quién se le compró.',
      },
      supplierIsNull: false,
    })
  })

  it('un proyecto con compras no se borra, y el mensaje no trae cifras ni descripciones', () => {
    expect(probe.references.deleteProjectWithPurchase).toEqual({
      sqlstate: '23514',
      message:
        'No se puede borrar el proyecto «Sonda B7 P4»: todavía tiene datos que dependen de él. Cerralo para archivarlo.',
    })
    expect(probe.references.directDeleteProject.sqlstate).toBe('23503')
    expect(probe.references.purchaseSurvivedDelete).toBe(true)
  })
})

describe('las claves parts.cost.read y parts.cost.write (decisión #2): SÓLO el dueño', () => {
  it.each(['parts.cost.read', 'parts.cost.write'] as const)(
    '%s: módulo parts, con su punto de enforcement, y la tiene únicamente owner',
    (key) => {
      const k = probe.key[key]
      expect(k.row).toEqual({
        module: 'parts',
        resource: 'cost',
        action: key.endsWith('read') ? 'read' : 'write',
      })
      expect(k.enforcedAt).toBeTruthy()
      // El admin NO la recibe por migración (se la da el dueño desde la matriz).
      expect(k.holders).toEqual(['owner'])
    },
  )

  it('el enforcement declarado es el real: las dos tablas, el margen y (B10) las cotizaciones', () => {
    // B10 (20261002360000) le suma las cotizaciones y sus líneas: llevan costos y se leen
    // con parts.quote.write O parts.cost.read.
    expect(probe.key['parts.cost.read'].enforcedAt).toBe(
      'rls:part_purchases(select), rls:part_project_payments(select), fn:part_projects_margin, rls:part_quotes(select), rls:part_quote_lines(select)',
    )
    expect(probe.key['parts.cost.write'].enforcedAt).toBe(
      'rls:part_purchases(insert,update,delete), rls:part_project_payments(insert,update,delete)',
    )
  })

  it('la migración las siembra por roles.key, idempotente, sólo para owner (y desactiva el guardián alrededor)', () => {
    const grant = migrationText.slice(
      migrationText.indexOf(
        'DISABLE TRIGGER "rbac_guard_permission_admin_role_permissions"',
      ),
    )
    expect(grant).toContain("('owner', 'parts.cost.read')")
    expect(grant).toContain("('owner', 'parts.cost.write')")
    expect(grant).not.toMatch(/\('admin'/)
    expect(grant).not.toMatch(/\('advisor'/)
    expect(grant).toContain(
      'ON CONFLICT ("role_id", "permission_key") DO NOTHING',
    )
    expect(grant).toContain(
      'JOIN "public"."roles" "r" ON "r"."key" = "m"."role_key"',
    )
    expect(migrationText).toMatch(
      /INSERT INTO "public"\."permissions"[\s\S]*ON CONFLICT \("key"\) DO NOTHING/,
    )
  })

  it('la migración no siembra ninguna fila de negocio (ni compras, ni pagos, ni UUIDs literales)', () => {
    expect(migrationText).not.toMatch(
      /INSERT INTO "public"\."(part_purchases|part_project_payments|part_items|part_projects)"/,
    )
    expect(migrationText).not.toMatch(
      /[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/,
    )
    // Y no hace UPDATE de datos: la columna nueva nace con DEFAULT constante.
    expect(migrationText).not.toMatch(/^\s*UPDATE\s/m)
  })
})
