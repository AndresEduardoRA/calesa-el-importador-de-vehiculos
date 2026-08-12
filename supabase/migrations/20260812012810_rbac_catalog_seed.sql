-- =============================================================================
-- 20260812012810 — Catálogo RBAC (permissions + roles + role_permissions)
-- -----------------------------------------------------------------------------
-- POR QUÉ EXISTE ESTA MIGRACIÓN
--
-- `20260812012809_remote_schema.sql` es un dump SCHEMA-ONLY: 0 INSERT, 0 COPY.
-- Las filas de las tres tablas de catálogo del RBAC se sembraron en producción
-- por las migraciones de las Fases 1 y 2 (20260804190000 / 20260804200000), que
-- nunca se commitearon al repo. En una base recién creada quedan vacías, y el
-- primer INSERT INTO auth.users del seed aborta la transacción entera:
--
--   ERROR:  No hay ningún rol con key "advisor" en public.roles:
--           profiles.role y user_roles quedarían divergentes.
--   CONTEXT: PL/pgSQL function rbac_sync_user_primary_role() line 15 at RAISE
--            SQL statement "insert into public.profiles (...)"
--            PL/pgSQL function handle_new_user() line 3 at SQL statement
--
-- O sea: sin catálogo, `supabase db reset` no llega ni a crear el primer
-- usuario. Esta migración reconstruye EL DATO (no la historia de aquellas dos
-- fases, que sigue perdida) para que local vuelva a ser reproducible.
--
-- Va como migración y no como seed por dos razones:
--   · Es lo que mandan los propios docs — docs/rbac/README.md: «toda escritura
--     en roles, permissions, role_permissions y user_roles es una migración» —
--     y el COMMENT ON TABLE de public.roles: «Escritura: solo por migración».
--   · Los seeds hacen TRUNCATE ... profiles CASCADE. Estas tres tablas se
--     dejaron a propósito SIN FK hacia profiles justamente para que el CASCADE
--     no se las lleve (docs/rbac/README.md, tabla de decisiones §4.1). Como
--     migración corre antes y sobrevive a los tres seeds.
--
-- DE DÓNDE SALEN LOS DATOS (todo offline, sin tocar producción)
--   · Las 11 claves: el tipo `PermissionKey` de src/types/database.ts.
--   · La matriz rol × permiso: docs/rbac/baseline.csv, sección `has_permission`
--     (11 claves × 5 actores, medida). Contando los `true`: owner 11 + admin 8
--     + advisor 0 = 19, que cuadra exacto con el conteo `residue` del mismo
--     baseline (`public.role_permissions` = 19). No es una inferencia.
--   · `enforced_at`: rastreado con pg_policies y pg_get_functiondef() sobre la
--     base local con el dump ya aplicado. Cada valor apunta a un punto de
--     enforcement que existe de verdad.
--   · `name` y `description`: REDACTADOS desde docs/rbac/00-diseno-rbac.md §4.7
--     y los COMMENT del dump. Es lo único que no se pudo recuperar: el texto
--     visible puede no coincidir palabra por palabra con el de producción.
--     Si algún día se autoriza un `supabase db dump --data-only` de estas tres
--     tablas (solo lectura), es el modo de alinearlo.
--
-- ATOMICIDAD — no partir este archivo ni reordenar los INSERT
--
-- `roles` y `role_permissions` llevan rbac_guard_permission_admin_exists() como
-- trigger DEFERRABLE INITIALLY DEFERRED. Su condición (1) exige que, al COMMIT,
-- el rol de sistema `owner` tenga rbac.role.read + rbac.role.write +
-- rbac.user_role.write. Si los roles se commitearan sin sus permisos —dos
-- transacciones en vez de una— el guard abortaría. El CLI envuelve cada archivo
-- de migración en una transacción, así que los tres INSERT llegan juntos al
-- COMMIT y el guard ve el estado final.
--
-- La condición (2) del mismo guard (que quede alguien capaz de administrar
-- permisos) no se aplica acá: rbac_capture_permission_admin_state() fija el GUC
-- rbac.admin_before en '0' porque `profiles` todavía está vacía, y el guard sale
-- temprano. Está contemplado por diseño — el COMMENT de esa función lo dice:
-- «las migraciones corren antes del seed, con profiles vacía».
--
-- Idempotente: ON CONFLICT DO NOTHING en las tres tablas.
-- =============================================================================

-- -----------------------------------------------------------------------------
-- 1. public.permissions — 11 filas
-- -----------------------------------------------------------------------------
-- Catálogo FIJO POR CÓDIGO (§4.6). module/resource/action se derivan de la
-- clave, que el CHECK permissions_key_format_chk obliga a tener forma
-- modulo.recurso.accion.
INSERT INTO public.permissions (key, module, resource, action, name, description, enforced_at, sort_order)
VALUES
  ('logistics.document.write', 'logistics', 'document', 'write',
   'Gestionar documentos del vehículo',
   'Subir, reemplazar y borrar los documentos logísticos de un vehículo (título, DUI, facturas) y sus archivos en Storage. Sin esta clave la ficha es de solo lectura.',
   'rls:vehicle_documents(insert,update,delete), storage:vehicle-files', 10),

  ('logistics.expense.write', 'logistics', 'expense', 'write',
   'Registrar gastos del vehículo',
   'Crear, editar y borrar los gastos imputados a un vehículo. Alimentan el margen, así que quien los escribe mueve el resultado económico de la unidad.',
   'rls:vehicle_expenses(insert,update,delete)', 20),

  ('logistics.shipment.write', 'logistics', 'shipment', 'write',
   'Gestionar embarques',
   'Crear y editar embarques y la asignación de vehículos a cada uno.',
   'rls:shipments(insert,update,delete), rls:shipment_vehicles(insert,update,delete)', 30),

  ('logistics.customs.write', 'logistics', 'customs', 'write',
   'Gestionar declaraciones de aduana',
   'Crear y editar declaraciones aduaneras y los vehículos que ampara cada una.',
   'rls:customs_declarations(insert,update,delete), rls:customs_declaration_vehicles(insert,update,delete)', 40),

  ('logistics.catalog.write', 'logistics', 'catalog', 'write',
   'Editar catálogos de logística',
   'Mantener los tipos de documento y las categorías de gasto. Son catálogos transversales: un cambio acá afecta a todos los vehículos.',
   'rls:document_types(all), rls:expense_categories(all)', 50),

  ('logistics.margin.read', 'logistics', 'margin', 'read',
   'Ver el margen del vehículo',
   'Consultar el margen calculado de un vehículo (precio, costos y utilidad). Es información económica sensible, separada del resto de la ficha logística.',
   'fn:get_vehicle_margin', 60),

  ('logistics.state_config.write', 'logistics', 'state_config', 'write',
   'Configurar requisitos de estado',
   'Definir qué documentos bloquean cada transición de estado del vehículo. Toca el motor de estados entero, por eso queda solo en el rol dueño.',
   'rls:vehicle_state_requirements(all)', 70),

  ('logistics.read.all', 'logistics', 'read', 'all',
   'Ver la logística de todos los vehículos',
   'Levantar el alcance por fila: ver documentos, gastos, embarques y aduana de cualquier vehículo, no solo de los que tocan a los leads propios.',
   'rls:shipments(select), rls:shipment_vehicles(select), rls:customs_declarations(select), rls:customs_declaration_vehicles(select), rls:vehicle_documents(select), rls:vehicle_expenses(select), fn:can_access_vehicle_logistics', 80),

  ('rbac.role.read', 'rbac', 'role', 'read',
   'Ver roles y permisos',
   'Abrir la pantalla de roles y la matriz de permisos.',
   'pendiente: no tiene punto de enforcement propio. Las cuatro tablas del RBAC son de lectura abierta para cualquier autenticado; hoy esta clave solo gatea la pantalla en el frontend. Está en el catálogo porque es una de las tres que el invariante anti-bloqueo de §9.1 exige conservar en el rol dueño.', 90),

  ('rbac.role.write', 'rbac', 'role', 'write',
   'Crear y editar roles',
   'Crear, editar y borrar roles, y cambiar qué permisos contiene cada uno. Junto con la de asignación, es una de las dos claves que definen a un administrador de permisos.',
   'fn:rbac_create_role, fn:rbac_update_role, fn:rbac_delete_role, fn:rbac_set_role_permissions', 100),

  ('rbac.user_role.write', 'rbac', 'user_role', 'write',
   'Asignar roles a personas',
   'Otorgar y revocar roles a los usuarios. Se separa de la de diseño de roles para permitir el reparto "asigna roles existentes pero no diseña roles nuevos" (§4.7).',
   'fn:rbac_grant_role, fn:rbac_revoke_role', 110)
ON CONFLICT (key) DO NOTHING;

-- -----------------------------------------------------------------------------
-- 2. public.roles — los 3 roles de sistema
-- -----------------------------------------------------------------------------
-- `key` coincide con los valores del enum public.user_role: es lo que permite
-- que el rol sea primario mientras profiles.role siga siendo el enum.
-- is_system = true los vuelve indestructibles y su key inmutable
-- (rbac_roles_guard) — 11 funciones de fan-out de notificaciones las nombran
-- literalmente y borrarlas dejaría de notificar EN SILENCIO (§4.3).
--
-- `name` sale de roleLabel en src/lib/utils.ts para que la insignia muestre el
-- mismo texto que ya muestra hoy.
--
-- `color` va NULL a propósito: los tres roles de sistema se pintan con tokens
-- CSS (que ya tienen variante clara y oscura), no con el hex de esta columna,
-- que es el mecanismo de los roles aditivos. El CHECK roles_color_format_chk
-- admite NULL exactamente para esto.
--
-- `sort_order` es orden VISUAL, no semántico (§4.2), y solo desempata entre
-- roles ADITIVOS para elegir la insignia. Para los de sistema es cosmético; el
-- valor real de producción no era recuperable offline.
INSERT INTO public.roles (key, name, description, color, is_system, sort_order)
VALUES
  ('owner', 'Dueño',
   'Rol base con acceso total, incluida la administración de roles y permisos.',
   NULL, true, 30),
  ('admin', 'Administrador',
   'Rol base de gestión: opera toda la logística y asigna roles, pero no diseña roles nuevos ni configura el motor de estados.',
   NULL, true, 20),
  ('advisor', 'Asesor',
   'Rol base comercial: trabaja sobre sus propios leads y vehículos. No tiene permisos de logística ni de administración.',
   NULL, true, 10)
ON CONFLICT (key) DO NOTHING;

-- -----------------------------------------------------------------------------
-- 3. public.role_permissions — 19 pares
-- -----------------------------------------------------------------------------
-- Transcripción literal de la sección `has_permission` de docs/rbac/baseline.csv:
-- se siembra un par por cada celda que el baseline mide en `true`.
--
--   owner   → las 11 claves.
--   admin   → 8: las 6 de escritura de logística + logistics.read.all +
--             rbac.user_role.write. Quedan FUERA logistics.state_config.write,
--             rbac.role.read y rbac.role.write (baseline: `false` para admin).
--   advisor → ninguna. Su acceso sale del alcance por fila, no de esta matriz.
--
-- granted_by va NULL: la FK a profiles se quitó a propósito para que el
-- TRUNCATE ... profiles CASCADE de los seeds no se lleve el catálogo.
INSERT INTO public.role_permissions (role_id, permission_key)
SELECT r.id, m.permission_key
FROM (VALUES
  ('owner',   'logistics.document.write'),
  ('owner',   'logistics.expense.write'),
  ('owner',   'logistics.shipment.write'),
  ('owner',   'logistics.customs.write'),
  ('owner',   'logistics.catalog.write'),
  ('owner',   'logistics.margin.read'),
  ('owner',   'logistics.state_config.write'),
  ('owner',   'logistics.read.all'),
  ('owner',   'rbac.role.read'),
  ('owner',   'rbac.role.write'),
  ('owner',   'rbac.user_role.write'),

  ('admin',   'logistics.document.write'),
  ('admin',   'logistics.expense.write'),
  ('admin',   'logistics.shipment.write'),
  ('admin',   'logistics.customs.write'),
  ('admin',   'logistics.catalog.write'),
  ('admin',   'logistics.margin.read'),
  ('admin',   'logistics.read.all'),
  ('admin',   'rbac.user_role.write')
) AS m(role_key, permission_key)
JOIN public.roles r ON r.key = m.role_key
ON CONFLICT (role_id, permission_key) DO NOTHING;
