-- =============================================================================
-- SEED 3 — FASES DE LOS TRES FLUJOS Y SU CONFIGURACIÓN
-- App de Importación de Vehículos · Supabase
-- -----------------------------------------------------------------------------
-- USA (vehicle_states…), Repuestos (part_states…) y China (china_unit_states…) con
-- sus transiciones, requisitos y permisos por rol; los catálogos del cotizador de
-- repuestos; y los ajustes de flujo (flow_settings, transportistas y puertos).
--
-- China: en prod las tablas de fases de China tienen 0 filas (el flujo existe en
-- el código pero no está configurado), así que acá tampoco hay ninguna. Un test
-- que necesite fases de China las crea en su fixture.
--
-- Las fases quedan sin ningún vehículo, unidad ni repuesto.
-- Salen de prod con los mismos UUID. Las columnas que apuntan a usuarios van en
-- NULL, o en owner@ cuando son NOT NULL.
--
-- Depende de: 01_base.sql (que trunca y deja los usuarios de prueba).
-- =============================================================================

BEGIN;

INSERT INTO public.vehicle_states (id, name, description, color, icon, is_initial, is_final, allowed_roles, sort_order, created_by, updated_by, created_at, updated_at, is_active, is_logistics_phase, stale_after_days, is_public_listing, is_client_visible, client_label, client_description, counts_as_parts_arrival, allows_container_assignment, allows_customs_declaration) VALUES
  ('a7109ae0-e283-445c-b35d-2c74e4ac0cb7', 'Entrega al cliente', NULL, '#a8541f', NULL, 'f', 't', '{owner}', '110', '00000000-0000-0000-0000-000000000001', NULL, '2026-09-22 14:13:31.543218+00', '2026-09-22 14:14:12.494527+00', 't', 't', NULL, 'f', 't', 'Listo para entrega', NULL, 'f', 't', 't'),
  ('427936f3-5d54-4470-9111-694d5b14fa72', 'Relist', NULL, '#a8541f', NULL, 'f', 't', '{owner}', '120', '00000000-0000-0000-0000-000000000001', NULL, '2026-09-22 14:14:51.419379+00', '2026-09-22 14:14:51.419379+00', 't', 'f', NULL, 'f', 'f', NULL, NULL, 'f', 't', 't'),
  ('f63fbb8f-ce0e-4dc1-a59c-0d96f52b085c', 'Grua EEUU', NULL, '#4c00ff', NULL, 'f', 'f', '{owner}', '150', '00000000-0000-0000-0000-000000000001', NULL, '2026-10-06 19:30:15.258889+00', '2026-10-07 07:00:23.940396+00', 't', 't', '7', 'f', 'f', NULL, NULL, 'f', 't', 't'),
  ('c4ef1bae-6575-4c2f-baef-3cdec479da1b', 'Puerto de Chile', NULL, '#92fb74', NULL, 'f', 'f', '{owner}', '180', '00000000-0000-0000-0000-000000000001', NULL, '2026-10-06 19:39:56.45832+00', '2026-10-06 20:12:52.539675+00', 't', 't', NULL, 'f', 'f', NULL, NULL, 'f', 't', 't'),
  ('23bb9d9d-d2c7-47fe-9f8f-8c04e7d3e9bb', 'Puerto EEUU', NULL, '#e82626', NULL, 'f', 'f', '{owner}', '160', '00000000-0000-0000-0000-000000000001', NULL, '2026-10-06 19:31:12.727135+00', '2026-10-07 07:01:20.495045+00', 't', 't', '3', 'f', 'f', NULL, NULL, 'f', 't', 't'),
  ('6c957ba9-fcc0-4744-b29d-cc6c6eb21df2', 'Pendiente de resultado', NULL, '#a8541f', NULL, 'f', 'f', '{owner}', '100', '00000000-0000-0000-0000-000000000001', NULL, '2026-09-22 14:05:11.458481+00', '2026-10-07 07:23:17.473753+00', 't', 't', '3', 'f', 'f', NULL, NULL, 'f', 'f', 'f'),
  ('02ec6075-9470-4feb-9313-f96c1fe1aa17', 'Chaperio', NULL, '#5f2602', NULL, 'f', 'f', '{owner}', '190', '00000000-0000-0000-0000-000000000001', NULL, '2026-10-06 19:42:25.669973+00', '2026-10-06 21:31:08.599629+00', 't', 't', '30', 'f', 'f', NULL, NULL, 'f', 't', 't'),
  ('6469b63f-2b8d-4513-9571-b4c8e207fa9f', 'Traslado EEUU-Chile', NULL, '#4dff00', NULL, 'f', 'f', '{owner}', '170', '00000000-0000-0000-0000-000000000001', NULL, '2026-10-06 19:35:50.359453+00', '2026-10-06 21:45:01.497981+00', 't', 't', '90', 'f', 'f', NULL, NULL, 'f', 't', 't'),
  ('47c8ce81-a22f-4dfd-a222-3d9019675ecc', 'Subasta ganada', NULL, '#4d7c0f', NULL, 'f', 'f', '{owner}', '130', '00000000-0000-0000-0000-000000000001', NULL, '2026-09-22 14:07:41.764132+00', '2026-10-07 00:08:12.540087+00', 't', 't', '3', 'f', 'f', NULL, NULL, 'f', 'f', 'f'),
  ('06593936-03a7-4b94-94c3-353b77199ef4', 'En subasta', NULL, '#00ffbf', NULL, 't', 'f', '{owner,advisor}', '90', '00000000-0000-0000-0000-000000000001', NULL, '2026-10-06 19:24:07.670083+00', '2026-10-06 21:50:18.151478+00', 't', 'f', '3', 't', 'f', NULL, NULL, 'f', 'f', 'f'),
  ('4add1dfb-7551-409c-a242-56c44797bede', 'Cancelacion del pago', 'Cancelacion total del invoice', '#009dff', NULL, 'f', 'f', '{owner}', '140', '00000000-0000-0000-0000-000000000001', NULL, '2026-10-06 19:29:54.802251+00', '2026-10-07 00:08:48.061707+00', 't', 't', '3', 'f', 'f', NULL, NULL, 'f', 'f', 'f');

INSERT INTO public.vehicle_state_transitions (id, from_state_id, to_state_id, allowed_roles, created_by, created_at) VALUES
  ('569c7cf6-59f9-4f9f-8da7-9e4195fd7e1d', '06593936-03a7-4b94-94c3-353b77199ef4', '6c957ba9-fcc0-4744-b29d-cc6c6eb21df2', NULL, '00000000-0000-0000-0000-000000000001', '2026-10-06 20:16:51.601688+00'),
  ('39852949-cc38-4165-93b0-95327d0840cd', '6c957ba9-fcc0-4744-b29d-cc6c6eb21df2', '47c8ce81-a22f-4dfd-a222-3d9019675ecc', NULL, '00000000-0000-0000-0000-000000000001', '2026-10-06 20:21:50.147972+00'),
  ('80641cd7-8aea-4ade-8d49-c729c2289aff', '47c8ce81-a22f-4dfd-a222-3d9019675ecc', '4add1dfb-7551-409c-a242-56c44797bede', NULL, '00000000-0000-0000-0000-000000000001', '2026-10-06 21:29:05.410214+00'),
  ('6c5b61f6-a9cc-4b88-b26f-a065fbe65a1c', '4add1dfb-7551-409c-a242-56c44797bede', 'f63fbb8f-ce0e-4dc1-a59c-0d96f52b085c', NULL, '00000000-0000-0000-0000-000000000001', '2026-10-06 21:29:23.884319+00'),
  ('affba14f-d660-4f21-a362-2e8e850fc802', 'f63fbb8f-ce0e-4dc1-a59c-0d96f52b085c', '23bb9d9d-d2c7-47fe-9f8f-8c04e7d3e9bb', NULL, '00000000-0000-0000-0000-000000000001', '2026-10-06 21:29:39.71856+00'),
  ('8f6bcbc3-2559-4f0d-aeb1-dc822646b6e9', '23bb9d9d-d2c7-47fe-9f8f-8c04e7d3e9bb', '6469b63f-2b8d-4513-9571-b4c8e207fa9f', NULL, '00000000-0000-0000-0000-000000000001', '2026-10-06 21:30:36.729221+00'),
  ('ee175b00-3264-48f2-9dda-105bc68c2680', '6469b63f-2b8d-4513-9571-b4c8e207fa9f', 'c4ef1bae-6575-4c2f-baef-3cdec479da1b', NULL, '00000000-0000-0000-0000-000000000001', '2026-10-06 21:30:46.130757+00'),
  ('4a4f6a48-4952-4f90-bb20-78dc83f15fab', 'c4ef1bae-6575-4c2f-baef-3cdec479da1b', '02ec6075-9470-4feb-9313-f96c1fe1aa17', NULL, '00000000-0000-0000-0000-000000000001', '2026-10-06 21:30:52.651244+00'),
  ('70ccf25b-8197-42b5-bb77-643017ec11e9', '06593936-03a7-4b94-94c3-353b77199ef4', '427936f3-5d54-4470-9111-694d5b14fa72', NULL, '00000000-0000-0000-0000-000000000001', '2026-10-06 21:46:14.059507+00'),
  ('5579e4b1-602c-4ac4-81a1-ca3dcc3c50f0', '6c957ba9-fcc0-4744-b29d-cc6c6eb21df2', '427936f3-5d54-4470-9111-694d5b14fa72', NULL, '00000000-0000-0000-0000-000000000001', '2026-10-06 21:46:47.525931+00'),
  ('f34418a9-357b-4e18-9432-26593bdf9348', '6c957ba9-fcc0-4744-b29d-cc6c6eb21df2', '06593936-03a7-4b94-94c3-353b77199ef4', NULL, '00000000-0000-0000-0000-000000000001', '2026-10-06 21:46:51.919005+00'),
  ('f8fe2dfd-daaa-4aa6-aceb-4867c3efb295', '02ec6075-9470-4feb-9313-f96c1fe1aa17', 'f63fbb8f-ce0e-4dc1-a59c-0d96f52b085c', NULL, '00000000-0000-0000-0000-000000000001', '2026-10-07 05:55:57.46195+00');

INSERT INTO public.part_states (id, name, description, color, icon, is_initial, is_final, sort_order, is_active, created_by, updated_by, created_at, updated_at, allows_container_assignment) VALUES
  ('e705424f-7221-4bc1-a248-789e3a3b5c0b', 'COMPRANDO', NULL, '#a8541f', NULL, 't', 'f', '10', 't', NULL, NULL, '2026-10-06 14:17:06.03547+00', '2026-10-06 14:28:58.033802+00', 't'),
  ('bee33c03-997a-46c4-8319-8589dadfb1e1', 'EN TRANSITO', NULL, '#a8541f', NULL, 'f', 'f', '20', 't', NULL, NULL, '2026-10-06 14:17:15.375136+00', '2026-10-06 14:29:08.627627+00', 't'),
  ('8f88bd69-9111-4e51-b5ec-b3b1b1f9dd19', 'RUTA MARITIMA', NULL, '#a8541f', NULL, 'f', 'f', '40', 't', NULL, NULL, '2026-10-06 14:29:30.852815+00', '2026-10-06 14:29:30.852815+00', 't'),
  ('de4b05b5-c6a5-48b8-befd-d7d3e3ae6654', 'BODEGA DON JUAN', NULL, '#a8541f', NULL, 'f', 'f', '50', 't', NULL, NULL, '2026-10-06 14:29:42.233718+00', '2026-10-06 14:29:42.233718+00', 't'),
  ('a2b7b3af-e60b-42e7-89ec-d31ddcaa276c', 'RUTA AEREA', NULL, '#a8541f', NULL, 'f', 'f', '60', 't', NULL, NULL, '2026-10-06 14:29:47.753601+00', '2026-10-06 14:29:47.753601+00', 't'),
  ('bed1cb1a-ad20-45b2-8018-eaa850615eb4', 'PUERTO ARICA', NULL, '#a8541f', NULL, 'f', 'f', '70', 't', NULL, NULL, '2026-10-06 14:29:55.420844+00', '2026-10-06 14:29:55.420844+00', 't'),
  ('af956d97-5231-46ac-b1ab-468358706a7b', 'SANTA CRUZ', NULL, '#a8541f', NULL, 'f', 'f', '80', 't', NULL, NULL, '2026-10-06 14:30:01.974178+00', '2026-10-06 14:30:01.974178+00', 't'),
  ('ee82abba-a64d-40de-8413-5640a33c6283', 'RUTA TALLER', NULL, '#a8541f', NULL, 'f', 'f', '90', 't', NULL, NULL, '2026-10-06 14:30:09.956181+00', '2026-10-06 14:30:09.956181+00', 't'),
  ('b0a7d358-c35f-4011-88a2-a6696261eebc', 'RUTA CAMIONERO', NULL, '#a8541f', NULL, 'f', 'f', '100', 't', NULL, NULL, '2026-10-06 14:30:15.417789+00', '2026-10-06 14:30:15.417789+00', 't'),
  ('24bd5b61-8dce-4ff4-8c73-30d4466f9b9a', 'ENTREGADO TALLER', NULL, '#a8541f', NULL, 'f', 'f', '110', 't', NULL, NULL, '2026-10-06 14:30:20.677839+00', '2026-10-06 14:30:20.677839+00', 't'),
  ('2ea15f27-4e5e-4cdb-935d-96110a60f67a', 'ENTREGADO CLIENTE', NULL, '#a8541f', NULL, 'f', 't', '120', 't', NULL, NULL, '2026-10-06 14:30:28.448929+00', '2026-10-06 14:30:28.448929+00', 't'),
  ('b0e7df6c-1254-43d6-b1e1-c774a83b2574', 'PERDIDO', NULL, '#a8541f', NULL, 'f', 't', '130', 't', NULL, NULL, '2026-10-06 14:30:34.549392+00', '2026-10-06 14:30:34.549392+00', 't');

INSERT INTO public.vehicle_state_requirements (id, state_id, document_type_id, is_blocking, notes, created_by, created_at, kind, field_key, min_files, max_files, allowed_mime_types, wait_part_state_id) VALUES
  ('f563aea9-3899-4eda-9e0f-c18a9c1bce44', '23bb9d9d-d2c7-47fe-9f8f-8c04e7d3e9bb', 'db8c6a60-794f-49ec-b783-def9b94dfcf5', 't', NULL, NULL, '2026-10-06 21:40:20.477112+00', 'document', NULL, '1', '1', NULL, NULL),
  ('e7420690-c132-45b8-b4f6-643bb3acbf03', '47c8ce81-a22f-4dfd-a222-3d9019675ecc', 'd5eef3a1-966b-4a9e-9bb5-7005457799d9', 't', NULL, NULL, '2026-10-06 21:36:08.626078+00', 'document', NULL, '1', '1', NULL, NULL),
  ('d7f84252-cf31-42c0-8852-5cc72ef7fde0', '4add1dfb-7551-409c-a242-56c44797bede', '4aba4c62-9d3f-4f85-9325-3a7a84ce863c', 't', NULL, NULL, '2026-10-06 21:39:22.836965+00', 'document', NULL, '1', '1', NULL, NULL),
  ('ae427dd7-aa2f-4ff8-a14a-461f3f8f2539', '23bb9d9d-d2c7-47fe-9f8f-8c04e7d3e9bb', '11fb40e6-297d-4b67-9c62-d2890f620bce', 't', NULL, NULL, '2026-10-06 21:40:27.348822+00', 'document', NULL, '1', '4', NULL, NULL),
  ('72ed04f2-c60a-48dd-9e04-74ad92f58f31', '23bb9d9d-d2c7-47fe-9f8f-8c04e7d3e9bb', '3391c513-7baa-400c-954f-1924dbac238c', 't', NULL, NULL, '2026-10-06 21:40:07.595624+00', 'document', NULL, '1', '10', '{image/jpeg,image/png,image/webp,image/heic,image/heif}', NULL),
  ('b35e278a-c2d3-41c3-bb5b-7d3726d8ea1d', 'c4ef1bae-6575-4c2f-baef-3cdec479da1b', 'bff92fb9-64e3-4da9-9b7b-77406fbd1e12', 't', NULL, NULL, '2026-10-06 21:41:37.932243+00', 'document', NULL, '1', NULL, NULL, NULL),
  ('429207d2-9536-4734-a4ef-bef9c76ece08', 'c4ef1bae-6575-4c2f-baef-3cdec479da1b', '2935a88c-9540-477b-937d-ca636444eefb', 't', NULL, NULL, '2026-10-06 21:41:44.542652+00', 'document', NULL, '1', NULL, NULL, NULL),
  ('33793db0-63c4-4de6-ad1a-879c9414552d', '02ec6075-9470-4feb-9313-f96c1fe1aa17', NULL, 't', NULL, NULL, '2026-10-07 00:36:39.374773+00', 'wait', NULL, '1', NULL, NULL, 'e705424f-7221-4bc1-a248-789e3a3b5c0b'),
  ('ad125324-3ab9-413f-82aa-ab7279c602d4', '23bb9d9d-d2c7-47fe-9f8f-8c04e7d3e9bb', NULL, 't', NULL, NULL, '2026-10-07 06:11:55.702216+00', 'field', 'transport.booking_reference', '1', NULL, NULL, NULL);

INSERT INTO public.part_state_transitions (id, from_state_id, to_state_id, created_by, created_at) VALUES
  ('1a11a4e2-7965-4f05-a072-1ebe66d77539', 'e705424f-7221-4bc1-a248-789e3a3b5c0b', 'bee33c03-997a-46c4-8319-8589dadfb1e1', NULL, '2026-10-06 14:17:36.552253+00'),
  ('6cf433b0-7896-4be3-b73f-25da1427824d', 'bee33c03-997a-46c4-8319-8589dadfb1e1', '8f88bd69-9111-4e51-b5ec-b3b1b1f9dd19', NULL, '2026-10-06 14:31:44.491527+00'),
  ('c1bf393b-571c-43f6-8b18-3bab71f5c1d0', 'e705424f-7221-4bc1-a248-789e3a3b5c0b', 'b0e7df6c-1254-43d6-b1e1-c774a83b2574', NULL, '2026-10-06 14:31:54.988457+00');

INSERT INTO public.part_types (id, name, description, sort_order, is_active, created_by, updated_by, created_at, updated_at) VALUES
  ('4a9cf4b3-44c6-40a3-b09f-97e1fb52d316', 'Capot', NULL, '50', 't', NULL, NULL, '2026-10-06 06:50:47.498261+00', '2026-10-06 06:50:47.498261+00'),
  ('e41b4598-a40a-40ac-9001-8465972b624f', 'Parachoque Del. / Tras.', NULL, '10', 't', NULL, NULL, '2026-10-06 06:50:29.704497+00', '2026-10-06 06:52:23.767231+00'),
  ('e2a55378-0933-43f9-8af3-6d9ec533e772', 'Fender LH/RH', NULL, '20', 't', NULL, NULL, '2026-10-06 06:50:33.871757+00', '2026-10-06 06:52:37.643728+00'),
  ('a35b8e77-1d97-4342-8082-038649fd3465', 'Aro Aluminio 18', NULL, '30', 't', NULL, NULL, '2026-10-06 06:50:38.188967+00', '2026-10-06 06:52:51.542984+00'),
  ('e9b716f3-c1b0-49d4-a2bf-960e966cfacd', 'Buchera de fender LH/RH', NULL, '40', 't', NULL, NULL, '2026-10-06 06:50:43.156942+00', '2026-10-06 06:52:56.417333+00'),
  ('a2139762-7a66-4085-93e4-16e0722b97c3', 'Maletero', NULL, '60', 't', NULL, NULL, '2026-10-06 06:53:02.759543+00', '2026-10-06 06:53:02.759543+00'),
  ('7ad6d9eb-faec-4b63-bce3-500d6e2db16f', 'Cubierta Interior de Comp. Tras.', NULL, '70', 't', NULL, NULL, '2026-10-06 06:53:15.745225+00', '2026-10-06 06:53:15.745225+00'),
  ('2bf938f9-e6fb-4380-a935-1f96e0f44d8e', 'Compuerta Trasera', NULL, '80', 't', NULL, NULL, '2026-10-06 06:53:20.545878+00', '2026-10-06 06:53:20.545878+00'),
  ('5c780696-326a-4fd3-84bf-d829bba99b7b', 'Protector Superior de Comp. Tras.', NULL, '90', 't', NULL, NULL, '2026-10-06 06:53:31.627608+00', '2026-10-06 06:53:31.627608+00'),
  ('0793bb27-9171-48c0-9370-ef1455942f98', 'Parachoque Trasero LH/RH', NULL, '100', 't', NULL, NULL, '2026-10-06 06:53:41.125487+00', '2026-10-06 06:53:41.125487+00'),
  ('1643d5da-c134-4d2a-9f1e-a2e437611ed8', 'Moldura Trasera Carroceria LH/RH', NULL, '110', 't', NULL, NULL, '2026-10-06 06:53:59.905931+00', '2026-10-06 06:53:59.905931+00'),
  ('8f051d52-59c0-4d93-bf12-0a511b7256b8', 'Puerta LH/RH', NULL, '120', 't', NULL, NULL, '2026-10-06 06:54:03.38008+00', '2026-10-06 06:54:03.38008+00'),
  ('2662aa02-9559-474d-8f80-ace3fbf5ff1f', 'Cromado De Cubierta Inf. Parach.', NULL, '130', 't', NULL, NULL, '2026-10-06 06:54:13.543772+00', '2026-10-06 06:54:13.543772+00'),
  ('bf2eb1cb-cee5-4a34-9f69-4ffeebc1c7b4', 'Rejilla de Radiador', NULL, '140', 't', NULL, NULL, '2026-10-06 06:54:20.668917+00', '2026-10-06 06:54:20.668917+00'),
  ('3654c2af-8260-4035-8f1d-6478dc8c9632', 'Esquinero de Parachoque Tras. LH/RH', NULL, '150', 't', NULL, NULL, '2026-10-06 06:54:28.76241+00', '2026-10-06 06:54:28.76241+00'),
  ('f0c6a445-2234-485d-a33b-024f10911e61', 'Cuadro Tras. LH/RH', NULL, '160', 't', NULL, NULL, '2026-10-06 06:54:33.43341+00', '2026-10-06 06:54:33.43341+00'),
  ('ac940720-826f-45e6-8f55-5377324a8d21', 'Moldura de rueda Cuadro Tras. LH/RH', NULL, '170', 't', NULL, NULL, '2026-10-06 06:54:42.219264+00', '2026-10-06 06:54:42.219264+00'),
  ('89c7ea78-b6c9-4466-99a4-7dcfa4aeb19f', 'Moldura de parachoque Tras. LH/RH', NULL, '180', 't', NULL, NULL, '2026-10-06 06:54:47.740807+00', '2026-10-06 06:54:47.740807+00'),
  ('05775edf-0c89-43c9-8cac-925c44f8e5a3', 'Zócalo LH/RH', NULL, '190', 't', NULL, NULL, '2026-10-06 06:54:56.618458+00', '2026-10-06 06:54:56.618458+00'),
  ('d55390cd-57e1-40c8-8e57-1ea715b7b654', 'Parachoque trasero parte central', NULL, '200', 't', NULL, NULL, '2026-10-06 06:55:05.36904+00', '2026-10-06 06:55:05.36904+00'),
  ('030447b2-3616-4a19-b850-09720a69e461', 'Lata externa de Puerta trasera', NULL, '210', 't', NULL, NULL, '2026-10-06 06:55:15.372255+00', '2026-10-06 06:55:15.372255+00'),
  ('d38d314b-28f0-4c1b-a6f7-374bb2497662', 'Molde entre rejilla y parachoque', NULL, '220', 't', NULL, NULL, '2026-10-06 06:55:26.091088+00', '2026-10-06 06:55:26.091088+00'),
  ('2141b7b3-723c-496a-890f-704714381e24', 'Retrovisor LH, RH', NULL, '230', 't', NULL, NULL, '2026-10-06 06:55:35.988783+00', '2026-10-06 06:55:35.988783+00');

INSERT INTO public.part_type_box_rates (id, part_type_id, amount, currency, created_by, updated_by, created_at, updated_at) VALUES
  ('f264136e-12fa-476f-82f9-b9b8ae4fa364', 'e41b4598-a40a-40ac-9001-8465972b624f', '150.00', 'USD', NULL, NULL, '2026-10-06 15:27:48.317174+00', '2026-10-06 15:27:48.317174+00'),
  ('c4ff8fb4-f42f-4de9-a79f-ab050fe446e3', 'e2a55378-0933-43f9-8af3-6d9ec533e772', '100.00', 'USD', NULL, NULL, '2026-10-06 15:28:29.580865+00', '2026-10-06 15:28:29.580865+00'),
  ('8a86d41b-c2b3-418e-a55c-0f001c7e9d7c', 'a35b8e77-1d97-4342-8082-038649fd3465', '100.00', 'USD', NULL, NULL, '2026-10-06 15:28:54.753671+00', '2026-10-06 15:28:54.753671+00'),
  ('270b3a49-16ff-49b8-bd31-b404b74ca033', 'e9b716f3-c1b0-49d4-a2bf-960e966cfacd', '40.00', 'USD', NULL, NULL, '2026-10-06 15:29:03.235169+00', '2026-10-06 15:29:03.235169+00'),
  ('6d0db961-e8f5-4726-9417-1386fde2cf35', '4a9cf4b3-44c6-40a3-b09f-97e1fb52d316', '200.00', 'USD', NULL, NULL, '2026-10-06 15:29:09.062649+00', '2026-10-06 15:29:09.062649+00'),
  ('076b0793-6506-4548-a1da-8d39f7f324ad', 'a2139762-7a66-4085-93e4-16e0722b97c3', '200.00', 'USD', NULL, NULL, '2026-10-06 15:29:14.971113+00', '2026-10-06 15:29:14.971113+00'),
  ('c5f3afad-2b49-43a8-ac75-295ca7e479d2', '7ad6d9eb-faec-4b63-bce3-500d6e2db16f', '150.00', 'USD', NULL, NULL, '2026-10-06 15:29:26.469034+00', '2026-10-06 15:29:26.469034+00'),
  ('02585cb3-9434-49a3-a558-8ed00b1ba597', '2bf938f9-e6fb-4380-a935-1f96e0f44d8e', '200.00', 'USD', NULL, NULL, '2026-10-06 15:31:05.034819+00', '2026-10-06 15:31:05.034819+00'),
  ('cee96b7a-3c66-4b9e-a3b3-ddb6503cf80b', '5c780696-326a-4fd3-84bf-d829bba99b7b', '100.00', 'USD', NULL, NULL, '2026-10-06 15:31:11.814926+00', '2026-10-06 15:31:11.814926+00'),
  ('0b1f1b74-9f44-443b-8326-7512a547bec8', '0793bb27-9171-48c0-9370-ef1455942f98', '40.00', 'USD', NULL, NULL, '2026-10-06 15:31:30.384441+00', '2026-10-06 15:31:30.384441+00'),
  ('f31b362f-3ff4-431f-ae13-29e7d72e69cf', '1643d5da-c134-4d2a-9f1e-a2e437611ed8', '40.00', 'USD', NULL, NULL, '2026-10-06 15:31:36.328644+00', '2026-10-06 15:31:36.328644+00'),
  ('b4027947-07c9-4cbd-8c1e-6914cd0af944', '8f051d52-59c0-4d93-bf12-0a511b7256b8', '150.00', 'USD', NULL, NULL, '2026-10-06 15:31:41.930246+00', '2026-10-06 15:31:41.930246+00'),
  ('6de77960-77fa-4f2a-a9f0-e8a772e8a03e', '2662aa02-9559-474d-8f80-ace3fbf5ff1f', '100.00', 'USD', NULL, NULL, '2026-10-06 15:31:49.118859+00', '2026-10-06 15:31:49.118859+00'),
  ('44a5dc57-bceb-458b-896a-0cd4c7ff66a0', 'bf2eb1cb-cee5-4a34-9f69-4ffeebc1c7b4', '100.00', 'USD', NULL, NULL, '2026-10-06 15:34:38.203471+00', '2026-10-06 15:34:38.203471+00'),
  ('0d3e4fa3-6b09-4258-8e65-2d814aaf4209', '3654c2af-8260-4035-8f1d-6478dc8c9632', '40.00', 'USD', NULL, NULL, '2026-10-06 15:34:46.333141+00', '2026-10-06 15:34:46.333141+00'),
  ('e2d66fa3-e0be-4be7-b367-69211aa1ed6d', 'f0c6a445-2234-485d-a33b-024f10911e61', '100.00', 'USD', NULL, NULL, '2026-10-06 15:34:52.396729+00', '2026-10-06 15:34:52.396729+00'),
  ('2839a19a-2378-4397-93cf-22608d5e03ec', 'ac940720-826f-45e6-8f55-5377324a8d21', '50.00', 'USD', NULL, NULL, '2026-10-06 15:34:59.394758+00', '2026-10-06 15:34:59.394758+00'),
  ('776e8f41-65a2-4076-bd76-904d52342af3', '89c7ea78-b6c9-4466-99a4-7dcfa4aeb19f', '50.00', 'USD', NULL, NULL, '2026-10-06 15:35:06.564452+00', '2026-10-06 15:35:06.564452+00'),
  ('886ef197-ed0a-48f7-ba60-5fe9fe529154', '05775edf-0c89-43c9-8cac-925c44f8e5a3', '150.00', 'USD', NULL, NULL, '2026-10-06 15:35:13.628648+00', '2026-10-06 15:35:13.628648+00'),
  ('5ed1f8d3-ec1f-4f63-9a7b-9e80a269f1f1', 'd55390cd-57e1-40c8-8e57-1ea715b7b654', '100.00', 'USD', NULL, NULL, '2026-10-06 15:35:19.783789+00', '2026-10-06 15:35:19.783789+00'),
  ('85930773-85f1-4ff6-bbe2-a3d06ec355d1', '030447b2-3616-4a19-b850-09720a69e461', '150.00', 'USD', NULL, NULL, '2026-10-06 15:35:26.357261+00', '2026-10-06 15:35:26.357261+00'),
  ('96a86558-03ae-462f-89f2-88f30f3baa93', 'd38d314b-28f0-4c1b-a6f7-374bb2497662', '50.00', 'USD', NULL, NULL, '2026-10-06 15:35:32.603164+00', '2026-10-06 15:35:32.603164+00'),
  ('db5f4b36-c57d-4f8c-8a9d-3e23ba77daf6', '2141b7b3-723c-496a-890f-704714381e24', '40.00', 'USD', NULL, NULL, '2026-10-06 15:35:37.841919+00', '2026-10-06 15:35:37.841919+00');

INSERT INTO public.part_box_sizes (id, amount, currency, is_active, created_by, updated_by, created_at, updated_at) VALUES
  ('85c11dec-3e70-4b6d-98f3-167ee22d53da', '20.00', 'USD', 't', NULL, NULL, '2026-10-06 15:37:38.281981+00', '2026-10-06 15:37:38.281981+00'),
  ('c9ef6276-8a77-4413-9b35-9a0a2dec2082', '40.00', 'USD', 't', NULL, NULL, '2026-10-06 15:37:44.791449+00', '2026-10-06 15:37:44.791449+00'),
  ('8f7b407a-f9e1-4d69-b32c-5dddb73e72eb', '50.00', 'USD', 't', NULL, NULL, '2026-10-06 15:37:52.741869+00', '2026-10-06 15:37:52.741869+00'),
  ('cb77590f-a877-491c-a5bd-35d0ae3823a6', '60.00', 'USD', 't', NULL, NULL, '2026-10-06 15:37:57.697429+00', '2026-10-06 15:37:57.697429+00'),
  ('f7c57fc2-e5d8-4595-b586-6b123a246927', '100.00', 'USD', 't', NULL, NULL, '2026-10-06 15:38:02.246064+00', '2026-10-06 15:38:02.246064+00'),
  ('90d2220c-0508-496d-8687-51cd425d5089', '150.00', 'USD', 't', NULL, NULL, '2026-10-06 15:38:07.758848+00', '2026-10-06 15:38:07.758848+00'),
  ('b9b3241f-2589-410d-96c0-652263ac9ddb', '200.00', 'USD', 't', NULL, NULL, '2026-10-06 15:38:13.339626+00', '2026-10-06 15:38:13.339626+00');

INSERT INTO public.part_conditions (id, name, description, sort_order, is_active, created_by, updated_by, created_at, updated_at) VALUES
  ('a3e2b56d-788a-4130-9444-e8233a257a05', 'Nuevo original', NULL, '10', 't', NULL, NULL, '2026-10-06 06:49:56.047206+00', '2026-10-06 06:49:56.047206+00'),
  ('f28eed2c-7cd8-4825-a6f5-ba41da14826d', 'Marca reemplazo', NULL, '20', 't', NULL, NULL, '2026-10-06 06:50:02.142843+00', '2026-10-06 06:50:02.142843+00'),
  ('ca640ab1-d7e6-4ad4-ad08-f994bab51fd7', 'Usado', NULL, '30', 't', NULL, NULL, '2026-10-06 06:50:06.977284+00', '2026-10-06 06:50:06.977284+00');

INSERT INTO public.part_document_types (id, name, description, sort_order, is_active, created_by, updated_by, created_at, updated_at) VALUES
  ('6a0a0c54-6a0e-4f39-8b92-749a7c7befc3', '--a definir--', NULL, '10', 't', NULL, NULL, '2026-10-06 06:57:16.431807+00', '2026-10-06 06:57:16.431807+00');

INSERT INTO public.part_origin_countries (id, name, description, sort_order, is_active, created_by, updated_by, created_at, updated_at) VALUES
  ('6821b61a-1002-4536-911c-c4fe65e6db15', 'Estados Unidos', NULL, '10', 't', NULL, NULL, '2026-10-06 06:55:55.565229+00', '2026-10-06 06:55:55.565229+00'),
  ('ce5efb10-0e17-4deb-b1d6-7ae2fd616246', 'China', NULL, '20', 't', NULL, NULL, '2026-10-06 06:56:04.542416+00', '2026-10-06 06:56:04.542416+00'),
  ('a9a4a327-2644-4901-9d67-750a104af11a', 'Japón', NULL, '30', 't', NULL, NULL, '2026-10-06 06:56:12.787745+00', '2026-10-06 06:56:12.787745+00'),
  ('3853b607-a419-4370-8977-7536e1dc3120', 'Corea del Sur', NULL, '40', 't', NULL, NULL, '2026-10-06 06:56:26.468808+00', '2026-10-06 06:56:26.468808+00'),
  ('6de767fc-347a-4314-84e8-133d0c248d92', 'Alemania', NULL, '50', 't', NULL, NULL, '2026-10-06 06:56:29.875194+00', '2026-10-06 06:56:29.875194+00'),
  ('02ac96c2-d73f-404f-a560-a360a7530a9e', 'Chile', NULL, '60', 't', NULL, NULL, '2026-10-06 06:56:35.260524+00', '2026-10-06 06:56:35.260524+00'),
  ('228798fe-02fa-424b-8058-952c07f84b0d', 'Brasil', NULL, '70', 't', NULL, NULL, '2026-10-06 06:56:39.98658+00', '2026-10-06 06:56:39.98658+00');

INSERT INTO public.part_transport_modes (id, name, description, sort_order, is_active, created_by, updated_by, created_at, updated_at) VALUES
  ('fbe3e0b3-09a1-4c46-a575-5346211867a6', 'Aéreo', NULL, '10', 't', NULL, NULL, '2026-10-06 06:50:13.381394+00', '2026-10-06 06:50:13.381394+00'),
  ('5ad1f475-2265-44bc-b580-95a00014549b', 'Marítimo', NULL, '20', 't', NULL, NULL, '2026-10-06 06:50:18.209279+00', '2026-10-06 06:50:18.209279+00'),
  ('24fac240-f244-4867-baaf-eb3347625279', 'Compra en Arica', NULL, '30', 't', NULL, NULL, '2026-10-06 06:50:25.074068+00', '2026-10-06 06:50:25.074068+00');

INSERT INTO public.part_logistics_brackets (id, min_cost, max_cost, amount, currency, is_active, created_by, updated_by, created_at, updated_at) VALUES
  ('cb053fb9-9f8b-46a4-adad-26d2db4f2be3', '0.00', '100.00', '30.00', 'USD', 't', NULL, NULL, '2026-10-06 15:23:16.939214+00', '2026-10-06 15:23:16.939214+00'),
  ('265d6b0e-3611-4cab-95ef-4304b27451c1', '101.00', '300.00', '40.00', 'USD', 't', NULL, NULL, '2026-10-06 15:24:02.599399+00', '2026-10-06 15:24:02.599399+00'),
  ('200c848d-22dd-473b-9c6a-ae2b81bc81af', '301.00', '500.00', '70.00', 'USD', 't', NULL, NULL, '2026-10-06 15:24:16.879353+00', '2026-10-06 15:24:16.879353+00'),
  ('a376c583-8891-4c82-8d4c-2b20c1df38c1', '501.00', '700.00', '80.00', 'USD', 't', NULL, NULL, '2026-10-06 15:24:28.369548+00', '2026-10-06 15:24:28.369548+00'),
  ('2f31b6f6-045b-4c07-a665-ac2b75a25ccc', '701.00', '1000.00', '100.00', 'USD', 't', NULL, NULL, '2026-10-06 15:24:44.94207+00', '2026-10-06 15:24:44.94207+00'),
  ('c98b288c-2e94-4339-a94c-921e56797627', '1001.00', '2000.00', '200.00', 'USD', 't', NULL, NULL, '2026-10-06 15:25:02.50611+00', '2026-10-06 15:25:02.50611+00'),
  ('743c23c8-36e0-40c7-832f-927ac13c96f1', '2001.00', '3000.00', '300.00', 'USD', 't', NULL, NULL, '2026-10-06 15:26:13.466659+00', '2026-10-06 15:26:13.466659+00'),
  ('1c7ae0ce-bcb4-489c-91f6-ca3447dbc7bc', '3001.00', '4000.00', '400.00', 'USD', 't', NULL, NULL, '2026-10-06 15:26:28.151759+00', '2026-10-06 15:26:28.151759+00'),
  ('ce0d3445-8697-4b74-87ed-fefe07bdf238', '4001.00', '5000.00', '500.00', 'USD', 't', NULL, NULL, '2026-10-06 15:26:44.915685+00', '2026-10-06 15:26:44.915685+00'),
  ('6f36c8e3-7095-4d3e-9d43-f431fe58e38c', '5001.00', '6000.00', '600.00', 'USD', 't', NULL, NULL, '2026-10-06 15:26:52.259657+00', '2026-10-06 15:26:52.259657+00');

INSERT INTO public.part_quote_settings (id, import_factor, local_surcharge, created_by, created_at, local_rounding) OVERRIDING SYSTEM VALUE VALUES
  ('1', '1.1500', '0.0400', NULL, '2026-10-06 15:56:30.671467+00', 'integer');

INSERT INTO public.flow_settings (flow_key, logistics, stale_alert, public_showcase, client_portal, transport_offer_from, updated_by, updated_at, client_arrival_state_id) VALUES
  ('usa', 't', 't', 't', 't', NULL, NULL, '2026-10-06 19:13:23.759892+00', NULL);

INSERT INTO public.flow_transport_carriers (flow_key, company_id) VALUES
  ('usa', '0538b873-f561-4a39-a16b-fff1bcf91640'),
  ('usa', '06dabde2-74a7-4bfe-85c8-d9556462c841'),
  ('usa', '5ce51639-22d1-4b3a-b885-da1d27d5f06f'),
  ('usa', '66373609-867c-485c-a934-add25175f698'),
  ('usa', 'ab6bdbf3-cd1e-48f2-a065-5803773bc1ab'),
  ('usa', 'baede9d7-9c83-4445-8e98-f369a66a8c8d'),
  ('usa', 'e5654459-2130-4c78-8aef-616afbf8b9e3');

INSERT INTO public.flow_transport_ports (flow_key, port_id, role) VALUES
  ('usa', '4926ac29-5e3d-4cbc-a7c7-d325c7736be0', 'origin'),
  ('usa', 'dc3fefa7-aa2d-403c-b086-081b90841986', 'origin'),
  ('usa', 'edc5ed28-5908-4a7f-8ef0-85050ad8290e', 'origin'),
  ('usa', 'fd2ee79b-ca9d-48f0-b91f-a1fc3e6893ea', 'origin'),
  ('usa', 'f15c8dc8-86dc-469e-9aca-809e3114f264', 'destination');

COMMIT;
