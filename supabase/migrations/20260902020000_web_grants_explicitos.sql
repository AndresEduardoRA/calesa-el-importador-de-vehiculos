-- ════════════════════════════════════════════════════════════════════════════
-- Grants explícitos por vista, en vez de un privilegio por defecto
--
-- ⚠️  SE APLICA SOBRE LA BASE DE PRODUCCIÓN DEL CRM. Revisar antes.
--     Origen: ../elimportador-web/supabase/migrations/publico/ (el CRM es
--     el dueño del esquema). Ver docs/DECISIONES.md (2026-09-01).
--     Es una corrección de seguridad. Debe correrse DESPUÉS de 20260902010000.
--
-- El problema:
--
--   ALTER DEFAULT PRIVILEGES IN SCHEMA web GRANT SELECT ON TABLES TO anon;
--
-- Esa línea (migración 20260901000000, al final) hace que **cualquier tabla o
-- vista que alguien cree en el esquema `web` de ahora en adelante quede legible
-- desde internet**, sin que nadie lo decida y sin que nada avise. Basta con que
-- alguien haga un `create table web.borrador_precios` para depurar algo.
--
-- Una frontera de seguridad tiene que fallar cerrada. Esta migración la cierra:
-- se revoca el privilegio por defecto y se otorga `SELECT` vista por vista.
--
-- Costo asumido a conciencia: cada vista nueva de `web` necesita su GRANT a
-- mano. Si una vista nueva devuelve «permission denied for view», no es un bug
-- de PostgREST: falta el grant. Está anotado en docs/DECISIONES.md.
-- ════════════════════════════════════════════════════════════════════════════

SET search_path = '';

-- ── 1. Quitar el privilegio por defecto ─────────────────────────────────────
-- Tiene que ejecutarlo el MISMO rol que lo creó (postgres). Si esta migración
-- corre con otro rol, el ALTER no falla pero tampoco hace nada: verificalo con
-- la consulta del paso 4 antes de dar la migración por buena.
ALTER DEFAULT PRIVILEGES IN SCHEMA "web" REVOKE SELECT ON TABLES FROM "anon";
ALTER DEFAULT PRIVILEGES IN SCHEMA "web" REVOKE SELECT ON TABLES FROM "authenticated";

-- ── 2. Limpiar y volver a otorgar, vista por vista ──────────────────────────
REVOKE ALL ON ALL TABLES IN SCHEMA "web" FROM "anon", "authenticated";

-- Vitrina
GRANT SELECT ON "web"."vehiculos"          TO "anon", "authenticated", "service_role";
GRANT SELECT ON "web"."vehiculos_usa"      TO "anon", "authenticated", "service_role";
GRANT SELECT ON "web"."vehiculos_china"    TO "anon", "authenticated", "service_role";
GRANT SELECT ON "web"."vehiculos_oficina"  TO "anon", "authenticated", "service_role";
-- Equipo y configuración
GRANT SELECT ON "web"."asesores"           TO "anon", "authenticated", "service_role";
GRANT SELECT ON "web"."ajustes"            TO "anon", "authenticated", "service_role";
-- Contenido
GRANT SELECT ON "web"."guias"              TO "anon", "authenticated", "service_role";
GRANT SELECT ON "web"."faqs"               TO "anon", "authenticated", "service_role";
GRANT SELECT ON "web"."testimonios"        TO "anon", "authenticated", "service_role";

-- `service_role` conserva lo suyo por si alguna ruta de servidor lo necesita.
GRANT SELECT ON ALL TABLES IN SCHEMA "web" TO "service_role";

-- ── 3. Cerrar las tablas que introdujo la superficie web ────────────────────
-- Redundante a propósito sobre las ocho tablas que trajeron las migraciones
-- 20260901*. **No es un barrido de todo `public`**: un
--   REVOKE ALL ON ALL TABLES IN SCHEMA public FROM anon
-- podría romper lo poco que el CRM sirve sin sesión (su portada y su login), y
-- este repositorio no es quién para decidir eso. El resto del esquema se AUDITA
-- con la consulta del paso 4, que corre en CI: si aparece una fila, se resuelve
-- en el repositorio del CRM, no acá.
REVOKE ALL ON TABLE "public"."web_settings"         FROM "anon";
REVOKE ALL ON TABLE "public"."web_advisor_queue"    FROM "anon";
REVOKE ALL ON TABLE "public"."web_contact_requests" FROM "anon";
REVOKE ALL ON TABLE "public"."lead_portal_access"   FROM "anon";
REVOKE ALL ON TABLE "public"."web_articles"         FROM "anon";
REVOKE ALL ON TABLE "public"."web_faqs"             FROM "anon";
REVOKE ALL ON TABLE "public"."web_testimonials"     FROM "anon";
REVOKE ALL ON TABLE "public"."web_events"           FROM "anon";

-- ── 4. Verificación — DEBE devolver cero filas ──────────────────────────────
-- Esta consulta corre en CI (scripts/verificar-superficie.sh). Una sola fila
-- acá es un incidente, no un aviso.
--
--   select grantee, table_schema, table_name, privilege_type
--     from information_schema.role_table_grants
--    where grantee = 'anon' and table_schema <> 'web';
--
-- Y para confirmar que el privilegio por defecto quedó realmente revocado:
--
--   select defaclrole::regrole, defaclnamespace::regnamespace, defaclacl
--     from pg_default_acl
--    where defaclnamespace = 'web'::regnamespace;
--   -- no debe aparecer `anon=r/...` en defaclacl
