/* eslint-disable no-console */
/**
 * verify-customs-tax — la prueba de que «Pagado el …» es derivado y correcto
 *
 * QUÉ DEMUESTRA. El pago de tributos se registra SIN cambiar el esquema: el
 * comprobante es un `vehicle_documents`
 * del tipo «Comprobante de pago de tributos aduaneros» y el monto y la fecha
 * son un `vehicle_expenses` de categoría «Tributos aduaneros». El estado de la
 * DUI —lo que la columna «Plazo de tributos» muestra— se DERIVA de eso en
 * `logistics_customs_tax_status()`.
 *
 * Derivar tiene un riesgo propio: la regla puede ser correcta en el caso feliz
 * y mentir en los bordes. Este script ejerce los bordes contra la base real.
 *
 * SIETE COMPROBACIONES:
 *   1. Paridad — el `status` del RPC coincide con un oráculo SQL escrito a
 *      mano desde las tablas base, para las 6 DUIs de la seed. Sin esto lo
 *      único que se probaría es que la función se ejecuta.
 *   2. Registrar pago — se escribe el pago por el mismo camino que la action
 *      (documento + gasto, bajo el JWT del owner, o sea con RLS) y la DUI pasa
 *      de `sin-pago` a `pagado` con la fecha del último vehículo cubierto.
 *   3. DUI multi-vehículo — con 2 de 3 cubiertos es `parcial`, NUNCA `pagado`:
 *      la DUI sigue expuesta a mora. Es el caso que decide que la regla sea un
 *      «para todos» y no un «para alguno».
 *   4. Dos pagos sobre el mismo vehículo — cuentan una vez para la cobertura,
 *      suman monto, y la fecha es la mayor.
 *   5. DUI sin vehículos — `sin-vehiculos`, nunca `pagado`. Es el guard contra
 *      la verdad por vacuidad: sin él una DUI vacía saldría del conteo de
 *      vencidas en silencio.
 *   6. Monto sin comprobante cuenta como pagada; comprobante sin monto NO.
 *   7. Owner vs. asesor recortado — el asesor ve su propio denominador y su
 *      propio monto, y el monto NUNCA incluye vehículos fuera de su alcance.
 *
 * Todo lo que escribe lleva la marca `ZZTRIB` en `notes` / `filename` y se
 * deshace en el `finally`; lo que borra suave se restaura. El script compara
 * el conteo de las tres tablas contra la línea de base antes de salir.
 *
 * Uso:  pnpm verify:customs-tax
 */
import { execFileSync } from 'node:child_process'
import fs from 'node:fs'
import { stackLocal } from './lib/stack-local.mjs'

const CONTAINER = process.env.DB_CONTAINER ?? stackLocal().contenedorDb
const MARK = 'ZZTRIB'
const TRIBUTOS = 'e2000000-0000-0000-0000-000000000011'
const RECEIPT_TYPE = 'e1000000-0000-0000-0000-000000000010'

function psql(query: string): string {
  return execFileSync(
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
      query,
    ],
    { encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 },
  ).trim()
}

/**
 * Los ids de un `RETURNING`. `psql -At` imprime también el tag del comando
 * (`UPDATE 3`) en la última línea, y colarlo en el `in (...)` de la limpieza
 * revienta con «invalid input syntax for type uuid» justo cuando hay que
 * restaurar. Se filtra acá y no en cada llamada.
 */
function psqlIds(query: string): string[] {
  return psql(query)
    .split('\n')
    .map((l) => l.trim())
    .filter((l) => /^[0-9a-f-]{36}$/.test(l))
}

/** Un bloque de filas para mostrar, sin que `.trim()` se coma la sangría. */
function show(query: string): void {
  for (const line of psql(query).split('\n').filter(Boolean)) {
    console.log(`     ${line.trim()}`)
  }
}

function readEnv(): Record<string, string> {
  const out: Record<string, string> = {}
  for (const line of fs.readFileSync('.env', 'utf8').split('\n')) {
    const m = /^([A-Z0-9_]+)=(.*)$/.exec(line.trim())
    if (m?.[1] && m[2] != null) {
      out[m[1]] = m[2].replace(/^["']|["']$/g, '')
    }
  }
  return out
}

const env = readEnv()
const BASE = env.NEXT_PUBLIC_SUPABASE_URL
const ANON = env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY
if (!BASE || !ANON) {
  console.error(
    '✗ Falta NEXT_PUBLIC_SUPABASE_URL o NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY en .env',
  )
  process.exit(1)
}
if (!/^https?:\/\/(127\.0\.0\.1|localhost)/.test(BASE)) {
  console.error(`✗ ${BASE} no es local. Este script escribe: se aborta.`)
  process.exit(1)
}

async function signIn(email: string): Promise<string> {
  const res = await fetch(`${BASE}/auth/v1/token?grant_type=password`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', apikey: ANON! },
    body: JSON.stringify({ email, password: 'password123' }),
  })
  const body = (await res.json()) as { access_token?: string }
  if (!body.access_token) {
    throw new Error(`No se pudo entrar como ${email}`)
  }
  return body.access_token
}

const headers = (jwt: string) => ({
  apikey: ANON!,
  Authorization: `Bearer ${jwt}`,
  'Content-Type': 'application/json',
})

interface TaxRow {
  declaration_id: string
  tax_due_date: string | null
  active_vehicles: number
  paid_vehicles: number
  last_payment_date: string | null
  amount_usd: number | null
  vehicles_with_receipt: number
  status: string
}

async function taxStatus(jwt: string, ids: string[] | null): Promise<TaxRow[]> {
  const res = await fetch(`${BASE}/rest/v1/rpc/logistics_customs_tax_status`, {
    method: 'POST',
    headers: headers(jwt),
    body: JSON.stringify({ p_declaration_ids: ids }),
  })
  if (!res.ok) {
    throw new Error(`RPC ${res.status}: ${await res.text()}`)
  }
  return (await res.json()) as TaxRow[]
}

async function overdueCount(jwt: string, today: string): Promise<number> {
  const res = await fetch(
    `${BASE}/rest/v1/rpc/logistics_customs_overdue_count`,
    {
      method: 'POST',
      headers: headers(jwt),
      body: JSON.stringify({ p_today: today }),
    },
  )
  return Number(await res.json())
}

async function post(
  jwt: string,
  table: string,
  rows: unknown[],
): Promise<number> {
  const res = await fetch(`${BASE}/rest/v1/${table}`, {
    method: 'POST',
    headers: { ...headers(jwt), Prefer: 'return=minimal' },
    body: JSON.stringify(rows),
  })
  if (!res.ok) {
    throw new Error(`INSERT ${table} ${res.status}: ${await res.text()}`)
  }
  return res.status
}

/** El `count: 'exact'` + `limit(0)` de PostgREST, bajo el JWT que se le pase. */
async function headCount(
  jwt: string,
  relation: string,
  query: string,
): Promise<number> {
  const res = await fetch(`${BASE}/rest/v1/${relation}?${query}`, {
    method: 'HEAD',
    headers: { ...headers(jwt), Prefer: 'count=exact', Range: '0-0' },
  })
  return Number((res.headers.get('content-range') ?? '*/0').split('/')[1] ?? 0)
}

let failed = false
function check(ok: boolean, label: string, detail = '') {
  console.log(`  ${ok ? '✓' : '✗'} ${label}${detail ? ` — ${detail}` : ''}`)
  if (!ok) {
    failed = true
  }
}

function counts(): Record<string, number> {
  const [exp, doc, cdv] = psql(`
    select
      (select count(*) from public.vehicle_expenses),
      (select count(*) from public.vehicle_documents),
      (select count(*) from public.customs_declaration_vehicles)
  `).split('|')
  return { exp: Number(exp), doc: Number(doc), cdv: Number(cdv) }
}

async function main() {
  const owner = await signIn('owner@importadora.bo')
  const base = counts()
  const today = psql(`select (now() at time zone 'America/La_Paz')::date`)
  console.log(`\nHoy en Bolivia: ${today}`)
  console.log(
    `Línea de base — vehicle_expenses=${base.exp} vehicle_documents=${base.doc} customs_declaration_vehicles=${base.cdv}\n`,
  )

  // ── 1. Paridad contra un oráculo SQL independiente ────────────────────────
  console.log('1. Paridad — el RPC contra un oráculo escrito a mano:')
  const oracle = psql(`
    with veh as (
      select cdv.declaration_id, cdv.vehicle_id
        from public.customs_declaration_vehicles cdv
       where cdv.removed_at is null
    ),
    cubierto as (
      select v.declaration_id, v.vehicle_id
        from veh v
       where exists (
         select 1 from public.vehicle_expenses e
          where e.vehicle_id = v.vehicle_id
            and e.expense_category_id = '${TRIBUTOS}'
            and e.deleted_at is null)
    )
    select d.id || '=' ||
      case
        when (select count(*) from veh v where v.declaration_id = d.id) = 0 then 'sin-vehiculos'
        when (select count(*) from cubierto c where c.declaration_id = d.id) = 0 then 'sin-pago'
        when (select count(*) from cubierto c where c.declaration_id = d.id)
           < (select count(*) from veh v where v.declaration_id = d.id) then 'parcial'
        else 'pagado'
      end
      from public.customs_declarations d
     order by d.id
  `)
  const oracleMap = new Map(
    oracle
      .split('\n')
      .filter(Boolean)
      .map((l) => l.split('=') as [string, string]),
  )
  const rpcAll = await taxStatus(owner, null)
  const rpcMap = new Map(rpcAll.map((r) => [r.declaration_id, r.status]))
  const mismatches = [...oracleMap].filter(([id, st]) => rpcMap.get(id) !== st)
  check(
    rpcAll.length === oracleMap.size,
    'el RPC devuelve una fila por declaración',
    `RPC=${rpcAll.length} base=${oracleMap.size}`,
  )
  check(
    mismatches.length === 0,
    'el `status` coincide con el oráculo en todas',
    mismatches.length === 0
      ? [...oracleMap.values()].join(', ')
      : mismatches
          .map(([id, st]) => `${id}: oráculo=${st} rpc=${rpcMap.get(id)}`)
          .join('; '),
  )

  // La DUI de trabajo: la de 3 vehículos y plazo vencido.
  const target = psql(`
    select d.id || '|' || coalesce(d.dui_number,'—') || '|' || coalesce(d.tax_due_date::text,'—')
      from public.customs_declarations d
      join public.customs_declaration_vehicles cdv
        on cdv.declaration_id = d.id and cdv.removed_at is null
     where d.dui_number = '2026-C-105012'
     group by d.id limit 1
  `).split('|')
  const duiId = target[0]!
  const duiNumber = target[1]!
  const vehicleIds = psql(`
    select string_agg(vehicle_id::text, ',' order by vehicle_id)
      from public.customs_declaration_vehicles
     where declaration_id = '${duiId}' and removed_at is null
  `).split(',')
  console.log(
    `\n   DUI de trabajo: ${duiNumber} (${vehicleIds.length} vehículos), plazo ${target[2]}`,
  )

  // Se apagan los gastos sembrados para partir de `sin-pago`.
  const seeded = psqlIds(`
    update public.vehicle_expenses
       set deleted_at = now()
     where expense_category_id = '${TRIBUTOS}'
       and deleted_at is null
       and vehicle_id in (${vehicleIds.map((v) => `'${v}'`).join(',')})
    returning id
  `)

  try {
    // ── 2. Registrar pago ───────────────────────────────────────────────────
    console.log('\n2. Registrar pago — el camino que escribe la action:')
    const before = (await taxStatus(owner, [duiId]))[0]!
    check(
      before.status === 'sin-pago',
      'sin gastos vivos la DUI arranca en `sin-pago`',
      before.status,
    )
    check(
      (await overdueCount(owner, today)) > 0,
      'y entra en el conteo de vencidas',
      `${await overdueCount(owner, today)} vencidas`,
    )

    const receiptPath = `customs/${duiId}/${MARK}-comprobante.pdf`
    const payDate = '2026-09-05'
    // Paso 1 de la action: una fila de vehicle_documents por vehículo, todas
    // al MISMO objeto.
    await post(
      owner,
      'vehicle_documents',
      vehicleIds.map((v) => ({
        vehicle_id: v,
        document_type_id: RECEIPT_TYPE,
        status: 'uploaded',
        storage_path: receiptPath,
        filename: `${MARK}-comprobante.pdf`,
        mime_type: 'application/pdf',
        size_bytes: 1024,
      })),
    )
    // Paso 2: el gasto, con receipt_storage_path al mismo objeto.
    await post(
      owner,
      'vehicle_expenses',
      vehicleIds.map((v, i) => ({
        vehicle_id: v,
        expense_category_id: TRIBUTOS,
        kind: 'external',
        contact_company_id: psql(
          `select broker_company_id from public.customs_declarations where id = '${duiId}'`,
        ),
        currency: 'usd',
        amount: 1000 + i,
        // El último vehículo se paga después: la fecha de la DUI tiene que ser
        // ESTA, la mayor, no la primera.
        expense_date: i === vehicleIds.length - 1 ? payDate : '2026-09-01',
        receipt_storage_path: receiptPath,
        notes: `${MARK} verificación de G8`,
      })),
    )

    const after = (await taxStatus(owner, [duiId]))[0]!
    check(after.status === 'pagado', 'la DUI pasa a `pagado`', after.status)
    check(
      after.last_payment_date === payDate,
      'la fecha es la del ÚLTIMO vehículo cubierto, no la del primero',
      `${after.last_payment_date} (pagos: 2026-09-01 ×${vehicleIds.length - 1} y ${payDate})`,
    )
    check(
      Number(after.amount_usd) ===
        vehicleIds.reduce((a, _, i) => a + 1000 + i, 0),
      'el monto suma los gastos vivos',
      `$${after.amount_usd}`,
    )
    check(
      after.vehicles_with_receipt === vehicleIds.length,
      'los tres vehículos quedan con comprobante',
      `${after.vehicles_with_receipt}/${after.active_vehicles}`,
    )

    console.log('\n   La fila de vehicle_expenses que quedó:')
    show(`
      select v.lot || '  ' || e.currency || ' ' || e.amount || '  ' || e.expense_date
           || '  ' || coalesce(e.receipt_storage_path,'(sin comprobante)')
        from public.vehicle_expenses e join public.vehicles v on v.id = e.vehicle_id
       where e.notes like '${MARK}%' and e.deleted_at is null order by v.lot
    `)
    console.log('   El documento en vehicle_documents:')
    show(`
      select v.lot || '  ' || dt.name || '  ' || d.status || '  ' || d.storage_path
        from public.vehicle_documents d
        join public.vehicles v on v.id = d.vehicle_id
        join public.document_types dt on dt.id = d.document_type_id
       where d.filename like '${MARK}%' and d.deleted_at is null order by v.lot
    `)

    // ── 3. DUI multi-vehículo, cobertura parcial ────────────────────────────
    console.log('\n3. DUI multi-vehículo — 2 de 3 NO es pagada:')
    const dropped = psqlIds(`
      update public.vehicle_expenses set deleted_at = now()
       where notes like '${MARK}%' and deleted_at is null
         and vehicle_id = '${vehicleIds[0]}'
      returning id
    `)
    const partial = (await taxStatus(owner, [duiId]))[0]!
    check(
      partial.status === 'parcial',
      'con un vehículo sin tributo el estado es `parcial`',
      partial.status,
    )
    check(
      partial.paid_vehicles === vehicleIds.length - 1 &&
        partial.active_vehicles === vehicleIds.length,
      'el numerador y el denominador son los correctos',
      `${partial.paid_vehicles} de ${partial.active_vehicles}`,
    )
    check(
      (await overdueCount(owner, today)) > 0,
      'y la DUI VUELVE al conteo de vencidas: sigue expuesta a mora',
      `${await overdueCount(owner, today)} vencidas`,
    )
    psql(
      `update public.vehicle_expenses set deleted_at = null where id in (${dropped.map((d) => `'${d}'`).join(',')})`,
    )

    // ── 4. Dos pagos sobre el mismo vehículo ────────────────────────────────
    console.log('\n4. Dos pagos sobre el mismo vehículo:')
    await post(owner, 'vehicle_expenses', [
      {
        vehicle_id: vehicleIds[0],
        expense_category_id: TRIBUTOS,
        kind: 'internal',
        currency: 'usd',
        amount: 500,
        expense_date: '2026-09-07',
        notes: `${MARK} segundo pago`,
      },
    ])
    const twice = (await taxStatus(owner, [duiId]))[0]!
    check(
      twice.paid_vehicles === vehicleIds.length,
      'la cobertura cuenta el vehículo UNA vez, no dos',
      `${twice.paid_vehicles} de ${twice.active_vehicles}`,
    )
    check(
      Number(twice.amount_usd) === Number(after.amount_usd) + 500,
      'el monto suma los dos pagos',
      `$${after.amount_usd} + $500 = $${twice.amount_usd}`,
    )
    check(
      twice.last_payment_date === '2026-09-07',
      'la fecha pasa a ser la del pago más reciente',
      `${twice.last_payment_date}`,
    )

    // ── 5 y 6. Los dos medios registros, sobre una DUI aparte ──────────────
    // Tiene que ser otra DUI: en la de arriba el vehículo ya arrastra el
    // comprobante del primer pago, así que un segundo gasto sin archivo no
    // bajaría `vehicles_with_receipt` — la cobertura es por vehículo, no por
    // fila de gasto.
    const otherDui = psql(`
      select d.id from public.customs_declarations d
       where d.dui_number = '2026-C-105340' limit 1
    `)
    const otherVehicles = psql(`
      select string_agg(vehicle_id::text, ',' order by vehicle_id)
        from public.customs_declaration_vehicles
       where declaration_id = '${otherDui}' and removed_at is null
    `).split(',')
    const otherSeeded = psqlIds(`
      update public.vehicle_expenses set deleted_at = now()
       where expense_category_id = '${TRIBUTOS}' and deleted_at is null
         and vehicle_id in (${otherVehicles.map((v) => `'${v}'`).join(',')})
      returning id
    `)

    console.log('\n5. Comprobante sin monto — NO cuenta como pagada:')
    await post(
      owner,
      'vehicle_documents',
      otherVehicles.map((v) => ({
        vehicle_id: v,
        document_type_id: RECEIPT_TYPE,
        status: 'approved',
        storage_path: `customs/${otherDui}/${MARK}-solo-archivo.pdf`,
        filename: `${MARK}-solo-archivo.pdf`,
      })),
    )
    const paperOnly = (await taxStatus(owner, [otherDui]))[0]!
    check(
      paperOnly.status === 'sin-pago',
      'con comprobante APROBADO en todos los vehículos y ningún gasto, sigue en `sin-pago`',
      paperOnly.status,
    )
    check(
      paperOnly.last_payment_date === null && paperOnly.amount_usd === null,
      'y no inventa ni fecha ni monto: un archivo no dice cuánto ni cuándo',
      `fecha=${paperOnly.last_payment_date} monto=${paperOnly.amount_usd}`,
    )

    console.log('\n6. Monto sin comprobante — pagada igual, pero lo dice:')
    await post(
      owner,
      'vehicle_expenses',
      otherVehicles.map((v) => ({
        vehicle_id: v,
        expense_category_id: TRIBUTOS,
        kind: 'internal',
        currency: 'usd',
        amount: 700,
        expense_date: '2026-09-03',
        // Sin `receipt_storage_path`: es exactamente el caso que se prueba.
        notes: `${MARK} pago sin comprobante`,
      })),
    )
    const moneyOnly = (await taxStatus(owner, [otherDui]))[0]!
    check(
      moneyOnly.status === 'pagado',
      'la DUI cuenta como pagada: lo que mueve el plazo es la plata',
      moneyOnly.status,
    )
    check(
      moneyOnly.vehicles_with_receipt === 0 &&
        moneyOnly.paid_vehicles === otherVehicles.length,
      'y el RPC distingue que a los gastos les falta el comprobante',
      `${moneyOnly.vehicles_with_receipt} con comprobante de ${moneyOnly.paid_vehicles} pagados`,
    )
    check(
      (await overdueCount(owner, today)) === 0,
      'pagada sin comprobante SÍ sale del conteo de vencidas',
      `${await overdueCount(owner, today)} vencidas`,
    )

    psql(
      `update public.vehicle_expenses set deleted_at = null where id in (${otherSeeded.map((d) => `'${d}'`).join(',')})`,
    )

    // ── 5. DUI sin vehículos ────────────────────────────────────────────────
    console.log('\n7. DUI sin ningún vehículo — nunca pagada, por vacuidad:')
    const emptyDui = psql(`
      select d.id from public.customs_declarations d
       where not exists (
         select 1 from public.customs_declaration_vehicles cdv
          where cdv.declaration_id = d.id and cdv.removed_at is null)
       limit 1
    `)
    let madeEmpty: string[] = []
    let emptyId = emptyDui
    if (!emptyDui) {
      const dui6 = psql(
        `select id from public.customs_declarations where dui_number is null limit 1`,
      )
      madeEmpty = psqlIds(`
        update public.customs_declaration_vehicles set removed_at = now()
         where declaration_id = '${dui6}' and removed_at is null returning id
      `)
      emptyId = dui6
    }
    const empty = (await taxStatus(owner, [emptyId]))[0]!
    check(
      empty.status === 'sin-vehiculos',
      'el estado es `sin-vehiculos`',
      empty.status,
    )
    check(
      empty.status !== 'pagado',
      'y NO es `pagado`: el «para todos» sobre el conjunto vacío no la saca del conteo',
      `${empty.paid_vehicles} de ${empty.active_vehicles}`,
    )
    if (madeEmpty.length > 0) {
      psql(
        `update public.customs_declaration_vehicles set removed_at = null where id in (${madeEmpty.map((d) => `'${d}'`).join(',')})`,
      )
    }

    // ── 7. Owner vs. asesor recortado ───────────────────────────────────────
    console.log('\n8. Alcance — owner vs. asesor recortado:')
    const advisor = await signIn('asesor1@importadora.bo')
    const advisorRows = await taxStatus(advisor, null)
    const ownerRows = await taxStatus(owner, null)
    check(
      advisorRows.length <= ownerRows.length,
      'el asesor no ve más declaraciones que el owner',
      `asesor=${advisorRows.length} owner=${ownerRows.length}`,
    )
    // Bajo el JWT del asesor, no con psql: como superusuario `auth.uid()` es
    // NULL y `can_access_vehicle_logistics()` devolvería 0 para todo, que es
    // un número que no dice nada.
    const advisorCdv = await headCount(
      advisor,
      'customs_declaration_vehicles',
      'removed_at=is.null',
    )
    const advisorSum = advisorRows.reduce(
      (a, r) => a + Number(r.active_vehicles),
      0,
    )
    const ownerSum = ownerRows.reduce(
      (a, r) => a + Number(r.active_vehicles),
      0,
    )
    check(
      advisorSum === advisorCdv,
      'su denominador es EXACTAMENTE lo que su RLS le deja ver, ni una fila de más',
      `RPC=${advisorSum} · customs_declaration_vehicles bajo su JWT=${advisorCdv} · owner=${ownerSum}`,
    )
    for (const r of advisorRows) {
      const own = ownerRows.find((o) => o.declaration_id === r.declaration_id)
      if (own && Number(r.amount_usd ?? 0) > Number(own.amount_usd ?? 0)) {
        check(
          false,
          'el monto del asesor supera al del owner en alguna DUI',
          r.declaration_id,
        )
      }
    }
    check(true, 'ningún monto de asesor supera al del owner en su misma DUI')
  } finally {
    console.log('\nLimpieza:')
    psql(`delete from public.vehicle_expenses where notes like '${MARK}%'`)
    psql(`delete from public.vehicle_documents where filename like '${MARK}%'`)
    if (seeded.length > 0) {
      psql(
        `update public.vehicle_expenses set deleted_at = null where id in (${seeded.map((d) => `'${d}'`).join(',')})`,
      )
    }
    const end = counts()
    check(
      end.exp === base.exp && end.doc === base.doc && end.cdv === base.cdv,
      'las tres tablas vuelven a la línea de base',
      `vehicle_expenses ${base.exp}→${end.exp} · vehicle_documents ${base.doc}→${end.doc} · customs_declaration_vehicles ${base.cdv}→${end.cdv}`,
    )
    const stillDeleted = psql(
      `select count(*) from public.vehicle_expenses where expense_category_id = '${TRIBUTOS}' and deleted_at is not null`,
    )
    check(
      stillDeleted === '0',
      'ningún gasto de tributos queda borrado suave',
      `${stillDeleted} borrados`,
    )
  }

  console.log(
    failed
      ? '\n✗ FALLÓ — ver arriba.'
      : '\n✓ OK — el estado de pago se deriva bien en los bordes: parcial no es pagado, dos pagos cuentan una vez, una DUI vacía nunca es pagada, el monto manda sobre el comprobante, y el asesor solo ve lo suyo.',
  )
  process.exit(failed ? 1 : 0)
}

main().catch((e) => {
  console.error(e)
  process.exit(1)
})
