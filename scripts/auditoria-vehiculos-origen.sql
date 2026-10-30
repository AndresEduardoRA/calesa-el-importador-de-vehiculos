-- =============================================================================
-- AUDITORÍA DE SOLO LECTURA: ¿cuántos vehículos USA están repetidos y cuántos IAAI
-- guardan el itemID de la URL en `lot`? docs/DECISIONES.md, 2026-10-30 («clave de
-- origen»); migración 20261030150000_clave_origen_vehiculos.sql.
--
-- QUÉ ES
--   Dos sentencias SELECT (bloque 1 = resumen, bloque 2 = detalle). Nada de
--   INSERT/UPDATE/DELETE ni de DDL: no hace falta transacción ni ROLLBACK. NO usa
--   la columna ni la función de la migración (calcula la clave en línea con la misma
--   regex), así que sirve ANTES de aplicarla —es su pre-vuelo— y DESPUÉS, tal cual,
--   para comprobar que el relleno dio lo mismo y para seguir los duplicados.
--
-- POR QUÉ HACE FALTA
--   En IAAI `vehicles.lot` guarda el `lot_number` (Stock #) que devuelve apibara,
--   pero la URL del listado trae otro número, el itemID (/VehicleDetail/<itemID>~US),
--   y el alta manual viejo sembraba `lot` con ese itemID. Resultado: un mismo listado
--   puede estar dos veces (la fila manual con lot = itemID y la scrapeada con
--   lot = lot_number), y las filas con `platform` NULL no las protege el índice único
--   (platform, lot). Cuántas hay en producción no se sabe: esto lo dice.
--
-- QUÉ SE DECIDE CON EL RESULTADO
--   · «listados repetidos» > 0: hay duplicados que alguien tiene que mirar a mano
--     (bloque 2 los lista con ids, lotes, plataformas y fechas). La migración NO los
--     fusiona ni los borra, y no falla por ellos: el índice nuevo no es único.
--   · Cuando el bloque 1 dé 0 listados repetidos (y se haya comprobado que el alta
--     ya no los genera) se puede evaluar volver único el índice.
--   · «filas con el host de Copart/IAAI» por encima de 1000: la búsqueda vieja
--     (ILIKE '%host%', que PostgREST corta en 1000 filas) ya estaba perdiendo
--     vehículos que sí existían.
--   · «URL que no identifica un listado»: son las filas que quedarán SIN clave
--     (source_key NULL). Ver cuántas son «de Copart/IAAI con una forma rara»
--     (p. ej. ?lot=) y cuántas son de otro host.
--
-- CÓMO CORRERLO
--   Pegar en el SQL Editor de producción, UN bloque por vez (el editor muestra el
--   resultado de la última sentencia). Si ese día `vehicles` tiene decenas de miles
--   de filas, igual es un solo recorrido por bloque. NO se corre desde acá contra
--   producción.
--
-- LAS DOS REGEX SON LAS DE public.vehicle_source_key (y de source-key.ts):
--   si algún día cambian, cambian las tres.
-- =============================================================================

-- ── BLOQUE 1: resumen ───────────────────────────────────────────────────────
with v as (
  select v.id, v.lot, v.platform, v.source_url, v.deleted_at,
         case when c.m is not null then 'copart:' || c.m[1]
              when i.m is not null then 'iaai:' || i.m[1]
         end as clave
    from public.vehicles v,
         lateral (select regexp_match(
           btrim(v.source_url, E' \t\r\n'),
           '^(?:https?://)?(?:[a-z0-9-]+\.)*copart\.com(?::[0-9]+)?/lot/([0-9]{6,9})(?:[/?#~]|$)',
           'i') as m) c,
         lateral (select regexp_match(
           btrim(v.source_url, E' \t\r\n'),
           '^(?:https?://)?(?:[a-z0-9-]+\.)*iaai\.com(?::[0-9]+)?/vehicledetail/([0-9]{6,9})(?:[/?#~]|$)',
           'i') as m) i
),
t as (
  select
    count(*) filter (where deleted_at is null) as vivos,
    count(*) filter (where deleted_at is not null) as papelera,
    count(*) filter (where deleted_at is null and source_url is not null) as vivos_con_url,
    count(*) filter (where deleted_at is null and source_url is null) as vivos_sin_url,
    count(*) filter (where deleted_at is null and clave like 'copart:%') as vivos_clave_copart,
    count(*) filter (where deleted_at is null and clave like 'iaai:%') as vivos_clave_iaai,
    count(*) filter (where deleted_at is null and source_url is not null and clave is null) as vivos_url_sin_clave,
    count(*) filter (where deleted_at is null and source_url is not null and clave is null
                       and source_url ~* '(copart|iaai)\.com') as vivos_url_sin_clave_de_las_dos,
    count(*) filter (where deleted_at is null and source_url is not null and clave is null
                       and source_url !~* '(copart|iaai)\.com') as vivos_url_sin_clave_otro_host,
    count(*) filter (where deleted_at is null and clave like 'iaai:%' and lot = split_part(clave, ':', 2)) as iaai_lot_es_itemid,
    count(*) filter (where deleted_at is null and clave like 'iaai:%' and lot <> split_part(clave, ':', 2)) as iaai_lot_distinto,
    count(*) filter (where deleted_at is null and clave like 'iaai:%' and platform is null) as iaai_sin_plataforma,
    count(*) filter (where deleted_at is null and clave like 'copart:%' and lot <> split_part(clave, ':', 2)) as copart_lot_distinto,
    count(*) filter (where deleted_at is null and clave like 'copart:%' and platform is null) as copart_sin_plataforma,
    count(*) filter (where deleted_at is null and clave is not null
                       and platform is not null and platform::text <> split_part(clave, ':', 1)) as plataforma_contradice_la_url,
    count(*) filter (where deleted_at is null and source_url ilike '%copart.com%') as filas_host_copart,
    count(*) filter (where deleted_at is null and source_url ilike '%iaai.com%') as filas_host_iaai
  from v
),
grupos as (
  select clave, count(*) as n,
         count(*) filter (where lot = split_part(clave, ':', 2)) as con_itemid,
         count(*) filter (where platform is null) as sin_plataforma
    from v
   where deleted_at is null and clave is not null
   group by clave
  having count(*) > 1
),
g as (
  select count(*) as grupos,
         coalesce(sum(n), 0) as filas,
         count(*) filter (where clave like 'iaai:%' and con_itemid > 0 and con_itemid < n) as patron_itemid_y_scrape,
         count(*) filter (where sin_plataforma > 0) as con_plataforma_nula,
         coalesce(max(n), 0) as el_mayor
    from grupos
),
lotes as (
  select count(*) as lotes_con_plataforma_nula_y_otra_fila
    from (
      select lot
        from public.vehicles
       where deleted_at is null
       group by lot
      having count(*) > 1 and count(*) filter (where platform is null) > 0
    ) l
)
select m.seccion, m.metrica, m.filas
  from t, g, lotes,
       lateral (values
         (1,  'A. volumen',     'vehículos vivos', t.vivos),
         (2,  'A. volumen',     'vehículos en la papelera', t.papelera),
         (3,  'A. volumen',     'vivos con source_url', t.vivos_con_url),
         (4,  'A. volumen',     'vivos sin source_url (quedan sin clave)', t.vivos_sin_url),
         (5,  'B. clave',       'vivos con clave de Copart', t.vivos_clave_copart),
         (6,  'B. clave',       'vivos con clave de IAAI', t.vivos_clave_iaai),
         (7,  'B. clave',       'vivos con URL que NO identifica un listado (quedan sin clave)', t.vivos_url_sin_clave),
         (8,  'B. clave',       '  … de ellas, URL de copart.com/iaai.com con otra forma (p. ej. ?lot=, búsquedas)', t.vivos_url_sin_clave_de_las_dos),
         (9,  'B. clave',       '  … de ellas, de otro host', t.vivos_url_sin_clave_otro_host),
         (10, 'C. IAAI',        'IAAI con lot = itemID de su URL (patrón del alta manual vieja)', t.iaai_lot_es_itemid),
         (11, 'C. IAAI',        'IAAI con lot distinto del itemID (lot_number de apibara)', t.iaai_lot_distinto),
         (12, 'C. IAAI',        'IAAI con platform NULL (el índice (platform, lot) no las protege)', t.iaai_sin_plataforma),
         (13, 'D. Copart',      'Copart con lot distinto del lote de su URL (anómalo)', t.copart_lot_distinto),
         (14, 'D. Copart',      'Copart con platform NULL', t.copart_sin_plataforma),
         (15, 'D. Copart',      'filas cuya platform contradice la URL (anómalo)', t.plataforma_contradice_la_url),
         (16, 'E. repetidos',   'listados repetidos entre las filas vivas (grupos)', g.grupos),
         (17, 'E. repetidos',   '  … filas implicadas', g.filas),
         (18, 'E. repetidos',   '  … grupos IAAI «itemID sembrado + scrapeada»', g.patron_itemid_y_scrape),
         (19, 'E. repetidos',   '  … grupos con alguna fila de platform NULL', g.con_plataforma_nula),
         (20, 'E. repetidos',   '  … el grupo más grande (filas)', g.el_mayor),
         (21, 'E. repetidos',   'lotes con 2+ filas vivas y alguna de platform NULL (pueden ser el mismo vehículo o lotes de las dos subastas)', lotes.lotes_con_plataforma_nula_y_otra_fila),
         (22, 'F. techo 1000',  'filas vivas con copart.com en source_url (lo que traía la búsqueda vieja)', t.filas_host_copart),
         (23, 'F. techo 1000',  'filas vivas con iaai.com en source_url', t.filas_host_iaai),
         (24, 'F. techo 1000',  '¿alguno supera las 1000 filas que corta PostgREST?', (t.filas_host_copart > 1000 or t.filas_host_iaai > 1000)::int)
       ) as m(orden, seccion, metrica, filas)
 order by m.orden;

-- ── BLOQUE 2: detalle de los listados repetidos (los 200 con más filas) ──────
-- Para decidir a mano cuál es la fila buena. Las filas van de la más antigua a la
-- más nueva; `lots` y `plataformas` van en el mismo orden que `ids`.
with v as (
  select v.id, v.lot, v.platform, v.created_by, v.created_at,
         case when c.m is not null then 'copart:' || c.m[1]
              when i.m is not null then 'iaai:' || i.m[1]
         end as clave
    from public.vehicles v,
         lateral (select regexp_match(
           btrim(v.source_url, E' \t\r\n'),
           '^(?:https?://)?(?:[a-z0-9-]+\.)*copart\.com(?::[0-9]+)?/lot/([0-9]{6,9})(?:[/?#~]|$)',
           'i') as m) c,
         lateral (select regexp_match(
           btrim(v.source_url, E' \t\r\n'),
           '^(?:https?://)?(?:[a-z0-9-]+\.)*iaai\.com(?::[0-9]+)?/vehicledetail/([0-9]{6,9})(?:[/?#~]|$)',
           'i') as m) i
   where v.deleted_at is null
)
select clave,
       count(*) as filas,
       array_agg(id order by created_at, id) as ids,
       array_agg(lot order by created_at, id) as lots,
       array_agg(coalesce(platform::text, 'NULL') order by created_at, id) as plataformas,
       array_agg(created_at::date order by created_at, id) as creadas,
       array_agg(created_by order by created_at, id) as creadores
  from v
 where clave is not null
 group by clave
having count(*) > 1
 order by count(*) desc, clave
 limit 200;
