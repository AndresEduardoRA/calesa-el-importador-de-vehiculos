-- ════════════════════════════════════════════════════════════════════════════
-- Marca y modelo en public.vehicles
--
-- ⚠️  SE APLICA SOBRE LA BASE DE PRODUCCIÓN DEL CRM. Revisar antes.
--     Origen: ../elimportador-web/supabase/migrations/publico/. Copiada acá
--     porque el CRM es el dueño del esquema; allá quedó como referencia.
--     Ver docs/DECISIONES.md (2026-09-01) para qué se cambió al traerla.
--       supabase db push --dry-run     # primero, siempre
--       supabase db push
--
-- Por qué: `public.vehicles` (subasta EE. UU.) no tiene marca ni modelo — solo
-- `name`, texto libre que el scraper trae como «2021 TOYOTA RAV4 XLE». Sin esas
-- dos columnas no hay filtro por marca en el catálogo público, que es el filtro
-- que la gente usa primero.
--
-- `office_vehicles` y `catalog_vehicles` ya tienen `brand`/`model`; esta
-- migración solo empareja a `vehicles` con las otras dos.
--
-- No toca ninguna política, ningún grant ni ninguna fila existente más allá del
-- backfill, que es idempotente y solo escribe donde la columna está en NULL.
-- ════════════════════════════════════════════════════════════════════════════

SET search_path = '';

-- ── 1. Columnas ─────────────────────────────────────────────────────────────
ALTER TABLE "public"."vehicles"
  ADD COLUMN IF NOT EXISTS "brand" "text",
  ADD COLUMN IF NOT EXISTS "model" "text";

COMMENT ON COLUMN "public"."vehicles"."brand" IS
  'Marca. Se llena sola desde `name` con el trigger trg_vehicles_marca_modelo, y se puede corregir a mano: una corrección manual nunca se pisa (el trigger solo escribe cuando la columna está en NULL).';
COMMENT ON COLUMN "public"."vehicles"."model" IS
  'Modelo. Mismo criterio que brand.';

-- ── 2. El separador ─────────────────────────────────────────────────────────
-- El formato del remate es «AAAA MARCA MODELO VERSIÓN». Partir por el primer
-- espacio falla en las marcas de dos palabras, que son bastantes y son justo
-- las caras. Por eso la lista explícita: es fea, es correcta, y es más barata
-- que un catálogo de marcas con su ABM.
CREATE OR REPLACE FUNCTION "public"."web_partir_nombre_vehiculo"("p_name" "text")
RETURNS TABLE ("marca" "text", "modelo" "text")
    LANGUAGE "plpgsql" IMMUTABLE
    SET "search_path" TO ''
    AS $$
declare
  v_txt    text;
  v_marca  text;
  v_modelo text;
  v_dobles text[] := array[
    'LAND ROVER','RANGE ROVER','ALFA ROMEO','ASTON MARTIN','GREAT WALL',
    'MERCEDES BENZ','MERCEDES-BENZ','KING LONG','GOLDEN DRAGON','DONG FENG'
  ];
  -- Marcas que se escriben enteras en mayúscula. initcap() las rompe
  -- («BMW» → «Bmw»), y el CRM ya guarda «BYD»/«JAC» así en office_vehicles y
  -- catalog_vehicles: sin esta lista, el filtro por marca de web.vehiculos
  -- —que une los tres orígenes— mostraría «Byd» y «BYD» como dos marcas
  -- distintas. Solo aplica a la marca; el modelo se deja con initcap.
  v_siglas text[] := array[
    'BMW','GMC','BYD','JAC','MG','GAC','FAW','SAIC','DFSK','KTM'
  ];
  v_d      text;
begin
  if p_name is null or btrim(p_name) = '' then
    return query select null::text, null::text;
    return;
  end if;

  -- Normalizar y quitar el año inicial de cuatro dígitos, si viene.
  v_txt := upper(btrim(regexp_replace(p_name, '\s+', ' ', 'g')));
  v_txt := btrim(regexp_replace(v_txt, '^(19|20)\d{2}\s+', ''));

  -- Marcas de dos palabras primero: si no, «LAND» quedaría como marca.
  foreach v_d in array v_dobles loop
    if v_txt like v_d || ' %' or v_txt = v_d then
      v_marca  := v_d;
      v_modelo := nullif(btrim(substr(v_txt, length(v_d) + 1)), '');
      exit;
    end if;
  end loop;

  if v_marca is null then
    if position(' ' in v_txt) = 0 then
      v_marca  := v_txt;
      v_modelo := null;
    else
      v_marca  := split_part(v_txt, ' ', 1);
      v_modelo := nullif(btrim(substr(v_txt, position(' ' in v_txt) + 1)), '');
    end if;
  end if;

  -- El casing va al final, una sola vez, sobre la marca ya elegida.
  if not (v_marca = any(v_siglas)) then
    v_marca := initcap(v_marca);
  end if;

  -- Los remates escriben la misma marca de dos formas. Sin canonizar, el
  -- filtro por marca del catálogo público lista «Mercedes Benz» y
  -- «Mercedes-Benz» como dos marcas distintas — el mismo problema que
  -- resuelve v_siglas, por otra vía. Se elige la forma con guión porque es
  -- como la escribe el fabricante.
  if v_marca = 'Mercedes Benz' then
    v_marca := 'Mercedes-Benz';
  end if;

  return query select v_marca, nullif(initcap(v_modelo), '');
end;
$$;

ALTER FUNCTION "public"."web_partir_nombre_vehiculo"("text") OWNER TO "postgres";
REVOKE ALL ON FUNCTION "public"."web_partir_nombre_vehiculo"("text") FROM PUBLIC, "anon";
-- GRANT explícito y no confianza en los privilegios por defecto: el trigger de
-- más abajo NO es security definer, así que corre con el rol que escribe. Sin
-- este EXECUTE, cada alta o edición de vehículo en el CRM fallaría con
-- «permission denied for function» — sobre la base de producción.
GRANT EXECUTE ON FUNCTION "public"."web_partir_nombre_vehiculo"("text") TO "authenticated", "service_role";

-- ── 3. Backfill ─────────────────────────────────────────────────────────────
-- Solo donde está en NULL: correr esto dos veces no pisa una corrección manual.
--
-- Los dos triggers se apagan mientras dura el UPDATE, y no es una optimización:
--   · trg_log_vehicles escribe una fila en audit_logs POR VEHÍCULO, con
--     to_jsonb(old) Y to_jsonb(new) completos. Este UPDATE toca todas las filas
--     existentes, así que en producción dejaría la bitácora llena de
--     «vehicle_updated» falsos, cada uno con dos copias JSON de la fila.
--   · trg_vehicles_upd bumpea updated_at. Rellenar una columna derivada no es
--     una modificación del vehículo: sin apagarlo, todo el inventario aparece
--     como «modificado hoy» en cada pantalla ordenada por updated_at.
-- Mismo patrón que ya usan los seeds 04_crm.sql y 06_comercial.sql.
--
-- trg_vehicles_public_slug se deja CORRIENDO a propósito: es no-op cuando
-- public_slug ya tiene valor, así que no puede cambiar una URL pública viva.
ALTER TABLE "public"."vehicles" DISABLE TRIGGER "trg_log_vehicles";
ALTER TABLE "public"."vehicles" DISABLE TRIGGER "trg_vehicles_upd";

-- El self-join no es adorno: en un UPDATE, la tabla destino NO es visible
-- desde la lista FROM, así que `FROM LATERAL f(v.name)` falla con
-- «invalid reference to FROM-clause entry for table "v"» (SQLSTATE 42P10).
-- LATERAL necesita una fuente dentro del propio FROM: de ahí la segunda
-- referencia a vehicles, unida por id.
UPDATE "public"."vehicles" v
   SET "brand" = p."marca",
       "model" = p."modelo"
  FROM "public"."vehicles" src
       CROSS JOIN LATERAL "public"."web_partir_nombre_vehiculo"(src."name") p
 WHERE src."id" = v."id"
   AND v."brand" IS NULL
   AND v."name" IS NOT NULL;

ALTER TABLE "public"."vehicles" ENABLE TRIGGER "trg_vehicles_upd";
ALTER TABLE "public"."vehicles" ENABLE TRIGGER "trg_log_vehicles";

-- ── 4. Trigger para los que entren después ──────────────────────────────────
CREATE OR REPLACE FUNCTION "public"."vehicles_set_marca_modelo"()
RETURNS "trigger"
    LANGUAGE "plpgsql"
    SET "search_path" TO ''
    AS $$
declare p record;
begin
  -- Solo si nadie las escribió: una corrección a mano manda sobre la heurística.
  if new."brand" is null and new."name" is not null then
    select * into p from "public"."web_partir_nombre_vehiculo"(new."name");
    new."brand" := p."marca";
    if new."model" is null then new."model" := p."modelo"; end if;
  end if;
  return new;
end;
$$;

ALTER FUNCTION "public"."vehicles_set_marca_modelo"() OWNER TO "postgres";

DROP TRIGGER IF EXISTS "trg_vehicles_marca_modelo" ON "public"."vehicles";
CREATE TRIGGER "trg_vehicles_marca_modelo"
  BEFORE INSERT OR UPDATE OF "name" ON "public"."vehicles"
  FOR EACH ROW EXECUTE FUNCTION "public"."vehicles_set_marca_modelo"();

-- ── 5. Índices para los filtros del catálogo público ────────────────────────
CREATE INDEX IF NOT EXISTS "idx_vehicles_brand"        ON "public"."vehicles"        USING "btree" ("brand");
CREATE INDEX IF NOT EXISTS "idx_office_vehicles_brand" ON "public"."office_vehicles" USING "btree" ("brand");
CREATE INDEX IF NOT EXISTS "idx_catalog_vehicles_brand" ON "public"."catalog_vehicles" USING "btree" ("brand");

-- ── Verificación ────────────────────────────────────────────────────────────
-- select brand, count(*) from public.vehicles group by 1 order by 2 desc limit 20;
-- Si aparece una marca partida mal («Land» suelto, «Rover» como marca), agregala
-- al array v_dobles y volvé a correr el UPDATE del paso 3. Si aparece una sigla
-- title-cased («Bmw», «Byd»), va al array v_siglas — mismo procedimiento.
--
-- El seed local NO ejercita la heurística: sus nombres son «Marca Modelo», sin
-- año y sin marcas de dos palabras. Para probarla de verdad hay que correr la
-- función contra nombres reales de remate:
--   select * from public.web_partir_nombre_vehiculo('2018 LAND ROVER RANGE ROVER SPORT');
