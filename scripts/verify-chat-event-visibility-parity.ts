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
 * Cuatro casos:
 *   - "Equipo completo" (is_everyone=true): TODOS los demás marcados → 'public'.
 *   - "Equipo completo": ALGUNOS (no todos) marcados → 'selected', NO 'public'.
 *     Es la frontera con incentivo real de divergir: una implementación SQL
 *     ingenua podría cortar en "if is_everyone then 'public'" sin mirar si
 *     está TODA la conversación marcada — un evento para dos personas
 *     quedaría visible para toda la empresa.
 *   - "Logística" (is_everyone=false): todos los demás marcados → 'selected'
 *     (NO 'public' — la razón de ser de is_everyone).
 *   - Nadie marcado → 'private'.
 *
 * De los 8 casos de `event-visibility.test.ts`, estos cuatro son los únicos
 * con incentivo real de divergir en SQL. Los otros no cruzan, y por qué:
 *   - is_everyone + nadie marcado → private: redundante con el caso
 *     "algunos marcados" de arriba. Una implementación rota que solo
 *     revisara `selected.length > 0` (en vez de "todos") ya queda expuesta
 *     por el caso parcial (selected.length > 0 pero no todos); el caso
 *     "nadie" no agrega una dimensión de bug distinta.
 *   - Los dos casos de conversación `direct`: `is_everyone` es
 *     estructuralmente imposible en un `direct` (`CHECK (NOT is_everyone OR
 *     kind = 'group')` real en la tabla) — no hay forma de que el cálculo
 *     tome esa rama para un directo.
 *   - El caso degenerado (conversationMemberIds vacío, is_everyone no da
 *     'public' por vacuidad): el guard real es un espejo de una línea
 *     (`coalesce(array_length(v_member_ids,1),0) > 0`) en los dos lados.
 *     Probarlo contra la RPC real exigiría una fila is_everyone=true con
 *     cero miembros más, pero el índice único parcial (`WHERE is_everyone`)
 *     solo permite que exista UNA fila así en toda la base, y esa fila ya
 *     es la "Equipo completo" real del seed con miembros de sobra. Vaciar
 *     esa membresía real a mitad de transacción solo para probar un guard
 *     de una línea, ya cubierto por el test unitario en TS, no vale la
 *     fragilidad. Se deja sin cruzar.
 *
 * Todo corre dentro de `begin; ... rollback;` (mismo idioma que
 * `leak-guardrails-smoke.sh`) contra datos reales del seed
 * (`supabase/seed/09_chat.sql`) — no deja nada escrito.
 *
 * NADA hardcodea membresía: el actor (`created_by`) y los "otros" miembros
 * de cada conversación se derivan de la base DENTRO de la misma
 * transacción (`\gset`) y se reenvían en el JSON final para que el lado TS
 * llame a `resolveChatEventVisibility` con los MISMOS ids que usó el SQL —
 * si `09_chat.sql` cambia membresía, esto no se degrada en silencio a un
 * caso distinto que igual pase: el guard de "al menos 2 otros miembros"
 * (necesario para recortar un subconjunto parcial no vacío) aborta la
 * transacción entera con un error si no se cumple. Los dos ids de
 * conversación (`EQUIPO_COMPLETO`/`LOGISTICA`) siguen anclados a mano —son
 * el sujeto bajo prueba, no membresía que pueda derivar.
 */

import { execFileSync } from 'node:child_process'
import { resolveChatEventVisibility } from '@/features/chat/lib/event-visibility'
import { stackLocal } from './lib/stack-local.mjs'

const CONTAINER = process.env.DB_CONTAINER ?? stackLocal().contenedorDb

// Ids fijos de supabase/seed/09_chat.sql — el sujeto bajo prueba, no
// membresía (esa se deriva de la base, ver el script más abajo).
const EQUIPO_COMPLETO = '17000000-0000-0000-0000-000000000001'
const LOGISTICA = '17000000-0000-0000-0000-000000000003'

interface ScenarioResult {
  visibility: string
  members: string[]
  selected: string[]
}

interface RawResult {
  is_everyone_all: ScenarioResult
  is_everyone_partial: ScenarioResult
  area_all: ScenarioResult
  nobody: ScenarioResult
}

const script = `
begin;

-- ── Derivar actor + "otros" miembros reales de cada conversación ──
-- Como postgres (superusuario, sin RLS) — todavía no hay auth.uid() que
-- satisfaga "chat_conversations: leer"/"chat_conversation_members: leer"
-- porque el set_config recién se llama más abajo, ya como authenticated,
-- una vez que se sabe quién es el actor. Nada de esto viene hardcodeado:
-- si 09_chat.sql cambia la membresía de "Equipo completo" o "Logística",
-- este script sigue probando la frontera real, no una lista congelada.
select created_by as equipo_actor
  from public.chat_conversations where id = '${EQUIPO_COMPLETO}'::uuid \\gset

select array_agg(member_id order by member_id) as equipo_others
  from public.chat_conversation_members
  where conversation_id = '${EQUIPO_COMPLETO}'::uuid
    and member_id <> :'equipo_actor'::uuid \\gset

select created_by as logistica_actor
  from public.chat_conversations where id = '${LOGISTICA}'::uuid \\gset

select array_agg(member_id order by member_id) as logistica_others
  from public.chat_conversation_members
  where conversation_id = '${LOGISTICA}'::uuid
    and member_id <> :'logistica_actor'::uuid \\gset

-- Guard: el caso "algunos marcados" necesita un subconjunto propio, no
-- vacío. Si el seed alguna vez baja "Equipo completo" a 1 solo otro
-- miembro, cortar sin este guard degradaría ese caso al de "nadie
-- marcado" en silencio — exactamente la clase de bug que este script
-- existe para atrapar, un nivel más abajo. Aborta fuerte en vez de eso.
-- (Un "raise exception" de PL/pgSQL no sirve acá: psql NO sustituye
-- variables ':var' dentro de un bloque $$...$$ — confirmado, no
-- supuesto. División por cero es el assert más simple que sigue siendo
-- SQL plano y sí ve la sustitución.)
\\echo 'CHEQUEO: Equipo completo necesita al menos 2 miembros aparte del creador para recortar el caso parcial. Si esto falla, revisar supabase/seed/09_chat.sql.'
select 1 / (case when coalesce(array_length(:'equipo_others'::uuid[], 1), 0) >= 2 then 1 else 0 end);

-- Subconjunto parcial: recortado del MISMO array ya capturado arriba (no
-- una consulta array_agg independiente — el orden de un array_agg sin
-- ORDER BY no está garantizado entre dos evaluaciones separadas).
select (:'equipo_others'::uuid[])[1:array_length(:'equipo_others'::uuid[], 1) - 1]
  as equipo_partial \\gset

set local role authenticated;

-- ── Escenario 1: is_everyone, TODOS los demás marcados → public ──
select set_config('request.jwt.claims', format('{"sub":"%s","role":"authenticated"}', :'equipo_actor'), true) \\gset _s1_
select public.create_chat_event(
  '${EQUIPO_COMPLETO}'::uuid,
  'Parity check: is_everyone, todos marcados (no persiste)',
  null,
  (now() + interval '1 day'),
  null,
  null,
  :'equipo_others'::uuid[]
) as event_id \\gset _e1_

-- ── Escenario 2: is_everyone, ALGUNOS marcados → selected (NO public) ──
select public.create_chat_event(
  '${EQUIPO_COMPLETO}'::uuid,
  'Parity check: is_everyone, algunos marcados (no persiste)',
  null,
  (now() + interval '1 day'),
  null,
  null,
  :'equipo_partial'::uuid[]
) as event_id \\gset _e2_

-- ── Escenario 3: grupo de área (NO is_everyone), TODOS marcados → selected ──
select set_config('request.jwt.claims', format('{"sub":"%s","role":"authenticated"}', :'logistica_actor'), true) \\gset _s3_
select public.create_chat_event(
  '${LOGISTICA}'::uuid,
  'Parity check: grupo de area, todos marcados (no persiste)',
  null,
  (now() + interval '1 day'),
  null,
  null,
  :'logistica_others'::uuid[]
) as event_id \\gset _e3_

-- ── Escenario 4: nadie marcado → private ──
select public.create_chat_event(
  '${LOGISTICA}'::uuid,
  'Parity check: nadie marcado (no persiste)',
  null,
  (now() + interval '1 day'),
  null,
  null,
  array[]::uuid[]
) as event_id \\gset _e4_

select json_build_object(
  'is_everyone_all', json_build_object(
    'visibility', (select visibility from public.events where id = :'_e1_event_id'),
    'members', to_jsonb(:'equipo_others'::uuid[]),
    'selected', to_jsonb(:'equipo_others'::uuid[])
  ),
  'is_everyone_partial', json_build_object(
    'visibility', (select visibility from public.events where id = :'_e2_event_id'),
    'members', to_jsonb(:'equipo_others'::uuid[]),
    'selected', to_jsonb(:'equipo_partial'::uuid[])
  ),
  'area_all', json_build_object(
    'visibility', (select visibility from public.events where id = :'_e3_event_id'),
    'members', to_jsonb(:'logistica_others'::uuid[]),
    'selected', to_jsonb(:'logistica_others'::uuid[])
  ),
  'nobody', json_build_object(
    'visibility', (select visibility from public.events where id = :'_e4_event_id'),
    'members', to_jsonb(:'logistica_others'::uuid[]),
    'selected', to_jsonb(array[]::uuid[])
  )
);

rollback;
`

function runSql(sqlScript: string): RawResult {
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
      '-v',
      'ON_ERROR_STOP=1',
      '-f',
      '-',
    ],
    { encoding: 'utf8', input: sqlScript, maxBuffer: 16 * 1024 * 1024 },
  )
  const line = out.trim().split('\n').filter(Boolean).at(-1)
  if (!line) {
    throw new Error(`ERROR: la RPC no devolvió nada. Salida cruda:\n${out}`)
  }
  return JSON.parse(line) as RawResult
}

function tsVisibility(scenario: ScenarioResult, isEveryone: boolean): string {
  return resolveChatEventVisibility({
    isEveryone,
    conversationMemberIds: scenario.members,
    selectedMemberIds: scenario.selected,
  }).visibility
}

function main() {
  console.log(
    'verify-chat-event-visibility-parity — TS (resolveChatEventVisibility) vs. SQL (create_chat_event)\n',
  )

  let sqlResult: RawResult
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
      scenario: sqlResult.is_everyone_all,
      isEveryone: true,
      expected: 'public',
    },
    {
      name: 'is_everyone (Equipo completo), algunos marcados — la frontera real',
      scenario: sqlResult.is_everyone_partial,
      isEveryone: true,
      expected: 'selected',
    },
    {
      name: 'grupo de área (Logística, NO is_everyone), todos los demás marcados',
      scenario: sqlResult.area_all,
      isEveryone: false,
      expected: 'selected',
    },
    {
      name: 'nadie marcado',
      scenario: sqlResult.nobody,
      isEveryone: false,
      expected: 'private',
    },
  ]

  let failed = false
  for (const c of cases) {
    const sql = c.scenario.visibility
    const ts = tsVisibility(c.scenario, c.isEveryone)
    const okVsExpected = sql === c.expected
    const okVsTs = sql === ts
    if (okVsExpected && okVsTs) {
      console.log(
        `  ✓ ${c.name}: SQL=${sql} — coincide con TS y con lo esperado (${c.expected})`,
      )
    } else {
      failed = true
      console.log(`  ✗ ${c.name}: SQL=${sql}  TS=${ts}  esperado=${c.expected}`)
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
    '✓ OK — la regla de visibilidad da lo mismo en SQL (create_chat_event) y en TS (resolveChatEventVisibility) para los cuatro casos, con membresía derivada de la base.',
  )
}

main()
