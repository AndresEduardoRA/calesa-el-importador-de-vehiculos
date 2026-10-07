-- =============================================================================
-- 20260917190000 — quote_card_template_versions: plantillas versionadas de la
-- tarjeta de cotización (etapa 2 de docs/plantillas-cotizacion.md §10)
-- -----------------------------------------------------------------------------
-- SÓLO BASE DE DATOS. Nada en `src/` lee esta tabla ni la columna nueva de
-- `quotes` todavía — eso es la etapa 3 (renderer + catálogo de variables en
-- TypeScript) y la etapa 4 (`resolveExportTemplate` empieza a usarlas). Hasta
-- entonces esto es exactamente lo que dice la fila de la etapa 2 en la tabla
-- de §10: "Nada. Nadie lee la tabla ni la columna".
--
-- MOLDE EXACTO: `quote_formula_versions` y sus tres RPC
-- (`quote_formula_save_draft`/`_publish`/`_discard_draft`,
-- `validate_quote_formula_params`) — mismo versionado (borrador único por
-- origen, publicar promueve la fila in-place, control optimista con
-- `expected_published_id`, nota obligatoria salvo en borrador, append-only).
-- Documentado en detalle en docs/plantillas-cotizacion.md §6.1: fórmula y
-- plantilla son DOS versionados independientes (§2.1) — `definition` no
-- nombra nunca una clave de `quote_formula_versions.params`, y viceversa.
--
-- QUÉ CAMBIA RESPECTO DEL MOLDE:
--   * `definition jsonb` en vez de `params jsonb`. Sin `flags`: a diferencia
--     de `params` (plano), `definition` ya es un documento completo, y una
--     segunda bolsa reservada al lado sería cargo cult (§3.2).
--   * `validate_quote_card_definition` NO reimplementa la simulación de
--     grilla (colSpan/rowSpan): eso es capa 1, en TypeScript, sobre la
--     definición completa con su propio motor de layout (§9.1). Acá se
--     valida lo que si el modo de falla es peor que "una tarjeta con un
--     hueco": claves de nivel superior, formato de color, que todo
--     `ColorToken`/`StyleId`/`variable` referenciado exista, Σ anchos de
--     columna, y topes de tamaño (§9.2).
--   * El allowlist de `variable` en SQL (dentro de
--     `validate_quote_card_definition`) es un array literal por origen,
--     ESPEJO del catálogo de TypeScript — igual que
--     `validate_quote_formula_params` espeja `FORMULA_KEYS_BY_SOURCE`. Ese
--     catálogo (`cotizaciones/lib/card-variables/{usa,china,office}.ts`)
--     todavía no existe: es la etapa 3. La lista de acá sale de
--     docs/plantillas-cotizacion.md §4 y de las tres plantillas v1 (abajo);
--     cuando la etapa 3 escriba el catálogo de TS, TIENE que coincidir con
--     estos tres arrays — si diverge, hay que actualizar esta función.
--   * `audit_logs.new_data` de las tres RPC NO incluye una copia de
--     `definition` completa (a diferencia de `quote_formula_save_draft`, que
--     sí copia `params` porque son ~20 números). `definition` puede pesar
--     hasta ~200 KB (tope duro de esta migración); copiarla en cada
--     `save_draft` -uno por cada guardado automático del editor, en la etapa
--     6- infla la bitácora sin aportar nada que la propia fila de
--     `quote_card_template_versions` no tenga ya.
--
-- ETAPA 1 (migración previa, `20260917180000`): el valor de enum
-- `quote_card_template_updated` — tiene que ir sola por la restricción de
-- transacción de Postgres al agregar valores a un enum (55P04).
--
-- SEMILLA: las tres v1 (usa/china/office) son la traducción literal, fila por
-- fila y color por color, de los tres `client-quote-result-image.tsx` que
-- hoy siguen siendo el renderer real (`usa|china|office/components/quote/`).
-- Van en su propio bloque, `WHERE NOT EXISTS` (idempotente, sobrevive a un
-- reaplicado) y el MISMO literal se repite en `supabase/seed/01_base.sql`
-- (necesario porque `supabase db reset` corre las migraciones antes que el
-- seed — ver el comentario de la sección 1b de ese archivo sobre
-- `quote_formula_versions`, mismo motivo exacto acá).
--
-- Nota sobre la forma de una celda de `ItemRow` (fila de ítem, no de
-- cabecera/pie/aside/totales): NO lleva `style` propio. El tipo del
-- documento (docs/plantillas-cotizacion.md §3.1) es ilustrativo y no fija
-- cómo una celda de ítem resuelve su tipografía; la semilla adopta la
-- convención que el propio ejemplo de China del documento ya usa sin
-- decirlo: el ROL por columna (`itemLabel`/`itemValue`/`itemDescription`,
-- un estilo por origen) fija tipografía y color por defecto, `group.band`
-- pisa el color de fondo de ese rol para TODO el grupo, y el `override` de
-- una celda suelta pisa por encima de las dos. China y Oficina lo resuelven
-- con `band` (una banda por grupo); USA no fija `band` en ningún grupo — su
-- acento es "por ítem" (docs/plantillas-cotizacion.md §5.2) — y en cambio
-- apoya el look de su primer grupo en el color por defecto del rol y pisa
-- con `override` fila por fila en los grupos 2 y 3, igual que China pisa el
-- `aside` de sus grupos 2/3 con `cream`/`gold`. Si la etapa 3 define un tipo
-- de TypeScript distinto para `ItemRow`, tiene que poder describir esta
-- misma semilla — no al revés.
-- =============================================================================

SET search_path = '';

-- ── Tabla ────────────────────────────────────────────────────────────────────

CREATE TABLE "public"."quote_card_template_versions" (
    "id" "uuid" DEFAULT "extensions"."uuid_generate_v4"() NOT NULL,
    "import_source" "text" NOT NULL,
    "version" integer,
    "status" "text" NOT NULL DEFAULT 'draft',
    "definition" "jsonb" NOT NULL,
    "label" "text",
    "note" "text",
    "source_version_id" "uuid",
    "created_by" "uuid",
    "created_at" timestamp with time zone NOT NULL DEFAULT "now"(),
    "published_by" "uuid",
    "published_at" timestamp with time zone,
    "superseded_at" timestamp with time zone,
    CONSTRAINT "qctv_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "qctv_import_source_chk" CHECK (("import_source" = ANY (ARRAY['usa'::"text", 'china'::"text", 'office'::"text"]))),
    CONSTRAINT "qctv_status_chk" CHECK (("status" = ANY (ARRAY['draft'::"text", 'published'::"text", 'archived'::"text"]))),
    CONSTRAINT "qctv_published_shape_chk" CHECK (
      (("status" = 'draft'::"text") AND ("version" IS NULL) AND ("published_at" IS NULL))
      OR (("status" <> 'draft'::"text") AND ("version" IS NOT NULL) AND ("published_at" IS NOT NULL))
    ),
    CONSTRAINT "qctv_note_required_chk" CHECK (
      ("status" = 'draft'::"text") OR (("note" IS NOT NULL) AND ("length"("btrim"("note")) > 0))
    )
);

ALTER TABLE "public"."quote_card_template_versions" OWNER TO "postgres";

COMMENT ON TABLE "public"."quote_card_template_versions" IS 'Versiones de la plantilla de tarjeta de cotización, una serie por import_source (usa | china | office). Append-only: "volver atrás" publica una copia, nunca reactiva una fila vieja. Independiente de quote_formula_versions (docs/plantillas-cotizacion.md §2.1): definition nunca nombra una clave de params, y viceversa. Ver docs/plantillas-cotizacion.md.';
COMMENT ON COLUMN "public"."quote_card_template_versions"."version" IS 'Número por origen, asignado AL PUBLICAR (nunca al crear el borrador). Nunca se reusa: qctv_source_version_uq.';
COMMENT ON COLUMN "public"."quote_card_template_versions"."definition" IS 'QuoteCardDefinition (docs/plantillas-cotizacion.md §3): columnas, estilos, grupos de pago, totales y pie. Validada contra un allowlist de variables por origen (validate_quote_card_definition) — nunca contra claves de quote_formula_versions.params.';
COMMENT ON COLUMN "public"."quote_card_template_versions"."source_version_id" IS 'De qué versión salió ésta: el borrador la copia de la publicada vigente al abrirse, y un revert la copia de la versión a la que vuelve.';
COMMENT ON COLUMN "public"."quote_card_template_versions"."created_by" IS 'uuid de auth.users, SIN foreign key a profiles a propósito: así la fila sobrevive al TRUNCATE ... profiles CASCADE de supabase/seed/01_base.sql (mismo motivo que quote_formula_versions.created_by).';
COMMENT ON COLUMN "public"."quote_card_template_versions"."published_by" IS 'Igual que created_by: sin FK a profiles a propósito.';

CREATE UNIQUE INDEX "qctv_one_draft_uq" ON "public"."quote_card_template_versions" USING "btree" ("import_source") WHERE ("status" = 'draft'::"text");
CREATE UNIQUE INDEX "qctv_one_published_uq" ON "public"."quote_card_template_versions" USING "btree" ("import_source") WHERE ("status" = 'published'::"text");
CREATE UNIQUE INDEX "qctv_source_version_uq" ON "public"."quote_card_template_versions" USING "btree" ("import_source", "version") WHERE ("version" IS NOT NULL);
-- Necesaria para colgar la FK compuesta desde quotes (mismo motivo que
-- qfv_id_source_uq en quote_formula_versions).
CREATE UNIQUE INDEX "qctv_id_source_uq" ON "public"."quote_card_template_versions" USING "btree" ("id", "import_source");
CREATE INDEX "idx_qctv_import_source" ON "public"."quote_card_template_versions" USING "btree" ("import_source");

ALTER TABLE ONLY "public"."quote_card_template_versions"
    ADD CONSTRAINT "quote_card_template_versions_source_version_id_fkey" FOREIGN KEY ("source_version_id") REFERENCES "public"."quote_card_template_versions"("id");

ALTER TABLE "public"."quote_card_template_versions" ENABLE ROW LEVEL SECURITY;

CREATE POLICY "quote_card_template_versions: leer" ON "public"."quote_card_template_versions" FOR SELECT TO "authenticated" USING (true);

GRANT ALL ON TABLE "public"."quote_card_template_versions" TO "authenticated";
GRANT ALL ON TABLE "public"."quote_card_template_versions" TO "service_role";

-- Tabla nueva ⇒ pg_default_acl le suma "anon" al ACL por default (ver
-- docs/ESTADO.md). La RLS de arriba ya la deja sin filas para escribir (no
-- hay política de INSERT/UPDATE/DELETE: los únicos caminos de escritura son
-- las tres RPC de abajo) y sin filas para leer como anon (no hay policy para
-- ese rol), pero se revoca explícito para no sumar otra fila a esa deuda —
-- mismo patrón que 20260917160000 (china_commission_rates).
REVOKE ALL ON TABLE "public"."quote_card_template_versions" FROM "anon";

-- ── quotes.card_template_version_id ─────────────────────────────────────────
-- Espejo exacto de quotes.formula_version_id: nullable (fallback en lectura
-- a la v1 del origen — docs/plantillas-cotizacion.md §6.3 — nunca backfill,
-- ver esa sección para el porqué), FK compuesta con import_source (no puede
-- apuntar a la plantilla de otro origen), ON DELETE RESTRICT porque no hay
-- política de DELETE y una versión referenciada no se puede borrar igual.

ALTER TABLE "public"."quotes" ADD COLUMN "card_template_version_id" "uuid";

COMMENT ON COLUMN "public"."quotes"."card_template_version_id" IS 'De qué quote_card_template_versions salió el ASPECTO de la tarjeta exportada de esta cotización. NULL = anterior al versionado de plantillas, o creada antes de que la etapa 5 empezara a escribir esta columna — se resuelve en lectura a la v1 del origen (docs/plantillas-cotizacion.md §6.3), nunca a "la publicada de hoy". Independiente de formula_version_id: cambiar la plantilla no mueve un total, y viceversa. FK compuesta con import_source: no puede apuntar a la plantilla de otro origen. ON DELETE RESTRICT: una versión referenciada no se puede borrar (tampoco hay política de DELETE).';

CREATE INDEX "idx_quotes_card_template_version_id" ON "public"."quotes" USING "btree" ("card_template_version_id");

ALTER TABLE ONLY "public"."quotes"
    ADD CONSTRAINT "quotes_card_template_version_fk" FOREIGN KEY ("card_template_version_id", "import_source") REFERENCES "public"."quote_card_template_versions"("id", "import_source") ON DELETE RESTRICT;

-- ── Validación (capa 2 — el candado real, PostgREST expone las RPC) ─────────
-- Interno: sin GRANT a authenticated, así que PostgREST no lo expone como
-- RPC (se llama desde dentro de las tres funciones SECURITY DEFINER de
-- abajo, que corren con los privilegios del owner). Mismo contrato que
-- validate_quote_formula_params: devuelve el mensaje de error, o NULL si
-- definition es válida para ese origen.

CREATE OR REPLACE FUNCTION "public"."validate_quote_card_definition"("p_source" "text", "p_definition" "jsonb") RETURNS "text"
    LANGUAGE "plpgsql"
    AS $$
declare
  v_expected_keys text[] := array['schema','source','width','fontFamily','grid','palette','columns','styles','lookups','header','groups','totals','footer'];
  v_key text;
  v_color_keys text[];
  v_style_keys text[];
  v_allowed_vars text[];
  v_col_ids text[];
  v_col_widths int[];
  v_width int;
  v_sum int;
  v_used_styles text[];
  v_used_bg text[];
  v_used_fg text[];
  v_used_vars text[];
  v_v text;
  v_group_count int;
  v_row_count int;
begin
  if p_source not in ('usa','china','office') then
    return format('Origen desconocido: %s', p_source);
  end if;

  if jsonb_typeof(p_definition) is distinct from 'object' then
    return 'definition debe ser un objeto jsonb';
  end if;

  -- claves de nivel superior: ninguna de más, ninguna de menos
  for v_key in select jsonb_object_keys(p_definition) loop
    if not (v_key = any(v_expected_keys)) then
      return format('Clave de nivel superior desconocida: %s', v_key);
    end if;
  end loop;
  for v_key in select unnest(v_expected_keys) loop
    if not (p_definition ? v_key) then
      return format('Falta la clave de nivel superior: %s', v_key);
    end if;
  end loop;

  if (p_definition->>'schema') is distinct from '1' then
    return 'schema debe ser 1';
  end if;
  if p_definition->>'source' is distinct from p_source then
    return format('definition.source (%s) no coincide con el origen de la fila (%s)', p_definition->>'source', p_source);
  end if;

  -- v1: ancho y tipografía fijos (docs/plantillas-cotizacion.md §8.3 y §3.1)
  v_width := (p_definition->>'width')::int;
  if v_width is distinct from 960 then
    return 'width debe ser 960 en v1';
  end if;
  if p_definition->>'fontFamily' is distinct from 'Arial, Helvetica, sans-serif' then
    return 'fontFamily sólo admite Arial, Helvetica, sans-serif en v1';
  end if;

  -- paleta: todo valor es un hex de 6 dígitos
  for v_key in select jsonb_object_keys(p_definition->'palette') loop
    if (p_definition->'palette'->>v_key) !~ '^#[0-9A-Fa-f]{6}$' then
      return format('Color inválido en palette.%s: %s', v_key, p_definition->'palette'->>v_key);
    end if;
  end loop;
  select array_agg(k) into v_color_keys from jsonb_object_keys(p_definition->'palette') as k;
  select array_agg(k) into v_style_keys from jsonb_object_keys(p_definition->'styles') as k;

  if not (p_definition->>'grid' = any(v_color_keys)) then
    return format('grid referencia un color desconocido: %s', p_definition->>'grid');
  end if;

  -- columnas: ids únicos, anchos positivos, Σ = width, tope duro de cantidad
  select array_agg(c->>'id'), array_agg((c->>'width')::int)
    into v_col_ids, v_col_widths
    from jsonb_array_elements(p_definition->'columns') as c;

  if v_col_ids is null or array_length(v_col_ids, 1) = 0 then
    return 'columns no puede estar vacío';
  end if;
  if array_length(v_col_ids, 1) > 12 then
    return 'demasiadas columnas (máximo 12)';
  end if;
  if (select count(distinct x) from unnest(v_col_ids) as x) <> array_length(v_col_ids, 1) then
    return 'ids de columna duplicados';
  end if;
  if exists (select 1 from unnest(v_col_widths) as w where w <= 0) then
    return 'un ancho de columna debe ser mayor a 0';
  end if;
  select sum(w) into v_sum from unnest(v_col_widths) as w;
  if v_sum is distinct from v_width then
    return format('Σ columns.width (%s) distinto de width (%s)', v_sum, v_width);
  end if;

  -- tamaño: grupos y filas de ítem (tope duro; el aviso ~40 es de la capa TS)
  select count(*) into v_group_count from jsonb_array_elements(p_definition->'groups');
  if v_group_count > 20 then
    return 'demasiados grupos (máximo 20)';
  end if;
  select count(*) into v_row_count
    from jsonb_array_elements(p_definition->'groups') as g,
         jsonb_array_elements(g->'rows') as r;
  if v_row_count > 80 then
    return 'demasiadas filas de ítem (máximo 80)';
  end if;
  if octet_length(p_definition::text) > 200000 then
    return 'la definición supera el tamaño máximo (200 KB)';
  end if;

  -- allowlist de variables por origen — ESPEJO del catálogo de TypeScript
  -- (cotizaciones/lib/card-variables/{usa,china,office}.ts, etapa 3 de
  -- docs/plantillas-cotizacion.md). Hasta que exista, la lista canónica es
  -- el §4 de ese documento.
  v_allowed_vars := case p_source
    when 'china' then array[
      'date','title','asesor',
      'purchase_china','export_docs','transfer','crane','transport',
      'deconsolidation','land_transport','logistics_commission','entry_docs',
      'policy_usd','tc_paralelo','tc_oficial','total_usd','total_bob',
      'total_usd_display','show_bob','hide_currency','exchange_mode'
    ]
    when 'usa' then array[
      'date','title','asesor','vehicle_type','kind',
      'auction','special_usa_account_enabled','special_usa_account','fees',
      'transfer_percent','transfer_usa','crane','show_hybrid_export',
      'hybrid_export_cost','transport','commission','show_documentation',
      'documentation','show_policy','nationalization','blue_dollar',
      'official_dollar','total_usd_display','total_bob','show_bob',
      'hide_currency','exchange_mode','show_participation_guarantee','garantia_value'
    ]
    else array[ -- office
      'date','title','asesor','agreed_price','discount','rate',
      'total_usd','total_bob','total_bob_official','show_bob',
      'has_official_bob','hide_currency','exchange_mode'
    ]
  end;

  -- Recorrido único de todo el documento con jsonpath recursivo en vez de
  -- reimplementar a mano el descenso por header/groups/totals/footer:
  -- `$.**.campo` visita el árbol entero y junta cada aparición de `campo`,
  -- sea cual sea la forma del nodo que la contiene (Cell con `style` propio,
  -- o la celda de un ItemRow que sólo tiene `content`/`override`). No es la
  -- simulación de grilla de la capa TS (§9.2: "no la reimplementa") — sólo
  -- junta referencias sueltas para chequear que existan.
  select array_agg(distinct (x #>> '{}')) into v_used_styles from jsonb_path_query(p_definition, '$.**.style') as x;
  if v_used_styles is not null then
    for v_v in select unnest(v_used_styles) loop
      if not (v_v = any(v_style_keys)) then
        return format('style desconocido: %s', v_v);
      end if;
    end loop;
  end if;

  select array_agg(distinct (x #>> '{}')) into v_used_bg from jsonb_path_query(p_definition, '$.**.override.bg') as x;
  if v_used_bg is not null then
    for v_v in select unnest(v_used_bg) loop
      if not (v_v = any(v_color_keys)) then
        return format('override.bg desconocido: %s', v_v);
      end if;
    end loop;
  end if;

  select array_agg(distinct (x #>> '{}')) into v_used_fg from jsonb_path_query(p_definition, '$.**.override.fg') as x;
  if v_used_fg is not null then
    for v_v in select unnest(v_used_fg) loop
      if not (v_v = any(v_color_keys)) then
        return format('override.fg desconocido: %s', v_v);
      end if;
    end loop;
  end if;

  -- Cubre content.variable (Content{kind:'value'}) Y hideWhen[].variable: la
  -- clave "variable" sólo aparece en esas dos formas del esquema (§3.1).
  select array_agg(distinct (x #>> '{}')) into v_used_vars from jsonb_path_query(p_definition, '$.**.variable') as x;
  if v_used_vars is not null then
    for v_v in select unnest(v_used_vars) loop
      if not (v_v = any(v_allowed_vars)) then
        return format('variable fuera del catálogo de %s: %s', p_source, v_v);
      end if;
    end loop;
  end if;

  return null;
end;
$$;

ALTER FUNCTION "public"."validate_quote_card_definition"("p_source" "text", "p_definition" "jsonb") OWNER TO "postgres";

COMMENT ON FUNCTION "public"."validate_quote_card_definition"("p_source" "text", "p_definition" "jsonb") IS 'Devuelve el mensaje de error, o NULL si definition es válida para ese origen. No reimplementa la simulación de grilla (colSpan/rowSpan): eso es la capa 1, en TypeScript (docs/plantillas-cotizacion.md §9.1/§9.2). Interno: sin GRANT a authenticated, así que PostgREST no lo expone como RPC (se llama desde dentro de las tres funciones SECURITY DEFINER de abajo, que corren con los privilegios del owner).';

REVOKE ALL ON FUNCTION "public"."validate_quote_card_definition"("p_source" "text", "p_definition" "jsonb") FROM PUBLIC;
REVOKE ALL ON FUNCTION "public"."validate_quote_card_definition"("p_source" "text", "p_definition" "jsonb") FROM "anon";
GRANT ALL ON FUNCTION "public"."validate_quote_card_definition"("p_source" "text", "p_definition" "jsonb") TO "service_role";

-- ── RPC (capa de escritura — copia mecánica de las tres hermanas de fórmula) ─

CREATE OR REPLACE FUNCTION "public"."quote_card_template_save_draft"(
    "p_source" "text",
    "p_definition" "jsonb",
    "p_label" "text" DEFAULT NULL::"text",
    "p_note" "text" DEFAULT NULL::"text",
    "p_source_version_id" "uuid" DEFAULT NULL::"uuid"
) RETURNS "uuid"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO 'public'
    AS $$
declare
  v_role user_role := public.get_my_role();
  v_err  text;
  v_id   uuid;
  v_published_id uuid;
begin
  perform public.assert_authenticated();
  perform public.assert_not_blocked();
  if v_role not in ('admin','owner') then
    raise exception 'Sin permisos';
  end if;

  if p_source not in ('usa','china','office') then
    raise exception 'Origen desconocido: %', p_source;
  end if;

  v_err := public.validate_quote_card_definition(p_source, p_definition);
  if v_err is not null then
    raise exception '%', v_err;
  end if;

  select id into v_id
  from public.quote_card_template_versions
  where import_source = p_source and status = 'draft';

  if v_id is not null then
    update public.quote_card_template_versions
    set definition = p_definition,
        label = p_label,
        note  = p_note,
        source_version_id = coalesce(p_source_version_id, source_version_id)
    where id = v_id;
  else
    select id into v_published_id
    from public.quote_card_template_versions
    where import_source = p_source and status = 'published';

    insert into public.quote_card_template_versions
      (import_source, status, definition, label, note, source_version_id, created_by)
    values
      (p_source, 'draft', p_definition, p_label, p_note,
       coalesce(p_source_version_id, v_published_id), auth.uid())
    returning id into v_id;
  end if;

  -- Sin copia de `definition` en new_data: puede pesar hasta ~200 KB (tope de
  -- validate_quote_card_definition) y ya vive en la fila. Ver cabecera de
  -- esta migración.
  insert into public.audit_logs (action, actor_id, target_table, target_id, new_data)
  values (
    'quote_card_template_updated', auth.uid(), 'quote_card_template_versions', v_id,
    jsonb_build_object('op', 'save_draft', 'import_source', p_source)
  );

  return v_id;
end;
$$;

ALTER FUNCTION "public"."quote_card_template_save_draft"("p_source" "text", "p_definition" "jsonb", "p_label" "text", "p_note" "text", "p_source_version_id" "uuid") OWNER TO "postgres";

COMMENT ON FUNCTION "public"."quote_card_template_save_draft"("p_source" "text", "p_definition" "jsonb", "p_label" "text", "p_note" "text", "p_source_version_id" "uuid") IS 'Crea o sobreescribe el borrador (a lo sumo uno por origen) de quote_card_template_versions. admin/owner, igual que quote_formula_save_draft. p_source_version_id opcional: si se pasa (cargar una versión vieja en el borrador), fija de qué versión salió; si no, se usa la publicada vigente.';

REVOKE ALL ON FUNCTION "public"."quote_card_template_save_draft"("p_source" "text", "p_definition" "jsonb", "p_label" "text", "p_note" "text", "p_source_version_id" "uuid") FROM PUBLIC;
REVOKE ALL ON FUNCTION "public"."quote_card_template_save_draft"("p_source" "text", "p_definition" "jsonb", "p_label" "text", "p_note" "text", "p_source_version_id" "uuid") FROM "anon";
GRANT ALL ON FUNCTION "public"."quote_card_template_save_draft"("p_source" "text", "p_definition" "jsonb", "p_label" "text", "p_note" "text", "p_source_version_id" "uuid") TO "authenticated";
GRANT ALL ON FUNCTION "public"."quote_card_template_save_draft"("p_source" "text", "p_definition" "jsonb", "p_label" "text", "p_note" "text", "p_source_version_id" "uuid") TO "service_role";


CREATE OR REPLACE FUNCTION "public"."quote_card_template_publish"(
    "p_draft_id" "uuid",
    "p_expected_published_id" "uuid",
    "p_note" "text" DEFAULT NULL::"text"
) RETURNS "public"."quote_card_template_versions"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO 'public'
    AS $$
declare
  v_role user_role := public.get_my_role();
  v_draft public.quote_card_template_versions;
  v_current_published_id uuid;
  v_next_version integer;
  v_note text;
begin
  perform public.assert_authenticated();
  perform public.assert_not_blocked();
  if v_role not in ('admin','owner') then
    raise exception 'Sin permisos';
  end if;

  select * into v_draft
  from public.quote_card_template_versions
  where id = p_draft_id and status = 'draft'
  for update;

  if not found then
    raise exception 'Borrador no encontrado: %', p_draft_id;
  end if;

  select id into v_current_published_id
  from public.quote_card_template_versions
  where import_source = v_draft.import_source and status = 'published'
  for update;

  if v_current_published_id is distinct from p_expected_published_id then
    raise exception 'La versión publicada de % cambió desde que se abrió el borrador (esperada %, vigente %). Recargá antes de publicar.',
      v_draft.import_source, p_expected_published_id, v_current_published_id;
  end if;

  v_note := coalesce(p_note, v_draft.note);
  if v_note is null or length(btrim(v_note)) = 0 then
    raise exception 'Hace falta una nota para publicar';
  end if;

  select coalesce(max(version), 0) + 1 into v_next_version
  from public.quote_card_template_versions
  where import_source = v_draft.import_source;

  if v_current_published_id is not null then
    update public.quote_card_template_versions
    set status = 'archived', superseded_at = now()
    where id = v_current_published_id;
  end if;

  update public.quote_card_template_versions
  set status = 'published',
      version = v_next_version,
      note = v_note,
      published_by = auth.uid(),
      published_at = now()
  where id = v_draft.id
  returning * into v_draft;

  insert into public.audit_logs (action, actor_id, target_table, target_id, new_data)
  values (
    'quote_card_template_updated', auth.uid(), 'quote_card_template_versions', v_draft.id,
    jsonb_build_object('op', 'publish', 'import_source', v_draft.import_source, 'version', v_draft.version, 'note', v_note)
  );

  return v_draft;
end;
$$;

ALTER FUNCTION "public"."quote_card_template_publish"("p_draft_id" "uuid", "p_expected_published_id" "uuid", "p_note" "text") OWNER TO "postgres";

COMMENT ON FUNCTION "public"."quote_card_template_publish"("p_draft_id" "uuid", "p_expected_published_id" "uuid", "p_note" "text") IS 'Publica un borrador: archiva la publicada vigente y la reemplaza in-place (mismo id, status: published). Optimista — p_expected_published_id es la versión que el cliente cree vigente; si cambió, falla con 40001 en el mensaje (igual que quote_formula_publish). admin/owner.';

REVOKE ALL ON FUNCTION "public"."quote_card_template_publish"("p_draft_id" "uuid", "p_expected_published_id" "uuid", "p_note" "text") FROM PUBLIC;
REVOKE ALL ON FUNCTION "public"."quote_card_template_publish"("p_draft_id" "uuid", "p_expected_published_id" "uuid", "p_note" "text") FROM "anon";
GRANT ALL ON FUNCTION "public"."quote_card_template_publish"("p_draft_id" "uuid", "p_expected_published_id" "uuid", "p_note" "text") TO "authenticated";
GRANT ALL ON FUNCTION "public"."quote_card_template_publish"("p_draft_id" "uuid", "p_expected_published_id" "uuid", "p_note" "text") TO "service_role";


CREATE OR REPLACE FUNCTION "public"."quote_card_template_discard_draft"("p_draft_id" "uuid", "p_expected_published_id" "uuid") RETURNS "void"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO 'public'
    AS $$
declare
  v_role user_role := public.get_my_role();
  v_draft public.quote_card_template_versions;
  v_current_published_id uuid;
begin
  perform public.assert_authenticated();
  perform public.assert_not_blocked();
  if v_role not in ('admin','owner') then
    raise exception 'Sin permisos';
  end if;

  select * into v_draft
  from public.quote_card_template_versions
  where id = p_draft_id and status = 'draft'
  for update;

  if not found then
    raise exception 'Borrador no encontrado: %', p_draft_id;
  end if;

  select id into v_current_published_id
  from public.quote_card_template_versions
  where import_source = v_draft.import_source and status = 'published'
  for update;

  if v_current_published_id is distinct from p_expected_published_id then
    raise exception 'La versión publicada de % cambió desde que se abrió el borrador (esperada %, vigente %). Recargá antes de descartar.',
      v_draft.import_source, p_expected_published_id, v_current_published_id;
  end if;

  delete from public.quote_card_template_versions where id = v_draft.id;

  insert into public.audit_logs (action, actor_id, target_table, target_id, new_data)
  values (
    'quote_card_template_updated', auth.uid(), 'quote_card_template_versions', v_draft.id,
    jsonb_build_object('op', 'discard_draft', 'import_source', v_draft.import_source)
  );
end;
$$;

ALTER FUNCTION "public"."quote_card_template_discard_draft"("p_draft_id" "uuid", "p_expected_published_id" "uuid") OWNER TO "postgres";

COMMENT ON FUNCTION "public"."quote_card_template_discard_draft"("p_draft_id" "uuid", "p_expected_published_id" "uuid") IS 'Borra el borrador único de un origen (nunca se publicó, ninguna cotización lo referencia — el único borrado que docs/plantillas-cotizacion.md admite, igual que quote_formula_discard_draft). Optimista, mismo candado que quote_card_template_publish. admin/owner.';

REVOKE ALL ON FUNCTION "public"."quote_card_template_discard_draft"("p_draft_id" "uuid", "p_expected_published_id" "uuid") FROM PUBLIC;
REVOKE ALL ON FUNCTION "public"."quote_card_template_discard_draft"("p_draft_id" "uuid", "p_expected_published_id" "uuid") FROM "anon";
GRANT ALL ON FUNCTION "public"."quote_card_template_discard_draft"("p_draft_id" "uuid", "p_expected_published_id" "uuid") TO "authenticated";
GRANT ALL ON FUNCTION "public"."quote_card_template_discard_draft"("p_draft_id" "uuid", "p_expected_published_id" "uuid") TO "service_role";

-- ── Semilla: las tres v1, publicadas, una sola vez ──────────────────────────
-- WHERE NOT EXISTS por import_source (idempotente): sobrevive a una
-- reaplicación manual y a que supabase/seed/01_base.sql repita el MISMO
-- literal (db reset corre las migraciones antes que el seed — ver esa
-- sección para el motivo completo). Las tres nacen 'published' versión 1
-- directamente (no 'draft'): son la definición con la que el fallback de
-- lectura de docs/plantillas-cotizacion.md §6.3 resuelve toda cotización sin
-- card_template_version_id, así que tienen que existir publicadas desde el
-- primer momento, no esperar a que un admin las publique a mano.

INSERT INTO "public"."quote_card_template_versions"
  ("import_source", "version", "status", "definition", "note", "published_at")
SELECT
  'usa', 1, 'published',
  $usa_def${"schema":1,"source":"usa","width":960,"fontFamily":"Arial, Helvetica, sans-serif","grid":"grid","palette":{"teal":"#31869b","teal-light":"#4BACC6","pale-blue":"#daeef3","green":"#92d050","yellow":"#ffff99","orange":"#ffc000","yellow-bright":"#FFFF00","maroon":"#963634","grid":"#1a1a1a","ink":"#1a1a1a","ink-soft":"#111111","white":"#ffffff"},"columns":[{"id":"label","width":270,"label":"Concepto"},{"id":"value","width":110,"label":"Monto"},{"id":"description","width":290,"label":"Descripción"},{"id":"exchange","width":95,"label":"Tipo de cambio"},{"id":"rate","width":70,"label":"TC"},{"id":"term","width":125,"label":"Plazo"}],"styles":{"headerDate":{"bg":"white","fg":"ink-soft","fontSize":15,"fontWeight":700,"align":"left","padding":[5,10]},"headerCategory":{"bg":"white","fg":"ink-soft","fontSize":13,"fontWeight":700,"align":"center","padding":[5,10],"lineHeight":1.2,"wrap":true},"headerAdvisorLabel":{"bg":"white","fg":"ink-soft","fontSize":15,"fontWeight":700,"align":"right","padding":[5,10]},"headerAdvisorValue":{"bg":"white","fg":"ink-soft","fontSize":18,"fontWeight":700,"align":"center","padding":[5,10]},"title":{"bg":"teal","fg":"white","fontSize":24,"fontWeight":900,"align":"center","padding":[8,14],"letterSpacing":"0.01em"},"tipoCambioHeader":{"bg":"teal","fg":"white","fontSize":13,"fontWeight":800,"align":"center","padding":[5,10]},"plazosHeader":{"bg":"teal","fg":"white","fontSize":13,"fontWeight":800,"align":"center","padding":[5,10]},"itemLabel":{"bg":"green","fg":"ink","fontSize":17,"fontWeight":400,"align":"left","padding":[5,10]},"itemValue":{"bg":"green","fg":"ink","fontSize":16,"fontWeight":700,"align":"right","padding":[5,10],"tabularNums":true},"itemDescription":{"bg":"teal","fg":"white","fontSize":12.5,"fontWeight":700,"align":"left","padding":[5,10],"wrap":true},"exchange":{"bg":"green","fg":"ink","fontSize":14,"fontWeight":800,"align":"center","padding":[5,10]},"term":{"bg":"green","fg":"ink","fontSize":13,"fontWeight":800,"align":"center","padding":[5,10]},"totalLabel":{"bg":"yellow-bright","fg":"ink-soft","fontSize":19,"fontWeight":900,"align":"center","padding":[14,10]},"totalValue":{"bg":"yellow-bright","fg":"ink-soft","fontSize":19,"fontWeight":900,"align":"center","padding":[5,10],"tabularNums":true},"totalNote":{"bg":"pale-blue","fg":"ink-soft","fontSize":14,"fontWeight":700,"align":"center","padding":[5,10],"lineHeight":1.25},"logo":{"bg":"white","fg":"ink","fontSize":14,"fontWeight":400,"align":"center","padding":[5,10]},"bobLabel":{"bg":"maroon","fg":"white","fontSize":14,"fontWeight":900,"align":"center","padding":[5,10]},"bobValue":{"bg":"maroon","fg":"white","fontSize":16,"fontWeight":900,"align":"center","padding":[5,10],"tabularNums":true},"note":{"bg":"teal","fg":"white","fontSize":12.5,"fontWeight":700,"align":"left","padding":[5,10],"lineHeight":1.35,"wrap":true},"blank":{"bg":"white","fg":"ink","fontSize":14,"fontWeight":400,"align":"left","padding":[5,10]},"garantiaLabel":{"bg":"pale-blue","fg":"ink-soft","fontSize":13,"fontWeight":800,"align":"center","padding":[5,10]},"garantiaValue":{"bg":"pale-blue","fg":"ink-soft","fontSize":16,"fontWeight":900,"align":"center","padding":[5,10],"tabularNums":true}},"lookups":{"category":{"by":"vehicle_type","values":{"auto":"COTIZACIÓN VEHÍCULOS A GASOLINA EEUU - BOLVIA","moto":"COTIZACIÓN MOTO EEUU - BOLIVIA","hybrid":"COTIZACIÓN HÍBRIDOS Y ELÉCTRICOS EEUU - BOL","usa_chile":"COTIZACIÓN VEHÍCULOS EEUU - CHILE"},"default":"COTIZACIÓN"},"precioLabel":{"by":"kind","values":{"final":"Precio","preliminary":"Remate (costo aprox.)"},"default":"Remate (costo aprox.)"},"precioDesc":{"by":"kind","values":{"final":"Costo adquirido en subasta Copart/IAAI","preliminary":"Probabilidad de compra en subasta"},"default":"Probabilidad de compra en subasta"},"transporteDesc":{"by":"vehicle_type","values":{"usa_chile":"USA - Chile"},"default":"USA - Chile / Chile - Bolivia (Cbba.)"},"totalNote":{"by":"vehicle_type","values":{"usa_chile":"No incluye reparación"},"default":"Todo con papeles, fuera de Aduana Nacional Cochabamba (No incluye reparación)"}},"header":[{"id":"meta","cells":[{"span":["label","label"],"style":"headerDate","content":{"kind":"text","text":"{{date}}"}},{"span":["value","description"],"style":"headerCategory","content":{"kind":"text","text":"{{category}}"}},{"span":["exchange","exchange"],"style":"headerAdvisorLabel","content":{"kind":"text","text":"Asesor:"}},{"span":["rate","term"],"style":"headerAdvisorValue","content":{"kind":"text","text":"{{asesor}}"}}]},{"id":"titulo","cells":[{"span":["label","description"],"style":"title","content":{"kind":"text","text":"{{title}}"}},{"span":["exchange","rate"],"style":"tipoCambioHeader","content":{"kind":"text","text":"Tipo $ Cambio"}},{"span":["term","term"],"style":"plazosHeader","content":{"kind":"text","text":"Plazos Pagos"}}]}],"groups":[{"id":"primer-pago","hideWhenEmpty":true,"aside":[{"span":["exchange","rate"],"rowSpan":"block","style":"exchange","content":{"kind":"text","text":"Paralelo"}},{"span":["term","term"],"rowSpan":"block","style":"term","content":{"kind":"text","text":"2 días"}}],"rows":[{"id":"precio","hideWhen":[],"cells":{"label":{"content":{"kind":"text","text":"{{precioLabel}}"}},"value":{"content":{"kind":"value","variable":"auction","format":"usd-suffix"}},"description":{"content":{"kind":"text","text":"{{precioDesc}}"}}}},{"id":"cuenta-especial","hideWhen":[{"kind":"flagFalse","variable":"special_usa_account_enabled"},{"kind":"zero","variable":"special_usa_account"}],"cells":{"label":{"content":{"kind":"text","text":"Cuenta especial USA"}},"value":{"content":{"kind":"value","variable":"special_usa_account","format":"usd-suffix"}},"description":{"content":{"kind":"text","text":"Cargo adicional USA"}}}},{"id":"fees","hideWhen":[{"kind":"zero","variable":"fees"}],"cells":{"label":{"content":{"kind":"text","text":"Fees / Tarifa USA"}},"value":{"content":{"kind":"value","variable":"fees","format":"usd-suffix"}},"description":{"content":{"kind":"text","text":"Comisión de subasta USA (aprox.)"}}}},{"id":"transferencia-usa","hideWhen":[{"kind":"zero","variable":"transfer_usa"}],"cells":{"label":{"content":{"kind":"text","text":"Transferencia a USA"}},"value":{"content":{"kind":"value","variable":"transfer_usa","format":"usd-suffix"}},"description":{"content":{"kind":"text","text":"Comisión giro {{transfer_percent|pct0}} %"}}}}]},{"id":"segundo-pago","hideWhenEmpty":true,"aside":[{"span":["exchange","rate"],"rowSpan":"block","style":"exchange","override":{"bg":"yellow"},"content":{"kind":"text","text":"Paralelo"}},{"span":["term","term"],"rowSpan":"block","style":"term","override":{"bg":"yellow"},"content":{"kind":"text","text":"7 días"}}],"rows":[{"id":"grua","hideWhen":[{"kind":"zero","variable":"crane"}],"cells":{"label":{"content":{"kind":"text","text":"Grúa"},"override":{"bg":"yellow"}},"value":{"content":{"kind":"value","variable":"crane","format":"usd-suffix"},"override":{"bg":"yellow"}},"description":{"content":{"kind":"text","text":"Traslado al puerto (USA)"},"override":{"bg":"teal-light","fg":"ink"}}}},{"id":"hybrid-export","hideWhen":[{"kind":"flagFalse","variable":"show_hybrid_export"},{"kind":"zero","variable":"hybrid_export_cost"}],"cells":{"label":{"content":{"kind":"text","text":"Costo Export. Hybrid"},"override":{"bg":"yellow"}},"value":{"content":{"kind":"value","variable":"hybrid_export_cost","format":"usd-suffix"},"override":{"bg":"yellow"}},"description":{"content":{"kind":"text","text":"Trámite en USA"},"override":{"bg":"teal-light","fg":"ink"}}}},{"id":"transporte","hideWhen":[{"kind":"zero","variable":"transport"}],"cells":{"label":{"content":{"kind":"text","text":"Transporte"},"override":{"bg":"yellow"}},"value":{"content":{"kind":"value","variable":"transport","format":"usd-suffix"},"override":{"bg":"yellow"}},"description":{"content":{"kind":"text","text":"{{transporteDesc}}"},"override":{"bg":"teal-light","fg":"ink"}}}},{"id":"comision","hideWhen":[{"kind":"zero","variable":"commission"}],"cells":{"label":{"content":{"kind":"text","text":"Comisión"},"override":{"bg":"yellow"}},"value":{"content":{"kind":"value","variable":"commission","format":"usd-suffix"},"override":{"bg":"yellow"}},"description":{"content":{"kind":"text","text":"Servicio de logística"},"override":{"bg":"teal-light","fg":"ink"}}}},{"id":"documentacion","hideWhen":[{"kind":"flagFalse","variable":"show_documentation"},{"kind":"zero","variable":"documentation"}],"cells":{"label":{"content":{"kind":"text","text":"Documentación de ingreso"},"override":{"bg":"yellow"}},"value":{"content":{"kind":"value","variable":"documentation","format":"usd-suffix"},"override":{"bg":"yellow"}},"description":{"content":{"kind":"text","text":"Facturas y documentos de ingreso"},"override":{"bg":"teal-light","fg":"ink"}}}}]},{"id":"poliza","hideWhenEmpty":true,"aside":[{"span":["exchange","rate"],"rowSpan":"block","style":"exchange","override":{"bg":"orange"},"content":{"kind":"text","text":"Oficial"}},{"span":["term","term"],"rowSpan":"block","style":"term","override":{"bg":"orange"},"content":{"kind":"text","text":"4 meses"}}],"rows":[{"id":"nacionalizacion","hideWhen":[{"kind":"flagFalse","variable":"show_policy"},{"kind":"zero","variable":"nationalization"}],"cells":{"label":{"content":{"kind":"text","text":"Nacionalización"},"override":{"bg":"orange"}},"value":{"content":{"kind":"value","variable":"nationalization","format":"usd-suffix"},"override":{"bg":"orange"}},"description":{"content":{"kind":"text","text":"Póliza y gastos aduaneros"}}}}]}],"totals":{"aside":[{"span":["description","description"],"rowSpan":"block","style":"totalNote","content":{"kind":"text","text":"{{totalNote}}"}},{"span":["exchange","term"],"rowSpan":"block","style":"logo","content":{"kind":"logo"}}],"rows":[{"id":"usd","cells":[{"span":["label","label"],"style":"totalLabel","content":{"kind":"text","text":"TOTAL DÓLARES:"}},{"span":["value","value"],"style":"totalValue","content":{"kind":"value","variable":"total_usd_display","format":"usd-prefix"}}]},{"id":"bob","hideWhen":[{"kind":"flagFalse","variable":"show_bob"}],"cells":[{"span":["label","label"],"style":"bobLabel","content":{"kind":"text","text":"TOTAL BOLIVIANOS:"}},{"span":["value","value"],"style":"bobValue","content":{"kind":"value","variable":"total_bob","format":"bob-prefix"}}]}]},"footer":[{"id":"disclaimer","cells":[{"span":"all","style":"note","content":{"kind":"text","text":"Nota: Está es una cotización referencial. Los valores deben ajustarse según el resultado final de la subasta y el tipo de cambio del día."}}]},{"id":"garantia","hideWhen":[{"kind":"flagFalse","variable":"show_participation_guarantee"}],"cells":[{"span":["label","value"],"style":"blank","content":{"kind":"blank"}},{"span":["description","exchange"],"style":"garantiaLabel","content":{"kind":"text","text":"GARANTÍA PARA LA PARTICIPACIÓN:"}},{"span":["rate","term"],"style":"garantiaValue","content":{"kind":"value","variable":"garantia_value","format":"usd-prefix"}}]}]}$usa_def$::jsonb,
  'Versión inicial: traducción literal de usa/components/quote/client-quote-result-image.tsx (docs/plantillas-cotizacion.md).',
  now()
WHERE NOT EXISTS (SELECT 1 FROM "public"."quote_card_template_versions" WHERE import_source = 'usa')

UNION ALL

SELECT
  'china', 1, 'published',
  $china_def${"schema":1,"source":"china","width":960,"fontFamily":"Arial, Helvetica, sans-serif","grid":"grid","palette":{"navy":"#17365D","red":"#C00000","yellow":"#FFFF00","green":"#92D050","cream":"#FCE4D6","gold":"#E7B717","maroon":"#953734","grid":"#1a1a1a","ink":"#1a1a1a","ink-soft":"#111111","white":"#ffffff"},"columns":[{"id":"label","width":325,"label":"Concepto"},{"id":"value","width":113,"label":"Monto"},{"id":"description","width":309,"label":"Descripción"},{"id":"exchange","width":72,"label":"Tipo de cambio"},{"id":"rate","width":50,"label":"TC"},{"id":"term","width":91,"label":"Plazo"}],"styles":{"headerDate":{"bg":"white","fg":"ink-soft","fontSize":15,"fontWeight":700,"align":"center","padding":[5,10]},"headerCategory":{"bg":"white","fg":"ink-soft","fontSize":13,"fontWeight":700,"align":"center","padding":[5,10],"lineHeight":1.2,"wrap":true},"headerAdvisor":{"bg":"white","fg":"ink-soft","fontSize":15,"fontWeight":700,"align":"left","padding":[5,10]},"title":{"bg":"navy","fg":"white","fontSize":24,"fontWeight":900,"align":"center","padding":[8,14],"letterSpacing":"0.01em"},"tipoCambio":{"bg":"red","fg":"white","fontSize":14,"fontWeight":800,"align":"center","padding":[5,10]},"plazos":{"bg":"yellow","fg":"ink-soft","fontSize":13,"fontWeight":800,"align":"center","padding":[5,10],"lineHeight":1.15},"itemLabel":{"bg":"green","fg":"ink","fontSize":17,"fontWeight":400,"align":"left","padding":[5,10]},"itemValue":{"bg":"green","fg":"ink","fontSize":17,"fontWeight":700,"align":"right","padding":[5,10],"tabularNums":true},"itemDescription":{"bg":"green","fg":"ink","fontSize":12.5,"fontWeight":700,"align":"left","padding":[5,10],"lineHeight":1.2,"wrap":true},"exchange":{"bg":"green","fg":"ink","fontSize":14,"fontWeight":800,"align":"center","padding":[5,10]},"term":{"bg":"green","fg":"ink","fontSize":13,"fontWeight":800,"align":"center","padding":[5,10],"lineHeight":1.15},"totalLabel":{"bg":"navy","fg":"white","fontSize":18,"fontWeight":900,"align":"left","padding":[12,10]},"totalValue":{"bg":"navy","fg":"yellow","fontSize":18,"fontWeight":900,"align":"center","padding":[5,10],"tabularNums":true},"totalNote":{"bg":"navy","fg":"white","fontSize":14,"fontWeight":800,"align":"center","padding":[5,10],"lineHeight":1.25,"wrap":true},"bobLabel":{"bg":"maroon","fg":"white","fontSize":16,"fontWeight":900,"align":"left","padding":[5,10]},"bobValue":{"bg":"maroon","fg":"white","fontSize":16,"fontWeight":900,"align":"center","padding":[5,10],"tabularNums":true},"logo":{"bg":"white","fg":"ink","fontSize":14,"fontWeight":400,"align":"center","padding":[5,10]},"note":{"bg":"red","fg":"white","fontSize":13,"fontWeight":700,"align":"center","padding":[5,10],"lineHeight":1.3,"wrap":true},"blank":{"bg":"white","fg":"ink","fontSize":14,"fontWeight":400,"align":"left","padding":[5,10]}},"lookups":{},"header":[{"id":"meta","cells":[{"span":["label","label"],"style":"headerDate","content":{"kind":"text","text":"{{date}}"}},{"span":["value","description"],"style":"headerCategory","content":{"kind":"text","text":"COTIZACIÓN ELECTRICOS CHINA"}},{"span":["exchange","term"],"style":"headerAdvisor","content":{"kind":"text","text":"Asesor: {{asesor}}"}}]},{"id":"titulo","cells":[{"span":["label","description"],"style":"title","content":{"kind":"text","text":"{{title}}"}},{"span":["exchange","rate"],"style":"tipoCambio","content":{"kind":"text","text":"Tipo $ Cambio"}},{"span":["term","term"],"style":"plazos","content":{"kind":"text","text":"Plazos Pagos"}}]}],"groups":[{"id":"primer-pago","band":"green","hideWhenEmpty":true,"aside":[{"span":["exchange","rate"],"rowSpan":"block","style":"exchange","content":{"kind":"text","text":"Paralelo"}},{"span":["term","term"],"rowSpan":"block","style":"term","content":{"kind":"text","text":"1er pago"}}],"rows":[{"id":"compra","hideWhen":[{"kind":"zero","variable":"purchase_china"}],"cells":{"label":{"content":{"kind":"text","text":"COMPRA EN CHINA"}},"value":{"content":{"kind":"value","variable":"purchase_china","format":"usd-suffix"}},"description":{"content":{"kind":"text","text":"Precio de compra en China"}}}},{"id":"docs-export","hideWhen":[{"kind":"zero","variable":"export_docs"}],"cells":{"label":{"content":{"kind":"text","text":"DOCUMENTOS DE EXPORTACIÓN"}},"value":{"content":{"kind":"value","variable":"export_docs","format":"usd-suffix"}},"description":{"content":{"kind":"text","text":"Documentos de exportacion China"}}}},{"id":"transferencia","hideWhen":[{"kind":"zero","variable":"transfer"}],"cells":{"label":{"content":{"kind":"text","text":"TRANSFERENCIA A CHINA"}},"value":{"content":{"kind":"value","variable":"transfer","format":"usd-suffix"}},"description":{"content":{"kind":"text","text":"Comisión + 4% (transferencia a China)"}}}}]},{"id":"segundo-pago","band":"cream","hideWhenEmpty":true,"aside":[{"span":["exchange","rate"],"rowSpan":"block","style":"exchange","override":{"bg":"cream"},"content":{"kind":"text","text":"Paralelo"}},{"span":["term","term"],"rowSpan":"block","style":"term","override":{"bg":"cream"},"content":{"kind":"text","text":"2do pago"}}],"rows":[{"id":"grua","hideWhen":[{"kind":"zero","variable":"crane"}],"cells":{"label":{"content":{"kind":"text","text":"GRUA"}},"value":{"content":{"kind":"value","variable":"crane","format":"usd-suffix"}},"description":{"content":{"kind":"text","text":"Traslado al puerto (China)"}}}},{"id":"maritimo","hideWhen":[{"kind":"zero","variable":"transport"}],"cells":{"label":{"content":{"kind":"text","text":"TRANSPORTE MARITIMO"}},"value":{"content":{"kind":"value","variable":"transport","format":"usd-suffix"}},"description":{"content":{"kind":"text","text":"CHINA / CHILE - IQUIQUE"}}}},{"id":"desconsolidacion","hideWhen":[{"kind":"zero","variable":"deconsolidation"}],"cells":{"label":{"content":{"kind":"text","text":"DESCONSOLIDACION"}},"value":{"content":{"kind":"value","variable":"deconsolidation","format":"usd-suffix"}},"description":{"content":{"kind":"text","text":"Cargos de manipuleo / Contenedor"}}}},{"id":"terrestre","hideWhen":[{"kind":"zero","variable":"land_transport"}],"cells":{"label":{"content":{"kind":"text","text":"TRANSPORTE TERRESTRE"}},"value":{"content":{"kind":"value","variable":"land_transport","format":"usd-suffix"}},"description":{"content":{"kind":"text","text":"CHILE - IQUIQUE / BOLIVIA - CBBA"}}}},{"id":"comision","hideWhen":[{"kind":"zero","variable":"logistics_commission"}],"cells":{"label":{"content":{"kind":"text","text":"COMISION"}},"value":{"content":{"kind":"value","variable":"logistics_commission","format":"usd-suffix"}},"description":{"content":{"kind":"text","text":"Servicio de logistica"}}}},{"id":"docs-ingreso","hideWhen":[{"kind":"zero","variable":"entry_docs"}],"cells":{"label":{"content":{"kind":"text","text":"DOCUMENTOS DE INGRESO"}},"value":{"content":{"kind":"value","variable":"entry_docs","format":"usd-suffix"}},"description":{"content":{"kind":"text","text":"Facturas y documento de ingreso"}}}}]},{"id":"poliza","band":"gold","hideWhenEmpty":true,"aside":[{"span":["exchange","rate"],"rowSpan":"block","style":"exchange","override":{"bg":"gold"},"content":{"kind":"text","text":"Oficial/Flex"}},{"span":["term","term"],"rowSpan":"block","style":"term","override":{"bg":"gold"},"content":{"kind":"text","text":"4 meses"}}],"rows":[{"id":"poliza","hideWhen":[{"kind":"zero","variable":"policy_usd"}],"cells":{"label":{"content":{"kind":"text","text":"PÓLIZA"}},"value":{"content":{"kind":"value","variable":"policy_usd","format":"usd-suffix"}},"description":{"content":{"kind":"text","text":"Costo de la Póliza y gastos aduaneros"}}}}]}],"totals":{"aside":[{"span":["description","exchange"],"rowSpan":"block","style":"totalNote","content":{"kind":"text","text":"Todo con papeles, fuera de Aduana Nacional CBBA"}},{"span":["rate","term"],"rowSpan":"block","style":"logo","content":{"kind":"logo"}}],"rows":[{"id":"usd","cells":[{"span":["label","label"],"style":"totalLabel","content":{"kind":"text","text":"TOTAL APROX. DÓLARES AMERICANOS:"}},{"span":["value","value"],"style":"totalValue","content":{"kind":"value","variable":"total_usd_display","format":"usd-prefix"}}]},{"id":"bob","hideWhen":[{"kind":"flagFalse","variable":"show_bob"}],"cells":[{"span":["label","label"],"style":"bobLabel","content":{"kind":"text","text":"TOTAL BOLIVIANOS:"}},{"span":["value","value"],"style":"bobValue","content":{"kind":"value","variable":"total_bob","format":"bob-prefix"}}]}]},"footer":[{"id":"disclaimer","cells":[{"span":"all","style":"note","content":{"kind":"text","text":"Nota: Está es una cotización referencial. Los valores deben ajustarse según el tipo de cambio del día que se realicen los pagos."}}]}]}$china_def$::jsonb,
  'Versión inicial: traducción literal de china/components/quote/client-quote-result-image.tsx (docs/plantillas-cotizacion.md).',
  now()
WHERE NOT EXISTS (SELECT 1 FROM "public"."quote_card_template_versions" WHERE import_source = 'china')

UNION ALL

SELECT
  'office', 1, 'published',
  $office_def${"schema":1,"source":"office","width":960,"fontFamily":"Arial, Helvetica, sans-serif","grid":"grid","palette":{"green":"#1E6B3A","green-light":"#E3F5E9","green-dark":"#14512B","yellow":"#FFFF00","gray":"#D8D8D8","orange":"#F4B183","grid":"#1a1a1a","ink":"#1a1a1a","ink-soft":"#111111","white":"#ffffff"},"columns":[{"id":"label","width":325,"label":"Concepto"},{"id":"value","width":113,"label":"Monto"},{"id":"description","width":309,"label":"Descripción"},{"id":"exchange","width":72,"label":"Tipo de cambio"},{"id":"rate","width":50,"label":"TC"},{"id":"term","width":91,"label":"Plazo"}],"styles":{"headerDate":{"bg":"white","fg":"ink-soft","fontSize":15,"fontWeight":700,"align":"center","padding":[5,10]},"headerCategory":{"bg":"white","fg":"ink-soft","fontSize":13,"fontWeight":700,"align":"center","padding":[5,10],"lineHeight":1.2,"wrap":true},"headerAdvisor":{"bg":"white","fg":"ink-soft","fontSize":15,"fontWeight":700,"align":"left","padding":[5,10]},"title":{"bg":"green","fg":"white","fontSize":24,"fontWeight":900,"align":"center","padding":[8,14],"letterSpacing":"0.01em"},"tipoCambio":{"bg":"green","fg":"white","fontSize":14,"fontWeight":800,"align":"center","padding":[5,10]},"plazos":{"bg":"yellow","fg":"ink-soft","fontSize":13,"fontWeight":800,"align":"center","padding":[5,10],"lineHeight":1.15},"itemLabel":{"bg":"green-light","fg":"ink","fontSize":17,"fontWeight":400,"align":"left","padding":[5,10]},"itemValue":{"bg":"green-light","fg":"ink","fontSize":17,"fontWeight":700,"align":"right","padding":[5,10],"tabularNums":true},"itemDescription":{"bg":"green-light","fg":"ink","fontSize":12.5,"fontWeight":700,"align":"left","padding":[5,10],"lineHeight":1.2,"wrap":true},"exchange":{"bg":"green-light","fg":"ink","fontSize":14,"fontWeight":800,"align":"center","padding":[5,10]},"term":{"bg":"green-light","fg":"ink","fontSize":13,"fontWeight":800,"align":"center","padding":[5,10],"lineHeight":1.15},"totalLabel":{"bg":"green-light","fg":"ink-soft","fontSize":18,"fontWeight":900,"align":"left","padding":[12,10]},"totalValue":{"bg":"green-light","fg":"ink-soft","fontSize":18,"fontWeight":900,"align":"center","padding":[5,10],"tabularNums":true},"totalNote":{"bg":"gray","fg":"ink-soft","fontSize":14,"fontWeight":800,"align":"center","padding":[5,10],"lineHeight":1.25},"logo":{"bg":"white","fg":"ink","fontSize":14,"fontWeight":400,"align":"center","padding":[5,10]},"bobLabel":{"bg":"green-dark","fg":"white","fontSize":16,"fontWeight":900,"align":"left","padding":[5,10]},"bobValue":{"bg":"green-dark","fg":"white","fontSize":16,"fontWeight":900,"align":"center","padding":[5,10],"tabularNums":true},"note":{"bg":"green","fg":"white","fontSize":13,"fontWeight":700,"align":"center","padding":[5,10],"lineHeight":1.3,"wrap":true},"blank":{"bg":"white","fg":"ink","fontSize":14,"fontWeight":400,"align":"left","padding":[5,10]}},"lookups":{},"header":[{"id":"meta","cells":[{"span":["label","label"],"style":"headerDate","content":{"kind":"text","text":"{{date}}"}},{"span":["value","description"],"style":"headerCategory","content":{"kind":"text","text":"VENTA EN OFICINA"}},{"span":["exchange","term"],"style":"headerAdvisor","content":{"kind":"text","text":"Asesor: {{asesor}}"}}]},{"id":"titulo","cells":[{"span":["label","description"],"style":"title","content":{"kind":"text","text":"{{title}}"}},{"span":["exchange","rate"],"style":"tipoCambio","content":{"kind":"text","text":"Tipo $ Cambio"}},{"span":["term","term"],"style":"plazos","content":{"kind":"text","text":"Plazos Pagos"}}]}],"groups":[{"id":"contado","band":"green-light","hideWhenEmpty":true,"aside":[{"span":["exchange","exchange"],"rowSpan":"block","style":"exchange","content":{"kind":"text","text":"Paralelo"}},{"span":["rate","rate"],"rowSpan":"block","style":"exchange","content":{"kind":"value","variable":"rate","format":"rate"}},{"span":["term","term"],"rowSpan":"block","style":"term","content":{"kind":"text","text":"Contado"}}],"rows":[{"id":"precio-acordado","hideWhen":[],"cells":{"label":{"content":{"kind":"text","text":"PRECIO ACORDADO"}},"value":{"content":{"kind":"value","variable":"agreed_price","format":"usd-suffix"}},"description":{"content":{"kind":"text","text":"Precio de venta del vehículo"}}}},{"id":"descuento","hideWhen":[{"kind":"zero","variable":"discount"}],"cells":{"label":{"content":{"kind":"text","text":"DESCUENTO"}},"value":{"content":{"kind":"value","variable":"discount","format":"usd-suffix"},"override":{"bg":"orange"}},"description":{"content":{"kind":"text","text":"Rebaja aplicada, ya restada del total"}}}}]}],"totals":{"aside":[{"span":["description","exchange"],"rowSpan":"block","style":"totalNote","content":{"kind":"text","text":"Vehículo disponible en oficina, con papeles al día"}},{"span":["rate","term"],"rowSpan":"block","style":"logo","content":{"kind":"logo"}}],"rows":[{"id":"usd","cells":[{"span":["label","label"],"style":"totalLabel","content":{"kind":"text","text":"TOTAL DÓLARES:"}},{"span":["value","value"],"style":"totalValue","content":{"kind":"value","variable":"total_usd","format":"usd-prefix"}}]},{"id":"bob-simple","hideWhen":[{"kind":"flagFalse","variable":"show_bob"},{"kind":"flagTrue","variable":"has_official_bob"}],"cells":[{"span":["label","label"],"style":"bobLabel","content":{"kind":"text","text":"TOTAL BOLIVIANOS:"}},{"span":["value","value"],"style":"bobValue","content":{"kind":"value","variable":"total_bob","format":"bob-prefix"}}]},{"id":"bob-paralelo","hideWhen":[{"kind":"flagFalse","variable":"show_bob"},{"kind":"flagFalse","variable":"has_official_bob"}],"cells":[{"span":["label","label"],"style":"bobLabel","content":{"kind":"text","text":"TOTAL BOLIVIANOS (PARALELO):"}},{"span":["value","value"],"style":"bobValue","content":{"kind":"value","variable":"total_bob","format":"bob-prefix"}}]},{"id":"bob-oficial","hideWhen":[{"kind":"flagFalse","variable":"show_bob"},{"kind":"flagFalse","variable":"has_official_bob"}],"cells":[{"span":["label","label"],"style":"bobLabel","content":{"kind":"text","text":"TOTAL BOLIVIANOS (OFICIAL):"}},{"span":["value","value"],"style":"bobValue","content":{"kind":"value","variable":"total_bob_official","format":"bob-prefix"}}]}]},"footer":[{"id":"disclaimer","cells":[{"span":"all","style":"note","content":{"kind":"text","text":"Nota: Esta es una cotización referencial. Los valores deben ajustarse según el tipo de cambio del día que se realicen los pagos."}}]}]}$office_def$::jsonb,
  'Versión inicial: traducción literal de office/components/quote/client-quote-result-image.tsx (docs/plantillas-cotizacion.md).',
  now()
WHERE NOT EXISTS (SELECT 1 FROM "public"."quote_card_template_versions" WHERE import_source = 'office');
