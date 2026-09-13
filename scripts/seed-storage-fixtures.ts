/* eslint-disable no-console */
/**
 * seed-storage-fixtures — el único documento sembrado con un objeto real en
 * Storage.
 *
 * QUÉ HACE. Los seeds SQL (`supabase/seed/*.sql`) dejan filas de
 * `vehicle_documents` con `storage_path`, pero no pueden poner bytes en
 * `storage.objects`: un `INSERT` no sube un archivo. Este script sube
 * `supabase/seed/fixtures/titulo-de-propiedad-f150.pdf` —un PDF de una
 * página, generado, sin datos de nadie— al bucket `vehicle-files`, en el
 * `storage_path` EXACTO del documento «Título de propiedad» de la Ford
 * F-150 de prueba (`IPV-PRUEB`, `vehicle_id`
 * `d0000000-0000-0000-0000-000000000060`).
 *
 * POR QUÉ EXISTE. Sin un objeto real, la descarga del portal del cliente no
 * se puede probar de punta a punta: el único test que hay hoy
 * (`elimportador-web/src/app/mi-vehiculo/documentos/[id]/route.test.ts`)
 * mockea `storage.from()` por completo. Los cinco Playwright que pide
 * `.claude/rules/portal.md` de `elimportador-web` (fase 4d) necesitan una
 * descarga real.
 *
 * El `storage_path` no se hardcodea completo: se resuelve consultando
 * `vehicle_documents`/`document_types` por vehículo + nombre de tipo, así
 * que si el seed cambia el UUID del tipo de documento el script lo sigue
 * encontrando. Si la fila no existe (falta correr los seeds), aborta con un
 * mensaje claro en vez de subir a un path inventado.
 *
 * «Checklist de alistamiento» —el caso negativo del test 5 de
 * `portal.md`— NO se toca acá: sigue sin objeto en el bucket, a propósito.
 *
 * Idempotente: sube con `x-upsert: true`, así que reemplaza el objeto si ya
 * existe. Se puede correr después de cualquier `supabase db reset`, tantas
 * veces como haga falta.
 *
 * Uso:  pnpm seed:storage
 */
import { execFileSync } from 'node:child_process'
import fs from 'node:fs'
import path from 'node:path'

const CONTAINER = process.env.DB_CONTAINER ?? 'supabase_db_ip'
const BUCKET = 'vehicle-files'
const VEHICLE_ID = 'd0000000-0000-0000-0000-000000000060'
const DOCUMENT_TYPE_NAME = 'Título de propiedad'
const FIXTURE_PATH = path.join(
  __dirname,
  '..',
  'supabase',
  'seed',
  'fixtures',
  'titulo-de-propiedad-f150.pdf',
)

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
const SERVICE_ROLE_KEY = env.SUPABASE_SERVICE_ROLE_KEY
if (!BASE || !SERVICE_ROLE_KEY) {
  console.error(
    '✗ Falta NEXT_PUBLIC_SUPABASE_URL o SUPABASE_SERVICE_ROLE_KEY en .env',
  )
  process.exit(1)
}
if (!/^https?:\/\/(127\.0\.0\.1|localhost)/.test(BASE)) {
  console.error(`✗ ${BASE} no es local. Este script escribe: se aborta.`)
  process.exit(1)
}

async function main() {
  const storagePath = psql(`
    select d.storage_path
      from public.vehicle_documents d
      join public.document_types dt on dt.id = d.document_type_id
     where d.vehicle_id = '${VEHICLE_ID}'
       and dt.name = '${DOCUMENT_TYPE_NAME}'
       and d.deleted_at is null
  `)
  if (!storagePath) {
    console.error(
      `✗ No se encontró el documento «${DOCUMENT_TYPE_NAME}» del vehículo ${VEHICLE_ID}.\n  ¿Corriste \`supabase db reset\` antes?`,
    )
    process.exit(1)
  }

  const file = fs.readFileSync(FIXTURE_PATH)

  const res = await fetch(
    `${BASE}/storage/v1/object/${BUCKET}/${storagePath}`,
    {
      method: 'POST',
      // Solo `apikey`: la Storage API autentica por ahí. Un `Authorization:
      // Bearer` con la service role key nueva (`sb_secret_...`, no un JWT)
      // rompe la verificación de firma en el gateway.
      headers: {
        apikey: SERVICE_ROLE_KEY!,
        'Content-Type': 'application/pdf',
        'x-upsert': 'true',
      },
      body: file,
    },
  )
  if (!res.ok) {
    console.error(`✗ Storage ${res.status}: ${await res.text()}`)
    process.exit(1)
  }

  console.log(`✓ ${BUCKET}/${storagePath} (${file.length} bytes)`)
}

main().catch((e) => {
  console.error(e)
  process.exit(1)
})
