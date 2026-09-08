-- =============================================================================
-- 20260907180000 — Bandeja del día: los HECHOS de la partición, en SQL
-- -----------------------------------------------------------------------------
-- Implementa la mitad de datos de la fase G6 de docs/logistica-redesign-v2.md
-- (§B.1) y hereda, sin reescribirla, la solución de escala que G4 dejó.
--
-- QUÉ VIVE ACÁ Y QUÉ NO. Acá viven los HECHOS sobre cada vehículo de la cadena:
-- si le falta un requisito BLOQUEANTE de su destino, si su declaración ya
-- venció, si su embarque sigue sin arribo confirmado, si tiene destino, y si su
-- fase está jubilada. Acá NO vive ningún grupo: la regla de precedencia que los
-- reparte en los cuatro grupos de la pantalla —y en los dos silenciosos— es
-- `INBOX_BUCKETS` / `assignInboxBucket()` en lib/inbox-buckets.ts, y es el
-- único lugar donde existe. Si algún día aparece un `case` de grupos en este
-- archivo, la partición pasó a tener dos dueños.
--
-- POR QUÉ UN RPC. Los conteos de los cuatro grupos son sobre TODO el alcance,
-- no sobre una página, y «bloqueado» exige mirar los documentos de cada
-- vehículo. Resolverlo en TypeScript sería un `.in('vehicle_id', <todo el
-- alcance>)`: el mismo 414 de §E.5 que G4 cerró (techo de ~8 KiB en la LÍNEA
-- DE REQUEST de nginx dentro de Kong; 208 uuids pasan, 209 no). Un `.rpc()`
-- viaja por POST con los argumentos en el body ⇒ request de tamaño constante y
-- conteo exacto a cualquier N. §E.5 lo pide con todas las letras: getDailyInbox
-- no debe copiar el patrón de `getAdminOperations` (200 ids × cinco `.in()`,
-- 92 % del techo).
--
-- REGLA DE SECURITY DEFINER EN ESTE REPO: DEFINER sirve para decidir un
-- permiso, o para operar sobre una fila que el llamante nombró por id. Nunca
-- para devolver un conjunto que el llamante no nombró. Las tres funciones de
-- abajo son SECURITY INVOKER y salen de logistics_chain_scope(), así que el
-- recorte del asesor lo aplica la MISMA vista que recorta las filas de La
-- cadena — no una segunda definición de «quién ve qué» (Decisión 7).
-- =============================================================================

BEGIN;

-- -----------------------------------------------------------------------------
-- 1. `logistics_inbox_facts()` — un renglón por vehículo, sin una sola opinión
-- -----------------------------------------------------------------------------
-- Insumo compartido de las dos funciones de abajo, por el mismo motivo por el
-- que existe logistics_chain_scope(): que el resumen que cuenta y las filas que
-- se muestran no puedan derivar a criterios distintos.
--
-- El universo es el de La cadena (`logistics_chain_scope()` sin filtros): las
-- 12 fases del tablero MÁS las 3 jubiladas. Las jubiladas entran a propósito y
-- se marcan `in_chain = false` en vez de excluirse, porque §E.1 decide que no
-- entren a ningún grupo VISIBLE, y esa decisión es de la regla de TypeScript,
-- no de esta query. Excluirlas acá escondería el caso en vez de contestarlo.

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
  is_blocked             boolean,
  customs_overdue        boolean,
  customs_declaration_id uuid,
  customs_dui_number     text,
  customs_tax_due_date   date,
  shipment_pending       boolean,
  shipment_id            uuid,
  shipment_reference     text,
  shipment_eta           timestamptz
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
    coalesce(m.docs, '{}'::text[])                          as missing_blocking_docs,
    (coalesce(cardinality(m.docs), 0) > 0)                  as is_blocked,
    -- «Vencido en aduana»: vencido o venciendo hoy. Mismo predicado por FECHA
    -- que el badge de Declaraciones (nav-badges.ts), con la misma limitación
    -- conocida: customs_declarations no tiene columna de pago, así que esto no
    -- se apaga al pagar hasta que G8 lo derive de vehicle_expenses
    -- (Decisión 6).
    (cd.tax_due_date is not null and cd.tax_due_date <= p_today)
                                                            as customs_overdue,
    cd.id,
    cd.dui_number,
    cd.tax_due_date,
    -- «Embarque por cerrar»: sin arribo confirmado y con la ETA ya dentro del
    -- plazo de aviso. Es el predicado de la rama `eta` de
    -- getUpcomingDeadlines() (`.is('arrived_at', null)` + la ventana
    -- logistics_eta_warn_days de app_settings), resuelto por VEHÍCULO en vez de
    -- por embarque, y sin su ventana hacia atrás de 30 días: recortar el pasado
    -- escondería justamente los embarques que más tarde llevan.
    -- La ETA se lleva al calendario de Bolivia antes de comparar, igual que
    -- boliviaDateKey() en TypeScript.
    (sh.id is not null
     and sh.arrived_at is null
     and sh.eta is not null
     and (sh.eta at time zone 'America/La_Paz')::date <= p_today + p_eta_warn_days)
                                                            as shipment_pending,
    sh.id,
    sh.reference,
    sh.eta
  from veh v
  join public.logistics_vehicles lv on lv.id = v.vehicle_id
  join public.vehicle_states vs     on vs.id = lv.current_state_id
  left join board b                 on b.id = lv.current_state_id
  left join next_phase np           on np.from_id = lv.current_state_id
  left join public.vehicle_states nb on nb.id = np.to_id
  left join missing m               on m.mv_id = lv.id
  left join public.customs_declarations cd on cd.id = lv.active_declaration_id
  left join public.shipments sh            on sh.id = lv.active_shipment_id;
$$;

ALTER FUNCTION public.logistics_inbox_facts(boolean, date, integer) OWNER TO postgres;

COMMENT ON FUNCTION public.logistics_inbox_facts(boolean, date, integer) IS
'Un renglon por vehiculo de la cadena logistica con los HECHOS que la Bandeja del dia necesita para clasificarlo: requisitos bloqueantes del destino que le faltan, si su declaracion vencio, si su embarque sigue sin arribo confirmado, su destino del camino feliz y si su fase esta jubilada.

NO decide ningun grupo. La regla de precedencia que reparte estos hechos en los cuatro grupos visibles y los dos silenciosos vive en un solo lugar, lib/inbox-buckets.ts (INBOX_BUCKETS / assignInboxBucket). Si aparece un case de grupos en esta funcion, la particion paso a tener dos duenos y el badge deja de cerrar con la pantalla.

Insumo compartido de logistics_inbox_summary() y logistics_inbox_rows(), por el mismo motivo por el que existe logistics_chain_scope(): que el resumen que cuenta y las filas que se muestran no puedan derivar a criterios distintos.

El CTE next_phase es el MISMO de logistics_chain_summary(), que espeja lib/next-phase.ts. G6 comparte la resolucion de destino siguiente con G4, no la forkea.

Las fases jubiladas entran y se marcan in_chain = false en vez de excluirse: §E.1 decide que no entren a ningun grupo visible, y esa decision es de la regla, no de esta query.

SECURITY INVOKER, como logistics_chain_scope(), de donde saca el conjunto — ver el COMMENT de esa funcion para la regla de DEFINER de este repo y para por que el ambito es un booleano.';

REVOKE ALL ON FUNCTION public.logistics_inbox_facts(boolean, date, integer) FROM PUBLIC;
GRANT ALL ON FUNCTION public.logistics_inbox_facts(boolean, date, integer) TO authenticated;
GRANT ALL ON FUNCTION public.logistics_inbox_facts(boolean, date, integer) TO service_role;

COMMIT;

BEGIN;

-- -----------------------------------------------------------------------------
-- 2. `logistics_inbox_summary()` — los conteos, exactos a cualquier N
-- -----------------------------------------------------------------------------
-- Un `group by` sobre CINCO booleanos. El espacio entero son 32 combinaciones y
-- solo 16 son alcanzables (bloqueado ⇒ tiene destino ⇒ está en la cadena), así
-- que devuelve una decena de filas por muchos vehículos que haya: no hay cota
-- que avisar ni recorte silencioso de `db-max-rows` que temer.
--
-- El llamante suma esas filas en los seis buckets con la MISMA
-- `assignInboxBucket()` que clasifica las filas visibles. Por eso esta función
-- devuelve los hechos y no los grupos: si devolviera grupos, habría dos
-- implementaciones de la regla y el badge podría discrepar de la pantalla que
-- lo explica.

CREATE OR REPLACE FUNCTION public.logistics_inbox_summary(
  p_scoped        boolean default true,
  p_today         date    default current_date,
  p_eta_warn_days integer default 3
) RETURNS TABLE (
  in_chain         boolean,
  has_next         boolean,
  is_blocked       boolean,
  customs_overdue  boolean,
  shipment_pending boolean,
  vehicle_count    bigint
)
LANGUAGE sql STABLE
AS $$
  select f.in_chain,
         f.has_next,
         f.is_blocked,
         f.customs_overdue,
         f.shipment_pending,
         count(*)::bigint
    from public.logistics_inbox_facts(p_scoped, p_today, p_eta_warn_days) f
   group by 1, 2, 3, 4, 5;
$$;

ALTER FUNCTION public.logistics_inbox_summary(boolean, date, integer) OWNER TO postgres;

COMMENT ON FUNCTION public.logistics_inbox_summary(boolean, date, integer) IS
'Los conteos de la Bandeja del dia (/logistica), agrupados por combinacion de hechos y no por grupo de la pantalla: el llamante los reparte en los seis buckets con assignInboxBucket(), la misma funcion que clasifica las filas, para que el badge no pueda discrepar de lo que la pantalla muestra.

Cinco booleanos ⇒ 32 combinaciones posibles y 16 alcanzables (bloqueado implica tener destino, que implica estar en la cadena): devuelve una decena de filas por muchos vehiculos que haya. El conteo es EXACTO a cualquier N y la request es de tamano constante, porque un .rpc() viaja por POST con los argumentos en el body — la leccion de §E.5 que G4 cerro.

Los cuatro grupos visibles suman el numero del subtitulo y el del badge de la sidebar; los dos silenciosos (fase jubilada, y sin nada pendiente) completan la particion sobre todo el alcance. Sin ellos la suma no cerraria contra La cadena y un vehiculo podria desaparecer sin que nadie lo note.

SECURITY INVOKER: los conteos del asesor los recorta la misma vista que recorta sus filas.';

REVOKE ALL ON FUNCTION public.logistics_inbox_summary(boolean, date, integer) FROM PUBLIC;
GRANT ALL ON FUNCTION public.logistics_inbox_summary(boolean, date, integer) TO authenticated;
GRANT ALL ON FUNCTION public.logistics_inbox_summary(boolean, date, integer) TO service_role;

COMMIT;

BEGIN;

-- -----------------------------------------------------------------------------
-- 3. `logistics_inbox_rows()` — las filas, acotadas por combinación de hechos
-- -----------------------------------------------------------------------------
-- POR QUÉ EL TOP-N ES POR COMBINACIÓN Y NO POR GRUPO. Porque el grupo lo decide
-- TypeScript. Y alcanza: como el bucket es FUNCIÓN de esos cinco booleanos, dos
-- vehículos de la misma combinación caen siempre en el mismo grupo, así que el
-- top-N de un grupo está contenido en la unión de los top-N de sus
-- combinaciones. El orden del `row_number()` es el mismo con el que el llamante
-- ordena cada grupo —antigüedad en la fase, desempatada por id— o el recorte
-- dejaría afuera filas que sí había que mostrar.
--
-- Cota: 16 combinaciones alcanzables × p_limit. Con el 20 del llamante son 320
-- filas en el peor caso, muy por debajo del `db-max-rows` = 1000 de PostgREST.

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
  is_blocked             boolean,
  customs_overdue        boolean,
  customs_declaration_id uuid,
  customs_dui_number     text,
  customs_tax_due_date   date,
  shipment_pending       boolean,
  shipment_id            uuid,
  shipment_reference     text,
  shipment_eta           timestamptz
)
LANGUAGE sql STABLE
AS $$
  select f.vehicle_id, f.lot, f.name, f.state_id, f.state_name, f.state_color,
         f.state_entered_at, f.in_chain, f.has_next, f.next_state_id,
         f.next_state_name, f.missing_blocking_docs, f.is_blocked, f.customs_overdue,
         f.customs_declaration_id, f.customs_dui_number, f.customs_tax_due_date,
         f.shipment_pending, f.shipment_id, f.shipment_reference, f.shipment_eta
    from (
      select ff.*,
             row_number() over (
               partition by ff.in_chain, ff.has_next, ff.is_blocked,
                            ff.customs_overdue, ff.shipment_pending
               order by ff.state_entered_at asc, ff.vehicle_id asc
             ) as rn
        from public.logistics_inbox_facts(p_scoped, p_today, p_eta_warn_days) ff
    ) f
   where f.rn <= greatest(p_limit, 1)
   order by f.state_entered_at asc, f.vehicle_id asc;
$$;

ALTER FUNCTION public.logistics_inbox_rows(boolean, date, integer, integer) OWNER TO postgres;

COMMENT ON FUNCTION public.logistics_inbox_rows(boolean, date, integer, integer) IS
'Las filas visibles de la Bandeja del dia: las p_limit mas antiguas de cada COMBINACION DE HECHOS, con lo que la fila muestra ya resuelto (fase, destino, documentos bloqueantes que faltan, DUI y embarque).

El top-N es por combinacion y no por grupo porque el grupo lo decide TypeScript. Y alcanza: el bucket es funcion de esos cinco booleanos, asi que el top-N de un grupo esta contenido en la union de los top-N de sus combinaciones. El order by del row_number() es el mismo con el que el llamante ordena cada grupo — si divergieran, el recorte dejaria afuera filas que si habia que mostrar.

Cota: 16 combinaciones alcanzables x p_limit. Con el 20 del llamante, 320 filas en el peor caso, contra db-max-rows = 1000.

La pildora de cada grupo NO sale de contar estas filas: sale de logistics_inbox_summary(), que cuenta todo el alcance. Contar lo que se ve y presentarlo como total es el error que ChainGroupHeader ya documenta.

SECURITY INVOKER, igual que las otras dos.';

REVOKE ALL ON FUNCTION public.logistics_inbox_rows(boolean, date, integer, integer) FROM PUBLIC;
GRANT ALL ON FUNCTION public.logistics_inbox_rows(boolean, date, integer, integer) TO authenticated;
GRANT ALL ON FUNCTION public.logistics_inbox_rows(boolean, date, integer, integer) TO service_role;

COMMIT;
