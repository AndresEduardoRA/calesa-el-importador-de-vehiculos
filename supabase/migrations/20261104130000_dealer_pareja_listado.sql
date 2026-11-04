-- El listado de /cotizaciones con la pareja dealer 20/40 Tn (docs/dealer-pareja.md §6.1, §6.5 y el cierre de §1.1, parte P2).
--
-- Qué cambia:
--   · quotes_list_order_idx: el índice que sostiene el orden del listado
--       created_at desc, dealer_pair_id desc nulls last, dealer_container, id desc      (donde deleted_at is null)
--     que es EL orden de `/cotizaciones` (con su desempate por id, que vale para los cuatro orígenes), del paso 2 del colapsado
--     por vehículo y del historial de un lead. Hoy `quotes` no tiene ningún índice sobre `created_at`: cada página del listado
--     lee y ordena la tabla entera (medido, docs/DECISIONES.md 2026-11-04). Es parcial con `deleted_at is null` porque la
--     consulta lo lleva explícito (además de la política RESTRICTIVE de la papelera) para que el planificador lo implique sin
--     depender de cómo se inyecta la política. Va en el mismo sentido que el ORDER BY, si no el planificador agrega un
--     Incremental Sort.
--   · quotes_check_dealer_pair(): se le revoca EXECUTE a `authenticated`. Es la función de trigger de la pareja (20261104120000) y
--     no es una RPC: un trigger no necesita que quien dispara la fila tenga EXECUTE sobre su función (se comprueba al CREAR el
--     trigger, no al dispararlo), así que el chequeo diferido al commit sigue corriendo igual. Queda como el resto de la sección
--     `internal_rpc` de rbac-smoke: sin superficie en el API.
--
-- Qué NO cambia: datos, políticas, GRANT de tabla, ninguna otra función.
--
-- Despliegue: ANTES del código (el listado ordena por `dealer_pair_id`, que llega con 20261104120000). El CREATE INDEX no es
-- CONCURRENTLY (no puede ir dentro de un BEGIN … COMMIT): toma un bloqueo de escritura sobre `quotes` mientras se construye, que con
-- las cotizaciones de hoy son milisegundos. Código viejo contra la base nueva: no usa el índice ni la función.
-- Rollback: DROP INDEX public.quotes_list_order_idx; GRANT EXECUTE ON FUNCTION public.quotes_check_dealer_pair() TO authenticated.

BEGIN;

CREATE INDEX quotes_list_order_idx ON public.quotes
  (created_at DESC, dealer_pair_id DESC NULLS LAST, dealer_container, id DESC)
  WHERE deleted_at IS NULL;

COMMENT ON INDEX public.quotes_list_order_idx IS
  'El orden de /cotizaciones: created_at desc, dealer_pair_id desc nulls last, dealer_container, id desc, sólo las vivas. La pareja dealer queda contigua (la de 20 primero) y id desempata todos los orígenes. docs/dealer-pareja.md §6.1, §6.5.';

REVOKE ALL ON FUNCTION public.quotes_check_dealer_pair() FROM authenticated;

COMMIT;
