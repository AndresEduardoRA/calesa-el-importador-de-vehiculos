-- =============================================================================
-- 20261005160000 — Paso de Nacionalización: la declaración atada a las fases y a los requisitos (H8, H13)
-- -----------------------------------------------------------------------------
-- docs/auditoria-coherencia.md, H8 (sondas c0–c4) y H13, con las decisiones del dueño del
-- 2026-10-05 (docs/DECISIONES.md, «El paso de Nacionalización»): la declaración SIGUE siendo una
-- entidad (una DUI, varios vehículos; número, aforo, aceptación, plazo, despachante y recinto son de
-- la DUI), pero queda atada a las fases y a los requisitos del flujo USA. China sigue nacionalizando
-- con fase + documento y queda fuera.
--
-- 1. LA VENTANA. `vehicle_states.allows_customs_declaration boolean NOT NULL DEFAULT true`: en qué
--    fases se puede meter o sacar un vehículo de una declaración. Nace TRUE en todas, como H9: es el
--    único valor con el que nada de lo que hoy pasa empieza a fallar sin que alguien configure. Con la
--    marca apagada la base rechaza (23514, nombrando vehículo y fase) meterlo, sacarlo, pasarlo a
--    otra declaración y borrar la declaración que lo ampara. Se marca con set_phase_customs_window().
--
-- 2. LAS DOS CLAVES DE DATO. `customs.dui` («Tiene DUI»: está activo en una declaración con número)
--    y `customs.taxes_paid` («Tributos pagados»: la DUI del vehículo está PAGADA ENTERA, el veredicto
--    'pagado' de logistics_customs_tax_status: la aduana libera por DUI, y con pago parcial no sale
--    ninguno). Entran al catálogo _vehicle_state_requirement_fields() y las evalúa
--    _vehicle_field_is_set(), así que la RPC de cambio de fase, la permanencia de H2 y «fuera de
--    regla» de H3 las cumplen sin código aparte.
--
--    SIN ORÁCULO. Quién ve la declaración, sus vehículos y sus gastos lo decide en las tres tablas
--    la misma regla: logistics.read.all o can_access_vehicle_logistics(vehículo). Las dos ramas
--    nuevas del evaluador pasan por _vehicle_customs_fact(), que es esa regla Y la verdad. Dentro de
--    change_vehicle_state (DEFINER, corre como postgres) auth.uid() sigue siendo quien mueve: para
--    quien no ve la logística del vehículo la clave da SIEMPRE «no cumplida», y la RPC le contesta
--    siempre lo mismo, pague la DUI o no. El cuerpo de change_vehicle_state no se toca.
--
-- 3. LA PERMANENCIA (H2) de las dos claves. No con los triggers genéricos de H2: el borrado de una
--    declaración arrastra a sus vehículos en CASCADE (pg_trigger_depth() > 1, que H2 no mira), un
--    pago de tributos o un vehículo más cambian el veredicto de TODA la DUI (no sólo el de la fila
--    que se escribe), y delete_vehicle_expense (DEFINER) no mira el acceso de quien borra. Se usa la
--    VERDAD (_vehicle_customs_truth, sin la regla de acceso) antes y después de cada sentencia sobre
--    customs_declaration_vehicles, customs_declarations (número, borrado), vehicle_expenses (borrado,
--    categoría, vehículo) y expense_categories (la marca, borrado), sobre los vehículos parados en
--    una fase que pide alguna de las dos claves de forma bloqueante: si alguno pierde una, 23514.
--
-- 4. H13: LAS MARCAS. «Tributos pagados» deja de depender de dos UUID fijos: `purpose_key` en
--    expense_categories ('customs_taxes': sus gastos son los tributos de una DUI) y en document_types
--    ('customs_tax_receipt': el tipo con el que «Registrar pago» archiva el comprobante; NO decide
--    ningún veredicto). Únicas por propósito, como «Se usa como» de Contactos. Las marcas iniciales
--    son las de hoy (e2…011 y e1…010), así que nada cambia de comportamiento hasta que alguien las
--    toque. La categoría marcada se lee en UN lugar: _customs_tax_category_id().
--
-- 5. La lista de /logistica/declaraciones (customs_declaration_list): primero las que tienen algún
--    vehículo EN CURSO (fase no final, fuera de la papelera) en una fase encendida; las demás debajo;
--    las que tienen todos sus vehículos terminados, aparte (?terminadas=1).
--
-- ⚠ PRODUCCIÓN (1 declaración, 1 vehículo, 0 tributos por vencer): agrega una columna con DEFAULT
-- constante a vehicle_states y otra nula a dos catálogos, redefine _vehicle_field_is_set (sus nueve
-- ramas quedan iguales), _vehicle_state_requirement_fields (sus nueve filas quedan iguales) y
-- logistics_customs_tax_status (misma firma, mismas columnas, el mismo CASE; el literal de la
-- categoría pasa a ser la categoría marcada, que la migración marca). Con la ventana encendida y
-- ninguna fase que pida las claves nuevas, ningún trigger rechaza nada.
-- =============================================================================

BEGIN;

-- ─────────────────────────────────────────────────────────────────────────────
-- 1. Columnas: la ventana y las dos marcas
-- ─────────────────────────────────────────────────────────────────────────────

ALTER TABLE public.vehicle_states
  ADD COLUMN allows_customs_declaration boolean DEFAULT true NOT NULL;

COMMENT ON COLUMN public.vehicle_states.allows_customs_declaration IS
  'H8: true = en esta fase se puede meter o sacar un vehículo de una declaración aduanera (customs_declaration_vehicles). false = ahí no se mete, no se saca, no se pasa a otra declaración ni se borra la declaración que lo ampara; lo que ya tiene se conserva. Nace true. Se marca desde el inspector de /configuracion/flujos con set_phase_customs_window(). Lo hacen cumplir customs_declaration_vehicle_window() y customs_declaration_delete_window().';

ALTER TABLE public.expense_categories ADD COLUMN purpose_key text;
ALTER TABLE public.expense_categories
  ADD CONSTRAINT expense_categories_purpose_key_chk CHECK (purpose_key IN ('customs_taxes'));
CREATE UNIQUE INDEX expense_categories_purpose_key_uq
  ON public.expense_categories (purpose_key) WHERE purpose_key IS NOT NULL;
COMMENT ON COLUMN public.expense_categories.purpose_key IS
  'H13, «Se usa como»: el propósito cableado por código que cumple esta categoría. ''customs_taxes'' = sus gastos son los tributos aduaneros de una DUI (logistics_customs_tax_status la lee por _customs_tax_category_id()). Única por propósito. Se marca con set_expense_category_purpose().';

ALTER TABLE public.document_types ADD COLUMN purpose_key text;
ALTER TABLE public.document_types
  ADD CONSTRAINT document_types_purpose_key_chk CHECK (purpose_key IN ('customs_tax_receipt'));
CREATE UNIQUE INDEX document_types_purpose_key_uq
  ON public.document_types (purpose_key) WHERE purpose_key IS NOT NULL;
COMMENT ON COLUMN public.document_types.purpose_key IS
  'H13, «Se usa como»: ''customs_tax_receipt'' = el tipo con el que «Registrar pago» de una declaración archiva el comprobante de tributos en cada vehículo. No decide ningún veredicto (pagada se decide por la plata). Único por propósito. Se marca con set_document_type_purpose().';

-- Las marcas de hoy. En un `db reset` estas filas todavía no existen (el seed corre después y las
-- marca él mismo); en producción existen y quedan marcadas.
UPDATE public.expense_categories SET purpose_key = 'customs_taxes'
 WHERE id = 'e2000000-0000-0000-0000-000000000011';
UPDATE public.document_types SET purpose_key = 'customs_tax_receipt'
 WHERE id = 'e1000000-0000-0000-0000-000000000010';

-- ─────────────────────────────────────────────────────────────────────────────
-- 2. La categoría marcada y el veredicto de la DUI
-- ─────────────────────────────────────────────────────────────────────────────

-- El único lugar del proyecto que lee la marca de tributos.
CREATE OR REPLACE FUNCTION public._customs_tax_category_id()
RETURNS uuid
LANGUAGE sql
STABLE
SET search_path TO 'public'
AS $$
  select c.id from public.expense_categories c where c.purpose_key = 'customs_taxes'
$$;

-- Misma firma, mismas columnas y el mismo CASE que 20260908100000. Cambian dos cosas: CUÁL es la
-- categoría de tributos (antes un uuid escrito acá, ahora la categoría marcada) y que un vehículo en
-- la papelera no cuenta como vehículo de la DUI también cuando la lee el motor como postgres (con RLS
-- ya no contaba).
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
LANGUAGE sql
STABLE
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
    --
    -- H8: el vehículo en la papelera va explícito. Con RLS ya no se veía (la
    -- RESTRICTIVE de customs_declaration_vehicles), pero desde el paso de
    -- Nacionalización el motor también lee esta función como postgres
    -- (_vehicle_customs_truth, «Tributos pagados»), y ahí sin esto un vehículo
    -- en la papelera sin pagar dejaría la DUI «parcial» para la RPC de cambio
    -- de fase mientras la pantalla la muestra pagada.
    select cdv.declaration_id, cdv.vehicle_id
      from public.customs_declaration_vehicles cdv
      join decl d on d.id = cdv.declaration_id
      join public.vehicles v on v.id = cdv.vehicle_id and v.deleted_at is null
     where cdv.removed_at is null
  ),
  paid_veh as (
    -- Se agrupa POR VEHÍCULO antes de agrupar por DUI, y eso resuelve el caso
    -- de dos pagos sobre el mismo vehículo: cuenta una vez para la cobertura,
    -- suma los dos montos, y la fecha es la mayor de las dos.
    --
    -- La categoría es la MARCADA como tributos aduaneros (H13,
    -- expense_categories.purpose_key, leída sólo en _customs_tax_category_id).
    -- Sin ninguna marcada no hay pagos: toda DUI con vehículos queda sin-pago.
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
       and e.expense_category_id = public._customs_tax_category_id()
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

-- ─────────────────────────────────────────────────────────────────────────────
-- 3. Las dos claves de dato: la verdad, la regla de acceso, el catálogo y el evaluador
-- ─────────────────────────────────────────────────────────────────────────────

-- LA VERDAD de las dos claves, sin la regla de acceso. Sólo la ejecuta el motor (funciones DEFINER
-- de postgres): leída como postgres no pasa por RLS y cuenta todos los vehículos de la DUI.
--   customs.dui         activo en una declaración con número (no en blanco).
--   customs.taxes_paid  activo en una declaración cuyo veredicto es 'pagado'. No hay una segunda
--                       definición de «pagada»: se le pregunta a logistics_customs_tax_status.
CREATE OR REPLACE FUNCTION public._vehicle_customs_truth(p_vehicle_id uuid, p_key text)
RETURNS boolean
LANGUAGE sql
STABLE
SET search_path TO 'public'
AS $$
  select case p_key
    when 'customs.dui' then exists (
      select 1
        from public.customs_declaration_vehicles c
        join public.customs_declarations d on d.id = c.declaration_id
       where c.vehicle_id = p_vehicle_id
         and c.removed_at is null
         and nullif(btrim(d.dui_number), '') is not null)
    when 'customs.taxes_paid' then exists (
      select 1
        from public.customs_declaration_vehicles c
        cross join lateral public.logistics_customs_tax_status(array[c.declaration_id]) s
       where c.vehicle_id = p_vehicle_id
         and c.removed_at is null
         and s.status = 'pagado')
    else false
  end
$$;

-- LA CLAVE como la ve quien pregunta: la verdad, sólo para quien ve la logística del vehículo (la
-- misma regla que la RLS de las tres tablas que lee). Para el resto da false SIEMPRE: la RPC de
-- cambio de fase le contesta lo mismo pague la DUI o no, y llamarla directo no enseña nada que su
-- RLS no le muestre. DEFINER para que quien sí ve reciba el veredicto de la DUI ENTERA (como lo
-- toma la aduana), no el de los vehículos que le toca ver.
CREATE OR REPLACE FUNCTION public._vehicle_customs_fact(p_vehicle_id uuid, p_key text)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path TO 'public'
AS $$
  select public.can_access_vehicle_logistics(p_vehicle_id)
         and public._vehicle_customs_truth(p_vehicle_id, p_key)
$$;

CREATE OR REPLACE FUNCTION public._vehicle_state_requirement_fields()
RETURNS TABLE(field_key text, label text)
LANGUAGE sql
STABLE
AS $$
  VALUES
    ('transport.carrier',           'Naviera'),
    ('transport.origin_port',       'Puerto de origen'),
    ('transport.destination_port',  'Puerto de destino'),
    ('transport.container_number',  'Contenedor'),
    ('transport.booking_reference', 'Booking / BL'),
    ('transport.departed_at',       'Fecha de salida'),
    ('transport.eta',               'Llegada estimada'),
    ('vehicle.vin',                 'VIN'),
    ('vehicle.current_lead',        'Cliente vinculado'),
    ('customs.dui',                 'Tiene DUI'),
    ('customs.taxes_paid',          'Tributos pagados')
$$;

CREATE OR REPLACE FUNCTION public._vehicle_field_is_set(
  p_vehicle_id uuid,
  p_field_key  text
) RETURNS boolean
LANGUAGE sql STABLE
SET search_path TO 'public'
AS $$
  SELECT COALESCE((
    SELECT CASE p_field_key
      WHEN 'transport.carrier'           THEN vt.carrier_company_id IS NOT NULL
      WHEN 'transport.origin_port'       THEN vt.origin_port_id IS NOT NULL
      WHEN 'transport.destination_port'  THEN vt.destination_port_id IS NOT NULL
      WHEN 'transport.container_number'  THEN NULLIF(BTRIM(vt.container_number), '') IS NOT NULL
      WHEN 'transport.booking_reference' THEN NULLIF(BTRIM(vt.booking_reference), '') IS NOT NULL
      WHEN 'transport.departed_at'       THEN vt.departed_at IS NOT NULL
      WHEN 'transport.eta'               THEN vt.eta IS NOT NULL
      WHEN 'vehicle.vin'                 THEN NULLIF(BTRIM(v.vin), '') IS NOT NULL
      WHEN 'vehicle.current_lead'        THEN v.current_lead_id IS NOT NULL
      WHEN 'customs.dui'                 THEN public._vehicle_customs_fact(v.id, 'customs.dui')
      WHEN 'customs.taxes_paid'          THEN public._vehicle_customs_fact(v.id, 'customs.taxes_paid')
      ELSE false
    END
    FROM public.vehicles v
    LEFT JOIN public.vehicle_transport vt ON vt.vehicle_id = v.id
    WHERE v.id = p_vehicle_id
      AND v.deleted_at IS NULL
  ), false)
$$;

-- Lo que la ficha y las listas necesitan para decir «Para pasar a…» con las mismas dos claves: una
-- fila por vehículo pedido (acotada a los ids), con la clave como la ve quien pregunta.
CREATE OR REPLACE FUNCTION public.vehicle_customs_facts(p_vehicle_ids uuid[])
RETURNS TABLE(vehicle_id uuid, has_dui boolean, taxes_paid boolean)
LANGUAGE sql
STABLE
SET search_path TO 'public'
AS $$
  select v.id,
         public._vehicle_customs_fact(v.id, 'customs.dui'),
         public._vehicle_customs_fact(v.id, 'customs.taxes_paid')
    from public.vehicles v
   where v.id = any (p_vehicle_ids)
     and v.deleted_at is null
$$;

-- ─────────────────────────────────────────────────────────────────────────────
-- 4. La ventana: meter o sacar un vehículo de una declaración
-- ─────────────────────────────────────────────────────────────────────────────

CREATE OR REPLACE FUNCTION public._customs_window_message(p_subject text, p_state text, p_action text)
RETURNS text
LANGUAGE sql
IMMUTABLE
SET search_path TO 'public'
AS $$
  select format(
    'El vehículo %s está en «%s», una fase donde no se arma la declaración de aduana: no se puede %s. Lo que ya tiene se conserva. No se guardó el cambio. Pasalo a una fase donde se pueda, o encendé «Se puede meter o sacar de una declaración» en esa fase (Configuración → Flujos).',
    p_subject, p_state, p_action)
$$;

-- Rechaza con 23514 si el vehículo está en una fase con la ventana apagada. Un vehículo en la
-- papelera o sin fase no tiene marca que leer.
CREATE OR REPLACE FUNCTION public._customs_window_assert(p_vehicle_id uuid, p_action text)
RETURNS void
LANGUAGE plpgsql
STABLE
SET search_path TO 'public'
AS $$
declare
  v_subject text;
  v_state   text;
  v_allows  boolean;
begin
  select format('«%s» (lote %s)', v.name, v.lot), s.name, s.allows_customs_declaration
    into v_subject, v_state, v_allows
    from public.vehicles v
    join public.vehicle_states s on s.id = v.current_state_id
   where v.id = p_vehicle_id and v.deleted_at is null;
  if found and not v_allows then
    raise exception '%', public._customs_window_message(v_subject, v_state, p_action)
      using errcode = '23514';
  end if;
end;
$$;

CREATE OR REPLACE FUNCTION public.customs_declaration_vehicle_window()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $$
begin
  -- Una acción referencial (el CASCADE de la declaración o del vehículo) corre dentro de otro
  -- trigger: la declaración la mira customs_declaration_delete_window; un vehículo purgado no tiene
  -- fase.
  if pg_trigger_depth() > 1 then
    if tg_op = 'DELETE' then
      return old;
    end if;
    return new;
  end if;

  if tg_op = 'INSERT' then
    if new.removed_at is null then
      perform public._customs_window_assert(new.vehicle_id, 'meterlo en una declaración');
    end if;
    return new;
  end if;

  if tg_op = 'DELETE' then
    if old.removed_at is null then
      perform public._customs_window_assert(old.vehicle_id, 'sacarlo de la declaración');
    end if;
    return old;
  end if;

  -- UPDATE
  if old.removed_at is null and new.removed_at is not null then
    perform public._customs_window_assert(old.vehicle_id, 'sacarlo de la declaración');
  elsif old.removed_at is not null and new.removed_at is null then
    perform public._customs_window_assert(new.vehicle_id, 'meterlo en una declaración');
  elsif old.removed_at is null and new.removed_at is null
        and (old.vehicle_id is distinct from new.vehicle_id
             or old.declaration_id is distinct from new.declaration_id) then
    perform public._customs_window_assert(old.vehicle_id, 'pasarlo a otra declaración');
    if new.vehicle_id is distinct from old.vehicle_id then
      perform public._customs_window_assert(new.vehicle_id, 'meterlo en una declaración');
    end if;
  end if;
  return new;
end;
$$;

-- Borrar una declaración saca a todos sus vehículos activos de ella (el CASCADE no pasa por el
-- trigger de arriba): se mira acá, antes de borrar, nombrando el primero que no se puede sacar.
CREATE OR REPLACE FUNCTION public.customs_declaration_delete_window()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $$
declare
  r record;
begin
  if pg_trigger_depth() > 1 then
    return old;
  end if;
  for r in
    select c.vehicle_id
      from public.customs_declaration_vehicles c
      join public.vehicles v on v.id = c.vehicle_id
     where c.declaration_id = old.id
       and c.removed_at is null
       and v.deleted_at is null
     order by v.name, v.id
  loop
    perform public._customs_window_assert(r.vehicle_id,
      'borrar la declaración que lo ampara (lo sacaría de ella)');
  end loop;
  return old;
end;
$$;

CREATE TRIGGER trg_customs_declaration_vehicles_window
  BEFORE INSERT OR UPDATE OR DELETE ON public.customs_declaration_vehicles
  FOR EACH ROW EXECUTE FUNCTION public.customs_declaration_vehicle_window();

CREATE TRIGGER trg_customs_declarations_delete_window
  BEFORE DELETE ON public.customs_declarations
  FOR EACH ROW EXECUTE FUNCTION public.customs_declaration_delete_window();

-- ─────────────────────────────────────────────────────────────────────────────
-- 5. La permanencia de las dos claves (H2)
-- ─────────────────────────────────────────────────────────────────────────────

-- Los vehículos vivos parados en una fase que pide alguna de las dos claves de forma bloqueante, con
-- las que hoy CUMPLEN (la verdad). Sólo esos pueden perder algo: el resto ni se evalúa.
-- {"<vehicle_id>": {"state": "<state_id>", "kept": ["customs.dui", …]}, …}
CREATE OR REPLACE FUNCTION public._customs_keep_snapshot()
RETURNS jsonb
LANGUAGE sql
STABLE
SET search_path TO 'public'
AS $$
  select coalesce(jsonb_object_agg(k.vehicle_id::text,
                                   jsonb_build_object('state', k.state_id, 'kept', to_jsonb(k.kept))),
                  '{}'::jsonb)
    from (
      select v.id as vehicle_id,
             v.current_state_id as state_id,
             array(
               select req.field_key
                 from public.vehicle_state_requirements req
                where req.state_id = v.current_state_id
                  and req.is_blocking
                  and req.kind = 'field'
                  and req.field_key in ('customs.dui', 'customs.taxes_paid')
                  and public._vehicle_customs_truth(v.id, req.field_key)
                order by req.field_key) as kept
        from public.vehicles v
       where v.deleted_at is null
         and exists (
           select 1 from public.vehicle_state_requirements r
            where r.state_id = v.current_state_id
              and r.is_blocking
              and r.kind = 'field'
              and r.field_key in ('customs.dui', 'customs.taxes_paid'))
    ) k
   where cardinality(k.kept) > 0
$$;

-- Compara con el snapshot de antes: un vehículo que sigue vivo, en la MISMA fase, y perdió una clave
-- que esa fase todavía pide → 23514 nombrando el primero (y cuántos más).
CREATE OR REPLACE FUNCTION public._customs_keep_check(p_before jsonb)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $$
declare
  r        record;
  v_lost   text[];
  v_first  text;
  v_count  int := 0;
begin
  if p_before is null or p_before = '{}'::jsonb then
    return;
  end if;
  for r in
    select e.key::uuid as vehicle_id,
           (e.value ->> 'state')::uuid as state_id,
           array(select jsonb_array_elements_text(e.value -> 'kept')) as kept,
           v.name, v.lot, s.name as state_name
      from jsonb_each(p_before) e
      join public.vehicles v on v.id = e.key::uuid
                             and v.deleted_at is null
                             and v.current_state_id = (e.value ->> 'state')::uuid
      join public.vehicle_states s on s.id = v.current_state_id
     order by v.name, v.id
  loop
    select array_agg(cat.label order by cat.label) into v_lost
      from unnest(r.kept) k(field_key)
      join public._vehicle_state_requirement_fields() cat on cat.field_key = k.field_key
     where exists (
             select 1 from public.vehicle_state_requirements req
              where req.state_id = r.state_id and req.is_blocking
                and req.kind = 'field' and req.field_key = k.field_key)
       and not public._vehicle_customs_truth(r.vehicle_id, k.field_key);
    if v_lost is not null and cardinality(v_lost) > 0 then
      v_count := v_count + 1;
      if v_first is null then
        v_first := format('El vehículo «%s» (lote %s) está en «%s», que pide %s',
                          r.name, r.lot, r.state_name,
                          array_to_string(array(select '«' || l || '»' from unnest(v_lost) l), ' y '));
      end if;
    end if;
  end loop;

  if v_first is not null then
    raise exception '%', format(
      '%s: este cambio se lo quitaría, y no se puede mientras siga en esa fase.%s No se guardó el cambio. Mové el vehículo de fase antes, o hacé que la fase deje de exigirlo (Configuración → Flujos).',
      v_first,
      case when v_count > 1 then format(' Le pasa lo mismo a %s vehículo%s más.', v_count - 1,
                                        case when v_count - 1 = 1 then '' else 's' end)
           else '' end)
      using errcode = '23514';
  end if;
end;
$$;

CREATE OR REPLACE FUNCTION public.customs_keep_before()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $$
begin
  -- Una sentencia que corre dentro de otro trigger (el CASCADE de una declaración, la purga de un
  -- vehículo) la cubre la sentencia de afuera.
  if pg_trigger_depth() = 1 then
    perform set_config('customs_keep.' || tg_table_name, public._customs_keep_snapshot()::text, true);
  end if;
  return null;
end;
$$;

CREATE OR REPLACE FUNCTION public.customs_keep_after()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $$
declare
  v_key    text := 'customs_keep.' || tg_table_name;
  v_before text;
begin
  if pg_trigger_depth() > 1 then
    return null;
  end if;
  v_before := current_setting(v_key, true);
  perform set_config(v_key, '', true);
  if v_before is null or v_before = '' then
    return null;
  end if;
  perform public._customs_keep_check(v_before::jsonb);
  return null;
end;
$$;

CREATE TRIGGER trg_customs_declaration_vehicles_keep_b
  BEFORE INSERT OR UPDATE OR DELETE ON public.customs_declaration_vehicles
  FOR EACH STATEMENT EXECUTE FUNCTION public.customs_keep_before();
CREATE TRIGGER trg_customs_declaration_vehicles_keep_a
  AFTER INSERT OR UPDATE OR DELETE ON public.customs_declaration_vehicles
  FOR EACH STATEMENT EXECUTE FUNCTION public.customs_keep_after();

CREATE TRIGGER trg_customs_declarations_keep_b
  BEFORE UPDATE OF dui_number OR DELETE ON public.customs_declarations
  FOR EACH STATEMENT EXECUTE FUNCTION public.customs_keep_before();
CREATE TRIGGER trg_customs_declarations_keep_a
  AFTER UPDATE OF dui_number OR DELETE ON public.customs_declarations
  FOR EACH STATEMENT EXECUTE FUNCTION public.customs_keep_after();

CREATE TRIGGER trg_vehicle_expenses_customs_keep_b
  BEFORE UPDATE OF deleted_at, expense_category_id, vehicle_id OR DELETE ON public.vehicle_expenses
  FOR EACH STATEMENT EXECUTE FUNCTION public.customs_keep_before();
CREATE TRIGGER trg_vehicle_expenses_customs_keep_a
  AFTER UPDATE OF deleted_at, expense_category_id, vehicle_id OR DELETE ON public.vehicle_expenses
  FOR EACH STATEMENT EXECUTE FUNCTION public.customs_keep_after();

CREATE TRIGGER trg_expense_categories_customs_keep_b
  BEFORE UPDATE OF purpose_key OR DELETE ON public.expense_categories
  FOR EACH STATEMENT EXECUTE FUNCTION public.customs_keep_before();
CREATE TRIGGER trg_expense_categories_customs_keep_a
  AFTER UPDATE OF purpose_key OR DELETE ON public.expense_categories
  FOR EACH STATEMENT EXECUTE FUNCTION public.customs_keep_after();

-- ─────────────────────────────────────────────────────────────────────────────
-- 6. Las RPC: la ventana y las dos marcas
-- ─────────────────────────────────────────────────────────────────────────────

CREATE OR REPLACE FUNCTION public.set_phase_customs_window(
  p_state_id uuid,
  p_allows boolean,
  p_expected_updated_at timestamp with time zone DEFAULT NULL
)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $$
declare
  v_name       text;
  v_updated_at timestamptz;
  v_current    boolean;
begin
  perform public.assert_authenticated();
  perform public.assert_not_blocked();

  if p_allows is null then
    raise exception 'Falta indicar si en la fase se puede meter o sacar un vehículo de una declaración.'
      using errcode = '22023';
  end if;
  if not public.has_permission('logistics.state_config.write') then
    raise exception 'No tenés permiso para configurar el flujo de USA.'
      using errcode = '42501';
  end if;

  select s.name, s.updated_at, s.allows_customs_declaration
    into v_name, v_updated_at, v_current
    from public.vehicle_states s where s.id = p_state_id for update;
  if not found then
    raise exception 'La fase % no existe.', p_state_id using errcode = '23503';
  end if;

  -- PT409 (HTTP 409), nunca 40001: PostgREST reintenta toda transacción que termina en 40001.
  if p_expected_updated_at is not null and v_updated_at is distinct from p_expected_updated_at then
    raise exception 'La fase «%» cambió en otra pestaña o por otra persona mientras la editabas. Recargá para ver el valor actual.', v_name
      using errcode = 'PT409';
  end if;

  if v_current = p_allows then
    return;
  end if;

  update public.vehicle_states
     set allows_customs_declaration = p_allows, updated_by = auth.uid()
   where id = p_state_id;

  insert into public.audit_logs
    (action, actor_id, target_table, target_id, old_data, new_data)
  values
    ('state_updated', auth.uid(), 'vehicle_states', p_state_id,
     jsonb_build_object('name', v_name, 'allows_customs_declaration', v_current),
     jsonb_build_object('name', v_name, 'allows_customs_declaration', p_allows));
end;
$$;

-- Marcar o desmarcar «Se usa como» de una categoría de gasto. Como en Contactos: si OTRA ya tiene la
-- marca, se rechaza nombrándola (hay que desmarcarla primero). Desmarcar dispara la permanencia de
-- arriba: si deja a un vehículo de una fase que pide «Tributos pagados» sin cumplirla, 23514.
CREATE OR REPLACE FUNCTION public.set_expense_category_purpose(p_id uuid, p_purpose text)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $$
declare
  v_old   record;
  v_other text;
  v_new   text := nullif(btrim(coalesce(p_purpose, '')), '');
begin
  perform public.assert_authenticated();
  perform public.assert_not_blocked();

  if not public.has_permission('logistics.catalog.write') then
    raise exception 'No tenés permiso para editar el catálogo de gastos.' using errcode = '42501';
  end if;
  if v_new is not null and v_new not in ('customs_taxes') then
    raise exception 'El propósito «%» no existe.', v_new using errcode = '22023';
  end if;

  select * into v_old from public.expense_categories where id = p_id for update;
  if not found then
    raise exception 'La categoría de gasto % no existe.', p_id using errcode = '23503';
  end if;
  if v_old.purpose_key is not distinct from v_new then
    return;
  end if;

  if v_new is not null then
    select c.name into v_other from public.expense_categories c
     where c.purpose_key = v_new and c.id <> p_id;
    if found then
      raise exception '«%» ya se usa como Tributos aduaneros. Desmarcala primero.', v_other
        using errcode = '23505';
    end if;
  end if;

  update public.expense_categories
     set purpose_key = v_new, updated_by = auth.uid()
   where id = p_id;

  insert into public.audit_logs
    (action, actor_id, target_table, target_id, old_data, new_data)
  values
    ('expense_category_updated', auth.uid(), 'expense_categories', p_id,
     jsonb_build_object('name', v_old.name, 'purpose_key', v_old.purpose_key),
     jsonb_build_object('name', v_old.name, 'purpose_key', v_new));
end;
$$;

CREATE OR REPLACE FUNCTION public.set_document_type_purpose(p_id uuid, p_purpose text)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $$
declare
  v_old   record;
  v_other text;
  v_new   text := nullif(btrim(coalesce(p_purpose, '')), '');
begin
  perform public.assert_authenticated();
  perform public.assert_not_blocked();

  if not public.has_permission('logistics.catalog.write') then
    raise exception 'No tenés permiso para editar el catálogo de documentos.' using errcode = '42501';
  end if;
  if v_new is not null and v_new not in ('customs_tax_receipt') then
    raise exception 'El propósito «%» no existe.', v_new using errcode = '22023';
  end if;

  select * into v_old from public.document_types where id = p_id for update;
  if not found then
    raise exception 'El tipo de documento % no existe.', p_id using errcode = '23503';
  end if;
  if v_old.purpose_key is not distinct from v_new then
    return;
  end if;

  if v_new is not null then
    select t.name into v_other from public.document_types t
     where t.purpose_key = v_new and t.id <> p_id;
    if found then
      raise exception '«%» ya se usa como comprobante de tributos. Desmarcalo primero.', v_other
        using errcode = '23505';
    end if;
  end if;

  update public.document_types
     set purpose_key = v_new, updated_by = auth.uid()
   where id = p_id;

  insert into public.audit_logs
    (action, actor_id, target_table, target_id, old_data, new_data)
  values
    ('document_type_updated', auth.uid(), 'document_types', p_id,
     jsonb_build_object('name', v_old.name, 'purpose_key', v_old.purpose_key),
     jsonb_build_object('name', v_old.name, 'purpose_key', v_new));
end;
$$;

-- ─────────────────────────────────────────────────────────────────────────────
-- 7. La lista de /logistica/declaraciones
-- ─────────────────────────────────────────────────────────────────────────────

-- INVOKER: la RLS de customs_declarations y de customs_declaration_vehicles recorta sola (un asesor
-- ve las DUI que amparan algún vehículo suyo, y agrupa por los que ve). list_group:
--   'en_fase'    algún vehículo activo, fuera de la papelera, en una fase NO final con la ventana
--                encendida.
--   'otra'       lo demás que sigue en curso: vehículos en fases apagadas, sin fase, o ningún
--                vehículo (una DUI recién creada).
--   'terminada'  tiene vehículos y todos están en una fase final. Sólo con p_include_finished.
-- Orden total: grupo, plazo de tributos (sin plazo al final) e id. total_count es lo que queda
-- tras el filtro; finished_count, cuántas terminadas hay con los mismos filtros de texto y aforo.
CREATE OR REPLACE FUNCTION public.customs_declaration_list(
  p_q text DEFAULT NULL,
  p_aforo text DEFAULT NULL,
  p_include_finished boolean DEFAULT false,
  p_limit integer DEFAULT 20
)
RETURNS TABLE(
  id uuid,
  dui_number text,
  aforo_channel text,
  accepted_at date,
  tax_due_date date,
  customs_warehouse text,
  broker_name text,
  list_group text,
  total_count bigint,
  finished_count bigint
)
LANGUAGE sql
STABLE
SET search_path TO 'public'
AS $$
  with base as (
    select d.id, d.dui_number, d.aforo_channel, d.accepted_at, d.tax_due_date,
           d.customs_warehouse, b.name as broker_name,
           exists (
             select 1
               from public.customs_declaration_vehicles c
               join public.vehicles v on v.id = c.vehicle_id and v.deleted_at is null
               join public.vehicle_states s on s.id = v.current_state_id
              where c.declaration_id = d.id and c.removed_at is null
                and not s.is_final and s.allows_customs_declaration) as in_window,
           exists (
             select 1
               from public.customs_declaration_vehicles c
               join public.vehicles v on v.id = c.vehicle_id and v.deleted_at is null
               left join public.vehicle_states s on s.id = v.current_state_id
              where c.declaration_id = d.id and c.removed_at is null
                and (s.id is null or not s.is_final)) as in_course,
           exists (
             select 1
               from public.customs_declaration_vehicles c
               join public.vehicles v on v.id = c.vehicle_id and v.deleted_at is null
              where c.declaration_id = d.id and c.removed_at is null) as has_vehicles
      from public.customs_declarations d
      left join public.contact_companies b on b.id = d.broker_company_id
     where (p_q is null or d.dui_number ilike p_q)
       and (p_aforo is null or d.aforo_channel = p_aforo)
  ),
  grouped as (
    select base.*,
           case
             when in_window                    then 'en_fase'
             when has_vehicles and not in_course then 'terminada'
             else                                   'otra'
           end as list_group
      from base
  ),
  counted as (
    select g.*,
           count(*) filter (where g.list_group = 'terminada') over () as finished_count
      from grouped g
  ),
  shown as (
    select c.*, count(*) over () as total_count
      from counted c
     where p_include_finished or c.list_group <> 'terminada'
  )
  select s.id, s.dui_number, s.aforo_channel, s.accepted_at, s.tax_due_date,
         s.customs_warehouse, s.broker_name, s.list_group, s.total_count, s.finished_count
    from shown s
   order by case s.list_group when 'en_fase' then 0 when 'otra' then 1 else 2 end,
            s.tax_due_date asc nulls last,
            s.id
   limit greatest(coalesce(p_limit, 20), 1)
$$;

-- ─────────────────────────────────────────────────────────────────────────────
-- 8. Comentarios, dueño y permisos
-- ─────────────────────────────────────────────────────────────────────────────

COMMENT ON FUNCTION public._customs_tax_category_id() IS
  'H13: la categoría de gasto marcada «Se usa como» Tributos aduaneros (expense_categories.purpose_key = ''customs_taxes''), o NULL si no hay ninguna. El único lugar que lee esa marca: logistics_customs_tax_status la usa para saber qué gastos son tributos.';
COMMENT ON FUNCTION public.logistics_customs_tax_status(uuid[]) IS
  'Estado de pago de tributos de cada declaracion aduanera, DERIVADO de vehicle_expenses. Una fila por declaracion pedida; p_declaration_ids NULL = todas las visibles.

LA REGLA, y este es su unico lugar en el proyecto: una DUI cuenta como PAGADA cuando CADA UNO de sus vehiculos activos visibles (customs_declaration_vehicles.removed_at IS NULL) tiene al menos un vehicle_expenses vivo (deleted_at IS NULL) de la categoria marcada como Tributos aduaneros (expense_categories.purpose_key = customs_taxes, leida en _customs_tax_category_id(); H13, 20261005160000 — antes era un uuid fijo del seed). Sin categoria marcada no hay pagos. La fecha del pago es la MAXIMA expense_date de esos gastos. El TypeScript lee `status` y no lo recalcula; la clave de dato «Tributos pagados» (customs.taxes_paid) tampoco: _vehicle_customs_truth le pregunta a esta funcion.

LOS TRES CASOS DE BORDE, resueltos en el case y no en la UI:
- Varios vehiculos con cobertura parcial -> "parcial", nunca "pagado": la DUI sigue expuesta a mora.
- Sin ningun vehiculo activo -> "sin-vehiculos", nunca "pagado". El guard es explicito porque un «para todo» sobre el conjunto vacio es verdadero por vacuidad.
- Monto sin comprobante -> pagada igual (la plata es lo que mueve el plazo); vehicles_with_receipt lo dice aparte. Comprobante sin monto -> NO pagada.

SECURITY INVOKER. La RLS de customs_declaration_vehicles y la de vehicle_expenses recortan solas, asi que un asesor con alcance parcial ve SU denominador y SU monto. Leida desde el motor (funciones DEFINER de postgres) cuenta la DUI entera; un vehiculo en la papelera no cuenta en ningun caso (filtro explicito desde 20261005160000).';
COMMENT ON FUNCTION public._vehicle_customs_truth(uuid, text) IS
  'H8: la VERDAD de las dos claves de dato de aduana de USA, sin regla de acceso. customs.dui = activo en una declaración con número no en blanco; customs.taxes_paid = activo en una declaración cuyo veredicto en logistics_customs_tax_status es ''pagado'' (la DUI entera). Sólo la ejecuta el motor (DEFINER de postgres: _vehicle_customs_fact y la permanencia).';
COMMENT ON FUNCTION public._vehicle_customs_fact(uuid, text) IS
  'H8: una clave de aduana como la ve quien pregunta: can_access_vehicle_logistics(vehículo) Y la verdad. Para quien no ve la logística del vehículo es false siempre, así que la RPC de cambio de fase (que corre como postgres pero conserva auth.uid()) le contesta lo mismo pague la DUI o no: no es un oráculo. SECURITY DEFINER para que quien sí ve reciba el veredicto de la DUI entera. La llaman _vehicle_field_is_set y vehicle_customs_facts.';
COMMENT ON FUNCTION public._vehicle_state_requirement_fields() IS
  'Catálogo de field_key válidos para un requisito `kind = ''field''` del flujo de vehículos, con su etiqueta legible. Fijo por código (docs/repuestos-y-flujos.md §2.3) — agregar una clave es una migración nueva, no una fila de datos. Usado por el trigger de validación y por la auditoría; NO evalúa si el dato está cargado (eso es _vehicle_field_is_set(), A5b). H8 (20261005160000) suma customs.dui y customs.taxes_paid.';
COMMENT ON FUNCTION public._vehicle_field_is_set(uuid, text) IS
  'Evalúa si un dato de vehicle_transport/vehicles está cargado (no nulo; si es texto, no en blanco), para un requisito kind = ''field''. Catálogo de claves válidas en _vehicle_state_requirement_fields(). SECURITY INVOKER desde 20261001170000: la RLS de vehicle_transport y de vehicles decide qué ve cada llamante; change_vehicle_state() ve todo por ser DEFINER. H8 (20261005160000): customs.dui y customs.taxes_paid se delegan en _vehicle_customs_fact(), que sólo da true a quien ve la logística del vehículo (también dentro de la RPC: sin oráculo). docs/repuestos-y-flujos.md §2.2, §2.3; docs/DECISIONES.md (A5b-fix, paso de Nacionalización).';
COMMENT ON FUNCTION public.vehicle_customs_facts(uuid[]) IS
  'H8: las dos claves de aduana (Tiene DUI, Tributos pagados) de los vehículos pedidos, como las ve quien pregunta (_vehicle_customs_fact). Acotada a los ids. La lee la ficha para «Para pasar a…».';
COMMENT ON FUNCTION public._customs_window_message(text, text, text) IS
  'H8: el mensaje de la ventana de la declaración: nombra el vehículo, la fase y lo que se intentó, y cómo salir.';
COMMENT ON FUNCTION public._customs_window_assert(uuid, text) IS
  'H8: 23514 si el vehículo (vivo, con fase) está en una fase con allows_customs_declaration apagada.';
COMMENT ON FUNCTION public.customs_declaration_vehicle_window() IS
  'H8: trigger BEFORE INSERT/UPDATE/DELETE de customs_declaration_vehicles. Con el vehículo en una fase con allows_customs_declaration apagada rechaza (23514) meterlo, sacarlo (removed_at o DELETE) y pasarlo a otra declaración. Una acción referencial (pg_trigger_depth() > 1) no se mira acá.';
COMMENT ON FUNCTION public.customs_declaration_delete_window() IS
  'H8: trigger BEFORE DELETE de customs_declarations. Borrar la declaración saca a sus vehículos activos (CASCADE): si alguno está en una fase con allows_customs_declaration apagada, 23514 nombrándolo.';
COMMENT ON FUNCTION public._customs_keep_snapshot() IS
  'H8, permanencia: los vehículos vivos en una fase que pide customs.dui o customs.taxes_paid de forma bloqueante, con las que hoy cumplen (la verdad). Sin fases que las pidan, vacío.';
COMMENT ON FUNCTION public._customs_keep_check(jsonb) IS
  'H8, permanencia: compara con el snapshot de antes de la sentencia; un vehículo vivo en la MISMA fase que perdió una clave que la fase todavía pide → 23514 nombrando el primero y cuántos más.';
COMMENT ON FUNCTION public.customs_keep_before() IS
  'H8, permanencia: trigger BEFORE de sentencia (customs_declaration_vehicles, customs_declarations, vehicle_expenses, expense_categories). Guarda el snapshot en una variable local de la transacción. Una sentencia anidada (pg_trigger_depth() > 1) la cubre la de afuera.';
COMMENT ON FUNCTION public.customs_keep_after() IS
  'H8, permanencia: trigger AFTER de sentencia; compara con el snapshot (_customs_keep_check) y lo limpia.';
COMMENT ON FUNCTION public.set_phase_customs_window(uuid, boolean, timestamp with time zone) IS
  'H8: enciende o apaga allows_customs_declaration de una fase de USA. Gate logistics.state_config.write (42501). p_expected_updated_at: PT409 si la fase cambió. Sin cambio real no escribe ni audita; con cambio deja una fila state_updated con el nombre de la fase y la marca vieja y la nueva. SECURITY DEFINER.';
COMMENT ON FUNCTION public.set_expense_category_purpose(uuid, text) IS
  'H13: marca (p_purpose = ''customs_taxes'') o desmarca (NULL) «Se usa como» de una categoría de gasto. Gate logistics.catalog.write (42501). Si otra ya la tiene, 23505 nombrándola. Desmarcar pasa por la permanencia (23514 si deja a alguien sin «Tributos pagados» en una fase que la pide). Audita expense_category_updated. SECURITY DEFINER.';
COMMENT ON FUNCTION public.set_document_type_purpose(uuid, text) IS
  'H13: marca (''customs_tax_receipt'') o desmarca (NULL) «Se usa como» de un tipo de documento: el tipo con el que «Registrar pago» archiva el comprobante. No decide ningún veredicto. Gate logistics.catalog.write (42501); otra con la marca 23505. Audita document_type_updated. SECURITY DEFINER.';
COMMENT ON FUNCTION public.customs_declaration_list(text, text, boolean, integer) IS
  'H8: la hoja de /logistica/declaraciones, agrupada: en_fase (algún vehículo en curso en una fase con allows_customs_declaration encendida), otra (lo demás en curso, o sin vehículos) y terminada (todos sus vehículos en fases finales; sólo con p_include_finished). INVOKER: la RLS recorta. p_q es un patrón ILIKE sobre dui_number ya escapado.';

ALTER FUNCTION public._customs_tax_category_id() OWNER TO postgres;
ALTER FUNCTION public.logistics_customs_tax_status(uuid[]) OWNER TO postgres;
ALTER FUNCTION public._vehicle_customs_truth(uuid, text) OWNER TO postgres;
ALTER FUNCTION public._vehicle_customs_fact(uuid, text) OWNER TO postgres;
ALTER FUNCTION public._vehicle_state_requirement_fields() OWNER TO postgres;
ALTER FUNCTION public._vehicle_field_is_set(uuid, text) OWNER TO postgres;
ALTER FUNCTION public.vehicle_customs_facts(uuid[]) OWNER TO postgres;
ALTER FUNCTION public._customs_window_message(text, text, text) OWNER TO postgres;
ALTER FUNCTION public._customs_window_assert(uuid, text) OWNER TO postgres;
ALTER FUNCTION public.customs_declaration_vehicle_window() OWNER TO postgres;
ALTER FUNCTION public.customs_declaration_delete_window() OWNER TO postgres;
ALTER FUNCTION public._customs_keep_snapshot() OWNER TO postgres;
ALTER FUNCTION public._customs_keep_check(jsonb) OWNER TO postgres;
ALTER FUNCTION public.customs_keep_before() OWNER TO postgres;
ALTER FUNCTION public.customs_keep_after() OWNER TO postgres;
ALTER FUNCTION public.set_phase_customs_window(uuid, boolean, timestamp with time zone) OWNER TO postgres;
ALTER FUNCTION public.set_expense_category_purpose(uuid, text) OWNER TO postgres;
ALTER FUNCTION public.set_document_type_purpose(uuid, text) OWNER TO postgres;
ALTER FUNCTION public.customs_declaration_list(text, text, boolean, integer) OWNER TO postgres;

-- Lo que leen las funciones INVOKER que ejecuta authenticated: la marca, el veredicto, el catálogo,
-- el evaluador, la clave con su regla de acceso, los hechos para la ficha y la lista.
REVOKE ALL ON FUNCTION public._customs_tax_category_id() FROM PUBLIC;
REVOKE ALL ON FUNCTION public._customs_tax_category_id() FROM anon;
GRANT ALL ON FUNCTION public._customs_tax_category_id() TO authenticated;
GRANT ALL ON FUNCTION public._customs_tax_category_id() TO service_role;
-- Un CREATE OR REPLACE repite su REVOKE: la red de anon no ve la migración original.
REVOKE ALL ON FUNCTION public.logistics_customs_tax_status(uuid[]) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.logistics_customs_tax_status(uuid[]) FROM anon;
GRANT ALL ON FUNCTION public.logistics_customs_tax_status(uuid[]) TO authenticated;
GRANT ALL ON FUNCTION public.logistics_customs_tax_status(uuid[]) TO service_role;
REVOKE ALL ON FUNCTION public._vehicle_state_requirement_fields() FROM PUBLIC;
REVOKE ALL ON FUNCTION public._vehicle_state_requirement_fields() FROM anon;
GRANT ALL ON FUNCTION public._vehicle_state_requirement_fields() TO authenticated;
GRANT ALL ON FUNCTION public._vehicle_state_requirement_fields() TO service_role;
REVOKE ALL ON FUNCTION public._vehicle_field_is_set(uuid, text) FROM PUBLIC;
REVOKE ALL ON FUNCTION public._vehicle_field_is_set(uuid, text) FROM anon;
GRANT ALL ON FUNCTION public._vehicle_field_is_set(uuid, text) TO authenticated;
GRANT ALL ON FUNCTION public._vehicle_field_is_set(uuid, text) TO service_role;
REVOKE ALL ON FUNCTION public._vehicle_customs_fact(uuid, text) FROM PUBLIC;
REVOKE ALL ON FUNCTION public._vehicle_customs_fact(uuid, text) FROM anon;
GRANT ALL ON FUNCTION public._vehicle_customs_fact(uuid, text) TO authenticated;
GRANT ALL ON FUNCTION public._vehicle_customs_fact(uuid, text) TO service_role;
REVOKE ALL ON FUNCTION public.vehicle_customs_facts(uuid[]) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.vehicle_customs_facts(uuid[]) FROM anon;
GRANT ALL ON FUNCTION public.vehicle_customs_facts(uuid[]) TO authenticated;
GRANT ALL ON FUNCTION public.vehicle_customs_facts(uuid[]) TO service_role;
REVOKE ALL ON FUNCTION public.customs_declaration_list(text, text, boolean, integer) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.customs_declaration_list(text, text, boolean, integer) FROM anon;
GRANT ALL ON FUNCTION public.customs_declaration_list(text, text, boolean, integer) TO authenticated;
GRANT ALL ON FUNCTION public.customs_declaration_list(text, text, boolean, integer) TO service_role;

-- La verdad, la ventana y la permanencia no son para nadie desde la API: sólo las ejecuta el motor.
REVOKE ALL ON FUNCTION public._vehicle_customs_truth(uuid, text) FROM PUBLIC;
REVOKE ALL ON FUNCTION public._vehicle_customs_truth(uuid, text) FROM anon;
REVOKE ALL ON FUNCTION public._vehicle_customs_truth(uuid, text) FROM authenticated;
GRANT ALL ON FUNCTION public._vehicle_customs_truth(uuid, text) TO service_role;
REVOKE ALL ON FUNCTION public._customs_window_message(text, text, text) FROM PUBLIC;
REVOKE ALL ON FUNCTION public._customs_window_message(text, text, text) FROM anon;
REVOKE ALL ON FUNCTION public._customs_window_message(text, text, text) FROM authenticated;
GRANT ALL ON FUNCTION public._customs_window_message(text, text, text) TO service_role;
REVOKE ALL ON FUNCTION public._customs_window_assert(uuid, text) FROM PUBLIC;
REVOKE ALL ON FUNCTION public._customs_window_assert(uuid, text) FROM anon;
REVOKE ALL ON FUNCTION public._customs_window_assert(uuid, text) FROM authenticated;
GRANT ALL ON FUNCTION public._customs_window_assert(uuid, text) TO service_role;
REVOKE ALL ON FUNCTION public.customs_declaration_vehicle_window() FROM PUBLIC;
REVOKE ALL ON FUNCTION public.customs_declaration_vehicle_window() FROM anon;
REVOKE ALL ON FUNCTION public.customs_declaration_vehicle_window() FROM authenticated;
GRANT ALL ON FUNCTION public.customs_declaration_vehicle_window() TO service_role;
REVOKE ALL ON FUNCTION public.customs_declaration_delete_window() FROM PUBLIC;
REVOKE ALL ON FUNCTION public.customs_declaration_delete_window() FROM anon;
REVOKE ALL ON FUNCTION public.customs_declaration_delete_window() FROM authenticated;
GRANT ALL ON FUNCTION public.customs_declaration_delete_window() TO service_role;
REVOKE ALL ON FUNCTION public._customs_keep_snapshot() FROM PUBLIC;
REVOKE ALL ON FUNCTION public._customs_keep_snapshot() FROM anon;
REVOKE ALL ON FUNCTION public._customs_keep_snapshot() FROM authenticated;
GRANT ALL ON FUNCTION public._customs_keep_snapshot() TO service_role;
REVOKE ALL ON FUNCTION public._customs_keep_check(jsonb) FROM PUBLIC;
REVOKE ALL ON FUNCTION public._customs_keep_check(jsonb) FROM anon;
REVOKE ALL ON FUNCTION public._customs_keep_check(jsonb) FROM authenticated;
GRANT ALL ON FUNCTION public._customs_keep_check(jsonb) TO service_role;
REVOKE ALL ON FUNCTION public.customs_keep_before() FROM PUBLIC;
REVOKE ALL ON FUNCTION public.customs_keep_before() FROM anon;
REVOKE ALL ON FUNCTION public.customs_keep_before() FROM authenticated;
GRANT ALL ON FUNCTION public.customs_keep_before() TO service_role;
REVOKE ALL ON FUNCTION public.customs_keep_after() FROM PUBLIC;
REVOKE ALL ON FUNCTION public.customs_keep_after() FROM anon;
REVOKE ALL ON FUNCTION public.customs_keep_after() FROM authenticated;
GRANT ALL ON FUNCTION public.customs_keep_after() TO service_role;

-- Las tres RPC de la API: con EXECUTE para authenticated (cada una vuelve a exigir su permiso).
REVOKE ALL ON FUNCTION public.set_phase_customs_window(uuid, boolean, timestamp with time zone) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.set_phase_customs_window(uuid, boolean, timestamp with time zone) FROM anon;
GRANT ALL ON FUNCTION public.set_phase_customs_window(uuid, boolean, timestamp with time zone) TO authenticated;
GRANT ALL ON FUNCTION public.set_phase_customs_window(uuid, boolean, timestamp with time zone) TO service_role;
REVOKE ALL ON FUNCTION public.set_expense_category_purpose(uuid, text) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.set_expense_category_purpose(uuid, text) FROM anon;
GRANT ALL ON FUNCTION public.set_expense_category_purpose(uuid, text) TO authenticated;
GRANT ALL ON FUNCTION public.set_expense_category_purpose(uuid, text) TO service_role;
REVOKE ALL ON FUNCTION public.set_document_type_purpose(uuid, text) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.set_document_type_purpose(uuid, text) FROM anon;
GRANT ALL ON FUNCTION public.set_document_type_purpose(uuid, text) TO authenticated;
GRANT ALL ON FUNCTION public.set_document_type_purpose(uuid, text) TO service_role;

COMMIT;
