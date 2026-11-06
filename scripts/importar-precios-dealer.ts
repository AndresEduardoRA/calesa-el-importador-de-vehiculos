/* eslint-disable no-console */
/**
 * importar-precios-dealer — carga el catálogo dealer (`/vehiculos?origen=dealer`)
 * desde `scripts/datos/precios-dealer-usa.csv` (la tabla que salió del Excel
 * «PRECIOS DEALER USA»). Idempotente: una segunda pasada da 0 cambios.
 *
 * Uso:
 *   pnpm importar:precios-dealer --dry-run                  # el plan, sin escribir
 *   pnpm importar:precios-dealer --autor owner@importadora.bo
 *   pnpm importar:precios-dealer --autor <email|uuid> --fecha 2026-11-06
 *
 * Opciones:
 *   --dry-run          imprime el plan (crear / actualizar / sin cambios, ficha por
 *                      ficha, con totales) y NO escribe. Funciona sin --autor.
 *   --autor <id|email> el `created_by`/`updated_by` de lo que se escribe: un perfil
 *                      owner o admin (como la RLS de escritura). Obligatorio para escribir.
 *   --fecha AAAA-MM-DD la fecha de los precios (por defecto, hoy).
 *   --csv <ruta>       otro CSV (por defecto el del repo).
 *   --confirmar-base <host>
 *                      obligatorio para ESCRIBIR en una base que no es local: tiene que
 *                      ser el host exacto que el script imprime («contra qué base»).
 *
 * La base sale de NEXT_PUBLIC_SUPABASE_URL + SUPABASE_SERVICE_ROLE_KEY: las del `.env`
 * (local) o las que se pasen por entorno (producción; el entorno le gana al `.env`).
 *
 * Qué toca y qué no: crea fichas con los campos del CSV; en una que ya existe (clave
 * marca + modelo + versión + año, sin distinguir mayúsculas) sólo cambia los precios
 * que difieren y su fecha — nunca fotos, notas, tipo ni título. Una ficha archivada
 * cuenta como existente. No escribe `dealer_price_usd` (obsoleta).
 *
 * Por qué el cliente de servicio (`createAdminClient`) y no una action: un script no
 * tiene sesión, y la RLS de escritura es por rol. No choca con CLAUDE.md —esa regla es
 * sobre LEER las cuatro raíces de la papelera, y `dealer_vehicles` no es una— pero
 * saltea la RLS y el bloqueo de cuentas, así que el gating que hacen las actions
 * (`requireRole`) se reproduce acá: el autor tiene que ser owner/admin sin bloqueo, y
 * cada fila pasa por `invalidDealerPayload`, el mismo chequeo que el alta (los CHECK
 * de la base siguen siendo la última palabra).
 *
 * Límite conocido: el trigger de la fecha repone `current_date` si un UPDATE cambia un
 * precio y la fecha que se manda es igual a la que la ficha ya tenía. Sólo se nota con
 * --fecha igual a la de una carga anterior y precios cambiados.
 */
import fs from 'node:fs'
import path from 'node:path'
import { parseArgs } from 'node:util'
import { createAdminClient } from '@/lib/supabase/admin'
import {
  isValidDealerImportDate,
  mergeDealerImportRows,
  parseDealerImportCsv,
  planDealerImport,
  type DealerImportPlan,
  type DealerImportPlanItem,
  type ExistingDealerVehicle,
} from '@/features/catalogo/lib/dealer-import'

const DEFAULT_CSV = path.resolve(
  import.meta.dirname,
  'datos/precios-dealer-usa.csv',
)
const PAGE = 1000
const UUID_RE =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

function fail(message: string): never {
  console.error(`ERROR: ${message}`)
  process.exit(1)
}

function today(): string {
  const d = new Date()
  const p = (n: number) => String(n).padStart(2, '0')
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`
}

type Admin = ReturnType<typeof createAdminClient>

/** Todas las fichas, paginadas hasta agotar (PostgREST corta en 1000 sin avisar). */
async function fetchExisting(db: Admin): Promise<ExistingDealerVehicle[]> {
  const all: ExistingDealerVehicle[] = []
  for (let from = 0; ; from += PAGE) {
    const { data, error } = await db
      .from('dealer_vehicles')
      .select(
        'id, brand, model, trim, year, dealer_price_new_usd, dealer_price_used_usd, is_active, created_at',
      )
      .order('id')
      .range(from, from + PAGE - 1)
    if (error) {
      fail(`no pude leer dealer_vehicles: ${error.message}`)
    }
    all.push(...data)
    if (data.length < PAGE) {
      return all
    }
  }
}

/** El autor: un perfil owner/admin sin bloqueo, por uuid o por correo. */
async function resolveAuthor(
  db: Admin,
  who: string,
): Promise<{ id: string; label: string }> {
  const base = db
    .from('profiles')
    .select('id, email, role, is_active, is_blocked')
  const { data, error } = UUID_RE.test(who)
    ? await base.eq('id', who).limit(2)
    : await base.eq('email', who).limit(2)
  if (error) {
    fail(`no pude leer el perfil de --autor: ${error.message}`)
  }
  if (data.length !== 1) {
    fail(
      `--autor «${who}»: ${data.length === 0 ? 'no existe ningún perfil así' : 'hay más de un perfil así'}`,
    )
  }
  const p = data[0]!
  if (p.role !== 'owner' && p.role !== 'admin') {
    fail(
      `--autor ${p.email} es «${p.role}»: sólo dueño o admin escriben el catálogo dealer`,
    )
  }
  if (p.is_blocked || !p.is_active) {
    fail(`--autor ${p.email} está ${p.is_blocked ? 'bloqueado' : 'inactivo'}`)
  }
  return { id: p.id, label: `${p.email} (${p.role})` }
}

const money = (n: number | null) => (n == null ? '—' : String(n))

function describe(it: DealerImportPlanItem): string {
  const v = it.vehicle
  const prices = `nuevo ${money(v.priceNew)} · usado ${money(v.priceUsed)}`
  const verb = {
    create: 'crear',
    update: 'actualizar',
    unchanged: 'sin cambios',
  }[it.action]
  let detail = ''
  if (it.action === 'update' && it.patch && it.existing) {
    const parts: string[] = []
    if (it.patch.dealer_price_new_usd != null) {
      parts.push(
        `nuevo ${money(it.existing.dealer_price_new_usd == null ? null : Number(it.existing.dealer_price_new_usd))} → ${it.patch.dealer_price_new_usd}`,
      )
    }
    if (it.patch.dealer_price_used_usd != null) {
      parts.push(
        `usado ${money(it.existing.dealer_price_used_usd == null ? null : Number(it.existing.dealer_price_used_usd))} → ${it.patch.dealer_price_used_usd}`,
      )
    }
    detail = ` [${parts.join('; ')}]`
  }
  const notes = [
    v.sourceRows > 1 ? `fusiona ${v.sourceRows} filas` : '',
    it.existing && !it.existing.is_active ? 'archivada' : '',
    it.extraMatches > 0
      ? `¡${it.extraMatches + 1} fichas con esta clave, se usa la más antigua!`
      : '',
    it.error ? `INVÁLIDA: ${it.error}` : '',
  ].filter(Boolean)
  return `  ${verb.padEnd(11)} ${it.title.padEnd(52)} ${v.vehicleType.padEnd(6)} ${prices}${detail}${notes.length ? `  (${notes.join('; ')})` : ''}`
}

function printPlan(plan: DealerImportPlan, label: string) {
  console.log(`\n${label}`)
  for (const it of plan.items) {
    console.log(describe(it))
  }
  const t = plan.totals
  console.log(
    `\nTotales: ${plan.items.length} fichas · crear ${t.create} · actualizar ${t.update} · sin cambios ${t.unchanged}${
      t.errors ? ` · INVÁLIDAS ${t.errors}` : ''
    }${t.ambiguous ? ` · con clave repetida ${t.ambiguous}` : ''}`,
  )
}

async function main() {
  // `pnpm x -- --dry-run` puede dejar un `--` suelto.
  const argv = process.argv.slice(2).filter((a) => a !== '--')
  const { values } = parseArgs({
    args: argv,
    options: {
      'dry-run': { type: 'boolean', default: false },
      autor: { type: 'string' },
      fecha: { type: 'string' },
      csv: { type: 'string' },
      'confirmar-base': { type: 'string' },
    },
    strict: true,
  })
  const dryRun = values['dry-run'] === true

  const fecha = values.fecha ?? today()
  if (!isValidDealerImportDate(fecha)) {
    fail(`--fecha «${fecha}» no es una fecha AAAA-MM-DD válida`)
  }

  // Las variables del entorno le ganan al `.env` (loadEnvFile no pisa lo ya definido).
  const envFile = path.resolve(import.meta.dirname, '../.env')
  if (fs.existsSync(envFile)) {
    process.loadEnvFile(envFile)
  }
  const rawUrl = process.env.NEXT_PUBLIC_SUPABASE_URL
  if (!rawUrl || !process.env.SUPABASE_SERVICE_ROLE_KEY) {
    fail('faltan NEXT_PUBLIC_SUPABASE_URL y SUPABASE_SERVICE_ROLE_KEY')
  }
  const url = new URL(rawUrl)
  const local = ['127.0.0.1', 'localhost', '0.0.0.0', '[::1]'].includes(
    url.hostname,
  )

  const csvPath = path.resolve(values.csv ?? DEFAULT_CSV)
  let vehicles
  try {
    vehicles = mergeDealerImportRows(
      parseDealerImportCsv(fs.readFileSync(csvPath, 'utf8')),
    )
  } catch (e) {
    fail(e instanceof Error ? e.message : String(e))
  }

  console.log(`Base:   ${url.origin}  (${local ? 'LOCAL' : 'REMOTA'})`)
  console.log(`CSV:    ${path.relative(process.cwd(), csvPath)}`)
  console.log(`Fecha:  ${fecha}`)
  console.log(`Modo:   ${dryRun ? 'dry-run (no escribe)' : 'ESCRIBE'}`)

  if (!dryRun && !local && values['confirmar-base'] !== url.host) {
    fail(
      `la base es REMOTA (${url.host}): para escribir, repetí --confirmar-base ${url.host}`,
    )
  }

  const db = createAdminClient()
  const author = values.autor ? await resolveAuthor(db, values.autor) : null
  console.log(`Autor:  ${author ? author.label : '— (sin --autor)'}`)
  if (!dryRun && !author) {
    fail('para escribir hace falta --autor <correo o uuid de un owner/admin>')
  }

  const existing = await fetchExisting(db)
  console.log(`Fichas ya en la base: ${existing.length}`)
  const plan = planDealerImport(vehicles, existing, fecha)
  printPlan(plan, dryRun ? 'Plan (dry-run):' : 'Plan:')

  if (plan.totals.errors > 0) {
    fail(
      `${plan.totals.errors} fila(s) no pasan la validación del alta: no se escribe nada`,
    )
  }
  if (dryRun) {
    console.log('\ndry-run: no se escribió nada.')
    return
  }
  if (!author) {
    return fail('para escribir hace falta --autor')
  }
  if (plan.totals.create + plan.totals.update === 0) {
    console.log('\nNada que escribir: 0 cambios.')
    return
  }

  // Altas: un solo INSERT (todo o nada). Con `title` ya recortado por el payload.
  const creates = plan.items.filter((i) => i.action === 'create')
  if (creates.length > 0) {
    const { error } = await db
      .from('dealer_vehicles')
      .insert(creates.map((i) => ({ ...i.payload, created_by: author.id })))
    if (error) {
      fail(`el INSERT de las altas falló y no escribió nada: ${error.message}`)
    }
  }
  // Actualizaciones: una por ficha, sólo los precios que difieren + la fecha.
  let updated = 0
  for (const it of plan.items) {
    if (it.action !== 'update' || !it.patch || !it.existing) {
      continue
    }
    const { data, error } = await db
      .from('dealer_vehicles')
      .update({ ...it.patch, updated_by: author.id })
      .eq('id', it.existing.id)
      .select('id')
    if (error || !data || data.length === 0) {
      fail(
        `no pude actualizar «${it.title}»${error ? `: ${error.message}` : ' (la ficha ya no está)'}. Ya se escribieron ${creates.length} altas y ${updated} actualizaciones; la corrida es idempotente: volvé a correrla.`,
      )
    }
    updated++
  }
  console.log(
    `\nEscrito: ${creates.length} fichas creadas, ${updated} actualizadas.`,
  )

  // Verificación: releer y volver a planear. Tiene que dar 0 cambios.
  const after = planDealerImport(vehicles, await fetchExisting(db), fecha)
  const t = after.totals
  console.log(
    `Verificación (releyendo la base): crear ${t.create} · actualizar ${t.update} · sin cambios ${t.unchanged}`,
  )
  if (t.create + t.update > 0) {
    fail('después de escribir todavía quedan cambios pendientes')
  }
}

main().catch((e: unknown) => {
  console.error(e)
  process.exit(1)
})
