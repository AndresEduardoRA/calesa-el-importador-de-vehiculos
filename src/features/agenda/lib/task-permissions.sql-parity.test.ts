import fs from 'node:fs'
import path from 'node:path'

import { describe, expect, it } from 'vitest'

/**
 * Guarda de regresión de la equivalencia entre `canManageTask` (TS) y
 * `"tasks: editar"` (RLS real) — el problema concreto que motivó este
 * archivo: `canManageTask` solo conocía dos de las tres ramas de esa
 * policy (`assignee_id`/`created_by`), y un consumidor (`ChatFichaDrawer`)
 * evitaba la brecha directamente OMITIENDO `currentProfile`, dejando el
 * gate entero encendido/apagado según una prop presente o ausente — frágil,
 * y la razón solo vivía en un comentario. La corrección le agregó a
 * `canManageTask` un tercer parámetro explícito, `canAccessViaChat`, que el
 * caller certifica en vez de que la función lo adivine.
 *
 * Que `canAccessViaChat={true}` sea una afirmación segura en
 * `ChatFichaDrawer` (nunca una apuesta) depende enteramente de que
 * `"tasks: leer"` y `"tasks: editar"` sigan compartiendo las MISMAS tres
 * ramas: si una tarea resolvió con datos para un viewer que no es
 * responsable ni creador, la única rama que pudo haberla dejado pasar es
 * `can_access_task(id)` — y esa misma rama es la que `"tasks: editar"`
 * también acepta. Este archivo fija esa equivalencia contra las
 * migraciones reales para que una migración futura no la rompa en
 * silencio (agregando una rama a una de las dos policies sin la otra,
 * por ejemplo, o endureciendo `can_access_task` de una forma que ya no
 * coincida con lo que `"tasks: leer"` exige).
 *
 * No necesita una base de datos levantada: mismo mecanismo que
 * `lead-write-scope.sql-parity.test.ts` y
 * `standalone-task-scope.sql-parity.test.ts` (el más cercano en tema,
 * plantilla de este archivo) — lee los `.sql` del disco y toma la ÚLTIMA
 * aparición de cada objeto en orden de archivo (= orden cronológico), que
 * es la que queda vigente después de aplicar todas las migraciones en
 * orden. No duplica las aserciones de `GRANT UPDATE`/`"tasks: leer"` que
 * ya cubre `standalone-task-scope.sql-parity.test.ts`.
 */

const MIGRATIONS_DIR = path.resolve(
  import.meta.dirname,
  '../../../../supabase/migrations',
)

function migrationFiles(): string[] {
  return fs
    .readdirSync(MIGRATIONS_DIR)
    .filter((f) => f.endsWith('.sql'))
    .sort()
}

function escapeRegExp(s: string): string {
  return s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
}

/** Identificador con comillas opcionales — ver el comentario de este mismo
 *  helper en `standalone-task-scope.sql-parity.test.ts`: las migraciones de
 *  chat/tareas están escritas a mano y sin comillas, a diferencia de las
 *  volcadas por `supabase db dump`. */
function functionPattern(name: string): RegExp {
  return new RegExp(
    `CREATE OR REPLACE FUNCTION "?public"?\\."?${escapeRegExp(name)}"?[\\s\\S]*?AS \\$\\$([\\s\\S]*?)\\$\\$;`,
    'g',
  )
}

interface SqlFunction {
  full: string
  body: string
}

function extractFunction(name: string): SqlFunction {
  let last: SqlFunction | null = null
  for (const file of migrationFiles()) {
    const sql = fs.readFileSync(path.join(MIGRATIONS_DIR, file), 'utf8')
    for (const match of sql.matchAll(functionPattern(name))) {
      last = { full: match[0], body: match[1] ?? '' }
    }
  }
  if (last == null) {
    throw new Error(
      `No se encontró "CREATE OR REPLACE FUNCTION public.${name}" en ninguna migración de ${MIGRATIONS_DIR}. ¿Se renombró o se borró?`,
    )
  }
  return last
}

/** Última aparición de `CREATE POLICY "<name>" ... ;` en orden de archivo. */
function extractPolicy(name: string): string {
  const pattern = new RegExp(
    `CREATE POLICY "${escapeRegExp(name)}"[\\s\\S]*?;`,
    'g',
  )
  let last: string | null = null
  for (const file of migrationFiles()) {
    const sql = fs.readFileSync(path.join(MIGRATIONS_DIR, file), 'utf8')
    for (const match of sql.matchAll(pattern)) {
      last = match[0]
    }
  }
  if (last == null) {
    throw new Error(
      `No se encontró CREATE POLICY "${name}" en ninguna migración de ${MIGRATIONS_DIR}. ¿Se renombró o se borró?`,
    )
  }
  return last
}

describe('"tasks: editar": exactamente las tres ramas que canManageTask conoce', () => {
  it('USING tiene assignee_id, created_by y can_access_task — sin rama admin/owner', () => {
    const policy = extractPolicy('tasks: editar')
    expect(policy).toMatch(/assignee_id\s*=\s*auth\.uid\(\)/)
    expect(policy).toMatch(/created_by\s*=\s*auth\.uid\(\)/)
    expect(policy).toMatch(/can_access_task\(id\)/)
    // Deliberado (mismo motivo que "tasks: leer" y que el propio JSDoc de
    // canManageTask): el título de una tarea puede citar el texto de un
    // mensaje directo de chat, admin/owner no debería poder tocarla solo
    // por rol.
    expect(policy).not.toMatch(/get_my_role/)
  })

  it('WITH CHECK repite las mismas tres ramas (más el guard de bloqueado, ortogonal al gate de UI)', () => {
    const policy = extractPolicy('tasks: editar')
    // La policy entera trae un solo USING y un solo WITH CHECK; comprobar
    // que WITH CHECK no se salteó ninguna rama es comprobar que aparecen
    // dos veces cada una en el texto completo de la policy (USING + WITH
    // CHECK), no una.
    const assigneeMatches = policy.match(/assignee_id\s*=\s*auth\.uid\(\)/g)
    const createdByMatches = policy.match(/created_by\s*=\s*auth\.uid\(\)/g)
    const chatAccessMatches = policy.match(/can_access_task\(id\)/g)
    expect(assigneeMatches?.length).toBe(2)
    expect(createdByMatches?.length).toBe(2)
    expect(chatAccessMatches?.length).toBe(2)
    expect(policy).toMatch(/is_blocked/)
  })

  it('no quedó ninguna cuarta rama colgando — solo tres OR en cada mitad', () => {
    const policy = extractPolicy('tasks: editar')
    const orCount = policy.match(/\bOR\b/gi)?.length ?? 0
    // Dos OR por mitad (tres términos = dos OR) × dos mitades (USING +
    // WITH CHECK) = 4. Si esto sube, alguien agregó una rama nueva a la
    // policy sin decidir conscientemente qué significa para
    // `canAccessViaChat`.
    expect(orCount).toBe(4)
  })
})

describe('can_access_task: las condiciones de las que depende canAccessViaChat={true} en ChatFichaDrawer', () => {
  it('exige ficha viva (no borrada) y tarea no borrada', () => {
    const { body } = extractFunction('can_access_task')
    expect(body).toMatch(/m\.deleted_at\s+is\s+null/)
    expect(body).toMatch(/t\.deleted_at\s+is\s+null/)
  })

  it('exige que quien posteó la ficha sea quien creó la tarea — el cierre del incidente de 20260904070000', () => {
    // Sin esto, "leer implica una de las tres ramas de editar" seguiría
    // siendo cierto (can_access_task es la misma función en las dos
    // policies), pero can_access_task en sí sería la versión ingenua que
    // dejaba lavar acceso posteando la ficha de una tarea ajena — ver el
    // incidente documentado en el README de `chat`.
    const { body } = extractFunction('can_access_task')
    expect(body).toMatch(/t\.created_by\s*=\s*m\.sender_id/)
  })

  it('exige membresía real de la conversación que trae la ficha', () => {
    const { body } = extractFunction('can_access_task')
    expect(body).toMatch(/chat_conversation_members/)
    expect(body).toMatch(/cm\.member_id\s*=\s*auth\.uid\(\)/)
  })
})

describe('"tasks: leer" comparte las mismas tres ramas que "tasks: editar" — la base del argumento "leer implica poder editar"', () => {
  it('leer y editar mencionan exactamente los mismos tres predicados de rama', () => {
    const leer = extractPolicy('tasks: leer')
    const editar = extractPolicy('tasks: editar')
    for (const branch of [
      /assignee_id\s*=\s*auth\.uid\(\)/,
      /created_by\s*=\s*auth\.uid\(\)/,
      /can_access_task\(id\)/,
    ]) {
      expect(leer).toMatch(branch)
      expect(editar).toMatch(branch)
    }
    // Ninguna de las dos ganó una rama admin/owner que la otra no tenga.
    expect(leer).not.toMatch(/get_my_role/)
    expect(editar).not.toMatch(/get_my_role/)
  })
})
