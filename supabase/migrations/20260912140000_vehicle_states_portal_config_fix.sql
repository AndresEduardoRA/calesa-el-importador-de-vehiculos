-- Corrige dos filas de la configuración de portal cargada por
-- 20260912130000_vehicle_states_portal_config.sql (no se edita esa
-- migración, se corrige con una nueva).
--
-- 1. "Alistamiento / preparación final" pasa a visible. Había quedado en el
--    grupo de ocultas por error de clasificación (se la trató como la vieja
--    "En reparación / preparación"), pero 02_catalogos.sql aclara que esa
--    fase no se jubiló: se renombró justamente para no confundirla con la
--    chapería de Chile, y es el alistamiento en Bolivia previo a la entrega
--    (sort_order 85).
-- 2. "En patio" cambia de etiqueta/descripción: sin el cambio, el cliente
--    leía «Listo en patio» (orden 80) seguido de «Alistamiento final»
--    (orden 85), que se contradicen — «listo» y todavía en alistamiento no
--    pueden ser verdad a la vez.
--
-- Mismas reglas que la migración anterior: resuelve por
-- vehicle_states.name en tiempo de ejecución (nunca por uuid), es
-- idempotente, y avisa con RAISE NOTICE si algún nombre no matchea en vez
-- de fallar.

update public.vehicle_states as vs
set
  is_client_visible = cfg.is_client_visible,
  client_label = cfg.client_label,
  client_description = cfg.client_description,
  updated_at = now()
from (
  values
    ('Alistamiento / preparación final', true, 'Alistamiento final', 'Limpieza, detalles y revisión final antes de entregártelo.'),
    ('En patio', true, 'Llegó a nuestro patio', 'Tu vehículo ya está en nuestro patio en Bolivia.')
) as cfg(name, is_client_visible, client_label, client_description)
where vs.name = cfg.name;

do $$
declare
  missing record;
begin
  for missing in
    select cfg.name
    from (
      values
        ('Alistamiento / preparación final'), ('En patio')
    ) as cfg(name)
    where not exists (
      select 1 from public.vehicle_states vs where vs.name = cfg.name
    )
  loop
    raise notice 'vehicle_states.name no encontrado, corrección de portal no aplicada: %', missing.name;
  end loop;
end $$;
