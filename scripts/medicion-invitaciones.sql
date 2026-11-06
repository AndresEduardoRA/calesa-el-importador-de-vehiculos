-- =============================================================================
-- Medición de `team_invitations` a escala (.claude/rules/escala.md §3; docs/DECISIONES.md, 2026-11-06, «alta sólo por invitación»).
--
-- QUÉ MIDE
--   Las cuatro lecturas que sostiene la tabla, con 50.000 invitaciones sembradas con la forma real (casi todas aceptadas o
--   revocadas, ~1 % pendientes: la tabla acumula historia):
--     A. EL LISTADO de Equipo, tal como lo manda PostgREST: pendientes, `created_at DESC, id DESC`, `.range(0,19)`, y la página
--        2; más el conteo exacto (`count: 'exact'`) que acompaña a cada página.
--     B. EL ALTA: «¿hay una pendiente para este correo?» (igualdad sobre `email`, la consulta de `auth_users_require_invitation`,
--        `handle_new_user` y `team_invitation_create`), con un correo que existe y con uno ausente.
--     C. ACEPTAR: la pendiente de un `user_id` (`_accept_team_invitation`).
--   Se miden COMO `authenticated` (un admin, con su JWT): la RLS agrega `has_permission('rbac.user_role.write')` y el candado de
--   bloqueo, y es lo que ve la aplicación; `B` y `C` corren dentro de funciones DEFINER (como `postgres`) y se miden así.
--
-- CÓMO CORRERLO
--   docker exec -i supabase_db_ip psql -U postgres -d postgres -X < scripts/medicion-invitaciones.sql
--   Todo adentro de BEGIN … ROLLBACK: no deja ni una fila. Otro volumen: -v n=100000. No correr con un e2e andando
--   (rbac-smoke y snapshot-freshness se miden sobre `supabase db reset`, no después de esto).
--
-- CÓMO SE LEE (el criterio de .claude/rules/escala.md §3)
--   Index Scan / Bitmap sobre el índice parcial esperado, SIN Seq Scan, sin `Rows Removed by Filter` y filas leídas ≈ devueltas,
--   buffers de una decena de páginas. «ANTES» = los mismos EXPLAIN con los índices parciales quitados (se miden AL FINAL: las
--   lecturas primero y las escrituras después, o las versiones viejas de las filas distorsionan el plan).
-- =============================================================================
\set ON_ERROR_STOP on
\if :{?n}
\else
  \set n 50000
\endif
\pset pager off
\timing off

BEGIN;

-- ── Siembra: 50.000 invitaciones con formas reales ─────────────────────────────────────────────────────────────────────
-- ~79 % aceptadas, ~20 % revocadas, ~1 % pendientes; tres roles base; fechas repartidas en tres años; una de cada tres lleva
-- user_id (las aceptadas). Los correos son todos distintos y en minúsculas (el CHECK).
INSERT INTO public.team_invitations (email, role_id, invited_by, user_id, status, created_at, last_sent_at, send_count, accepted_at, revoked_at)
SELECT 'med-' || g || '@example.com',
       (SELECT id FROM public.roles WHERE is_system ORDER BY "key" OFFSET (g % 3) LIMIT 1),
       (SELECT id FROM public.profiles WHERE role = 'admin' ORDER BY id LIMIT 1),
       NULL,
       CASE WHEN g % 100 = 0 THEN 'pending' WHEN g % 5 = 0 THEN 'revoked' ELSE 'accepted' END,
       now() - (g * interval '30 minutes'),
       now() - (g * interval '30 minutes'),
       1 + (g % 3),
       CASE WHEN g % 100 <> 0 AND g % 5 <> 0 THEN now() - (g * interval '30 minutes') + interval '5 minutes' END,
       CASE WHEN g % 100 <> 0 AND g % 5 = 0 THEN now() - (g * interval '30 minutes') + interval '1 hour' END
  FROM generate_series(1, :n) g;

ANALYZE public.team_invitations;

SELECT status, count(*) AS filas FROM public.team_invitations GROUP BY status ORDER BY status;

-- Un correo que existe (pendiente) y su fila, para B y C.
SELECT 'med-' || (:n / 2 / 100 * 100) || '@example.com' AS correo_pendiente \gset
SELECT 'med-' || (:n + 7) || '@example.com' AS correo_ausente \gset

-- ── Como un admin con su JWT ──────────────────────────────────────────────────────────────────────────────────────────
SELECT id AS admin_id FROM public.profiles WHERE role = 'admin' ORDER BY id LIMIT 1 \gset
SELECT set_config('request.jwt.claims', json_build_object('sub', :'admin_id', 'role', 'authenticated')::text, true);
SET LOCAL ROLE authenticated;

\echo
\echo '=== A1. LISTADO, página 1 (PostgREST: range(0,19)) ============================================================'
EXPLAIN (ANALYZE, BUFFERS, COSTS OFF)
SELECT id, email, role_id, invited_by, created_at, last_sent_at, send_count
  FROM public.team_invitations
 WHERE status = 'pending'
 ORDER BY created_at DESC, id DESC
 LIMIT 20 OFFSET 0;

\echo
\echo '=== A2. LISTADO, página 2 (range(20,39)) ======================================================================='
EXPLAIN (ANALYZE, BUFFERS, COSTS OFF)
SELECT id, email, role_id, invited_by, created_at, last_sent_at, send_count
  FROM public.team_invitations
 WHERE status = 'pending'
 ORDER BY created_at DESC, id DESC
 LIMIT 20 OFFSET 20;

\echo
\echo '=== A3. EL CONTEO EXACTO que acompaña a cada página (count: exact) ============================================='
EXPLAIN (ANALYZE, BUFFERS, COSTS OFF)
SELECT count(*) FROM public.team_invitations WHERE status = 'pending';

RESET ROLE;

\echo
\echo '=== B1. EL ALTA con un correo que tiene invitación pendiente (igualdad sobre email) ============================'
EXPLAIN (ANALYZE, BUFFERS, COSTS OFF)
SELECT 1 FROM public.team_invitations i WHERE i.status = 'pending' AND i.email = :'correo_pendiente';

\echo
\echo '=== B2. EL ALTA con un correo AUSENTE (el caso de Google no invitado) ========================================='
EXPLAIN (ANALYZE, BUFFERS, COSTS OFF)
SELECT 1 FROM public.team_invitations i WHERE i.status = 'pending' AND i.email = :'correo_ausente';

\echo
\echo '=== C. ACEPTAR: la pendiente de un user_id (con FOR UPDATE, como _accept_team_invitation) ======================'
UPDATE public.team_invitations SET user_id = (SELECT id FROM auth.users ORDER BY id LIMIT 1) WHERE email = :'correo_pendiente';
SELECT user_id AS uid FROM public.team_invitations WHERE email = :'correo_pendiente' \gset
EXPLAIN (ANALYZE, BUFFERS, COSTS OFF)
SELECT i.* FROM public.team_invitations i
 WHERE i.status = 'pending' AND (i.user_id = :'uid'::uuid OR (i.user_id IS NULL AND i.email = :'correo_pendiente'))
 ORDER BY i.created_at, i.id LIMIT 1 FOR UPDATE;

-- ── ANTES: sin los índices parciales (al final: las escrituras después de las lecturas) ───────────────────────────────────
DROP INDEX public.team_invitations_pending_order;
DROP INDEX public.team_invitations_pending_user;
DROP INDEX public.team_invitations_pending_email_key;
ANALYZE public.team_invitations;

SELECT set_config('request.jwt.claims', json_build_object('sub', :'admin_id', 'role', 'authenticated')::text, true);
SET LOCAL ROLE authenticated;

\echo
\echo '=== ANTES A1. LISTADO página 1, SIN los índices parciales ======================================================'
EXPLAIN (ANALYZE, BUFFERS, COSTS OFF)
SELECT id, email, role_id, invited_by, created_at, last_sent_at, send_count
  FROM public.team_invitations
 WHERE status = 'pending'
 ORDER BY created_at DESC, id DESC
 LIMIT 20 OFFSET 0;

RESET ROLE;

\echo
\echo '=== ANTES B1. EL ALTA con un correo pendiente, SIN el índice único parcial ====================================='
EXPLAIN (ANALYZE, BUFFERS, COSTS OFF)
SELECT 1 FROM public.team_invitations i WHERE i.status = 'pending' AND i.email = :'correo_pendiente';

ROLLBACK;
