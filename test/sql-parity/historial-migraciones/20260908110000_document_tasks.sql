-- =============================================================================
-- 20260908110000 — Archivos por tareas: los HECHOS de la partición, en SQL
-- -----------------------------------------------------------------------------
-- Implementa la fase G9 de docs/logistica-redesign-v2.md (§B.7, §D/G9): la
-- raíz de /logistica/archivos deja de ser el explorador de carpetas y pasa a
-- ser tres grupos — Falta y bloquea · Por revisar · Rechazados — con el mismo
-- patrón que G6 le dio a la Bandeja del día.
--
-- QUÉ VIVE ACÁ Y QUÉ NO. Acá viven los HECHOS sobre cada candidato a tarea:
-- si es un requisito bloqueante ausente, uno no bloqueante ausente, un
-- documento subido sin revisar, o uno rechazado. Acá NO vive ningún grupo: la
-- regla de precedencia que los reparte en los tres grupos visibles y el
-- silencioso vive en un solo lugar,
-- features/logistica/lib/document-task-buckets.ts
-- (DocumentTaskBucket / assignDocumentTaskBucket). Si algún día aparece un
-- `case` de grupos en este archivo, la partición pasó a tener dos dueños.
--
-- POR QUÉ UN RPC. «Falta y bloquea» es un anti-join sobre el universo: cruzar
-- cada vehículo de la cadena con los requisitos bloqueantes de su fase destino
-- y quedarse con los que no tienen ninguna fila viva en vehicle_documents.
-- Resolverlo en TypeScript exigiría los documentos de TODA la cadena, o sea un
-- `.in('vehicle_id', <todo el alcance>)`: el mismo 414 de §E.5 que G4 y G6 ya
-- cerraron (techo de ~8 KiB en la LÍNEA DE REQUEST de nginx dentro de Kong).
-- Un `.rpc()` viaja por POST con los argumentos en el body ⇒ request de tamaño
-- constante y conteo exacto a cualquier N.
--
-- REGLA DE SECURITY DEFINER EN ESTE REPO: DEFINER sirve para decidir un
-- permiso, o para operar sobre una fila que el llamante nombró por id. Nunca
-- para devolver un conjunto que el llamante no nombró. Las tres funciones de
-- abajo son SECURITY INVOKER y salen de logistics_chain_scope(), así que el
-- recorte del asesor lo aplica la MISMA vista que recorta las filas de La
-- cadena y de la Bandeja — no una segunda definición de «quién ve qué»
-- (Decisión 7).
--
-- RECHAZADO VS. AUSENTE. Un documento con CUALQUIER fila viva (deleted_at IS
-- NULL) en vehicle_documents — subida o rechazada — nunca cae en «falta»: el
-- anti-join de `missing` exige que no exista ninguna fila viva de ese tipo,
-- no solo que falte una aprobada. Así la partición queda mutuamente
-- excluyente por construcción en SQL, sin un `if` adicional en TypeScript.
-- =============================================================================

BEGIN;

-- -----------------------------------------------------------------------------
-- 1. `logistics_document_task_facts()` — un renglón por candidato, sin opinión
-- -----------------------------------------------------------------------------

CREATE OR REPLACE FUNCTION public.logistics_document_task_facts(
  p_scoped boolean default true
) RETURNS TABLE (
  vehicle_id           uuid,
  vehicle_lot          text,
  vehicle_name         text,
  current_state_id     uuid,
  current_state_name   text,
  current_state_color  text,
  document_id          uuid,
  document_type_id     uuid,
  document_type_name   text,
  target_state_id      uuid,
  target_state_name    text,
  doc_status           text,
  is_blocking          boolean,
  notes                text,
  uploaded_by          uuid,
  reference_at         timestamptz
)
LANGUAGE sql STABLE
AS $$
  with veh as (
    select s.vehicle_id, s.vehicle_state_id
      from public.logistics_chain_scope(p_scoped) s
  ),
  board as (
    select vs.id, vs.sort_order
      from public.vehicle_states vs
     where vs.is_logistics_phase and vs.is_active and not vs.is_final
  ),
  next_phase as (
    -- Mismo CTE, textual, que logistics_chain_summary() (G4) y
    -- logistics_inbox_facts() (G6) — las dos citan lib/next-phase.ts
    -- (`nextBoardPhase`). G9 comparte esta resolución por tercera vez, no la
    -- forkea.
    select b.id as from_id,
           ( select t.id
               from public.vehicle_state_transitions tr
               join board t on t.id = tr.to_state_id
              where tr.from_state_id = b.id
                and t.sort_order > b.sort_order
              order by t.sort_order, t.id
              limit 1 ) as to_id
      from board b
  ),
  missing as (
    -- «Falta»: NO existe ninguna fila viva (cualquier status) de ese tipo
    -- para ese vehículo. `is_blocking` viaja crudo — el SQL no decide el
    -- bucket ('falta-y-bloquea' vs. 'falta-no-bloqueante'), lo decide
    -- assignDocumentTaskBucket() en TypeScript. Los 5 requisitos
    -- `is_blocking = false` que sembró G3 pasan por acá igual que los
    -- bloqueantes: la distinción es un campo, no un filtro.
    select v.vehicle_id,
           lv.lot                as vehicle_lot,
           lv.name                as vehicle_name,
           lv.current_state_id,
           null::uuid            as document_id,
           r.document_type_id,
           dt.name                as document_type_name,
           np.to_id               as target_state_id,
           ts.name                as target_state_name,
           null::text            as doc_status,
           r.is_blocking,
           null::text            as notes,
           null::uuid            as uploaded_by,
           lv.state_entered_at    as reference_at
      from veh v
      join public.logistics_vehicles lv    on lv.id = v.vehicle_id
      join next_phase np                   on np.from_id = v.vehicle_state_id
                                           and np.to_id is not null
      join public.vehicle_state_requirements r on r.state_id = np.to_id
      join public.document_types dt        on dt.id = r.document_type_id
      join public.vehicle_states ts        on ts.id = np.to_id
     where not exists (
             select 1
               from public.vehicle_documents vd
              where vd.vehicle_id = v.vehicle_id
                and vd.document_type_id = r.document_type_id
                and vd.deleted_at is null)
  ),
  present as (
    -- Con fila real: `uploaded` o `rejected`, vivas. El grano es la FILA, no
    -- el tipo — dos filas del mismo vehículo + tipo (una subida nueva, una
    -- rechazada vieja que todavía no se borró) son dos renglones separados,
    -- cada uno con su propio estado y su propio botón.
    select v.vehicle_id,
           lv.lot                as vehicle_lot,
           lv.name                as vehicle_name,
           lv.current_state_id,
           vd.id                  as document_id,
           vd.document_type_id,
           dt.name                as document_type_name,
           null::uuid            as target_state_id,
           null::text            as target_state_name,
           vd.status              as doc_status,
           null::boolean          as is_blocking,
           vd.notes,
           vd.uploaded_by,
           vd.created_at          as reference_at
      from veh v
      join public.logistics_vehicles lv on lv.id = v.vehicle_id
      join public.vehicle_documents vd  on vd.vehicle_id = v.vehicle_id
      join public.document_types dt     on dt.id = vd.document_type_id
     where vd.status in ('uploaded', 'rejected')
       and vd.deleted_at is null
  )
  select x.vehicle_id,
         x.vehicle_lot,
         x.vehicle_name,
         x.current_state_id,
         cs.name  as current_state_name,
         cs.color as current_state_color,
         x.document_id,
         x.document_type_id,
         x.document_type_name,
         x.target_state_id,
         x.target_state_name,
         x.doc_status,
         x.is_blocking,
         x.notes,
         x.uploaded_by,
         x.reference_at
    from (select * from missing union all select * from present) x
    join public.vehicle_states cs on cs.id = x.current_state_id;
$$;

ALTER FUNCTION public.logistics_document_task_facts(boolean) OWNER TO postgres;

COMMENT ON FUNCTION public.logistics_document_task_facts(boolean) IS
'Un renglon por candidato a tarea de Archivos: un requisito bloqueante o no bloqueante ausente (cualquier vehiculo de la cadena sin ninguna fila viva de ese tipo), o un documento con fila viva en estado uploaded/rejected.

NO decide ningun grupo. La regla de precedencia que reparte estos hechos en los tres grupos visibles (falta-y-bloquea, por-revisar, rechazados) y el silencioso (falta-no-bloqueante) vive en un solo lugar, features/logistica/lib/document-task-buckets.ts (assignDocumentTaskBucket). Si aparece un case de grupos en esta funcion, la particion paso a tener dos duenos y el badge deja de cerrar con la pantalla.

Rechazado vs. ausente: un documento con CUALQUIER fila viva (deleted_at IS NULL), sea uploaded o rejected, nunca puede salir de la rama missing — el anti-join exige que no exista ninguna fila viva de ese tipo, no solo que falte una approved. La particion queda mutuamente excluyente por construccion, no por un if adicional en TypeScript.

El CTE next_phase es el MISMO, textual, de logistics_chain_summary() (G4) y logistics_inbox_facts() (G6), que a su vez espejan lib/next-phase.ts. G9 comparte la resolucion de destino siguiente por tercera vez, no la forkea.

Insumo compartido de logistics_document_task_summary() y logistics_document_task_rows(), por el mismo motivo por el que existe logistics_chain_scope(): que el resumen que cuenta y las filas que se muestran no puedan derivar a criterios distintos.

SECURITY INVOKER, como logistics_chain_scope(), de donde saca el conjunto — ver el COMMENT de esa funcion para la regla de DEFINER de este repo y para por que el ambito es un booleano.';

REVOKE ALL ON FUNCTION public.logistics_document_task_facts(boolean) FROM PUBLIC;
GRANT ALL ON FUNCTION public.logistics_document_task_facts(boolean) TO authenticated;
GRANT ALL ON FUNCTION public.logistics_document_task_facts(boolean) TO service_role;

COMMIT;

BEGIN;

-- -----------------------------------------------------------------------------
-- 2. `logistics_document_task_summary()` — los conteos, exactos a cualquier N
-- -----------------------------------------------------------------------------
-- Agrupa por (doc_status, is_blocking): exactamente las cuatro combinaciones
-- que assignDocumentTaskBucket() distingue —('uploaded', null) → por-revisar,
-- ('rejected', null) → rechazados, (null, true) → falta-y-bloquea,
-- (null, false) → falta-no-bloqueante—, así que esta función devuelve a lo
-- sumo 4 filas por muchos candidatos que haya.

CREATE OR REPLACE FUNCTION public.logistics_document_task_summary(
  p_scoped boolean default true
) RETURNS TABLE (
  doc_status  text,
  is_blocking boolean,
  item_count  bigint
)
LANGUAGE sql STABLE
AS $$
  select f.doc_status, f.is_blocking, count(*)::bigint
    from public.logistics_document_task_facts(p_scoped) f
   group by 1, 2;
$$;

ALTER FUNCTION public.logistics_document_task_summary(boolean) OWNER TO postgres;

COMMENT ON FUNCTION public.logistics_document_task_summary(boolean) IS
'Los conteos de Archivos por tareas (/logistica/archivos), agrupados por (doc_status, is_blocking) y no por grupo de la pantalla: el llamante los reparte en los cuatro buckets con assignDocumentTaskBucket(), la misma funcion que clasifica las filas, para que el badge no pueda discrepar de lo que la pantalla muestra.

A lo sumo 4 filas por muchos candidatos que haya: el conteo es EXACTO a cualquier N y la request es de tamano constante, porque un .rpc() viaja por POST con los argumentos en el body.

Los tres grupos visibles (falta-y-bloquea, por-revisar, rechazados) suman el badge de la sidebar; el silencioso (falta-no-bloqueante, los 5 requisitos no bloqueantes de G3 sin documento) completa la particion sobre todo el alcance.

SECURITY INVOKER: los conteos del asesor los recorta la misma vista que recorta sus filas.';

REVOKE ALL ON FUNCTION public.logistics_document_task_summary(boolean) FROM PUBLIC;
GRANT ALL ON FUNCTION public.logistics_document_task_summary(boolean) TO authenticated;
GRANT ALL ON FUNCTION public.logistics_document_task_summary(boolean) TO service_role;

COMMIT;

BEGIN;

-- -----------------------------------------------------------------------------
-- 3. `logistics_document_task_rows()` — las filas, acotadas por combinación
-- -----------------------------------------------------------------------------
-- Mismo criterio que logistics_inbox_rows(): el top-N es por combinación de
-- hechos (doc_status, is_blocking), no por grupo — el grupo lo decide
-- TypeScript, y como el bucket es función de esos dos campos, el top-N de un
-- grupo está contenido en la unión de los top-N de sus combinaciones.

CREATE OR REPLACE FUNCTION public.logistics_document_task_rows(
  p_scoped boolean default true,
  p_limit  integer default 20
) RETURNS TABLE (
  vehicle_id           uuid,
  vehicle_lot          text,
  vehicle_name         text,
  current_state_id     uuid,
  current_state_name   text,
  current_state_color  text,
  document_id          uuid,
  document_type_id     uuid,
  document_type_name   text,
  target_state_id      uuid,
  target_state_name    text,
  doc_status           text,
  is_blocking          boolean,
  notes                text,
  uploaded_by          uuid,
  reference_at         timestamptz
)
LANGUAGE sql STABLE
AS $$
  select f.vehicle_id, f.vehicle_lot, f.vehicle_name, f.current_state_id,
         f.current_state_name, f.current_state_color, f.document_id,
         f.document_type_id, f.document_type_name, f.target_state_id,
         f.target_state_name, f.doc_status, f.is_blocking, f.notes,
         f.uploaded_by, f.reference_at
    from (
      select ff.*,
             row_number() over (
               partition by ff.doc_status, ff.is_blocking
               order by ff.reference_at asc, ff.vehicle_id asc
             ) as rn
        from public.logistics_document_task_facts(p_scoped) ff
    ) f
   where f.rn <= greatest(p_limit, 1)
   order by f.reference_at asc, f.vehicle_id asc;
$$;

ALTER FUNCTION public.logistics_document_task_rows(boolean, integer) OWNER TO postgres;

COMMENT ON FUNCTION public.logistics_document_task_rows(boolean, integer) IS
'Las filas de Archivos por tareas: hasta p_limit por combinacion de (doc_status, is_blocking), no por grupo de la pantalla. Cota: 4 combinaciones x p_limit — con el 20 del llamante, 80 filas en el peor caso, muy por debajo del db-max-rows = 1000 de PostgREST.

SECURITY INVOKER, sobre logistics_document_task_facts().';

REVOKE ALL ON FUNCTION public.logistics_document_task_rows(boolean, integer) FROM PUBLIC;
GRANT ALL ON FUNCTION public.logistics_document_task_rows(boolean, integer) TO authenticated;
GRANT ALL ON FUNCTION public.logistics_document_task_rows(boolean, integer) TO service_role;

COMMIT;
