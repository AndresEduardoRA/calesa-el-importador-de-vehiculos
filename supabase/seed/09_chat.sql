-- =============================================================================
-- SEED 9 — CHAT INTERNO
-- App de Importación de Vehículos · Supabase
-- -----------------------------------------------------------------------------
-- Conversaciones, membresía, mensajes y tareas de 20260904010000_chat_interno.sql
-- + 20260904020000 (gate de rol de is_everyone) + 20260904030000
-- (create_chat_conversation). Filas escritas a mano, no generate_series: cada
-- mensaje necesita contenido narrativo propio para que sirva de verificación
-- real en los próximos prompts (queries, después UI), no volumen.
--
-- RLS NO ES UN OBSTÁCULO ACÁ, a diferencia de change_vehicle_state() en
-- 05_logistica_ops.sql (que sí resuelve auth.uid()): este archivo corre como
-- postgres, dueño de las 4 tablas, exento de RLS -- y ninguna de las cuatro
-- lleva FORCE ROW LEVEL SECURITY (20260904010000 lo deja explícito en un
-- comentario: nunca ponerlo, porque saca esa exención y reabre la recursión
-- de policy como 54001 en vez de 42P17). Por eso se puede insertar
-- membresía y mensajes directo, sin pasar por create_chat_conversation().
--
-- QUÉ CUBRE:
--   - "Equipo completo" (is_everyone = true) con los 9 perfiles como
--     miembros, incluido el bloqueado (era parte del equipo antes de
--     bloquearse).
--   - Dos grupos de área con subconjunto de miembros (Comercial, Logística).
--   - Tres directos, uno de ellos (Miguel↔Sofía) sembrado a propósito para
--     que la verificación de create_chat_conversation() pueda probar la
--     dedup contra un directo que YA EXISTE, en los dos sentidos del par.
--   - Mensajes de los tres kind: text, event (contra eventos reales de
--     07_actividad.sql, prefijo 13000000-...) y task (contra las tareas de
--     este mismo archivo) -- ejercitan el CHECK de payload y las dos FK.
--   - Dos tareas sin mensaje de origen (Confirmar documentación / Actualizar
--     inventario) para probar que "una tarea sin chat_messages que la
--     apunte es válida", tal como documenta el COMMENT de la tabla tasks.
--   - last_read_at desparejo por miembro: NULL (nunca abrió), una marca
--     anterior a algunos mensajes (parcialmente leído) y una posterior a
--     todos (al día) -- para que los no-leídos del próximo prompt tengan
--     algo real que contar.
--
-- Depende de: 01_base.sql (perfiles) y 07_actividad.sql (eventos reales para
-- los mensajes kind = event).
-- =============================================================================

BEGIN;

-- -----------------------------------------------------------------------------
-- 1. CONVERSACIONES — 3 grupos + 3 directos
-- -----------------------------------------------------------------------------
INSERT INTO public.chat_conversations (id, kind, name, is_everyone, created_by, created_at, updated_at)
VALUES
  ('17000000-0000-0000-0000-000000000001', 'group',  'Equipo completo', true,  '00000000-0000-0000-0000-000000000001', now() - interval '30 days', now() - interval '1 day'),
  ('17000000-0000-0000-0000-000000000002', 'group',  'Comercial',       false, '00000000-0000-0000-0000-000000000002', now() - interval '15 days', now() - interval '1 day'),
  ('17000000-0000-0000-0000-000000000003', 'group',  'Logística',       false, '00000000-0000-0000-0000-000000000007', now() - interval '12 days', now() - interval '1 day'),
  ('17000000-0000-0000-0000-000000000004', 'direct', NULL,              false, '00000000-0000-0000-0000-000000000001', now() - interval '20 days', now() - interval '4 days'),
  ('17000000-0000-0000-0000-000000000005', 'direct', NULL,              false, '00000000-0000-0000-0000-000000000002', now() - interval '25 days', now() - interval '15 days'),
  -- Miguel<->Sofía: el par que usa la verificación de create_chat_conversation()
  -- para probar la dedup de directos contra una fila que ya existe.
  ('17000000-0000-0000-0000-000000000006', 'direct', NULL,              false, '00000000-0000-0000-0000-000000000003', now() - interval '7 days',  now() - interval '1 day');

-- -----------------------------------------------------------------------------
-- 2. MEMBRESÍA — last_read_at desparejo a propósito
-- -----------------------------------------------------------------------------
INSERT INTO public.chat_conversation_members (conversation_id, member_id, last_read_at, created_at)
VALUES
  -- Equipo completo (los 9 -- owner y admins al día, dos NULL, el resto con
  -- lecturas parciales en distintos puntos, el bloqueado quedó atrás)
  ('17000000-0000-0000-0000-000000000001', '00000000-0000-0000-0000-000000000001', now(),                       now() - interval '30 days'),
  ('17000000-0000-0000-0000-000000000001', '00000000-0000-0000-0000-000000000002', now() - interval '2 days',   now() - interval '30 days'),
  ('17000000-0000-0000-0000-000000000001', '00000000-0000-0000-0000-000000000003', NULL,                        now() - interval '30 days'),
  ('17000000-0000-0000-0000-000000000001', '00000000-0000-0000-0000-000000000004', now() - interval '9 days',   now() - interval '30 days'),
  ('17000000-0000-0000-0000-000000000001', '00000000-0000-0000-0000-000000000005', now(),                       now() - interval '30 days'),
  ('17000000-0000-0000-0000-000000000001', '00000000-0000-0000-0000-000000000006', now() - interval '20 days',  now() - interval '30 days'),
  ('17000000-0000-0000-0000-000000000001', '00000000-0000-0000-0000-000000000007', now(),                       now() - interval '30 days'),
  ('17000000-0000-0000-0000-000000000001', '00000000-0000-0000-0000-000000000008', NULL,                        now() - interval '30 days'),
  ('17000000-0000-0000-0000-000000000001', '00000000-0000-0000-0000-000000000009', now() - interval '5 days',   now() - interval '30 days'),
  -- Comercial
  ('17000000-0000-0000-0000-000000000002', '00000000-0000-0000-0000-000000000001', now(),                       now() - interval '15 days'),
  ('17000000-0000-0000-0000-000000000002', '00000000-0000-0000-0000-000000000002', now() - interval '5 days',   now() - interval '15 days'),
  ('17000000-0000-0000-0000-000000000002', '00000000-0000-0000-0000-000000000003', NULL,                        now() - interval '15 days'),
  ('17000000-0000-0000-0000-000000000002', '00000000-0000-0000-0000-000000000004', now() - interval '9 days',   now() - interval '15 days'),
  -- Logística
  ('17000000-0000-0000-0000-000000000003', '00000000-0000-0000-0000-000000000007', now(),                       now() - interval '12 days'),
  ('17000000-0000-0000-0000-000000000003', '00000000-0000-0000-0000-000000000005', now() - interval '2 days',   now() - interval '12 days'),
  ('17000000-0000-0000-0000-000000000003', '00000000-0000-0000-0000-000000000008', NULL,                        now() - interval '12 days'),
  -- Directo owner<->Miguel
  ('17000000-0000-0000-0000-000000000004', '00000000-0000-0000-0000-000000000001', now(),                             now() - interval '20 days'),
  ('17000000-0000-0000-0000-000000000004', '00000000-0000-0000-0000-000000000003', now() - interval '4 days 12 hours', now() - interval '20 days'),
  -- Directo admin<->bloqueado
  ('17000000-0000-0000-0000-000000000005', '00000000-0000-0000-0000-000000000002', now(),                       now() - interval '25 days'),
  ('17000000-0000-0000-0000-000000000005', '00000000-0000-0000-0000-000000000006', NULL,                        now() - interval '25 days'),
  -- Directo Miguel<->Sofía
  ('17000000-0000-0000-0000-000000000006', '00000000-0000-0000-0000-000000000003', now(),                       now() - interval '7 days'),
  ('17000000-0000-0000-0000-000000000006', '00000000-0000-0000-0000-000000000004', now() - interval '36 hours', now() - interval '7 days');

-- -----------------------------------------------------------------------------
-- 3. TAREAS — mezcla de status, y dos casos "Solo yo" (assignee = created_by)
-- -----------------------------------------------------------------------------
INSERT INTO public.tasks (id, title, description, due_at, assignee_id, status, created_by, created_at, updated_at)
VALUES
  -- Sin mensaje de origen -- válida igual, tal como documenta la tabla.
  ('19000000-0000-0000-0000-000000000001', 'Confirmar documentación de importación', 'Falta el BL y la factura comercial del contenedor de julio.', now() + interval '3 days', '00000000-0000-0000-0000-000000000003', 'pending',   '00000000-0000-0000-0000-000000000002', now() - interval '4 days', now() - interval '4 days'),
  -- Solo yo: Sofía se la asignó a sí misma. Sin mensaje de origen tampoco.
  ('19000000-0000-0000-0000-000000000002', 'Actualizar inventario de repuestos', NULL, now() - interval '2 days', '00000000-0000-0000-0000-000000000004', 'completed', '00000000-0000-0000-0000-000000000004', now() - interval '9 days', now() - interval '2 days'),
  -- Solo yo: Andrea. Con ficha en Logística (mensaje 09 más abajo).
  ('19000000-0000-0000-0000-000000000003', 'Revisar presupuesto de logística', 'Cotizar flete marítimo del próximo trimestre.', now() + interval '5 days', '00000000-0000-0000-0000-000000000007', 'pending', '00000000-0000-0000-0000-000000000007', now() - interval '3 days', now() - interval '3 days'),
  -- Asignada a otra persona. Con ficha en Comercial (mensaje 06 más abajo).
  ('19000000-0000-0000-0000-000000000004', 'Preparar reporte mensual de ventas', NULL, now() + interval '2 days', '00000000-0000-0000-0000-000000000002', 'pending', '00000000-0000-0000-0000-000000000001', now() - interval '4 days', now() - interval '4 days');

-- -----------------------------------------------------------------------------
-- 4. MENSAJES — los tres kind, repartidos entre las 6 conversaciones
-- -----------------------------------------------------------------------------
INSERT INTO public.chat_messages (id, conversation_id, sender_id, kind, body, event_id, task_id, created_at, updated_at)
VALUES
  -- Equipo completo
  ('18000000-0000-0000-0000-000000000001', '17000000-0000-0000-0000-000000000001', '00000000-0000-0000-0000-000000000001', 'text',  'Bienvenidos al grupo de todo el equipo. Usen este canal para avisos generales.', NULL, NULL, now() - interval '10 days', now() - interval '10 days'),
  ('18000000-0000-0000-0000-000000000002', '17000000-0000-0000-0000-000000000001', '00000000-0000-0000-0000-000000000002', 'text',  'Recuerden actualizar sus datos de contacto esta semana.',                        NULL, NULL, now() - interval '6 days',  now() - interval '6 days'),
  ('18000000-0000-0000-0000-000000000003', '17000000-0000-0000-0000-000000000001', '00000000-0000-0000-0000-000000000001', 'event', NULL, '13000000-0000-0000-0000-000000000001', NULL,                                                                     now() - interval '3 days',  now() - interval '3 days'),
  ('18000000-0000-0000-0000-000000000004', '17000000-0000-0000-0000-000000000001', '00000000-0000-0000-0000-000000000007', 'text',  'Ya coordiné con aduana la próxima entrega.',                                     NULL, NULL, now() - interval '1 day',   now() - interval '1 day'),
  -- Comercial
  ('18000000-0000-0000-0000-000000000005', '17000000-0000-0000-0000-000000000002', '00000000-0000-0000-0000-000000000002', 'text',  'Arranca el mes con nuevas metas de venta.',                                      NULL, NULL, now() - interval '8 days',  now() - interval '8 days'),
  ('18000000-0000-0000-0000-000000000006', '17000000-0000-0000-0000-000000000002', '00000000-0000-0000-0000-000000000001', 'task',  NULL, NULL, '19000000-0000-0000-0000-000000000004',                                                                       now() - interval '4 days',  now() - interval '4 days'),
  ('18000000-0000-0000-0000-000000000007', '17000000-0000-0000-0000-000000000002', '00000000-0000-0000-0000-000000000003', 'text',  'Voy a cerrar dos cotizaciones esta semana.',                                     NULL, NULL, now() - interval '1 day',   now() - interval '1 day'),
  -- Logística
  ('18000000-0000-0000-0000-000000000008', '17000000-0000-0000-0000-000000000003', '00000000-0000-0000-0000-000000000007', 'text',  'Llegó la naviera con el ETA actualizado.',                                       NULL, NULL, now() - interval '6 days',  now() - interval '6 days'),
  ('18000000-0000-0000-0000-000000000009', '17000000-0000-0000-0000-000000000003', '00000000-0000-0000-0000-000000000007', 'task',  NULL, NULL, '19000000-0000-0000-0000-000000000003',                                                                       now() - interval '3 days',  now() - interval '3 days'),
  -- Ricardo reenvía a Logística un evento 'selected' de Miguel del que ES
  -- destinatario: el caso legítimo de reenvío por alguien que ya tenía acceso
  -- (ver 20260904070000). Lo posteaba Diego, que no era ni creador ni
  -- destinatario -- o sea, la forma exacta del ataque, sembrada sin querer.
  ('18000000-0000-0000-0000-000000000010', '17000000-0000-0000-0000-000000000003', '00000000-0000-0000-0000-000000000008', 'event', NULL, '13000000-0000-0000-0000-000000000002', NULL,                                                                     now() - interval '1 day',   now() - interval '1 day'),
  -- Directo owner<->Miguel
  ('18000000-0000-0000-0000-000000000011', '17000000-0000-0000-0000-000000000004', '00000000-0000-0000-0000-000000000001', 'text',  'Hola Miguel, ¿cómo va la venta del Fortuner?',                                   NULL, NULL, now() - interval '5 days',  now() - interval '5 days'),
  ('18000000-0000-0000-0000-000000000012', '17000000-0000-0000-0000-000000000004', '00000000-0000-0000-0000-000000000003', 'text',  'Bien, el cliente ya trajo la seña.',                                             NULL, NULL, now() - interval '4 days',  now() - interval '4 days'),
  -- Directo admin<->bloqueado
  ('18000000-0000-0000-0000-000000000013', '17000000-0000-0000-0000-000000000005', '00000000-0000-0000-0000-000000000002', 'text',  'Pedro, cuando puedas pasate por RRHH.',                                          NULL, NULL, now() - interval '15 days', now() - interval '15 days'),
  -- Directo Miguel<->Sofía
  ('18000000-0000-0000-0000-000000000014', '17000000-0000-0000-0000-000000000006', '00000000-0000-0000-0000-000000000003', 'text',  '¿Viste el nuevo catálogo China?',                                                NULL, NULL, now() - interval '2 days',  now() - interval '2 days'),
  ('18000000-0000-0000-0000-000000000015', '17000000-0000-0000-0000-000000000006', '00000000-0000-0000-0000-000000000004', 'text',  'Sí, hay unidades interesantes.',                                                 NULL, NULL, now() - interval '1 day',   now() - interval '1 day');

COMMIT;
