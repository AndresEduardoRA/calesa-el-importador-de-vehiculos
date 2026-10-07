-- =============================================================================
-- SEED 4 — DATOS SINTÉTICOS MÍNIMOS PARA LAS SONDAS DE sql-parity
-- App de Importación de Vehículos · Supabase
-- -----------------------------------------------------------------------------
-- ÚNICO archivo del seed con datos que NO vienen de producción. Existe porque
-- `pnpm gen:sql-snapshot` corre sondas de comportamiento contra la base local y
-- alguna necesita una fila viva que, en una base sin datos operativos, no hay:
--
--   · trash-children-probe.ts → «un lead vivo» (`leads.deleted_at IS NULL`) al
--     que colgar pagos, reservas e intereses de un vehículo que la propia sonda
--     crea y borra dentro de su BEGIN … ROLLBACK.
--
-- Cada fila va rotulada como sintética en su texto. NO es un cliente: no la uses
-- para probar pantallas ni flujos; si un test necesita un lead, que lo cree su
-- fixture. Agregar acá sólo lo que una sonda EXIJA, y decir cuál.
--
-- Depende de: 01_base.sql (usuarios de prueba).
-- =============================================================================

BEGIN;

-- trg_log_leads escribe audit_logs resolviendo el actor con auth.uid(), que
-- desde el seed es NULL (mismo motivo por el que lo desactivaba el seed viejo).
ALTER TABLE public.leads DISABLE TRIGGER trg_log_leads;

-- Los triggers trg_create_lead_owner_advisor y trg_create_lead_opportunity SÍ
-- corren (resuelven todo con new.created_by): dejan al lead con su asesor y su
-- oportunidad, como cualquier lead real.
INSERT INTO public.leads (id, full_name, primary_phone, type, notes, created_by)
VALUES (
  '5e000000-0000-4000-8000-000000000001',
  'SINTÉTICO · sondas sql-parity (no es un cliente)',
  '+591 00000001',
  'lead',
  'Dato sintético mínimo que exige test/sql-parity/trash-children-probe.ts. Ver supabase/seed/04_sondas.sql.',
  '00000000-0000-0000-0000-000000000003'
);

ALTER TABLE public.leads ENABLE TRIGGER trg_log_leads;

COMMIT;
