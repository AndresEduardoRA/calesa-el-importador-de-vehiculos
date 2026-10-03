-- =============================================================================
-- 20261002360000 — Repuestos B10 (base): cotizaciones de repuestos, sus líneas y la
-- RPC de aceptar
-- -----------------------------------------------------------------------------
-- B10 de docs/repuestos-y-flujos.md (§5.1, §6.7, §9.2, §9.3, §12). La BASE: las
-- tablas, la clave, la foto de la configuración y la RPC que acepta. El motor de
-- cálculo es TypeScript puro (src/features/repuestos/quote/lib/) y la pantalla
-- (/cotizaciones-repuestos/nuevo y /[id]) es B10b.
--
-- QUÉ ENTRA
--   1. La clave parts.quote.write (owner y admin, por roles.key) y, con ella, la
--      lectura de la configuración para quien cotiza (lo que B9 dejó prometido).
--   2. part_quotes: una cotización de un proyecto, con su moneda (UNA por cotización)
--      y config_snapshot, la foto de TODO lo que el cálculo usa.
--   3. part_quote_lines: las líneas, con el valor SUGERIDO y el USADO de logística y
--      caja, el total, y el ítem que creó al aceptarse.
--   4. create_part_quote: la única puerta de alta; arma el config_snapshot en la base.
--   5. accept_part_quote: crea un part_items por línea y es idempotente.
--
-- LA MONEDA. Una cotización tiene UNA moneda (USD por defecto) y usa sólo los tramos,
-- las cajas por tipo y los tamaños de caja de ESA moneda. Nunca se convierte. Si la
-- moneda no tiene NADA cargado (ni un tramo, ni una caja, ni un tamaño, todos activos),
-- create_part_quote responde «Falta configurar en BOB». Las líneas no eligen moneda:
-- el ítem que nace al aceptar recibe la de la cotización (part_items.price_currency).
--
-- config_snapshot. Lo arma create_part_quote (SECURITY DEFINER) leyendo la
-- configuración vigente EN ESE MOMENTO: el cliente no escribe la foto (sin GRANT de
-- INSERT sobre part_quotes; no hay política de INSERT) ni puede cambiarla después (sin
-- GRANT de UPDATE sobre config_snapshot). Copia: la versión vigente de
-- part_quote_settings (factor, recargo, redondeo), los tramos ACTIVOS de la moneda, las
-- cajas por tipo de la moneda (con el nombre del tipo) y los tamaños ACTIVOS de la
-- moneda. Cambiar o borrar la configuración después NO altera una cotización guardada
-- (mismo principio que quotes.constants_snapshot).
--
-- ACEPTAR. accept_part_quote crea un part_items por línea en la fase inicial, con
-- precio = total de la línea y la moneda de la cotización, guarda en cada línea el
-- ítem que creó, marca la cotización «aceptada» y audita part_quote_accepted, todo en
-- una transacción. ES IDEMPOTENTE: el candado de fila de la cotización serializa dos
-- aceptaciones y la segunda ve «aceptada» y se rechaza con PT409 y un mensaje legible,
-- sin crear nada (PT409 y no 40001: PostgREST reintenta toda transacción que termina en
-- 40001 y la petición colgaba 60 s). Pide parts.quote.write Y parts.project.write.
-- Con más de una fase inicial activa pide cuál (p_state_id), como createPartItem.
-- Una línea sin total (logística o caja sin monto: «pide el monto») no se acepta.
--
-- COSTOS. part_quotes y part_quote_lines LLEVAN costos (costo, logística, caja): se
-- leen con parts.quote.write O parts.cost.read (§5.1, §6.7), nunca con sólo
-- parts.project.read. Quien cotiza ve lo que cotiza; el admin no gana por esto ninguna
-- compra ni pago (parts.cost.* sigue siendo sólo del dueño). Se escriben sólo con
-- parts.quote.write, y sólo mientras la cotización es un borrador.
--
-- QUÉ NO SE PUEDE ESCRIBIR DIRECTO. part_quotes: ni INSERT (create_part_quote), ni
-- project_id/currency/config_snapshot/status/accepted_* (accept_part_quote); sólo las
-- notas de un borrador. part_quote_lines: ni quote_id (una línea no cambia de
-- cotización) ni part_item_id (lo pone aceptar).
--
-- PAPELERA. Ninguna de las tablas referencia una raíz de la papelera (vehicles,
-- catalog_vehicles, office_vehicles, quotes: `part_quotes` es otra cosa) y ninguna
-- función nueva las lee.
--
-- ACL (CLAUDE.md, «anon siempre cerrado»): REVOKE ALL … FROM anon estático y con firma
-- completa en cada tabla y función; toda política lleva TO authenticated.
--
-- DATOS: ninguno. Sólo las filas de permissions y role_permissions.
--
-- REVERSIÓN: DROP de las dos tablas y de las tres funciones nuevas; las cinco políticas
-- de lectura de la configuración vuelven a pedir sólo parts.quote_config.write (y
-- parts.project.read en «part_types: leer»); DELETE de la clave; el enforced_at de
-- parts.cost.read vuelve a su texto de 20261002300000.
-- =============================================================================

BEGIN;

-- -----------------------------------------------------------------------------
-- 1. Tablas
-- -----------------------------------------------------------------------------

CREATE TABLE "public"."part_quotes" (
    "id" "uuid" DEFAULT "gen_random_uuid"() NOT NULL,
    "project_id" "uuid" NOT NULL,
    "currency" "text" DEFAULT 'USD'::"text" NOT NULL,
    "status" "text" DEFAULT 'draft'::"text" NOT NULL,
    "notes" "text",
    "config_snapshot" "jsonb" NOT NULL,
    "accepted_at" timestamp with time zone,
    "accepted_by" "uuid",
    "created_by" "uuid",
    "updated_by" "uuid",
    "created_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    "updated_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    CONSTRAINT "part_quotes_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "part_quotes_currency_chk" CHECK (("currency" = ANY (ARRAY['USD'::"text", 'BOB'::"text"]))),
    CONSTRAINT "part_quotes_status_chk" CHECK (("status" = ANY (ARRAY['draft'::"text", 'accepted'::"text", 'cancelled'::"text"]))),
    CONSTRAINT "part_quotes_notes_len_chk" CHECK ((("notes" IS NULL) OR ("char_length"("notes") <= 2000))),
    CONSTRAINT "part_quotes_accepted_chk" CHECK (((("status" = 'accepted'::"text") AND ("accepted_at" IS NOT NULL)) OR (("status" <> 'accepted'::"text") AND ("accepted_at" IS NULL)))),
    CONSTRAINT "part_quotes_snapshot_object_chk" CHECK (("jsonb_typeof"("config_snapshot") = 'object'::"text"))
);

ALTER TABLE "public"."part_quotes" OWNER TO "postgres";

COMMENT ON TABLE "public"."part_quotes" IS 'Una cotización de repuestos de un proyecto (§9.2 de docs/repuestos-y-flujos.md). UNA moneda por cotización (currency), y config_snapshot = la foto de TODO lo que el cálculo usa (factor, recargo, redondeo, tramos, cajas por tipo y tamaños de esa moneda), armada por create_part_quote: cambiar la configuración después no la altera. Lleva costos: se lee con parts.quote.write o parts.cost.read. Sin INSERT directo (create_part_quote) ni cambio de estado directo (accept_part_quote); de un borrador sólo se editan las notas. Ninguna migración la llena.';
COMMENT ON COLUMN "public"."part_quotes"."project_id" IS 'El proyecto (part_projects). ON DELETE RESTRICT: un proyecto con cotizaciones no se borra (delete_part_project atrapa el 23503). No se edita.';
COMMENT ON COLUMN "public"."part_quotes"."currency" IS 'La moneda de TODA la cotización: USD | BOB. Se usan sólo los tramos, cajas y tamaños de esa moneda; nunca se convierte. Es la moneda del precio de los ítems que nacen al aceptar. No se edita: cambiarla invalidaría el snapshot.';
COMMENT ON COLUMN "public"."part_quotes"."status" IS 'draft = se edita; accepted = ya creó sus ítems (no se edita ni se vuelve a aceptar); cancelled = descartada. Sólo accept_part_quote pasa a accepted.';
COMMENT ON COLUMN "public"."part_quotes"."config_snapshot" IS 'La foto de la configuración al crear la cotización: {version, currency, settings{id, import_factor, local_surcharge, local_rounding}, brackets[{min_cost, max_cost, amount}], box_rates[{part_type_id, part_type_name, amount}], box_sizes[{amount}]}. Inmutable (sin GRANT de UPDATE). El motor de cálculo (TypeScript, repuestos/quote/lib) la lee tal cual; no consulta la configuración viva.';
COMMENT ON COLUMN "public"."part_quotes"."accepted_at" IS 'Cuándo se aceptó (NULL si no). Coherente con status por CHECK.';

CREATE INDEX "part_quotes_project_id_idx" ON "public"."part_quotes" USING "btree" ("project_id", "created_at" DESC);

ALTER TABLE "public"."part_quotes"
    ADD CONSTRAINT "part_quotes_project_id_fkey" FOREIGN KEY ("project_id") REFERENCES "public"."part_projects"("id") ON DELETE RESTRICT;
ALTER TABLE "public"."part_quotes"
    ADD CONSTRAINT "part_quotes_accepted_by_fkey" FOREIGN KEY ("accepted_by") REFERENCES "public"."profiles"("id") ON DELETE SET NULL;
ALTER TABLE "public"."part_quotes"
    ADD CONSTRAINT "part_quotes_created_by_fkey" FOREIGN KEY ("created_by") REFERENCES "public"."profiles"("id") ON DELETE SET NULL;
ALTER TABLE "public"."part_quotes"
    ADD CONSTRAINT "part_quotes_updated_by_fkey" FOREIGN KEY ("updated_by") REFERENCES "public"."profiles"("id") ON DELETE SET NULL;

CREATE TABLE "public"."part_quote_lines" (
    "id" "uuid" DEFAULT "gen_random_uuid"() NOT NULL,
    "quote_id" "uuid" NOT NULL,
    "position" integer DEFAULT 0 NOT NULL,
    "block" "text" NOT NULL,
    "description" "text" NOT NULL,
    "part_type_id" "uuid",
    "condition_id" "uuid",
    "quantity" integer DEFAULT 1 NOT NULL,
    "cost" numeric(12,2) NOT NULL,
    "logistics_suggested" numeric(12,2),
    "logistics_used" numeric(12,2),
    "box_suggested" numeric(12,2),
    "box_used" numeric(12,2),
    "total" numeric(12,2),
    "part_item_id" "uuid",
    "created_by" "uuid",
    "updated_by" "uuid",
    "created_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    "updated_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    CONSTRAINT "part_quote_lines_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "part_quote_lines_block_chk" CHECK (("block" = ANY (ARRAY['import'::"text", 'local'::"text"]))),
    CONSTRAINT "part_quote_lines_description_not_empty" CHECK (("btrim"("description") <> ''::"text")),
    CONSTRAINT "part_quote_lines_quantity_check" CHECK (("quantity" > 0)),
    CONSTRAINT "part_quote_lines_position_check" CHECK (("position" >= 0)),
    CONSTRAINT "part_quote_lines_amounts_check" CHECK ((("cost" >= (0)::numeric) AND (("logistics_suggested" IS NULL) OR ("logistics_suggested" >= (0)::numeric)) AND (("logistics_used" IS NULL) OR ("logistics_used" >= (0)::numeric)) AND (("box_suggested" IS NULL) OR ("box_suggested" >= (0)::numeric)) AND (("box_used" IS NULL) OR ("box_used" >= (0)::numeric)) AND (("total" IS NULL) OR ("total" >= (0)::numeric))))
);

ALTER TABLE "public"."part_quote_lines" OWNER TO "postgres";

COMMENT ON TABLE "public"."part_quote_lines" IS 'Una línea de una cotización de repuestos (§9.2): descripción, tipo, condición, cantidad, costo, logística, caja y total, en la moneda de la cotización. block elige la fórmula (import: costo × factor + logística + caja; local: (costo + logística + caja) × (1 + recargo), con el redondeo del snapshot). La logística y la caja guardan el valor SUGERIDO y el USADO: se pisan a mano a menudo (un Fender de 240 con logística 80 aunque la tabla da 40). El total lo calcula el motor TypeScript con el snapshot de la cotización; NULL = falta un monto (por encima del último tramo la logística no tiene sugerencia y se pide). Lleva costos: se lee con parts.quote.write o parts.cost.read; se escribe con parts.quote.write mientras la cotización es un borrador. part_item_id lo pone accept_part_quote.';
COMMENT ON COLUMN "public"."part_quote_lines"."block" IS 'import | local: cada bloque tiene su fórmula (§9.3).';
COMMENT ON COLUMN "public"."part_quote_lines"."quantity" IS 'Cuántas piezas. Informativa: el costo, la logística, la caja y el total son los de la LÍNEA entera; al aceptar pasa tal cual al ítem.';
COMMENT ON COLUMN "public"."part_quote_lines"."cost" IS 'El costo de la línea, en la moneda de la cotización. Un costo exactamente 0 no cae en ningún tramo: la logística se pide.';
COMMENT ON COLUMN "public"."part_quote_lines"."logistics_suggested" IS 'La logística que daba la tabla de tramos del snapshot para este costo; NULL si no había (por encima del último tramo, o un costo 0).';
COMMENT ON COLUMN "public"."part_quote_lines"."logistics_used" IS 'La logística con la que se calculó el total: la sugerida, o la que se escribió a mano; NULL = falta.';
COMMENT ON COLUMN "public"."part_quote_lines"."box_suggested" IS 'La caja que daba part_type_box_rates del snapshot para el tipo de la línea; NULL si el tipo no tiene monto (entonces se elige un tamaño estándar o se escribe).';
COMMENT ON COLUMN "public"."part_quote_lines"."box_used" IS 'La caja con la que se calculó el total: la sugerida, un tamaño estándar o un monto escrito a mano; NULL = falta.';
COMMENT ON COLUMN "public"."part_quote_lines"."total" IS 'El total de la línea, calculado por el motor. Es el precio del ítem que nace al aceptar. NULL = falta un monto y la cotización no se puede aceptar.';
COMMENT ON COLUMN "public"."part_quote_lines"."part_item_id" IS 'El repuesto que creó accept_part_quote. NULL hasta aceptar. ON DELETE SET NULL: borrar el repuesto no borra la línea. No se escribe directo.';

CREATE INDEX "part_quote_lines_quote_id_idx" ON "public"."part_quote_lines" USING "btree" ("quote_id", "position");
CREATE INDEX "part_quote_lines_part_type_id_idx" ON "public"."part_quote_lines" USING "btree" ("part_type_id");
CREATE INDEX "part_quote_lines_condition_id_idx" ON "public"."part_quote_lines" USING "btree" ("condition_id");
CREATE INDEX "part_quote_lines_part_item_id_idx" ON "public"."part_quote_lines" USING "btree" ("part_item_id");

ALTER TABLE "public"."part_quote_lines"
    ADD CONSTRAINT "part_quote_lines_quote_id_fkey" FOREIGN KEY ("quote_id") REFERENCES "public"."part_quotes"("id") ON DELETE CASCADE;
ALTER TABLE "public"."part_quote_lines"
    ADD CONSTRAINT "part_quote_lines_part_type_id_fkey" FOREIGN KEY ("part_type_id") REFERENCES "public"."part_types"("id") ON DELETE RESTRICT;
ALTER TABLE "public"."part_quote_lines"
    ADD CONSTRAINT "part_quote_lines_condition_id_fkey" FOREIGN KEY ("condition_id") REFERENCES "public"."part_conditions"("id") ON DELETE RESTRICT;
ALTER TABLE "public"."part_quote_lines"
    ADD CONSTRAINT "part_quote_lines_part_item_id_fkey" FOREIGN KEY ("part_item_id") REFERENCES "public"."part_items"("id") ON DELETE SET NULL;
ALTER TABLE "public"."part_quote_lines"
    ADD CONSTRAINT "part_quote_lines_created_by_fkey" FOREIGN KEY ("created_by") REFERENCES "public"."profiles"("id") ON DELETE SET NULL;
ALTER TABLE "public"."part_quote_lines"
    ADD CONSTRAINT "part_quote_lines_updated_by_fkey" FOREIGN KEY ("updated_by") REFERENCES "public"."profiles"("id") ON DELETE SET NULL;

-- Quién registró y cuándo cambió: los triggers genéricos de la configuración (B9) y
-- de siempre.
CREATE TRIGGER "trg_part_quotes_stamp" BEFORE INSERT OR UPDATE ON "public"."part_quotes" FOR EACH ROW EXECUTE FUNCTION "public"."stamp_part_quote_config_row"();
CREATE TRIGGER "trg_part_quotes_upd" BEFORE UPDATE ON "public"."part_quotes" FOR EACH ROW EXECUTE FUNCTION "public"."set_updated_at"();
CREATE TRIGGER "trg_part_quote_lines_stamp" BEFORE INSERT OR UPDATE ON "public"."part_quote_lines" FOR EACH ROW EXECUTE FUNCTION "public"."stamp_part_quote_config_row"();
CREATE TRIGGER "trg_part_quote_lines_upd" BEFORE UPDATE ON "public"."part_quote_lines" FOR EACH ROW EXECUTE FUNCTION "public"."set_updated_at"();

-- -----------------------------------------------------------------------------
-- 2. RLS y privilegios
-- -----------------------------------------------------------------------------
-- Leer: parts.quote.write O parts.cost.read (llevan costos). Escribir: parts.quote.write
-- y sólo mientras la cotización es un borrador. Toda política va TO authenticated.

ALTER TABLE "public"."part_quotes" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "public"."part_quote_lines" ENABLE ROW LEVEL SECURITY;

CREATE POLICY "part_quotes: leer" ON "public"."part_quotes" FOR SELECT TO "authenticated"
  USING (( SELECT "public"."has_permission"('parts.quote.write'::"text") ) OR ( SELECT "public"."has_permission"('parts.cost.read'::"text") ));
CREATE POLICY "part_quotes: editar" ON "public"."part_quotes" FOR UPDATE TO "authenticated"
  USING (( SELECT "public"."has_permission"('parts.quote.write'::"text") ) AND "status" = 'draft')
  WITH CHECK (( SELECT "public"."has_permission"('parts.quote.write'::"text") ) AND "status" = 'draft');
CREATE POLICY "part_quotes: borrar" ON "public"."part_quotes" FOR DELETE TO "authenticated"
  USING (( SELECT "public"."has_permission"('parts.quote.write'::"text") ) AND "status" = 'draft');

CREATE POLICY "part_quote_lines: leer" ON "public"."part_quote_lines" FOR SELECT TO "authenticated"
  USING (( SELECT "public"."has_permission"('parts.quote.write'::"text") ) OR ( SELECT "public"."has_permission"('parts.cost.read'::"text") ));
CREATE POLICY "part_quote_lines: insertar" ON "public"."part_quote_lines" FOR INSERT TO "authenticated"
  WITH CHECK (( SELECT "public"."has_permission"('parts.quote.write'::"text") )
    AND EXISTS ( SELECT 1 FROM "public"."part_quotes" "q" WHERE "q"."id" = "part_quote_lines"."quote_id" AND "q"."status" = 'draft' ));
CREATE POLICY "part_quote_lines: editar" ON "public"."part_quote_lines" FOR UPDATE TO "authenticated"
  USING (( SELECT "public"."has_permission"('parts.quote.write'::"text") )
    AND EXISTS ( SELECT 1 FROM "public"."part_quotes" "q" WHERE "q"."id" = "part_quote_lines"."quote_id" AND "q"."status" = 'draft' ))
  WITH CHECK (( SELECT "public"."has_permission"('parts.quote.write'::"text") )
    AND EXISTS ( SELECT 1 FROM "public"."part_quotes" "q" WHERE "q"."id" = "part_quote_lines"."quote_id" AND "q"."status" = 'draft' ));
CREATE POLICY "part_quote_lines: borrar" ON "public"."part_quote_lines" FOR DELETE TO "authenticated"
  USING (( SELECT "public"."has_permission"('parts.quote.write'::"text") )
    AND EXISTS ( SELECT 1 FROM "public"."part_quotes" "q" WHERE "q"."id" = "part_quote_lines"."quote_id" AND "q"."status" = 'draft' ));

-- Privilegios (anon no recibe ninguno). part_quotes: sin INSERT (create_part_quote) y
-- el UPDATE sólo de las notas. part_quote_lines: el INSERT lleva quote_id, el UPDATE no
-- (una línea no cambia de cotización), y ninguno lleva part_item_id (lo pone aceptar),
-- id, created_by/updated_by ni las marcas de tiempo.
REVOKE ALL ON TABLE "public"."part_quotes" FROM PUBLIC;
REVOKE ALL ON TABLE "public"."part_quotes" FROM "anon";
REVOKE ALL ON TABLE "public"."part_quotes" FROM "authenticated";
GRANT SELECT, DELETE ON TABLE "public"."part_quotes" TO "authenticated";
GRANT UPDATE ("notes") ON TABLE "public"."part_quotes" TO "authenticated";
GRANT ALL ON TABLE "public"."part_quotes" TO "service_role";

REVOKE ALL ON TABLE "public"."part_quote_lines" FROM PUBLIC;
REVOKE ALL ON TABLE "public"."part_quote_lines" FROM "anon";
REVOKE ALL ON TABLE "public"."part_quote_lines" FROM "authenticated";
GRANT SELECT, DELETE ON TABLE "public"."part_quote_lines" TO "authenticated";
GRANT INSERT ("quote_id", "position", "block", "description", "part_type_id", "condition_id", "quantity", "cost", "logistics_suggested", "logistics_used", "box_suggested", "box_used", "total") ON TABLE "public"."part_quote_lines" TO "authenticated";
GRANT UPDATE ("position", "block", "description", "part_type_id", "condition_id", "quantity", "cost", "logistics_suggested", "logistics_used", "box_suggested", "box_used", "total") ON TABLE "public"."part_quote_lines" TO "authenticated";
GRANT ALL ON TABLE "public"."part_quote_lines" TO "service_role";

-- -----------------------------------------------------------------------------
-- 3. La configuración, legible para quien cotiza
-- -----------------------------------------------------------------------------
-- Lo que B9 dejó prometido: una clave nace con su punto de enforcement. Sin esto el
-- cotizador mostraría «Falta configurar…» a quien cotiza aunque todo esté cargado.
-- Quien cotiza LEE la configuración; escribirla sigue siendo parts.quote_config.write.
-- ALTER POLICY no toca los roles (siguen TO authenticated).

ALTER POLICY "part_quote_settings: leer" ON "public"."part_quote_settings"
  USING (( SELECT "public"."has_permission"('parts.quote_config.write'::"text") ) OR ( SELECT "public"."has_permission"('parts.quote.write'::"text") ));
ALTER POLICY "part_logistics_brackets: leer" ON "public"."part_logistics_brackets"
  USING (( SELECT "public"."has_permission"('parts.quote_config.write'::"text") ) OR ( SELECT "public"."has_permission"('parts.quote.write'::"text") ));
ALTER POLICY "part_type_box_rates: leer" ON "public"."part_type_box_rates"
  USING (( SELECT "public"."has_permission"('parts.quote_config.write'::"text") ) OR ( SELECT "public"."has_permission"('parts.quote.write'::"text") ));
ALTER POLICY "part_box_sizes: leer" ON "public"."part_box_sizes"
  USING (( SELECT "public"."has_permission"('parts.quote_config.write'::"text") ) OR ( SELECT "public"."has_permission"('parts.quote.write'::"text") ));
ALTER POLICY "part_types: leer" ON "public"."part_types"
  USING (( SELECT "public"."has_permission"('parts.project.read'::"text") ) OR ( SELECT "public"."has_permission"('parts.quote_config.write'::"text") ) OR ( SELECT "public"."has_permission"('parts.quote.write'::"text") ));

-- -----------------------------------------------------------------------------
-- 4. create_part_quote: la única puerta de alta
-- -----------------------------------------------------------------------------
-- Arma el config_snapshot leyendo la configuración vigente. SECURITY DEFINER para que
-- la foto sea la real y no la que mande el cliente; el gate está escrito adentro.
-- Errores de «falta configurar» con SQLSTATE 55000 y HINT: la pantalla los distingue por
-- el HINT, no por el texto.

CREATE OR REPLACE FUNCTION "public"."create_part_quote"(
  "p_project_id" "uuid",
  "p_currency" "text" DEFAULT 'USD'::"text",
  "p_notes" "text" DEFAULT NULL::"text"
) RETURNS "uuid"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO 'public'
    AS $$
declare
  v_currency text := coalesce(nullif(btrim(coalesce(p_currency, '')), ''), 'USD');
  v_notes    text := nullif(btrim(coalesce(p_notes, '')), '');
  v_project  public.part_projects;
  v_settings public.part_quote_settings;
  v_brackets jsonb;
  v_boxes    jsonb;
  v_sizes    jsonb;
  v_id       uuid;
begin
  perform public.assert_authenticated();
  perform public.assert_not_blocked();

  if not (public.has_permission('parts.quote.write') and public.has_permission('parts.project.read')) then
    raise exception 'No tenés permiso para cotizar repuestos.'
      using errcode = '42501';
  end if;
  if v_currency not in ('USD', 'BOB') then
    raise exception 'La moneda tiene que ser USD o BOB.'
      using errcode = '22023';
  end if;
  if v_notes is not null and char_length(v_notes) > 2000 then
    raise exception 'La nota es demasiado larga (máximo 2000 caracteres).'
      using errcode = '22023';
  end if;

  select * into v_project from public.part_projects where id = p_project_id;
  if not found then
    raise exception 'El proyecto no existe: puede que ya lo hayan borrado.'
      using errcode = '23503';
  end if;
  if v_project.closed_at is not null then
    raise exception 'El proyecto «%» está cerrado: reabrilo antes de cotizar.', v_project.vehicle_label
      using errcode = '23514';
  end if;

  select * into v_settings from public.part_quote_settings order by id desc limit 1;
  if not found then
    raise exception 'Falta configurar el cotizador de repuestos: cargá el factor de los importados y el recargo de los locales.'
      using errcode = '55000', hint = 'cotizador_sin_configurar';
  end if;

  select coalesce(jsonb_agg(jsonb_build_object(
           'min_cost', b.min_cost, 'max_cost', b.max_cost, 'amount', b.amount)
           order by b.min_cost), '[]'::jsonb)
    into v_brackets
    from public.part_logistics_brackets b
   where b.is_active and b.currency = v_currency;

  select coalesce(jsonb_agg(jsonb_build_object(
           'part_type_id', r.part_type_id, 'part_type_name', t.name, 'amount', r.amount)
           order by t.name, r.part_type_id), '[]'::jsonb)
    into v_boxes
    from public.part_type_box_rates r
    join public.part_types t on t.id = r.part_type_id
   where r.currency = v_currency;

  select coalesce(jsonb_agg(jsonb_build_object('amount', s.amount) order by s.amount), '[]'::jsonb)
    into v_sizes
    from public.part_box_sizes s
   where s.is_active and s.currency = v_currency;

  -- «Sin configuración en esa moneda»: ni un tramo, ni una caja por tipo, ni un tamaño.
  -- Si hay alguno, se cotiza: lo que falte se pide como monto (como por encima del
  -- último tramo).
  if jsonb_array_length(v_brackets) = 0 and jsonb_array_length(v_boxes) = 0 and jsonb_array_length(v_sizes) = 0 then
    raise exception 'Falta configurar en %. No hay tramos de logística, cajas ni tamaños de caja en esa moneda: cargalos en Configuración › Cotización › Repuestos.', v_currency
      using errcode = '55000', hint = 'moneda_sin_configurar';
  end if;

  insert into public.part_quotes
    (project_id, currency, notes, config_snapshot, created_by, updated_by)
  values (
    p_project_id, v_currency, v_notes,
    jsonb_build_object(
      'version', 1,
      'currency', v_currency,
      'settings', jsonb_build_object(
        'id', v_settings.id,
        'import_factor', v_settings.import_factor,
        'local_surcharge', v_settings.local_surcharge,
        'local_rounding', v_settings.local_rounding),
      'brackets', v_brackets,
      'box_rates', v_boxes,
      'box_sizes', v_sizes),
    auth.uid(), auth.uid())
  returning id into v_id;

  return v_id;
end;
$$;

ALTER FUNCTION "public"."create_part_quote"("p_project_id" "uuid", "p_currency" "text", "p_notes" "text") OWNER TO "postgres";

COMMENT ON FUNCTION "public"."create_part_quote"("p_project_id" "uuid", "p_currency" "text", "p_notes" "text") IS 'Crea una cotización de repuestos en borrador y arma su config_snapshot con la configuración vigente (factor, recargo, redondeo, y los tramos activos, las cajas por tipo y los tamaños activos de ESA moneda). Devuelve el id. Sin configuración: 55000 con HINT cotizador_sin_configurar; sin NADA cargado en la moneda: 55000 «Falta configurar en BOB» con HINT moneda_sin_configurar. Proyecto cerrado 23514; moneda distinta de USD/BOB 22023. Gate: parts.quote.write y parts.project.read (42501). SECURITY DEFINER: la foto es la real, no la que mande el cliente.';

REVOKE ALL ON FUNCTION "public"."create_part_quote"("uuid", "text", "text") FROM PUBLIC;
REVOKE ALL ON FUNCTION "public"."create_part_quote"("uuid", "text", "text") FROM "anon";
GRANT ALL ON FUNCTION "public"."create_part_quote"("uuid", "text", "text") TO "authenticated";
GRANT ALL ON FUNCTION "public"."create_part_quote"("uuid", "text", "text") TO "service_role";

-- -----------------------------------------------------------------------------
-- 5. accept_part_quote: crea los ítems, una sola vez
-- -----------------------------------------------------------------------------

CREATE OR REPLACE FUNCTION "public"."accept_part_quote"(
  "p_quote_id" "uuid",
  "p_state_id" "uuid" DEFAULT NULL::"uuid"
) RETURNS "jsonb"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO 'public'
    AS $$
declare
  v_quote     public.part_quotes;
  v_project   public.part_projects;
  v_line      record;
  v_item_id   uuid;
  v_item_ids  uuid[] := '{}';
  v_initials  uuid[];
  v_state     uuid;
  v_n         integer;
  v_missing   integer;
  v_first_gap text;
  v_total     numeric := 0;
begin
  perform public.assert_authenticated();
  perform public.assert_not_blocked();

  if not (public.has_permission('parts.quote.write') and public.has_permission('parts.project.write')) then
    raise exception 'Aceptar una cotización pide poder cotizar y poder editar repuestos.'
      using errcode = '42501';
  end if;

  -- El candado de la cotización serializa dos aceptaciones: la segunda espera, ve
  -- «aceptada» y se rechaza sin crear nada.
  select * into v_quote from public.part_quotes where id = p_quote_id for update;
  if not found then
    raise exception 'La cotización no existe: puede que ya la hayan borrado.'
      using errcode = '23503';
  end if;

  -- PT409 (no 40001): aceptar otra vez no se resuelve reintentando.
  if v_quote.status = 'accepted' then
    raise exception 'La cotización ya fue aceptada: sus repuestos ya están en el proyecto.'
      using errcode = 'PT409';
  end if;
  if v_quote.status <> 'draft' then
    raise exception 'La cotización está descartada: no se puede aceptar.'
      using errcode = '23514';
  end if;

  select * into v_project from public.part_projects where id = v_quote.project_id for update;
  if v_project.closed_at is not null then
    raise exception 'El proyecto «%» está cerrado: reabrilo antes de aceptar la cotización.', v_project.vehicle_label
      using errcode = '23514';
  end if;

  select count(*) into v_n from public.part_quote_lines where quote_id = p_quote_id;
  if v_n = 0 then
    raise exception 'La cotización no tiene líneas.'
      using errcode = '23514';
  end if;

  select count(*), min(description) into v_missing, v_first_gap
    from public.part_quote_lines where quote_id = p_quote_id and total is null;
  if v_missing > 0 then
    raise exception 'Falta el monto de % línea(s), por ejemplo «%»: completá la logística o la caja antes de aceptar.', v_missing, v_first_gap
      using errcode = '23514';
  end if;

  -- La fase inicial: con una sola activa no hay nada que elegir; con varias se pide cuál.
  select coalesce(array_agg(s.id order by s.sort_order, s.name), '{}')
    into v_initials
    from public.part_states s where s.is_initial and s.is_active;
  if coalesce(array_length(v_initials, 1), 0) = 0 then
    raise exception 'El flujo de repuestos no tiene una fase inicial activa: configurala en Flujo de fases antes de aceptar.'
      using errcode = '23514';
  elsif array_length(v_initials, 1) = 1 then
    v_state := v_initials[1];
  elsif p_state_id is not null and p_state_id = any (v_initials) then
    v_state := p_state_id;
  else
    raise exception 'Elegí la fase en la que entran los repuestos.'
      using errcode = '22023';
  end if;

  for v_line in
    select * from public.part_quote_lines where quote_id = p_quote_id order by position, created_at, id
  loop
    insert into public.part_items
      (project_id, description, part_type_id, condition_id, quantity, price, price_currency,
       current_state_id, created_by, updated_by)
    values
      (v_quote.project_id, v_line.description, v_line.part_type_id, v_line.condition_id,
       v_line.quantity, v_line.total, v_quote.currency, v_state, auth.uid(), auth.uid())
    returning id into v_item_id;

    update public.part_quote_lines set part_item_id = v_item_id where id = v_line.id;
    v_item_ids := v_item_ids || v_item_id;
    v_total := v_total + v_line.total;
  end loop;

  update public.part_quotes
     set status = 'accepted', accepted_at = now(), accepted_by = auth.uid(), updated_by = auth.uid()
   where id = p_quote_id;

  insert into public.audit_logs
    (action, actor_id, target_table, target_id, old_data, new_data)
  values (
    'part_quote_accepted', auth.uid(), 'part_quotes', p_quote_id,
    jsonb_build_object('status', 'draft'),
    jsonb_build_object('status', 'accepted',
                       'project_id', v_quote.project_id,
                       'currency', v_quote.currency,
                       'items', v_n,
                       'total', v_total));

  return jsonb_build_object(
    'quote_id', p_quote_id,
    'project_id', v_quote.project_id,
    'item_ids', to_jsonb(v_item_ids));
end;
$$;

ALTER FUNCTION "public"."accept_part_quote"("p_quote_id" "uuid", "p_state_id" "uuid") OWNER TO "postgres";

COMMENT ON FUNCTION "public"."accept_part_quote"("p_quote_id" "uuid", "p_state_id" "uuid") IS 'Acepta una cotización de repuestos: crea un part_items por línea en la fase inicial (precio = total de la línea, price_currency = la de la cotización, cantidad/tipo/condición de la línea), guarda en cada línea el ítem que creó, marca la cotización accepted y audita part_quote_accepted, todo en una transacción. IDEMPOTENTE: el candado de la cotización serializa dos llamadas y la segunda recibe PT409 «ya fue aceptada» sin crear nada. Rechaza (23514) una cotización sin líneas, con una línea sin total, descartada, de un proyecto cerrado o sin fase inicial activa; con varias fases iniciales pide p_state_id (22023). Devuelve {quote_id, project_id, item_ids}. Gate: parts.quote.write Y parts.project.write (42501).';

REVOKE ALL ON FUNCTION "public"."accept_part_quote"("uuid", "uuid") FROM PUBLIC;
REVOKE ALL ON FUNCTION "public"."accept_part_quote"("uuid", "uuid") FROM "anon";
GRANT ALL ON FUNCTION "public"."accept_part_quote"("uuid", "uuid") TO "authenticated";
GRANT ALL ON FUNCTION "public"."accept_part_quote"("uuid", "uuid") TO "service_role";

-- -----------------------------------------------------------------------------
-- 6. Clave de permiso
-- -----------------------------------------------------------------------------
-- parts.quote.write nace con sus puntos de enforcement (§5.4). Owner y admin, por
-- roles.key, idempotente (decisión #2 de §14: las claves que no son de costos van a los
-- dos). parts.cost.read suma las dos tablas nuevas a su enforced_at: ahora también las
-- abre.
INSERT INTO "public"."permissions" ("key", "module", "resource", "action", "name", "description", "enforced_at", "sort_order")
VALUES
  (
    'parts.quote.write', 'parts', 'quote', 'write',
    'Cotizar repuestos',
    'Armar cotizaciones de repuestos (líneas, logística y caja) y aceptarlas, lo que crea los repuestos en el proyecto (para aceptar hace falta además «Crear y editar proyectos y repuestos»). Quien cotiza ve los costos de lo que cotiza, no las compras ni los pagos del proyecto.',
    'rls:part_quotes(select,update,delete), rls:part_quote_lines(select,insert,update,delete), rls:part_quote_settings(select), rls:part_logistics_brackets(select), rls:part_type_box_rates(select), rls:part_box_sizes(select), rls:part_types(select), fn:create_part_quote, fn:accept_part_quote',
    270
  )
ON CONFLICT ("key") DO NOTHING;

ALTER TABLE "public"."role_permissions" DISABLE TRIGGER "rbac_guard_permission_admin_role_permissions";

INSERT INTO "public"."role_permissions" ("role_id", "permission_key")
SELECT "r"."id", "m"."permission_key"
FROM (VALUES
  ('owner', 'parts.quote.write'),
  ('admin', 'parts.quote.write')
) AS "m"("role_key", "permission_key")
JOIN "public"."roles" "r" ON "r"."key" = "m"."role_key"
ON CONFLICT ("role_id", "permission_key") DO NOTHING;

ALTER TABLE "public"."role_permissions" ENABLE TRIGGER "rbac_guard_permission_admin_role_permissions";

UPDATE "public"."permissions"
   SET "enforced_at" = "enforced_at" || ', rls:part_quotes(select), rls:part_quote_lines(select)'
 WHERE "key" = 'parts.cost.read'
   AND "enforced_at" NOT LIKE '%part_quotes%';

COMMIT;
