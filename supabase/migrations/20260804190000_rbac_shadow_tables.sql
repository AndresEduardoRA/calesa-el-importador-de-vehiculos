-- =============================================================================
-- 20260804190000 — RBAC Fase 1: tablas en sombra
-- -----------------------------------------------------------------------------
-- Implementa §4.1 / §7 Fase 1 de docs/rbac/00-diseno-rbac.md.
--
-- Qué hace:
--   · Crea roles, permissions, role_permissions y user_roles con RLS
--     (SELECT para authenticated; NINGUNA política de escritura para nadie).
--   · Siembra los 3 roles actuales con is_system = true y key = valor del enum.
--   · Siembra el catálogo de permisos: las 7 claves de la fachada de logística
--     con su mapeo actual, más logistics.read.all (que todavía nadie consulta)
--     y las 3 claves rbac.*.
--   · Rellena user_roles desde profiles.role con is_primary = true.
--   · Doble escritura en los DOS sentidos, por trigger, para que profiles.role
--     y el rol primario de user_roles no puedan divergir durante la migración.
--
-- Qué NO hace (a propósito):
--   · NO siembra role_permissions. Eso es la Fase 2 (20260804200000), que es la
--     que efectivamente cambia las tripas de has_permission().
--   · NO crea las RPC de otorgamiento de §4.5 ni el invariante anti-bloqueo de
--     §9.1. Van con la UI de administración. HASTA ENTONCES, LA ÚNICA FORMA DE
--     ESCRIBIR EN ESTAS CUATRO TABLAS ES UNA MIGRACIÓN: no hay política de
--     INSERT/UPDATE/DELETE ni GRANT de escritura para authenticated.
--   · NO toca ninguna política RLS existente, ninguna función existente, ni
--     profiles. Nadie lee estas tablas todavía.
--
-- Comportamiento observable esperado: sin cambios. Las cuatro tablas nuevas
-- aparecen en el barrido del smoke (que enumera pg_class dinámicamente), pero
-- ningún actor autenticado cambia de resultado en ningún objeto preexistente.
--
-- Idempotente: create table if not exists, create index if not exists,
-- drop policy if exists + create policy, create or replace function,
-- insert … on conflict.
-- =============================================================================


-- -----------------------------------------------------------------------------
-- 1. roles
-- -----------------------------------------------------------------------------
-- created_by / updated_by son uuid SIN foreign key a profiles A PROPÓSITO.
--
-- El motivo es concreto y se descubrió al correr `supabase db reset`:
-- supabase/seed/01_base.sql hace `TRUNCATE TABLE … public.profiles CASCADE`.
-- TRUNCATE … CASCADE arrastra, transitivamente, TODA tabla con una FK hacia la
-- truncada. Con una FK aquí, el reset vaciaría `roles` y, por cascada,
-- `role_permissions` y `user_roles` — es decir, borraría el catálogo sembrado
-- por esta migración y dejaría la base sin ningún rol, en silencio.
--
-- user_roles SÍ lleva la FK (ver abajo) porque es exactamente lo que se quiere:
-- es una tabla por usuario y debe vaciarse con ellos.
CREATE TABLE IF NOT EXISTS "public"."roles" (
    "id"          "uuid" DEFAULT "extensions"."uuid_generate_v4"() NOT NULL,
    "key"         "text" NOT NULL,
    "name"        "text" NOT NULL,
    "description" "text",
    -- Convención del proyecto para las columnas `color`: hex `#rrggbb`
    -- (vehicle_states, pipeline_stages, lead_tags, ports). Los 3 roles de
    -- sistema se siembran con NULL: hoy RoleBadge los resuelve con tokens CSS
    -- (--color-copper-soft/--color-pine-soft/--color-surface-2) que tienen
    -- variante clara y oscura, y un hex plano perdería esa doble variante.
    -- La columna existe para los roles creados desde la UI, que sí necesitan
    -- un color propio. Qué hacer con los 3 de sistema lo decide la Fase 3.
    "color"       "text",
    "is_system"   boolean DEFAULT false NOT NULL,
    -- Jerarquía VISUAL, no semántica (§4.2). No es un "nivel": la jerarquía
    -- real en un RBAC dinámico es la relación de subconjunto entre conjuntos
    -- de permisos, y se calcula. Se usa para ordenar la lista y para elegir
    -- qué insignia mostrar cuando alguien tiene varios roles aditivos.
    "sort_order"  integer DEFAULT 0 NOT NULL,
    "created_at"  timestamp with time zone DEFAULT "now"() NOT NULL,
    "created_by"  "uuid",
    "updated_at"  timestamp with time zone DEFAULT "now"() NOT NULL,
    "updated_by"  "uuid",
    CONSTRAINT "roles_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "roles_key_unique" UNIQUE ("key"),
    -- La key de un rol de sistema tiene que ser casteable a public.user_role.
    -- El formato general se restringe para que una key nunca traiga espacios
    -- ni mayúsculas: es lo que se escribe literal en las políticas RLS.
    CONSTRAINT "roles_key_format_chk" CHECK ("key" ~ '^[a-z][a-z0-9_]*$'),
    CONSTRAINT "roles_name_not_blank_chk" CHECK ("length"("btrim"("name")) > 0),
    CONSTRAINT "roles_color_format_chk" CHECK ("color" IS NULL OR "color" ~ '^#[0-9a-fA-F]{6}$')
);

ALTER TABLE "public"."roles" OWNER TO "postgres";

COMMENT ON TABLE "public"."roles" IS
'Catálogo de roles (RBAC Fase 1). Los 3 roles de sistema (owner/admin/advisor) tienen key igual al valor del enum public.user_role y is_system = true: no se borran y no se les puede cambiar la key, porque 11 funciones SQL de fan-out de notificaciones los nombran literalmente y borrarlos dejaría de notificar EN SILENCIO (§4.3). Escritura: solo por migración hasta que existan las RPC de §4.5.';

COMMENT ON COLUMN "public"."roles"."key" IS
'Clave estable. Para los roles de sistema debe coincidir con un valor de public.user_role: mientras profiles.role siga siendo el enum, es lo que permite que ese rol sea primario.';

COMMENT ON COLUMN "public"."roles"."name" IS
'Etiqueta visible. Para los roles aditivos ES el alias: un rol llamado "Asesor de logística" que contiene las claves de logística es, él mismo, el alias. No hay campo de alias aparte.';

COMMENT ON COLUMN "public"."roles"."sort_order" IS
'Orden VISUAL, no semántico (§4.2). La insignia muestra el rol aditivo de mayor sort_order y cae al rol base si no hay ninguno.';


-- -----------------------------------------------------------------------------
-- 2. permissions — el catálogo, fijo por código (§4.6)
-- -----------------------------------------------------------------------------
-- La PK es la clave literal, no un uuid sustituto (§4.2): es exactamente el
-- texto que aparece escrito dentro de las políticas RLS, y un id sustituto
-- agregaría un join a cada consulta y volvería ilegible el seed.
CREATE TABLE IF NOT EXISTS "public"."permissions" (
    "key"         "text" NOT NULL,
    "module"      "text" NOT NULL,
    "resource"    "text" NOT NULL,
    "action"      "text" NOT NULL,
    "name"        "text" NOT NULL,
    "description" "text" NOT NULL,
    -- §4.6: la columna que hace honesta la posición "el catálogo no se
    -- administra desde la UI". Cada permiso declara DÓNDE se aplica. El CHECK
    -- de abajo convierte en constraint el "está obligado a completar el campo"
    -- del diseño: no se puede sembrar un permiso sin decir qué protege.
    "enforced_at" "text" NOT NULL,
    "sort_order"  integer DEFAULT 0 NOT NULL,
    CONSTRAINT "permissions_pkey" PRIMARY KEY ("key"),
    CONSTRAINT "permissions_key_format_chk" CHECK ("key" ~ '^[a-z][a-z0-9_]*(\.[a-z][a-z0-9_]*)+$'),
    CONSTRAINT "permissions_enforced_at_not_blank_chk" CHECK ("length"("btrim"("enforced_at")) > 0)
);

ALTER TABLE "public"."permissions" OWNER TO "postgres";

COMMENT ON TABLE "public"."permissions" IS
'Catálogo de permisos. FIJO POR CÓDIGO (§4.6): se siembra por migración y la UI lo muestra en modo lectura. Un permiso es un punto de enforcement escrito en una política RLS o dentro de una función SECURITY DEFINER; crear la fila desde la interfaz no hace que ninguna política la consulte, y produciría un toggle que parece proteger algo y no protege nada. NO TIENE POLÍTICA DE ESCRITURA PARA NADIE: la ausencia de política ES el enforcement.';

COMMENT ON COLUMN "public"."permissions"."enforced_at" IS
'Dónde se aplica realmente esta clave: rls:<tabla>(<ops>), storage:<bucket>, fn:<función>. Obligatorio (CHECK). Si un permiso todavía no tiene punto de enforcement, el valor debe empezar con "pendiente:" y decirlo.';


-- -----------------------------------------------------------------------------
-- 3. role_permissions — la matriz
-- -----------------------------------------------------------------------------
-- on delete restrict desde permission_key: no se puede borrar del catálogo una
-- clave que algún rol usa (§4.2). granted_by sin FK, por el mismo motivo que
-- roles.created_by: mantener esta tabla fuera del TRUNCATE CASCADE de profiles.
CREATE TABLE IF NOT EXISTS "public"."role_permissions" (
    "role_id"        "uuid" NOT NULL REFERENCES "public"."roles"("id") ON DELETE CASCADE,
    "permission_key" "text" NOT NULL REFERENCES "public"."permissions"("key") ON DELETE RESTRICT,
    "granted_by"     "uuid",
    "granted_at"     timestamp with time zone DEFAULT "now"() NOT NULL,
    CONSTRAINT "role_permissions_pkey" PRIMARY KEY ("role_id", "permission_key")
);

ALTER TABLE "public"."role_permissions" OWNER TO "postgres";

CREATE INDEX IF NOT EXISTS "role_permissions_permission_key_idx"
  ON "public"."role_permissions" ("permission_key");

COMMENT ON TABLE "public"."role_permissions" IS
'Qué permisos contiene cada rol. Solo grants: no hay deny (§4.2). Sin herencia entre roles. Escritura: solo por migración hasta que existan las RPC de §4.5.';


-- -----------------------------------------------------------------------------
-- 4. user_roles — la asignación
-- -----------------------------------------------------------------------------
-- Multi-rol por unión (§4.4): permisos(usuario) = ⋃ permisos(rol asignado).
-- is_primary NO participa del cálculo de permisos; sirve para la insignia, el
-- dashboard por defecto y la perspectiva inicial.
--
-- Acá la FK a profiles SÍ va con ON DELETE CASCADE: al borrar una persona se
-- borran sus asignaciones, y el TRUNCATE CASCADE del seed la vacía junto con
-- profiles, que es exactamente lo correcto (los triggers de abajo la repueblan
-- cuando el seed vuelve a crear los perfiles).
CREATE TABLE IF NOT EXISTS "public"."user_roles" (
    "user_id"    "uuid" NOT NULL REFERENCES "public"."profiles"("id") ON DELETE CASCADE,
    "role_id"    "uuid" NOT NULL REFERENCES "public"."roles"("id")    ON DELETE RESTRICT,
    "is_primary" boolean DEFAULT false NOT NULL,
    "granted_by" "uuid" REFERENCES "public"."profiles"("id") ON DELETE SET NULL,
    "granted_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    CONSTRAINT "user_roles_pkey" PRIMARY KEY ("user_id", "role_id")
);

ALTER TABLE "public"."user_roles" OWNER TO "postgres";

-- ⚠ CORRECCIÓN DE SINTAXIS RESPECTO DEL DISEÑO.
-- §4.1 escribe `unique (user_id) where is_primary` como constraint de tabla.
-- Eso NO es sintaxis válida en PostgreSQL: un UNIQUE de tabla no admite
-- cláusula WHERE. La forma correcta es un índice único PARCIAL, que es lo que
-- el propio comentario de la línea de arriba en el documento ya describe bien.
CREATE UNIQUE INDEX IF NOT EXISTS "user_roles_one_primary_per_user_idx"
  ON "public"."user_roles" ("user_id") WHERE "is_primary";

CREATE INDEX IF NOT EXISTS "user_roles_role_id_idx"
  ON "public"."user_roles" ("role_id");

COMMENT ON TABLE "public"."user_roles" IS
'Qué roles tiene cada persona. Los permisos son la UNIÓN de los de todos sus roles (§4.4); is_primary NO participa de ese cálculo. Escritura: solo por migración y por los triggers de sincronización con profiles.role, hasta que existan las RPC de §4.5.';

COMMENT ON COLUMN "public"."user_roles"."is_primary" IS
'Rol base de la persona. Espejo de profiles.role mientras dure la migración. Mientras profiles.role sea el enum public.user_role, SOLO un rol de sistema puede ser primario — lo garantiza el trigger rbac_user_roles_guard().';


-- -----------------------------------------------------------------------------
-- 5. RLS y privilegios
-- -----------------------------------------------------------------------------
-- SELECT para authenticated; NINGUNA política de escritura para nadie (§4.6).
--
-- ⚠ NO usar FORCE ROW LEVEL SECURITY en estas tablas. has_permission() y
-- my_permissions() (Fase 2) son SECURITY DEFINER y corren como `postgres`, que
-- es el dueño; el dueño salta RLS salvo que se fuerce. Forzarla haría que la
-- fachada devolviera false para todo el mundo.
--
-- Que el SELECT sea abierto no agrega superficie: `profiles: leer todos
-- autenticado` ya deja que cualquier autenticado lea profiles.role de todos.
ALTER TABLE "public"."roles"            ENABLE ROW LEVEL SECURITY;
ALTER TABLE "public"."permissions"      ENABLE ROW LEVEL SECURITY;
ALTER TABLE "public"."role_permissions" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "public"."user_roles"       ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "roles: leer" ON "public"."roles";
CREATE POLICY "roles: leer" ON "public"."roles"
  FOR SELECT TO "authenticated" USING (true);

DROP POLICY IF EXISTS "permissions: leer" ON "public"."permissions";
CREATE POLICY "permissions: leer" ON "public"."permissions"
  FOR SELECT TO "authenticated" USING (true);

DROP POLICY IF EXISTS "role_permissions: leer" ON "public"."role_permissions";
CREATE POLICY "role_permissions: leer" ON "public"."role_permissions"
  FOR SELECT TO "authenticated" USING (true);

DROP POLICY IF EXISTS "user_roles: leer" ON "public"."user_roles";
CREATE POLICY "user_roles: leer" ON "public"."user_roles"
  FOR SELECT TO "authenticated" USING (true);

-- Privilegios de tabla. La lección de 20260803180000: no asumir el ACL, fijarlo.
--
-- Las ALTER DEFAULT PRIVILEGES de `postgres` sobre `public` conceden
-- `arwdDxtm` a authenticated en toda tabla nueva, así que estas tablas NACEN
-- con INSERT/UPDATE/DELETE para authenticated aunque no haya política que los
-- permita. Se revoca y se concede solo SELECT: el candado queda en el GRANT
-- (RLS ni se evalúa) además de en la ausencia de política.
--
-- A anon y a PUBLIC no se les concede nada. Se revoca explícitamente igual,
-- porque revocar solo a anon no cierra un grant a PUBLIC (anon es parte de
-- PUBLIC) — es exactamente el detalle que hacía que el REVOKE de
-- 20260803180000 no hiciera nada.
REVOKE ALL ON TABLE "public"."roles"            FROM PUBLIC, "anon", "authenticated";
REVOKE ALL ON TABLE "public"."permissions"      FROM PUBLIC, "anon", "authenticated";
REVOKE ALL ON TABLE "public"."role_permissions" FROM PUBLIC, "anon", "authenticated";
REVOKE ALL ON TABLE "public"."user_roles"       FROM PUBLIC, "anon", "authenticated";

GRANT SELECT ON TABLE "public"."roles"            TO "authenticated";
GRANT SELECT ON TABLE "public"."permissions"      TO "authenticated";
GRANT SELECT ON TABLE "public"."role_permissions" TO "authenticated";
GRANT SELECT ON TABLE "public"."user_roles"       TO "authenticated";

GRANT ALL ON TABLE "public"."roles"            TO "service_role";
GRANT ALL ON TABLE "public"."permissions"      TO "service_role";
GRANT ALL ON TABLE "public"."role_permissions" TO "service_role";
GRANT ALL ON TABLE "public"."user_roles"       TO "service_role";


-- -----------------------------------------------------------------------------
-- 6. Seed — los 3 roles de sistema
-- -----------------------------------------------------------------------------
-- key = valor del enum public.user_role. is_system = true (§4.3): no se borran
-- y no se les puede cambiar la key. El motivo NO es de seguridad: hay 11
-- funciones SQL que nombran esos literales para elegir destinatarios de
-- notificaciones, más agenda-list.ts que hace .eq('role','advisor'). Borrar el
-- rol admin no rompería ninguna política — rompería el fan-out de 9
-- notificaciones EN SILENCIO, porque `insert … select … where role in
-- ('admin','owner')` simplemente no devuelve filas.
--
-- Los `name` reproducen las etiquetas que hoy tiene roleBg en
-- src/components/ui/ui.tsx, para que la Fase 3 pueda leerlas de la base sin
-- cambiar lo que el usuario ve.
INSERT INTO "public"."roles" ("key", "name", "description", "is_system", "sort_order")
VALUES
  ('owner',   'Dueño',  'Control total del sistema, incluida la configuración global, los pagos y las analíticas.', true, 30),
  ('admin',   'Admin',  'Gestión de operaciones y equipo. Todo salvo lo exclusivo del dueño.',                      true, 20),
  ('advisor', 'Asesor', 'Trabaja sus propios leads, cotizaciones y vehículos.',                                     true, 10)
ON CONFLICT ("key") DO UPDATE SET
  "name"        = EXCLUDED."name",
  "description" = EXCLUDED."description",
  "is_system"   = EXCLUDED."is_system",
  "sort_order"  = EXCLUDED."sort_order",
  "updated_at"  = "now"();


-- -----------------------------------------------------------------------------
-- 7. Seed — el catálogo de permisos
-- -----------------------------------------------------------------------------
-- Las 7 claves de la fachada, con su mapeo ACTUAL exacto reflejado en
-- enforced_at, más logistics.read.all (que la Fase 2 pone a trabajar) y las 3
-- claves rbac.* de §4.7.
--
-- enforced_at está verificado contra la base, no copiado del diseño:
--   select tablename, policyname from pg_policies
--    where qual||with_check like '%has_permission%';
-- devuelve exactamente las 24 políticas listadas abajo.
INSERT INTO "public"."permissions"
  ("key", "module", "resource", "action", "name", "description", "enforced_at", "sort_order")
VALUES
  ('logistics.document.write', 'logistics', 'document', 'write',
   'Gestionar documentos',
   'Subir, editar y eliminar documentos de vehículos, y los archivos del bucket vehicle-files.',
   'rls:vehicle_documents(insert,update,delete); storage:objects(vehicle-files insert,update,delete)', 10),

  ('logistics.expense.write', 'logistics', 'expense', 'write',
   'Registrar gastos',
   'Crear, editar y eliminar los gastos logísticos de un vehículo.',
   'rls:vehicle_expenses(insert,update,delete)', 20),

  ('logistics.shipment.write', 'logistics', 'shipment', 'write',
   'Gestionar embarques',
   'Crear, editar y eliminar embarques y la composición de vehículos de cada uno.',
   'rls:shipments(insert,update,delete); rls:shipment_vehicles(insert,update,delete)', 30),

  ('logistics.customs.write', 'logistics', 'customs', 'write',
   'Gestionar nacionalizaciones',
   'Crear, editar y eliminar declaraciones aduaneras y los vehículos que amparan.',
   'rls:customs_declarations(insert,update,delete); rls:customs_declaration_vehicles(insert,update,delete)', 40),

  ('logistics.catalog.write', 'logistics', 'catalog', 'write',
   'Administrar catálogos de logística',
   'Alta, baja y edición de tipos de documento y categorías de gasto.',
   'rls:document_types(all); rls:expense_categories(all)', 50),

  ('logistics.margin.read', 'logistics', 'margin', 'read',
   'Ver márgenes',
   'Consultar el margen calculado de un vehículo: costos, gastos y utilidad.',
   'fn:get_vehicle_margin', 60),

  ('logistics.state_config.write', 'logistics', 'state_config', 'write',
   'Configurar requisitos de estado',
   'Definir qué documentos y condiciones exige cada estado logístico del vehículo.',
   'rls:vehicle_state_requirements(all)', 70),

  -- Sembrada acá; nadie la consulta hasta la Fase 2, que la usa para cerrar las
  -- dos fugas de la fachada de §2.3 y el primer renglón de
  -- can_access_vehicle_logistics().
  ('logistics.read.all', 'logistics', 'read', 'all',
   'Ver la logística de todos los vehículos',
   'Ver documentos, gastos, embarques y nacionalizaciones de cualquier vehículo, sin necesidad de tener asignado el lead correspondiente.',
   'rls:shipments(select); rls:customs_declarations(select); fn:can_access_vehicle_logistics', 80),

  -- §4.7. Todavía sin punto de enforcement: las RPC de §4.5 y la pantalla de
  -- administración llegan con la UI. enforced_at lo dice explícitamente en vez
  -- de insinuar que ya protegen algo.
  ('rbac.role.read', 'rbac', 'role', 'read',
   'Ver roles y permisos',
   'Ver la pantalla de roles y la matriz de permisos.',
   'pendiente: sin punto de enforcement hasta la UI de administración de RBAC', 100),

  ('rbac.role.write', 'rbac', 'role', 'write',
   'Administrar roles',
   'Crear, editar y borrar roles, y cambiar qué permisos contiene cada rol.',
   'pendiente: se aplicará en las RPC de otorgamiento (§4.5) y en sus políticas RLS', 110),

  ('rbac.user_role.write', 'rbac', 'user_role', 'write',
   'Asignar roles a usuarios',
   'Otorgar y revocar roles a las personas del equipo.',
   'pendiente: se aplicará en las RPC de otorgamiento (§4.5) y en sus políticas RLS', 120)
ON CONFLICT ("key") DO UPDATE SET
  "module"      = EXCLUDED."module",
  "resource"    = EXCLUDED."resource",
  "action"      = EXCLUDED."action",
  "name"        = EXCLUDED."name",
  "description" = EXCLUDED."description",
  "enforced_at" = EXCLUDED."enforced_at",
  "sort_order"  = EXCLUDED."sort_order";


-- -----------------------------------------------------------------------------
-- 8. El guardarraíl que el diseño no menciona
-- -----------------------------------------------------------------------------
-- El plan pide un trigger que sincronice profiles.role con la key del rol
-- primario. Ese trigger tiene que hacer `key::public.user_role`. Si alguien
-- marca como primario un rol cuya key NO está en el enum —exactamente lo que
-- va a pasar en cuanto existan roles aditivos como 'asesor_logistica'— el cast
-- revienta en tiempo de ejecución con
--     invalid input value for enum user_role: "asesor_logistica"
-- desde dentro de un trigger, en un lugar donde nadie lo espera y sin decir
-- cuál es la causa.
--
-- DÓNDE VA EL GUARDARRAÍL, Y POR QUÉ ACÁ:
--
--   · NO como CHECK constraint. is_system vive en `roles`, y un CHECK no puede
--     contener subconsultas. La alternativa declarativa —denormalizar is_system
--     dentro de user_roles y sostenerla con una FK compuesta a roles(id,
--     is_system) más un CHECK— funciona, pero agrega una columna redundante
--     que hay que mantener sincronizada con `roles` y más maquinaria que la que
--     el problema justifica.
--
--   · NO en la RPC que asigna el primario. Esa RPC todavía no existe (va con la
--     UI) y, sobre todo, sería esquivable: el fallo ocurre DENTRO del trigger de
--     sincronización, así que el guardia tiene que estar en la misma vía de
--     escritura que el trigger, no una capa más arriba. Una migración futura, un
--     psql o un service_role escribiendo la tabla directamente pasarían por
--     encima de un chequeo que viva solo en la RPC.
--
--   · SÍ como trigger BEFORE sobre user_roles. Cubre TODAS las vías de
--     escritura, dispara ANTES de que el sincronizador intente el cast, y puede
--     explicar la causa real. Es el mismo criterio con el que §9.1 elige un
--     CONSTRAINT TRIGGER para el invariante anti-bloqueo: validar el resultado
--     en la base, no la intención en el llamante.
--
-- Se completa con un guardia sobre `roles` (punto 8.b) que impide esquivarlo
-- volviendo is_system a un rol nuevo.
CREATE OR REPLACE FUNCTION "public"."rbac_user_roles_guard"() RETURNS "trigger"
    LANGUAGE "plpgsql" SECURITY DEFINER SET "search_path" = "public"
    AS $$
declare
  v_role record;
begin
  select r."key", r."is_system", r."name" into v_role
    from public.roles r where r.id = new.role_id;

  if not found then
    raise exception 'El rol % no existe.', new.role_id using errcode = '23503';
  end if;

  -- (1) El guardarraíl de §3.3: primario ⇒ rol de sistema.
  if new.is_primary and not v_role.is_system then
    raise exception
      'El rol "%" (%) no puede ser primario: profiles.role sigue siendo el enum public.user_role y solo los roles de sistema (owner, admin, advisor) tienen una key que ese enum acepta. Asignalo como rol secundario (is_primary = false); los permisos se combinan igual, porque se unen (§4.4).',
      v_role.name, v_role.key
      using errcode = '23514',
            hint = 'Un rol nuevo solo podrá ser primario cuando se retire el enum public.user_role (Fase 9, opcional).';
  end if;

  -- (2) La recíproca: rol de sistema ⇒ primario. Junto con (1) da
  -- "primario ⟺ de sistema", o sea: cada persona tiene EXACTAMENTE UN rol de
  -- sistema y es su primario.
  --
  -- Sin esto, `owner`/`admin`/`advisor` podrían asignarse como secundarios, y
  -- entonces profiles.role mentiría: las ~90 políticas viejas que comparan el
  -- enum verían 'advisor' mientras la fachada, que une los permisos de todos
  -- los roles, le daría los de admin. Dos fuentes de verdad discrepando sobre
  -- la misma persona es exactamente lo que la doble escritura existe para
  -- evitar. Las capacidades extra se suman con roles ADITIVOS (is_system =
  -- false), que es el mecanismo de P1/P3.
  if v_role.is_system and not new.is_primary then
    raise exception
      'El rol de sistema "%" (%) solo puede asignarse como primario: es el espejo de profiles.role, y como secundario haría que las políticas que leen el enum y la fachada de permisos discrepen sobre la misma persona. Para sumar capacidades, creá un rol aditivo (is_system = false) con las claves que necesite.',
      v_role.name, v_role.key using errcode = '23514';
  end if;

  return new;
end;
$$;

ALTER FUNCTION "public"."rbac_user_roles_guard"() OWNER TO "postgres";

COMMENT ON FUNCTION "public"."rbac_user_roles_guard"() IS
'Guardarraíl de user_roles: is_primary ⟺ roles.is_system. (1) Un rol NO de sistema no puede ser primario, porque profiles.role es el enum public.user_role y el sincronizador tiene que castear la key. (2) Un rol de sistema no puede ser secundario, porque entonces profiles.role dejaría de describir a la persona. Va en un trigger BEFORE, y no en la RPC, para que ninguna vía de escritura lo esquive.';

DROP TRIGGER IF EXISTS "rbac_user_roles_guard" ON "public"."user_roles";
CREATE TRIGGER "rbac_user_roles_guard"
  BEFORE INSERT OR UPDATE ON "public"."user_roles"
  FOR EACH ROW EXECUTE FUNCTION "public"."rbac_user_roles_guard"();


-- 8.b — Guardia de `roles`: hace que el de arriba no se pueda esquivar.
-- Sin esto, bastaría con `update roles set is_system = true where key =
-- 'asesor_logistica'` para volver primario un rol que el enum no acepta, y el
-- cast del sincronizador volvería a reventar. Implementa además las reglas de
-- is_system de §4.3 (no se borran, no se les cambia la key).
CREATE OR REPLACE FUNCTION "public"."rbac_roles_guard"() RETURNS "trigger"
    LANGUAGE "plpgsql" SECURITY DEFINER SET "search_path" = "public"
    AS $$
begin
  if tg_op = 'DELETE' then
    if old.is_system then
      raise exception
        'El rol de sistema "%" no se puede borrar: 11 funciones de fan-out de notificaciones nombran su key literalmente y dejarían de notificar en silencio (§4.3).',
        old.key using errcode = '23514';
    end if;
    return old;
  end if;

  -- is_system es inmutable en los dos sentidos. Se fija al sembrar el rol por
  -- migración y nunca cambia: en un sentido protegería de menos (un rol nuevo
  -- pasaría a poder ser primario), en el otro de más (se perdería el candado
  -- de §4.3 sobre los tres roles actuales).
  if new.is_system is distinct from old.is_system then
    raise exception
      'is_system no se puede cambiar. Es la marca de que el código nombra esa key literalmente; se fija al crear el rol en una migración.'
      using errcode = '23514';
  end if;

  if old.is_system and new.key is distinct from old.key then
    raise exception
      'No se puede cambiar la key del rol de sistema "%" (§4.3). El nombre visible, la descripción y el color sí se pueden editar.',
      old.key using errcode = '23514';
  end if;

  new.updated_at := now();
  return new;
end;
$$;

ALTER FUNCTION "public"."rbac_roles_guard"() OWNER TO "postgres";

COMMENT ON FUNCTION "public"."rbac_roles_guard"() IS
'Reglas de is_system (§4.3): los roles de sistema no se borran y no se les cambia la key; is_system es inmutable para cualquier rol. Sin este guardia, el guardarraíl de user_roles se esquivaría marcando is_system en un rol nuevo.';

DROP TRIGGER IF EXISTS "rbac_roles_guard" ON "public"."roles";
CREATE TRIGGER "rbac_roles_guard"
  BEFORE UPDATE OR DELETE ON "public"."roles"
  FOR EACH ROW EXECUTE FUNCTION "public"."rbac_roles_guard"();


-- -----------------------------------------------------------------------------
-- 9. Doble escritura: profiles.role ⇄ user_roles(is_primary)
-- -----------------------------------------------------------------------------
-- El diseño pide un trigger user_roles → profiles.role, y modificar
-- set_user_role() para que escriba también en user_roles.
--
-- Acá se hace la sincronización en los DOS sentidos POR TRIGGER, y NO se toca
-- set_user_role(). Es estrictamente mejor: el sentido profiles → user_roles
-- cubre de una sola vez set_user_role(), handle_new_user() (que inserta el
-- perfil con el DEFAULT 'advisor' del enum y por lo tanto también necesita su
-- fila en user_roles), los UPDATE del seed, y cualquier PATCH directo por
-- PostgREST amparado en `profiles: admin editar` / `profiles: owner editar`.
-- Modificar set_user_role() habría dejado esos otros cuatro caminos afuera.
--
-- TERMINACIÓN DE LA RECURSIÓN MUTUA — los dos sentidos se cortan solos:
--   · profiles → user_roles hace un UPSERT cuyo DO UPDATE lleva
--     `where not ur.is_primary`: si ya era primario, afecta 0 filas y no
--     dispara nada.
--   · user_roles → profiles hace un UPDATE con
--     `where p.role is distinct from <key>`: si ya coincide, afecta 0 filas.
--   Como cada sentido solo escribe cuando hay algo que cambiar, y el otro
--   sentido escribe justamente el valor que lo dejaría igual, la segunda
--   pasada siempre toca 0 filas.

-- 9.a — user_roles(is_primary) → profiles.role
CREATE OR REPLACE FUNCTION "public"."rbac_sync_profile_role"() RETURNS "trigger"
    LANGUAGE "plpgsql" SECURITY DEFINER SET "search_path" = "public"
    AS $$
declare
  v_key text;
begin
  if not new.is_primary then
    return null;
  end if;

  select r."key" into v_key from public.roles r where r.id = new.role_id;

  -- El cast es seguro: rbac_user_roles_guard() ya rechazó, en el BEFORE, todo
  -- rol primario que no sea de sistema.
  update public.profiles p
     set role = v_key::public.user_role
   where p.id = new.user_id
     and p.role is distinct from v_key::public.user_role;

  return null;
end;
$$;

ALTER FUNCTION "public"."rbac_sync_profile_role"() OWNER TO "postgres";

COMMENT ON FUNCTION "public"."rbac_sync_profile_role"() IS
'Doble escritura, sentido user_roles → profiles. Copia la key del rol primario a profiles.role. El UPDATE lleva `is distinct from` para que, cuando ya coincidan, afecte 0 filas y no realimente al trigger del otro sentido.';

DROP TRIGGER IF EXISTS "rbac_sync_profile_role" ON "public"."user_roles";
CREATE TRIGGER "rbac_sync_profile_role"
  AFTER INSERT OR UPDATE ON "public"."user_roles"
  FOR EACH ROW EXECUTE FUNCTION "public"."rbac_sync_profile_role"();


-- 9.b — profiles.role → user_roles(is_primary)
CREATE OR REPLACE FUNCTION "public"."rbac_sync_user_primary_role"() RETURNS "trigger"
    LANGUAGE "plpgsql" SECURITY DEFINER SET "search_path" = "public"
    AS $$
declare
  v_role_id uuid;
begin
  if tg_op = 'UPDATE' and old.role is not distinct from new.role then
    return null;
  end if;

  select r.id into v_role_id
    from public.roles r where r."key" = new.role::text;

  if v_role_id is null then
    -- Solo puede pasar si alguien borró un rol de sistema, cosa que
    -- rbac_roles_guard() impide. Se avisa en vez de dejar la divergencia.
    raise exception
      'No hay ningún rol con key "%" en public.roles: profiles.role y user_roles quedarían divergentes.',
      new.role::text using errcode = '23503';
  end if;

  -- Se BORRA el rol de sistema anterior, no se degrada a secundario.
  --
  -- Degradarlo sería un bug de retención de privilegios: los permisos son la
  -- unión de los de TODOS los roles asignados (§4.4), así que un admin al que
  -- se le pasa a advisor conservaría, como rol secundario, las 7 claves de la
  -- fachada que la Fase 2 siembra en `admin`. set_user_role(x,'advisor')
  -- dejaría de quitar permisos — un cambio de comportamiento silencioso
  -- respecto de hoy.
  --
  -- Solo se borran roles DE SISTEMA: los aditivos (is_system = false) son
  -- capacidades otorgadas aparte y sobreviven al cambio de rol base.
  --
  -- Va antes del insert: el índice único parcial
  -- user_roles_one_primary_per_user_idx se evalúa por sentencia, así que este
  -- orden evita el conflicto transitorio.
  delete from public.user_roles ur
   where ur.user_id = new.id
     and ur.role_id <> v_role_id
     and exists (select 1 from public.roles r where r.id = ur.role_id and r.is_system);

  -- granted_by se resuelve con una subconsulta contra profiles en vez de
  -- auth.uid() a secas: durante el alta de usuarios el trigger corre desde
  -- handle_new_user() con GoTrue como llamante (auth.uid() nulo, o un uid que
  -- todavía no tiene fila), y la FK granted_by → profiles rechazaría el valor.
  insert into public.user_roles as ur ("user_id", "role_id", "is_primary", "granted_by")
  values (new.id, v_role_id, true,
          (select p.id from public.profiles p where p.id = auth.uid()))
  on conflict ("user_id", "role_id") do update
     set is_primary = true
   where not ur.is_primary;

  return null;
end;
$$;

ALTER FUNCTION "public"."rbac_sync_user_primary_role"() OWNER TO "postgres";

COMMENT ON FUNCTION "public"."rbac_sync_user_primary_role"() IS
'Doble escritura, sentido profiles → user_roles. Cubre set_user_role(), handle_new_user(), el seed y cualquier PATCH directo sobre profiles.role, sin tocar ninguna de esas funciones. El DO UPDATE lleva `where not ur.is_primary` para que, cuando ya coincidan, afecte 0 filas y no realimente al trigger del otro sentido.';

DROP TRIGGER IF EXISTS "rbac_sync_user_primary_role" ON "public"."profiles";
CREATE TRIGGER "rbac_sync_user_primary_role"
  AFTER INSERT OR UPDATE OF "role" ON "public"."profiles"
  FOR EACH ROW EXECUTE FUNCTION "public"."rbac_sync_user_primary_role"();


-- 9.c — El invariante de coherencia, verificado al COMMIT
--
-- Los triggers de 9.a/9.b mantienen las dos representaciones alineadas por las
-- vías normales. Este CONSTRAINT TRIGGER verifica el RESULTADO, que es lo que
-- lo hace inmune a caminos que nadie previó (un borrado directo del rol
-- primario, una migración futura, un service_role escribiendo la tabla).
--
-- Es la misma técnica que §9.1 —validar el resultado en la base, no la
-- intención en el llamante— pero NO es el invariante de §9.1: aquel garantiza
-- que siempre quede alguien capaz de administrar permisos y llega con la UI.
-- Este solo dice que profiles.role y el rol primario de user_roles describen a
-- la misma persona del mismo modo.
--
-- DEFERRABLE INITIALLY DEFERRED es imprescindible: 9.b borra el rol de sistema
-- anterior y recién después inserta el nuevo, así que la transacción pasa por
-- un estado intermedio sin rol primario. Diferir al COMMIT permite ese paso y
-- sigue rechazando el resultado final inválido.
CREATE OR REPLACE FUNCTION "public"."rbac_assert_role_coherence"() RETURNS "trigger"
    LANGUAGE "plpgsql" SECURITY DEFINER SET "search_path" = "public"
    AS $$
declare
  v_user_id      uuid;
  v_profile_role text;
  v_primary_key  text;
  v_primaries    bigint;
begin
  -- Con IF, no con un CASE: en un trigger de DELETE la variable NEW está sin
  -- asignar y basta con nombrarla en una expresión para que plpgsql aborte con
  -- "record new is not assigned yet".
  if tg_op = 'DELETE' then
    if tg_table_name = 'profiles' then v_user_id := old.id; else v_user_id := old.user_id; end if;
  else
    if tg_table_name = 'profiles' then v_user_id := new.id; else v_user_id := new.user_id; end if;
  end if;

  select p.role::text into v_profile_role
    from public.profiles p where p.id = v_user_id;

  -- El perfil ya no existe (borrado + cascada sobre user_roles): nada que
  -- verificar.
  if not found then
    return null;
  end if;

  select count(*), min(r."key") into v_primaries, v_primary_key
    from public.user_roles ur
    join public.roles r on r.id = ur.role_id
   where ur.user_id = v_user_id and ur.is_primary;

  if v_primaries <> 1 then
    raise exception
      'El usuario % quedaría con % roles primarios: profiles.role y user_roles tienen que describir el mismo rol base.',
      v_user_id, v_primaries using errcode = '23514';
  end if;

  if v_primary_key is distinct from v_profile_role then
    raise exception
      'Divergencia entre profiles.role (%) y el rol primario de user_roles (%) para el usuario %.',
      v_profile_role, v_primary_key, v_user_id using errcode = '23514';
  end if;

  return null;
end;
$$;

ALTER FUNCTION "public"."rbac_assert_role_coherence"() OWNER TO "postgres";

COMMENT ON FUNCTION "public"."rbac_assert_role_coherence"() IS
'Invariante de la doble escritura, verificado al COMMIT: todo perfil existente tiene exactamente un rol primario en user_roles y su key coincide con profiles.role. Valida el RESULTADO, no la operación, así que cubre también los caminos que los triggers de sincronización no ven. NO es el invariante anti-bloqueo de §9.1, que llega con la UI.';

DROP TRIGGER IF EXISTS "rbac_assert_role_coherence_user_roles" ON "public"."user_roles";
CREATE CONSTRAINT TRIGGER "rbac_assert_role_coherence_user_roles"
  AFTER INSERT OR UPDATE OR DELETE ON "public"."user_roles"
  DEFERRABLE INITIALLY DEFERRED
  FOR EACH ROW EXECUTE FUNCTION "public"."rbac_assert_role_coherence"();

DROP TRIGGER IF EXISTS "rbac_assert_role_coherence_profiles" ON "public"."profiles";
CREATE CONSTRAINT TRIGGER "rbac_assert_role_coherence_profiles"
  AFTER INSERT OR UPDATE OF "role" ON "public"."profiles"
  DEFERRABLE INITIALLY DEFERRED
  FOR EACH ROW EXECUTE FUNCTION "public"."rbac_assert_role_coherence"();


-- -----------------------------------------------------------------------------
-- 10. Backfill de user_roles desde profiles.role
-- -----------------------------------------------------------------------------
INSERT INTO "public"."user_roles" ("user_id", "role_id", "is_primary")
SELECT p."id", r."id", true
  FROM "public"."profiles" p
  JOIN "public"."roles" r ON r."key" = p."role"::text
ON CONFLICT ("user_id", "role_id") DO UPDATE SET "is_primary" = true;


-- -----------------------------------------------------------------------------
-- 11. Verificación en línea — la migración falla si quedó divergencia
-- -----------------------------------------------------------------------------
-- Es la comprobación que §7 Fase 1 pide como criterio de avance, corrida acá
-- para que un backfill incompleto no pase inadvertido hasta el smoke.
DO $verify$
declare
  v_diverge  bigint;
  v_missing  bigint;
begin
  select count(*) into v_diverge
    from public.profiles p
    join public.user_roles ur on ur.user_id = p.id and ur.is_primary
    join public.roles r on r.id = ur.role_id
   where r."key" <> p."role"::text;

  select count(*) into v_missing
    from public.profiles p
   where not exists (
     select 1 from public.user_roles ur where ur.user_id = p.id and ur.is_primary
   );

  if v_diverge > 0 or v_missing > 0 then
    raise exception
      'RBAC Fase 1: backfill inconsistente — % perfiles con rol primario distinto de profiles.role, % perfiles sin rol primario.',
      v_diverge, v_missing;
  end if;

  raise notice 'RBAC Fase 1: % perfiles con rol primario coherente con profiles.role.',
    (select count(*) from public.profiles);
end
$verify$;
