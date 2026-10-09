-- Cerrar la purga directa de la papelera (docs/papelera-vehiculos.md §6, §10; docs/DECISIONES.md,
-- 2026-10-09): `authenticated` ya no ejecuta `_trash_purge_one` ni los dos ayudantes internos de la
-- papelera. ES UNA MIGRACIÓN INDEPENDIENTE: se puede aplicar en producción SOLA, sin ninguna otra de la
-- serie «chapería, llegadas y vencimientos» (su único DO verifica que las tres funciones existan; no
-- depende de ninguna tabla ni función nueva de la serie).
--
-- El problema. `public._trash_purge_one(p_batch_id uuid, p_actor uuid)` es SECURITY DEFINER, NO comprueba
-- quién llama (`p_actor` es un parámetro) y tiene EXECUTE para `authenticated` —acl
-- {postgres=X, authenticated=X, service_role=X}—, aunque su COMMENT decía «Interna: sin GRANT». Cualquier
-- usuario autenticado, por /rest/v1/rpc/_trash_purge_one, podía purgar un lote de la papelera AL INSTANTE:
-- pasando un `p_actor` no nulo la función no respeta `purge_after` (se salta los 30 días), se salta el
-- «sólo el dueño» que sí aplica `trash_purge_batch` (§10) y deja en la auditoría (`vehicle_purged`) el
-- actor que el llamador quiera. Medido en la base local, dentro de un ROLLBACK: un `advisor` purgó un lote
-- de Oficina recién mandado por el admin. El EXECUTE le llegaba, con toda probabilidad, por los privilegios por defecto
-- del schema (la original, 20260918160000, sólo revocaba a PUBLIC) y el aplastado lo escribió como GRANT explícito.
--
-- Qué se cierra. Las únicas llamadas legítimas son `trash_purge_batch` (DEFINER, sólo el dueño) y
-- `trash_purge_due` (DEFINER, el job de pg_cron `papelera-purgar`, que corre como postgres): las dos corren
-- con los privilegios de postgres, no de `authenticated`. Por eso se revoca a PUBLIC, anon y authenticated
-- y el EXECUTE queda sólo para service_role (y el dueño de la función, postgres, que no lo necesita
-- concedido). Con la misma regla —un ayudante interno sin llamadores desde el cliente, que sólo invocan
-- funciones DEFINER de postgres, y que ninguna política RLS nombra— se cierran también:
--
--   * `_trash_preview(jsonb)`: el cálculo de la vista previa (§7). No comprueba permisos adentro: el gate
--     de rol vive en sus envoltorios `trash_preview` y `trash_bulk_candidates` y en `trash_vehicles`, todos
--     DEFINER de postgres. Llamada directa por un autenticado cualquiera (aun un asesor, aun el bloqueado)
--     devolvía, por el id de cualquier vehículo, si existe, si está en la papelera, sus ventas, pagos,
--     reservas, DUI y embarque, y las cotizaciones atribuidas con su `kind`, `status`, `lead_id` y si
--     tienen comprobante: justo lo que el envoltorio le niega al asesor.
--   * `_trash_traveling_quote_ids(jsonb)`: qué cotizaciones viajarían con unas raíces. Sin chequeo adentro;
--     por el id de un vehículo devolvía los ids de sus cotizaciones aunque fueran de otro asesor. La
--     llaman sólo `_trash_preview` y `trash_vehicles`.
--
-- Qué NO se cierra, y por qué (el veredicto de las otras dos está en docs/DECISIONES.md):
-- `_vehicle_parts_wait(uuid, uuid)` y `_vehicle_customs_fact(uuid, text)` las llaman funciones SECURITY
-- INVOKER (`logistics_chain_summary`, `logistics_inbox_facts`, `vehicle_customs_facts`,
-- `_vehicle_field_is_set`) que corren como `authenticated`: sin su EXECUTE esas lecturas darían 42501. Y las
-- dos ya traen el gate de `can_access_vehicle_logistics` adentro (la medición F26/F40 de verify:leaks):
-- llamarlas directo no filtra nada que el llamador no vea. `trash_purge_due(integer)` tampoco se toca acá
-- (sólo la llama el job; ver DECISIONES).
--
-- Qué NO cambia: ni los cuerpos, ni las firmas, ni SECURITY DEFINER, ni el search_path, ni el OWNER, ni la
-- volatilidad. Sólo el ACL de tres funciones y el COMMENT de `_trash_purge_one`, que ahora dice lo que es
-- verdad (los COMMENT de los dos ayudantes ya decían «sin GRANT a authenticated»: con esta migración es cierto). Sin tabla, política ni clave de permiso nuevas: rbac-smoke --check no cambia.
--
-- APLICARLA NO PURGA NADA. Un REVOKE no llama a ninguna función. `trash_purge_batch` (dueño) y el job
-- siguen llegando a `_trash_purge_one` porque son DEFINER de postgres.
--
-- VERIFICACIÓN DE SOLO LECTURA — correr en producción ANTES de aplicar a mano: las tres funciones existen y
-- `authenticated` todavía las ejecuta (true, true, true); `anon` no (false, false, false).
--
--   SELECT f.sig,
--          to_regprocedure(f.sig) IS NOT NULL                                  AS existe,
--          has_function_privilege('authenticated', f.sig, 'execute')           AS authenticated_ejecuta,
--          has_function_privilege('anon', f.sig, 'execute')                    AS anon_ejecuta,
--          has_function_privilege('service_role', f.sig, 'execute')            AS service_role_ejecuta,
--          (SELECT count(*) FROM public.trash_batches WHERE status = 'trashed') AS lotes_en_papelera
--     FROM (VALUES ('public._trash_purge_one(uuid,uuid)'),
--                  ('public._trash_preview(jsonb)'),
--                  ('public._trash_traveling_quote_ids(jsonb)')) AS f(sig);
--
-- Y DESPUÉS: authenticated_ejecuta = false y anon_ejecuta = false en las tres, service_role_ejecuta = true,
-- y lotes_en_papelera da lo mismo que antes. Las que NO se tocan siguen igual
-- (_vehicle_parts_wait y _vehicle_customs_fact: authenticated = true).
--
--   SELECT f.sig,
--          has_function_privilege('authenticated', f.sig, 'execute') AS authenticated_ejecuta,
--          has_function_privilege('anon', f.sig, 'execute')          AS anon_ejecuta,
--          has_function_privilege('service_role', f.sig, 'execute')  AS service_role_ejecuta
--     FROM (VALUES ('public._trash_purge_one(uuid,uuid)'),
--                  ('public._trash_preview(jsonb)'),
--                  ('public._trash_traveling_quote_ids(jsonb)'),
--                  ('public._vehicle_parts_wait(uuid,uuid)'),
--                  ('public._vehicle_customs_fact(uuid,text)')) AS f(sig);

BEGIN;

DO $$
BEGIN
  IF to_regprocedure('public._trash_purge_one(uuid,uuid)') IS NULL THEN
    RAISE EXCEPTION 'Falta public._trash_purge_one(uuid, uuid): esta migración sólo le cierra el EXECUTE.';
  END IF;
  IF to_regprocedure('public._trash_preview(jsonb)') IS NULL THEN
    RAISE EXCEPTION 'Falta public._trash_preview(jsonb): esta migración sólo le cierra el EXECUTE.';
  END IF;
  IF to_regprocedure('public._trash_traveling_quote_ids(jsonb)') IS NULL THEN
    RAISE EXCEPTION 'Falta public._trash_traveling_quote_ids(jsonb): esta migración sólo le cierra el EXECUTE.';
  END IF;
END
$$;

REVOKE ALL ON FUNCTION public._trash_purge_one(p_batch_id uuid, p_actor uuid) FROM PUBLIC;
REVOKE ALL ON FUNCTION public._trash_purge_one(p_batch_id uuid, p_actor uuid) FROM anon;
REVOKE ALL ON FUNCTION public._trash_purge_one(p_batch_id uuid, p_actor uuid) FROM authenticated;
GRANT ALL ON FUNCTION public._trash_purge_one(p_batch_id uuid, p_actor uuid) TO service_role;

REVOKE ALL ON FUNCTION public._trash_preview(p_roots jsonb) FROM PUBLIC;
REVOKE ALL ON FUNCTION public._trash_preview(p_roots jsonb) FROM anon;
REVOKE ALL ON FUNCTION public._trash_preview(p_roots jsonb) FROM authenticated;
GRANT ALL ON FUNCTION public._trash_preview(p_roots jsonb) TO service_role;

REVOKE ALL ON FUNCTION public._trash_traveling_quote_ids(p_roots jsonb) FROM PUBLIC;
REVOKE ALL ON FUNCTION public._trash_traveling_quote_ids(p_roots jsonb) FROM anon;
REVOKE ALL ON FUNCTION public._trash_traveling_quote_ids(p_roots jsonb) FROM authenticated;
GRANT ALL ON FUNCTION public._trash_traveling_quote_ids(p_roots jsonb) TO service_role;

COMMENT ON FUNCTION public._trash_purge_one(p_batch_id uuid, p_actor uuid) IS 'Purga UN lote en el orden del docs/papelera-vehiculos.md §6.2: toma el lote con `for update skip locked`, verifica los invariantes del §6.4, encola en storage_gc_queue todo objeto que referencian sus filas, escribe la auditoría (vehicle_purged, una por raíz) y recién entonces borra — cotizaciones PRIMERO (quotes.vehicle_id es NO ACTION y el SET NULL de las otras dos anclas reventaría el CHECK de final). Los conteos de la auditoría de un vehículo USA incluyen, desde 20261008210000, notes (todas las notas del bloc, también las borradas) y bodywork (la chapería, 0 o 1). p_actor NULL = el job, y entonces respeta purge_after; no nulo = el dueño vaciando antes de tiempo (§10). No borra ningún objeto de storage: eso es la fase B (trash-storage-gc). Interna: NO comprueba quién llama (p_actor es un parámetro), así que sólo la ejecuta service_role —authenticated y anon no, desde 20261008220000—; se llega por trash_purge_due (job) o trash_purge_batch (dueño), las dos SECURITY DEFINER de postgres.';

COMMIT;
