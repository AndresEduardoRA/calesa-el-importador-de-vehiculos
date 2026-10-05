import fs from 'node:fs'
import path from 'node:path'

import { describe, expect, it } from 'vitest'

import {
  functionsMentioning,
  sqlFunction,
} from '../../../../test/sql-parity/catalog'

/**
 * La condición de «pagada» se escribe UNA sola vez, y ese lugar es el `case` de
 * `logistics_customs_tax_status()`.
 *
 * POR QUÉ EXISTE ESTE ARCHIVO. La regla es «una DUI está pagada cuando CADA UNO
 * de sus vehículos activos visibles tiene al menos un gasto vivo de la
 * categoría Tributos aduaneros» — con el guard de `active_vehicles = 0`
 * adelante, porque un «para todo» sobre el conjunto vacío es verdadero por
 * vacuidad. Es una regla con bordes, fácil de reescribir mal y fácil de
 * reescribir *casi* bien.
 *
 * Ya pasó dos veces (y una tercera estuvo a punto: el aviso de plazo de tributos,
 * `notify_customs_tax_due`, no miraba el pago hasta 20261005190000).
 * `logistics_inbox_facts()` calculaba «vencido en aduana»
 * SOLO por fecha, así que la Bandeja del día pedía trabajo por una DUI que
 * `/logistica/declaraciones` mostraba `Pagado el …`; y `getUpcomingDeadlines`
 * (la tarjeta «Vencimientos próximos» de Medición) tenía el mismo bug en otra
 * superficie. Las dos se arreglaron en G11 reusando la definición, no
 * copiándola. Nada las señaló: la deriva vivió un mes. Esto es lo que la habría
 * cazado el día que aterrizó.
 *
 * Los tres primeros asserts miran el catálogo de Postgres; los tres últimos,
 * el árbol de TypeScript. Son las dos mitades del mismo hecho: SQL no puede
 * recalcularla en otra función, y TypeScript no puede recalcularla en vez de
 * leer el veredicto.
 *
 * No necesita una base de datos levantada: lee el catálogo congelado en
 * `test/sql-parity/schema-snapshot.json` — ver la cabecera de
 * `test/sql-parity/catalog.ts`.
 */

/**
 * La categoría de gasto «Tributos aduaneros» que el seed fijaba por id. Desde H13
 * (20261005160000) ninguna función ni ningún archivo de `logistica/` la escribe:
 * es la categoría MARCADA «Se usa como» (`expense_categories.purpose_key`).
 */
const OLD_TRIBUTOS_CATEGORY_ID = 'e2000000-0000-0000-0000-000000000011'
/** La lectura de la marca: `_customs_tax_category_id()` es su único lugar. */
const TAX_MARK_READ = "purpose_key = 'customs_taxes'"

const FEATURE_DIR = path.resolve(import.meta.dirname, '..')
const TAX_PAYMENT_FILE = 'lib/tax-payment.ts'

/** Todo el TypeScript vivo de la feature, por ruta relativa a `logistica/`. */
function featureSources(): { file: string; source: string }[] {
  const out: { file: string; source: string }[] = []
  const walk = (dir: string): void => {
    for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
      const full = path.join(dir, entry.name)
      if (entry.isDirectory()) {
        walk(full)
      } else if (
        /\.tsx?$/.test(entry.name) &&
        !entry.name.endsWith('.test.ts') &&
        !entry.name.endsWith('.test.tsx')
      ) {
        out.push({
          file: path.relative(FEATURE_DIR, full),
          source: fs.readFileSync(full, 'utf8'),
        })
      }
    }
  }
  walk(FEATURE_DIR)
  return out.sort((a, b) => a.file.localeCompare(b.file))
}

/**
 * La declaración de la unión `TaxPaymentStatus`. Se extrae del TEXTO porque una
 * unión de tipos no existe en runtime y no se puede importar: es la única
 * diferencia de método con `catalog-vehicle-options.sql-parity.test.ts`, que
 * compara `Record`s importados. Si algún día se reescribe como un `as const`,
 * este helper se borra y se importa el array.
 */
function tsStatusUnionSource(): string {
  const source = fs.readFileSync(
    path.join(FEATURE_DIR, TAX_PAYMENT_FILE),
    'utf8',
  )
  const match = source.match(
    /export type TaxPaymentStatus\s*=([\s\S]*?)\n\s*\n/,
  )
  if (match?.[1] == null) {
    throw new Error(
      `No se encontró la declaración de \`export type TaxPaymentStatus\` en ${TAX_PAYMENT_FILE}. ¿Se renombró? Sin ella este archivo no puede comparar el vocabulario con el CASE de SQL.`,
    )
  }
  return match[1]
}

function literals(chunk: string): string[] {
  return [...chunk.matchAll(/'([^']+)'/g)].map((m) => m[1] as string).sort()
}

describe('SQL: la regla vive en una sola función, y las demás la delegan', () => {
  it('ninguna función escribe el id fijo de «Tributos aduaneros»: la categoría es la marcada (H13)', () => {
    // Antes de H13 el id aparecía en UNA función (logistics_customs_tax_status). Ahora en
    // ninguna: una función con este id en el cuerpo es una segunda definición de «cuáles
    // son los tributos» que ignora la marca.
    expect(functionsMentioning(OLD_TRIBUTOS_CATEGORY_ID)).toEqual([])
  })

  it('la marca se lee en UNA sola función, y logistics_customs_tax_status la delega', () => {
    expect(functionsMentioning(TAX_MARK_READ)).toEqual([
      '_customs_tax_category_id',
    ])
    expect(functionsMentioning('_customs_tax_category_id')).toEqual([
      'logistics_customs_tax_status',
    ])
  })

  it('«Tributos pagados» (customs.taxes_paid) le pregunta el veredicto a logistics_customs_tax_status', () => {
    // H8: la clave de dato se cumple cuando la DUI del vehículo está pagada ENTERA. No hay
    // una segunda definición de «pagada»: la verdad de la clave lee el `status` de la
    // función, y la clave con su regla de acceso delega en la verdad.
    expect(functionsMentioning('logistics_customs_tax_status')).toContain(
      '_vehicle_customs_truth',
    )
    const { src } = sqlFunction('_vehicle_customs_truth')
    expect(src).toMatch(/s\.status\s*=\s*'pagado'/)
    expect(src).not.toMatch(/expense/)
    expect(sqlFunction('_vehicle_customs_fact').src).toContain(
      'public._vehicle_customs_truth(p_vehicle_id, p_key)',
    )
  })

  it('notify_customs_tax_due y logistics_customs_overdue_count la DELEGAN', () => {
    // El assert que habría cazado la deriva de G8: hasta G11
    // logistics_inbox_facts no la llamaba, decidía «vencido» sólo por fecha. Desde
    // 20261005190000 esa función ya no calcula «vencido en aduana» (la Bandeja dejó de
    // leerlo), y el lugar donde esa deriva volvería a doler es el aviso de plazo de
    // tributos: hasta entonces no miraba el pago e insistía por una DUI ya pagada.
    // Se exige que estén las dos, no que sean las únicas: un consumidor nuevo que
    // delega es una mejora, no una regresión.
    const callers = functionsMentioning('logistics_customs_tax_status')
    expect(callers).toContain('notify_customs_tax_due')
    expect(callers).toContain('logistics_customs_overdue_count')
    expect(callers).not.toContain('logistics_inbox_facts')
  })

  it('el CASE sigue siendo un «para todos», con el guard del conjunto vacío primero', () => {
    const { src } = sqlFunction('logistics_customs_tax_status')
    const block = src.match(/case\b([\s\S]*?)\bend\s+as\s+status\b/)?.[1]
    if (block == null) {
      throw new Error(
        'No se encontró el bloque `case … end as status` en logistics_customs_tax_status. Si la forma cambió, revisá a mano que el guard de active_vehicles = 0 siga PRIMERO: sin él una DUI sin vehículos sale pagada por vacuidad.',
      )
    }
    // El orden importa tanto como los términos: `active_vehicles = 0` tiene que
    // resolverse antes que cualquier comparación de cobertura.
    expect(block.indexOf('active_vehicles = 0')).toBeGreaterThanOrEqual(0)
    expect(block.indexOf('active_vehicles = 0')).toBeLessThan(
      block.indexOf('paid_vehicles'),
    )
    // «Pagada» se decide por la PLATA. Si el comprobante empieza a decidirla,
    // esto cae: vehicle_documents no tiene monto ni fecha de pago.
    expect(block).not.toMatch(/vehicles_with_receipt/)
  })
})

describe('SQL ↔ TS: el mismo vocabulario de estados', () => {
  it('los estados que emite el CASE son exactamente la unión TaxPaymentStatus', () => {
    const { src } = sqlFunction('logistics_customs_tax_status')
    const block = src.match(/case\b([\s\S]*?)\bend\s+as\s+status\b/)?.[1] ?? ''
    const fromSql = literals(block).filter((s) => !/[.= ]/.test(s))
    expect(fromSql).toEqual(literals(tsStatusUnionSource()))
  })
})

describe('TypeScript: nadie en logistica/ reimplementa «pagada»', () => {
  it('el id fijo de «Tributos aduaneros» no se escribe en ningún archivo de logistica/ (H13)', () => {
    // Antes vivía sólo en lib/tax-payment.ts. Ahora la categoría se lee por su marca
    // (`purpose_key`, vocabulario en configuracion/lib/catalog-purpose.ts): un literal
    // suelto es alguien armando su propio filtro de gastos que ignora la marca.
    const offenders = featureSources()
      .filter(({ source }) => source.includes(OLD_TRIBUTOS_CATEGORY_ID))
      .map(({ file }) => file)
    expect(offenders).toEqual([])
  })

  it('nadie compara paidVehicles contra activeVehicles — esa comparación ES la regla', () => {
    // Los dos tienen que ser los OPERANDOS de la comparación, uno a cada lado.
    // Que aparezcan cerca no alcanza y sería un falso positivo: `next-action-card`
    // escribe `${tax.paidVehicles} de ${tax.activeVehicles}: falta${… === 1 …}`,
    // que redacta el hecho y pluraliza el resto — no lo decide.
    //
    // Lo que esta regla NO cubre son las formas algebraicas
    // (`paidVehicles - activeVehicles >= 0`). Ahí entra el assert de abajo:
    // cualquier reimplementación tiene que nombrar su resultado en algún lado,
    // y producir el literal 'pagado' es lo que ese otro assert prohíbe.
    const OPERAND = String.raw`[A-Za-z_$][A-Za-z_$.\[\]0-9]*`
    const OPERATOR = String.raw`\s*(?:===|!==|==|!=|>=|<=|>|<)\s*`
    const comparison = new RegExp(
      `(?:[Pp]aid[A-Za-z_]*[Vv]ehicles${OPERATOR}${OPERAND}?[Aa]ctive[A-Za-z_]*[Vv]ehicles` +
        `|[Aa]ctive[A-Za-z_]*[Vv]ehicles${OPERATOR}${OPERAND}?[Pp]aid[A-Za-z_]*[Vv]ehicles)`,
    )
    const offenders = featureSources()
      .filter(({ source }) => comparison.test(source))
      .map(({ file }) => file)
    expect(offenders).toEqual([])
  })

  it("el literal 'pagado' sólo se LEE de un .status, nunca se deriva", () => {
    // Leer el veredicto de SQL (`tax.status === 'pagado'`) está bien y lo hacen
    // cinco archivos. Producirlo —asignarlo, devolverlo, calcularlo— es haberla
    // reimplementado.
    const union = tsStatusUnionSource()
    const offenders: string[] = []
    for (const { file, source } of featureSources()) {
      const scanned = source.replace(union, '')
      for (const match of scanned.matchAll(/'pagado'/g)) {
        const before = scanned.slice(Math.max(0, match.index - 40), match.index)
        if (!/\.status\s*[!=]==?\s*$/.test(before)) {
          offenders.push(`${file} (…${before.trimStart()}'pagado')`)
        }
      }
    }
    expect(offenders).toEqual([])
  })
})
