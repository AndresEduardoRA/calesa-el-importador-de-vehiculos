-- =============================================================================
-- 20260908100000 — Declaraciones: el estado de pago de tributos, derivado
-- -----------------------------------------------------------------------------
-- Implementa la parte de datos de la fase G8 de docs/logistica-redesign-v2.md
-- (pantalla «Declaraciones», §B.6) y la Decisión 6 (:203-247).
--
-- QUÉ RESUELVE. El prototipo pide que la columna «Plazo de tributos» diga
-- `Pagado el 12 jul`. `customs_declarations` NO tiene columna de pago, y la
-- Decisión 6 decidió que no la tenga: los tres datos ya viven en otro lado —el
-- comprobante en vehicle_documents del tipo «Comprobante de pago de tributos
-- aduaneros», y el monto y la fecha en vehicle_expenses de categoría
-- «Tributos aduaneros»— porque los tributos se calculan POR VEHÍCULO (GA, IVA
-- e ICE según CIF, cilindrada y antigüedad). Un total por DUI es una SUMA, no
-- un dato primario: guardarlo duplicaría el dato y lo dejaría desincronizado
-- en cuanto cambie la lista de vehículos amparados.
--
-- Esta migración NO agrega ninguna columna ni ninguna tabla. Solo pone la
-- derivación en SQL.
--
-- POR QUÉ EN SQL Y NO EN TYPESCRIPT. Por dos razones, y la segunda es la que
-- obliga:
--
--  1. ESCALA. Derivarlo en la app es declaraciones → sus vehículos → los
--     gastos de esos vehículos, o sea un `.in()` de seguimiento armado con
--     una lista de ids que nunca se acotó. Es el 414 de §E.5: el techo es el
--     buffer de ~8 KiB de la LÍNEA DE REQUEST de nginx dentro de Kong (medido:
--     208 uuids pasan, 209 dan `414 Request-URI Too Large`), y peor que el 414
--     es lo que pasa por debajo, donde `db-max-rows` trunca en silencio. Un
--     `.rpc()` viaja por POST con los argumentos en el BODY: request de tamaño
--     constante, y el techo deja de estar en el camino por construcción.
--
--  2. UNA SOLA DEFINICIÓN. La condición de «pagada» la necesitan tres
--     superficies —la tabla, la página de detalle y el badge de la sidebar—.
--     Repartida en TypeScript serían tres implementaciones que pueden
--     discrepar, y el badge diciendo «3 vencidas» mientras una de esas tres
--     filas muestra `Pagado el 12 jul` es exactamente el bug que esto evita.
--     Acá la regla es UN `case`, y las tres superficies lo leen.
--
-- REGLA DE SECURITY DEFINER EN ESTE REPO: DEFINER sirve para decidir un
-- permiso, o para operar sobre una fila que el llamante nombró por id. Nunca
-- para devolver un conjunto que el llamante no nombró. Por eso las dos
-- funciones de acá son SECURITY INVOKER, igual que logistics_chain_scope().
-- =============================================================================

BEGIN;

-- -----------------------------------------------------------------------------
-- 1. `logistics_customs_tax_status()` — la regla, en un solo `case`
-- -----------------------------------------------------------------------------

CREATE OR REPLACE FUNCTION public.logistics_customs_tax_status(
  p_declaration_ids uuid[] default null
) RETURNS TABLE (
  declaration_id        uuid,
  tax_due_date          date,
  active_vehicles       bigint,
  paid_vehicles         bigint,
  last_payment_date     date,
  amount_usd            numeric,
  vehicles_with_receipt bigint,
  status                text
)
LANGUAGE sql STABLE
AS $$
  with decl as (
    select d.id, d.tax_due_date
      from public.customs_declarations d
     where p_declaration_ids is null or d.id = any(p_declaration_ids)
  ),
  veh as (
    -- Los vehículos ACTIVOS de cada DUI. `removed_at is null` es la misma cota
    -- que usa el resto de la feature; la RLS de customs_declaration_vehicles
    -- (can_access_vehicle_logistics) hace el recorte por asesor sin que acá
    -- haya una línea que lo decida.
    select cdv.declaration_id, cdv.vehicle_id
      from public.customs_declaration_vehicles cdv
      join decl d on d.id = cdv.declaration_id
     where cdv.removed_at is null
  ),
  paid_veh as (
    -- Se agrupa POR VEHÍCULO antes de agrupar por DUI, y eso resuelve el caso
    -- de dos pagos sobre el mismo vehículo: cuenta una vez para la cobertura,
    -- suma los dos montos, y la fecha es la mayor de las dos.
    --
    -- La categoría se referencia por id y no por nombre: expense_categories.name
    -- es único pero editable, y el id lo fija el seed
    -- (supabase/seed/02_catalogos.sql:79, ON CONFLICT (id) DO NOTHING).
    --
    -- `deleted_at is null` va explícito además de la policy que ya lo trae: un
    -- gasto borrado suave no pagó nada, y esta función se lee también con
    -- service_role desde los scripts de verificación, que no pasan por RLS.
    select v.declaration_id,
           v.vehicle_id,
           max(e.expense_date)                                        as last_expense_date,
           sum(e.amount_usd)                                          as amount_usd,
           count(*) filter (where e.receipt_storage_path is not null) as receipts
      from veh v
      join public.vehicle_expenses e
        on e.vehicle_id          = v.vehicle_id
       and e.expense_category_id = 'e2000000-0000-0000-0000-000000000011'::uuid
       and e.deleted_at is null
     group by v.declaration_id, v.vehicle_id
  ),
  agg as (
    select d.id                         as declaration_id,
           d.tax_due_date               as tax_due_date,
           count(distinct v.vehicle_id) as active_vehicles,
           count(distinct p.vehicle_id) as paid_vehicles,
           max(p.last_expense_date)     as last_payment_date,
           sum(p.amount_usd)            as amount_usd,
           count(distinct p.vehicle_id) filter (where p.receipts > 0)
                                        as vehicles_with_receipt
      from decl d
      left join veh      v on v.declaration_id = d.id
      left join paid_veh p on p.declaration_id = v.declaration_id
                          and p.vehicle_id     = v.vehicle_id
     group by d.id, d.tax_due_date
  )
  select a.declaration_id,
         a.tax_due_date,
         a.active_vehicles,
         a.paid_vehicles,
         a.last_payment_date,
         a.amount_usd,
         a.vehicles_with_receipt,
         -- ── LA REGLA, escrita una sola vez en todo el proyecto ──────────────
         -- Una DUI cuenta como PAGADA cuando CADA UNO de sus vehículos activos
         -- visibles tiene al menos un gasto vivo de «Tributos aduaneros».
         --
         -- El guard de `active_vehicles = 0` va PRIMERO y no es cosmético: un
         -- «para todo» sobre el conjunto vacío es verdadero por vacuidad, así
         -- que sin él una DUI sin vehículos se pintaría pagada y saldría del
         -- conteo de vencidas en silencio.
         --
         -- «Pagada» se decide por la PLATA, no por el comprobante:
         -- vehicle_documents no tiene ni monto ni fecha de pago, así que un
         -- comprobante suelto no puede mover un plazo. `vehicles_with_receipt`
         -- viaja aparte para que la UI pueda decir «pagado, falta el
         -- comprobante» sin que eso cambie el estado.
         case
           when a.active_vehicles = 0                  then 'sin-vehiculos'
           when a.paid_vehicles   = 0                  then 'sin-pago'
           when a.paid_vehicles   < a.active_vehicles  then 'parcial'
           else                                             'pagado'
         end as status
    from agg a;
$$;

ALTER FUNCTION public.logistics_customs_tax_status(uuid[]) OWNER TO postgres;

COMMENT ON FUNCTION public.logistics_customs_tax_status(uuid[]) IS
'Estado de pago de tributos de cada declaracion aduanera, DERIVADO de vehicle_expenses. Una fila por declaracion pedida; p_declaration_ids NULL = todas las visibles.

LA REGLA, y este es su unico lugar en el proyecto: una DUI cuenta como PAGADA cuando CADA UNO de sus vehiculos activos visibles (customs_declaration_vehicles.removed_at IS NULL) tiene al menos un vehicle_expenses vivo (deleted_at IS NULL) de la categoria «Tributos aduaneros» (e2000000-...-011, fijada por el seed). La fecha del pago es la MAXIMA expense_date de esos gastos: el dia en que el ultimo vehiculo quedo cubierto es el dia en que la DUI termino de pagarse. El TypeScript lee `status` y no lo recalcula.

POR QUE NO HAY COLUMNA DE PAGO EN customs_declarations (Decision 6): los tributos se calculan por vehiculo segun CIF, cilindrada y antiguedad, asi que un total por DUI es una suma derivada. Guardarlo lo duplicaria y lo dejaria desincronizado en cuanto cambie la lista de vehiculos amparados. El propio COMMENT de la tabla ya lo decia: «los tributos y honorarios del despachante en vehicle_expenses».

LOS TRES CASOS DE BORDE, resueltos en el case y no en la UI:
- Varios vehiculos con cobertura parcial -> "parcial", nunca "pagado": la DUI sigue expuesta a mora.
- Sin ningun vehiculo activo -> "sin-vehiculos", nunca "pagado". El guard es explicito porque un «para todo» sobre el conjunto vacio es verdadero por vacuidad, y una DUI vacia pintada de pagada saldria del conteo de vencidas sin que nadie lo note.
- Monto sin comprobante -> pagada igual (la plata es lo que mueve el plazo); vehicles_with_receipt lo dice aparte. Comprobante sin monto -> NO pagada: vehicle_documents no tiene monto ni fecha de pago.

Dos pagos sobre el mismo vehiculo se agrupan primero por vehiculo: cuentan una vez para la cobertura, suman monto, y la fecha es la mayor.

SECURITY INVOKER. La RLS de customs_declaration_vehicles y la de vehicle_expenses (las dos por can_access_vehicle_logistics) recortan solas, asi que un asesor con alcance parcial ve SU denominador y SU monto, con la misma definicion que recorta las filas — sin una segunda definicion de quien ve que. Consecuencia declarada: con visibilidad parcial "pagado" significa «lo tuyo esta pagado». Hoy es inalcanzable, el layout de (logistica) no deja entrar asesores (§E.3).

p_declaration_ids NULL devuelve un conjunto que el llamante no nombro, y eso NO contradice la regla de DEFINER de este repo: la prohibicion es sobre DEFINER. Aca decide la RLS del llamante.';

REVOKE ALL ON FUNCTION public.logistics_customs_tax_status(uuid[]) FROM PUBLIC;
GRANT ALL ON FUNCTION public.logistics_customs_tax_status(uuid[]) TO authenticated;
GRANT ALL ON FUNCTION public.logistics_customs_tax_status(uuid[]) TO service_role;

COMMIT;

BEGIN;

-- -----------------------------------------------------------------------------
-- 2. `logistics_customs_overdue_count()` — el badge y el subtítulo
-- -----------------------------------------------------------------------------
-- Envuelve a la funcion de arriba en vez de repetir su predicado, que es todo
-- el punto: el badge de la sidebar y el subtitulo de la pantalla salen de la
-- MISMA regla que pinta cada fila, asi que no pueden contradecirla.

CREATE OR REPLACE FUNCTION public.logistics_customs_overdue_count(
  p_today date default current_date
) RETURNS bigint
LANGUAGE sql STABLE
AS $$
  select count(*)
    from public.logistics_customs_tax_status() s
   where s.tax_due_date is not null
     and s.tax_due_date < p_today
     and s.status <> 'pagado';
$$;

ALTER FUNCTION public.logistics_customs_overdue_count(date) OWNER TO postgres;

COMMENT ON FUNCTION public.logistics_customs_overdue_count(date) IS
'Cuantas declaraciones tienen el plazo de tributos vencido Y todavia sin pagar. Alimenta el badge «N vencidas» de la sidebar (queries/nav-badges.ts) y el subtitulo de /logistica/declaraciones.

Devuelve un ESCALAR y no un conjunto: no lo alcanza el techo de db-max-rows, asi que es exacto a cualquier numero de declaraciones.

Envuelve a logistics_customs_tax_status() en vez de repetir su predicado. Antes de G8 el badge contaba solo por fecha (customs_declarations no tiene columna de pago), y con la columna «Pagado el ...» en la tabla eso habria dejado al badge contando filas que la pantalla muestra como pagadas.

p_today lo pasa el llamante con boliviaToday(), igual que logistics_inbox_facts(): la zona horaria del negocio es America/La_Paz y en UTC-4 un dia «cierra» a las 20:00 hora local. El default current_date es del servidor y sirve solo para consultas sueltas desde psql.

SECURITY INVOKER, como la funcion que envuelve — ver su COMMENT.';

REVOKE ALL ON FUNCTION public.logistics_customs_overdue_count(date) FROM PUBLIC;
GRANT ALL ON FUNCTION public.logistics_customs_overdue_count(date) TO authenticated;
GRANT ALL ON FUNCTION public.logistics_customs_overdue_count(date) TO service_role;

COMMIT;
