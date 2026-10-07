-- =============================================================================
-- 20260912180000 — Reafirmar el GRANT UPDATE angosto de public.tasks
-- -----------------------------------------------------------------------------
-- Ningún archivo de este repo otorga un GRANT UPDATE de TABLA sobre
-- `public.tasks` a `authenticated`: la tabla se crea en la línea 10453 del
-- squash (20260907123007_remote_schema.sql), su grant explícito ahí (línea
-- 17515) es SELECT,INSERT,REFERENCES,DELETE,TRIGGER,TRUNCATE,MAINTAIN —sin
-- UPDATE—, y el UPDATE llega recién en cuatro GRANT por columna (líneas
-- 17520-17532: title, description, due_at, status). El
-- `ALTER DEFAULT PRIVILEGES ... ON TABLES TO authenticated` de la línea 17730
-- tampoco alcanza: sólo rige tablas creadas DESPUÉS de ese ALTER, y `tasks` ya
-- existe para entonces. Ningún seed toca privilegios.
--
-- Aun así, el GRANT UPDATE ancho de tabla reapareció dos veces en la base
-- local, por fuera de toda migración (alguien lo corrió a mano, vía Studio o
-- psql directo). Es exactamente la fuga que cerró
-- `20260904090000_tasks_assignee_no_writable.sql` (ver docs/DECISIONES.md,
-- 2026-09-04 — "Corrección: tasks.assignee_id no estaba Resuelto"):
-- `assignee_id` participa en `"tasks: leer"`, así que escribirla por
-- `PATCH /rest/v1/tasks` deja auto-asignarse una tarea para abrirse acceso,
-- saltando `reassign_task` —la única RPC que hace cumplir "reasignar no puede
-- conceder acceso" comparando el candidato contra la membresía real. Un GRANT
-- de tabla reabre esa puerta para `assignee_id` Y para `created_by`, `id`,
-- `created_at`, `deleted_at`: ninguna de esas tiene por qué ser escribible por
-- PATCH directo.
--
-- Esta migración no corrige nada que esté commiteado —lo que sigue ya era el
-- estado correcto—, AFIRMA el estado correcto para que un `supabase db reset`
-- lo reponga sin depender de que nadie recuerde no correr ese GRANT ancho a
-- mano otra vez. REVOKE apunta sólo al privilegio UPDATE de tabla: no toca
-- SELECT/INSERT/DELETE/etc. de `tasks`, y no toca ninguna otra tabla. Los
-- cuatro GRANT por columna son un no-op si ya estaban (heredados del squash);
-- si el ancho los había pisado, quedan repuestos.
--
-- Guarda de regresión: agenda/lib/standalone-task-scope.sql-parity.test.ts ya
-- afirma `columnUpdateGrants('tasks') === ['description','due_at','status',
-- 'title']` contra el catálogo real de Postgres (no contra el texto de esta
-- migración), así que un GRANT ancho futuro —desde cualquier fuente, no sólo
-- una migración— lo vuelve a agarrar.
-- =============================================================================

BEGIN;

REVOKE UPDATE ON TABLE "public"."tasks" FROM "authenticated";

GRANT UPDATE ("title") ON TABLE "public"."tasks" TO "authenticated";
GRANT UPDATE ("description") ON TABLE "public"."tasks" TO "authenticated";
GRANT UPDATE ("due_at") ON TABLE "public"."tasks" TO "authenticated";
GRANT UPDATE ("status") ON TABLE "public"."tasks" TO "authenticated";

COMMIT;
