-- =============================================================================
-- 20260802130000 — Umbrales configurables de las alertas de logística
-- -----------------------------------------------------------------------------
-- Qué hace:
--   · public.app_settings + 3 columnas: cuántos días de anticipación usa cada
--     alerta basada en tiempo.
--   · public.vehicle_states.stale_after_days — cuántos días puede estar un
--     vehículo en ESE estado antes de considerarse trabado.
--
-- Por qué acá y no en una tabla nueva
-- ---------------------------------------------------------------------------
-- El encargo pedía evaluar si `app_settings` alcanza o si conviene una tabla
-- propia "por lo granular". La respuesta es que hacen falta los dos lugares,
-- pero ninguno nuevo:
--
--   · Los umbrales de anticipación (tributos, ETA) y el default de "trabado"
--     son GLOBALES: un número por instalación. Eso es exactamente lo que
--     app_settings ya es (singleton con CHECK id = 1). Meterlos en una tabla
--     aparte sería un segundo lugar donde buscar configuración global.
--
--   · "Cuántos días es estar trabado" NO es global: el diseño lo pide
--     explícitamente "configurable por estado" (§8.3), y con razón — una grúa
--     a patio USA que tarda 10 días está trabada; una chapería que tarda 10
--     días es normal. Una tabla nueva `logistics_alert_settings` con una fila
--     por estado sería una tabla puente 1:1 contra vehicle_states, con su
--     propia RLS, su propio CRUD y su propio riesgo de filas huérfanas, para
--     guardar UN entero. La columna va donde vive el estado.
--
-- Ventaja concreta de la columna sobre la tabla nueva: `vehicle_states` ya es
-- editable solo por owner (has_permission('logistics.state_config.write'), ver
-- 20260731090005) y ya se lee entera en cada carga del tablero. El umbral
-- hereda ese permiso y ese acceso sin agregar una política ni una query.
--
-- Semántica de stale_after_days (importa, hay tres casos):
--   · NULL  → usar app_settings.logistics_stale_days_default (el caso normal:
--             no hay que configurar 24 estados para que la alerta funcione).
--   · 0     → nunca alertar por este estado (opt-out explícito).
--   · N > 0 → alertar cuando el vehículo lleve más de N días acá.
--
-- No se siembra ningún valor por estado a propósito: cuántos días es "mucho"
-- en cada fase es un dato del negocio que este código no puede inventar. El
-- default global arranca en 15 días —conservador, para que la primera semana
-- de uso no sea una avalancha— y se ajusta con el uso.
--
-- Qué asume:
--   · 20260801120002 (vehicle_states.is_logistics_phase) aplicada — la alerta
--     de vehículo trabado solo mira fases logísticas.
--
-- OJO CON EL SEED: `01_base.sql` hace TRUNCATE de vehicle_states y las
-- reinserta, así que cualquier valor por estado que se cargue a mano se pierde
-- en un `supabase db reset`. Mismo caso que is_logistics_phase — ver el bloque
-- 7 de `supabase/seed/03_logistica.sql`. app_settings no tiene ese problema
-- (el seed la actualiza, no la trunca).
--
-- Idempotente: add column if not exists. No modifica ninguna política RLS.
-- =============================================================================

-- -----------------------------------------------------------------------------
-- 1. Umbrales globales (app_settings)
-- -----------------------------------------------------------------------------
ALTER TABLE "public"."app_settings"
  ADD COLUMN IF NOT EXISTS "logistics_tax_due_warn_days" integer DEFAULT 2 NOT NULL,
  ADD COLUMN IF NOT EXISTS "logistics_eta_warn_days" integer DEFAULT 3 NOT NULL,
  ADD COLUMN IF NOT EXISTS "logistics_stale_days_default" integer DEFAULT 15 NOT NULL;


DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'app_settings_logistics_alert_days_chk'
  ) THEN
    ALTER TABLE "public"."app_settings"
      ADD CONSTRAINT "app_settings_logistics_alert_days_chk" CHECK (
        "logistics_tax_due_warn_days"  >= 0 AND
        "logistics_eta_warn_days"      >= 0 AND
        "logistics_stale_days_default" >= 0
      );
  END IF;
END $$;


COMMENT ON COLUMN "public"."app_settings"."logistics_tax_due_warn_days" IS
'Días de anticipación con los que notify_customs_tax_due() avisa del vencimiento del plazo de pago de tributos de una DUI. Default 2: el plazo legal es de 3 días hábiles desde la aceptación, así que avisar a 2 días dejaría al menos un día hábil para actuar. 0 = avisar solo cuando ya venció.';

COMMENT ON COLUMN "public"."app_settings"."logistics_eta_warn_days" IS
'Días de anticipación con los que notify_shipment_eta_due() avisa de la llegada de un embarque todavía no marcado como arribado. Default 3: tiempo razonable para coordinar retiro en destino y evitar almacenaje.';

COMMENT ON COLUMN "public"."app_settings"."logistics_stale_days_default" IS
'Días que un vehículo puede pasar en una fase logística antes de considerarse trabado, cuando vehicle_states.stale_after_days de ese estado es NULL. Default 15, deliberadamente conservador para que la alerta no sea ruido el primer día. Se ajusta con el uso.';


-- -----------------------------------------------------------------------------
-- 2. Umbral por estado (vehicle_states)
-- -----------------------------------------------------------------------------
ALTER TABLE "public"."vehicle_states"
  ADD COLUMN IF NOT EXISTS "stale_after_days" integer;


DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'vehicle_states_stale_after_days_chk'
  ) THEN
    ALTER TABLE "public"."vehicle_states"
      ADD CONSTRAINT "vehicle_states_stale_after_days_chk" CHECK (
        "stale_after_days" IS NULL OR "stale_after_days" >= 0
      );
  END IF;
END $$;


COMMENT ON COLUMN "public"."vehicle_states"."stale_after_days" IS
'Días que un vehículo puede permanecer en ESTE estado antes de que notify_stalled_logistics_vehicles() lo reporte como trabado. NULL = usar app_settings.logistics_stale_days_default (caso normal). 0 = nunca alertar por este estado (opt-out explícito). N > 0 = umbral propio. Solo tiene efecto sobre estados con is_logistics_phase = true, is_active = true y is_final = false: la alerta no mira los demás.';
