-- =============================================================================
-- 20261002300000 — Repuestos B7: compras, pagos del cliente y sus claves
-- -----------------------------------------------------------------------------
-- B7 de docs/repuestos-y-flujos.md (§2.3, §5.1, §6.5, §6.7, §12, §14 #2 y #9).
-- Lo que se pagó por los repuestos y lo que el cliente pagó: la hoja «compras
-- realizadas» del Excel, la plata cobrada, el margen del proyecto y el dato
-- `project.client_paid` que un requisito del flujo de repuestos puede pedir.
--
-- QUÉ ENTRA
--   1. part_items.price_currency: la moneda del precio al cliente (USD | BOB).
--   2. part_purchases: una compra (proyecto, ítem opcional, proveedor, fecha,
--      cantidad, costo unitario, total, moneda).
--   3. part_project_payments: un pago del cliente (fecha, monto, moneda).
--   4. part_projects_margin(uuid[]): el margen por proyecto Y POR MONEDA.
--   5. parts_contact_names(): también nombra al proveedor de una compra, pero
--      sólo a quien tiene parts.cost.read.
--   6. project.client_paid en el catálogo de datos de repuestos y su rama del
--      evaluador.
--   7. Las claves parts.cost.read y parts.cost.write, sembradas SÓLO en owner.
--
-- LA REGLA QUE NO SE PUEDE ROMPER: SIN parts.cost.read NINGUNA LLAMADA A LA API
-- DEVUELVE UN COSTO. La RLS no puede esconder una columna (es la fuga F6 de
-- docs/PLAN.md), así que ningún costo vive en una tabla que se lea con otra
-- clave: las compras y los pagos están en tablas propias cuya ÚNICA política de
-- lectura es parts.cost.read; part_items no gana ninguna columna de costo
-- (price_currency es la moneda del PRECIO al cliente); y la RPC del margen, que
-- cruza precios con compras, se niega con 42501 sin la clave en vez de devolver
-- precios menos cero (un margen falso es peor que ningún margen). Ninguna otra
-- función ni vista de public lee estas dos tablas: el único lector DEFINER es el
-- evaluador de change_part_item_state, que sólo pregunta «¿hay un pago?» y
-- devuelve un booleano. Lo prueba test/sql-parity/part-cost-probe.ts, que recorre
-- cada punto de lectura como alguien SIN la clave.
--
-- LAS CLAVES. Decisión #2 de §14 (dueño, 2026-10-02): parts.cost.read y
-- parts.cost.write se siembran SÓLO en `owner`, por roles.key, idempotente. El
-- admin NO recibe nada por migración: se le dan desde la matriz de
-- /configuracion/roles si el dueño lo decide. (Las demás claves de repuestos sí
-- van a owner y admin.)
--
-- LA MONEDA. Decisión #9 de §14: cada monto lleva la suya (USD o BOB). La
-- columna nace en part_items con DEFAULT 'USD' constante: no reescribe la tabla
-- ni hace falta un UPDATE. Las tablas de producción de repuestos están vacías,
-- así que no hay backfill; antes de desplegar, esta consulta de SOLO LECTURA
-- tiene que dar 0 (si diera más, esos precios quedarían rotulados USD por el
-- DEFAULT sin que nadie lo haya dicho y habría que revisarlos):
--
--     select count(*) as precios_ya_cargados
--       from public.part_items
--      where price is not null;
--
-- El margen se calcula por moneda: precios USD menos compras USD, precios BOB
-- menos compras BOB. NUNCA se restan monedas distintas; la base no convierte
-- nada (un total convertido es de la pantalla, con su tasa y marcado como
-- aproximado).
--
-- price ES EL TOTAL DE LA LÍNEA, NO EL UNITARIO. Es lo que dice §9.2 («aceptar
-- crea un part_items por línea con precio = total de la línea»), y de eso depende
-- el margen: Σ price − Σ part_purchases.total. Una compra guarda su costo unitario
-- y su total; el que cuenta es el TOTAL (lo que se pagó, con envío e impuestos si
-- los hubo), y el unitario es informativo.
--
-- UNA COMPRA PUEDE IR LIGADA A UN ÍTEM (item_id, opcional, ON DELETE SET NULL: la
-- compra sobrevive al repuesto que se borra, que es la plata gastada). Un
-- trigger exige que el ítem sea del MISMO proyecto que la compra.
--
-- BORRAR UN PROYECTO. Las FK de las dos tablas hacia part_projects son RESTRICT:
-- un proyecto con compras o pagos no se borra. delete_part_project (B3a) ya
-- atrapa ese 23503 y responde «todavía tiene datos que dependen de él. Cerralo
-- para archivarlo»: sin cifras, para que el mensaje no filtre un costo.
--
-- project.client_paid (§2.3): «el cliente pagó» se cumple con AL MENOS UN pago
-- registrado, de cualquier monto y moneda. El evaluador corre como DEFINER
-- (change_part_item_state), así que lee los pagos aunque quien mueve el ítem NO
-- tenga parts.cost.read. SU MENSAJE NO FILTRA MONTOS: el catálogo sólo aporta la
-- etiqueta «El cliente pagó» («Faltan datos obligatorios para "X": El cliente
-- pagó»), nunca una cifra ni un conteo.
--
-- QUIÉN ESCRIBE QUÉ. Para que no se pueda falsear quién registró una compra o un
-- pago, las tablas no dejan escribir created_by / updated_by (GRANT por columna):
-- los pone un trigger con auth.uid(). project_id no se edita después de crear.
--
-- SIN AUDITORÍA POR FILA. Las altas, ediciones y bajas de compras y pagos son
-- escrituras directas por RLS, como las celdas de part_items (que tampoco se
-- auditan fila a fila): quedan created_by/updated_by/created_at/updated_at. Un
-- log_action por verbo sería otro paso (ver docs/DECISIONES.md, B7).
--
-- PAPELERA. Ninguna de las dos tablas referencia una raíz de la papelera
-- (vehicles, catalog_vehicles, office_vehicles, quotes): hereda part_projects,
-- cuyo vehicle_id es `queda`. Ninguna función nueva nombra esas tablas.
--
-- ACL (CLAUDE.md, «anon siempre cerrado»): REVOKE ALL … FROM anon estático y con
-- firma completa en cada tabla y función de este archivo, incluidas las
-- CREATE OR REPLACE. Toda política nueva lleva TO authenticated.
--
-- DATOS: ninguno. Sólo las filas de permissions y role_permissions (claves y su
-- concesión a owner), con ON CONFLICT DO NOTHING y referenciando el rol por key.
--
-- REVERSIÓN: DROP de part_projects_margin, de las dos tablas y de sus funciones
-- de trigger; DELETE de las dos claves; parts_contact_names,
-- _part_state_requirement_fields y _part_item_field_is_set vuelven a los cuerpos
-- de 20261002190000 y 20261002270000; DROP de part_items.price_currency (con su
-- CHECK y su GRANT) — los requisitos que pidan project.client_paid se borran
-- antes.
-- =============================================================================

BEGIN;

-- -----------------------------------------------------------------------------
-- 1. La moneda del precio al cliente
-- -----------------------------------------------------------------------------

ALTER TABLE "public"."part_items"
    ADD COLUMN "price_currency" "text" DEFAULT 'USD'::"text" NOT NULL;

ALTER TABLE "public"."part_items"
    ADD CONSTRAINT "part_items_price_currency_chk" CHECK (("price_currency" = ANY (ARRAY['USD'::"text", 'BOB'::"text"])));

COMMENT ON COLUMN "public"."part_items"."price" IS 'Precio al CLIENTE de la fila: el TOTAL de la línea, no el unitario (§9.2: aceptar una cotización crea un ítem con precio = total de la línea). No es un costo (§6.2): los costos van en part_purchases, con su propia política. Su moneda es price_currency. El margen del proyecto es Σ price − Σ part_purchases.total, por moneda.';
COMMENT ON COLUMN "public"."part_items"."price_currency" IS 'Moneda de price: USD | BOB (decisión #9, §14). DEFAULT USD constante, sin backfill. El margen se calcula por moneda: nunca se restan monedas distintas.';

-- UPDATE por columna, como el resto de part_items (una columna nueva no se puede
-- editar hasta que se agregue acá). El INSERT es de tabla entera.
GRANT UPDATE ("price_currency") ON TABLE "public"."part_items" TO "authenticated";

-- -----------------------------------------------------------------------------
-- 2. part_purchases: lo que se compró
-- -----------------------------------------------------------------------------

CREATE TABLE "public"."part_purchases" (
    "id" "uuid" DEFAULT "gen_random_uuid"() NOT NULL,
    "project_id" "uuid" NOT NULL,
    "item_id" "uuid",
    "supplier_company_id" "uuid",
    "description" "text" NOT NULL,
    "purchased_on" "date" DEFAULT (("now"() AT TIME ZONE 'America/La_Paz'::"text"))::"date" NOT NULL,
    "quantity" integer DEFAULT 1 NOT NULL,
    "unit_cost" numeric(12,2),
    "total" numeric(12,2),
    "currency" "text" DEFAULT 'USD'::"text" NOT NULL,
    "notes" "text",
    "created_by" "uuid",
    "updated_by" "uuid",
    "created_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    "updated_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    CONSTRAINT "part_purchases_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "part_purchases_description_not_empty" CHECK (("btrim"("description") <> ''::"text")),
    CONSTRAINT "part_purchases_quantity_check" CHECK (("quantity" > 0)),
    CONSTRAINT "part_purchases_unit_cost_check" CHECK ((("unit_cost" IS NULL) OR ("unit_cost" >= (0)::numeric))),
    CONSTRAINT "part_purchases_total_check" CHECK ((("total" IS NULL) OR ("total" >= (0)::numeric))),
    CONSTRAINT "part_purchases_currency_chk" CHECK (("currency" = ANY (ARRAY['USD'::"text", 'BOB'::"text"])))
);

ALTER TABLE "public"."part_purchases" OWNER TO "postgres";

COMMENT ON TABLE "public"."part_purchases" IS 'Una compra de repuestos (§6.5 de docs/repuestos-y-flujos.md): la hoja «compras realizadas» del Excel. Es un COSTO: lectura SÓLO con parts.cost.read, alta/edición/baja con parts.cost.write (§6.7). Cada compra lleva su moneda (USD | BOB). El margen del proyecto resta el TOTAL de las compras del precio de los ítems, por moneda (part_projects_margin). Puede ir ligada a un repuesto del MISMO proyecto (item_id, SET NULL) o no. created_by/updated_by los pone un trigger, no el cliente (sin GRANT de esas columnas). Sin ninguna fila de origen: no hay backfill.';
COMMENT ON COLUMN "public"."part_purchases"."project_id" IS 'El proyecto. ON DELETE RESTRICT: un proyecto con compras no se borra (delete_part_project atrapa el 23503 y no dice cuánto). No se edita después de crear (sin GRANT UPDATE).';
COMMENT ON COLUMN "public"."part_purchases"."item_id" IS 'El repuesto al que corresponde la compra, OPCIONAL. ON DELETE SET NULL: borrar el repuesto no borra la plata gastada. Un trigger exige que sea del mismo proyecto que la compra (23514).';
COMMENT ON COLUMN "public"."part_purchases"."supplier_company_id" IS 'A quién se le compró: una empresa de contact_companies (propósito proveedor_repuestos, §3.3). ON DELETE SET NULL. Su nombre lo resuelve parts_contact_names(), que sólo nombra a un proveedor de compras a quien tiene parts.cost.read.';
COMMENT ON COLUMN "public"."part_purchases"."description" IS 'Qué se compró. Obligatoria: una compra sin ítem ligado no dice nada más.';
COMMENT ON COLUMN "public"."part_purchases"."unit_cost" IS 'Costo por unidad, INFORMATIVO. NULL = sin cargar. Lo que cuenta para el margen es total.';
COMMENT ON COLUMN "public"."part_purchases"."total" IS 'Lo que se pagó por la compra entera (con envío e impuestos si los hubo), en currency. NULL = sin cargar: el margen lo ignora, no lo cuenta como 0. Es lo que resta part_projects_margin.';
COMMENT ON COLUMN "public"."part_purchases"."currency" IS 'Moneda de unit_cost y total: USD | BOB (decisión #9, §14). El margen se calcula por moneda.';

CREATE INDEX "part_purchases_project_id_idx" ON "public"."part_purchases" USING "btree" ("project_id", "purchased_on");
-- Las FK con SET NULL: sin índice, borrar un repuesto o una empresa recorre la tabla.
CREATE INDEX "part_purchases_item_id_idx" ON "public"."part_purchases" USING "btree" ("item_id");
CREATE INDEX "part_purchases_supplier_company_id_idx" ON "public"."part_purchases" USING "btree" ("supplier_company_id");

ALTER TABLE "public"."part_purchases"
    ADD CONSTRAINT "part_purchases_project_id_fkey" FOREIGN KEY ("project_id") REFERENCES "public"."part_projects"("id") ON DELETE RESTRICT;
ALTER TABLE "public"."part_purchases"
    ADD CONSTRAINT "part_purchases_item_id_fkey" FOREIGN KEY ("item_id") REFERENCES "public"."part_items"("id") ON DELETE SET NULL;
ALTER TABLE "public"."part_purchases"
    ADD CONSTRAINT "part_purchases_supplier_company_id_fkey" FOREIGN KEY ("supplier_company_id") REFERENCES "public"."contact_companies"("id") ON DELETE SET NULL;
ALTER TABLE "public"."part_purchases"
    ADD CONSTRAINT "part_purchases_created_by_fkey" FOREIGN KEY ("created_by") REFERENCES "public"."profiles"("id") ON DELETE SET NULL;
ALTER TABLE "public"."part_purchases"
    ADD CONSTRAINT "part_purchases_updated_by_fkey" FOREIGN KEY ("updated_by") REFERENCES "public"."profiles"("id") ON DELETE SET NULL;

-- -----------------------------------------------------------------------------
-- 3. part_project_payments: lo que pagó el cliente
-- -----------------------------------------------------------------------------

CREATE TABLE "public"."part_project_payments" (
    "id" "uuid" DEFAULT "gen_random_uuid"() NOT NULL,
    "project_id" "uuid" NOT NULL,
    "paid_on" "date" DEFAULT (("now"() AT TIME ZONE 'America/La_Paz'::"text"))::"date" NOT NULL,
    "amount" numeric(12,2) NOT NULL,
    "currency" "text" DEFAULT 'USD'::"text" NOT NULL,
    "notes" "text",
    "created_by" "uuid",
    "updated_by" "uuid",
    "created_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    "updated_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    CONSTRAINT "part_project_payments_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "part_project_payments_amount_check" CHECK (("amount" > (0)::numeric)),
    CONSTRAINT "part_project_payments_currency_chk" CHECK (("currency" = ANY (ARRAY['USD'::"text", 'BOB'::"text"])))
);

ALTER TABLE "public"."part_project_payments" OWNER TO "postgres";

COMMENT ON TABLE "public"."part_project_payments" IS 'Un pago del CLIENTE de un proyecto de repuestos (§6.5 de docs/repuestos-y-flujos.md). Es plata cobrada: lectura SÓLO con parts.cost.read, alta/edición/baja con parts.cost.write (§6.7). Cada pago lleva su moneda (USD | BOB). Que exista AL MENOS UNO cumple el dato project.client_paid de un requisito del flujo (el evaluador lo lee como DEFINER, sin exigirle parts.cost.read a quien mueve el repuesto, y no filtra montos). created_by/updated_by los pone un trigger. Sin ninguna fila de origen: no hay backfill.';
COMMENT ON COLUMN "public"."part_project_payments"."project_id" IS 'El proyecto. ON DELETE RESTRICT: un proyecto con pagos no se borra. No se edita después de crear (sin GRANT UPDATE).';
COMMENT ON COLUMN "public"."part_project_payments"."amount" IS 'Cuánto pagó, en currency. Siempre positivo: un pago de cero no es un pago y no cumple project.client_paid.';
COMMENT ON COLUMN "public"."part_project_payments"."currency" IS 'Moneda del pago: USD | BOB (decisión #9, §14). Un pago en una moneda no cubre el precio de la otra: no se convierte.';

CREATE INDEX "part_project_payments_project_id_idx" ON "public"."part_project_payments" USING "btree" ("project_id", "paid_on");

ALTER TABLE "public"."part_project_payments"
    ADD CONSTRAINT "part_project_payments_project_id_fkey" FOREIGN KEY ("project_id") REFERENCES "public"."part_projects"("id") ON DELETE RESTRICT;
ALTER TABLE "public"."part_project_payments"
    ADD CONSTRAINT "part_project_payments_created_by_fkey" FOREIGN KEY ("created_by") REFERENCES "public"."profiles"("id") ON DELETE SET NULL;
ALTER TABLE "public"."part_project_payments"
    ADD CONSTRAINT "part_project_payments_updated_by_fkey" FOREIGN KEY ("updated_by") REFERENCES "public"."profiles"("id") ON DELETE SET NULL;

-- -----------------------------------------------------------------------------
-- 4. Triggers: quién registró, y el ítem de una compra es del mismo proyecto
-- -----------------------------------------------------------------------------

-- Quién creó y quién tocó por última vez, sin que el cliente pueda falsearlo (los
-- GRANT por columna le impiden escribirlas; esto las llena). coalesce(auth.uid(),
-- …): una escritura sin sesión (una sonda como postgres, service_role) conserva lo
-- que trae la fila en vez de borrarlo.
CREATE OR REPLACE FUNCTION "public"."stamp_part_cost_row"() RETURNS "trigger"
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

ALTER FUNCTION "public"."stamp_part_cost_row"() OWNER TO "postgres";

COMMENT ON FUNCTION "public"."stamp_part_cost_row"() IS 'BEFORE INSERT OR UPDATE de part_purchases y part_project_payments: pone created_by/updated_by con auth.uid() (el cliente no los escribe: sin GRANT) y no deja que un UPDATE cambie created_by. SECURITY INVOKER: usa la identidad de quien llama. docs/repuestos-y-flujos.md §6.5.';

REVOKE ALL ON FUNCTION "public"."stamp_part_cost_row"() FROM PUBLIC;
REVOKE ALL ON FUNCTION "public"."stamp_part_cost_row"() FROM "anon";
REVOKE ALL ON FUNCTION "public"."stamp_part_cost_row"() FROM "authenticated";
GRANT ALL ON FUNCTION "public"."stamp_part_cost_row"() TO "service_role";

CREATE TRIGGER "trg_part_purchases_stamp" BEFORE INSERT OR UPDATE ON "public"."part_purchases" FOR EACH ROW EXECUTE FUNCTION "public"."stamp_part_cost_row"();
CREATE TRIGGER "trg_part_purchases_upd" BEFORE UPDATE ON "public"."part_purchases" FOR EACH ROW EXECUTE FUNCTION "public"."set_updated_at"();
CREATE TRIGGER "trg_part_project_payments_stamp" BEFORE INSERT OR UPDATE ON "public"."part_project_payments" FOR EACH ROW EXECUTE FUNCTION "public"."stamp_part_cost_row"();
CREATE TRIGGER "trg_part_project_payments_upd" BEFORE UPDATE ON "public"."part_project_payments" FOR EACH ROW EXECUTE FUNCTION "public"."set_updated_at"();

-- El repuesto de una compra tiene que ser del mismo proyecto que la compra. Un
-- CHECK no puede leer otra tabla, y una FK compuesta obligaría a que
-- (project_id, id) sea único en part_items. SECURITY DEFINER para no depender de
-- que la política de lectura de part_items siga abierta a quien escribe costos.
CREATE OR REPLACE FUNCTION "public"."enforce_part_purchase_item_project"() RETURNS "trigger"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO 'public'
    AS $$
begin
  if new.item_id is not null
     and not exists (
       select 1 from public.part_items i
        where i.id = new.item_id and i.project_id = new.project_id
     ) then
    raise exception 'El repuesto elegido no es de este proyecto. Una compra sólo puede ligarse a un repuesto del mismo vehículo.'
      using errcode = '23514';
  end if;
  return new;
end;
$$;

ALTER FUNCTION "public"."enforce_part_purchase_item_project"() OWNER TO "postgres";

COMMENT ON FUNCTION "public"."enforce_part_purchase_item_project"() IS 'BEFORE INSERT OR UPDATE OF item_id, project_id de part_purchases: el repuesto ligado tiene que ser del mismo proyecto que la compra (23514 con un mensaje legible). SECURITY DEFINER para no depender de la política de lectura de part_items. docs/repuestos-y-flujos.md §6.5.';

REVOKE ALL ON FUNCTION "public"."enforce_part_purchase_item_project"() FROM PUBLIC;
REVOKE ALL ON FUNCTION "public"."enforce_part_purchase_item_project"() FROM "anon";
REVOKE ALL ON FUNCTION "public"."enforce_part_purchase_item_project"() FROM "authenticated";
GRANT ALL ON FUNCTION "public"."enforce_part_purchase_item_project"() TO "service_role";

CREATE TRIGGER "trg_part_purchases_item_project" BEFORE INSERT OR UPDATE OF "item_id", "project_id" ON "public"."part_purchases" FOR EACH ROW EXECUTE FUNCTION "public"."enforce_part_purchase_item_project"();

-- -----------------------------------------------------------------------------
-- 5. RLS y privilegios (§6.7)
-- -----------------------------------------------------------------------------
-- Leer: parts.cost.read. Escribir (alta, edición, baja): parts.cost.write. Toda
-- política va TO authenticated.

ALTER TABLE "public"."part_purchases" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "public"."part_project_payments" ENABLE ROW LEVEL SECURITY;

CREATE POLICY "part_purchases: leer" ON "public"."part_purchases" FOR SELECT TO "authenticated"
  USING (( SELECT "public"."has_permission"('parts.cost.read'::"text") AS "has_permission"));
CREATE POLICY "part_purchases: insertar" ON "public"."part_purchases" FOR INSERT TO "authenticated"
  WITH CHECK (( SELECT "public"."has_permission"('parts.cost.write'::"text") AS "has_permission"));
CREATE POLICY "part_purchases: editar" ON "public"."part_purchases" FOR UPDATE TO "authenticated"
  USING (( SELECT "public"."has_permission"('parts.cost.write'::"text") AS "has_permission"))
  WITH CHECK (( SELECT "public"."has_permission"('parts.cost.write'::"text") AS "has_permission"));
CREATE POLICY "part_purchases: borrar" ON "public"."part_purchases" FOR DELETE TO "authenticated"
  USING (( SELECT "public"."has_permission"('parts.cost.write'::"text") AS "has_permission"));

CREATE POLICY "part_project_payments: leer" ON "public"."part_project_payments" FOR SELECT TO "authenticated"
  USING (( SELECT "public"."has_permission"('parts.cost.read'::"text") AS "has_permission"));
CREATE POLICY "part_project_payments: insertar" ON "public"."part_project_payments" FOR INSERT TO "authenticated"
  WITH CHECK (( SELECT "public"."has_permission"('parts.cost.write'::"text") AS "has_permission"));
CREATE POLICY "part_project_payments: editar" ON "public"."part_project_payments" FOR UPDATE TO "authenticated"
  USING (( SELECT "public"."has_permission"('parts.cost.write'::"text") AS "has_permission"))
  WITH CHECK (( SELECT "public"."has_permission"('parts.cost.write'::"text") AS "has_permission"));
CREATE POLICY "part_project_payments: borrar" ON "public"."part_project_payments" FOR DELETE TO "authenticated"
  USING (( SELECT "public"."has_permission"('parts.cost.write'::"text") AS "has_permission"));

-- Privilegios (anon no recibe ninguno; el default-ACL de un proyecto alojado le
-- daría, y REVOKE … FROM PUBLIC no lo alcanza: docs/PLAN.md «pg_default_acl»).
-- INSERT y UPDATE por columna, SIN created_by / updated_by / created_at / id (los
-- sella el trigger) y, en UPDATE, sin project_id.
REVOKE ALL ON TABLE "public"."part_purchases" FROM PUBLIC;
REVOKE ALL ON TABLE "public"."part_purchases" FROM "anon";
REVOKE ALL ON TABLE "public"."part_purchases" FROM "authenticated";
GRANT SELECT, DELETE ON TABLE "public"."part_purchases" TO "authenticated";
GRANT INSERT ("project_id", "item_id", "supplier_company_id", "description", "purchased_on", "quantity", "unit_cost", "total", "currency", "notes") ON TABLE "public"."part_purchases" TO "authenticated";
GRANT UPDATE ("item_id", "supplier_company_id", "description", "purchased_on", "quantity", "unit_cost", "total", "currency", "notes") ON TABLE "public"."part_purchases" TO "authenticated";
GRANT ALL ON TABLE "public"."part_purchases" TO "service_role";

REVOKE ALL ON TABLE "public"."part_project_payments" FROM PUBLIC;
REVOKE ALL ON TABLE "public"."part_project_payments" FROM "anon";
REVOKE ALL ON TABLE "public"."part_project_payments" FROM "authenticated";
GRANT SELECT, DELETE ON TABLE "public"."part_project_payments" TO "authenticated";
GRANT INSERT ("project_id", "paid_on", "amount", "currency", "notes") ON TABLE "public"."part_project_payments" TO "authenticated";
GRANT UPDATE ("paid_on", "amount", "currency", "notes") ON TABLE "public"."part_project_payments" TO "authenticated";
GRANT ALL ON TABLE "public"."part_project_payments" TO "service_role";

-- -----------------------------------------------------------------------------
-- 6. part_projects_margin: el margen, por proyecto y POR MONEDA
-- -----------------------------------------------------------------------------
-- Una fila por (proyecto, moneda) que tenga algún movimiento:
--   sales      Σ part_items.price del proyecto en esa moneda (precio al cliente)
--   purchases  Σ part_purchases.total en esa moneda (lo gastado)
--   payments   Σ part_project_payments.amount en esa moneda (lo cobrado)
--   margin     sales − purchases
-- Nunca resta monedas distintas: cada fila es de una sola moneda. Un NULL (un
-- precio o un total sin cargar) no suma ni cuenta como cero.
--
-- GATE: parts.cost.read (los costos) Y parts.project.read (los precios). Sin la
-- primera NO devuelve filas con un margen que parezca verdadero —precios menos
-- cero—: levanta 42501. SECURITY INVOKER: además la RLS de las tablas manda, así
-- que una clave revocada a mitad de sesión no se cuela por una función. Acotada a
-- los ids de la página que pasa quien llama (CLAUDE.md, «Acotar una query de
-- seguimiento…»): no hay versión sin cota.

CREATE OR REPLACE FUNCTION "public"."part_projects_margin"("p_project_ids" "uuid"[])
RETURNS TABLE (
  "project_id" "uuid",
  "currency" "text",
  "sales" numeric,
  "purchases" numeric,
  "payments" numeric,
  "margin" numeric
)
    LANGUAGE "plpgsql" STABLE
    SET "search_path" TO 'public'
    AS $$
#variable_conflict use_column
begin
  perform public.assert_authenticated();

  if not (public.has_permission('parts.cost.read') and public.has_permission('parts.project.read')) then
    raise exception 'No tenés permiso para ver los costos de repuestos.'
      using errcode = '42501';
  end if;

  return query
  with ids as (
    select distinct unnest(coalesce(p_project_ids, array[]::uuid[])) as pid
  ),
  s as (
    select i.project_id as pid, i.price_currency as cur, sum(i.price) as amt
      from public.part_items i
      join ids on ids.pid = i.project_id
     where i.price is not null
     group by i.project_id, i.price_currency
  ),
  c as (
    select pu.project_id as pid, pu.currency as cur, sum(pu.total) as amt
      from public.part_purchases pu
      join ids on ids.pid = pu.project_id
     where pu.total is not null
     group by pu.project_id, pu.currency
  ),
  p as (
    select pp.project_id as pid, pp.currency as cur, sum(pp.amount) as amt
      from public.part_project_payments pp
      join ids on ids.pid = pp.project_id
     group by pp.project_id, pp.currency
  ),
  keys as (
    select pid, cur from s
    union
    select pid, cur from c
    union
    select pid, cur from p
  )
  select k.pid,
         k.cur,
         coalesce(s.amt, 0),
         coalesce(c.amt, 0),
         coalesce(p.amt, 0),
         coalesce(s.amt, 0) - coalesce(c.amt, 0)
    from keys k
    left join s on s.pid = k.pid and s.cur = k.cur
    left join c on c.pid = k.pid and c.cur = k.cur
    left join p on p.pid = k.pid and p.cur = k.cur
   order by k.pid, k.cur;
end;
$$;

ALTER FUNCTION "public"."part_projects_margin"("p_project_ids" "uuid"[]) OWNER TO "postgres";

COMMENT ON FUNCTION "public"."part_projects_margin"("p_project_ids" "uuid"[]) IS 'El margen de cada proyecto de repuestos, POR MONEDA (decisión #9, §14 de docs/repuestos-y-flujos.md): una fila por (proyecto, USD|BOB) con sales (Σ part_items.price), purchases (Σ part_purchases.total), payments (Σ part_project_payments.amount) y margin = sales − purchases. Nunca resta monedas distintas ni convierte; un precio o un total sin cargar no suma. Acotada a los ids que se le pasan. Gate: parts.cost.read Y parts.project.read — sin ellas 42501, no un margen de «precios menos cero». SECURITY INVOKER: la RLS de las tablas también manda.';

REVOKE ALL ON FUNCTION "public"."part_projects_margin"("p_project_ids" "uuid"[]) FROM PUBLIC;
REVOKE ALL ON FUNCTION "public"."part_projects_margin"("p_project_ids" "uuid"[]) FROM "anon";
GRANT ALL ON FUNCTION "public"."part_projects_margin"("p_project_ids" "uuid"[]) TO "authenticated";
GRANT ALL ON FUNCTION "public"."part_projects_margin"("p_project_ids" "uuid"[]) TO "service_role";

-- -----------------------------------------------------------------------------
-- 7. parts_contact_names: también el proveedor de una compra, sólo con parts.cost.read
-- -----------------------------------------------------------------------------
-- Cuerpo de 20261002190000 con UNA rama más. Sin esa clave una empresa
-- referenciada SÓLO por una compra no se nombra: saber a quién se le compró es
-- parte de la compra (un costo), y la función es DEFINER (no pasa por la RLS de
-- part_purchases), así que el gate está escrito en el cuerpo.

CREATE OR REPLACE FUNCTION "public"."parts_contact_names"("p_ids" "uuid"[])
RETURNS TABLE("id" "uuid", "name" "text")
    LANGUAGE "plpgsql" STABLE SECURITY DEFINER
    SET "search_path" TO 'public'
    AS $$
begin
  perform public.assert_authenticated();
  perform public.assert_not_blocked();

  if not public.has_permission('parts.project.read') then
    raise exception 'No tenés permiso para ver los repuestos.'
      using errcode = '42501';
  end if;

  -- Sólo empresas que algún repuesto referencia Y que vienen en p_ids: no es una
  -- forma de volcar el directorio. Sigue nombrando una empresa que pasó a
  -- privada después de usarse (§3.4). Las que sólo referencia una compra (B7) se
  -- nombran únicamente con parts.cost.read.
  return query
    select c.id, c.name
      from public.contact_companies c
     where c.id = any (coalesce(p_ids, '{}'::uuid[]))
       and (
         exists (
           select 1
             from public.part_items i
            where i.supplier_company_id = c.id
               or i.us_warehouse_company_id = c.id
               or i.courier_company_id = c.id
               or i.carrier_company_id = c.id
               or i.workshop_company_id = c.id
         )
         or (
           public.has_permission('parts.cost.read')
           and exists (
             select 1
               from public.part_purchases pu
              where pu.supplier_company_id = c.id
           )
         )
       )
     order by c.name;
end;
$$;

ALTER FUNCTION "public"."parts_contact_names"("p_ids" "uuid"[]) OWNER TO "postgres";

COMMENT ON FUNCTION "public"."parts_contact_names"("p_ids" "uuid"[]) IS 'Nombre (id y name, nada más) de las empresas de p_ids que algún repuesto referencia como proveedor, bodega EEUU, transportista, naviera o taller, con parts.project.read; y, sólo para quien además tiene parts.cost.read (B7), las que referencia una compra como proveedor. Acotada a los ids que se le pasan (no vuelca el directorio) y sigue nombrando a una empresa que pasó a privada después de usarse (§3.4). SECURITY DEFINER: la RLS de contactos es de admin/owner por rol, y la de part_purchases de parts.cost.read — por eso el gate de ésta está en el cuerpo.';

REVOKE ALL ON FUNCTION "public"."parts_contact_names"("uuid"[]) FROM PUBLIC;
REVOKE ALL ON FUNCTION "public"."parts_contact_names"("uuid"[]) FROM "anon";
GRANT ALL ON FUNCTION "public"."parts_contact_names"("uuid"[]) TO "authenticated";
GRANT ALL ON FUNCTION "public"."parts_contact_names"("uuid"[]) TO "service_role";

-- -----------------------------------------------------------------------------
-- 8. project.client_paid: el catálogo y su rama del evaluador
-- -----------------------------------------------------------------------------
-- Los cuerpos son los de 20261002270000 con UNA línea más cada uno. El catálogo
-- sigue el orden de §2.3 (las item.* primero, después las project.*); el espejo
-- TS (PART_FLOW_FIELDS) lo compara por pares.

CREATE OR REPLACE FUNCTION "public"."_part_state_requirement_fields"()
RETURNS TABLE ("field_key" "text", "label" "text")
    LANGUAGE "sql" STABLE
    SET "search_path" TO 'public'
    AS $$
  VALUES
    ('item.supplier',             'Proveedor'),
    ('item.courier',              'Transportista'),
    ('item.carrier',              'Naviera'),
    ('item.workshop',             'Taller'),
    ('item.us_warehouse',         'Bodega EEUU'),
    ('item.tracking_number',      'Tracking'),
    ('item.container_number',     'Contenedor'),
    ('item.transport_mode',       'Vía'),
    ('item.origin_port',          'Puerto de origen'),
    ('item.destination_port',     'Puerto de destino'),
    ('item.departed_at',          'Fecha de salida'),
    ('item.eta',                  'Llegada estimada'),
    ('item.workshop_arrived_at',  'Llegada a taller'),
    ('item.price',                'Precio al cliente'),
    ('project.vehicle_arrived',   'Llegó el vehículo'),
    ('project.client_paid',       'El cliente pagó')
$$;

ALTER FUNCTION "public"."_part_state_requirement_fields"() OWNER TO "postgres";

COMMENT ON FUNCTION "public"."_part_state_requirement_fields"() IS 'Catálogo de field_key válidos para un requisito kind = field del flujo de repuestos, con su etiqueta: las 14 claves item.* de §2.3 (docs/repuestos-y-flujos.md) y las project.*: project.vehicle_arrived (B5, derivada de la llegada del vehículo, §8) y project.client_paid (B7, existe al menos un pago del cliente, §6.5). Misma forma que _vehicle_state_requirement_fields() y espejo TS en PART_FLOW_FIELDS (configuracion/lib/flow-fields.ts). Cada clave tiene su rama en _part_item_field_is_set(). La etiqueta es lo ÚNICO que llega al mensaje de un movimiento rechazado: nunca una cifra. Fijo por código: agregar una clave es una migración, no una fila. Interna: sólo la llaman el trigger de forma y las RPC, todas SECURITY DEFINER.';

REVOKE ALL ON FUNCTION "public"."_part_state_requirement_fields"() FROM PUBLIC;
REVOKE ALL ON FUNCTION "public"."_part_state_requirement_fields"() FROM "anon";
REVOKE ALL ON FUNCTION "public"."_part_state_requirement_fields"() FROM "authenticated";
GRANT ALL ON FUNCTION "public"."_part_state_requirement_fields"() TO "service_role";

CREATE OR REPLACE FUNCTION "public"."_part_item_field_is_set"("p_item_id" "uuid", "p_field_key" "text")
RETURNS boolean
    LANGUAGE "sql" STABLE
    SET "search_path" TO 'public'
    AS $$
  SELECT COALESCE((
    SELECT CASE p_field_key
      WHEN 'item.supplier'            THEN i.supplier_company_id IS NOT NULL
      WHEN 'item.courier'             THEN i.courier_company_id IS NOT NULL
      WHEN 'item.carrier'             THEN i.carrier_company_id IS NOT NULL
      WHEN 'item.workshop'            THEN i.workshop_company_id IS NOT NULL
      WHEN 'item.us_warehouse'        THEN i.us_warehouse_company_id IS NOT NULL
      WHEN 'item.tracking_number'     THEN NULLIF(BTRIM(i.tracking_number), '') IS NOT NULL
      WHEN 'item.container_number'    THEN NULLIF(BTRIM(i.container_number), '') IS NOT NULL
      WHEN 'item.transport_mode'      THEN i.transport_mode_id IS NOT NULL
      WHEN 'item.origin_port'         THEN i.origin_port_id IS NOT NULL
      WHEN 'item.destination_port'    THEN i.destination_port_id IS NOT NULL
      WHEN 'item.departed_at'         THEN i.departed_at IS NOT NULL
      WHEN 'item.eta'                 THEN i.eta IS NOT NULL
      WHEN 'item.workshop_arrived_at' THEN i.workshop_arrived_at IS NOT NULL
      WHEN 'item.price'               THEN i.price IS NOT NULL
      WHEN 'project.vehicle_arrived'  THEN EXISTS (
        SELECT 1
          FROM public.part_projects_vehicle_status(ARRAY[i.project_id]) s
         WHERE s.status IN ('arrived', 'passed'))
      WHEN 'project.client_paid'      THEN EXISTS (
        SELECT 1 FROM public.part_project_payments pp WHERE pp.project_id = i.project_id)
      ELSE false
    END
    FROM public.part_items i
    WHERE i.id = p_item_id
  ), false)
$$;

ALTER FUNCTION "public"."_part_item_field_is_set"("p_item_id" "uuid", "p_field_key" "text") OWNER TO "postgres";

COMMENT ON FUNCTION "public"."_part_item_field_is_set"("p_item_id" "uuid", "p_field_key" "text") IS 'Evalúa si un dato de un repuesto (part_items) está cargado — no nulo y, si es texto, no en blanco — para un requisito kind = field del flujo de repuestos. Catálogo de claves en _part_state_requirement_fields(); una clave fuera de él da false. Una FK con ON DELETE SET NULL (la empresa o el puerto borrados) deja el dato sin cargar sola. project.vehicle_arrived (B5) es la regla de la llegada de part_projects_vehicle_status(): se cumple con status arrived o passed (§8). project.client_paid (B7) se cumple con AL MENOS UN part_project_payments del proyecto, de cualquier monto y moneda: lo lee como DEFINER (sin pedirle parts.cost.read a quien mueve el repuesto) y devuelve sólo un booleano — no filtra montos. SECURITY INVOKER y SIN EXECUTE para authenticated: sólo la llaman change_part_item_state y change_part_items_state (DEFINER), así que no es un oráculo de datos de ítems ni de pagos ajenos. docs/repuestos-y-flujos.md §2.2, §2.3, §6.5, §8.';

REVOKE ALL ON FUNCTION "public"."_part_item_field_is_set"("uuid", "text") FROM PUBLIC;
REVOKE ALL ON FUNCTION "public"."_part_item_field_is_set"("uuid", "text") FROM "anon";
REVOKE ALL ON FUNCTION "public"."_part_item_field_is_set"("uuid", "text") FROM "authenticated";
GRANT ALL ON FUNCTION "public"."_part_item_field_is_set"("uuid", "text") TO "service_role";

-- -----------------------------------------------------------------------------
-- 9. Claves de permiso
-- -----------------------------------------------------------------------------
-- Cada clave nace en la misma migración que su punto de enforcement (§5.4): nunca
-- una clave «pendiente» que la matriz ofrezca sin proteger nada. Los puntos de
-- part_quotes / part_quote_lines que §5.1 también lista llegan con B10 y suman
-- su entrada al enforced_at de parts.cost.read ahí (UPDATE de metadatos).
INSERT INTO "public"."permissions" ("key", "module", "resource", "action", "name", "description", "enforced_at", "sort_order")
VALUES
  (
    'parts.cost.read', 'parts', 'cost', 'read',
    'Ver costos de repuestos',
    'Ver lo que se pagó por los repuestos (compras), lo que pagó el cliente y el margen de cada proyecto. Sin esta clave ninguna pantalla ni llamada a la API devuelve un costo.',
    'rls:part_purchases(select), rls:part_project_payments(select), fn:part_projects_margin',
    250
  ),
  (
    'parts.cost.write', 'parts', 'cost', 'write',
    'Registrar compras y pagos',
    'Registrar, editar y borrar las compras de repuestos y los pagos del cliente. Para ver lo que se registra hace falta además «Ver costos de repuestos».',
    'rls:part_purchases(insert,update,delete), rls:part_project_payments(insert,update,delete)',
    260
  )
ON CONFLICT ("key") DO NOTHING;

-- Concesión por roles.key (sin UUIDs literales): SÓLO owner (decisión #2, §14).
-- El admin no recibe nada por migración.
ALTER TABLE "public"."role_permissions" DISABLE TRIGGER "rbac_guard_permission_admin_role_permissions";

INSERT INTO "public"."role_permissions" ("role_id", "permission_key")
SELECT "r"."id", "m"."permission_key"
FROM (VALUES
  ('owner', 'parts.cost.read'),
  ('owner', 'parts.cost.write')
) AS "m"("role_key", "permission_key")
JOIN "public"."roles" "r" ON "r"."key" = "m"."role_key"
ON CONFLICT ("role_id", "permission_key") DO NOTHING;

ALTER TABLE "public"."role_permissions" ENABLE TRIGGER "rbac_guard_permission_admin_role_permissions";

COMMIT;
