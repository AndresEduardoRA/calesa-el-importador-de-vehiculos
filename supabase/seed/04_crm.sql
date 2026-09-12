-- =============================================================================
-- SEED 4 — CRM
-- App de Importación de Vehículos · Supabase
-- -----------------------------------------------------------------------------
-- Leads, sus teléfonos, quién tiene acceso a cada uno, etiquetas, favoritos, el
-- embudo de oportunidades, los seguimientos y el enlace entre leads y vehículos.
--
-- Volumen: 60 leads (LEADS_LIST_PAGE_SIZE = 20 → 3 páginas), ~120 seguimientos
-- y una oportunidad por lead, repartidas por las 5 etapas del embudo.
--
-- QUÉ TRIGGERS SE DEJAN CORRER Y CUÁLES NO:
--   · trg_create_lead_owner_advisor y trg_create_lead_opportunity SÍ corren.
--     Resuelven todo con new.created_by, no con auth.uid(), así que funcionan
--     igual desde el seed. Dejarlos correr es lo que garantiza que cada lead
--     tenga su fila 'owner' en lead_advisors y su oportunidad en la etapa
--     inicial del embudo de su asesor, sin sembrarlas a mano.
--   · trg_log_leads se DESACTIVA: escribe en audit_logs con auth.uid(), que
--     desde el seed es NULL. Los audit_logs se siembran a mano en 07_actividad.
--
-- Depende de: 01_base.sql (perfiles y embudos), 02_catalogos.sql (etiquetas) y
-- 03_inventario.sql (vehículos y catálogo Oficina).
-- =============================================================================

BEGIN;

-- -----------------------------------------------------------------------------
-- 1. LEADS — 60
-- -----------------------------------------------------------------------------
-- Cubre los 3 lead_type y los 8 lead_origin. 6 quedan con deleted_at.
-- `last_follow_up_at` viejo en un grupo, a propósito: son los que la app marca
-- como inactivos y los que puede reclamar acquire_inactive_lead().
-- -----------------------------------------------------------------------------
ALTER TABLE public.leads DISABLE TRIGGER trg_log_leads;

INSERT INTO public.leads (
  id, full_name, primary_phone, type, origin, address, city, country, age, gender,
  notes, created_by, last_follow_up_at, created_at, updated_at, deleted_at
)
SELECT
  ('c0000000-0000-0000-0000-' || lpad(i::text, 12, '0'))::uuid,
  (ARRAY['Juan Carlos','María Elena','José Luis','Ana Gabriela','Luis Fernando','Rosa María',
         'Marco Antonio','Patricia','Jorge','Silvia','Roberto','Claudia','Fernando','Verónica',
         'Ramiro','Daniela','Óscar','Mariana','Álvaro','Lucía','Gonzalo','Andrea','Sergio',
         'Natalia','Iván','Carla','Rodrigo','Paola','Mauricio','Ximena'])[1 + (i % 30)]
    || ' ' ||
  (ARRAY['Gutiérrez','Mamani','Rojas','Céspedes','Vaca Díez','Choque','Ribera','Añez','Suárez',
         'Terceros','Justiniano','Arispe','Careaga','Peredo','Balcázar','Egüez','Montaño',
         'Salvatierra','Ortiz','Chávez'])[1 + (i % 20)],
  '+591 7' || lpad((1000000 + i * 13577)::text, 7, '0'),
  (ARRAY['lead','lead','prospect','prospect','client'])[1 + (i % 5)]::public.lead_type,
  (ARRAY['facebook','instagram','tiktok','x','whatsapp','youtube','referido','paracaidista'])[1 + (i % 8)],
  (ARRAY['Av. Banzer km 6','Barrio Equipetrol, calle 5','Av. Alemana 3er anillo','Plan 3000, UV-120',
         'Zona Norte, calle Los Tajibos','Av. Cristo Redentor km 4'])[1 + (i % 6)],
  (ARRAY['Santa Cruz de la Sierra','Santa Cruz de la Sierra','Cochabamba','La Paz','Tarija','Sucre'])[1 + (i % 6)],
  'Bolivia',
  24 + (i * 7) % 42,
  (ARRAY['male','female','other','unspecified'])[1 + (i % 4)],
  (ARRAY[
    'Busca camioneta 4×4 para trabajo en el campo. Presupuesto hasta 30 mil.',
    'Quiere un auto económico de ciudad, primer vehículo.',
    'Consulta por vehículos híbridos. Le preocupa el costo de mantenimiento.',
    'Cliente recurrente, ya compró dos veces. Trato preferencial.',
    'Pide financiamiento. Hay que verificar con el banco antes de avanzar.',
    'Compra para la empresa, necesita factura a nombre de la razón social.',
    'Solo mira precios por ahora, no tiene apuro.',
    'Le interesa permutar su vehículo actual como parte de pago.'
  ])[1 + (i % 8)],
  (ARRAY['00000000-0000-0000-0000-000000000003',
         '00000000-0000-0000-0000-000000000004',
         '00000000-0000-0000-0000-000000000005',
         '00000000-0000-0000-0000-000000000008',
         '00000000-0000-0000-0000-000000000009',
         '00000000-0000-0000-0000-000000000001'])[1 + (i % 6)]::uuid,
  -- Los índices 41-52 quedan sin seguimiento hace más de un mes: son los
  -- "inactivos" que puede reclamar otro asesor.
  CASE WHEN i BETWEEN 41 AND 52 THEN now() - make_interval(days => 45 + i)
       ELSE now() - make_interval(days => (i % 20)) END,
  now() - make_interval(days => 200 - (i * 3)),
  now() - make_interval(days => (i % 12)),
  CASE WHEN i IN (7, 19, 28, 37, 49, 58) THEN now() - make_interval(days => (i % 11) + 2) END
FROM generate_series(1, 60) AS i;

ALTER TABLE public.leads ENABLE TRIGGER trg_log_leads;


-- -----------------------------------------------------------------------------
-- 2. TELÉFONOS AUXILIARES
-- -----------------------------------------------------------------------------
INSERT INTO public.lead_phones (lead_id, phone, label)
SELECT l.id,
       '+591 6' || lpad((2000000 + (right(l.id::text, 4))::int * 971 + n)::text, 7, '0'),
       (ARRAY['Trabajo','Fijo casa','WhatsApp negocios','Secretaria','Familiar'])[n]
FROM public.leads l
CROSS JOIN generate_series(1, 2) AS n
WHERE (right(l.id::text, 4))::int % 3 = 0;


-- -----------------------------------------------------------------------------
-- 3. ACCESOS COMPARTIDOS
-- -----------------------------------------------------------------------------
-- La fila 'owner' de cada lead ya la creó trg_create_lead_owner_advisor. Acá se
-- agregan solo los accesos COMPARTIDOS, que es lo que el trigger no hace, más
-- un caso de acceso revocado.
-- -----------------------------------------------------------------------------
INSERT INTO public.lead_advisors (lead_id, advisor_id, access_type, shared_by, acquired_at)
SELECT l.id,
       CASE WHEN (right(l.id::text, 4))::int % 2 = 0
            THEN '00000000-0000-0000-0000-000000000003'::uuid
            ELSE '00000000-0000-0000-0000-000000000004'::uuid END,
       'shared',
       l.created_by,
       now() - make_interval(days => (right(l.id::text, 4))::int % 25)
FROM public.leads l
WHERE (right(l.id::text, 4))::int % 7 = 0
  AND l.created_by NOT IN ('00000000-0000-0000-0000-000000000003',
                           '00000000-0000-0000-0000-000000000004');

-- Caso borde: un acceso compartido que fue revocado.
UPDATE public.lead_advisors SET
  revoked_at = now() - interval '4 days',
  revoked_by = '00000000-0000-0000-0000-000000000002'
WHERE access_type = 'shared'
  AND lead_id = 'c0000000-0000-0000-0000-000000000014';


-- -----------------------------------------------------------------------------
-- 4. ETIQUETAS Y FAVORITOS
-- -----------------------------------------------------------------------------
-- lead_tags.owner_id manda: a un lead solo se le pueden poner las etiquetas de
-- su propio asesor, así que el JOIN cruza por dueño.
-- -----------------------------------------------------------------------------
INSERT INTO public.lead_tag_assignments (lead_id, tag_id)
SELECT l.id, t.id
FROM public.leads l
JOIN (
  SELECT id, owner_id, row_number() OVER (PARTITION BY owner_id ORDER BY name) AS n
  FROM public.lead_tags
) AS t ON t.owner_id = l.created_by
WHERE ((right(l.id::text, 4))::int + t.n::int) % 4 = 0;

INSERT INTO public.lead_favorites (lead_id, user_id)
SELECT l.id, l.created_by
FROM public.leads l
WHERE (right(l.id::text, 4))::int % 9 = 0;


-- -----------------------------------------------------------------------------
-- 5. TRANSICIONES PERMITIDAS DEL EMBUDO
-- -----------------------------------------------------------------------------
-- seed_default_pipeline() crea el embudo y sus 5 etapas, pero NO las
-- transiciones: sin filas acá, un embudo permite mover una tarjeta a cualquier
-- columna (no hay restricción declarada). Se siembra el mapa razonable —avanzar
-- de a un paso, retroceder uno, y cerrar como ganado o perdido desde cualquier
-- etapa abierta— para que el tablero tenga algo que validar.
-- -----------------------------------------------------------------------------
INSERT INTO public.pipeline_transitions (pipeline_id, from_stage_id, to_stage_id, created_by)
SELECT f.pipeline_id, f.id, t.id, p.owner_id
FROM public.pipeline_stages f
JOIN public.pipeline_stages t ON t.pipeline_id = f.pipeline_id AND t.id <> f.id
JOIN public.pipelines p ON p.id = f.pipeline_id
WHERE
  -- Avanzar o retroceder un paso.
  abs(t.sort_order - f.sort_order) = 1
  -- Cerrar (ganado o perdido) desde cualquier etapa que no sea de cierre.
  OR ((t.is_won OR t.is_lost) AND NOT f.is_won AND NOT f.is_lost)
ON CONFLICT DO NOTHING;


-- -----------------------------------------------------------------------------
-- 6. OPORTUNIDADES — repartirlas por el embudo
-- -----------------------------------------------------------------------------
-- trg_create_lead_opportunity ya creó UNA oportunidad por lead, en la etapa
-- inicial ("Cotización") del embudo de su asesor, con status 'open'. Acá se las
-- mueve para que el kanban no quede con todo apilado en la primera columna.
--
-- La etapa se resuelve POR NOMBRE dentro del embudo de cada oportunidad, nunca
-- por UUID: los embudos los crea seed_default_pipeline() con ids nuevos en cada
-- reset, así que cualquier UUID hardcodeado acá se rompería.
-- -----------------------------------------------------------------------------
UPDATE public.opportunities o SET
  stage_id         = d.stage_id,
  status           = d.status,
  title            = d.title,
  notes            = d.notes,
  last_activity_at = d.last_activity_at
FROM (
  SELECT
    op.id AS opp_id,
    ps.id AS stage_id,
    x.status,
    'Oportunidad · ' || l.full_name AS title,
    x.notes,
    now() - make_interval(days => (right(l.id::text, 4))::int % 18) AS last_activity_at
  FROM public.opportunities op
  JOIN public.leads l ON l.id = op.lead_id
  CROSS JOIN LATERAL (
    SELECT
      CASE (right(l.id::text, 4))::int % 10
        WHEN 0 THEN 'Cotización'    WHEN 1 THEN 'Cotización'
        WHEN 2 THEN 'Seguimiento'   WHEN 3 THEN 'Seguimiento'  WHEN 4 THEN 'Seguimiento'
        WHEN 5 THEN 'Confirmación'  WHEN 6 THEN 'Confirmación'
        WHEN 7 THEN 'Cerrado Ganado'
        WHEN 8 THEN 'Cerrado Perdido'
        ELSE        'Cotización'
      END AS stage_name,
      CASE (right(l.id::text, 4))::int % 10
        WHEN 7 THEN 'won'
        WHEN 8 THEN 'lost'
        WHEN 9 THEN 'cancelled'
        ELSE        'open'
      END AS status,
      CASE (right(l.id::text, 4))::int % 10
        WHEN 7 THEN 'Cerrada. Se entregó la unidad y el cliente quedó conforme.'
        WHEN 8 THEN 'Perdida: se fue con la competencia por plazo de entrega.'
        WHEN 9 THEN 'Cancelada por el propio cliente, sin motivo declarado.'
        ELSE        NULL
      END AS notes
  ) AS x
  JOIN public.pipeline_stages ps
    ON ps.pipeline_id = op.pipeline_id AND ps.name = x.stage_name
) AS d
WHERE o.id = d.opp_id;

-- Historial: la fila de "Oportunidad creada" ya la puso el trigger. Se agrega
-- el movimiento a la etapa actual para las que se movieron de la inicial.
INSERT INTO public.opportunity_state_history (opportunity_id, from_state_id, to_state_id, changed_by, note, changed_at)
SELECT o.id, init.id, o.stage_id, o.advisor_id,
       'Avance de etapa registrado desde el tablero.',
       o.last_activity_at
FROM public.opportunities o
JOIN public.pipeline_stages init
  ON init.pipeline_id = o.pipeline_id AND init.is_initial
WHERE o.stage_id <> init.id;


-- -----------------------------------------------------------------------------
-- 7. SEGUIMIENTOS DE LEADS — ~120
-- -----------------------------------------------------------------------------
-- Dos por lead. Cubre los 7 follow_up_type, los 3 follow_up_status, ambas
-- visibilidades y los dos detail_format. Los recordatorios pendientes con
-- reminder_at futuro son los que alimentan la agenda y las notificaciones.
--
-- Un lead concentra 12 seguimientos para que su ficha pagine
-- (LEAD_FOLLOW_UPS_PAGE_SIZE = 10).
-- -----------------------------------------------------------------------------
INSERT INTO public.follow_ups (
  lead_id, advisor_id, type, visibility, status, summary, detail, detail_format,
  happened_at, is_reminder, reminder_at, reminder_sent, created_at, updated_at
)
SELECT
  l.id,
  l.created_by,
  (ARRAY['call','whatsapp','meeting','email','visit','note','other'])[1 + ((k + (right(l.id::text, 4))::int) % 7)]::public.follow_up_type,
  (ARRAY['public','private'])[1 + (k % 2)]::public.follow_up_visibility,
  (ARRAY['completed','completed','pending','cancelled'])[1 + ((k + (right(l.id::text, 4))::int) % 4)]::public.follow_up_status,
  (ARRAY[
    'Primer contacto. Se le explicó cómo funciona la importación.',
    'Se le mandó cotización por WhatsApp.',
    'Reunión en oficina para ver opciones de financiamiento.',
    'Llamada de seguimiento: sigue interesado pero quiere esperar.',
    'Visita al patio. Vio dos unidades.',
    'Pidió tiempo para hablarlo con su esposa.',
    'Se le envió el link del lote de la subasta.'
  ])[1 + ((k + (right(l.id::text, 4))::int) % 7)],
  CASE WHEN k % 3 = 0
       THEN '<p>Detalle ampliado del contacto. Quedó en <strong>volver a llamar</strong> la próxima semana.</p>'
       ELSE 'Sin observaciones adicionales.' END,
  (CASE WHEN k % 3 = 0 THEN 'html' ELSE 'text' END)::public.follow_up_detail_format,
  now() - make_interval(days => (right(l.id::text, 4))::int % 30, hours => k * 5),
  k % 3 = 1,
  CASE WHEN k % 3 = 1 THEN now() + make_interval(days => ((right(l.id::text, 4))::int % 9) + 1, hours => k) END,
  false,
  now() - make_interval(days => (right(l.id::text, 4))::int % 30, hours => k * 5),
  now() - make_interval(days => (right(l.id::text, 4))::int % 30)
FROM public.leads l
CROSS JOIN generate_series(1, 2) AS k
WHERE l.deleted_at IS NULL;

-- Un lead cargado de historial, para que su ficha pagine.
INSERT INTO public.follow_ups (
  lead_id, advisor_id, type, visibility, status, summary, detail, detail_format,
  happened_at, is_reminder, reminder_at, reminder_sent, created_at, updated_at
)
SELECT
  'c0000000-0000-0000-0000-000000000001',
  '00000000-0000-0000-0000-000000000004',
  (ARRAY['call','whatsapp','meeting','email','visit','note','other'])[1 + (k % 7)]::public.follow_up_type,
  'public'::public.follow_up_visibility,
  'completed'::public.follow_up_status,
  'Contacto #' || k || ' del historial largo de este lead.',
  'Registro generado para probar la paginación de la ficha.',
  'text'::public.follow_up_detail_format,
  now() - make_interval(days => k * 3),
  false, NULL, false,
  now() - make_interval(days => k * 3),
  now() - make_interval(days => k * 3)
FROM generate_series(1, 12) AS k;


-- -----------------------------------------------------------------------------
-- 8. VEHÍCULOS ↔ LEADS
-- -----------------------------------------------------------------------------
-- Tres relaciones distintas y NO intercambiables:
--   · vehicle_leads      — vinculación formal: este vehículo es PARA este lead.
--                          Es la que fija vehicles.current_lead_id.
--   · vehicle_interests  — interés suelto: al lead le gustó, sin compromiso.
--                          Un vehículo puede tener varios interesados.
--   · vehicle_follow_ups — seguimientos sobre el VEHÍCULO, no sobre el lead
--                          (gestiones de logística, avisos del patio).
-- -----------------------------------------------------------------------------
ALTER TABLE public.vehicles DISABLE TRIGGER trg_log_vehicles;

-- Vinculación formal para los vehículos que ya están en fase de venta.
INSERT INTO public.vehicle_leads (vehicle_id, lead_id, is_active, linked_by, linked_at, notes)
SELECT v.id,
       ('c0000000-0000-0000-0000-' || lpad((((right(v.id::text, 4))::int * 7) % 60 + 1)::text, 12, '0'))::uuid,
       true,
       v.created_by,
       now() - make_interval(days => (right(v.id::text, 4))::int % 20),
       'Vinculado tras confirmar el interés del cliente.'
FROM public.vehicles v
WHERE v.deleted_at IS NULL
  AND (right(v.id::text, 4))::int BETWEEN 60 AND 69;

UPDATE public.vehicles v SET current_lead_id = vl.lead_id
FROM public.vehicle_leads vl
WHERE vl.vehicle_id = v.id AND vl.is_active;

-- Vinculación de unidades que TODAVÍA están en logística (fases 30-60), no sólo
-- de las que ya llegaron a venta. Sin esto, el alcance por fila de un asesor
-- (logistics_vehicles_scoped) le deja ver una sola unidad y el tablero acotado
-- no se puede probar de verdad: un asesor sólo ve la logística de los vehículos
-- que tocan a sus propios leads.
--
-- Se reparte una unidad a cada asesor por turno (row_number % nº de asesores),
-- para que ninguno quede sin nada que ver.
INSERT INTO public.vehicle_leads (vehicle_id, lead_id, is_active, linked_by, linked_at, notes)
SELECT
  v.vehicle_id,
  l.lead_id,
  true,
  l.advisor_id,
  now() - make_interval(days => (v.rn * 2)::int),
  'Unidad en tránsito ya comprometida con el cliente.'
FROM (
  SELECT v.id AS vehicle_id, row_number() OVER (ORDER BY v.id) AS rn
  FROM public.vehicles v
  JOIN public.vehicle_states cur ON cur.id = v.current_state_id
  WHERE v.deleted_at IS NULL
    AND cur.sort_order BETWEEN 30 AND 60
    AND (right(v.id::text, 4))::int % 4 = 1
) AS v
JOIN (
  SELECT l.id AS lead_id, l.created_by AS advisor_id,
         row_number() OVER (PARTITION BY l.created_by ORDER BY l.id) AS rn_lead,
         dense_rank() OVER (ORDER BY l.created_by) AS advisor_n,
         count(*) OVER (PARTITION BY 1) AS total
  FROM public.leads l
  WHERE l.deleted_at IS NULL
) AS l
  ON l.advisor_n = 1 + (v.rn % 6)::int
 AND l.rn_lead   = 1 + (v.rn / 6)::int
ON CONFLICT DO NOTHING;

-- Caso borde: una vinculación deshecha (is_active = false).
INSERT INTO public.vehicle_leads (vehicle_id, lead_id, is_active, linked_by, unlinked_by, linked_at, unlinked_at, notes)
VALUES (
  'd0000000-0000-0000-0000-000000000045',
  'c0000000-0000-0000-0000-000000000022',
  false,
  '00000000-0000-0000-0000-000000000003',
  '00000000-0000-0000-0000-000000000003',
  now() - interval '40 days',
  now() - interval '26 days',
  'El cliente se echó atrás. La unidad volvió a stock.'
);

-- Intereses sueltos: varios leads mirando el mismo vehículo.
INSERT INTO public.vehicle_interests (vehicle_id, lead_id, advisor_id, note, is_active)
SELECT v.id,
       ('c0000000-0000-0000-0000-' || lpad((((right(v.id::text, 4))::int * k * 3) % 60 + 1)::text, 12, '0'))::uuid,
       (ARRAY['00000000-0000-0000-0000-000000000003',
              '00000000-0000-0000-0000-000000000004',
              '00000000-0000-0000-0000-000000000005',
              '00000000-0000-0000-0000-000000000008'])[1 + ((right(v.id::text, 4))::int % 4)]::uuid,
       (ARRAY['Le gustó el color y el kilometraje.',
              'Consultó por el precio final puesto en Santa Cruz.',
              'Pidió más fotos del interior.',
              'Está comparándolo con otra unidad.'])[1 + (k % 4)],
       k <> 3
FROM public.vehicles v
CROSS JOIN generate_series(1, 3) AS k
WHERE v.deleted_at IS NULL
  AND (right(v.id::text, 4))::int % 5 = 0
ON CONFLICT DO NOTHING;

-- Seguimientos sobre el vehículo (gestión, no venta).
INSERT INTO public.vehicle_follow_ups (
  vehicle_id, created_by, type, visibility, status, summary, detail,
  happened_at, is_reminder, reminder_at, reminder_sent
)
SELECT v.id,
       (ARRAY['00000000-0000-0000-0000-000000000002',
              '00000000-0000-0000-0000-000000000007'])[1 + ((right(v.id::text, 4))::int % 2)]::uuid,
       (ARRAY['note','call','email','other'])[1 + (k % 4)]::public.follow_up_type,
       'public'::public.follow_up_visibility,
       (ARRAY['completed','pending'])[1 + (k % 2)]::public.follow_up_status,
       (ARRAY['Se pidió el título a la subasta.',
              'La naviera confirmó espacio para el próximo zarpe.',
              'El despachante avisó que falta un documento.'])[1 + (k % 3)],
       'Registro de gestión sobre la unidad, no sobre el cliente.',
       now() - make_interval(days => ((right(v.id::text, 4))::int % 14) + k),
       k % 2 = 0,
       CASE WHEN k % 2 = 0 THEN now() + make_interval(days => k + 1) END,
       false
FROM public.vehicles v
CROSS JOIN generate_series(1, 2) AS k
WHERE v.deleted_at IS NULL
  AND (right(v.id::text, 4))::int % 4 = 0;

-- Portal del cliente: de las 2 novedades de la Ford F-150, ninguna sirve tal
-- cual — ambas nombran al proveedor con el que trabajamos («la naviera»,
-- «el despachante»), justo lo que 20260912160000 sacó de `embarque`/`aduana`
-- en portal_snapshot. Se marca visible la del documento pendiente, reescrita
-- para hablar del trámite del vehículo y no del despachante.
UPDATE public.vehicle_follow_ups
SET is_client_visible = true,
    summary = 'Falta un documento para avanzar el trámite de nacionalización.'
WHERE vehicle_id = 'd0000000-0000-0000-0000-000000000060'
  AND summary = 'El despachante avisó que falta un documento.';

ALTER TABLE public.vehicles ENABLE TRIGGER trg_log_vehicles;


-- -----------------------------------------------------------------------------
-- 9. RESERVA DEL CATÁLOGO OFICINA
-- -----------------------------------------------------------------------------
-- Se hace acá y no en 03_inventario.sql porque reserved_for_lead_id tiene FK a
-- leads, que todavía no existían en ese archivo.
-- -----------------------------------------------------------------------------
UPDATE public.office_vehicles SET reserved_for_lead_id = 'c0000000-0000-0000-0000-000000000005'
WHERE id = 'a7100000-0000-0000-0000-000000000006';

UPDATE public.office_vehicles SET reserved_for_lead_id = 'c0000000-0000-0000-0000-000000000011'
WHERE id = 'a7100000-0000-0000-0000-000000000007';

COMMIT;
