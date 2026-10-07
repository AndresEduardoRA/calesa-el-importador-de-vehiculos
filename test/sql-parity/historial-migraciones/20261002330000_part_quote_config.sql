-- =============================================================================
-- 20261002330000 — Repuestos B9: la configuración del cotizador de repuestos
-- -----------------------------------------------------------------------------
-- B9 de docs/repuestos-y-flujos.md (§5.1, §5.3, §9.1, §12, §14 #4 y #9).
-- Lo que el cotizador de repuestos (B10) va a leer: el factor de los importados
-- (el ×1,15 del Excel), el recargo de los locales (el +4 %), la tabla de
-- logística por tramo de costo (0–100 → 30 … 5001–6000 → 600) y el tamaño de la
-- caja por tipo de pieza. Todo se carga desde /configuracion/cotizacion; la
-- migración NO trae ningún valor.
--
-- QUÉ ENTRA
--   1. part_quote_settings: factor de importados y recargo de locales. SÓLO SE
--      AGREGAN FILAS; la vigente es la de id más alto.
--   2. part_logistics_brackets: los tramos de costo → monto de logística, con su
--      moneda, y un EXCLUDE de rangos activos (uno por moneda).
--   3. part_type_box_rates: el monto de la caja de cada tipo de pieza, con su
--      moneda.
--   4. La clave parts.quote_config.write (owner y admin) y, con ella, la lectura
--      de part_types para quien sólo tiene esa clave.
--
-- LA MONEDA (decisión #9 de §14: cada monto lleva la suya). UNA POR FILA, no una
-- por configuración. Tres razones, la tercera es la que decide:
--   a) Es lo que ya hacen part_items.price_currency, part_purchases.currency y
--      part_project_payments.currency (B7): el monto y su moneda en la misma fila.
--   b) Una moneda «de la configuración» tendría que vivir en part_quote_settings,
--      que es otra tabla: cambiarla re-rotularía de golpe todos los tramos y
--      cajas ya cargados sin tocar ninguno. Con la moneda en la misma fila, nada
--      cambia de significado sin una edición de esa fila.
--   c) El snapshot de una cotización (config_snapshot, B10) copia filas; una fila
--      que ya dice «USD» o «BOB» se explica sola, sin consultar qué configuración
--      estaba vigente.
-- DEFAULT 'USD' constante (sin backfill: las tablas nacen vacías). Los dos límites
-- de un tramo y su monto están en LA MISMA moneda: «0–100 USD → 30 USD». El
-- factor y el recargo son razones, no plata: no llevan moneda.
-- Qué le toca resolver a B10 al combinar esto con líneas en BOB: ver
-- docs/DECISIONES.md, «B9 — la moneda de los tramos y de las cajas».
--
-- EL TRAMO. El límite superior PERTENECE al tramo: numrange(min_cost, max_cost,
-- '(]'), es decir «más de min_cost y hasta max_cost inclusive». 100 cae en el
-- primer tramo (0, 100]; 100,01 cae en el siguiente (100, 200]. Por eso el límite
-- inferior que se guarda de un tramo es el superior del anterior, no 100,01.
-- Un costo de exactamente 0 no cae en ningún tramo con '(]': B10 lo trata.
--
-- SOLAPES. Dos tramos ACTIVOS de la MISMA moneda no pueden solaparse. La garantía
-- es un EXCLUDE (un rango solo no necesita btree_gist, que no está instalado; por
-- eso hay uno por moneda, con WHERE, en vez de un solo EXCLUDE con «currency WITH
-- =», que sí lo necesitaría). El CHECK de moneda admite exactamente USD y BOB y
-- hay un EXCLUDE para cada una: una moneda nueva exige las dos cosas, y
-- part-quote-config.sql-parity.test.ts falla si falta alguna.
-- El EXCLUDE responde con «conflicting key value violates exclusion constraint»,
-- que no le sirve a nadie. Un trigger BEFORE corre primero y responde en
-- castellano nombrando el tramo en conflicto (23P01, HINT 'tramo_solapado'); el
-- EXCLUDE queda de red para dos altas simultáneas, que el trigger no ve.
--
-- QUIÉN LEE Y QUIÉN ESCRIBE. Las tres tablas se leen y se escriben con
-- parts.quote_config.write. El factor es el margen del negocio: no se abre a
-- todo el que lee repuestos. B10 le suma a la lectura parts.quote.write (la clave
-- de quien cotiza) en la migración que crea esa clave, junto con la de part_types
-- de más abajo: una clave nace con su punto de enforcement.
-- Una persona con SÓLO esta clave necesita ver los tipos de pieza para poner una
-- caja a cada uno, y part_types se lee con parts.project.read: la política
-- «part_types: leer» pasa a aceptar también parts.quote_config.write.
--
-- part_type_box_rates.part_type_id es RESTRICT: un tipo con cajas cargadas no se
-- borra. El borrado de catálogos (delete_parts_catalog_entry) cuenta las FK que
-- apuntan al catálogo por pg_constraint, así que esta ya cuenta como «en uso» y
-- el mensaje sale solo; se desactiva el tipo, o se borra primero su caja.
--
-- SIN AUDITORÍA POR FILA, como las celdas de part_items y las compras de B7: lo
-- que queda es created_by/updated_by/created_at/updated_at (los sella un trigger,
-- sin GRANT de esas columnas). part_quote_settings guarda además quién cargó cada
-- versión: es la historia de «quién cambió qué».
--
-- PAPELERA. Ninguna de las tres tablas referencia una raíz de la papelera
-- (vehicles, catalog_vehicles, office_vehicles, quotes). Ninguna función nueva
-- las nombra.
--
-- ACL (CLAUDE.md, «anon siempre cerrado»): REVOKE ALL … FROM anon estático y con
-- firma completa en cada tabla y función de este archivo. Toda política nueva
-- lleva TO authenticated.
--
-- DATOS: ninguno. Sólo las filas de permissions y role_permissions (la clave y
-- su concesión a owner y admin por roles.key), con ON CONFLICT DO NOTHING. El
-- test part-quote-config.sql-parity.test.ts falla si aparece cualquier otro
-- INSERT.
--
-- REVERSIÓN: «part_types: leer» vuelve a USING (has_permission('parts.project.read'));
-- DROP de las tres tablas y de sus dos funciones de trigger; DELETE de la clave.
-- =============================================================================

BEGIN;

-- -----------------------------------------------------------------------------
-- 1. part_quote_settings: el factor de importados y el recargo de locales
-- -----------------------------------------------------------------------------
-- Sólo se agrega: no hay GRANT de UPDATE ni de DELETE ni política para ellos. La
-- vigente es la de id más alto (identity: ordena sin empates, a diferencia de un
-- timestamp). Sin ninguna fila, el cotizador muestra «Falta configurar el
-- cotizador de repuestos». Nada se siembra.

CREATE TABLE "public"."part_quote_settings" (
    "id" bigint GENERATED ALWAYS AS IDENTITY NOT NULL,
    "import_factor" numeric(8,4) NOT NULL,
    "local_surcharge" numeric(8,4) NOT NULL,
    "created_by" "uuid" DEFAULT "auth"."uid"(),
    "created_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    CONSTRAINT "part_quote_settings_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "part_quote_settings_import_factor_check" CHECK (("import_factor" > (0)::numeric)),
    CONSTRAINT "part_quote_settings_local_surcharge_check" CHECK (("local_surcharge" >= (0)::numeric))
);

ALTER TABLE "public"."part_quote_settings" OWNER TO "postgres";

COMMENT ON TABLE "public"."part_quote_settings" IS 'Configuración del cotizador de repuestos (§9.1 de docs/repuestos-y-flujos.md): el factor de los importados y el recargo de los locales. SÓLO SE AGREGAN FILAS: la vigente es la de id más alto, y las anteriores son la historia de quién cambió qué. Sin ninguna fila el cotizador muestra «Falta configurar el cotizador de repuestos». Lectura y alta con parts.quote_config.write; ni UPDATE ni DELETE. No lleva moneda: son razones, no plata. Ninguna migración la llena.';
COMMENT ON COLUMN "public"."part_quote_settings"."import_factor" IS 'Multiplicador sobre el COSTO de una línea importada (el ×1,15 del Excel se guarda como 1.15). Sólo sobre el costo, no sobre logística ni caja (decisión #4 de §14). Siempre > 0.';
COMMENT ON COLUMN "public"."part_quote_settings"."local_surcharge" IS 'Recargo sobre (costo + logística + caja) de una línea local (el +4 % del Excel se guarda como 0.04). 0 = sin recargo. Nunca negativo.';
COMMENT ON COLUMN "public"."part_quote_settings"."created_by" IS 'Quién cargó esta versión: DEFAULT auth.uid(); el cliente no lo escribe (sin GRANT de INSERT). ON DELETE SET NULL: borrar a la persona no borra la historia.';

ALTER TABLE "public"."part_quote_settings"
    ADD CONSTRAINT "part_quote_settings_created_by_fkey" FOREIGN KEY ("created_by") REFERENCES "public"."profiles"("id") ON DELETE SET NULL;

-- -----------------------------------------------------------------------------
-- 2. part_logistics_brackets: logística por tramo de costo
-- -----------------------------------------------------------------------------

CREATE TABLE "public"."part_logistics_brackets" (
    "id" "uuid" DEFAULT "gen_random_uuid"() NOT NULL,
    "min_cost" numeric(12,2) NOT NULL,
    "max_cost" numeric(12,2) NOT NULL,
    "amount" numeric(12,2) NOT NULL,
    "currency" "text" DEFAULT 'USD'::"text" NOT NULL,
    "is_active" boolean DEFAULT true NOT NULL,
    "created_by" "uuid",
    "updated_by" "uuid",
    "created_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    "updated_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    CONSTRAINT "part_logistics_brackets_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "part_logistics_brackets_min_cost_check" CHECK (("min_cost" >= (0)::numeric)),
    CONSTRAINT "part_logistics_brackets_range_check" CHECK (("max_cost" > "min_cost")),
    CONSTRAINT "part_logistics_brackets_amount_check" CHECK (("amount" >= (0)::numeric)),
    CONSTRAINT "part_logistics_brackets_currency_chk" CHECK (("currency" = ANY (ARRAY['USD'::"text", 'BOB'::"text"])))
);

ALTER TABLE "public"."part_logistics_brackets" OWNER TO "postgres";

COMMENT ON TABLE "public"."part_logistics_brackets" IS 'Tramos de logística del cotizador de repuestos (§9.1): para un costo en (min_cost, max_cost] se suma amount, en currency. El límite SUPERIOR pertenece al tramo (100 → el primero; 100,01 → el siguiente). Dos tramos activos de la misma moneda no se solapan (un EXCLUDE por moneda, más un trigger que lo dice en castellano nombrando el tramo en conflicto). Lectura y escritura con parts.quote_config.write. Por encima del último tramo no hay valor por defecto (decisión #4 de §14, abierta). Ninguna migración la llena.';
COMMENT ON COLUMN "public"."part_logistics_brackets"."min_cost" IS 'Límite inferior, EXCLUSIVO: «más de min_cost». Es el límite superior del tramo anterior (100), no el 100,01 del Excel. En la moneda de currency. >= 0.';
COMMENT ON COLUMN "public"."part_logistics_brackets"."max_cost" IS 'Límite superior, INCLUSIVO: «hasta max_cost». En la moneda de currency. Siempre > min_cost.';
COMMENT ON COLUMN "public"."part_logistics_brackets"."amount" IS 'Lo que se suma de logística a una línea cuyo costo cae en el tramo, en currency.';
COMMENT ON COLUMN "public"."part_logistics_brackets"."currency" IS 'Moneda de los dos límites Y del monto: USD | BOB (decisión #9, §14), UNA POR FILA. DEFAULT USD constante, sin backfill. Los tramos de una moneda no se solapan entre sí; uno de USD y uno de BOB no se comparan.';
COMMENT ON COLUMN "public"."part_logistics_brackets"."is_active" IS 'Un tramo inactivo no se aplica ni cuenta para los solapes. Se desactiva en vez de borrar cuando se quiere conservar el valor.';

ALTER TABLE "public"."part_logistics_brackets"
    ADD CONSTRAINT "part_logistics_brackets_created_by_fkey" FOREIGN KEY ("created_by") REFERENCES "public"."profiles"("id") ON DELETE SET NULL;
ALTER TABLE "public"."part_logistics_brackets"
    ADD CONSTRAINT "part_logistics_brackets_updated_by_fkey" FOREIGN KEY ("updated_by") REFERENCES "public"."profiles"("id") ON DELETE SET NULL;

-- Dos tramos activos de la MISMA moneda no pueden solaparse. Un EXCLUDE por
-- moneda con su WHERE: mezclar «currency WITH =» con el rango en un solo EXCLUDE
-- pediría btree_gist. El rango es (min, max]: el límite superior es del tramo.
ALTER TABLE "public"."part_logistics_brackets"
    ADD CONSTRAINT "part_logistics_brackets_no_overlap_usd" EXCLUDE USING "gist" ("numrange"("min_cost", "max_cost", '(]'::"text") WITH &&) WHERE (("is_active" AND ("currency" = 'USD'::"text")));
ALTER TABLE "public"."part_logistics_brackets"
    ADD CONSTRAINT "part_logistics_brackets_no_overlap_bob" EXCLUDE USING "gist" ("numrange"("min_cost", "max_cost", '(]'::"text") WITH &&) WHERE (("is_active" AND ("currency" = 'BOB'::"text")));

-- -----------------------------------------------------------------------------
-- 3. part_type_box_rates: la caja de cada tipo de pieza
-- -----------------------------------------------------------------------------

CREATE TABLE "public"."part_type_box_rates" (
    "id" "uuid" DEFAULT "gen_random_uuid"() NOT NULL,
    "part_type_id" "uuid" NOT NULL,
    "amount" numeric(12,2) NOT NULL,
    "currency" "text" DEFAULT 'USD'::"text" NOT NULL,
    "created_by" "uuid",
    "updated_by" "uuid",
    "created_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    "updated_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    CONSTRAINT "part_type_box_rates_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "part_type_box_rates_amount_check" CHECK (("amount" >= (0)::numeric)),
    CONSTRAINT "part_type_box_rates_currency_chk" CHECK (("currency" = ANY (ARRAY['USD'::"text", 'BOB'::"text"]))),
    CONSTRAINT "part_type_box_rates_type_currency_key" UNIQUE ("part_type_id", "currency")
);

ALTER TABLE "public"."part_type_box_rates" OWNER TO "postgres";

COMMENT ON TABLE "public"."part_type_box_rates" IS 'El monto de la caja de cada tipo de pieza, para el cotizador de repuestos (§9.1). Una fila por (tipo, moneda): un tipo puede tener su caja en USD y en BOB. Lectura y escritura con parts.quote_config.write. Un tipo con cajas cargadas no se borra (RESTRICT). Ninguna migración la llena.';
COMMENT ON COLUMN "public"."part_type_box_rates"."part_type_id" IS 'El tipo de pieza (part_types). ON DELETE RESTRICT; el borrado de catálogos ya cuenta esta FK como «en uso». No se edita después de crear (sin GRANT de UPDATE): para cambiar de tipo se borra la caja y se agrega otra.';
COMMENT ON COLUMN "public"."part_type_box_rates"."amount" IS 'Lo que se suma de caja a una línea de este tipo, en currency.';
COMMENT ON COLUMN "public"."part_type_box_rates"."currency" IS 'Moneda de amount: USD | BOB (decisión #9, §14), UNA POR FILA. DEFAULT USD constante, sin backfill.';

ALTER TABLE "public"."part_type_box_rates"
    ADD CONSTRAINT "part_type_box_rates_part_type_id_fkey" FOREIGN KEY ("part_type_id") REFERENCES "public"."part_types"("id") ON DELETE RESTRICT;
ALTER TABLE "public"."part_type_box_rates"
    ADD CONSTRAINT "part_type_box_rates_created_by_fkey" FOREIGN KEY ("created_by") REFERENCES "public"."profiles"("id") ON DELETE SET NULL;
ALTER TABLE "public"."part_type_box_rates"
    ADD CONSTRAINT "part_type_box_rates_updated_by_fkey" FOREIGN KEY ("updated_by") REFERENCES "public"."profiles"("id") ON DELETE SET NULL;

-- -----------------------------------------------------------------------------
-- 4. Triggers: quién registró, y el solape dicho en castellano
-- -----------------------------------------------------------------------------

CREATE OR REPLACE FUNCTION "public"."stamp_part_quote_config_row"() RETURNS "trigger"
    LANGUAGE "plpgsql"
    SET "search_path" TO 'public'
    AS $$
begin
  if tg_op = 'INSERT' then
    new.created_by := coalesce(auth.uid(), new.created_by);
    new.updated_by := coalesce(auth.uid(), new.updated_by);
    return new;
  end if;

  new.created_by := old.created_by;
  new.updated_by := coalesce(auth.uid(), new.updated_by);
  return new;
end;
$$;

ALTER FUNCTION "public"."stamp_part_quote_config_row"() OWNER TO "postgres";

COMMENT ON FUNCTION "public"."stamp_part_quote_config_row"() IS 'BEFORE INSERT OR UPDATE de part_logistics_brackets y part_type_box_rates: pone created_by/updated_by con auth.uid() (el cliente no los escribe: sin GRANT) y no deja que un UPDATE cambie created_by. SECURITY INVOKER. docs/repuestos-y-flujos.md §9.1.';

REVOKE ALL ON FUNCTION "public"."stamp_part_quote_config_row"() FROM PUBLIC;
REVOKE ALL ON FUNCTION "public"."stamp_part_quote_config_row"() FROM "anon";
REVOKE ALL ON FUNCTION "public"."stamp_part_quote_config_row"() FROM "authenticated";
GRANT ALL ON FUNCTION "public"."stamp_part_quote_config_row"() TO "service_role";

CREATE TRIGGER "trg_part_logistics_brackets_stamp" BEFORE INSERT OR UPDATE ON "public"."part_logistics_brackets" FOR EACH ROW EXECUTE FUNCTION "public"."stamp_part_quote_config_row"();
CREATE TRIGGER "trg_part_logistics_brackets_upd" BEFORE UPDATE ON "public"."part_logistics_brackets" FOR EACH ROW EXECUTE FUNCTION "public"."set_updated_at"();
CREATE TRIGGER "trg_part_type_box_rates_stamp" BEFORE INSERT OR UPDATE ON "public"."part_type_box_rates" FOR EACH ROW EXECUTE FUNCTION "public"."stamp_part_quote_config_row"();
CREATE TRIGGER "trg_part_type_box_rates_upd" BEFORE UPDATE ON "public"."part_type_box_rates" FOR EACH ROW EXECUTE FUNCTION "public"."set_updated_at"();

-- El solape, dicho con el tramo en conflicto. Corre ANTES del EXCLUDE (los
-- triggers BEFORE van antes de los chequeos de restricciones), así que el error
-- crudo sólo aparece si dos altas simultáneas se pisan. SECURITY INVOKER: quien
-- escribe un tramo tiene parts.quote_config.write y por lo tanto lo lee todo.
-- Los números salen sin ceros de más ('100', '100,5') y con coma decimal.
CREATE OR REPLACE FUNCTION "public"."enforce_part_logistics_bracket_overlap"() RETURNS "trigger"
    LANGUAGE "plpgsql"
    SET "search_path" TO 'public'
    AS $$
declare
  v_other record;
begin
  if not new.is_active then
    return new;
  end if;

  select b.min_cost, b.max_cost, b.amount into v_other
    from public.part_logistics_brackets b
   where b.is_active
     and b.currency = new.currency
     and b.id <> new.id
     and numrange(b.min_cost, b.max_cost, '(]') && numrange(new.min_cost, new.max_cost, '(]')
   order by b.min_cost
   limit 1;

  if found then
    raise exception 'El tramo de % a % % se solapa con el tramo activo de % a % % (logística %). Un tramo incluye su límite superior y empieza después del límite superior del anterior: ajustá un límite o desactivá uno de los dos.',
      replace(rtrim(rtrim(to_char(new.min_cost, 'FM999999990.00'), '0'), '.'), '.', ','),
      replace(rtrim(rtrim(to_char(new.max_cost, 'FM999999990.00'), '0'), '.'), '.', ','),
      new.currency,
      replace(rtrim(rtrim(to_char(v_other.min_cost, 'FM999999990.00'), '0'), '.'), '.', ','),
      replace(rtrim(rtrim(to_char(v_other.max_cost, 'FM999999990.00'), '0'), '.'), '.', ','),
      new.currency,
      replace(rtrim(rtrim(to_char(v_other.amount, 'FM999999990.00'), '0'), '.'), '.', ',')
      using errcode = '23P01', hint = 'tramo_solapado';
  end if;

  return new;
end;
$$;

ALTER FUNCTION "public"."enforce_part_logistics_bracket_overlap"() OWNER TO "postgres";

COMMENT ON FUNCTION "public"."enforce_part_logistics_bracket_overlap"() IS 'BEFORE INSERT OR UPDATE OF min_cost, max_cost, currency, is_active de part_logistics_brackets: si el tramo activo se solapa con otro activo de la misma moneda, rechaza con un mensaje en castellano que NOMBRA el tramo en conflicto (23P01, HINT tramo_solapado). El EXCLUDE queda de red para altas simultáneas. SECURITY INVOKER. docs/repuestos-y-flujos.md §9.1.';

REVOKE ALL ON FUNCTION "public"."enforce_part_logistics_bracket_overlap"() FROM PUBLIC;
REVOKE ALL ON FUNCTION "public"."enforce_part_logistics_bracket_overlap"() FROM "anon";
REVOKE ALL ON FUNCTION "public"."enforce_part_logistics_bracket_overlap"() FROM "authenticated";
GRANT ALL ON FUNCTION "public"."enforce_part_logistics_bracket_overlap"() TO "service_role";

CREATE TRIGGER "trg_part_logistics_brackets_overlap" BEFORE INSERT OR UPDATE OF "min_cost", "max_cost", "currency", "is_active" ON "public"."part_logistics_brackets" FOR EACH ROW EXECUTE FUNCTION "public"."enforce_part_logistics_bracket_overlap"();

-- -----------------------------------------------------------------------------
-- 5. RLS y privilegios
-- -----------------------------------------------------------------------------
-- Leer y escribir: parts.quote_config.write. Toda política va TO authenticated.
-- part_quote_settings no tiene política de UPDATE ni de DELETE (ni GRANT).

ALTER TABLE "public"."part_quote_settings" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "public"."part_logistics_brackets" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "public"."part_type_box_rates" ENABLE ROW LEVEL SECURITY;

CREATE POLICY "part_quote_settings: leer" ON "public"."part_quote_settings" FOR SELECT TO "authenticated"
  USING (( SELECT "public"."has_permission"('parts.quote_config.write'::"text") AS "has_permission"));
CREATE POLICY "part_quote_settings: insertar" ON "public"."part_quote_settings" FOR INSERT TO "authenticated"
  WITH CHECK (( SELECT "public"."has_permission"('parts.quote_config.write'::"text") AS "has_permission"));

CREATE POLICY "part_logistics_brackets: leer" ON "public"."part_logistics_brackets" FOR SELECT TO "authenticated"
  USING (( SELECT "public"."has_permission"('parts.quote_config.write'::"text") AS "has_permission"));
CREATE POLICY "part_logistics_brackets: insertar" ON "public"."part_logistics_brackets" FOR INSERT TO "authenticated"
  WITH CHECK (( SELECT "public"."has_permission"('parts.quote_config.write'::"text") AS "has_permission"));
CREATE POLICY "part_logistics_brackets: editar" ON "public"."part_logistics_brackets" FOR UPDATE TO "authenticated"
  USING (( SELECT "public"."has_permission"('parts.quote_config.write'::"text") AS "has_permission"))
  WITH CHECK (( SELECT "public"."has_permission"('parts.quote_config.write'::"text") AS "has_permission"));
CREATE POLICY "part_logistics_brackets: borrar" ON "public"."part_logistics_brackets" FOR DELETE TO "authenticated"
  USING (( SELECT "public"."has_permission"('parts.quote_config.write'::"text") AS "has_permission"));

CREATE POLICY "part_type_box_rates: leer" ON "public"."part_type_box_rates" FOR SELECT TO "authenticated"
  USING (( SELECT "public"."has_permission"('parts.quote_config.write'::"text") AS "has_permission"));
CREATE POLICY "part_type_box_rates: insertar" ON "public"."part_type_box_rates" FOR INSERT TO "authenticated"
  WITH CHECK (( SELECT "public"."has_permission"('parts.quote_config.write'::"text") AS "has_permission"));
CREATE POLICY "part_type_box_rates: editar" ON "public"."part_type_box_rates" FOR UPDATE TO "authenticated"
  USING (( SELECT "public"."has_permission"('parts.quote_config.write'::"text") AS "has_permission"))
  WITH CHECK (( SELECT "public"."has_permission"('parts.quote_config.write'::"text") AS "has_permission"));
CREATE POLICY "part_type_box_rates: borrar" ON "public"."part_type_box_rates" FOR DELETE TO "authenticated"
  USING (( SELECT "public"."has_permission"('parts.quote_config.write'::"text") AS "has_permission"));

-- Privilegios (anon no recibe ninguno; el default-ACL de un proyecto alojado le
-- daría, y REVOKE … FROM PUBLIC no lo alcanza). INSERT y UPDATE por columna, SIN
-- created_by / updated_by / created_at / id (los sella el trigger o el DEFAULT) y,
-- en UPDATE de las cajas, sin part_type_id.
REVOKE ALL ON TABLE "public"."part_quote_settings" FROM PUBLIC;
REVOKE ALL ON TABLE "public"."part_quote_settings" FROM "anon";
REVOKE ALL ON TABLE "public"."part_quote_settings" FROM "authenticated";
GRANT SELECT ON TABLE "public"."part_quote_settings" TO "authenticated";
GRANT INSERT ("import_factor", "local_surcharge") ON TABLE "public"."part_quote_settings" TO "authenticated";
GRANT ALL ON TABLE "public"."part_quote_settings" TO "service_role";

REVOKE ALL ON TABLE "public"."part_logistics_brackets" FROM PUBLIC;
REVOKE ALL ON TABLE "public"."part_logistics_brackets" FROM "anon";
REVOKE ALL ON TABLE "public"."part_logistics_brackets" FROM "authenticated";
GRANT SELECT, DELETE ON TABLE "public"."part_logistics_brackets" TO "authenticated";
GRANT INSERT ("min_cost", "max_cost", "amount", "currency", "is_active") ON TABLE "public"."part_logistics_brackets" TO "authenticated";
GRANT UPDATE ("min_cost", "max_cost", "amount", "currency", "is_active") ON TABLE "public"."part_logistics_brackets" TO "authenticated";
GRANT ALL ON TABLE "public"."part_logistics_brackets" TO "service_role";

REVOKE ALL ON TABLE "public"."part_type_box_rates" FROM PUBLIC;
REVOKE ALL ON TABLE "public"."part_type_box_rates" FROM "anon";
REVOKE ALL ON TABLE "public"."part_type_box_rates" FROM "authenticated";
GRANT SELECT, DELETE ON TABLE "public"."part_type_box_rates" TO "authenticated";
GRANT INSERT ("part_type_id", "amount", "currency") ON TABLE "public"."part_type_box_rates" TO "authenticated";
GRANT UPDATE ("amount", "currency") ON TABLE "public"."part_type_box_rates" TO "authenticated";
GRANT ALL ON TABLE "public"."part_type_box_rates" TO "service_role";

-- -----------------------------------------------------------------------------
-- 6. Los tipos de pieza, para quien sólo configura el cotizador
-- -----------------------------------------------------------------------------
-- Una caja es «este tipo → este monto»: sin ver los tipos no hay a quién ponerle
-- caja. «part_types: leer» pasa de parts.project.read a parts.project.read O
-- parts.quote_config.write. Sigue siendo TO authenticated (ALTER POLICY no toca
-- los roles).

ALTER POLICY "part_types: leer" ON "public"."part_types"
  USING (( SELECT "public"."has_permission"('parts.project.read'::"text") ) OR ( SELECT "public"."has_permission"('parts.quote_config.write'::"text") ));

-- -----------------------------------------------------------------------------
-- 7. Clave de permiso
-- -----------------------------------------------------------------------------
-- La clave nace en la misma migración que su punto de enforcement (§5.4). Owner
-- y admin, por roles.key, idempotente (decisión #2 de §14: las claves que no son
-- de costos van a los dos). La clave de quien cotiza (parts.quote.write) llega
-- con B10.
INSERT INTO "public"."permissions" ("key", "module", "resource", "action", "name", "description", "enforced_at", "sort_order")
VALUES
  (
    'parts.quote_config.write', 'parts', 'quote_config', 'write',
    'Configurar el cotizador de repuestos',
    'Cargar el factor de los importados y el recargo de los locales, la logística por tramo de costo y la caja de cada tipo de pieza (sección «Repuestos» de /configuracion/cotizacion).',
    'rls:part_quote_settings(select,insert), rls:part_logistics_brackets(select,insert,update,delete), rls:part_type_box_rates(select,insert,update,delete), rls:part_types(select)',
    280
  )
ON CONFLICT ("key") DO NOTHING;

ALTER TABLE "public"."role_permissions" DISABLE TRIGGER "rbac_guard_permission_admin_role_permissions";

INSERT INTO "public"."role_permissions" ("role_id", "permission_key")
SELECT "r"."id", "m"."permission_key"
FROM (VALUES
  ('owner', 'parts.quote_config.write'),
  ('admin', 'parts.quote_config.write')
) AS "m"("role_key", "permission_key")
JOIN "public"."roles" "r" ON "r"."key" = "m"."role_key"
ON CONFLICT ("role_id", "permission_key") DO NOTHING;

ALTER TABLE "public"."role_permissions" ENABLE TRIGGER "rbac_guard_permission_admin_role_permissions";

COMMIT;
