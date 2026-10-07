-- =============================================================================
-- 20261005190000 — Se revoca la política de visibilidad del 2026-09-23 (embarques y declaraciones)
-- -----------------------------------------------------------------------------
-- docs/auditoria-coherencia.md §3 (qué sacó la política) y H12; docs/DECISIONES.md, 2026-10-05,
-- «Se revoca la política del 2026-09-23». Embarques (paso 5, 20261005140000) y Declaraciones (paso 6,
-- 20261005160000) ya son coherentes con los modelos nuevos, así que vuelven a verse. Esta migración
-- es la parte de SQL de ese regreso y de la limpieza de lo que la política dejó (H12). NO toca las
-- RPC de cambio de fase (`state_transition` idéntica) ni la clave de entrada a /logistica.
--
--   1. `logistics_vehicles` y `logistics_vehicles_scoped` ganan, AL FINAL, `shipment_reference`: la
--      referencia de embarque del vehículo (`vehicle_transport.booking_reference` recortada, NULL si
--      está en blanco), la clave del grupo de /logistica/embarques. Las dos vistas proyectan siempre
--      las mismas columnas (ahora 18). `active_shipment_id` NO se quita: sigue saliendo de
--      `shipment_vehicles` (congelada) y desde acá no la lee nadie (DECISIONES, «resto sin lector»).
--   2. `logistics_chain_scope`: `p_shipment_id` pasa a recibir una REFERENCIA, no un id, SIN cambiar
--      de nombre (renombrarlo cambia la firma de la función y de las que se lo pasan:
--      `logistics_chain_summary` y `logistics_document_coverage`, que no se redefinen). Ya no se
--      castea a uuid. Una URL vieja con un id de embarque la traduce la página antes de llegar acá.
--   3. `logistics_inbox_facts` pierde las ocho columnas de aduana y embarque que ningún lector usa
--      (H12), y con ella `logistics_inbox_summary` (cinco hechos → tres) y `logistics_inbox_rows`. Son
--      DROP + CREATE porque cambia el tipo de retorno; las firmas de entrada no cambian.
--   4. `notify_customs_tax_due` se redefine para saltar las DUI que `logistics_customs_tax_status()`
--      da por pagadas (hoy no mira el pago), y se PROGRAMA: `cron.schedule` hace upsert por nombre, así
--      que da igual si en producción el job seguía programado.
--   5. `notify_shipment_eta_due` se borra, y su job `logistics-shipment-eta` se desprograma si existe
--      (también cualquier job cuyo comando la llame, por si en producción tiene otro nombre). El valor
--      `shipment_eta_due` de `notification_type` SE CONSERVA: Postgres no quita un valor de un enum, y
--      las notificaciones viejas siguen existiendo (se siguen sin mostrar).
--   6. La papelera deja de leer `shipment_vehicles` para decir «en un embarque»: `_trash_preview`
--      (aviso `embarque_activo`) y `trash_bulk_candidates` (U7) miran la referencia de
--      `vehicle_transport` y que el vehículo esté en curso. `_trash_purge_one` y `web.portal_snapshot`
--      no se tocan.
--
-- DATOS: ninguno. La seed no cambia.
-- REVERSIÓN: volver a aplicar los cuerpos de 20260907170000 (vistas y chain_scope), 20261003200000
-- (inbox_facts) y 20260918130000 (los dos notificadores), 20261002380000 (_trash_preview) y
-- 20260918170000 (trash_bulk_candidates); cron.unschedule('logistics-customs-tax-due').
-- =============================================================================

BEGIN;

-- -----------------------------------------------------------------------------
-- 1. Las vistas ganan `shipment_reference`
-- -----------------------------------------------------------------------------
CREATE OR REPLACE VIEW public.logistics_vehicles WITH (security_invoker = 'on') AS
 SELECT v.id,
    v.lot,
    v.name,
    v.vin,
    v.year,
    v.current_state_id,
    v.current_lead_id,
    v.created_by,
    v.created_at,
    v.deleted_at,
    COALESCE(h.changed_at, v.created_at) AS state_entered_at,
    sv.shipment_id AS active_shipment_id,
    cv.declaration_id AS active_declaration_id,
    cd.aforo_channel AS active_declaration_aforo,
    COALESCE(pd.pending_docs_count, (0)::bigint) AS pending_docs_count,
    vs.sort_order AS state_sort_order,
    vs.is_active AS state_is_active,
    NULLIF(btrim(vt.booking_reference), '') AS shipment_reference
   FROM public.vehicles v
     LEFT JOIN LATERAL ( SELECT hh.changed_at
           FROM public.vehicle_state_history hh
          WHERE hh.vehicle_id = v.id AND hh.to_state_id = v.current_state_id
          ORDER BY hh.changed_at DESC
         LIMIT 1) h ON true
     LEFT JOIN LATERAL ( SELECT ssv.shipment_id
           FROM public.shipment_vehicles ssv
          WHERE ssv.vehicle_id = v.id AND ssv.removed_at IS NULL
         LIMIT 1) sv ON true
     LEFT JOIN LATERAL ( SELECT ccv.declaration_id
           FROM public.customs_declaration_vehicles ccv
          WHERE ccv.vehicle_id = v.id AND ccv.removed_at IS NULL
         LIMIT 1) cv ON true
     LEFT JOIN public.customs_declarations cd ON cd.id = cv.declaration_id
     LEFT JOIN LATERAL ( SELECT count(*) AS pending_docs_count
           FROM public.vehicle_documents vd
          WHERE vd.vehicle_id = v.id AND vd.status = 'uploaded'::text AND vd.deleted_at IS NULL) pd ON true
     LEFT JOIN public.vehicle_states vs ON vs.id = v.current_state_id
     LEFT JOIN public.vehicle_transport vt ON vt.vehicle_id = v.id;
COMMENT ON VIEW public.logistics_vehicles IS 'Proyección de vehículos para la lista paginada y el tablero de /logistica: columnas del vehículo mas state_entered_at (última entrada al estado actual, con fallback a created_at), embarque y declaración activos, canal de aforo, conteo de documentos por revisar, state_sort_order + state_is_active (sort_order e is_active de la fase actual) y, desde 20261005190000, shipment_reference (la referencia de embarque de vehicle_transport.booking_reference, recortada; NULL si está en blanco: la clave del grupo de /logistica/embarques). active_shipment_id sigue saliendo de shipment_vehicles (congelada) y ya no la lee nadie. Sin filtros: eso lo hace la query layer. security_invoker: respeta la RLS del usuario.';

CREATE OR REPLACE VIEW public.logistics_vehicles_scoped WITH (security_invoker = 'on') AS
 SELECT id,
    lot,
    name,
    vin,
    year,
    current_state_id,
    current_lead_id,
    created_by,
    created_at,
    deleted_at,
    state_entered_at,
    active_shipment_id,
    active_declaration_id,
    active_declaration_aforo,
    pending_docs_count,
    state_sort_order,
    state_is_active,
    shipment_reference
   FROM public.logistics_vehicles lv
  WHERE created_by = auth.uid()
     OR current_lead_id IN ( SELECT leads.id FROM public.leads)
     OR EXISTS ( SELECT 1
           FROM public.vehicle_leads vl
          WHERE vl.vehicle_id = lv.id AND vl.is_active AND vl.lead_id IN ( SELECT leads.id FROM public.leads));
COMMENT ON VIEW public.logistics_vehicles_scoped IS 'Subconjunto de logistics_vehicles accesible al asesor que consulta: los que él registró, los de sus leads, y los vinculados a sus leads. Reemplaza el `.or()` sin cota que armaba features/logistica/lib/vehicle-scope.ts y que daba 414 URI Too Long a partir de 218 uuids. NO decide el rol: admin/owner leen logistics_vehicles directo, y esa decisión vive en TypeScript contra el rol real. ⚠ Recorta solo mientras esta vista Y logistics_vehicles sean security_invoker. ⚠ NO leerla con service_role (BYPASSRLS y auth.uid() NULL: degenera en "todo vehículo con lead vivo"). ⚠ Sus 18 columnas tienen que ser siempre las mismas que logistics_vehicles (eran 17 hasta 20261005190000, que agregó shipment_reference).';

-- -----------------------------------------------------------------------------
-- 2. `logistics_chain_scope`: `p_shipment_id` recibe una referencia
-- -----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.logistics_chain_scope(
  p_scoped            boolean default true,
  p_q                 text    default null,
  p_min_days          integer default null,
  p_shipment_id       text    default null,
  p_declaration_id    text    default null,
  p_aforo             text[]  default null,
  p_pending_docs_only boolean default null,
  p_state_ids         uuid[]  default null
) RETURNS TABLE (
  vehicle_id       uuid,
  vehicle_state_id uuid
)
LANGUAGE sql STABLE
AS $$
  with params as (
    select
      -- Espeja EXACTAMENTE lo que hace la lista en TypeScript
      -- (`escapeLikePattern(normalizeSearch(q))`, logistics-vehicles-list.ts):
      -- sin acentos, minúsculas, comodines de LIKE escapados. Tres caracteres
      -- acá y cuatro en TypeScript, y no es una inconsistencia — el cuarto es
      -- el asterisco, que no es comodín de LIKE sino un alias de la sintaxis
      -- de filtros de PostgREST, así que solo aplica al camino
      -- `.or()`/`.ilike()`. Mismo razonamiento que el COMMENT de
      -- search_pattern(). NO lleva btrim (search_pattern() sí): la lista
      -- tampoco lo hace, y este agregado tiene que dar el mismo conjunto que
      -- las filas que acompaña.
      case
        when coalesce(p_q, '') = '' then null
        else replace(replace(replace(
               public.f_unaccent(lower(p_q)),
             '\', '\\'), '%', '\%'), '_', '\_')
      end as q
  ),
  chain as (
    -- `is_logistics_phase ∧ ¬is_final`: las 12 fases del tablero MÁS las 3
    -- jubiladas (005 En tránsito, 006 En aduana, 007 Liberado de aduana), que
    -- §E.1 manda mostrar en el grupo «Fuera de la cadena» en vez de esconder —
    -- si no, un vehículo jubilado no aparece en ninguna parte de la pantalla y
    -- el total del encabezado deja de cerrar. `is_active` es lo que separa
    -- unas de otras, exactamente como isBoardPhaseState()
    -- (lib/board-phases.ts).
    select vs.id, vs.sort_order, vs.is_active
      from public.vehicle_states vs
     where vs.is_logistics_phase and not vs.is_final
  )
  select lv.id, lv.current_state_id
    from public.logistics_vehicles lv, params p
   where lv.deleted_at is null
     and lv.current_state_id in (select c.id from chain c)
     -- `p_state_ids` acota el universo a las fases elegidas en el filtro
     -- (`?fase=`). NULL = toda la cadena, que es lo que pide la cinta de La
     -- cadena: §E.2 manda mostrar siempre las 12 fases con su cero, y filtrar
     -- por fase no cambia cuántos vehículos hay en cada una. La tarjeta de
     -- Medición sí lo pasa, porque su denominador es el filtro activo.
     and (p_state_ids is null or lv.current_state_id = any(p_state_ids))
     -- El ámbito del asesor como PREDICADO, reusando la vista que YA lo
     -- define: una sola definición de «quién ve qué», no una segunda copia.
     -- Y como BOOLEANO, nunca como uuid — mismo argumento que
     -- search_leads_scoped: un uuid ajeno convertiría esto en una sonda.
     -- `default true` a propósito: olvidar el parámetro recorta de más, nunca
     -- de menos (bug visible, no fuga).
     and (not coalesce(p_scoped, true)
          or exists (select 1 from public.logistics_vehicles_scoped s
                      where s.id = lv.id))
     and (p.q is null
          or lv.name ilike '%' || p.q || '%' escape '\'
          or lv.lot  ilike '%' || p.q || '%' escape '\'
          or lv.vin  ilike '%' || p.q || '%' escape '\')
     and (p_min_days is null
          or lv.state_entered_at <= now() - make_interval(days => p_min_days))
     -- 'none' es el centinela EMBARQUE_NONE/DECLARACION_NONE/AFORO_NONE de
     -- lib/logistics-filters.ts ("sin embarque" / "sin declaración" / "sin
     -- aforo"), no un uuid.
     --
     -- ⚠ `p_shipment_id` ya NO es un id de `shipments`: desde 20261005190000 es la
     -- REFERENCIA de embarque (`vehicle_transport.booking_reference`, la clave del
     -- grupo de /logistica/embarques), sin distinguir mayúsculas ni espacios. Se
     -- conservó el nombre porque renombrarlo cambia la firma, y la firma es la que
     -- llaman la RPC de La cadena, la de cobertura y las dos de arriba. Ya no se
     -- castea a uuid: un uuid viejo simplemente no es la referencia de nadie (la
     -- página lo traduce antes de llegar acá, o lo descarta).
     and (p_shipment_id is null
          or (p_shipment_id =  'none' and lv.shipment_reference is null)
          or (p_shipment_id <> 'none'
              and lower(lv.shipment_reference) = lower(btrim(p_shipment_id))))
     and (p_declaration_id is null
          or (p_declaration_id =  'none' and lv.active_declaration_id is null)
          or (p_declaration_id <> 'none' and lv.active_declaration_id = p_declaration_id::uuid))
     and (p_aforo is null or cardinality(p_aforo) = 0
          or lv.active_declaration_aforo = any(p_aforo)
          or ('none' = any(p_aforo) and lv.active_declaration_aforo is null))
     and (p_pending_docs_only is null
          or (    p_pending_docs_only and lv.pending_docs_count >  0)
          or (not p_pending_docs_only and lv.pending_docs_count =  0));
$$;

ALTER FUNCTION public.logistics_chain_scope(boolean, text, integer, text, text, text[], boolean, uuid[]) OWNER TO postgres;

COMMENT ON FUNCTION public.logistics_chain_scope(boolean, text, integer, text, text, text[], boolean, uuid[]) IS
'Los vehiculos de la cadena logistica que pasan los filtros activos, con su estado actual. Insumo compartido de logistics_chain_summary() y logistics_document_coverage(): existe para que el predicado de filtros tenga UNA sola implementacion en SQL, no una por agregado.

Sus predicados espejan uno a uno los de getLogisticsVehiclesList (queries/logistics-vehicles-list.ts). Si divergen, el encabezado de grupo de La cadena deja de cerrar con las filas que tiene debajo, y el meter de Medicion deja de cerrar con los dos. La red es el comparador TS-contra-SQL de scripts/verify-chain-scale.ts, no este comentario.

REGLA DE SECURITY DEFINER EN ESTE REPO: DEFINER sirve para decidir un permiso, o para operar sobre una fila que el llamante nombro por id. Nunca para devolver un conjunto que el llamante no nombro.

Por eso es SECURITY INVOKER: corre sobre logistics_vehicles / logistics_vehicles_scoped (las dos security_invoker), asi que el recorte del asesor lo aplica la MISMA definicion que recorta las filas de la lista. Con DEFINER pasaria lo contrario: logistics_vehicles_scoped avisa en su propio COMMENT que leida sin la identidad del llamante degenera en "todo vehiculo con lead vivo".

El ambito es un BOOLEANO y no un uuid, por el mismo motivo que search_leads_scoped: un uuid ajeno convertiria esto en una sonda. p_scoped default true — olvidarlo recorta de mas, nunca de menos.

p_shipment_id RECIBE UNA REFERENCIA, NO UN ID (desde 20261005190000, paso de la revocacion de la politica del 2026-09-23): la referencia de embarque de vehicle_transport.booking_reference, sin distinguir mayusculas ni espacios; ''none'' = sin referencia. El nombre se conserva a proposito: renombrarlo cambia la firma de esta funcion y de las que le pasan el argumento (logistics_chain_summary, logistics_document_coverage). El filtro ya no mira shipments ni shipment_vehicles (congeladas).';

REVOKE ALL ON FUNCTION public.logistics_chain_scope(boolean, text, integer, text, text, text[], boolean, uuid[]) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.logistics_chain_scope(boolean, text, integer, text, text, text[], boolean, uuid[]) FROM anon;
GRANT ALL ON FUNCTION public.logistics_chain_scope(boolean, text, integer, text, text, text[], boolean, uuid[]) TO authenticated;
GRANT ALL ON FUNCTION public.logistics_chain_scope(boolean, text, integer, text, text, text[], boolean, uuid[]) TO service_role;

-- -----------------------------------------------------------------------------
-- 3. La Bandeja deja de calcular lo que nadie lee (H12)
-- -----------------------------------------------------------------------------
DROP FUNCTION IF EXISTS public.logistics_inbox_rows(boolean, date, integer, integer);
DROP FUNCTION IF EXISTS public.logistics_inbox_summary(boolean, date, integer);
DROP FUNCTION IF EXISTS public.logistics_inbox_facts(boolean, date, integer);

CREATE OR REPLACE FUNCTION public.logistics_inbox_facts(
  p_scoped        boolean default true,
  p_today         date    default current_date,
  p_eta_warn_days integer default 3
) RETURNS TABLE (
  vehicle_id             uuid,
  lot                    text,
  name                   text,
  state_id               uuid,
  state_name             text,
  state_color            text,
  state_entered_at       timestamptz,
  in_chain               boolean,
  has_next               boolean,
  next_state_id          uuid,
  next_state_name        text,
  missing_blocking_docs  text[],
  is_blocked             boolean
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
    -- Destino del camino feliz. Es EL MISMO CTE que logistics_chain_summary(),
    -- que a su vez espeja lib/next-phase.ts (`nextBoardPhase`): la fase de
    -- tablero alcanzable con el menor sort_order mayor al actual, desempatada
    -- por id. G6 comparte esta resolución con G4, no la forkea.
    -- `to_id` NULL = fin de la cadena, que NO es lo mismo que estar bloqueado.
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
    -- Los requisitos BLOQUEANTES del destino que no tienen un documento
    -- aprobado y no borrado. `r.is_blocking` es lo que garantiza que los 5
    -- requisitos que sembró G3 —todos is_blocking = false— no puedan mandar a
    -- nadie al grupo de bloqueados: no llegan hasta acá.
    -- Mismo criterio y mismo orden de validación que change_vehicle_state() y
    -- que computeTransitionBlock(), así que el conteo del encabezado y el
    -- motivo que muestra la fila son el mismo hecho.
    select v.vehicle_id as mv_id,
           array_agg(dt.name order by dt.name) as docs
      from veh v
      join next_phase np on np.from_id = v.vehicle_state_id and np.to_id is not null
      join public.vehicle_state_requirements r on r.state_id = np.to_id and r.is_blocking
      join public.document_types dt on dt.id = r.document_type_id
     where not exists (
             select 1
               from public.vehicle_documents vd
              where vd.vehicle_id = v.vehicle_id
                and vd.document_type_id = r.document_type_id
                and vd.status = 'approved'
                and vd.deleted_at is null)
     group by v.vehicle_id
  ),
  -- E2 (docs/flujos-por-origen.md §3.2, §3.4): las esperas bloqueantes del destino a
  -- repuestos, no cumplidas. La cuenta es la de _vehicle_parts_wait (gate de quien mira, sólo
  -- números) y la etiqueta la de _parts_wait_label; una espera que no aplica no devuelve fila.
  missing_waits as (
    select v.vehicle_id as mv_id,
           array_agg(public._parts_wait_label(ps.name, w.total, w.arrived, w.ended) order by ps.name) as labels
      from veh v
      join next_phase np on np.from_id = v.vehicle_state_id and np.to_id is not null
      join public.vehicle_state_requirements r on r.state_id = np.to_id and r.is_blocking and r.kind = 'wait'
      join public.part_states ps on ps.id = r.wait_part_state_id
     cross join lateral public._vehicle_parts_wait(v.vehicle_id, r.wait_part_state_id) w
     where w.applies and w.pending > 0
     group by v.vehicle_id
  ),
  -- A5b: requisitos de dato bloqueantes del destino, no satisfechos. El
  -- `missing` de arriba ya deja afuera una fila `kind = 'field'` por su
  -- INNER JOIN a document_types (document_type_id NULL nunca matchea) —
  -- este CTE es el complemento que SÍ la evalúa.
  missing_fields as (
    select v.vehicle_id as mv_id,
           array_agg(cat.label order by cat.label) as labels
      from veh v
      join next_phase np on np.from_id = v.vehicle_state_id and np.to_id is not null
      join public.vehicle_state_requirements r on r.state_id = np.to_id and r.is_blocking and r.kind = 'field'
      join public._vehicle_state_requirement_fields() cat on cat.field_key = r.field_key
     where not public._vehicle_field_is_set(v.vehicle_id, r.field_key)
     group by v.vehicle_id
  )
  select
    lv.id,
    lv.lot,
    lv.name,
    lv.current_state_id,
    vs.name,
    vs.color,
    lv.state_entered_at,
    (b.id is not null)                                      as in_chain,
    (np.to_id is not null)                                  as has_next,
    np.to_id,
    nb.name,
    coalesce(m.docs, '{}'::text[]) || coalesce(mf.labels, '{}'::text[])
                                                          || coalesce(mw.labels, '{}'::text[])
                                                             as missing_blocking_docs,
    (cardinality(coalesce(m.docs, '{}'::text[]) || coalesce(mf.labels, '{}'::text[])) > 0)
    or cardinality(coalesce(mw.labels, '{}'::text[])) > 0
                                                             as is_blocked
  from veh v
  join public.logistics_vehicles lv on lv.id = v.vehicle_id
  join public.vehicle_states vs     on vs.id = lv.current_state_id
  left join board b                 on b.id = lv.current_state_id
  left join next_phase np           on np.from_id = lv.current_state_id
  left join public.vehicle_states nb on nb.id = np.to_id
  left join missing m                on m.mv_id = lv.id
  left join missing_fields mf        on mf.mv_id = lv.id
  left join missing_waits mw         on mw.mv_id = lv.id;
$$;

ALTER FUNCTION public.logistics_inbox_facts(boolean, date, integer) OWNER TO postgres;

COMMENT ON FUNCTION public.logistics_inbox_facts(boolean, date, integer) IS
'Un renglon por vehiculo de la cadena con los HECHOS que la Bandeja del dia necesita, sin ninguna opinion sobre grupos: la regla de precedencia vive en lib/inbox-buckets.ts y es su unico lugar.

Desde 20261005190000 ya no devuelve las ocho columnas de aduana y embarque (customs_overdue, customs_declaration_id, customs_dui_number, customs_tax_due_date, shipment_pending, shipment_id, shipment_reference, shipment_eta): la Bandeja dejo de leerlas cuando la politica del 2026-09-23 saco «Vencido en aduana» y «Embarque por cerrar», y la revocacion de esa politica no las devuelve (la Bandeja sigue sin proyectar embarques ni declaraciones, por ahora). Conserva p_eta_warn_days en la firma, sin usarlo: quitarlo cambia la firma que llaman las otras dos.

missing_blocking_docs trae documentos Y datos faltantes mezclados (A5b, docs/repuestos-y-flujos.md §2, §12): un requisito kind = ''field'' bloqueante no satisfecho suma su etiqueta (_vehicle_state_requirement_fields().label) a la misma lista, no a una columna aparte — hoy no existe ninguno fuera de una insercion manual, y cuando A6 permita crearlos de verdad, lib/inbox-buckets.ts decide si el label "Subir X" sigue siendo el correcto para un dato.

SECURITY INVOKER, sobre logistics_chain_scope(). Ver el COMMENT de esa funcion y el de logistics_customs_tax_status(). E2 (docs/flujos-por-origen.md §3.2, §3.4): is_blocked y missing_blocking_docs cuentan tambien una espera bloqueante a repuestos sin cumplir, con la etiqueta de _parts_wait_label() («Repuestos en «Instalado» (llegaron 2 de 3)»), despues de los documentos y los datos; la cuenta es la de _vehicle_parts_wait() (gate de quien mira, solo numeros).';

REVOKE ALL ON FUNCTION public.logistics_inbox_facts(boolean, date, integer) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.logistics_inbox_facts(boolean, date, integer) FROM anon;
GRANT ALL ON FUNCTION public.logistics_inbox_facts(boolean, date, integer) TO authenticated;
GRANT ALL ON FUNCTION public.logistics_inbox_facts(boolean, date, integer) TO service_role;

CREATE OR REPLACE FUNCTION public.logistics_inbox_summary(
  p_scoped        boolean default true,
  p_today         date    default current_date,
  p_eta_warn_days integer default 3
) RETURNS TABLE (
  in_chain         boolean,
  has_next         boolean,
  is_blocked       boolean,
  vehicle_count    bigint
)
LANGUAGE sql STABLE
AS $$
  select f.in_chain,
         f.has_next,
         f.is_blocked,
         count(*)::bigint
    from public.logistics_inbox_facts(p_scoped, p_today, p_eta_warn_days) f
   group by 1, 2, 3;
$$;

ALTER FUNCTION public.logistics_inbox_summary(boolean, date, integer) OWNER TO postgres;

COMMENT ON FUNCTION public.logistics_inbox_summary(boolean, date, integer) IS
'Los conteos de la Bandeja del dia (/logistica), agrupados por combinacion de hechos y no por grupo de la pantalla: el llamante los reparte en los buckets con assignInboxBucket(), la misma funcion que clasifica las filas, para que el badge no pueda discrepar de lo que la pantalla muestra.

Tres booleanos (in_chain, has_next, is_blocked) ⇒ 8 combinaciones posibles y 4 alcanzables (bloqueado implica tener destino, que implica estar en la cadena). Eran cinco hechos hasta 20261005190000, que quito customs_overdue y shipment_pending: nadie los leia. El conteo es EXACTO a cualquier N y la request es de tamano constante, porque un .rpc() viaja por POST con los argumentos en el body — la leccion de §E.5 que G4 cerro.

Los dos grupos visibles suman el numero del subtitulo y el del badge de la sidebar; los dos silenciosos (fase jubilada, y sin nada pendiente) completan la particion sobre todo el alcance. Sin ellos la suma no cerraria contra La cadena y un vehiculo podria desaparecer sin que nadie lo note.

SECURITY INVOKER: los conteos del asesor los recorta la misma vista que recorta sus filas.';

REVOKE ALL ON FUNCTION public.logistics_inbox_summary(boolean, date, integer) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.logistics_inbox_summary(boolean, date, integer) FROM anon;
GRANT ALL ON FUNCTION public.logistics_inbox_summary(boolean, date, integer) TO authenticated;
GRANT ALL ON FUNCTION public.logistics_inbox_summary(boolean, date, integer) TO service_role;

CREATE OR REPLACE FUNCTION public.logistics_inbox_rows(
  p_scoped        boolean default true,
  p_today         date    default current_date,
  p_eta_warn_days integer default 3,
  p_limit         integer default 20
) RETURNS TABLE (
  vehicle_id             uuid,
  lot                    text,
  name                   text,
  state_id               uuid,
  state_name             text,
  state_color            text,
  state_entered_at       timestamptz,
  in_chain               boolean,
  has_next               boolean,
  next_state_id          uuid,
  next_state_name        text,
  missing_blocking_docs  text[],
  is_blocked             boolean
)
LANGUAGE sql STABLE
AS $$
  select f.vehicle_id, f.lot, f.name, f.state_id, f.state_name, f.state_color,
         f.state_entered_at, f.in_chain, f.has_next, f.next_state_id,
         f.next_state_name, f.missing_blocking_docs, f.is_blocked
    from (
      select ff.*,
             row_number() over (
               partition by ff.in_chain, ff.has_next, ff.is_blocked
               order by ff.state_entered_at asc, ff.vehicle_id asc
             ) as rn
        from public.logistics_inbox_facts(p_scoped, p_today, p_eta_warn_days) ff
    ) f
   where f.rn <= greatest(p_limit, 1)
   order by f.state_entered_at asc, f.vehicle_id asc;
$$;

ALTER FUNCTION public.logistics_inbox_rows(boolean, date, integer, integer) OWNER TO postgres;

COMMENT ON FUNCTION public.logistics_inbox_rows(boolean, date, integer, integer) IS
'Las filas visibles de la Bandeja del dia: las p_limit mas antiguas de cada COMBINACION DE HECHOS, con lo que la fila muestra ya resuelto (fase, destino y documentos bloqueantes que faltan).

El top-N es por combinacion y no por grupo porque el grupo lo decide TypeScript. Y alcanza: el bucket es funcion de esos tres booleanos (cinco hasta 20261005190000), asi que el top-N de un grupo esta contenido en la union de los top-N de sus combinaciones. El order by del row_number() es el mismo con el que el llamante ordena cada grupo — si divergieran, el recorte dejaria afuera filas que si habia que mostrar.

Cota: 4 combinaciones alcanzables x p_limit. Con el 20 del llamante, 80 filas en el peor caso, contra db-max-rows = 1000.

La pildora de cada grupo NO sale de contar estas filas: sale de logistics_inbox_summary(), que cuenta todo el alcance. Contar lo que se ve y presentarlo como total es el error que ChainGroupHeader ya documenta.

SECURITY INVOKER, igual que las otras dos.';

REVOKE ALL ON FUNCTION public.logistics_inbox_rows(boolean, date, integer, integer) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.logistics_inbox_rows(boolean, date, integer, integer) FROM anon;
GRANT ALL ON FUNCTION public.logistics_inbox_rows(boolean, date, integer, integer) TO authenticated;
GRANT ALL ON FUNCTION public.logistics_inbox_rows(boolean, date, integer, integer) TO service_role;

-- -----------------------------------------------------------------------------
-- 4. El aviso de plazo de tributos: sin las DUI ya pagadas, y programado
-- -----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.notify_customs_tax_due()
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare
  v_warn_days int;
  v_decl      record;
  v_profile   record;
  v_days      int;
  v_title     text;
  v_body      text;
begin
  select logistics_tax_due_warn_days into v_warn_days
    from public.app_settings where id = 1;
  v_warn_days := coalesce(v_warn_days, 2);

  -- Papelera (§2.2): un vehículo en la papelera no cuenta en la DUI, y una DUI
  -- que sólo ampara vehículos de la papelera no se notifica. Una DUI ya pagada
  -- tampoco (ver el último predicado del where).
  for v_decl in
    select d.id,
           d.dui_number,
           d.tax_due_date,
           (select count(*) from public.customs_declaration_vehicles cdv
              join public.vehicles v on v.id = cdv.vehicle_id and v.deleted_at is null
             where cdv.declaration_id = d.id and cdv.removed_at is null) as vehicle_count
      from public.customs_declarations d
     where d.tax_due_date is not null
       and d.tax_due_date <= current_date + v_warn_days
       and d.tax_due_date >= current_date - 30      -- cola de vencidos, ver cabecera
       and exists (
         select 1 from public.customs_declaration_vehicles cdv
           join public.vehicles v on v.id = cdv.vehicle_id and v.deleted_at is null
          where cdv.declaration_id = d.id and cdv.removed_at is null
       )
       -- «Pagada» NO se escribe acá: es el veredicto de logistics_customs_tax_status(),
       -- la única definición del proyecto (la misma que lee la tabla de declaraciones,
       -- el badge de la sidebar y la clave «Tributos pagados» de la fase). Hasta
       -- 20261005190000 este aviso no miraba el pago y habría insistido por una DUI ya
       -- pagada. El coalesce no es cosmético: si la función no devolviera fila, la DUI
       -- sigue avisando; una DUI nunca se da por pagada por ausencia de dato.
       and coalesce(
             (select s.status
                from public.logistics_customs_tax_status(array[d.id]) s
               limit 1),
             'sin-pago') <> 'pagado'
  loop
    v_days := v_decl.tax_due_date - current_date;

    if v_days < 0 then
      v_title := 'Plazo de tributos VENCIDO';
      v_body  := 'La declaración ' || coalesce(v_decl.dui_number, 'sin número de DUI') ||
                 ' venció su plazo de pago de tributos hace ' || abs(v_days) ||
                 ' día(s). Ampara ' || v_decl.vehicle_count || ' vehículo(s).';
    elsif v_days = 0 then
      v_title := 'Los tributos vencen hoy';
      v_body  := 'La declaración ' || coalesce(v_decl.dui_number, 'sin número de DUI') ||
                 ' vence hoy su plazo de pago de tributos. Ampara ' ||
                 v_decl.vehicle_count || ' vehículo(s).';
    else
      v_title := 'Tributos por vencer';
      v_body  := 'La declaración ' || coalesce(v_decl.dui_number, 'sin número de DUI') ||
                 ' vence su plazo de pago de tributos en ' || v_days ||
                 ' día(s). Ampara ' || v_decl.vehicle_count || ' vehículo(s).';
    end if;

    -- Ventana de 24 h: sobre un plazo legal de 3 días hábiles, un recordatorio
    -- diario es exactamente la cadencia útil — más seguido es acoso, menos
    -- seguido se pierde el plazo.
    for v_profile in
      select id from public.profiles
      where role in ('admin','owner') and is_active and not is_blocked
    loop
      if not exists (
        select 1 from public.notifications
        where recipient_id = v_profile.id
          and type         = 'customs_tax_due'
          and ref_id       = v_decl.id
          and created_at   > now() - interval '24 hours'
      ) then
        insert into public.notifications
          (recipient_id, type, title, body, ref_table, ref_id)
        values (
          v_profile.id, 'customs_tax_due', v_title, v_body,
          'customs_declarations', v_decl.id
        );
      end if;
    end loop;
  end loop;
end;
$function$;

ALTER FUNCTION "public"."notify_customs_tax_due"() OWNER TO "postgres";
COMMENT ON FUNCTION "public"."notify_customs_tax_due"() IS 'Trabajo de pg_cron (logistics-customs-tax-due, diario, username=postgres). Fan-out sobre toda la base. Avisa del plazo de pago de tributos de una DUI (customs_tax_due, ref_table customs_declarations): la que vence dentro de logistics_tax_due_warn_days o venció hace menos de 30 dias, con algun vehiculo vivo, y que logistics_customs_tax_status() NO da por «pagado» (la unica definicion de «pagada»). Destinatarios: dueño y admin activos y no bloqueados, POR ROL — se revisan en el paso que abre Logistica por clave. Reprogramada por 20261005190000 (la politica del 2026-09-23 la habia dejado sin job en las migraciones). Sin EXECUTE para authenticated desde 20260806290000. NO concederle EXECUTE a un rol de aplicacion.';

REVOKE ALL ON FUNCTION "public"."notify_customs_tax_due"() FROM PUBLIC;
REVOKE ALL ON FUNCTION "public"."notify_customs_tax_due"() FROM "anon";
GRANT ALL ON FUNCTION "public"."notify_customs_tax_due"() TO "service_role";

-- Diario, 08:40 hora Bolivia (12:40 UTC), después de los de demora (12:20 y 12:25). Un recordatorio
-- diario es la cadencia útil sobre un plazo legal de 3 días hábiles (ver el cuerpo). `cron.schedule`
-- hace upsert por nombre: aplicarla de nuevo, o sobre una base donde el job siguiera programado, no lo
-- duplica.
SELECT cron.schedule(
  'logistics-customs-tax-due',
  '40 12 * * *',
  $$SELECT public.notify_customs_tax_due();$$
);

-- -----------------------------------------------------------------------------
-- 5. El aviso de llegada estimada de embarque se retira
-- -----------------------------------------------------------------------------
-- Idempotente: en producción no se sabe si el job seguía programado (las migraciones desde el squash no
-- lo programan). Se desprograma por nombre y por comando, antes de borrar la función que llama.
DO $$
DECLARE
  v_job bigint;
BEGIN
  FOR v_job IN
    SELECT jobid FROM cron.job
     WHERE jobname = 'logistics-shipment-eta'
        OR command ILIKE '%notify_shipment_eta_due%'
  LOOP
    PERFORM cron.unschedule(v_job);
  END LOOP;
END $$;

DROP FUNCTION IF EXISTS public.notify_shipment_eta_due();

COMMENT ON COLUMN "public"."app_settings"."logistics_eta_warn_days" IS 'SIN USO desde 20261005190000: era la anticipación de notify_shipment_eta_due(), el aviso de llegada estimada de embarque, que se retiró (la llegada estimada vive en vehicle_transport.eta y no genera aviso). La columna se conserva; borrarla es otro paso.';

-- -----------------------------------------------------------------------------
-- 6. La papelera deja de leer `shipment_vehicles` (congelada) para decir «en un embarque»
-- -----------------------------------------------------------------------------
-- Mismos cuerpos de 20261002380000 (_trash_preview) y 20260918170000 (trash_bulk_candidates); cambia
-- sólo la condición de «en un embarque». Código y texto de la advertencia no cambian.

CREATE OR REPLACE FUNCTION "public"."_trash_preview"("p_roots" "jsonb") RETURNS "jsonb"
    LANGUAGE "plpgsql" STABLE SECURITY DEFINER
    SET "search_path" TO 'public'
    AS $$
declare
  v_roots jsonb;
  v_elem jsonb;
  v_origin text;
  v_id uuid;
  v_root_obj jsonb;
  v_out jsonb := '[]'::jsonb;
  v_exists boolean;
  v_already_trashed boolean;
  v_blockers jsonb;
  v_warnings jsonb;
  v_quotes jsonb;
  v_links jsonb;
  v_allowed boolean;
  v_travel_ids uuid[];
begin
  -- dedupe por (origin,id), preservando el primero
  select coalesce(jsonb_agg(d.elem), '[]'::jsonb) into v_roots
    from (
      select distinct on (elem->>'origin', elem->>'id') elem
        from jsonb_array_elements(p_roots) elem
       order by elem->>'origin', elem->>'id'
    ) d;

  select coalesce(array_agg(quote_id), '{}') into v_travel_ids
    from public._trash_traveling_quote_ids(v_roots);

  for v_elem in select * from jsonb_array_elements(v_roots)
  loop
    v_origin := v_elem->>'origin';
    v_id := (v_elem->>'id')::uuid;
    v_blockers := '[]'::jsonb;
    v_warnings := '[]'::jsonb;
    v_quotes := '[]'::jsonb;
    v_links := '[]'::jsonb;
    -- se resetean en CADA vuelta: si no, una raíz inexistente hereda el
    -- v_exists/v_already_trashed de la vuelta anterior (SELECT INTO sobre
    -- cero filas no toca la variable, la deja con lo que tenía)
    v_exists := false;
    v_already_trashed := false;

    if v_origin = 'usa' then
      select true, (deleted_at is not null) into v_exists, v_already_trashed
        from public.vehicles where id = v_id;
    elsif v_origin = 'china' then
      select true, (deleted_at is not null) into v_exists, v_already_trashed
        from public.catalog_vehicles where id = v_id;
    elsif v_origin = 'oficina' then
      select true, (deleted_at is not null) into v_exists, v_already_trashed
        from public.office_vehicles where id = v_id;
    else
      v_exists := false;
    end if;

    if not coalesce(v_exists, false) then
      v_blockers := v_blockers || jsonb_build_array(jsonb_build_object(
        'code', 'no_encontrado', 'message', 'No se encontró ese vehículo.'));
    elsif v_already_trashed then
      v_blockers := v_blockers || jsonb_build_array(jsonb_build_object(
        'code', 'ya_en_papelera', 'message', 'Ya está en la papelera.'));
    else
      -- cotizaciones atribuidas a esta raíz, entre las que viajarían
      select coalesce(jsonb_agg(jsonb_build_object(
               'id', q.id, 'kind', q.kind, 'status', q.status,
               'lead_id', q.lead_id, 'import_source', q.import_source,
               'has_invoice', exists(select 1 from public.quote_invoices qi where qi.quote_id = q.id)
             )), '[]'::jsonb)
        into v_quotes
        from public.quotes q
       where q.id = any(v_travel_ids)
         and ((v_origin = 'usa' and q.vehicle_id = v_id)
              or (v_origin = 'china' and q.catalog_vehicle_id = v_id)
              or (v_origin = 'oficina' and q.office_vehicle_id = v_id));

      -- BLOQUEO DURO: comprobante emitido (incluso anulado)
      if exists (select 1 from jsonb_array_elements(v_quotes) qq where (qq->>'has_invoice')::boolean) then
        v_blockers := v_blockers || jsonb_build_array(jsonb_build_object(
          'code', 'comprobante_emitido',
          'message', 'Una cotización de este vehículo ya tiene un comprobante emitido. No se puede mandar a la papelera.'));
      end if;

      -- ADVERTENCIA: final activa (venta) — cuenta y clientes distintos
      declare
        v_final_count int;
        v_final_leads int;
      begin
        select count(*), count(distinct qq->>'lead_id')
          into v_final_count, v_final_leads
          from jsonb_array_elements(v_quotes) qq
         where qq->>'kind' = 'final' and qq->>'status' = 'active';
        if v_final_count > 0 then
          v_warnings := v_warnings || jsonb_build_array(jsonb_build_object(
            'code', 'final_activa', 'count', v_final_count, 'distinct_leads', v_final_leads,
            'message', format(
              'Este vehículo tiene %s venta(s) registrada(s) (cotización final) para %s cliente(s) distinto(s). Durante 30 días sale de Finanzas y de la ficha del cliente; después se borra definitivamente.',
              v_final_count, v_final_leads)));
        end if;
      end;

      if v_origin = 'usa' then
        if exists (select 1 from public.sales where vehicle_id = v_id and deleted_at is null) then
          v_warnings := v_warnings || jsonb_build_array(jsonb_build_object(
            'code', 'venta_registrada', 'message', 'Este vehículo tiene una venta registrada (tabla de ventas). La cobranza pendiente puede subir mientras esté en la papelera.'));
        end if;

        declare v_pay_count int;
        begin
          select count(*) into v_pay_count from public.vehicle_payments where vehicle_id = v_id and deleted_at is null;
          if v_pay_count > 0 then
            v_warnings := v_warnings || jsonb_build_array(jsonb_build_object(
              'code', 'pagos_vivos', 'count', v_pay_count,
              'message', format('Este vehículo tiene %s pago(s) registrado(s). Salen de /finanzas durante 30 días.', v_pay_count)));
          end if;
        end;

        if exists (select 1 from public.vehicle_reservations where vehicle_id = v_id and status = 'confirmed') then
          v_warnings := v_warnings || jsonb_build_array(jsonb_build_object(
            'code', 'reserva_confirmada', 'message', 'Este vehículo tiene una reserva confirmada.'));
        end if;

        -- «En un embarque» (desde 20261005190000): tiene referencia de embarque
        -- (vehicle_transport.booking_reference, la clave del grupo de
        -- /logistica/embarques) y está EN CURSO (fase no final). Hasta entonces miraba la
        -- tabla de embarques por vehículo, que quedó congelada en el paso de Embarques: un
        -- vehículo que estaba en un embarque al congelarse llevaba este aviso para siempre.
        if exists (select 1
                     from public.vehicle_transport vt
                     join public.vehicles vv on vv.id = vt.vehicle_id
                     join public.vehicle_states vst on vst.id = vv.current_state_id
                    where vt.vehicle_id = v_id
                      and nullif(btrim(vt.booking_reference), '') is not null
                      and not vst.is_final) then
          v_warnings := v_warnings || jsonb_build_array(jsonb_build_object(
            'code', 'embarque_activo', 'message', 'Este vehículo está en un embarque activo.'));
        end if;

        if exists (select 1 from public.customs_declaration_vehicles where vehicle_id = v_id and removed_at is null) then
          v_warnings := v_warnings || jsonb_build_array(jsonb_build_object(
            'code', 'dui_activa', 'message', 'Este vehículo está amparado por una DUI activa.'));
        end if;

        -- repuestos en curso (B11, docs/papelera-vehiculos.md §7): un ítem de
        -- su proyecto en una fase no final y fuera de stock. Derivado, sin
        -- bandera guardada: cuando el último ítem llega a una fase final (o a
        -- stock) el aviso desaparece solo.
        declare
          c_parts_named constant int := 3;
          v_parts_count int;
          v_parts_names text[];
          v_parts_summary text;
        begin
          select count(*), coalesce((array_agg(o.label order by o.created_at, o.id))[1:c_parts_named], '{}')
            into v_parts_count, v_parts_names
            from (
              select pi.id, pi.created_at,
                     left(btrim(pi.description), 60)
                       || case when length(btrim(pi.description)) > 60 then '…' else '' end
                       || ' (' || ps.name || ')' as label
                from public.part_projects pp
                join public.part_items pi on pi.project_id = pp.id
                join public.part_states ps on ps.id = pi.current_state_id
               where pp.vehicle_id = v_id
                 and pi.surplus_at is null
                 and not ps.is_final
            ) o;

          if v_parts_count > 0 then
            if v_parts_count > c_parts_named then
              v_parts_summary := array_to_string(v_parts_names, ', ') || ' y ' || (v_parts_count - c_parts_named) || ' más';
            elsif cardinality(v_parts_names) > 1 then
              v_parts_summary := array_to_string(v_parts_names[1:cardinality(v_parts_names) - 1], ', ')
                                 || ' y ' || v_parts_names[cardinality(v_parts_names)];
            else
              v_parts_summary := v_parts_names[1];
            end if;
            v_warnings := v_warnings || jsonb_build_array(jsonb_build_object(
              'code', 'repuestos_en_curso', 'count', v_parts_count, 'summary', v_parts_summary,
              'message', format(
                'Este vehículo tiene %s repuesto(s) en curso: %s. Su proyecto de repuestos no se esconde: mientras el vehículo esté en la papelera se ve como «Vehículo no disponible», y si se purga queda como vehículo externo.',
                v_parts_count, v_parts_summary)));
          end if;
        end;

        -- vínculos que se cortarían
        if exists (select 1 from public.vehicle_leads where vehicle_id = v_id and is_active) then
          v_links := v_links || jsonb_build_array(jsonb_build_object('kind', 'vehicle_leads'));
        end if;
      elsif v_origin = 'oficina' then
        if exists (select 1 from public.office_vehicles where id = v_id and reserved_for_lead_id is not null) then
          v_links := v_links || jsonb_build_array(jsonb_build_object('kind', 'reserved_for_lead_id'));
        end if;
      end if;

      if exists (select 1 from public.opportunities where vehicle_id = v_id and deleted_at is null) then
        v_links := v_links || jsonb_build_array(jsonb_build_object('kind', 'opportunities'));
      end if;
    end if;

    v_allowed := jsonb_array_length(v_blockers) = 0;

    v_root_obj := jsonb_build_object(
      'origin', v_origin, 'id', v_id, 'exists', coalesce(v_exists, false),
      'allowed', v_allowed, 'blockers', v_blockers, 'warnings', v_warnings,
      'quotes', v_quotes, 'links', v_links);

    v_out := v_out || jsonb_build_array(v_root_obj);
  end loop;

  return jsonb_build_object('roots', v_out, 'fingerprint', md5(v_out::text));
end;
$$;

ALTER FUNCTION "public"."_trash_preview"("p_roots" "jsonb") OWNER TO "postgres";
COMMENT ON FUNCTION "public"."_trash_preview"("p_roots" "jsonb") IS 'El cálculo real de docs/papelera-vehiculos.md §7: bloqueos, advertencias, cotizaciones que viajarían y vínculos que se cortarían, por raíz — más una huella (md5) para el control optimista de trash_vehicles (§3). Recalculado siempre adentro del escritor: la UI nunca es la fuente de verdad. Advertencia `repuestos_en_curso` (B11): el vehículo de USA tiene un proyecto con un ítem en una fase no final y fuera de stock; nombra hasta tres repuestos con su fase. Interna: sin GRANT a authenticated (el envoltorio público es trash_preview). Advertencia `embarque_activo`: desde 20261005190000 es tener referencia de embarque en vehicle_transport y estar en curso (fase no final); ya no lee shipment_vehicles.';

REVOKE ALL ON FUNCTION "public"."_trash_preview"("jsonb") FROM PUBLIC;
REVOKE ALL ON FUNCTION "public"."_trash_preview"("jsonb") FROM "anon";

CREATE OR REPLACE FUNCTION public.trash_bulk_candidates(p_origin text)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE
 SECURITY DEFINER
 SET search_path TO 'public'
AS $$
declare
  -- Márgenes de docs/papelera-vehiculos.md §9 (única fuente: ver cabecera).
  c_max_roots              constant int := 200;
  c_recently_restored_days constant int := 90;
  -- USA (§9.1)
  c_usa_auction_days  constant int := 45;
  c_usa_created_days  constant int := 60;
  c_usa_quote_days    constant int := 45;
  c_usa_activity_days constant int := 45;
  c_usa_scrape_days   constant int := 30;
  -- China (§9.2)
  c_china_quote_days   constant int := 180;
  c_china_contact_days constant int := 90;
  c_china_created_days constant int := 180;
  -- Oficina (§9.3)
  c_oficina_quote_days   constant int := 90;
  c_oficina_updated_days constant int := 90;
  c_oficina_contact_days constant int := 90;

  v_role public.user_role;
  v_min_logistics_sort int;
  v_candidates jsonb := '[]'::jsonb;
  v_preview_roots jsonb;
  v_preview jsonb;
  v_allowed_ids uuid[];
  v_total int;
  v_truncated boolean;
  v_out jsonb;
  v_margins jsonb;
begin
  perform public.assert_authenticated();
  perform public.assert_not_blocked();
  v_role := public.get_my_role();
  if v_role not in ('admin', 'owner') then
    raise exception 'Solo admin/owner pueden pedir candidatos de borrado por lotes';
  end if;

  if p_origin not in ('usa', 'china', 'oficina') then
    raise exception 'origen inválido: %', p_origin;
  end if;

  if p_origin = 'usa' then
    v_margins := jsonb_build_object(
      'max_roots', c_max_roots, 'recently_restored_days', c_recently_restored_days,
      'auction_days', c_usa_auction_days, 'created_days', c_usa_created_days,
      'quote_days', c_usa_quote_days, 'activity_days', c_usa_activity_days,
      'scrape_days', c_usa_scrape_days);

    -- U3 es por banderas, no por nombres (§9.1): la primera fase de logística
    -- ordenada por sort_order. Si no hay ninguna configurada, el criterio no
    -- puede decidir "antes de la primera fase" y sólo queda la rama is_final
    -- — regla 1 (un dato faltante nunca habilita) aplicada a la config, no
    -- sólo a la fila.
    select min(sort_order) into v_min_logistics_sort
      from public.vehicle_states where is_logistics_phase;

    with recently_restored as (
      select (r->>'id')::uuid as id
        from public.trash_batches tb, jsonb_array_elements(tb.summary->'roots') r
       where tb.status = 'restored'
         and tb.restored_at >= now() - make_interval(days => c_recently_restored_days)
         and r->>'origin' = 'usa'
    ),
    matched as (
      select v.id, v.name, v.lot, v.platform, v.auction_end_at, v.created_at
        from public.vehicles v
        left join public.vehicle_states cs on cs.id = v.current_state_id
       where v.deleted_at is null
         and v.id not in (select id from recently_restored)
         -- U1: sin fecha, nunca candidato (isAuctionOver() con margen)
         and v.auction_end_at is not null
         and v.auction_end_at < now() - make_interval(days => c_usa_auction_days)
         -- U2
         and v.created_at < now() - make_interval(days => c_usa_created_days)
         -- U3: nunca entró a una fase de logística, y la actual es anterior a
         -- la primera fase de logística o es final. cs.id is not null exige
         -- current_state_id no nulo (regla 1).
         and cs.id is not null
         and not exists (
               select 1 from public.vehicle_state_history vsh
               join public.vehicle_states vs2 on vs2.id = vsh.to_state_id
              where vsh.vehicle_id = v.id and vs2.is_logistics_phase)
         and ((v_min_logistics_sort is not null and cs.sort_order < v_min_logistics_sort)
              or cs.is_final)
         -- U4: sin cliente
         and v.current_lead_id is null
         and not exists (select 1 from public.vehicle_leads vl where vl.vehicle_id = v.id and vl.is_active)
         -- U5: sin plata
         and not exists (select 1 from public.vehicle_payments vp where vp.vehicle_id = v.id and vp.deleted_at is null)
         and not exists (select 1 from public.vehicle_expenses ve where ve.vehicle_id = v.id and ve.deleted_at is null)
         and not exists (select 1 from public.vehicle_reservations vr where vr.vehicle_id = v.id and vr.status in ('pending', 'confirmed'))
         and not exists (select 1 from public.sales s where s.vehicle_id = v.id and s.deleted_at is null)
         -- U6: ninguna final (cualquier estado); ninguna cotización reciente
         and not exists (select 1 from public.quotes q where q.vehicle_id = v.id and q.deleted_at is null and q.kind = 'final')
         and not exists (select 1 from public.quotes q where q.vehicle_id = v.id and q.deleted_at is null and q.created_at > now() - make_interval(days => c_usa_quote_days))
         -- U7: sin huella logística. «En un embarque» (desde 20261005190000) es tener
         -- referencia de embarque en vehicle_transport y estar en curso (fase no final;
         -- `cs` es la fase actual, que U3 ya exige no nula). La tabla de embarques por
         -- vehículo quedó congelada en el paso de Embarques y ya no cuenta.
         and not exists (select 1 from public.vehicle_transport vt
                          where vt.vehicle_id = v.id
                            and nullif(btrim(vt.booking_reference), '') is not null
                            and not cs.is_final)
         and not exists (select 1 from public.customs_declaration_vehicles cdv where cdv.vehicle_id = v.id and cdv.removed_at is null)
         and not exists (select 1 from public.vehicle_documents vd where vd.vehicle_id = v.id and vd.deleted_at is null)
         -- U8: sin actividad reciente
         and not exists (select 1 from public.vehicle_follow_ups vf where vf.vehicle_id = v.id and vf.deleted_at is null and vf.happened_at > now() - make_interval(days => c_usa_activity_days))
         and not exists (select 1 from public.vehicle_interests vi where vi.vehicle_id = v.id and vi.updated_at > now() - make_interval(days => c_usa_activity_days))
         and not exists (select 1 from public.chat_messages cm where cm.vehicle_id = v.id and cm.deleted_at is null and cm.created_at > now() - make_interval(days => c_usa_activity_days))
         and coalesce(v.last_scraped_at, v.created_at) < now() - make_interval(days => c_usa_scrape_days)
    )
    select coalesce(jsonb_agg(jsonb_build_object(
             'origin', 'usa', 'id', m.id, 'label', m.name,
             'identity', coalesce(m.platform::text, '') || ' · ' || m.lot,
             'reason', format(
               'Subasta terminada hace %s días; cargado hace %s días. Sin cliente, pagos, cotizaciones recientes ni huella logística.',
               (current_date - m.auction_end_at::date), (current_date - m.created_at::date))
           ) order by m.created_at asc), '[]'::jsonb)
      into v_candidates
      from matched m;

  elsif p_origin = 'china' then
    v_margins := jsonb_build_object(
      'max_roots', c_max_roots, 'recently_restored_days', c_recently_restored_days,
      'quote_days', c_china_quote_days, 'contact_days', c_china_contact_days,
      'created_days', c_china_created_days);

    with recently_restored as (
      select (r->>'id')::uuid as id
        from public.trash_batches tb, jsonb_array_elements(tb.summary->'roots') r
       where tb.status = 'restored'
         and tb.restored_at >= now() - make_interval(days => c_recently_restored_days)
         and r->>'origin' = 'china'
    ),
    matched as (
      select cv.id, cv.description, cv.brand, cv.created_at
        from public.catalog_vehicles cv
       where cv.deleted_at is null
         and cv.id not in (select id from recently_restored)
         -- C1: un modelo activo nunca es candidato, tenga la edad que tenga
         and cv.is_active = false
         -- C2
         and cv.is_public = false
         -- C3/C4
         and not exists (select 1 from public.quotes q where q.catalog_vehicle_id = cv.id and q.deleted_at is null and q.kind = 'final')
         and not exists (select 1 from public.quotes q where q.catalog_vehicle_id = cv.id and q.deleted_at is null and q.created_at > now() - make_interval(days => c_china_quote_days))
         -- C5
         and not exists (select 1 from public.web_contact_requests wcr where wcr.catalog_vehicle_id = cv.id and wcr.created_at > now() - make_interval(days => c_china_contact_days))
         -- C6 (updated_at NO se usa: §9.2, el recálculo masivo de precio público escribe todas las filas)
         and cv.created_at < now() - make_interval(days => c_china_created_days)
    )
    select coalesce(jsonb_agg(jsonb_build_object(
             'origin', 'china', 'id', m.id, 'label', m.description,
             'identity', coalesce(m.brand, ''),
             'reason', format(
               'Inactivo y fuera de la vitrina hace %s días. Sin cotizaciones ni contactos recientes.',
               (current_date - m.created_at::date))
           ) order by m.created_at asc), '[]'::jsonb)
      into v_candidates
      from matched m;

  else -- oficina
    v_margins := jsonb_build_object(
      'max_roots', c_max_roots, 'recently_restored_days', c_recently_restored_days,
      'quote_days', c_oficina_quote_days, 'updated_days', c_oficina_updated_days,
      'contact_days', c_oficina_contact_days);

    with recently_restored as (
      select (r->>'id')::uuid as id
        from public.trash_batches tb, jsonb_array_elements(tb.summary->'roots') r
       where tb.status = 'restored'
         and tb.restored_at >= now() - make_interval(days => c_recently_restored_days)
         and r->>'origin' = 'oficina'
    ),
    matched as (
      select o.id, o.title, o.plate, o.vin, o.updated_at
        from public.office_vehicles o
       where o.deleted_at is null
         and o.id not in (select id from recently_restored)
         -- O1: available/reserved/sold nunca — sólo withdrawn
         and o.status = 'withdrawn'
         -- O2
         and o.is_active = false
         and o.is_public = false
         -- O3
         and o.reserved_for_lead_id is null
         and o.sold_at is null
         -- O4
         and not exists (select 1 from public.quotes q where q.office_vehicle_id = o.id and q.deleted_at is null and q.kind = 'final')
         and not exists (select 1 from public.quotes q where q.office_vehicle_id = o.id and q.deleted_at is null and q.created_at > now() - make_interval(days => c_oficina_quote_days))
         -- O5: acá sí sirve updated_at, no hay recálculo masivo que lo pise
         and o.updated_at < now() - make_interval(days => c_oficina_updated_days)
         and o.created_at < now() - make_interval(days => c_oficina_updated_days)
         -- O6
         and not exists (select 1 from public.web_contact_requests wcr where wcr.office_vehicle_id = o.id and wcr.created_at > now() - make_interval(days => c_oficina_contact_days))
    )
    select coalesce(jsonb_agg(jsonb_build_object(
             'origin', 'oficina', 'id', m.id, 'label', m.title,
             'identity', coalesce(m.plate, m.vin, ''),
             'reason', format(
               'Retirada de plaza, sin movimiento hace %s días. Sin cotizaciones ni contactos recientes.',
               (current_date - m.updated_at::date))
           ) order by m.updated_at asc), '[]'::jsonb)
      into v_candidates
      from matched m;
  end if;

  -- Filtro final de §7, SIN opción de forzarlo (ver cabecera): una sola
  -- llamada a _trash_preview sobre todo lo que matcheó, se descarta lo que
  -- tenga blockers o warnings.
  v_total := coalesce(jsonb_array_length(v_candidates), 0);
  if v_total > 0 then
    select jsonb_agg(jsonb_build_object('origin', c->>'origin', 'id', c->>'id'))
      into v_preview_roots
      from jsonb_array_elements(v_candidates) c;

    v_preview := public._trash_preview(v_preview_roots);

    select array_agg((r->>'id')::uuid)
      into v_allowed_ids
      from jsonb_array_elements(v_preview->'roots') r
     where (r->>'allowed')::boolean and jsonb_array_length(r->'warnings') = 0;

    select coalesce(jsonb_agg(t.c order by t.ord), '[]'::jsonb)
      into v_candidates
      from jsonb_array_elements(v_candidates) with ordinality as t(c, ord)
     where (t.c->>'id')::uuid = any(coalesce(v_allowed_ids, '{}'::uuid[]));
  end if;

  -- Tope de 200 raíces por lote (regla general de §9), aplicado DESPUÉS del
  -- filtro de §7: "más de 200 candidatos" cuenta candidatos de verdad.
  v_total := coalesce(jsonb_array_length(v_candidates), 0);
  v_truncated := v_total > c_max_roots;

  select coalesce(jsonb_agg(t.c order by t.ord), '[]'::jsonb)
    into v_out
    from jsonb_array_elements(v_candidates) with ordinality as t(c, ord)
   where t.ord <= c_max_roots;

  return jsonb_build_object(
    'origin', p_origin, 'generated_at', now(), 'margins', v_margins,
    'total_matched', v_total, 'truncated', v_truncated, 'candidates', v_out);
end;
$$;

ALTER FUNCTION "public"."trash_bulk_candidates"("text") OWNER TO "postgres";
COMMENT ON FUNCTION "public"."trash_bulk_candidates"("text") IS 'Candidatos automáticos para borrado por lotes (docs/papelera-vehiculos.md §9, etapa 8): sólo lectura, nunca marca nada. Aplica los criterios numerados por origen (todos a la vez, un dato faltante nunca habilita), excluye lo restaurado en los últimos 90 días, filtra de nuevo con _trash_preview para que nada con un bloqueo o advertencia de §7 pueda colarse (sin opción de forzarlo), y corta en 200. Devuelve también los márgenes vigentes (`margins`) para que la UI los muestre tal cual. El borrado real sigue yendo por trash_vehicles(roots, ''bulk'', …). Sólo admin/owner (§10). U7 (huella logística) cuenta una referencia de embarque en vehicle_transport con el vehículo en curso, no shipment_vehicles (congelada) — desde 20261005190000.';

REVOKE ALL ON FUNCTION "public"."trash_bulk_candidates"("text") FROM PUBLIC;
REVOKE ALL ON FUNCTION "public"."trash_bulk_candidates"("text") FROM "anon";
GRANT ALL ON FUNCTION "public"."trash_bulk_candidates"("text") TO "authenticated";
GRANT ALL ON FUNCTION "public"."trash_bulk_candidates"("text") TO "service_role";

COMMIT;
