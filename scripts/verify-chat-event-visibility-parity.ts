/* eslint-disable no-console */
/**
 * verify-chat-event-visibility-parity — TS vs. SQL, de verdad
 *
 * `resolveChatEventVisibility` (TS, `chat/lib/event-visibility.ts`, 8 tests)
 * y `create_chat_event` (SQL, `20260904060000_chat_create_event_task_rpcs.sql`)
 * implementan la MISMA regla de visibilidad por diseño — la RPC no puede
 * confiar en un `visibility` que mande el cliente (`'public'` evadiría
 * cualquier chequeo de destinatario), así que la recalcula ella misma en
 * SQL en vez de llamar a la función TS. Nada ata a las dos: si divergen, el
 * modal de "crear evento desde el chat" le promete a la persona una
 * visibilidad con la regla TS y el servidor persiste otra con la regla SQL,
 * en silencio.
 *
 * A diferencia de lo que el nombre de `verify-formula-parity.ts` sugiere,
 * ESE script no compara TS contra SQL — compara la MISMA función TS
 * alimentada por dos fuentes de datos. Este es el primer comparador
 * TS-contra-SQL real de este repo: llama a la RPC real (contra datos reales
 * del seed) y compara el `events.visibility` que persiste contra lo que
 * `resolveChatEventVisibility` calcula en TS para el input conceptualmente
 * equivalente.
 *
 * Tres casos, los tres resultados posibles:
 *   - "Equipo completo" (is_everyone=true, 9 miembros): todos los demás
 *     marcados → 'public'.
 *   - "Logística" (is_everyone=false, 3 miembros): todos los demás
 *     marcados → 'selected' (NO 'public' — la razón de ser de is_everyone).
 *   - Nadie marcado → 'private'.
 *
 * Todo corre dentro de `begin; ... rollback;` (mismo idioma que
 * `leak-guardrails-smoke.sh`) contra datos reales del seed
 * (`supabase/seed/09_chat.sql`) — no deja nada escrito.
 */

import { execFileSync } from 'node:child_process'
import { resolveChatEventVisibility } from '@/features/chat/lib/event-visibility'

const CONTAINER = process.env.DB_CONTAINER ?? 'supabase_db_ip'

// Ids fijos de supabase/seed/09_chat.sql.
const EQUIPO_COMPLETO = '17000000-0000-0000-0000-000000000001'
const LOGISTICA = '17000000-0000-0000-0000-000000000003'

const EQUIPO_ACTOR = '00000000-0000-0000-0000-000000000002' // admin
const EQUIPO_OTHERS = [
  '00000000-0000-0000-0000-000000000001',
  '00000000-0000-0000-0000-000000000003',
  '00000000-0000-0000-0000-000000000004',
  '00000000-0000-0000-0000-000000000005',
  '00000000-0000-0000-0000-000000000006',
  '00000000-0000-0000-0000-000000000007',
  '00000000-0000-0000-0000-000000000008',
  '00000000-0000-0000-0000-000000000009',
]

const LOGISTICA_ACTOR = '00000000-0000-0000-0000-000000000007' // creador
const LOGISTICA_OTHERS = [
  '00000000-0000-0000-0000-000000000005',
  '00000000-0000-0000-0000-000000000008',
]

function uuidArrayLiteral(ids: string[]): string {
  return `array[${ids.map((id) => `'${id}'::uuid`).join(',')}]::uuid[]`
}

function jwtClaims(profileId: string): string {
  return JSON.stringify({ sub: profileId, role: 'authenticated' })
}

const script = `
begin;
set local role authenticated;

select set_config('request.jwt.claims', '${jwtClaims(EQUIPO_ACTOR)}', true) \\gset _s1_
select public.create_chat_event(
  '${EQUIPO_COMPLETO}'::uuid,
  'Parity check: is_everyone, todos marcados (no persiste)',
  null,
  (now() + interval '1 day'),
  null,
  null,
  ${uuidArrayLiteral(EQUIPO_OTHERS)}
) as event_id \\gset _e1_

select set_config('request.jwt.claims', '${jwtClaims(LOGISTICA_ACTOR)}', true) \\gset _s2_
select public.create_chat_event(
  '${LOGISTICA}'::uuid,
  'Parity check: grupo de area, todos marcados (no persiste)',
  null,
  (now() + interval '1 day'),
  null,
  null,
  ${uuidArrayLiteral(LOGISTICA_OTHERS)}
) as event_id \\gset _e2_

select public.create_chat_event(
  '${LOGISTICA}'::uuid,
  'Parity check: nadie marcado (no persiste)',
  null,
  (now() + interval '1 day'),
  null,
  null,
  array[]::uuid[]
) as event_id \\gset _e3_

select json_build_object(
  'is_everyone_all', (select visibility from public.events where id = :'_e1_event_id'),
  'area_all', (select visibility from public.events where id = :'_e2_event_id'),
  'nobody', (select visibility from public.events where id = :'_e3_event_id')
);

rollback;
`

function runSql(sqlScript: string): {
  is_everyone_all: string
  area_all: string
  nobody: string
} {
  const out = execFileSync(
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
      '-X',
      '-q',
      '-t',
      '-A',
      '-f',
      '-',
    ],
    { encoding: 'utf8', input: sqlScript, maxBuffer: 16 * 1024 * 1024 },
  )
  const line = out.trim().split('\n').filter(Boolean).at(-1)
  if (!line) {
    throw new Error(`ERROR: la RPC no devolvió nada. Salida cruda:\n${out}`)
  }
  return JSON.parse(line) as {
    is_everyone_all: string
    area_all: string
    nobody: string
  }
}

function tsVisibility(input: {
  isEveryone: boolean
  conversationMemberIds: string[]
  selectedMemberIds: string[]
}): string {
  return resolveChatEventVisibility(input).visibility
}

function main() {
  console.log(
    'verify-chat-event-visibility-parity — TS (resolveChatEventVisibility) vs. SQL (create_chat_event)\n',
  )

  let sqlResult: ReturnType<typeof runSql>
  try {
    sqlResult = runSql(script)
  } catch (err) {
    console.error('ERROR: no se pudo ejecutar la RPC contra la base local.')
    console.error(err instanceof Error ? err.message : err)
    process.exit(2)
  }

  const cases = [
    {
      name: 'is_everyone (Equipo completo), todos los demás marcados',
      sql: sqlResult.is_everyone_all,
      ts: tsVisibility({
        isEveryone: true,
        conversationMemberIds: EQUIPO_OTHERS,
        selectedMemberIds: EQUIPO_OTHERS,
      }),
      expected: 'public',
    },
    {
      name: 'grupo de área (Logística, NO is_everyone), todos los demás marcados',
      sql: sqlResult.area_all,
      ts: tsVisibility({
        isEveryone: false,
        conversationMemberIds: LOGISTICA_OTHERS,
        selectedMemberIds: LOGISTICA_OTHERS,
      }),
      expected: 'selected',
    },
    {
      name: 'nadie marcado',
      sql: sqlResult.nobody,
      ts: tsVisibility({
        isEveryone: false,
        conversationMemberIds: LOGISTICA_OTHERS,
        selectedMemberIds: [],
      }),
      expected: 'private',
    },
  ]

  let failed = false
  for (const c of cases) {
    const okVsExpected = c.sql === c.expected
    const okVsTs = c.sql === c.ts
    if (okVsExpected && okVsTs) {
      console.log(
        `  ✓ ${c.name}: SQL=${c.sql} — coincide con TS y con lo esperado (${c.expected})`,
      )
    } else {
      failed = true
      console.log(
        `  ✗ ${c.name}: SQL=${c.sql}  TS=${c.ts}  esperado=${c.expected}`,
      )
    }
  }

  console.log()
  if (failed) {
    console.log(
      '✗ FALLÓ — create_chat_event (SQL) y resolveChatEventVisibility (TS) divergieron.',
    )
    process.exit(1)
  }
  console.log(
    '✓ OK — la regla de visibilidad da lo mismo en SQL (create_chat_event) y en TS (resolveChatEventVisibility) para los tres resultados posibles.',
  )
}

main()
