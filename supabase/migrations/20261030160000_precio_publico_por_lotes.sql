-- Recalcular TODO el precio público por lotes (docs/DECISIONES.md, 2026-10-30; docs/precio-publico.md §5):
-- `recalculateAll{Usa,China,Office}PublicPrices` leía las filas vivas sin tope —PostgREST corta en
-- 1000 sin avisar— y escribía un UPDATE por fila. Con más de 1000 vehículos repreciaba sólo 1000 y
-- `recalcFailure` usaba `rows.length` como total, así que no lo notaba (medido con 50.000: 1000 de
-- 47.500, 2 %). Ahora la action lee páginas por id (keyset: `id > cursor ORDER BY id LIMIT 1000`),
-- el motor de TypeScript calcula como siempre y cada página se escribe entera con UNA llamada.
--
-- Qué deja esta migración:
--   1. public.apply_vehicle_public_prices(p_origin, p_rows jsonb) → integer: la versión por lote de
--      apply_vehicle_public_price (misma clave `vehicles.showcase.write`, mismas validaciones por fila,
--      mismas seis columnas, mismo `deleted_at is null`). Una sola sentencia UPDATE … FROM
--      jsonb_to_recordset: el lote entra entero o no entra (una fila inválida lo rechaza todo con
--      22023, sin escribir). Devuelve cuántas filas escribió; las que faltan son las que pasaron a la
--      papelera entre la lectura y la escritura (la restauración las recalcula, papelera §1.4).
--      No recalcula nada: confía en los números que recibe, como la de una fila.
--   2. Tres índices parciales (id) WHERE deleted_at IS NULL —vehicles, catalog_vehicles,
--      office_vehicles— que sostienen la página por id sin «Rows Removed by Filter»: la lectura por
--      la PK descartaba las filas de la papelera una por una.
--
-- Lo que NO cambia: la fórmula sigue en TypeScript (§5: una sola implementación); apply_vehicle_public_price
-- (una fila) sigue tal cual para guardar/publicar una ficha; el trigger de auditoría sigue escribiendo
-- una fila de audit_logs por vehículo repreciado (es lo que hacía el UPDATE por fila; está anotado).
--
-- Despliegue: la migración ANTES que el código. Código viejo contra esquema nuevo no usa la función
-- (sigue con sus 1000). Código nuevo contra esquema viejo: la action devuelve «USA: … el lote
-- siguiente no se pudo escribir (function … does not exist)» en la pantalla de /configuracion/sitio-web
-- y el interruptor vuelve a apagado; nada queda a medias porque el primer lote ya falla.
--
-- Rollback: DROP FUNCTION public.apply_vehicle_public_prices(text, jsonb); DROP INDEX
-- idx_vehicles_live_id, idx_catalog_vehicles_live_id, idx_office_vehicles_live_id.

BEGIN;

-- ── 1. La función ───────────────────────────────────────────────────────────────────────────
CREATE OR REPLACE FUNCTION public.apply_vehicle_public_prices(p_origin text, p_rows jsonb) RETURNS integer
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
declare
  v_n  integer;
  v_at timestamptz := now();
begin
  perform public.assert_authenticated();
  perform public.assert_not_blocked();

  if not public.has_permission('vehicles.showcase.write') then
    raise exception 'No tenés permiso para publicar vehículos en el sitio.'
      using errcode = '42501';
  end if;

  if "p_origin" is null or "p_origin" not in ('usa', 'china', 'office') then
    raise exception 'Origen inválido: %.', coalesce("p_origin", 'null')
      using errcode = '22023';
  end if;

  if "p_rows" is null or jsonb_typeof("p_rows") <> 'array' then
    raise exception 'El lote de precios públicos tiene que ser una lista.' using errcode = '22023';
  end if;
  if jsonb_array_length("p_rows") = 0 then
    return 0;
  end if;

  -- Las mismas reglas que apply_vehicle_public_price, fila por fila; una sola inválida rechaza el
  -- lote entero antes de escribir nada.
  if exists (
    select 1
      from jsonb_to_recordset("p_rows")
             as r(id uuid, "from" numeric, "to" numeric, version_id uuid, blue numeric, official numeric)
     where r.id is null
  ) then
    raise exception 'Cada fila del lote lleva el id del vehículo.' using errcode = '22023';
  end if;
  if exists (
    select 1
      from jsonb_to_recordset("p_rows")
             as r(id uuid, "from" numeric, "to" numeric, version_id uuid, blue numeric, official numeric)
     where (r."from" is null) <> (r."to" is null)
  ) then
    raise exception 'El precio público lleva el desde y el hasta, o ninguno.' using errcode = '22023';
  end if;
  if exists (
    select 1
      from jsonb_to_recordset("p_rows")
             as r(id uuid, "from" numeric, "to" numeric, version_id uuid, blue numeric, official numeric)
     where r."from" is not null and (r."from" < 0 or r."to" < r."from")
  ) then
    raise exception 'El rango del precio público es inválido.' using errcode = '22023';
  end if;
  if exists (
    select 1
      from jsonb_to_recordset("p_rows")
             as r(id uuid, "from" numeric, "to" numeric, version_id uuid, blue numeric, official numeric)
     where r."from" is not null
       and (r.blue is null or r.official is null or r.blue <= 0 or r.official <= 0)
  ) then
    raise exception 'Un precio público calculado lleva los dos tipos de cambio con que se calculó.' using errcode = '22023';
  end if;
  if exists (
    select 1
      from jsonb_to_recordset("p_rows") as r(id uuid)
     group by r.id having count(*) > 1
  ) then
    raise exception 'El lote repite un vehículo.' using errcode = '22023';
  end if;

  if "p_origin" = 'usa' then
    update "public"."vehicles" v set
      "public_price_from_usd" = r."from",
      "public_price_to_usd" = r."to",
      "public_price_version_id" = case when r."from" is not null then r.version_id end,
      "public_price_blue" = case when r."from" is not null then r.blue end,
      "public_price_official" = case when r."from" is not null then r.official end,
      "public_price_at" = case when r."from" is not null then v_at end
      from jsonb_to_recordset("p_rows")
             as r(id uuid, "from" numeric, "to" numeric, version_id uuid, blue numeric, official numeric)
     where v."id" = r.id and v."deleted_at" is null;
  elsif "p_origin" = 'china' then
    update "public"."catalog_vehicles" v set
      "public_price_from_usd" = r."from",
      "public_price_to_usd" = r."to",
      "public_price_version_id" = case when r."from" is not null then r.version_id end,
      "public_price_blue" = case when r."from" is not null then r.blue end,
      "public_price_official" = case when r."from" is not null then r.official end,
      "public_price_at" = case when r."from" is not null then v_at end
      from jsonb_to_recordset("p_rows")
             as r(id uuid, "from" numeric, "to" numeric, version_id uuid, blue numeric, official numeric)
     where v."id" = r.id and v."deleted_at" is null;
  else
    update "public"."office_vehicles" v set
      "public_price_from_usd" = r."from",
      "public_price_to_usd" = r."to",
      "public_price_version_id" = case when r."from" is not null then r.version_id end,
      "public_price_blue" = case when r."from" is not null then r.blue end,
      "public_price_official" = case when r."from" is not null then r.official end,
      "public_price_at" = case when r."from" is not null then v_at end
      from jsonb_to_recordset("p_rows")
             as r(id uuid, "from" numeric, "to" numeric, version_id uuid, blue numeric, official numeric)
     where v."id" = r.id and v."deleted_at" is null;
  end if;

  get diagnostics v_n = row_count;
  return v_n;
end;
$$;

ALTER FUNCTION public.apply_vehicle_public_prices(text, jsonb) OWNER TO postgres;

COMMENT ON FUNCTION public.apply_vehicle_public_prices(text, jsonb) IS 'Materializa de una vez el precio público YA CALCULADO por el motor de TypeScript (docs/precio-publico.md §5) para un lote de vehículos de un origen: p_origin usa (vehicles) | china (catalog_vehicles) | office (office_vehicles); p_rows es una lista de {id, from, to, version_id, blue, official}; from = to = null deja las seis columnas en NULL («sin precio»). Mismas reglas que apply_vehicle_public_price, aplicadas a cada fila ANTES de escribir: una inválida rechaza el lote entero (22023). Una sola sentencia: el lote entra entero o no entra. Devuelve cuántas filas escribió; una fila que pasó a la papelera entre la lectura y la escritura no se escribe y no cuenta (la restauración la recalcula). Gate: vehicles.showcase.write y cuenta no bloqueada. Lo llama el «recalcular todo» de cotizaciones/public-price-actions.ts, página por página.';

REVOKE ALL ON FUNCTION public.apply_vehicle_public_prices(text, jsonb) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.apply_vehicle_public_prices(text, jsonb) FROM anon;
GRANT ALL ON FUNCTION public.apply_vehicle_public_prices(text, jsonb) TO authenticated;
GRANT ALL ON FUNCTION public.apply_vehicle_public_prices(text, jsonb) TO service_role;

-- ── 2. Los índices de la página por id ──────────────────────────────────────────────────────
CREATE INDEX IF NOT EXISTS idx_vehicles_live_id
  ON public.vehicles USING btree (id)
  WHERE (deleted_at IS NULL);
COMMENT ON INDEX public.idx_vehicles_live_id IS 'Sostiene la página por id del «recalcular todo» del precio público (id > cursor ORDER BY id LIMIT n, vivos) sin descartar filas de la papelera una por una.';

CREATE INDEX IF NOT EXISTS idx_catalog_vehicles_live_id
  ON public.catalog_vehicles USING btree (id)
  WHERE (deleted_at IS NULL);
COMMENT ON INDEX public.idx_catalog_vehicles_live_id IS 'Ídem idx_vehicles_live_id, para China.';

CREATE INDEX IF NOT EXISTS idx_office_vehicles_live_id
  ON public.office_vehicles USING btree (id)
  WHERE (deleted_at IS NULL);
COMMENT ON INDEX public.idx_office_vehicles_live_id IS 'Ídem idx_vehicles_live_id, para Oficina.';

COMMIT;
