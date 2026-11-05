-- Un usuario BLOQUEADO (`profiles.is_blocked`) no escribe ni lee nada por la API de PostgREST ni por Storage, salvo su propia
-- fila de `profiles` y el catálogo de venta (docs/DECISIONES.md, 2026-11-05, «el bloqueo en toda la API»; docs/PLAN.md, «RLS — 69
-- políticas de escritura más…»).
--
-- El problema. Hasta hoy al bloqueado sólo lo frenaba la interfaz (`requireProfile` → /bloqueado). La base le dejaba escribir, y
-- leer, con su sesión (el refresh token sigue vivo) llamando a PostgREST o a Storage directo. El inventario de 69 políticas que
-- dejó el arreglo de China y Oficina era un tercio del problema, porque sólo miraba `get_my_role()`. Medido en el catálogo de la
-- base local (`pg_policies`, `pg_proc`), no en el texto de las migraciones:
--   - 202 políticas de escritura permisivas `TO authenticated` que no nombran `is_blocked` (177 de `public`, 25 de
--     `storage.objects`): las 69, unas 98 que dan acceso por `has_permission()` (`my_permissions()` tampoco mira el bloqueo) y
--     unas 35 por propiedad (`created_by = auth.uid()`) o por un ayudante (`can_write_lead`, `owns_pipeline`…);
--   - 10 RPC SECURITY DEFINER que escriben sin llamar a `assert_not_blocked()` (saltan la RLS): las enumera el bloque de abajo.
--     Las otras ~130 que escriben ya lo llamaban;
--   - 171 políticas de lectura que no miran el bloqueo.
--
-- La forma. No se toca `get_my_role()` ni se reescribe ninguna política existente (docs/DECISIONES.md compara las tres):
--   (1) `get_my_role()` devolviendo NULL al bloqueado ABRIRÍA cuatro RPC (`grant_lead_portal_access`, `revoke_lead_portal_access`,
--       `confirm_web_contact`, `link_web_contact_to_lead`): su guarda es `<condición> AND get_my_role() NOT IN ('admin','owner')`
--       y con NULL no levanta. Y dejaría afuera todo lo que va por `has_permission()` y por propiedad;
--   (2) `ALTER POLICY` una por una son ~205 expresiones reescritas a mano, y una política permisiva nueva mañana nace abierta;
--   (3) esta migración: un CANDADO RESTRICTIVE por tabla, `TO authenticated`, que pide `NOT caller_is_blocked()`. Una política
--       RESTRICTIVE se suma con AND a las permisivas, así que cierra también las que se agreguen después, y para un usuario
--       activo es `true` (no cambia nada). Más el guardia `assert_not_blocked()` como primera sentencia de las 10 RPC.
--
-- Qué hace, por partes (todo en un solo BEGIN … COMMIT, con `lock_timeout` de 5 s):
--   1. `public.caller_is_blocked()`: `true` si `profiles.is_blocked`, o si no hay fila en `profiles` (el `true` de dealer y
--      China). DEFINER, para no recursar en la RLS de `profiles`. `REVOKE … FROM PUBLIC/anon`, `GRANT … TO authenticated`.
--   2. Un candado por cada COMANDO que alguna política permisiva ya abre, en cada tabla de `public` (166 políticas, 124 tablas):
--      `"<tabla>: no bloqueado"` FOR ALL donde están abiertos los cuatro comandos (74 tablas) y, si no,
--      `"<tabla>: no bloqueado (leer|insertar|editar|borrar)"` (92 políticas, 50 tablas). Así no se agrega ninguna política de
--      escritura a `shipments` ni a `shipment_vehicles` (F39 de `verify:leaks`: «ninguna política de escritura») ni se pone un
--      DELETE/ALL en las tablas que `phase-permanence` vigila. `profiles` deja leer la fila propia
--      (`id = auth.uid() OR NOT caller_is_blocked()`): `requireProfile` la lee para mandar a /bloqueado, y si la RLS la
--      escondiera el usuario entraría en un bucle de redirects a /auth/login. Editar y borrar no tienen excepción.
--      ⚠ La forma del candado es `(SELECT public.caller_is_blocked())::integer <> 1`, y cada pieza está medida (auto_explain sobre
--      la secuencia de `pnpm verify:demo`, que daba HTTP 500 a los 8 s en `verify:chain-scale`; con 2.053 vehículos):
--        · `NOT caller_is_blocked()` a secas se evalúa POR FILA dentro de la RLS, también en cada `EXISTS (… vehicles …)` de las
--          políticas de los hijos: `logistics_admin_operations_facts` pasó de 0,02 s a 33-38 s.
--        · `(SELECT …)` la evalúa UNA vez por sentencia (InitPlan). Pero `NOT (SELECT …)` tiene selectividad por defecto 0,5 (y la
--          llamada a secas, 0,67): con seis tablas con candado en un mismo join el estimado de filas se desploma a 1 y el planner
--          elige bucles anidados que son cuadráticos al tamaño real (la misma función: 0,02 s → 3 s; `chain_summary` con
--          `p_shipment_id = 'none'`: más de 8 s, el `statement_timeout`).
--        · `x <> 1` sobre un entero sin estadísticas tiene selectividad 0,995: el estimado de cada tabla queda como estaba. El
--          cast a entero es necesario: Postgres vuelve a plegar `x <> true` en `NOT x`.
--      Con esa forma `verify:chain-scale` queda como antes de la migración (ningún statement pasa de 1 s).
--      Única excepción, el candado de leer de `profiles`: lleva la llamada a secas, SIN `(SELECT …)`. «profiles: editar propio» y
--      «owner editar» consultan `profiles` en su WITH CHECK, y mientras el SELECT de `profiles` no tenía sublinks (era `true`)
--      Postgres no necesitaba expandirlo; con uno corta con 42P17 «infinite recursion detected in policy» y NADIE (tampoco un
--      dueño activo) edita un perfil: la sonda lo vio (`UPDATE profiles` daba `err:42P17`). `profiles` son decenas de filas.
--   3. Cuatro candados en `storage.objects` (`no_bloqueado_{leer,subir,modificar,borrar}`) para los nueve buckets. El de leer deja
--      pasar los tres buckets del catálogo de venta (`catalog`, `catalog-files`, `office`).
--   4. Las 10 RPC, `CREATE OR REPLACE` con el cuerpo que tienen hoy y `PERFORM public.assert_not_blocked();` como primera
--      sentencia: `grant_lead_portal_access`, `revoke_lead_portal_access`, `confirm_web_contact`, `link_web_contact_to_lead`,
--      `next_invoice_number`, `web_purge_old_events`, `web_anonymize_stale_contact_requests`, `web_expire_stale_requests`,
--      `trash_purge_due` y `trash_storage_gc_dispatch`. Misma firma, DEFINER, `search_path` y volatilidad. `assert_not_blocked()`
--      es transparente sin `auth.uid()`, así que pg_cron (`papelera-purgar`, los jobs `web_*`, el despacho de la GC) sigue igual.
--      `trash_storage_gc_dispatch` envuelve todo su cuerpo en `exception when others`: la guarda va ANTES de un bloque interno
--      con ese handler, si no se tragaría el 42501.
--
-- Qué NO cambia.
--   - `get_my_role()`, `has_permission()`, `my_permissions()` y las políticas permisivas existentes.
--   - El catálogo de venta (China, Oficina, dealer: `catalog_vehicles`, `catalog_vehicle_images`, `catalog_vehicle_files`,
--     `catalog_categories`, `office_vehicles`, `office_vehicle_images`, `dealer_vehicles`, `dealer_vehicle_images`, y los
--     buckets `catalog`, `catalog-files` y `office`): ni una política más. Su ESCRITURA ya la cierran sus propias políticas
--     (20261105120000, 20261105130000). Su LECTURA sigue abierta a un bloqueado por tres razones medidas: las sondas de China y
--     dealer afirman que un bloqueado lee; la Red 3 de `trash-policies.sql-parity.test.ts` prohíbe toda RESTRICTIVE en las
--     imágenes de China y Oficina; y bajo RLS un filtro que no es leakproof (`LIKE`, un `=` sobre un enum…) no puede ser condición
--     de índice si la tabla tiene una condición de seguridad que no se reduce a `true`, con lo que `search_dealer_vehicles` perdería
--     sus dos GIN trigram.
--   - `invoice_counters` y `storage_gc_queue`: ninguna política abre una puerta (los dos son sólo de las RPC y del servicio).
--   - La vitrina (`web.*`, vistas de postgres sin security_invoker: no pasan por RLS), `anon`, las funciones SECURITY DEFINER que
--     leen (`get_lead_phone(s)`, `get_vehicle_estimate`, `get_vehicle_margin`, las de esperas…: docs/rbac/README.md las excluye a
--     propósito, «denegar filas, no reventar consultas») y el push (`api/push/webhook` usa el cliente admin). Quedan como pendientes
--     en docs/PLAN.md, igual que seis RPC sin guarda alguna que cualquier autenticado ejecuta.
--   - Dueño, admin y asesor ACTIVOS: el candado es `true`. Un dueño bloqueado no se desbloquea solo (UPDATE directo ni
--     `set_user_blocked` lo frenan: el segundo ya llamaba al guardia), y otro dueño activo sí lo desbloquea.
--
-- El usuario sin fila en `profiles` cuenta como bloqueado en la RLS (`COALESCE(…, true)`), como en dealer y China, pero NO en
-- `assert_not_blocked()` (que lo deja pasar, a propósito: ver su comentario). Un usuario así no existe (Auth crea la fila).
--
-- Código. Depende de una lectura: `diagnoseZeroRows` (src/features/vehiculos/lib/update-failure.ts) decidía «papelera» cuando
-- no veía la fila del vehículo; con la lectura cerrada, a un bloqueado le diría «papelera» en vez de «tu cuenta está bloqueada».
-- Ahora mira el bloqueo primero y da lo mismo antes y después de esta migración. El resto del código funciona igual.
--
-- Idempotente: `DROP POLICY IF EXISTS` + `CREATE POLICY`, y `CREATE OR REPLACE FUNCTION`. Correrla dos veces deja lo mismo.
--
-- Bloqueos: `CREATE POLICY` toma ACCESS EXCLUSIVE sobre cada tabla hasta el COMMIT (125 tablas). Con `lock_timeout` de 5 s falla
-- limpia (y se revierte entera) si una transacción larga la tiene, en vez de encolar a la app detrás del lock. Se reintenta.
--
-- Comprobación de sólo lectura, después (docs/despliegue-repuestos.md): candados 0 → 170, y cero puertas abiertas sin candado.
--
-- Rollback: `DROP POLICY` de los 170 candados (se generan con el SELECT de docs/despliegue-repuestos.md), y
-- `DROP FUNCTION public.caller_is_blocked()` DESPUÉS de las políticas. Las 10 RPC: el mismo `CREATE OR REPLACE` sin la línea
-- `PERFORM public.assert_not_blocked();` (para un no bloqueado la línea es transparente: se puede dejar).


BEGIN;

SET LOCAL lock_timeout = '5s';

-- ── El ayudante ─────────────────────────────────────────────────────────────

CREATE OR REPLACE FUNCTION public.caller_is_blocked()
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path TO 'public'
AS $function$
  select coalesce((select p.is_blocked from public.profiles p where p.id = auth.uid()), true)
$function$;

REVOKE ALL ON FUNCTION public.caller_is_blocked() FROM PUBLIC;
REVOKE ALL ON FUNCTION public.caller_is_blocked() FROM anon;
GRANT EXECUTE ON FUNCTION public.caller_is_blocked() TO authenticated;

COMMENT ON FUNCTION public.caller_is_blocked() IS 'true si quien llama tiene profiles.is_blocked, o si no tiene fila en profiles. Es el predicado de los candados RESTRICTIVE «no bloqueado» de 20261105140000 (docs/DECISIONES.md, 2026-11-05). DEFINER para no recursar en la RLS de profiles. No levanta nada: una política tiene que negar filas, no reventar la consulta. assert_not_blocked() es la otra mitad (la de las RPC): ésa levanta 42501 y es transparente sin usuario.';

-- ── Los candados de las tablas de public ────────────────────────────────────────

DROP POLICY IF EXISTS "app_settings: no bloqueado (leer)" ON public.app_settings;
CREATE POLICY "app_settings: no bloqueado (leer)" ON public.app_settings
  AS RESTRICTIVE FOR SELECT TO authenticated
  USING ((SELECT public.caller_is_blocked())::integer <> 1);

DROP POLICY IF EXISTS "app_settings: no bloqueado (editar)" ON public.app_settings;
CREATE POLICY "app_settings: no bloqueado (editar)" ON public.app_settings
  AS RESTRICTIVE FOR UPDATE TO authenticated
  USING ((SELECT public.caller_is_blocked())::integer <> 1);

DROP POLICY IF EXISTS "audit_logs: no bloqueado (leer)" ON public.audit_logs;
CREATE POLICY "audit_logs: no bloqueado (leer)" ON public.audit_logs
  AS RESTRICTIVE FOR SELECT TO authenticated
  USING ((SELECT public.caller_is_blocked())::integer <> 1);

DROP POLICY IF EXISTS "chat_conversation_members: no bloqueado" ON public.chat_conversation_members;
CREATE POLICY "chat_conversation_members: no bloqueado" ON public.chat_conversation_members
  AS RESTRICTIVE FOR ALL TO authenticated
  USING ((SELECT public.caller_is_blocked())::integer <> 1);

DROP POLICY IF EXISTS "chat_conversations: no bloqueado" ON public.chat_conversations;
CREATE POLICY "chat_conversations: no bloqueado" ON public.chat_conversations
  AS RESTRICTIVE FOR ALL TO authenticated
  USING ((SELECT public.caller_is_blocked())::integer <> 1);

DROP POLICY IF EXISTS "chat_messages: no bloqueado" ON public.chat_messages;
CREATE POLICY "chat_messages: no bloqueado" ON public.chat_messages
  AS RESTRICTIVE FOR ALL TO authenticated
  USING ((SELECT public.caller_is_blocked())::integer <> 1);

DROP POLICY IF EXISTS "china_commission_rates: no bloqueado" ON public.china_commission_rates;
CREATE POLICY "china_commission_rates: no bloqueado" ON public.china_commission_rates
  AS RESTRICTIVE FOR ALL TO authenticated
  USING ((SELECT public.caller_is_blocked())::integer <> 1);

DROP POLICY IF EXISTS "china_document_types: no bloqueado" ON public.china_document_types;
CREATE POLICY "china_document_types: no bloqueado" ON public.china_document_types
  AS RESTRICTIVE FOR ALL TO authenticated
  USING ((SELECT public.caller_is_blocked())::integer <> 1);

DROP POLICY IF EXISTS "china_quote_units: no bloqueado (leer)" ON public.china_quote_units;
CREATE POLICY "china_quote_units: no bloqueado (leer)" ON public.china_quote_units
  AS RESTRICTIVE FOR SELECT TO authenticated
  USING ((SELECT public.caller_is_blocked())::integer <> 1);

DROP POLICY IF EXISTS "china_unit_documents: no bloqueado (leer)" ON public.china_unit_documents;
CREATE POLICY "china_unit_documents: no bloqueado (leer)" ON public.china_unit_documents
  AS RESTRICTIVE FOR SELECT TO authenticated
  USING ((SELECT public.caller_is_blocked())::integer <> 1);

DROP POLICY IF EXISTS "china_unit_documents: no bloqueado (insertar)" ON public.china_unit_documents;
CREATE POLICY "china_unit_documents: no bloqueado (insertar)" ON public.china_unit_documents
  AS RESTRICTIVE FOR INSERT TO authenticated
  WITH CHECK ((SELECT public.caller_is_blocked())::integer <> 1);

DROP POLICY IF EXISTS "china_unit_documents: no bloqueado (editar)" ON public.china_unit_documents;
CREATE POLICY "china_unit_documents: no bloqueado (editar)" ON public.china_unit_documents
  AS RESTRICTIVE FOR UPDATE TO authenticated
  USING ((SELECT public.caller_is_blocked())::integer <> 1);

DROP POLICY IF EXISTS "china_unit_state_allowed_roles: no bloqueado (leer)" ON public.china_unit_state_allowed_roles;
CREATE POLICY "china_unit_state_allowed_roles: no bloqueado (leer)" ON public.china_unit_state_allowed_roles
  AS RESTRICTIVE FOR SELECT TO authenticated
  USING ((SELECT public.caller_is_blocked())::integer <> 1);

DROP POLICY IF EXISTS "china_unit_state_history: no bloqueado (leer)" ON public.china_unit_state_history;
CREATE POLICY "china_unit_state_history: no bloqueado (leer)" ON public.china_unit_state_history
  AS RESTRICTIVE FOR SELECT TO authenticated
  USING ((SELECT public.caller_is_blocked())::integer <> 1);

DROP POLICY IF EXISTS "china_unit_state_requirements: no bloqueado" ON public.china_unit_state_requirements;
CREATE POLICY "china_unit_state_requirements: no bloqueado" ON public.china_unit_state_requirements
  AS RESTRICTIVE FOR ALL TO authenticated
  USING ((SELECT public.caller_is_blocked())::integer <> 1);

DROP POLICY IF EXISTS "china_unit_state_transitions: no bloqueado (leer)" ON public.china_unit_state_transitions;
CREATE POLICY "china_unit_state_transitions: no bloqueado (leer)" ON public.china_unit_state_transitions
  AS RESTRICTIVE FOR SELECT TO authenticated
  USING ((SELECT public.caller_is_blocked())::integer <> 1);

DROP POLICY IF EXISTS "china_unit_state_transitions: no bloqueado (insertar)" ON public.china_unit_state_transitions;
CREATE POLICY "china_unit_state_transitions: no bloqueado (insertar)" ON public.china_unit_state_transitions
  AS RESTRICTIVE FOR INSERT TO authenticated
  WITH CHECK ((SELECT public.caller_is_blocked())::integer <> 1);

DROP POLICY IF EXISTS "china_unit_state_transitions: no bloqueado (borrar)" ON public.china_unit_state_transitions;
CREATE POLICY "china_unit_state_transitions: no bloqueado (borrar)" ON public.china_unit_state_transitions
  AS RESTRICTIVE FOR DELETE TO authenticated
  USING ((SELECT public.caller_is_blocked())::integer <> 1);

DROP POLICY IF EXISTS "china_unit_states: no bloqueado" ON public.china_unit_states;
CREATE POLICY "china_unit_states: no bloqueado" ON public.china_unit_states
  AS RESTRICTIVE FOR ALL TO authenticated
  USING ((SELECT public.caller_is_blocked())::integer <> 1);

DROP POLICY IF EXISTS "china_unit_transport: no bloqueado (leer)" ON public.china_unit_transport;
CREATE POLICY "china_unit_transport: no bloqueado (leer)" ON public.china_unit_transport
  AS RESTRICTIVE FOR SELECT TO authenticated
  USING ((SELECT public.caller_is_blocked())::integer <> 1);

DROP POLICY IF EXISTS "china_unit_transport: no bloqueado (insertar)" ON public.china_unit_transport;
CREATE POLICY "china_unit_transport: no bloqueado (insertar)" ON public.china_unit_transport
  AS RESTRICTIVE FOR INSERT TO authenticated
  WITH CHECK ((SELECT public.caller_is_blocked())::integer <> 1);

DROP POLICY IF EXISTS "china_unit_transport: no bloqueado (editar)" ON public.china_unit_transport;
CREATE POLICY "china_unit_transport: no bloqueado (editar)" ON public.china_unit_transport
  AS RESTRICTIVE FOR UPDATE TO authenticated
  USING ((SELECT public.caller_is_blocked())::integer <> 1);

DROP POLICY IF EXISTS "china_units: no bloqueado (leer)" ON public.china_units;
CREATE POLICY "china_units: no bloqueado (leer)" ON public.china_units
  AS RESTRICTIVE FOR SELECT TO authenticated
  USING ((SELECT public.caller_is_blocked())::integer <> 1);

DROP POLICY IF EXISTS "china_units: no bloqueado (editar)" ON public.china_units;
CREATE POLICY "china_units: no bloqueado (editar)" ON public.china_units
  AS RESTRICTIVE FOR UPDATE TO authenticated
  USING ((SELECT public.caller_is_blocked())::integer <> 1);

DROP POLICY IF EXISTS "contact_categories: no bloqueado" ON public.contact_categories;
CREATE POLICY "contact_categories: no bloqueado" ON public.contact_categories
  AS RESTRICTIVE FOR ALL TO authenticated
  USING ((SELECT public.caller_is_blocked())::integer <> 1);

DROP POLICY IF EXISTS "contact_companies: no bloqueado" ON public.contact_companies;
CREATE POLICY "contact_companies: no bloqueado" ON public.contact_companies
  AS RESTRICTIVE FOR ALL TO authenticated
  USING ((SELECT public.caller_is_blocked())::integer <> 1);

DROP POLICY IF EXISTS "contact_company_categories: no bloqueado" ON public.contact_company_categories;
CREATE POLICY "contact_company_categories: no bloqueado" ON public.contact_company_categories
  AS RESTRICTIVE FOR ALL TO authenticated
  USING ((SELECT public.caller_is_blocked())::integer <> 1);

DROP POLICY IF EXISTS "contact_people: no bloqueado" ON public.contact_people;
CREATE POLICY "contact_people: no bloqueado" ON public.contact_people
  AS RESTRICTIVE FOR ALL TO authenticated
  USING ((SELECT public.caller_is_blocked())::integer <> 1);

DROP POLICY IF EXISTS "contact_person_categories: no bloqueado" ON public.contact_person_categories;
CREATE POLICY "contact_person_categories: no bloqueado" ON public.contact_person_categories
  AS RESTRICTIVE FOR ALL TO authenticated
  USING ((SELECT public.caller_is_blocked())::integer <> 1);

DROP POLICY IF EXISTS "customs_declaration_vehicles: no bloqueado" ON public.customs_declaration_vehicles;
CREATE POLICY "customs_declaration_vehicles: no bloqueado" ON public.customs_declaration_vehicles
  AS RESTRICTIVE FOR ALL TO authenticated
  USING ((SELECT public.caller_is_blocked())::integer <> 1);

DROP POLICY IF EXISTS "customs_declarations: no bloqueado" ON public.customs_declarations;
CREATE POLICY "customs_declarations: no bloqueado" ON public.customs_declarations
  AS RESTRICTIVE FOR ALL TO authenticated
  USING ((SELECT public.caller_is_blocked())::integer <> 1);

DROP POLICY IF EXISTS "document_types: no bloqueado" ON public.document_types;
CREATE POLICY "document_types: no bloqueado" ON public.document_types
  AS RESTRICTIVE FOR ALL TO authenticated
  USING ((SELECT public.caller_is_blocked())::integer <> 1);

DROP POLICY IF EXISTS "event_recipients: no bloqueado (leer)" ON public.event_recipients;
CREATE POLICY "event_recipients: no bloqueado (leer)" ON public.event_recipients
  AS RESTRICTIVE FOR SELECT TO authenticated
  USING ((SELECT public.caller_is_blocked())::integer <> 1);

DROP POLICY IF EXISTS "event_recipients: no bloqueado (insertar)" ON public.event_recipients;
CREATE POLICY "event_recipients: no bloqueado (insertar)" ON public.event_recipients
  AS RESTRICTIVE FOR INSERT TO authenticated
  WITH CHECK ((SELECT public.caller_is_blocked())::integer <> 1);

DROP POLICY IF EXISTS "event_recipients: no bloqueado (borrar)" ON public.event_recipients;
CREATE POLICY "event_recipients: no bloqueado (borrar)" ON public.event_recipients
  AS RESTRICTIVE FOR DELETE TO authenticated
  USING ((SELECT public.caller_is_blocked())::integer <> 1);

DROP POLICY IF EXISTS "events: no bloqueado" ON public.events;
CREATE POLICY "events: no bloqueado" ON public.events
  AS RESTRICTIVE FOR ALL TO authenticated
  USING ((SELECT public.caller_is_blocked())::integer <> 1);

DROP POLICY IF EXISTS "expense_categories: no bloqueado" ON public.expense_categories;
CREATE POLICY "expense_categories: no bloqueado" ON public.expense_categories
  AS RESTRICTIVE FOR ALL TO authenticated
  USING ((SELECT public.caller_is_blocked())::integer <> 1);

DROP POLICY IF EXISTS "flow_settings: no bloqueado (leer)" ON public.flow_settings;
CREATE POLICY "flow_settings: no bloqueado (leer)" ON public.flow_settings
  AS RESTRICTIVE FOR SELECT TO authenticated
  USING ((SELECT public.caller_is_blocked())::integer <> 1);

DROP POLICY IF EXISTS "flow_transport_carriers: no bloqueado (leer)" ON public.flow_transport_carriers;
CREATE POLICY "flow_transport_carriers: no bloqueado (leer)" ON public.flow_transport_carriers
  AS RESTRICTIVE FOR SELECT TO authenticated
  USING ((SELECT public.caller_is_blocked())::integer <> 1);

DROP POLICY IF EXISTS "flow_transport_ports: no bloqueado (leer)" ON public.flow_transport_ports;
CREATE POLICY "flow_transport_ports: no bloqueado (leer)" ON public.flow_transport_ports
  AS RESTRICTIVE FOR SELECT TO authenticated
  USING ((SELECT public.caller_is_blocked())::integer <> 1);

DROP POLICY IF EXISTS "follow_ups: no bloqueado" ON public.follow_ups;
CREATE POLICY "follow_ups: no bloqueado" ON public.follow_ups
  AS RESTRICTIVE FOR ALL TO authenticated
  USING ((SELECT public.caller_is_blocked())::integer <> 1);

DROP POLICY IF EXISTS "help_link_hidden: no bloqueado" ON public.help_link_hidden;
CREATE POLICY "help_link_hidden: no bloqueado" ON public.help_link_hidden
  AS RESTRICTIVE FOR ALL TO authenticated
  USING ((SELECT public.caller_is_blocked())::integer <> 1);

DROP POLICY IF EXISTS "help_links: no bloqueado" ON public.help_links;
CREATE POLICY "help_links: no bloqueado" ON public.help_links
  AS RESTRICTIVE FOR ALL TO authenticated
  USING ((SELECT public.caller_is_blocked())::integer <> 1);

DROP POLICY IF EXISTS "lead_advisors: no bloqueado" ON public.lead_advisors;
CREATE POLICY "lead_advisors: no bloqueado" ON public.lead_advisors
  AS RESTRICTIVE FOR ALL TO authenticated
  USING ((SELECT public.caller_is_blocked())::integer <> 1);

DROP POLICY IF EXISTS "lead_favorites: no bloqueado (leer)" ON public.lead_favorites;
CREATE POLICY "lead_favorites: no bloqueado (leer)" ON public.lead_favorites
  AS RESTRICTIVE FOR SELECT TO authenticated
  USING ((SELECT public.caller_is_blocked())::integer <> 1);

DROP POLICY IF EXISTS "lead_favorites: no bloqueado (insertar)" ON public.lead_favorites;
CREATE POLICY "lead_favorites: no bloqueado (insertar)" ON public.lead_favorites
  AS RESTRICTIVE FOR INSERT TO authenticated
  WITH CHECK ((SELECT public.caller_is_blocked())::integer <> 1);

DROP POLICY IF EXISTS "lead_favorites: no bloqueado (borrar)" ON public.lead_favorites;
CREATE POLICY "lead_favorites: no bloqueado (borrar)" ON public.lead_favorites
  AS RESTRICTIVE FOR DELETE TO authenticated
  USING ((SELECT public.caller_is_blocked())::integer <> 1);

DROP POLICY IF EXISTS "lead_origins: no bloqueado" ON public.lead_origins;
CREATE POLICY "lead_origins: no bloqueado" ON public.lead_origins
  AS RESTRICTIVE FOR ALL TO authenticated
  USING ((SELECT public.caller_is_blocked())::integer <> 1);

DROP POLICY IF EXISTS "lead_phones: no bloqueado" ON public.lead_phones;
CREATE POLICY "lead_phones: no bloqueado" ON public.lead_phones
  AS RESTRICTIVE FOR ALL TO authenticated
  USING ((SELECT public.caller_is_blocked())::integer <> 1);

DROP POLICY IF EXISTS "lead_portal_access: no bloqueado (leer)" ON public.lead_portal_access;
CREATE POLICY "lead_portal_access: no bloqueado (leer)" ON public.lead_portal_access
  AS RESTRICTIVE FOR SELECT TO authenticated
  USING ((SELECT public.caller_is_blocked())::integer <> 1);

DROP POLICY IF EXISTS "lead_strikethroughs: no bloqueado (leer)" ON public.lead_strikethroughs;
CREATE POLICY "lead_strikethroughs: no bloqueado (leer)" ON public.lead_strikethroughs
  AS RESTRICTIVE FOR SELECT TO authenticated
  USING ((SELECT public.caller_is_blocked())::integer <> 1);

DROP POLICY IF EXISTS "lead_strikethroughs: no bloqueado (insertar)" ON public.lead_strikethroughs;
CREATE POLICY "lead_strikethroughs: no bloqueado (insertar)" ON public.lead_strikethroughs
  AS RESTRICTIVE FOR INSERT TO authenticated
  WITH CHECK ((SELECT public.caller_is_blocked())::integer <> 1);

DROP POLICY IF EXISTS "lead_strikethroughs: no bloqueado (borrar)" ON public.lead_strikethroughs;
CREATE POLICY "lead_strikethroughs: no bloqueado (borrar)" ON public.lead_strikethroughs
  AS RESTRICTIVE FOR DELETE TO authenticated
  USING ((SELECT public.caller_is_blocked())::integer <> 1);

DROP POLICY IF EXISTS "lead_tag_assignments: no bloqueado (leer)" ON public.lead_tag_assignments;
CREATE POLICY "lead_tag_assignments: no bloqueado (leer)" ON public.lead_tag_assignments
  AS RESTRICTIVE FOR SELECT TO authenticated
  USING ((SELECT public.caller_is_blocked())::integer <> 1);

DROP POLICY IF EXISTS "lead_tag_assignments: no bloqueado (insertar)" ON public.lead_tag_assignments;
CREATE POLICY "lead_tag_assignments: no bloqueado (insertar)" ON public.lead_tag_assignments
  AS RESTRICTIVE FOR INSERT TO authenticated
  WITH CHECK ((SELECT public.caller_is_blocked())::integer <> 1);

DROP POLICY IF EXISTS "lead_tag_assignments: no bloqueado (borrar)" ON public.lead_tag_assignments;
CREATE POLICY "lead_tag_assignments: no bloqueado (borrar)" ON public.lead_tag_assignments
  AS RESTRICTIVE FOR DELETE TO authenticated
  USING ((SELECT public.caller_is_blocked())::integer <> 1);

DROP POLICY IF EXISTS "lead_tags: no bloqueado" ON public.lead_tags;
CREATE POLICY "lead_tags: no bloqueado" ON public.lead_tags
  AS RESTRICTIVE FOR ALL TO authenticated
  USING ((SELECT public.caller_is_blocked())::integer <> 1);

DROP POLICY IF EXISTS "leads: no bloqueado" ON public.leads;
CREATE POLICY "leads: no bloqueado" ON public.leads
  AS RESTRICTIVE FOR ALL TO authenticated
  USING ((SELECT public.caller_is_blocked())::integer <> 1);

DROP POLICY IF EXISTS "notifications: no bloqueado (leer)" ON public.notifications;
CREATE POLICY "notifications: no bloqueado (leer)" ON public.notifications
  AS RESTRICTIVE FOR SELECT TO authenticated
  USING ((SELECT public.caller_is_blocked())::integer <> 1);

DROP POLICY IF EXISTS "opportunities: no bloqueado" ON public.opportunities;
CREATE POLICY "opportunities: no bloqueado" ON public.opportunities
  AS RESTRICTIVE FOR ALL TO authenticated
  USING ((SELECT public.caller_is_blocked())::integer <> 1);

DROP POLICY IF EXISTS "opportunity_state_history: no bloqueado (leer)" ON public.opportunity_state_history;
CREATE POLICY "opportunity_state_history: no bloqueado (leer)" ON public.opportunity_state_history
  AS RESTRICTIVE FOR SELECT TO authenticated
  USING ((SELECT public.caller_is_blocked())::integer <> 1);

DROP POLICY IF EXISTS "part_box_sizes: no bloqueado" ON public.part_box_sizes;
CREATE POLICY "part_box_sizes: no bloqueado" ON public.part_box_sizes
  AS RESTRICTIVE FOR ALL TO authenticated
  USING ((SELECT public.caller_is_blocked())::integer <> 1);

DROP POLICY IF EXISTS "part_conditions: no bloqueado" ON public.part_conditions;
CREATE POLICY "part_conditions: no bloqueado" ON public.part_conditions
  AS RESTRICTIVE FOR ALL TO authenticated
  USING ((SELECT public.caller_is_blocked())::integer <> 1);

DROP POLICY IF EXISTS "part_document_types: no bloqueado" ON public.part_document_types;
CREATE POLICY "part_document_types: no bloqueado" ON public.part_document_types
  AS RESTRICTIVE FOR ALL TO authenticated
  USING ((SELECT public.caller_is_blocked())::integer <> 1);

DROP POLICY IF EXISTS "part_item_documents: no bloqueado (leer)" ON public.part_item_documents;
CREATE POLICY "part_item_documents: no bloqueado (leer)" ON public.part_item_documents
  AS RESTRICTIVE FOR SELECT TO authenticated
  USING ((SELECT public.caller_is_blocked())::integer <> 1);

DROP POLICY IF EXISTS "part_item_documents: no bloqueado (insertar)" ON public.part_item_documents;
CREATE POLICY "part_item_documents: no bloqueado (insertar)" ON public.part_item_documents
  AS RESTRICTIVE FOR INSERT TO authenticated
  WITH CHECK ((SELECT public.caller_is_blocked())::integer <> 1);

DROP POLICY IF EXISTS "part_item_documents: no bloqueado (editar)" ON public.part_item_documents;
CREATE POLICY "part_item_documents: no bloqueado (editar)" ON public.part_item_documents
  AS RESTRICTIVE FOR UPDATE TO authenticated
  USING ((SELECT public.caller_is_blocked())::integer <> 1);

DROP POLICY IF EXISTS "part_item_notes: no bloqueado (leer)" ON public.part_item_notes;
CREATE POLICY "part_item_notes: no bloqueado (leer)" ON public.part_item_notes
  AS RESTRICTIVE FOR SELECT TO authenticated
  USING ((SELECT public.caller_is_blocked())::integer <> 1);

DROP POLICY IF EXISTS "part_item_notes: no bloqueado (insertar)" ON public.part_item_notes;
CREATE POLICY "part_item_notes: no bloqueado (insertar)" ON public.part_item_notes
  AS RESTRICTIVE FOR INSERT TO authenticated
  WITH CHECK ((SELECT public.caller_is_blocked())::integer <> 1);

DROP POLICY IF EXISTS "part_item_notes: no bloqueado (editar)" ON public.part_item_notes;
CREATE POLICY "part_item_notes: no bloqueado (editar)" ON public.part_item_notes
  AS RESTRICTIVE FOR UPDATE TO authenticated
  USING ((SELECT public.caller_is_blocked())::integer <> 1);

DROP POLICY IF EXISTS "part_item_state_history: no bloqueado (leer)" ON public.part_item_state_history;
CREATE POLICY "part_item_state_history: no bloqueado (leer)" ON public.part_item_state_history
  AS RESTRICTIVE FOR SELECT TO authenticated
  USING ((SELECT public.caller_is_blocked())::integer <> 1);

DROP POLICY IF EXISTS "part_items: no bloqueado (leer)" ON public.part_items;
CREATE POLICY "part_items: no bloqueado (leer)" ON public.part_items
  AS RESTRICTIVE FOR SELECT TO authenticated
  USING ((SELECT public.caller_is_blocked())::integer <> 1);

DROP POLICY IF EXISTS "part_items: no bloqueado (insertar)" ON public.part_items;
CREATE POLICY "part_items: no bloqueado (insertar)" ON public.part_items
  AS RESTRICTIVE FOR INSERT TO authenticated
  WITH CHECK ((SELECT public.caller_is_blocked())::integer <> 1);

DROP POLICY IF EXISTS "part_items: no bloqueado (editar)" ON public.part_items;
CREATE POLICY "part_items: no bloqueado (editar)" ON public.part_items
  AS RESTRICTIVE FOR UPDATE TO authenticated
  USING ((SELECT public.caller_is_blocked())::integer <> 1);

DROP POLICY IF EXISTS "part_logistics_brackets: no bloqueado" ON public.part_logistics_brackets;
CREATE POLICY "part_logistics_brackets: no bloqueado" ON public.part_logistics_brackets
  AS RESTRICTIVE FOR ALL TO authenticated
  USING ((SELECT public.caller_is_blocked())::integer <> 1);

DROP POLICY IF EXISTS "part_origin_countries: no bloqueado" ON public.part_origin_countries;
CREATE POLICY "part_origin_countries: no bloqueado" ON public.part_origin_countries
  AS RESTRICTIVE FOR ALL TO authenticated
  USING ((SELECT public.caller_is_blocked())::integer <> 1);

DROP POLICY IF EXISTS "part_project_payments: no bloqueado" ON public.part_project_payments;
CREATE POLICY "part_project_payments: no bloqueado" ON public.part_project_payments
  AS RESTRICTIVE FOR ALL TO authenticated
  USING ((SELECT public.caller_is_blocked())::integer <> 1);

DROP POLICY IF EXISTS "part_projects: no bloqueado (leer)" ON public.part_projects;
CREATE POLICY "part_projects: no bloqueado (leer)" ON public.part_projects
  AS RESTRICTIVE FOR SELECT TO authenticated
  USING ((SELECT public.caller_is_blocked())::integer <> 1);

DROP POLICY IF EXISTS "part_projects: no bloqueado (insertar)" ON public.part_projects;
CREATE POLICY "part_projects: no bloqueado (insertar)" ON public.part_projects
  AS RESTRICTIVE FOR INSERT TO authenticated
  WITH CHECK ((SELECT public.caller_is_blocked())::integer <> 1);

DROP POLICY IF EXISTS "part_projects: no bloqueado (editar)" ON public.part_projects;
CREATE POLICY "part_projects: no bloqueado (editar)" ON public.part_projects
  AS RESTRICTIVE FOR UPDATE TO authenticated
  USING ((SELECT public.caller_is_blocked())::integer <> 1);

DROP POLICY IF EXISTS "part_purchases: no bloqueado" ON public.part_purchases;
CREATE POLICY "part_purchases: no bloqueado" ON public.part_purchases
  AS RESTRICTIVE FOR ALL TO authenticated
  USING ((SELECT public.caller_is_blocked())::integer <> 1);

DROP POLICY IF EXISTS "part_quote_lines: no bloqueado" ON public.part_quote_lines;
CREATE POLICY "part_quote_lines: no bloqueado" ON public.part_quote_lines
  AS RESTRICTIVE FOR ALL TO authenticated
  USING ((SELECT public.caller_is_blocked())::integer <> 1);

DROP POLICY IF EXISTS "part_quote_settings: no bloqueado (leer)" ON public.part_quote_settings;
CREATE POLICY "part_quote_settings: no bloqueado (leer)" ON public.part_quote_settings
  AS RESTRICTIVE FOR SELECT TO authenticated
  USING ((SELECT public.caller_is_blocked())::integer <> 1);

DROP POLICY IF EXISTS "part_quote_settings: no bloqueado (insertar)" ON public.part_quote_settings;
CREATE POLICY "part_quote_settings: no bloqueado (insertar)" ON public.part_quote_settings
  AS RESTRICTIVE FOR INSERT TO authenticated
  WITH CHECK ((SELECT public.caller_is_blocked())::integer <> 1);

DROP POLICY IF EXISTS "part_quotes: no bloqueado (leer)" ON public.part_quotes;
CREATE POLICY "part_quotes: no bloqueado (leer)" ON public.part_quotes
  AS RESTRICTIVE FOR SELECT TO authenticated
  USING ((SELECT public.caller_is_blocked())::integer <> 1);

DROP POLICY IF EXISTS "part_quotes: no bloqueado (editar)" ON public.part_quotes;
CREATE POLICY "part_quotes: no bloqueado (editar)" ON public.part_quotes
  AS RESTRICTIVE FOR UPDATE TO authenticated
  USING ((SELECT public.caller_is_blocked())::integer <> 1);

DROP POLICY IF EXISTS "part_quotes: no bloqueado (borrar)" ON public.part_quotes;
CREATE POLICY "part_quotes: no bloqueado (borrar)" ON public.part_quotes
  AS RESTRICTIVE FOR DELETE TO authenticated
  USING ((SELECT public.caller_is_blocked())::integer <> 1);

DROP POLICY IF EXISTS "part_state_allowed_roles: no bloqueado (leer)" ON public.part_state_allowed_roles;
CREATE POLICY "part_state_allowed_roles: no bloqueado (leer)" ON public.part_state_allowed_roles
  AS RESTRICTIVE FOR SELECT TO authenticated
  USING ((SELECT public.caller_is_blocked())::integer <> 1);

DROP POLICY IF EXISTS "part_state_requirements: no bloqueado" ON public.part_state_requirements;
CREATE POLICY "part_state_requirements: no bloqueado" ON public.part_state_requirements
  AS RESTRICTIVE FOR ALL TO authenticated
  USING ((SELECT public.caller_is_blocked())::integer <> 1);

DROP POLICY IF EXISTS "part_state_transitions: no bloqueado (leer)" ON public.part_state_transitions;
CREATE POLICY "part_state_transitions: no bloqueado (leer)" ON public.part_state_transitions
  AS RESTRICTIVE FOR SELECT TO authenticated
  USING ((SELECT public.caller_is_blocked())::integer <> 1);

DROP POLICY IF EXISTS "part_state_transitions: no bloqueado (insertar)" ON public.part_state_transitions;
CREATE POLICY "part_state_transitions: no bloqueado (insertar)" ON public.part_state_transitions
  AS RESTRICTIVE FOR INSERT TO authenticated
  WITH CHECK ((SELECT public.caller_is_blocked())::integer <> 1);

DROP POLICY IF EXISTS "part_state_transitions: no bloqueado (borrar)" ON public.part_state_transitions;
CREATE POLICY "part_state_transitions: no bloqueado (borrar)" ON public.part_state_transitions
  AS RESTRICTIVE FOR DELETE TO authenticated
  USING ((SELECT public.caller_is_blocked())::integer <> 1);

DROP POLICY IF EXISTS "part_states: no bloqueado" ON public.part_states;
CREATE POLICY "part_states: no bloqueado" ON public.part_states
  AS RESTRICTIVE FOR ALL TO authenticated
  USING ((SELECT public.caller_is_blocked())::integer <> 1);

DROP POLICY IF EXISTS "part_transport_modes: no bloqueado" ON public.part_transport_modes;
CREATE POLICY "part_transport_modes: no bloqueado" ON public.part_transport_modes
  AS RESTRICTIVE FOR ALL TO authenticated
  USING ((SELECT public.caller_is_blocked())::integer <> 1);

DROP POLICY IF EXISTS "part_type_box_rates: no bloqueado" ON public.part_type_box_rates;
CREATE POLICY "part_type_box_rates: no bloqueado" ON public.part_type_box_rates
  AS RESTRICTIVE FOR ALL TO authenticated
  USING ((SELECT public.caller_is_blocked())::integer <> 1);

DROP POLICY IF EXISTS "part_types: no bloqueado" ON public.part_types;
CREATE POLICY "part_types: no bloqueado" ON public.part_types
  AS RESTRICTIVE FOR ALL TO authenticated
  USING ((SELECT public.caller_is_blocked())::integer <> 1);

DROP POLICY IF EXISTS "permissions: no bloqueado (leer)" ON public.permissions;
CREATE POLICY "permissions: no bloqueado (leer)" ON public.permissions
  AS RESTRICTIVE FOR SELECT TO authenticated
  USING ((SELECT public.caller_is_blocked())::integer <> 1);

DROP POLICY IF EXISTS "pipeline_stages: no bloqueado" ON public.pipeline_stages;
CREATE POLICY "pipeline_stages: no bloqueado" ON public.pipeline_stages
  AS RESTRICTIVE FOR ALL TO authenticated
  USING ((SELECT public.caller_is_blocked())::integer <> 1);

DROP POLICY IF EXISTS "pipeline_transitions: no bloqueado" ON public.pipeline_transitions;
CREATE POLICY "pipeline_transitions: no bloqueado" ON public.pipeline_transitions
  AS RESTRICTIVE FOR ALL TO authenticated
  USING ((SELECT public.caller_is_blocked())::integer <> 1);

DROP POLICY IF EXISTS "pipelines: no bloqueado" ON public.pipelines;
CREATE POLICY "pipelines: no bloqueado" ON public.pipelines
  AS RESTRICTIVE FOR ALL TO authenticated
  USING ((SELECT public.caller_is_blocked())::integer <> 1);

DROP POLICY IF EXISTS "ports: no bloqueado" ON public.ports;
CREATE POLICY "ports: no bloqueado" ON public.ports
  AS RESTRICTIVE FOR ALL TO authenticated
  USING ((SELECT public.caller_is_blocked())::integer <> 1);

DROP POLICY IF EXISTS "profiles: no bloqueado (leer)" ON public.profiles;
CREATE POLICY "profiles: no bloqueado (leer)" ON public.profiles
  AS RESTRICTIVE FOR SELECT TO authenticated
  USING (id = auth.uid() OR NOT public.caller_is_blocked());

DROP POLICY IF EXISTS "profiles: no bloqueado (editar)" ON public.profiles;
CREATE POLICY "profiles: no bloqueado (editar)" ON public.profiles
  AS RESTRICTIVE FOR UPDATE TO authenticated
  USING ((SELECT public.caller_is_blocked())::integer <> 1);

DROP POLICY IF EXISTS "profiles: no bloqueado (borrar)" ON public.profiles;
CREATE POLICY "profiles: no bloqueado (borrar)" ON public.profiles
  AS RESTRICTIVE FOR DELETE TO authenticated
  USING ((SELECT public.caller_is_blocked())::integer <> 1);

DROP POLICY IF EXISTS "push_subscriptions: no bloqueado" ON public.push_subscriptions;
CREATE POLICY "push_subscriptions: no bloqueado" ON public.push_subscriptions
  AS RESTRICTIVE FOR ALL TO authenticated
  USING ((SELECT public.caller_is_blocked())::integer <> 1);

DROP POLICY IF EXISTS "quote_attachments: no bloqueado" ON public.quote_attachments;
CREATE POLICY "quote_attachments: no bloqueado" ON public.quote_attachments
  AS RESTRICTIVE FOR ALL TO authenticated
  USING ((SELECT public.caller_is_blocked())::integer <> 1);

DROP POLICY IF EXISTS "quote_card_template_versions: no bloqueado (leer)" ON public.quote_card_template_versions;
CREATE POLICY "quote_card_template_versions: no bloqueado (leer)" ON public.quote_card_template_versions
  AS RESTRICTIVE FOR SELECT TO authenticated
  USING ((SELECT public.caller_is_blocked())::integer <> 1);

DROP POLICY IF EXISTS "quote_comments: no bloqueado" ON public.quote_comments;
CREATE POLICY "quote_comments: no bloqueado" ON public.quote_comments
  AS RESTRICTIVE FOR ALL TO authenticated
  USING ((SELECT public.caller_is_blocked())::integer <> 1);

DROP POLICY IF EXISTS "quote_depreciation_factors: no bloqueado" ON public.quote_depreciation_factors;
CREATE POLICY "quote_depreciation_factors: no bloqueado" ON public.quote_depreciation_factors
  AS RESTRICTIVE FOR ALL TO authenticated
  USING ((SELECT public.caller_is_blocked())::integer <> 1);

DROP POLICY IF EXISTS "quote_favorites: no bloqueado (leer)" ON public.quote_favorites;
CREATE POLICY "quote_favorites: no bloqueado (leer)" ON public.quote_favorites
  AS RESTRICTIVE FOR SELECT TO authenticated
  USING ((SELECT public.caller_is_blocked())::integer <> 1);

DROP POLICY IF EXISTS "quote_favorites: no bloqueado (insertar)" ON public.quote_favorites;
CREATE POLICY "quote_favorites: no bloqueado (insertar)" ON public.quote_favorites
  AS RESTRICTIVE FOR INSERT TO authenticated
  WITH CHECK ((SELECT public.caller_is_blocked())::integer <> 1);

DROP POLICY IF EXISTS "quote_favorites: no bloqueado (borrar)" ON public.quote_favorites;
CREATE POLICY "quote_favorites: no bloqueado (borrar)" ON public.quote_favorites
  AS RESTRICTIVE FOR DELETE TO authenticated
  USING ((SELECT public.caller_is_blocked())::integer <> 1);

DROP POLICY IF EXISTS "quote_formula_versions: no bloqueado (leer)" ON public.quote_formula_versions;
CREATE POLICY "quote_formula_versions: no bloqueado (leer)" ON public.quote_formula_versions
  AS RESTRICTIVE FOR SELECT TO authenticated
  USING ((SELECT public.caller_is_blocked())::integer <> 1);

DROP POLICY IF EXISTS "quote_invoices: no bloqueado (leer)" ON public.quote_invoices;
CREATE POLICY "quote_invoices: no bloqueado (leer)" ON public.quote_invoices
  AS RESTRICTIVE FOR SELECT TO authenticated
  USING ((SELECT public.caller_is_blocked())::integer <> 1);

DROP POLICY IF EXISTS "quote_invoices: no bloqueado (insertar)" ON public.quote_invoices;
CREATE POLICY "quote_invoices: no bloqueado (insertar)" ON public.quote_invoices
  AS RESTRICTIVE FOR INSERT TO authenticated
  WITH CHECK ((SELECT public.caller_is_blocked())::integer <> 1);

DROP POLICY IF EXISTS "quote_invoices: no bloqueado (editar)" ON public.quote_invoices;
CREATE POLICY "quote_invoices: no bloqueado (editar)" ON public.quote_invoices
  AS RESTRICTIVE FOR UPDATE TO authenticated
  USING ((SELECT public.caller_is_blocked())::integer <> 1);

DROP POLICY IF EXISTS "quote_reports: no bloqueado (leer)" ON public.quote_reports;
CREATE POLICY "quote_reports: no bloqueado (leer)" ON public.quote_reports
  AS RESTRICTIVE FOR SELECT TO authenticated
  USING ((SELECT public.caller_is_blocked())::integer <> 1);

DROP POLICY IF EXISTS "quote_reports: no bloqueado (insertar)" ON public.quote_reports;
CREATE POLICY "quote_reports: no bloqueado (insertar)" ON public.quote_reports
  AS RESTRICTIVE FOR INSERT TO authenticated
  WITH CHECK ((SELECT public.caller_is_blocked())::integer <> 1);

DROP POLICY IF EXISTS "quote_reports: no bloqueado (borrar)" ON public.quote_reports;
CREATE POLICY "quote_reports: no bloqueado (borrar)" ON public.quote_reports
  AS RESTRICTIVE FOR DELETE TO authenticated
  USING ((SELECT public.caller_is_blocked())::integer <> 1);

DROP POLICY IF EXISTS "quote_revisions: no bloqueado (leer)" ON public.quote_revisions;
CREATE POLICY "quote_revisions: no bloqueado (leer)" ON public.quote_revisions
  AS RESTRICTIVE FOR SELECT TO authenticated
  USING ((SELECT public.caller_is_blocked())::integer <> 1);

DROP POLICY IF EXISTS "quotes: no bloqueado (leer)" ON public.quotes;
CREATE POLICY "quotes: no bloqueado (leer)" ON public.quotes
  AS RESTRICTIVE FOR SELECT TO authenticated
  USING ((SELECT public.caller_is_blocked())::integer <> 1);

DROP POLICY IF EXISTS "quotes: no bloqueado (insertar)" ON public.quotes;
CREATE POLICY "quotes: no bloqueado (insertar)" ON public.quotes
  AS RESTRICTIVE FOR INSERT TO authenticated
  WITH CHECK ((SELECT public.caller_is_blocked())::integer <> 1);

DROP POLICY IF EXISTS "quotes: no bloqueado (editar)" ON public.quotes;
CREATE POLICY "quotes: no bloqueado (editar)" ON public.quotes
  AS RESTRICTIVE FOR UPDATE TO authenticated
  USING ((SELECT public.caller_is_blocked())::integer <> 1);

DROP POLICY IF EXISTS "role_permissions: no bloqueado (leer)" ON public.role_permissions;
CREATE POLICY "role_permissions: no bloqueado (leer)" ON public.role_permissions
  AS RESTRICTIVE FOR SELECT TO authenticated
  USING ((SELECT public.caller_is_blocked())::integer <> 1);

DROP POLICY IF EXISTS "roles: no bloqueado (leer)" ON public.roles;
CREATE POLICY "roles: no bloqueado (leer)" ON public.roles
  AS RESTRICTIVE FOR SELECT TO authenticated
  USING ((SELECT public.caller_is_blocked())::integer <> 1);

DROP POLICY IF EXISTS "sales: no bloqueado" ON public.sales;
CREATE POLICY "sales: no bloqueado" ON public.sales
  AS RESTRICTIVE FOR ALL TO authenticated
  USING ((SELECT public.caller_is_blocked())::integer <> 1);

DROP POLICY IF EXISTS "share_templates: no bloqueado" ON public.share_templates;
CREATE POLICY "share_templates: no bloqueado" ON public.share_templates
  AS RESTRICTIVE FOR ALL TO authenticated
  USING ((SELECT public.caller_is_blocked())::integer <> 1);

DROP POLICY IF EXISTS "shipment_vehicles: no bloqueado (leer)" ON public.shipment_vehicles;
CREATE POLICY "shipment_vehicles: no bloqueado (leer)" ON public.shipment_vehicles
  AS RESTRICTIVE FOR SELECT TO authenticated
  USING ((SELECT public.caller_is_blocked())::integer <> 1);

DROP POLICY IF EXISTS "shipments: no bloqueado (leer)" ON public.shipments;
CREATE POLICY "shipments: no bloqueado (leer)" ON public.shipments
  AS RESTRICTIVE FOR SELECT TO authenticated
  USING ((SELECT public.caller_is_blocked())::integer <> 1);

DROP POLICY IF EXISTS "tasks: no bloqueado" ON public.tasks;
CREATE POLICY "tasks: no bloqueado" ON public.tasks
  AS RESTRICTIVE FOR ALL TO authenticated
  USING ((SELECT public.caller_is_blocked())::integer <> 1);

DROP POLICY IF EXISTS "tax_ice_brackets: no bloqueado" ON public.tax_ice_brackets;
CREATE POLICY "tax_ice_brackets: no bloqueado" ON public.tax_ice_brackets
  AS RESTRICTIVE FOR ALL TO authenticated
  USING ((SELECT public.caller_is_blocked())::integer <> 1);

DROP POLICY IF EXISTS "tax_vehicle_types: no bloqueado" ON public.tax_vehicle_types;
CREATE POLICY "tax_vehicle_types: no bloqueado" ON public.tax_vehicle_types
  AS RESTRICTIVE FOR ALL TO authenticated
  USING ((SELECT public.caller_is_blocked())::integer <> 1);

DROP POLICY IF EXISTS "transport_rates: no bloqueado" ON public.transport_rates;
CREATE POLICY "transport_rates: no bloqueado" ON public.transport_rates
  AS RESTRICTIVE FOR ALL TO authenticated
  USING ((SELECT public.caller_is_blocked())::integer <> 1);

DROP POLICY IF EXISTS "transport_routes: no bloqueado" ON public.transport_routes;
CREATE POLICY "transport_routes: no bloqueado" ON public.transport_routes
  AS RESTRICTIVE FOR ALL TO authenticated
  USING ((SELECT public.caller_is_blocked())::integer <> 1);

DROP POLICY IF EXISTS "trash_batches: no bloqueado (leer)" ON public.trash_batches;
CREATE POLICY "trash_batches: no bloqueado (leer)" ON public.trash_batches
  AS RESTRICTIVE FOR SELECT TO authenticated
  USING ((SELECT public.caller_is_blocked())::integer <> 1);

DROP POLICY IF EXISTS "user_roles: no bloqueado (leer)" ON public.user_roles;
CREATE POLICY "user_roles: no bloqueado (leer)" ON public.user_roles
  AS RESTRICTIVE FOR SELECT TO authenticated
  USING ((SELECT public.caller_is_blocked())::integer <> 1);

DROP POLICY IF EXISTS "vehicle_bodywork: no bloqueado (leer)" ON public.vehicle_bodywork;
CREATE POLICY "vehicle_bodywork: no bloqueado (leer)" ON public.vehicle_bodywork
  AS RESTRICTIVE FOR SELECT TO authenticated
  USING ((SELECT public.caller_is_blocked())::integer <> 1);

DROP POLICY IF EXISTS "vehicle_documents: no bloqueado" ON public.vehicle_documents;
CREATE POLICY "vehicle_documents: no bloqueado" ON public.vehicle_documents
  AS RESTRICTIVE FOR ALL TO authenticated
  USING ((SELECT public.caller_is_blocked())::integer <> 1);

DROP POLICY IF EXISTS "vehicle_expenses: no bloqueado" ON public.vehicle_expenses;
CREATE POLICY "vehicle_expenses: no bloqueado" ON public.vehicle_expenses
  AS RESTRICTIVE FOR ALL TO authenticated
  USING ((SELECT public.caller_is_blocked())::integer <> 1);

DROP POLICY IF EXISTS "vehicle_follow_ups: no bloqueado" ON public.vehicle_follow_ups;
CREATE POLICY "vehicle_follow_ups: no bloqueado" ON public.vehicle_follow_ups
  AS RESTRICTIVE FOR ALL TO authenticated
  USING ((SELECT public.caller_is_blocked())::integer <> 1);

DROP POLICY IF EXISTS "vehicle_interests: no bloqueado" ON public.vehicle_interests;
CREATE POLICY "vehicle_interests: no bloqueado" ON public.vehicle_interests
  AS RESTRICTIVE FOR ALL TO authenticated
  USING ((SELECT public.caller_is_blocked())::integer <> 1);

DROP POLICY IF EXISTS "vehicle_leads: no bloqueado" ON public.vehicle_leads;
CREATE POLICY "vehicle_leads: no bloqueado" ON public.vehicle_leads
  AS RESTRICTIVE FOR ALL TO authenticated
  USING ((SELECT public.caller_is_blocked())::integer <> 1);

DROP POLICY IF EXISTS "vehicle_note_documents: no bloqueado (leer)" ON public.vehicle_note_documents;
CREATE POLICY "vehicle_note_documents: no bloqueado (leer)" ON public.vehicle_note_documents
  AS RESTRICTIVE FOR SELECT TO authenticated
  USING ((SELECT public.caller_is_blocked())::integer <> 1);

DROP POLICY IF EXISTS "vehicle_note_documents: no bloqueado (insertar)" ON public.vehicle_note_documents;
CREATE POLICY "vehicle_note_documents: no bloqueado (insertar)" ON public.vehicle_note_documents
  AS RESTRICTIVE FOR INSERT TO authenticated
  WITH CHECK ((SELECT public.caller_is_blocked())::integer <> 1);

DROP POLICY IF EXISTS "vehicle_notes: no bloqueado (leer)" ON public.vehicle_notes;
CREATE POLICY "vehicle_notes: no bloqueado (leer)" ON public.vehicle_notes
  AS RESTRICTIVE FOR SELECT TO authenticated
  USING ((SELECT public.caller_is_blocked())::integer <> 1);

DROP POLICY IF EXISTS "vehicle_notes: no bloqueado (insertar)" ON public.vehicle_notes;
CREATE POLICY "vehicle_notes: no bloqueado (insertar)" ON public.vehicle_notes
  AS RESTRICTIVE FOR INSERT TO authenticated
  WITH CHECK ((SELECT public.caller_is_blocked())::integer <> 1);

DROP POLICY IF EXISTS "vehicle_notes: no bloqueado (editar)" ON public.vehicle_notes;
CREATE POLICY "vehicle_notes: no bloqueado (editar)" ON public.vehicle_notes
  AS RESTRICTIVE FOR UPDATE TO authenticated
  USING ((SELECT public.caller_is_blocked())::integer <> 1);

DROP POLICY IF EXISTS "vehicle_payments: no bloqueado" ON public.vehicle_payments;
CREATE POLICY "vehicle_payments: no bloqueado" ON public.vehicle_payments
  AS RESTRICTIVE FOR ALL TO authenticated
  USING ((SELECT public.caller_is_blocked())::integer <> 1);

DROP POLICY IF EXISTS "vehicle_reservations: no bloqueado" ON public.vehicle_reservations;
CREATE POLICY "vehicle_reservations: no bloqueado" ON public.vehicle_reservations
  AS RESTRICTIVE FOR ALL TO authenticated
  USING ((SELECT public.caller_is_blocked())::integer <> 1);

DROP POLICY IF EXISTS "vehicle_state_allowed_roles: no bloqueado (leer)" ON public.vehicle_state_allowed_roles;
CREATE POLICY "vehicle_state_allowed_roles: no bloqueado (leer)" ON public.vehicle_state_allowed_roles
  AS RESTRICTIVE FOR SELECT TO authenticated
  USING ((SELECT public.caller_is_blocked())::integer <> 1);

DROP POLICY IF EXISTS "vehicle_state_history: no bloqueado (leer)" ON public.vehicle_state_history;
CREATE POLICY "vehicle_state_history: no bloqueado (leer)" ON public.vehicle_state_history
  AS RESTRICTIVE FOR SELECT TO authenticated
  USING ((SELECT public.caller_is_blocked())::integer <> 1);

DROP POLICY IF EXISTS "vehicle_state_requirements: no bloqueado" ON public.vehicle_state_requirements;
CREATE POLICY "vehicle_state_requirements: no bloqueado" ON public.vehicle_state_requirements
  AS RESTRICTIVE FOR ALL TO authenticated
  USING ((SELECT public.caller_is_blocked())::integer <> 1);

DROP POLICY IF EXISTS "vehicle_state_transition_allowed_roles: no bloqueado (leer)" ON public.vehicle_state_transition_allowed_roles;
CREATE POLICY "vehicle_state_transition_allowed_roles: no bloqueado (leer)" ON public.vehicle_state_transition_allowed_roles
  AS RESTRICTIVE FOR SELECT TO authenticated
  USING ((SELECT public.caller_is_blocked())::integer <> 1);

DROP POLICY IF EXISTS "vehicle_state_transitions: no bloqueado" ON public.vehicle_state_transitions;
CREATE POLICY "vehicle_state_transitions: no bloqueado" ON public.vehicle_state_transitions
  AS RESTRICTIVE FOR ALL TO authenticated
  USING ((SELECT public.caller_is_blocked())::integer <> 1);

DROP POLICY IF EXISTS "vehicle_states: no bloqueado" ON public.vehicle_states;
CREATE POLICY "vehicle_states: no bloqueado" ON public.vehicle_states
  AS RESTRICTIVE FOR ALL TO authenticated
  USING ((SELECT public.caller_is_blocked())::integer <> 1);

DROP POLICY IF EXISTS "vehicle_transport: no bloqueado" ON public.vehicle_transport;
CREATE POLICY "vehicle_transport: no bloqueado" ON public.vehicle_transport
  AS RESTRICTIVE FOR ALL TO authenticated
  USING ((SELECT public.caller_is_blocked())::integer <> 1);

DROP POLICY IF EXISTS "vehicles: no bloqueado" ON public.vehicles;
CREATE POLICY "vehicles: no bloqueado" ON public.vehicles
  AS RESTRICTIVE FOR ALL TO authenticated
  USING ((SELECT public.caller_is_blocked())::integer <> 1);

DROP POLICY IF EXISTS "visited_items: no bloqueado" ON public.visited_items;
CREATE POLICY "visited_items: no bloqueado" ON public.visited_items
  AS RESTRICTIVE FOR ALL TO authenticated
  USING ((SELECT public.caller_is_blocked())::integer <> 1);

DROP POLICY IF EXISTS "web_advisor_queue: no bloqueado" ON public.web_advisor_queue;
CREATE POLICY "web_advisor_queue: no bloqueado" ON public.web_advisor_queue
  AS RESTRICTIVE FOR ALL TO authenticated
  USING ((SELECT public.caller_is_blocked())::integer <> 1);

DROP POLICY IF EXISTS "web_article_categories: no bloqueado" ON public.web_article_categories;
CREATE POLICY "web_article_categories: no bloqueado" ON public.web_article_categories
  AS RESTRICTIVE FOR ALL TO authenticated
  USING ((SELECT public.caller_is_blocked())::integer <> 1);

DROP POLICY IF EXISTS "web_articles: no bloqueado" ON public.web_articles;
CREATE POLICY "web_articles: no bloqueado" ON public.web_articles
  AS RESTRICTIVE FOR ALL TO authenticated
  USING ((SELECT public.caller_is_blocked())::integer <> 1);

DROP POLICY IF EXISTS "web_contact_requests: no bloqueado" ON public.web_contact_requests;
CREATE POLICY "web_contact_requests: no bloqueado" ON public.web_contact_requests
  AS RESTRICTIVE FOR ALL TO authenticated
  USING ((SELECT public.caller_is_blocked())::integer <> 1);

DROP POLICY IF EXISTS "web_events: no bloqueado (leer)" ON public.web_events;
CREATE POLICY "web_events: no bloqueado (leer)" ON public.web_events
  AS RESTRICTIVE FOR SELECT TO authenticated
  USING ((SELECT public.caller_is_blocked())::integer <> 1);

DROP POLICY IF EXISTS "web_faqs: no bloqueado" ON public.web_faqs;
CREATE POLICY "web_faqs: no bloqueado" ON public.web_faqs
  AS RESTRICTIVE FOR ALL TO authenticated
  USING ((SELECT public.caller_is_blocked())::integer <> 1);

DROP POLICY IF EXISTS "web_settings: no bloqueado" ON public.web_settings;
CREATE POLICY "web_settings: no bloqueado" ON public.web_settings
  AS RESTRICTIVE FOR ALL TO authenticated
  USING ((SELECT public.caller_is_blocked())::integer <> 1);

DROP POLICY IF EXISTS "web_testimonials: no bloqueado" ON public.web_testimonials;
CREATE POLICY "web_testimonials: no bloqueado" ON public.web_testimonials
  AS RESTRICTIVE FOR ALL TO authenticated
  USING ((SELECT public.caller_is_blocked())::integer <> 1);

-- ── Los candados de storage.objects (los nueve buckets) ─────────────────────────

DROP POLICY IF EXISTS no_bloqueado_leer ON storage.objects;
CREATE POLICY no_bloqueado_leer ON storage.objects
  AS RESTRICTIVE FOR SELECT TO authenticated
  USING (bucket_id = ANY (ARRAY['catalog'::text, 'catalog-files'::text, 'office'::text]) OR (SELECT public.caller_is_blocked())::integer <> 1);

DROP POLICY IF EXISTS no_bloqueado_subir ON storage.objects;
CREATE POLICY no_bloqueado_subir ON storage.objects
  AS RESTRICTIVE FOR INSERT TO authenticated
  WITH CHECK ((SELECT public.caller_is_blocked())::integer <> 1);

DROP POLICY IF EXISTS no_bloqueado_modificar ON storage.objects;
CREATE POLICY no_bloqueado_modificar ON storage.objects
  AS RESTRICTIVE FOR UPDATE TO authenticated
  USING ((SELECT public.caller_is_blocked())::integer <> 1);

DROP POLICY IF EXISTS no_bloqueado_borrar ON storage.objects;
CREATE POLICY no_bloqueado_borrar ON storage.objects
  AS RESTRICTIVE FOR DELETE TO authenticated
  USING ((SELECT public.caller_is_blocked())::integer <> 1);

-- ── Las diez RPC: la guarda como primera sentencia ──────────────────────────────

CREATE OR REPLACE FUNCTION public.grant_lead_portal_access(p_lead_id uuid, p_password text)
 RETURNS text
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'extensions'
AS $function$
declare
  v_me       uuid := auth.uid();
  v_code     text;
  v_alfabeto text := '23456789ABCDEFGHJKLMNPQRSTUVWXYZ';
  v_i        int;
  v_existing text;
begin
  PERFORM public.assert_not_blocked();
  if v_me is null then
    raise exception 'Hace falta estar autenticado.' using errcode = '42501';
  end if;

  if not exists (select 1 from public.lead_advisors la
                  where la.lead_id = p_lead_id and la.advisor_id = v_me and la.revoked_at is null)
     and public.get_my_role() not in ('admin'::public.user_role, 'owner'::public.user_role) then
    raise exception 'Ese lead no es tuyo.' using errcode = '42501';
  end if;

  if p_password is null or length(p_password) < 8 then
    raise exception 'La clave del portal debe tener al menos 8 caracteres.' using errcode = '22023';
  end if;

  select access_code into v_existing from public.lead_portal_access where lead_id = p_lead_id;

  if v_existing is null then
    loop
      v_code := 'IPV-';
      for v_i in 1..5 loop
        v_code := v_code || substr(v_alfabeto, 1 + floor(random() * length(v_alfabeto))::int, 1);
      end loop;
      exit when not exists (select 1 from public.lead_portal_access where access_code = v_code);
    end loop;
  else
    v_code := v_existing;
  end if;

  insert into public.lead_portal_access
    ("lead_id","access_code","password_hash","granted_by","must_change_password","is_enabled")
  values (p_lead_id, v_code, extensions.crypt(p_password, extensions.gen_salt('bf')), v_me, true, true)
  on conflict ("lead_id") do update
    set password_hash        = excluded.password_hash,
        must_change_password = true,
        is_enabled           = true,
        failed_attempts      = 0,
        locked_until         = null,
        revoked_at           = null,
        revoked_by           = null,
        granted_by           = v_me,
        granted_at           = now();

  insert into public.audit_logs ("action","actor_id","target_table","target_id","new_data")
  values ('portal_access_granted', v_me, 'lead_portal_access', p_lead_id,
          jsonb_build_object('access_code', v_code, 'reset', v_existing is not null));

  return v_code;
end;
$function$;

REVOKE ALL ON FUNCTION public.grant_lead_portal_access(uuid, text) FROM anon;

CREATE OR REPLACE FUNCTION public.revoke_lead_portal_access(p_lead_id uuid)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare v_me uuid := auth.uid();
begin
  PERFORM public.assert_not_blocked();
  if not exists (select 1 from public.lead_advisors la
                  where la.lead_id = p_lead_id and la.advisor_id = v_me and la.revoked_at is null)
     and public.get_my_role() not in ('admin'::public.user_role, 'owner'::public.user_role) then
    raise exception 'Ese lead no es tuyo.' using errcode = '42501';
  end if;

  update public.lead_portal_access
     set is_enabled = false, revoked_at = now(), revoked_by = v_me
   where lead_id = p_lead_id;

  insert into public.audit_logs ("action","actor_id","target_table","target_id")
  values ('portal_access_revoked', v_me, 'lead_portal_access', p_lead_id);
end;
$function$;

REVOKE ALL ON FUNCTION public.revoke_lead_portal_access(uuid) FROM anon;

CREATE OR REPLACE FUNCTION public.confirm_web_contact(p_ref_code text)
 RETURNS uuid
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare
  v_r  public.web_contact_requests%rowtype;
  v_me uuid := auth.uid();
begin
  PERFORM public.assert_not_blocked();
  select * into v_r from public.web_contact_requests where ref_code = upper(btrim(p_ref_code));
  if not found then
    raise exception 'No existe una solicitud con el código %.', p_ref_code using errcode = 'P0002';
  end if;

  if v_r.advisor_id is distinct from v_me
     and public.get_my_role() not in ('admin'::public.user_role, 'owner'::public.user_role) then
    raise exception 'Esa solicitud es de otro asesor.' using errcode = '42501';
  end if;

  if v_r.status = 'contacted' then
    return v_r.id;  -- idempotente: tocar dos veces «Contacté» no es un error
  end if;

  update public.web_contact_requests
     set status = 'contacted', contacted_at = now(), contacted_by = v_me, contact_signal = 'manual'
   where id = v_r.id;

  update public.web_advisor_queue
     set contacted_total = contacted_total + 1
   where advisor_id = v_r.advisor_id;

  insert into public.audit_logs ("action","actor_id","target_table","target_id","new_data")
  values ('web_contact_confirmed', v_me, 'web_contact_requests', v_r.id,
          jsonb_build_object('ref_code', v_r.ref_code, 'signal', 'manual'));

  return v_r.id;
end;
$function$;

REVOKE ALL ON FUNCTION public.confirm_web_contact(text) FROM anon;

CREATE OR REPLACE FUNCTION public.link_web_contact_to_lead(p_ref_code text, p_lead_id uuid)
 RETURNS uuid
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare
  v_r  public.web_contact_requests%rowtype;
  v_me uuid := auth.uid();
begin
  PERFORM public.assert_not_blocked();
  select * into v_r from public.web_contact_requests where ref_code = upper(btrim(p_ref_code));
  if not found then
    raise exception 'No existe una solicitud con el código %.', p_ref_code using errcode = 'P0002';
  end if;

  if v_r.advisor_id is distinct from v_me
     and public.get_my_role() not in ('admin'::public.user_role, 'owner'::public.user_role) then
    raise exception 'Esa solicitud es de otro asesor.' using errcode = '42501';
  end if;

  update public.web_contact_requests set lead_id = p_lead_id where id = v_r.id;

  -- Si el lead ya tiene seguimientos, el contacto ya ocurrió: se cierra sola.
  if exists (select 1 from public.follow_ups f where f.lead_id = p_lead_id and f.deleted_at is null) then
    update public.web_contact_requests
       set status = 'contacted', contacted_at = coalesce(contacted_at, now()),
           contacted_by = coalesce(contacted_by, v_me), contact_signal = coalesce(contact_signal, 'lead_creado')
     where id = v_r.id and status = 'assigned';
  end if;

  return v_r.id;
end;
$function$;

REVOKE ALL ON FUNCTION public.link_web_contact_to_lead(text, uuid) FROM anon;

CREATE OR REPLACE FUNCTION public.next_invoice_number(p_series text)
 RETURNS integer
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
  v_number integer;
BEGIN
  PERFORM public.assert_not_blocked();
  INSERT INTO public.invoice_counters (series, last_number)
  VALUES (p_series, 1)
  ON CONFLICT (series) DO UPDATE
    SET last_number = public.invoice_counters.last_number + 1,
        updated_at  = now()
  RETURNING last_number INTO v_number;

  RETURN v_number;
END;
$function$;

REVOKE ALL ON FUNCTION public.next_invoice_number(text) FROM anon;

CREATE OR REPLACE FUNCTION public.web_purge_old_events()
 RETURNS integer
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare
  v_n integer;
begin
  PERFORM public.assert_not_blocked();
  with borrados as (
    delete from public.web_events
     where created_at < now() - interval '12 months'
    returning 1
  )
  select count(*) into v_n from borrados;
  return v_n;
end;
$function$;

REVOKE ALL ON FUNCTION public.web_purge_old_events() FROM anon;

CREATE OR REPLACE FUNCTION public.web_anonymize_stale_contact_requests()
 RETURNS integer
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare
  v_n integer;
begin
  PERFORM public.assert_not_blocked();
  with anonimizadas as (
    update public.web_contact_requests
       set visitor_token = 'anonimizado_retencion_12m'
     where lead_id is null
       and visitor_token <> 'anonimizado_retencion_12m'
       and created_at < now() - interval '12 months'
    returning 1
  )
  select count(*) into v_n from anonimizadas;
  return v_n;
end;
$function$;

REVOKE ALL ON FUNCTION public.web_anonymize_stale_contact_requests() FROM anon;

CREATE OR REPLACE FUNCTION public.web_expire_stale_requests(p_limit integer DEFAULT 25)
 RETURNS integer
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare
  v_settings public.web_settings%rowtype;
  v_r        public.web_contact_requests%rowtype;
  v_next     uuid;
  v_ref      text;
  v_new_id   uuid;
  v_n        integer := 0;
begin
  PERFORM public.assert_not_blocked();
  select * into v_settings from public.web_settings where id = 1;

  for v_r in
    select * from public.web_contact_requests
     where status = 'assigned'
       and not is_direct
       and expires_at is not null
       and expires_at < now()
     order by expires_at
     limit greatest(p_limit, 1)
  loop
    update public.web_contact_requests
       set status = 'expired'
     where id = v_r.id;

    update public.web_advisor_queue
       set expired_total = expired_total + 1
     where advisor_id = v_r.advisor_id;

    insert into public.audit_logs ("action", "target_table", "target_id", "new_data")
    values ('web_contact_expired', 'web_contact_requests', v_r.id,
            jsonb_build_object('ref_code', v_r.ref_code, 'advisor_id', v_r.advisor_id, 'attempt', v_r.attempt));

    -- Al asesor que la dejó vencer se le avisa. No es un reto: es la única
    -- forma de que se entere de que perdió un cliente y ajuste su ritmo.
    if v_r.advisor_id is not null then
      insert into public.notifications ("recipient_id", "type", "title", "body", "ref_table", "ref_id")
      values (v_r.advisor_id, 'web_contact_lost',
              'Contacto web vencido · ' || v_r.ref_code,
              'Pasó el tiempo sin confirmar el contacto y la solicitud se reasignó a otro asesor.',
              'web_contact_requests', v_r.id);
    end if;

    -- Reasignar al siguiente que tenga cupo, salteando a todos los que ya
    -- pasaron por esta misma cadena (si no, rebota al mismo).
    if v_r.attempt < 3 then
      perform pg_advisory_xact_lock(hashtext('web_advisor_queue'));

      with recursive cadena as (
        select v_r.id as id, v_r.previous_request_id as prev, v_r.advisor_id as advisor_id
        union all
        select r.id, r.previous_request_id, r.advisor_id
          from public.web_contact_requests r
          join cadena c on r.id = c.prev
      ),
      candidatos as (
        select q.advisor_id,
               (select count(*) from public.web_contact_requests r2
                 where r2.advisor_id = q.advisor_id and r2.status = 'assigned' and not r2.is_direct) as abiertas,
               coalesce(q.max_open_requests, v_settings.max_open_requests_default) as cupo,
               q.last_assigned_at,
               q.sort_order
          from public.web_advisor_queue q
          join public.profiles p on p.id = q.advisor_id
         where q.is_enabled and q.is_available
           and p.is_active and not p.is_blocked
           and p.role = 'advisor'::public.user_role
           and p.public_whatsapp is not null
           and q.advisor_id not in (select c.advisor_id from cadena c where c.advisor_id is not null)
      )
      select c.advisor_id into v_next
        from candidatos c
       order by (c.abiertas >= c.cupo), c.abiertas, c.last_assigned_at asc nulls first, c.sort_order, c.advisor_id
       limit 1;

      if v_next is not null then
        v_ref := public.web_new_ref_code();

        insert into public.web_contact_requests
          ("ref_code", "visitor_token", "advisor_id", "status", "is_direct",
           "source", "source_path", "vehicle_id", "catalog_vehicle_id", "office_vehicle_id",
           "utm", "attempt", "previous_request_id", "expires_at")
        values (v_ref, v_r.visitor_token, v_next, 'assigned', false,
                v_r.source, v_r.source_path, v_r.vehicle_id, v_r.catalog_vehicle_id, v_r.office_vehicle_id,
                v_r.utm, v_r.attempt + 1, v_r.id,
                now() + make_interval(mins => v_settings.contact_ttl_minutes))
        returning id into v_new_id;

        update public.web_advisor_queue
           set last_assigned_at = now(), assigned_total = assigned_total + 1
         where advisor_id = v_next;

        insert into public.notifications ("recipient_id", "type", "title", "body", "ref_table", "ref_id")
        values (v_next, 'web_contact_assigned',
                'Contacto web reasignado · ' || v_ref,
                'Un visitante quedó sin atender y te tocó a vos. Tenés ' || v_settings.contact_ttl_minutes || ' minutos para confirmar.',
                'web_contact_requests', v_new_id);
      end if;
    end if;

    v_n := v_n + 1;
  end loop;

  return v_n;
end;
$function$;

REVOKE ALL ON FUNCTION public.web_expire_stale_requests(integer) FROM anon;

CREATE OR REPLACE FUNCTION public.trash_purge_due(p_max_batches integer DEFAULT 20)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare
  v_id       uuid;
  v_res      jsonb;
  v_purged   integer := 0;
  v_skipped  integer := 0;
  v_failed   integer := 0;
  v_results  jsonb := '[]'::jsonb;
  v_err      text;
  v_attempts integer;
begin
  PERFORM public.assert_not_blocked();
  for v_id in
    select id from public.trash_batches
     where status = 'trashed' and purge_after <= now()
     order by purge_after
     limit greatest(coalesce(p_max_batches, 20), 0)
  loop
    -- Cada lote, su propia subtransacción (§6.3): si se cae a la mitad se
    -- revierte ENTERO —ni filas borradas ni entradas encoladas— y el bucle
    -- sigue con el siguiente. Los lotes anteriores ya quedaron confirmados.
    begin
      v_res := public._trash_purge_one(v_id, null);
      if coalesce((v_res->>'purged')::boolean, false) then
        v_purged := v_purged + 1;
      else
        v_skipped := v_skipped + 1;
      end if;
      v_results := v_results || jsonb_build_array(v_res);
    exception when others then
      v_err := sqlerrm;
      v_failed := v_failed + 1;

      update public.trash_batches
         set purge_attempts = purge_attempts + 1, purge_error = v_err
       where id = v_id
      returning purge_attempts into v_attempts;

      v_results := v_results || jsonb_build_array(jsonb_build_object(
        'batch_id', v_id, 'purged', false, 'reason', 'error',
        'error', v_err, 'attempts', v_attempts));

      -- Al tercer intento fallido, el dueño se entera (§6.3).
      if v_attempts = 3 then
        insert into public.notifications (recipient_id, type, title, body, ref_table, ref_id)
        select p.id, 'general', 'La papelera no pudo purgar un lote',
               format('El lote %s falló %s veces: %s', v_id, v_attempts, v_err),
               'trash_batches', v_id
          from public.profiles p
         where p.role = 'owner' and p.is_active and not p.is_blocked;
      end if;
    end;
  end loop;

  return jsonb_build_object('purged', v_purged, 'skipped', v_skipped,
                            'failed', v_failed, 'batches', v_results);
end;
$function$;

REVOKE ALL ON FUNCTION public.trash_purge_due(integer) FROM anon;

CREATE OR REPLACE FUNCTION public.trash_storage_gc_dispatch()
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare
  v_url     text;
  v_secret  text;
  v_pending integer;
begin
  PERFORM public.assert_not_blocked();
  BEGIN
    select count(*) into v_pending from public.storage_gc_queue;
    if v_pending = 0 then
      return;
    end if;

    select decrypted_secret into v_url
      from vault.decrypted_secrets where name = 'trash_storage_gc_url';
    select decrypted_secret into v_secret
      from vault.decrypted_secrets where name = 'trash_storage_gc_secret';

    if v_url is null or v_secret is null then
      raise warning 'trash_storage_gc_dispatch: faltan los secretos de vault (trash_storage_gc_url / trash_storage_gc_secret). % objeto(s) esperando en storage_gc_queue.', v_pending;
      return;
    end if;

    perform net.http_post(
      v_url,
      '{}'::jsonb,
      '{}'::jsonb,
      jsonb_build_object('Content-type', 'application/json',
                         'Authorization', 'Bearer ' || v_secret),
      10000
    );
  exception
    when others then
      raise warning 'trash_storage_gc_dispatch: %', sqlerrm;
  END;
end;
$function$;

REVOKE ALL ON FUNCTION public.trash_storage_gc_dispatch() FROM anon;

COMMIT;
