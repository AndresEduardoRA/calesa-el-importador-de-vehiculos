-- Carga la configuración de portal (is_client_visible / client_label /
-- client_description) para las 24 fases de vehicle_states. Es una decisión
-- de negocio ya tomada, no una inferencia: 11 fases visibles con nombre y
-- descripción para el cliente, 13 explícitamente ocultas.
--
-- Resuelve por vehicle_states.name (nunca por uuid) para no asumir que las
-- filas del seed existen con un id fijo. Idempotente: correrla más de una
-- vez deja el mismo resultado. Si algún nombre no matchea ninguna fila, no
-- falla — deja constancia con RAISE NOTICE.
--
-- "En reparación / preparación" no existe como nombre actual: el seed
-- (supabase/seed/02_catalogos.sql) renombró esa fila a "Alistamiento /
-- preparación final" para no confundirla con las fases de chapería de
-- Chile. Se usa ese nombre en su lugar, verificado contra la base local.

update public.vehicle_states as vs
set
  is_client_visible = cfg.is_client_visible,
  client_label = cfg.client_label,
  client_description = cfg.client_description,
  updated_at = now()
from (
  values
    ('Subasta ganada', true, 'Vehículo confirmado', 'Tu vehículo quedó asegurado a tu nombre y empieza el proceso de importación.'),
    ('En patio/warehouse USA', true, 'Preparando el envío', 'Se completa la documentación y se coordina el embarque.'),
    ('Embarcado (naviera)', true, 'En viaje', 'Tu vehículo salió de origen y está en tránsito marítimo.'),
    ('Arribado a puerto Chile', true, 'Llegó a puerto', 'Desembarcó y empieza el tramo terrestre.'),
    ('Chapería finalizada / control de calidad', true, 'Control de calidad', 'Tu vehículo pasó la revisión final de condiciones.'),
    ('En tránsito terrestre a Bolivia', true, 'En camino a Bolivia', 'Viaja por tierra hacia la frontera.'),
    ('En nacionalización (aduana Bolivia)', true, 'En nacionalización', 'Trámites aduaneros de importación en curso.'),
    ('RUAT en trámite', true, 'Placa en trámite', 'Empadronamiento y placa en el municipio.'),
    ('En patio', true, 'Listo en patio', 'Tu vehículo está en nuestro patio, listo para la entrega.'),
    ('En proceso de entrega', true, 'Coordinando la entrega', 'Estamos cerrando la transferencia y el día de entrega.'),
    ('Entregado', true, 'Entregado', 'Tu vehículo fue entregado.'),
    ('En subasta', false, null, null),
    ('Pendiente de resultado', false, null, null),
    ('Grúa a patio USA', false, null, null),
    ('Alistamiento / preparación final', false, null, null),
    ('Subasta perdida', false, null, null),
    ('En tránsito', false, null, null),
    ('En aduana', false, null, null),
    ('Liberado de aduana', false, null, null),
    ('En chapería (Chile)', false, null, null),
    ('Reservado', false, null, null),
    ('Pago parcial', false, null, null),
    ('Pago completo', false, null, null),
    ('Cancelado', false, null, null)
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
        ('Subasta ganada'), ('En patio/warehouse USA'), ('Embarcado (naviera)'),
        ('Arribado a puerto Chile'), ('Chapería finalizada / control de calidad'),
        ('En tránsito terrestre a Bolivia'), ('En nacionalización (aduana Bolivia)'),
        ('RUAT en trámite'), ('En patio'), ('En proceso de entrega'), ('Entregado'),
        ('En subasta'), ('Pendiente de resultado'), ('Grúa a patio USA'),
        ('Alistamiento / preparación final'), ('Subasta perdida'), ('En tránsito'),
        ('En aduana'), ('Liberado de aduana'), ('En chapería (Chile)'), ('Reservado'),
        ('Pago parcial'), ('Pago completo'), ('Cancelado')
    ) as cfg(name)
    where not exists (
      select 1 from public.vehicle_states vs where vs.name = cfg.name
    )
  loop
    raise notice 'vehicle_states.name no encontrado, config de portal no aplicada: %', missing.name;
  end loop;
end $$;
