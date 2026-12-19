-- =============================================================================
-- medicion-a3-vehicle-transport.sql — A3 de `docs/DECISIONES.md` › «Repuestos»
-- =============================================================================
--
-- QUÉ ES
--   Medición de SOLO LECTURA en producción, antes de aplicar la migración
--   `20261001130000_vehicle_transport.sql`. No la corre Claude Code: la corre
--   el usuario, a mano, en el SQL editor de producción (Supabase Studio),
--   antes del deploy. Es sólo `SELECT`s: no escribe nada, no hace falta
--   transacción ni ROLLBACK.
--
-- QUÉ MIDE (cuatro resultados, cada uno su propia consulta de abajo)
--   1. Cuántas filas va a crear el backfill de `vehicle_transport` — el mismo
--      `WHERE sv.removed_at IS NULL` que usa la migración, para que el número
--      cuadre exacto con el backfill real.
--   2. Cuántos vehículos tienen MÁS DE UN embarque activo a la vez, y cuáles
--      (`vehicle_id`). El backfill asume que hay a lo sumo uno —lo garantiza
--      `shipment_vehicles_active_vehicle_uq`, un índice único parcial sobre
--      `vehicle_id` con `WHERE removed_at IS NULL`— pero esta consulta lo
--      mide contra datos reales en vez de confiar ciegamente en el catálogo.
--      Tiene que dar cero filas; si no, el backfill (que de todos modos
--      resuelve con `DISTINCT ON (vehicle_id) ORDER BY added_at DESC`, el más
--      reciente) silenciosamente estaría descartando un embarque "activo"
--      más viejo, y vale la pena saberlo antes del deploy.
--   3. Cuántos embarques activos no tienen ni naviera ni ningún puerto
--      cargado — esas filas van a backfillear una `vehicle_transport` casi
--      vacía (sólo con `booking_reference`/fechas si las tiene). No bloquea
--      nada, es una referencia de qué tan completos están los datos de
--      origen.
--   4. Qué roles reciben la clave nueva `logistics.transport.write` — es
--      exactamente la condición `INSERT … SELECT` que usa la migración
--      (`role_permissions` con `permission_key = 'logistics.shipment.write'`),
--      así que este resultado es lo que la migración va a conceder, letra por
--      letra, incluidos roles aditivos que sólo existen en producción.
--
-- QUÉ SE DECIDE CON EL RESULTADO
--   1 y 4 son el número y la lista que se esperan ver reflejados en
--   `vehicle_transport`/`role_permissions` después del deploy — sirven para
--   confirmar el resultado, no para decidir nada por sí solos. 2 debería dar
--   cero: si no, hay que revisar esos vehículos a mano antes de confiar en
--   que el backfill tomó el embarque correcto. 3 es sólo informativo.
--
-- CÓMO CORRERLO
--   Pegar en el SQL editor de producción (Supabase Studio) y ejecutar, ANTES
--   de aplicar la migración (`shipment_vehicles`/`shipments` tienen que
--   existir con sus datos reales; `vehicle_transport`/
--   `logistics.transport.write` todavía no).
-- =============================================================================

-- 1. Filas que va a crear el backfill.
select count(distinct vehicle_id) as backfill_filas_esperadas
from public.shipment_vehicles
where removed_at is null;

-- 2. Vehículos con más de un embarque activo a la vez (debería ser 0 filas).
select vehicle_id, count(*) as embarques_activos
from public.shipment_vehicles
where removed_at is null
group by vehicle_id
having count(*) > 1
order by embarques_activos desc, vehicle_id;

-- 3. Embarques activos sin naviera ni ningún puerto.
select count(*) as embarques_activos_sin_naviera_ni_puertos
from public.shipment_vehicles sv
join public.shipments s on s.id = sv.shipment_id
where sv.removed_at is null
  and s.carrier_company_id is null
  and s.origin_port_id is null
  and s.destination_port_id is null;

-- 4. Roles que van a recibir logistics.transport.write (hoy tienen
--    logistics.shipment.write — incluye roles aditivos propios de producción).
select r.key, r.name
from public.roles r
join public.role_permissions rp on rp.role_id = r.id
where rp.permission_key = 'logistics.shipment.write'
order by r.key;
