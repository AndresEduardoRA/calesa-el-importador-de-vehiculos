-- =============================================================================
-- 20260914120000 — Reafirmar el GRANT UPDATE angosto de las tres tablas de chat
-- -----------------------------------------------------------------------------
-- Mismo patrón que 20260912180000_tasks_column_update_grant_hardening.sql,
-- ahora sobre las tres tablas que ese commit (c8c30291) ya había sumado a
-- MANIFEST_COLUMN_UPDATE_GRANTS para "vigilar el mismo patrón en chat" sin
-- haber llegado a emitir su propio REVOKE/GRANT.
--
-- Estado correcto, tal como lo deja el squash
-- (20260907123007_remote_schema.sql): ningún GRANT UPDATE de TABLA para
-- `authenticated` sobre chat_conversation_members (línea 17204),
-- chat_conversations (17213) ni chat_messages (17226) — solo columna por
-- columna: chat_conversation_members.last_read_at (17209),
-- chat_conversations.name (17218) y .is_everyone (17222), chat_messages.body
-- (17231).
--
-- Verificado contra src/features/chat/ ANTES de escribir esto (los únicos
-- `.update()` directos de la app sobre estas tres tablas, recorridos uno por
-- uno): `markConversationRead` escribe `last_read_at`,
-- `renameConversation` escribe `name`, `editMessage` escribe `body`. Ninguno
-- toca una columna fuera de esa lista. `is_everyone` no se escribe desde
-- ningún `.update()` — nace en el INSERT de `create_chat_conversation` (RPC)
-- y de ahí en más es de solo lectura para la app — pero ya estaba en el
-- grant del squash, así que esta migración no la agrega ni la quita, solo
-- reafirma lo que ya había.
--
-- Igual que con `tasks`, el GRANT UPDATE ancho de tabla reapareció en la
-- base local por fuera de toda migración: se vio al regenerar
-- test/sql-parity/schema-snapshot.json el 2026-09-14, cuyo commit previo
-- (43aaece9) había capturado sin querer la lista completa de columnas de las
-- tres tablas — evidencia de que alguien corrió un GRANT ancho a mano contra
-- local, no de que el repo lo otorgara. Esta migración no corrige nada
-- commiteado —ningún archivo del repo otorga ese GRANT ancho—, AFIRMA el
-- estado correcto para que un `supabase db reset` lo reponga sin depender de
-- que nadie recuerde no volver a correr el GRANT ancho a mano otra vez.
-- =============================================================================

BEGIN;

REVOKE UPDATE ON TABLE "public"."chat_conversation_members" FROM "authenticated";
REVOKE UPDATE ON TABLE "public"."chat_conversations" FROM "authenticated";
REVOKE UPDATE ON TABLE "public"."chat_messages" FROM "authenticated";

GRANT UPDATE ("last_read_at") ON TABLE "public"."chat_conversation_members" TO "authenticated";

GRANT UPDATE ("name") ON TABLE "public"."chat_conversations" TO "authenticated";
GRANT UPDATE ("is_everyone") ON TABLE "public"."chat_conversations" TO "authenticated";

GRANT UPDATE ("body") ON TABLE "public"."chat_messages" TO "authenticated";

COMMIT;
