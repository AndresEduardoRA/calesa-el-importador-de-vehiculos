-- conteos.sql — filas de cada tabla de `public`, una por línea: tabla|filas.
-- SOLO LECTURA. Parte del ensayo de docs/despliegue-repuestos.md §2A: se corre
-- antes y después de aplicar las migraciones sobre el volcado restaurado, y se
-- comparan para ver que ninguna tabla que ya existía perdió ni ganó filas
-- (salvo las que la tanda toca a propósito).
--
--   docker exec -i supabase_db_ip-ensayo psql -U postgres -At -F'|' \
--     < scripts/ensayo-despliegue/conteos.sql > conteos-antes.txt
select table_name,
       (xpath('/row/c/text()', query_to_xml(format('select count(*) as c from public.%I', table_name), false, true, '')))[1]::text::int as filas
  from information_schema.tables
 where table_schema = 'public' and table_type = 'BASE TABLE'
 order by table_name;
