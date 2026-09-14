import { describe, expect, it } from 'vitest'

import { columnUpdateGrants } from '../../../../test/sql-parity/catalog'

/**
 * Guarda de regresión de
 * `20260914120000_chat_column_update_grant_hardening.sql`, mismo patrón que
 * `agenda/lib/standalone-task-scope.sql-parity.test.ts` tiene para `tasks`.
 *
 * Lo que vigila: que un `GRANT UPDATE` de TABLA (todas las columnas) para
 * `authenticated` no vuelva a aparecer en `chat_conversations`,
 * `chat_messages` ni `chat_conversation_members` por fuera de ninguna
 * migración — ya pasó una vez en la base local (evidencia al regenerar
 * `test/sql-parity/schema-snapshot.json` el 2026-09-14) y es exactamente el
 * agujero que `PATCH /rest/v1/<tabla>` explotaría si una columna que no
 * debería ser escribible directamente lo fuera.
 *
 * No necesita una base de datos levantada: lee el catálogo congelado en
 * `test/sql-parity/schema-snapshot.json` — ver la cabecera de
 * `test/sql-parity/catalog.ts`.
 */

describe('GRANT UPDATE por columna de las tres tablas de chat', () => {
  it('chat_conversation_members: solo last_read_at', () => {
    expect(columnUpdateGrants('chat_conversation_members')).toEqual([
      'last_read_at',
    ])
  })

  it('chat_conversations: solo is_everyone y name', () => {
    expect(columnUpdateGrants('chat_conversations')).toEqual([
      'is_everyone',
      'name',
    ])
  })

  it('chat_messages: solo body', () => {
    // deleted_at NO está acá a propósito: un `.update({ deleted_at })`
    // directo viola RLS siempre (ver el comment de `deleteMessage` en
    // message-actions.ts) — el borrado suave pasa por `delete_chat_message`,
    // SECURITY DEFINER, que no depende de este grant.
    expect(columnUpdateGrants('chat_messages')).toEqual(['body'])
  })
})
