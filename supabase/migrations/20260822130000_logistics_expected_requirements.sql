-- =============================================================================
-- 20260822130000 — Requisitos documentales esperados (no bloqueantes)
-- -----------------------------------------------------------------------------
-- F3 del rediseño de logística (docs/logistica-redesign.md, 1.3 y 2.4.4):
-- `vehicle_state_requirements` solo cubría 6 de las 12 fases del tablero, y 4
-- de los 10 `document_types` seedeados (RUAT, Factura de compra, Póliza de
-- seguro, Comprobante de tributos aduaneros) no estaban atados a ninguna fase
-- — "huérfanos", invisibles en cualquier checklist. 2.4.4 decide que el
-- checklist debe leer también `is_blocking = false` como "esperado, no
-- bloqueante", así que completar esta cobertura es INSERT de datos puro.
--
-- Las 4 filas nuevas entran TODAS con is_blocking = false, sin excepción: un
-- true de más traba transiciones reales vía change_vehicle_state(). No se
-- toca ninguna de las 6 filas existentes ni el esquema.
--
-- Espejo en supabase/seed/03_logistica.sql (bloque 3.d).
-- =============================================================================

INSERT INTO public.vehicle_state_requirements (state_id, document_type_id, is_blocking, notes) VALUES
  ('b0000000-0000-0000-0000-000000000003', 'e1000000-0000-0000-0000-000000000008', false, 'Factura de compra (subasta): sustento del costo de adquisición, esperada desde que se gana la subasta.'),
  ('b0000000-0000-0000-0000-000000000018', 'e1000000-0000-0000-0000-000000000009', false, 'Póliza de seguro de transporte: cubre el tramo marítimo, esperada desde que se embarca.'),
  ('b0000000-0000-0000-0000-000000000023', 'e1000000-0000-0000-0000-000000000010', false, 'Comprobante de pago de tributos aduaneros: respalda el gasto de nacionalización.'),
  ('b0000000-0000-0000-0000-000000000024', 'e1000000-0000-0000-0000-000000000007', false, 'RUAT: empadronamiento y placa, en trámite en esta fase.')
ON CONFLICT (state_id, document_type_id) DO NOTHING;
