import fs from 'node:fs'
import path from 'node:path'

import { describe, expect, it } from 'vitest'

/**
 * Guarda de regresión de la tarea suelta —una tarea que nace en la agenda, sin
 * conversación— y de la regla que la gobierna
 * (`20260905020000_standalone_tasks.sql`).
 *
 * Lo que se vigila no es que la funcionalidad exista, es que no se reabra la
 * fuga que `20260904090000_tasks_assignee_no_writable.sql` cerró:
 * `tasks.assignee_id` es una columna que OTORGA LECTURA, y **reasignar no
 * puede conceder acceso**. La migración nueva agrega la única rama que sí
 * concede —el creador de una tarea sin ficha pasándosela a un tercero— y toda
 * su seguridad depende de dos detalles que un refactor bienintencionado
 * borraría sin darse cuenta:
 *
 *   1. `is_standalone_task()` NO filtra por `deleted_at`. Si lo filtrara,
 *      `delete_chat_message` sería un paso de lavado: borrás la ficha, la
 *      tarea de chat "pasa a ser suelta", y su creador puede repartir a un
 *      tercero un título que cita un mensaje directo ajeno.
 *   2. La rama nueva exige `is_standalone_task()` **y** que el llamante sea el
 *      creador. Sin la segunda mitad, el responsable actual podría regalar
 *      lectura de algo que no escribió.
 *
 * No necesita una base de datos levantada: mismo mecanismo que
 * `lead-write-scope.sql-parity.test.ts` y `catalog-vehicle-options.sql-parity.test.ts`
 * — lee los `.sql` del disco y toma la ÚLTIMA aparición de cada objeto en
 * orden de archivo (= orden cronológico), que es la que queda vigente después
 * de aplicar todas las migraciones en orden.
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

/**
 * A diferencia de los dos archivos `.sql-parity` que ya existían, el
 * identificador va OPCIONALMENTE citado. Aquellos nacieron contra migraciones
 * volcadas por `supabase db dump`, que cita todo (`"public"."fn"`); las
 * migraciones del chat y las de esta ronda están escritas a mano y sin
 * comillas (`public.reassign_task`). Aceptar las dos formas es lo que hace que
 * la búsqueda de "última aparición" siga siendo correcta si alguna de estas
 * funciones se reescribe algún día desde un dump.
 */
function functionPattern(name: string): RegExp {
  return new RegExp(
    `CREATE OR REPLACE FUNCTION "?public"?\\."?${escapeRegExp(name)}"?[\\s\\S]*?AS \\$\\$([\\s\\S]*?)\\$\\$;`,
    'g',
  )
}

interface SqlFunction {
  /** La sentencia entera, con su cabecera (`SECURITY DEFINER`, `STABLE`, …). */
  full: string
  /** Solo el cuerpo, entre `$$` y `$$`. */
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

/** Última aparición de un `GRANT UPDATE (...) ON TABLE public.<table>`. */
function extractGrantUpdate(table: string): string {
  const pattern = new RegExp(
    `GRANT\\s+UPDATE\\s*\\(([^)]*)\\)\\s*ON TABLE "?public"?\\."?${escapeRegExp(table)}"?`,
    'g',
  )
  let last: string | null = null
  for (const file of migrationFiles()) {
    const sql = fs.readFileSync(path.join(MIGRATIONS_DIR, file), 'utf8')
    for (const match of sql.matchAll(pattern)) {
      last = match[1] ?? null
    }
  }
  if (last == null) {
    throw new Error(
      `No se encontró un GRANT UPDATE por columna sobre public.${table} en ${MIGRATIONS_DIR}. ¿Se revirtió el GRANT por columna?`,
    )
  }
  return last
}

describe('is_standalone_task(): el predicado que distingue los dos orígenes', () => {
  it('pregunta por chat_messages.task_id y NADA MÁS', () => {
    const { body } = extractFunction('is_standalone_task')
    expect(body).toMatch(/not exists/i)
    expect(body).toMatch(/public\.chat_messages/)
    expect(body).toMatch(/task_id\s*=\s*p_task_id/)
  })

  it('NO filtra por deleted_at — si lo hiciera, borrar la ficha lavaría una tarea de chat', () => {
    // El assert central del archivo. `can_access_task` sí filtra (le importa
    // la ficha VIVA); éste no puede, porque le importa si alguna vez existió.
    // Con el filtro, delete_chat_message se convierte en un paso de lavado y
    // el creador de una tarea nacida en un directo puede repartir su título
    // —que el prototipo precarga con el texto del mensaje— a cualquiera.
    const { body } = extractFunction('is_standalone_task')
    expect(body).not.toMatch(/deleted_at/)
  })

  it('es SECURITY DEFINER — sin eso devuelve true justo en el caso que debe dar false', () => {
    // Bajo RLS, `authenticated` no ve las fichas borradas ("chat_messages:
    // leer" exige deleted_at IS NULL), así que un INVOKER no encontraría la
    // ficha soft-deleted y contestaría "es suelta". El atributo es correctitud,
    // no performance.
    const { full } = extractFunction('is_standalone_task')
    expect(full).toMatch(/SECURITY DEFINER/)
    expect(full).toMatch(/SET search_path TO 'public'/)
  })
})

describe('reassign_task(): la regla de no-concesión sigue en pie', () => {
  it('conserva la rama del chat de 20260904090000, con su deleted_at is null', () => {
    const { body } = extractFunction('reassign_task')
    expect(body).toMatch(/chat_conversation_members/)
    expect(body).toMatch(/cm\.member_id\s*=\s*p_assignee_id/)
    expect(body).toMatch(/m\.deleted_at\s+is\s+null/)
  })

  it('sigue exigiendo que el destino ya alcance la tarea (creador o responsable actual)', () => {
    const { body } = extractFunction('reassign_task')
    expect(body).toMatch(/p_assignee_id\s*<>\s*v_created_by/)
    expect(body).toMatch(/p_assignee_id\s*<>\s*v_assignee_id/)
  })

  it('el permiso del llamante sigue siendo el alcance de "tasks: editar"', () => {
    const { body } = extractFunction('reassign_task')
    expect(body).toMatch(/t\.created_by\s*=\s*v_me/)
    expect(body).toMatch(/t\.assignee_id\s*=\s*v_me/)
    expect(body).toMatch(/can_access_task/)
  })

  it('sigue siendo el único camino de escritura: DEFINER y con los dos assert', () => {
    const { full, body } = extractFunction('reassign_task')
    expect(full).toMatch(/SECURITY DEFINER/)
    expect(body).toMatch(/assert_authenticated/)
    expect(body).toMatch(/assert_not_blocked/)
  })
})

describe('la rama nueva no concede lectura a un tercero por la puerta de al lado', () => {
  /**
   * Recorta el bloque `if public.is_standalone_task(...) then … elsif`, que es
   * exactamente la rama nueva. Todo lo que esté acá adentro es lo único que
   * puede conceder lectura, así que se audita entero.
   */
  function standaloneBranch(): string {
    const { body } = extractFunction('reassign_task')
    const match = body.match(
      /if\s+public\.is_standalone_task\s*\([\s\S]*?\n\s*elsif/,
    )
    if (match == null) {
      throw new Error(
        'No se encontró la rama `if public.is_standalone_task(...) then … elsif` en reassign_task. ' +
          'Si la estructura cambió, revisá a mano que la rama que concede lectura siga exigiendo que el llamante sea el creador.',
      )
    }
    return match[0]
  }

  it('sólo se activa para una tarea sin ficha (is_standalone_task)', () => {
    const { body } = extractFunction('reassign_task')
    expect(body).toMatch(/public\.is_standalone_task/)
  })

  it('y DENTRO de esa rama exige que el llamante sea el creador', () => {
    // Ésta es la cobertura explícita del intento de conceder lectura a un
    // tercero por la vía nueva: sin este guard, el responsable actual —que no
    // escribió el contenido— podría repartirlo. El comportamiento en vivo lo
    // asegura el bloque CHAT-7 de scripts/leak-guardrails-smoke.sql.
    const branch = standaloneBranch()
    expect(branch).toMatch(/v_me\s*<>\s*v_created_by/)
    expect(branch).toMatch(/raise exception/)
  })

  it('y que el destino sea alguien real del equipo, activo y no bloqueado', () => {
    const branch = standaloneBranch()
    expect(branch).toMatch(/public\.profiles/)
    expect(branch).toMatch(/p\.id\s*=\s*p_assignee_id/)
    expect(branch).toMatch(/is_active/)
    expect(branch).toMatch(/is_blocked/)
  })
})

describe('lo que esta migración NO tenía permitido tocar', () => {
  it('assignee_id NO volvió al GRANT UPDATE de tasks', () => {
    // La restricción dura de 20260904090000. Si vuelve, un
    // `PATCH /rest/v1/tasks` regala lectura otra vez y reassign_task pasa a
    // ser decorativa.
    const columns = extractGrantUpdate('tasks')
    expect(columns).not.toMatch(/assignee_id/)
    // …y las cuatro inocuas siguen abiertas (ninguna aparece en una policy).
    for (const col of ['title', 'description', 'due_at', 'status']) {
      expect(columns).toMatch(new RegExp(col))
    }
  })

  it('"tasks: leer" sigue con sus tres ramas y ninguna más', () => {
    // La tarea suelta no necesitó ninguna rama nueva: sin ficha,
    // can_access_task() es false, así que las otras dos ya dicen exactamente
    // "responsable + creador".
    const policy = extractPolicy('tasks: leer')
    expect(policy).toMatch(/assignee_id = auth\.uid\(\)/)
    expect(policy).toMatch(/created_by = auth\.uid\(\)/)
    expect(policy).toMatch(/can_access_task/)
    expect(policy).not.toMatch(/is_standalone_task/)
    // Sin rama admin/owner, que es la decisión original de 20260904010000.
    expect(policy).not.toMatch(/get_my_role/)
  })

  it('"tasks: insertar" no cambió — a la hora del INSERT toda tarea es todavía suelta', () => {
    const policy = extractPolicy('tasks: insertar')
    expect(policy).toMatch(/created_by = auth\.uid\(\)/)
    expect(policy).toMatch(/is_blocked/)
    expect(policy).not.toMatch(/is_standalone_task/)
  })

  it('create_chat_task sigue exigiendo membresía y validando al responsable', () => {
    const { body } = extractFunction('create_chat_task')
    expect(body).toMatch(/is_chat_member\s*\(\s*p_conversation_id\s*\)/)
    expect(body).toMatch(/chat_conversation_members/)
    expect(body).toMatch(/coalesce\(p_assignee_id, v_me\)/)
    expect(body).not.toMatch(/is_standalone_task/)
  })

  it('can_access_task sigue exigiendo ficha VIVA y creada por el remitente', () => {
    const { body } = extractFunction('can_access_task')
    expect(body).toMatch(/m\.deleted_at\s+is\s+null/)
    expect(body).toMatch(/t\.created_by\s*=\s*m\.sender_id/)
  })
})
