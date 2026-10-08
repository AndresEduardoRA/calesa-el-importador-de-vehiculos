-- Paso 1 de «chapería, llegadas y vencimientos» (docs/diseno-chaperia-llegadas-vencimientos.md §3):
-- LLEGADAS REALES. Dos fechas que se cargan a mano en la tarjeta «Transporte» y que una fase puede
-- pedir como requisito de dato. docs/DECISIONES.md, 2026-10-08.
--
-- Qué deja esta migración:
--   1. vehicle_transport.chile_arrived_at y vehicle_transport.workshop_arrived_at (date, NULL). Son
--      fechas REALES, no derivadas del historial de fases: la «Llegada estimada» (eta) no cambia, y
--      no hay backfill (copiar «Puerto de Chile» del historial sería una fecha de sistema presentada
--      como real).
--   2. Un trigger BEFORE INSERT OR UPDATE (vehicle_transport_real_dates_guard) que rechaza con 23514,
--      también por la API y por la edición en grupo: llegada a Chile anterior a la salida (cuando las
--      dos están), llegada al chapista anterior a la de Chile, y cualquiera de las dos posterior a
--      hoy EN HORA DE LA PAZ (no la del servidor). Una llegada a Chile con la salida vacía se permite.
--   3. Las claves 'transport.chile_arrived_at' y 'transport.workshop_arrived_at' en el catálogo cerrado
--      _vehicle_state_requirement_fields() y sus dos ramas (alias vt, no v) en _vehicle_field_is_set().
--
-- NO redefine change_vehicle_state ni set_vehicle_shipment_transport (su lista blanca no aprende las
-- llegadas; si el dueño adelanta la salida de un grupo por encima de una llegada ya cargada, este
-- trigger rechaza la sentencia entera nombrando el vehículo). La permanencia de fase (H2) es gratis:
-- sus triggers sobre vehicle_transport se disparan con cualquier UPDATE, sin lista de columnas.
--
-- VERIFICACIÓN DE SOLO LECTURA — correr en producción ANTES de aplicar a mano. Cuenta las filas de
-- vehicle_transport con la salida posterior a hoy (hora de La Paz). Tiene que dar 0: una salida a
-- futuro deja imposible cargar una llegada real hasta que pase (llegada ≥ salida y llegada ≤ hoy), y
-- sería una fecha de salida mal tipeada. Si da más de 0, no rompe nada de esta migración (las
-- columnas nacen NULL y el trigger no mira filas viejas mientras no se escriban), pero conviene
-- revisar esas filas antes de pedirle a nadie que cargue llegadas.
--
--   SELECT count(*) AS salidas_en_el_futuro
--     FROM public.vehicle_transport
--    WHERE departed_at > (now() AT TIME ZONE 'America/La_Paz')::date;
--
-- No hay tabla, política ni clave de permiso nueva: rbac-smoke --check no cambia.

BEGIN;

-- ── 1. Las dos columnas ─────────────────────────────────────────────────────────────────────
ALTER TABLE public.vehicle_transport
    ADD COLUMN chile_arrived_at date,
    ADD COLUMN workshop_arrived_at date;

COMMENT ON COLUMN public.vehicle_transport.chile_arrived_at IS 'Llegada REAL a Chile (fecha que alguien cargó a mano, puede ser anterior al clic). No es la llegada estimada (eta) ni la fecha en que el vehículo entró a una fase. Sólo se valida contra la salida (no anterior) y contra hoy en La Paz (no posterior): vehicle_transport_real_dates_guard, 23514. Una fase la puede pedir como dato: transport.chile_arrived_at.';
COMMENT ON COLUMN public.vehicle_transport.workshop_arrived_at IS 'Llegada REAL al chapista (fecha cargada a mano). No anterior a chile_arrived_at ni posterior a hoy en La Paz: vehicle_transport_real_dates_guard, 23514. Una fase la puede pedir como dato: transport.workshop_arrived_at. Repite el nombre de part_items.workshop_arrived_at («Llegada a taller», repuestos), que es otra cosa.';

-- ── 2. El trigger de fechas ─────────────────────────────────────────────────────────────────
-- SECURITY INVOKER: lo único que lee fuera de la fila es el nombre y el lote del vehículo, para el
-- mensaje, y lo lee con la identidad de quien escribe (la RLS de vehicles, con su RESTRICTIVE de la
-- papelera, decide si se puede nombrar; si no, el mensaje sale sin el vehículo). Así no se suma una
-- función DEFINER que lea la raíz `vehicles` (trash-readers.ts). La edición en grupo corre como
-- DEFINER, así que ahí el vehículo siempre se nombra.
CREATE FUNCTION public.vehicle_transport_real_dates_guard() RETURNS trigger
    LANGUAGE plpgsql
    SET search_path TO 'public'
    AS $$
declare
  v_today date := (now() at time zone 'America/La_Paz')::date;
  v_name  text;
  v_lot   text;
  v_who   text := '';
  v_msg   text;
begin
  if new.chile_arrived_at is null and new.workshop_arrived_at is null then
    return new;
  end if;

  if new.chile_arrived_at is not null
     and new.departed_at is not null
     and new.chile_arrived_at < new.departed_at then
    v_msg := format('La llegada a Chile (%s) no puede ser anterior a la salida (%s). Corregí la que esté mal.',
                    to_char(new.chile_arrived_at, 'DD/MM/YYYY'), to_char(new.departed_at, 'DD/MM/YYYY'));
  elsif new.workshop_arrived_at is not null
        and new.chile_arrived_at is not null
        and new.workshop_arrived_at < new.chile_arrived_at then
    v_msg := format('La llegada al chapista (%s) no puede ser anterior a la llegada a Chile (%s). Corregí la que esté mal.',
                    to_char(new.workshop_arrived_at, 'DD/MM/YYYY'), to_char(new.chile_arrived_at, 'DD/MM/YYYY'));
  elsif new.chile_arrived_at is not null and new.chile_arrived_at > v_today then
    v_msg := format('La llegada a Chile (%s) no puede ser posterior a hoy (%s). Para lo que viene está la llegada estimada.',
                    to_char(new.chile_arrived_at, 'DD/MM/YYYY'), to_char(v_today, 'DD/MM/YYYY'));
  elsif new.workshop_arrived_at is not null and new.workshop_arrived_at > v_today then
    v_msg := format('La llegada al chapista (%s) no puede ser posterior a hoy (%s). Para lo que viene está la llegada estimada.',
                    to_char(new.workshop_arrived_at, 'DD/MM/YYYY'), to_char(v_today, 'DD/MM/YYYY'));
  end if;

  if v_msg is null then
    return new;
  end if;

  select v.name, v.lot into v_name, v_lot from public.vehicles v where v.id = new.vehicle_id;
  if v_name is not null then
    v_who := format(' Vehículo: «%s» (lote %s).', v_name, v_lot);
  end if;
  raise exception '%', v_msg || v_who using errcode = '23514';
end;
$$;

ALTER FUNCTION public.vehicle_transport_real_dates_guard() OWNER TO postgres;

COMMENT ON FUNCTION public.vehicle_transport_real_dates_guard() IS 'Paso 1 de chapería/llegadas/vencimientos (docs/diseno-chaperia-llegadas-vencimientos.md §3.1): trigger BEFORE INSERT OR UPDATE de vehicle_transport. Rechaza con 23514 y un mensaje con las dos fechas en dd/mm/aaaa (más el vehículo): llegada a Chile anterior a la salida (cuando las dos están; con la salida vacía se permite), llegada al chapista anterior a la de Chile, y cualquiera de las dos posterior a hoy en hora de La Paz (no la del servidor, UTC). Un CHECK no puede: «hoy» depende de now() y el mensaje no diría las dos fechas. También lo disparan la edición en grupo (set_vehicle_shipment_transport) y un upsert por la API. SECURITY INVOKER: el nombre del vehículo en el mensaje sale con la RLS de quien escribe.';

REVOKE ALL ON FUNCTION public.vehicle_transport_real_dates_guard() FROM PUBLIC;
REVOKE ALL ON FUNCTION public.vehicle_transport_real_dates_guard() FROM anon;

CREATE TRIGGER trg_vehicle_transport_real_dates BEFORE INSERT OR UPDATE ON public.vehicle_transport
    FOR EACH ROW EXECUTE FUNCTION public.vehicle_transport_real_dates_guard();

-- ── 3. El catálogo cerrado y su evaluador (cuerpos vigentes del aplastado + dos claves) ──────
CREATE OR REPLACE FUNCTION public._vehicle_state_requirement_fields() RETURNS TABLE(field_key text, label text)
    LANGUAGE sql STABLE
    AS $$
  VALUES
    ('transport.carrier',           'Naviera'),
    ('transport.origin_port',       'Puerto de origen'),
    ('transport.destination_port',  'Puerto de destino'),
    ('transport.container_number',  'Contenedor'),
    ('transport.booking_reference', 'Booking / BL'),
    ('transport.departed_at',       'Fecha de salida'),
    ('transport.eta',               'Llegada estimada'),
    ('transport.chile_arrived_at',    'Llegada a Chile'),
    ('transport.workshop_arrived_at', 'Llegada al chapista'),
    ('vehicle.vin',                 'VIN'),
    ('vehicle.current_lead',        'Cliente vinculado'),
    ('customs.dui',                 'Tiene DUI'),
    ('customs.taxes_paid',          'Tributos pagados')
$$;

COMMENT ON FUNCTION public._vehicle_state_requirement_fields() IS 'Catálogo de field_key válidos para un requisito `kind = ''field''` del flujo de vehículos, con su etiqueta legible. Fijo por código (docs/repuestos-y-flujos.md §2.3) — agregar una clave es una migración nueva, no una fila de datos. Usado por el trigger de validación y por la auditoría; NO evalúa si el dato está cargado (eso es _vehicle_field_is_set(), A5b). H8 (20261005160000) suma customs.dui y customs.taxes_paid. 20261008110000 suma transport.chile_arrived_at («Llegada a Chile») y transport.workshop_arrived_at («Llegada al chapista»), las dos llegadas REALES de vehicle_transport.';

REVOKE ALL ON FUNCTION public._vehicle_state_requirement_fields() FROM PUBLIC;
REVOKE ALL ON FUNCTION public._vehicle_state_requirement_fields() FROM anon;

CREATE OR REPLACE FUNCTION public._vehicle_field_is_set(p_vehicle_id uuid, p_field_key text) RETURNS boolean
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
      WHEN 'transport.chile_arrived_at'    THEN vt.chile_arrived_at IS NOT NULL
      WHEN 'transport.workshop_arrived_at' THEN vt.workshop_arrived_at IS NOT NULL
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

COMMENT ON FUNCTION public._vehicle_field_is_set(p_vehicle_id uuid, p_field_key text) IS 'Evalúa si un dato de vehicle_transport/vehicles está cargado (no nulo; si es texto, no en blanco), para un requisito kind = ''field''. Catálogo de claves válidas en _vehicle_state_requirement_fields(). SECURITY INVOKER desde 20261001170000: la RLS de vehicle_transport y de vehicles decide qué ve cada llamante; change_vehicle_state() ve todo por ser DEFINER. H8 (20261005160000): customs.dui y customs.taxes_paid se delegan en _vehicle_customs_fact(), que sólo da true a quien ve la logística del vehículo (también dentro de la RPC: sin oráculo). 20261008110000: transport.chile_arrived_at y transport.workshop_arrived_at leen vt (vehicle_transport), no v: la lista UPDATE OF de los triggers de permanencia de vehicles no cambia. Un vehículo sin fila de transporte da false. docs/repuestos-y-flujos.md §2.2, §2.3; docs/DECISIONES.md (A5b-fix, paso de Nacionalización, llegadas reales).';

REVOKE ALL ON FUNCTION public._vehicle_field_is_set(p_vehicle_id uuid, p_field_key text) FROM PUBLIC;
REVOKE ALL ON FUNCTION public._vehicle_field_is_set(p_vehicle_id uuid, p_field_key text) FROM anon;

COMMIT;
