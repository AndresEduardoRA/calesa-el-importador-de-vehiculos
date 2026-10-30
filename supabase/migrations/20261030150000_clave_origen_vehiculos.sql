-- Clave de origen normalizada de los vehículos USA (docs/DECISIONES.md, 2026-10-30): «este vehículo
-- ya está en la base» se decide por igualdad exacta sobre una columna con índice, no por un
-- ILIKE '%host%' sobre source_url que leía la tabla entera y que PostgREST cortaba en 1000 filas
-- (medido con 50.000 vehículos: Seq Scan, 1000 filas, 267 KB y 3 % de los existentes encontrados).
--
-- Qué deja esta migración:
--   1. public.vehicle_source_key(text): `copart:<lote>` o `iaai:<itemID>` a partir de una URL, o NULL
--      si no identifica un listado. IMMUTABLE. La misma regex que src/features/vehiculos/lib/
--      source-key.ts; source-key.sql-parity.test.ts compara las dos sobre source-key.cases.ts.
--      Tolera http/https o sin esquema, www y subdominios, puerto, mayúsculas, query, hash, el slug de
--      Copart, la barra final y el sufijo ~US de IAAI. Ids de 6 a 9 dígitos (el rango de
--      normalizeCopartInput).
--   2. vehicles.source_key (text, NULL): derivada SÓLO de source_url, no de platform (que puede ser
--      NULL a propósito). Sin GRANT: la API no la escribe; la escribe el trigger.
--   3. Relleno de las filas que ya existen, por lotes de 5.000 por id y sin repetir trabajo: se puede
--      volver a correr. Los lotes comparten la transacción de la migración (migration-atomicity),
--      así que ordenan el trabajo y el aviso de progreso, no acortan el bloqueo. Con los triggers de
--      usuario apagados (precedente 20260921100000): sin ellos el relleno escribiría una fila de
--      audit_logs por vehículo con la fila entera, movería updated_at (y con él
--      web.vehiculos_usa.actualizado_en) y dispararía el webhook de revalidación del sitio.
--   4. Trigger BEFORE INSERT OR UPDATE OF source_url que la mantiene: el código que todavía no la
--      conoce (la ventana entre aplicar esto y desplegar) igual deja las filas con clave.
--   5. idx_vehicles_source_key: parcial (vivos con clave) y NO único. Hoy puede haber dos filas vivas
--      del mismo listado (un itemID de IAAI sembrado a mano por el alta manual + la fila scrapeada),
--      y un CREATE UNIQUE INDEX con un solo par aborta la migración entera. Además un único cambiaría
--      la restauración de la papelera (trash_restore no maneja unique_violation y su vista previa
--      sólo mira (platform, lot)). Pasa a único en una migración posterior, cuando el reporte de
--      abajo y scripts/auditoria-vehiculos-origen.sql den 0 grupos.
--   6. Un reporte por RAISE NOTICE: cuántas filas quedaron con clave, cuántas sin URL, cuántas con URL
--      que no se reconoce (quedan en NULL) y cuántos listados están repetidos. NO fusiona ni borra
--      nada: decidir qué fila es la buena es de una persona.
--
-- No toca platform: una fila con URL reconocible y platform NULL sigue así (el comentario de la
-- columna dice que NULL es deliberado). No redefine ninguna función existente.
--
-- ── ANTES DE APLICAR EN PRODUCCIÓN ─────────────────────────────────────────────────────────────
-- Correr scripts/auditoria-vehiculos-origen.sql en el SQL Editor (sólo SELECT). Dice cuántas filas
-- IAAI tienen lot = itemID y cuántos listados están repetidos. No bloquea esta migración (el índice
-- no es único); sirve para saber cuánto hay que limpiar a mano después. ADD COLUMN y el relleno
-- toman ACCESS EXCLUSIVE sobre vehicles hasta el COMMIT: hacerlo en un momento tranquilo.
--
-- Despliegue: la migración ANTES que el código. Código viejo contra esquema nuevo no se entera de la
-- columna. Código nuevo contra esquema viejo falla el lookup con «column source_key does not
-- exist», que el panel muestra como «no se pudo comprobar» con «Comprobar de nuevo» y «Crear
-- manualmente»: no ofrece importar, así que no gasta scrapes ni crea duplicados por su cuenta.
--
-- Rollback: DROP TRIGGER trg_vehicles_source_key; DROP FUNCTION vehicles_set_source_key();
-- DROP INDEX idx_vehicles_source_key; ALTER TABLE vehicles DROP COLUMN source_key;
-- DROP FUNCTION vehicle_source_key(text). No se pierde ningún dato propio.

BEGIN;

-- ── 1. La función ───────────────────────────────────────────────────────────────────────────
CREATE OR REPLACE FUNCTION public.vehicle_source_key(p_url text) RETURNS text
    LANGUAGE sql IMMUTABLE PARALLEL SAFE
    SET search_path TO ''
    AS $$
  select case
           when c.m is not null then 'copart:' || c.m[1]
           when i.m is not null then 'iaai:' || i.m[1]
         end
    from (select btrim(p_url, E' \t\r\n') as u) s,
         lateral (select regexp_match(
           s.u,
           '^(?:https?://)?(?:[a-z0-9-]+\.)*copart\.com(?::[0-9]+)?/lot/([0-9]{6,9})(?:[/?#~]|$)',
           'i') as m) c,
         lateral (select regexp_match(
           s.u,
           '^(?:https?://)?(?:[a-z0-9-]+\.)*iaai\.com(?::[0-9]+)?/vehicledetail/([0-9]{6,9})(?:[/?#~]|$)',
           'i') as m) i
$$;

ALTER FUNCTION public.vehicle_source_key(text) OWNER TO postgres;

COMMENT ON FUNCTION public.vehicle_source_key(text) IS 'Clave de origen de un listado de subasta: copart:<lote> o iaai:<itemID>, sacada de una URL; NULL si la URL no identifica un listado. La misma regex que source-key.ts (src/features/vehiculos/lib), fijada por source-key.sql-parity.test.ts. Para IAAI el id es el itemID de /VehicleDetail/<id>, NO el lot_number (Stock #) que se guarda en vehicles.lot.';

REVOKE ALL ON FUNCTION public.vehicle_source_key(text) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.vehicle_source_key(text) FROM anon;
GRANT ALL ON FUNCTION public.vehicle_source_key(text) TO authenticated;
GRANT ALL ON FUNCTION public.vehicle_source_key(text) TO service_role;

-- ── 2. La columna ───────────────────────────────────────────────────────────────────────────
ALTER TABLE public.vehicles ADD COLUMN IF NOT EXISTS source_key text;

COMMENT ON COLUMN public.vehicles.source_key IS 'Clave de origen normalizada (copart:<lote> | iaai:<itemID>), derivada de source_url por el trigger trg_vehicles_source_key con vehicle_source_key(). NULL si no hay URL o no es de un listado reconocible. Indexada (idx_vehicles_source_key, parcial, NO único: puede haber dos filas vivas del mismo listado). Sin GRANT: la API no la escribe. No es lo mismo que lot: en IAAI lot es el lot_number y la clave lleva el itemID.';

-- ── 3. Relleno de lo que ya existe ──────────────────────────────────────────────────────────
ALTER TABLE public.vehicles DISABLE TRIGGER USER;

DO $$
DECLARE
  v_batch   constant int := 5000;
  v_last    uuid := '00000000-0000-0000-0000-000000000000';
  v_ids     uuid[];
  v_n       bigint;
  v_scanned bigint := 0;
  v_changed bigint := 0;
BEGIN
  LOOP
    SELECT array_agg(b.id ORDER BY b.id) INTO v_ids
      FROM (SELECT id FROM public.vehicles WHERE id > v_last ORDER BY id LIMIT v_batch) b;
    EXIT WHEN v_ids IS NULL;

    UPDATE public.vehicles v
       SET source_key = public.vehicle_source_key(v.source_url)
     WHERE v.id = ANY (v_ids)
       AND v.source_key IS DISTINCT FROM public.vehicle_source_key(v.source_url);
    GET DIAGNOSTICS v_n = ROW_COUNT;

    v_changed := v_changed + v_n;
    v_scanned := v_scanned + cardinality(v_ids);
    v_last := v_ids[cardinality(v_ids)];
    RAISE NOTICE 'clave de origen: % filas revisadas, % con clave nueva', v_scanned, v_changed;
  END LOOP;
END
$$;

ALTER TABLE public.vehicles ENABLE TRIGGER USER;

-- ── 4. El trigger que la mantiene ───────────────────────────────────────────────────────────
CREATE OR REPLACE FUNCTION public.vehicles_set_source_key() RETURNS trigger
    LANGUAGE plpgsql
    SET search_path TO ''
    AS $$
begin
  new.source_key := public.vehicle_source_key(new.source_url);
  return new;
end;
$$;

ALTER FUNCTION public.vehicles_set_source_key() OWNER TO postgres;

REVOKE ALL ON FUNCTION public.vehicles_set_source_key() FROM PUBLIC;
GRANT ALL ON FUNCTION public.vehicles_set_source_key() TO service_role;

DROP TRIGGER IF EXISTS trg_vehicles_source_key ON public.vehicles;
CREATE TRIGGER trg_vehicles_source_key
  BEFORE INSERT OR UPDATE OF source_url ON public.vehicles
  FOR EACH ROW EXECUTE FUNCTION public.vehicles_set_source_key();

-- ── 5. El índice ────────────────────────────────────────────────────────────────────────────
CREATE INDEX IF NOT EXISTS idx_vehicles_source_key
  ON public.vehicles USING btree (source_key)
  WHERE (deleted_at IS NULL AND source_key IS NOT NULL);

COMMENT ON INDEX public.idx_vehicles_source_key IS 'Sostiene el lookup «¿ya está este listado?» por igualdad sobre source_key (vivos con clave). No es único a propósito: ver la cabecera de 20261030150000.';

-- Una columna recién llenada no tiene estadísticas: hasta que llegue el autoanalyze el planificador
-- estima la misma cantidad de filas para cualquier clave y puede preferir leer la tabla entera
-- (medido con 50.000 filas: Seq Scan justo después del relleno). Se calculan acá.
ANALYZE public.vehicles (source_key);

-- ── 6. Reporte (no cambia nada) ─────────────────────────────────────────────────────────────
DO $$
DECLARE
  r record;
  g record;
BEGIN
  SELECT count(*) AS total,
         count(*) FILTER (WHERE deleted_at IS NULL) AS vivas,
         count(*) FILTER (WHERE source_key LIKE 'copart:%') AS copart,
         count(*) FILTER (WHERE source_key LIKE 'iaai:%') AS iaai,
         count(*) FILTER (WHERE source_url IS NULL) AS sin_url,
         count(*) FILTER (WHERE source_url IS NOT NULL AND source_key IS NULL) AS url_sin_clave,
         count(*) FILTER (WHERE source_key LIKE 'iaai:%' AND lot = split_part(source_key, ':', 2)) AS iaai_lot_es_itemid,
         count(*) FILTER (WHERE source_key IS NOT NULL AND platform IS NULL) AS clave_sin_plataforma
    INTO r
    FROM public.vehicles;

  SELECT count(*) AS grupos,
         coalesce(sum(n), 0) AS filas,
         count(*) FILTER (WHERE key LIKE 'iaai:%' AND con_itemid > 0 AND con_itemid < n) AS patron_itemid_y_scrape
    INTO g
    FROM (
      SELECT source_key AS key,
             count(*) AS n,
             count(*) FILTER (WHERE lot = split_part(source_key, ':', 2)) AS con_itemid
        FROM public.vehicles
       WHERE deleted_at IS NULL AND source_key IS NOT NULL
       GROUP BY source_key
      HAVING count(*) > 1
    ) d;

  RAISE NOTICE 'clave de origen — % vehículos (% vivos): % con clave de Copart, % con clave de IAAI',
    r.total, r.vivas, r.copart, r.iaai;
  RAISE NOTICE 'clave de origen — % sin source_url y % con una URL que no identifica un listado: quedan en NULL',
    r.sin_url, r.url_sin_clave;
  RAISE NOTICE 'clave de origen — % filas IAAI con lot = itemID de su URL; % con clave y platform NULL',
    r.iaai_lot_es_itemid, r.clave_sin_plataforma;
  RAISE NOTICE 'clave de origen — % listados repetidos entre las filas vivas (% filas), % de ellos con el patrón «itemID sembrado + scrapeada». No se fusionó ni se borró nada.',
    g.grupos, g.filas, g.patron_itemid_y_scrape;
END
$$;

COMMIT;
