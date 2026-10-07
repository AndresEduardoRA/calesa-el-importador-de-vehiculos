-- =============================================================================
-- 20260908120000 — La Bandeja deja de contar como vencida una DUI ya pagada
-- -----------------------------------------------------------------------------
-- Cierra la primera de las cuatro deudas de la fase G11 de
-- docs/logistica-redesign-v2.md.
--
-- EL BUG, que el código ya se denunciaba a sí mismo. `logistics_inbox_facts()`
-- (20260907180000) calculaba `customs_overdue` SOLO por fecha, con un comentario
-- que decía: «customs_declarations no tiene columna de pago, así que esto no se
-- apaga al pagar hasta que G8 lo derive de vehicle_expenses». G8 llegó
-- (20260908100000) y esta función nunca se revisó. Resultado: la misma DUI
-- aparecía en «Vencido en aduana» de la Bandeja mientras
-- /logistica/declaraciones la mostraba «Pagado el 12 jul» y el badge de la
-- sidebar ya la excluía. Tres superficies, dos respuestas.
--
-- EL ARREGLO ES REUSAR, NO REESCRIBIR. La condición de «pagada» tiene un solo
-- lugar en el proyecto —el `case` de logistics_customs_tax_status(), cuyo
-- COMMENT lo declara así— y acá se la consulta, no se la copia. Escribir un
-- segundo predicado equivalente habría arreglado el síntoma de hoy y garantizado
-- la próxima divergencia: son dos textos que hay que acordarse de cambiar
-- juntos.
--
-- QUÉ NO CAMBIA. Ni la firma ni las columnas (por eso alcanza un CREATE OR
-- REPLACE), ni las dos funciones que la envuelven —logistics_inbox_summary() y
-- logistics_inbox_rows() leen `customs_overdue` sin recalcularlo, así que
-- heredan el arreglo sin tocarse—, ni la regla de precedencia de los seis
-- buckets, que vive en TypeScript (lib/inbox-buckets.ts) y es su único lugar.
-- Lo que sí cambia de contenido es la PARTICIÓN: un vehículo cuya DUI está
-- pagada baja del grupo «vencido-aduana» al que le corresponda por el resto de
-- sus hechos. `pnpm verify:inbox` verifica esa partición y se actualizó con
-- este commit, incluido un borde nuevo que paga una DUI y vuelve a contar.
--
-- REGLA DE SECURITY DEFINER EN ESTE REPO: DEFINER sirve para decidir un
-- permiso, o para operar sobre una fila que el llamante nombró por id. Nunca
-- para devolver un conjunto que el llamante no nombró. Las dos funciones que se
-- componen acá son SECURITY INVOKER, así que el recorte del asesor lo sigue
-- aplicando la misma RLS que recorta las filas — sin una segunda definición de
-- «quién ve qué» (Decisión 7).
-- =============================================================================

BEGIN;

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
  tax as (
    -- El estado de pago de cada declaración visible, TAL CUAL lo decide G8.
    -- SECURITY INVOKER en las dos puntas, así que la RLS de
    -- customs_declaration_vehicles y vehicle_expenses recorta sola: el asesor
    -- ve SU denominador, con la misma definición que recorta sus filas.
    select s.declaration_id, s.status
      from public.logistics_customs_tax_status() s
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
    -- «Vencido en aduana»: vencido o venciendo hoy, Y TODAVÍA SIN PAGAR.
    --
    -- La condición de «pagada» NO se escribe acá: sale del `case` de
    -- logistics_customs_tax_status(), que es su único lugar en el proyecto
    -- (G8). Repetir el predicado sería la segunda definición que esa función
    -- existe para evitar, y es exactamente lo que producía el bug: la Bandeja
    -- metía en «Vencido en aduana» una DUI que /logistica/declaraciones pinta
    -- «Pagado el …» y que el badge de la sidebar ya no contaba.
    --
    -- El `<= p_today` se CONSERVA y es a propósito distinto del `< p_today` de
    -- logistics_customs_overdue_count(): el badge cuenta vencidas, la Bandeja
    -- incluye además las que vencen hoy —todavía se puede hacer algo—.
    --
    -- coalesce(..., 'sin-pago') no es defensa cosmética: si una declaración no
    -- llegara a la función de arriba, el vehículo tiene que seguir apareciendo.
    -- Una DUI nunca se marca pagada por ausencia de dato.
    (cd.tax_due_date is not null
     and cd.tax_due_date <= p_today
     and coalesce(t.status, 'sin-pago') <> 'pagado')        as customs_overdue,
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
  left join tax t                          on t.declaration_id = cd.id
  left join public.shipments sh            on sh.id = lv.active_shipment_id;
$$;

COMMENT ON FUNCTION public.logistics_inbox_facts(boolean, date, integer) IS
'Un renglon por vehiculo de la cadena con los HECHOS que la Bandeja del dia necesita, sin ninguna opinion sobre grupos: la regla de precedencia vive en lib/inbox-buckets.ts y es su unico lugar.

customs_overdue significa VENCIDO O VENCIENDO HOY Y TODAVIA SIN PAGAR. El estado de pago no se calcula aca: sale del case de logistics_customs_tax_status(), que es la unica definicion de «pagada» del proyecto (G8). Antes de G11 esta funcion miraba solo la fecha y metia en «Vencido en aduana» declaraciones que la pantalla de Declaraciones mostraba pagadas.

El <= p_today es deliberadamente distinto del < p_today de logistics_customs_overdue_count(): el badge cuenta vencidas, la Bandeja incluye tambien las que vencen hoy.

SECURITY INVOKER, sobre logistics_chain_scope(). Ver el COMMENT de esa funcion y el de logistics_customs_tax_status().';

COMMIT;
