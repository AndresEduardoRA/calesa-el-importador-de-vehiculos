-- =============================================================================
-- 20260915140000 — `reorder_vehicle_states`: reordenar fases en una transacción
-- -----------------------------------------------------------------------------
-- Hoy `sort_order` se escribe por `update_vehicle_state`, que edita UNA fila,
-- audita UNA fila y valida `p_expected_updated_at` contra el `updated_at` de
-- ESA fila. Arrastrar una fase entre 24 mueve muchas a la vez: hacerlo con esa
-- RPC son N llamadas, N transacciones, N filas de auditoría y N ventanas donde
-- otro puede escribir en el medio. Esta función existe para que el arrastre sea
-- un solo acto: una llamada, una transacción, una fila de auditoría.
--
-- No reemplaza a `update_vehicle_state`: el campo numérico «Orden» del
-- inspector y del alta lo siguen usando, y es el único camino para desempatar
-- dos fases que comparten número (ver TIES, abajo).
--
-- ── QUÉ HACE: PERMUTA LOS HUECOS QUE LOS IDS YA OCUPAN ───────────────────────
-- No renumera a 0,1,2… ni reparte huecos nuevos de 10 en 10. Toma los
-- `sort_order` que ESE conjunto de ids ya ocupa, los ordena, y se los reparte a
-- los mismos ids en el orden pedido. Tres razones, y la primera es de datos
-- reales, no de estética:
--
--   1. LA PANTALLA NO ARRASTRA UNA LISTA, ARRASTRA UN GRUPO DE TRES.
--      `buildFlowModel()` parte los 24 estados en cadena (`is_active ∧
--      ¬is_final`), salidas (`is_active ∧ is_final`) y jubilados (`¬is_active`)
--      — pero los tres comparten UNA sola secuencia de `sort_order`, y están
--      entrelazados: «Subasta perdida» (salida) vive en 35, entre las fases 34
--      y 36 de la cadena; los jubilados están en 40, 50 y 60, en medio de la
--      cadena; «Cancelado» está en 999, que es un centinela de «siempre al
--      final». Renumerar a 0..N-1 el grupo arrastrado empujaría a TODO lo que
--      no se arrastró fuera de su lugar relativo, en silencio, y borraría el
--      significado del 999.
--   2. `is_logistics_phase` es una banda CONTIGUA (30..85) dentro de esa misma
--      secuencia: es lo que `/logistica` usa como "la cadena". Renumerar un
--      subconjunto la parte.
--   3. Una permutación no puede crear un empate que no existiera ya —es el
--      mismo argumento que hace seguro al swap de `swap_document_type_sort_order`,
--      extendido de 2 filas a N.
--
-- VERIFICADO, NO SUPUESTO: `sort_order` NO tiene índice único (el catálogo sólo
-- trae `vehicle_states_pkey` y `vehicle_states_name_key`). Por eso no hace
-- falta el baile de dos pasadas con offset negativo que necesitaría una tabla
-- con UNIQUE sobre la columna de orden. Y como esto permuta un multiconjunto,
-- tampoco lo necesitaría: ningún valor nuevo entra en juego.
--
-- TIES: si dos de las fases arrastradas YA comparten número, la permutación les
-- devuelve el mismo par de números y su orden relativo sigue sin definirse.
-- Es deliberado: repartirles números distintos obligaría a inventar un valor
-- intermedio que puede estar ocupado por una fase que NADIE arrastró, y ahí sí
-- se crearía un empate nuevo. El empate se denuncia en la franja «Revisar»
-- (`flow-model.ts`, check `orden-duplicado`) y se arregla con el campo numérico
-- «Orden» del inspector — que por esto no es un resto del pasado sino la
-- salida de emergencia del arrastre.
--
-- ── LISTA INCOMPLETA: ES EL CASO NORMAL, NO UN ERROR ─────────────────────────
-- Exigir los 24 ids rompería la propia pantalla, que arrastra dentro de un
-- grupo. El contrato es «permutá exactamente estos ids entre sus propios
-- huecos», que está bien definido para cualquier subconjunto y no toca ninguna
-- fila de afuera. Por lo mismo, mezclar ids de dos grupos no corrompe nada
-- (sigue siendo una permutación) y no se chequea: no hay ninguna columna que
-- particione las fases en «flujos», así que un chequeo de ese tipo sería
-- inventarse una regla que el esquema no tiene. Lo que SÍ se rechaza:
--   * ids repetidos → 23514. No definen una permutación: una fase se quedaría
--     sin lugar y otra ocuparía dos.
--   * un id que no es una fase → 23503, nombrándolo.
--   * menos de dos ids → no-op silencioso, no hay nada que permutar.
--
-- ── FASES JUBILADAS / FINALES: ENTRAN SI EL LLAMANTE LAS MANDA ───────────────
-- No se filtra por `is_active`. Los jubilados son un grupo visible y ordenable
-- de la pantalla (siguen siendo el estado actual de vehículos históricos, §E.1),
-- y filtrarlos acá descartaría en silencio ids que el llamante mandó — la peor
-- de las dos opciones. El contrato dice «estos ids», y son estos ids.
--
-- ── CONCURRENCIA: EL "ESPERADO" ES LA LISTA, NO UNA FILA ─────────────────────
-- `p_expected_updated_at` es el MÁXIMO `updated_at` de las filas que se
-- reordenan, tal como el cliente las vio. Cualquier escritura sobre cualquiera
-- de ellas (un reordenamiento ajeno, un renombre, un cambio de color) mueve ese
-- máximo vía `trg_vehicle_states_upd`, así que el chequeo cubre la lista entera
-- con un solo escalar, y reusa el 40001 y la redacción del bloqueo optimista de
-- una fila que ya existe.
--
-- EL `FOR UPDATE` ES LO QUE HACE SANO AL CHEQUEO, no un extra. Sin él, dos
-- arrastres simultáneos leen el mismo máximo, los dos pasan la comparación y
-- sus UPDATE se intercalan: el resultado no es ninguno de los dos órdenes
-- pedidos. Con él, el segundo espera al commit del primero, relee un
-- `updated_at` más nuevo y sale por 40001 en vez de pisar. `ORDER BY id` (y no
-- el orden de `p_ids`) es para que dos arrastres con conjuntos que se solapan
-- tomen los candados en la misma secuencia y se serialicen en vez de abrazarse
-- en un deadlock (40P01).
--
-- LA REDACCIÓN DEL 40001 IMPORTA: `flujos-screen.tsx` hace
-- `/cambió en otra pestaña/i.test(res.error)` para levantar el botón
-- «Recargar». Un mensaje que no diga esa frase deja al usuario con el error y
-- sin la salida.
--
-- ── GATE ─────────────────────────────────────────────────────────────────────
-- `has_permission('logistics.state_config.write')` — EXACTAMENTE la misma clave
-- que `update_vehicle_state` y que la policy `"vehicle_states: owner CRUD"`
-- (nombre viejo; desde `20260912110000` no es sólo owner). Reordenar es editar
-- una fase, así que no puede pedir ni más ni menos que editarla. En particular
-- NO es `logistics.catalog.write`, que es la del catálogo de documentos.
--
-- REVERSIÓN: DROP FUNCTION. Ninguna tabla ni policy cambia.
-- =============================================================================

CREATE OR REPLACE FUNCTION "public"."reorder_vehicle_states"(
  "p_ids" "uuid"[],
  "p_expected_updated_at" timestamp with time zone DEFAULT NULL::timestamp with time zone
) RETURNS void
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO 'public'
    AS $$
declare
  v_count     integer;
  v_found     integer;
  v_missing   uuid;
  v_max_upd   timestamptz;
  v_old_order text;
  v_new_order text;
  v_changed   integer;
begin
  perform public.assert_authenticated();
  perform public.assert_not_blocked();

  if not public.has_permission('logistics.state_config.write') then
    raise exception 'No tenés permiso para configurar los estados de vehículo.'
      using errcode = '42501';
  end if;

  v_count := coalesce(array_length(p_ids, 1), 0);

  -- Menos de dos fases no es un reordenamiento: no hay nada que permutar.
  if v_count < 2 then
    return;
  end if;

  if (select count(distinct x) from unnest(p_ids) as x) <> v_count then
    raise exception 'La lista de fases a reordenar tiene ids repetidos.'
      using errcode = '23514';
  end if;

  -- Candado de fila ANTES de leer nada: ver CONCURRENCIA en la cabecera.
  perform 1
     from public.vehicle_states
    where id = any(p_ids)
    order by id
      for update;

  select count(*), max(updated_at)
    into v_found, v_max_upd
    from public.vehicle_states
   where id = any(p_ids);

  if v_found <> v_count then
    select x into v_missing
      from unnest(p_ids) as x
     where not exists (
       select 1 from public.vehicle_states vs where vs.id = x
     )
     limit 1;
    raise exception 'La fase % no existe.', v_missing using errcode = '23503';
  end if;

  if p_expected_updated_at is not null
     and v_max_upd is distinct from p_expected_updated_at then
    raise exception
      'El orden de las fases cambió en otra pestaña o por otra persona mientras lo reordenabas. Recargá para ver el orden actual.'
      using errcode = '40001';
  end if;

  -- El orden de ANTES, por nombre: la fila de auditoría se tiene que poder leer
  -- sin ningún join y sin que un renombre posterior la cambie (misma disciplina
  -- que el resto de las RPC de esta pantalla, ver `flujos-audit.ts`).
  select string_agg(name, ' · ' order by sort_order, id)
    into v_old_order
    from public.vehicle_states
   where id = any(p_ids);

  -- La permutación. `huecos` lee el estado previo al UPDATE (misma sentencia,
  -- mismo snapshot), así que reparte los sort_order que el conjunto ya ocupaba.
  with destino as (
    select t.id, t.ord
      from unnest(p_ids) with ordinality as t(id, ord)
  ),
  huecos as (
    select sort_order,
           row_number() over (order by sort_order, id) as ord
      from public.vehicle_states
     where id = any(p_ids)
  )
  update public.vehicle_states vs
     set sort_order = huecos.sort_order,
         updated_by = auth.uid()
    from destino
    join huecos on huecos.ord = destino.ord
   where vs.id = destino.id
     and vs.sort_order is distinct from huecos.sort_order;

  get diagnostics v_changed = row_count;

  -- Sin cambio real ⇒ sin fila de auditoría (misma regla que
  -- `update_vehicle_state`). Arrastrar y soltar en el mismo lugar no es un
  -- evento.
  if v_changed = 0 then
    return;
  end if;

  -- El orden de DESPUÉS se arma desde `p_ids`, que es el orden que se pidió, y
  -- no releyendo por `sort_order`: con un empate preexistente entre dos fases
  -- arrastradas, releer devolvería el desempate por id y no lo que el usuario
  -- pidió.
  select string_agg(vs.name, ' · ' order by t.ord)
    into v_new_order
    from unnest(p_ids) with ordinality as t(id, ord)
    join public.vehicle_states vs on vs.id = t.id;

  insert into public.audit_logs
    (action, actor_id, target_table, old_data, new_data)
  values
    ('state_order_updated', auth.uid(), 'vehicle_states',
     jsonb_build_object('order', v_old_order),
     jsonb_build_object('order', v_new_order));
end;
$$;

ALTER FUNCTION "public"."reorder_vehicle_states"("p_ids" "uuid"[], "p_expected_updated_at" timestamp with time zone) OWNER TO "postgres";

COMMENT ON FUNCTION "public"."reorder_vehicle_states"("p_ids" "uuid"[], "p_expected_updated_at" timestamp with time zone) IS 'Reordena fases en UNA transaccion y UNA fila de auditoria (state_order_updated, sin target_id: el sujeto es la lista). Permuta los sort_order que esos ids YA ocupan en vez de renumerar a 0..N: los tres grupos de la pantalla comparten una sola secuencia y estan entrelazados, asi que renumerar un subconjunto moveria en silencio a las filas que nadie arrastro. Lista incompleta = caso normal (se arrastra dentro de un grupo); ids repetidos 23514; id inexistente 23503. p_expected_updated_at es el MAXIMO updated_at de las filas reordenadas: bloqueo optimista de la lista entera, con FOR UPDATE ORDER BY id que serializa dos arrastres simultaneos y evita deadlock. Gate: has_permission(logistics.state_config.write), la misma que update_vehicle_state.';


-- ── Grants ───────────────────────────────────────────────────────────────────
-- Una función nueva nace con EXECUTE para `anon` por `pg_default_acl` (ver
-- docs/DECISIONES.md, "Buscador global implementado", y
-- `20260914110000_revoke_anon_execute_rpc_holes.sql`): el REVOKE es explícito y
-- va ANTES de los GRANT que sí queremos.
REVOKE ALL ON FUNCTION "public"."reorder_vehicle_states"("p_ids" "uuid"[], "p_expected_updated_at" timestamp with time zone) FROM PUBLIC;
REVOKE ALL ON FUNCTION "public"."reorder_vehicle_states"("p_ids" "uuid"[], "p_expected_updated_at" timestamp with time zone) FROM "anon";

GRANT ALL ON FUNCTION "public"."reorder_vehicle_states"("p_ids" "uuid"[], "p_expected_updated_at" timestamp with time zone) TO "authenticated";
GRANT ALL ON FUNCTION "public"."reorder_vehicle_states"("p_ids" "uuid"[], "p_expected_updated_at" timestamp with time zone) TO "service_role";
