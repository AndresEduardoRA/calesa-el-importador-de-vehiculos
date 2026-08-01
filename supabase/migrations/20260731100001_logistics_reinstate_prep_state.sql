-- =============================================================================
-- 20260731100001 — Reinstala el estado de alistamiento en Bolivia
-- -----------------------------------------------------------------------------
-- Qué hace:
--   · Reactiva public.vehicle_states 'b0000000-...-008' (is_active = true), lo
--     renombra a "Alistamiento / preparación final" y lo reubica en el orden
--     (sort_order 70 -> 85) para que caiga DESPUÉS de "En patio" (80).
--   · Se asegura de que existan las transiciones En patio <-> Alistamiento.
--
-- Por qué: la migración 20260731090007 jubiló ese estado junto con los otros
-- tres que la cadena granular reemplaza, pero son dos conceptos distintos:
--
--   · Chapería en Chile (estados ...020 y ...021): reparación ESTRUCTURAL antes
--     de cruzar la frontera, para que el vehículo entre a Bolivia sin daño.
--   · Alistamiento en Bolivia (este estado): detailing, ajustes, taller por algo
--     detectado al llegar, preparación previa a la entrega al cliente. La cadena
--     granular NO lo reemplaza — sin él, un vehículo que ya está en el patio de
--     Santa Cruz y necesita taller no tiene a dónde ir.
--
-- El nombre viejo ("En reparación / preparación") se confundía con la chapería
-- de Chile, que es justamente lo que causó la jubilación equivocada.
--
-- Tras esta migración solo quedan inactivos los tres estados que la cadena
-- granular sí reemplaza: ...005 En tránsito, ...006 En aduana y ...007 Liberado
-- de aduana.
--
-- Qué asume:
--   · 20260731090005 aplicada (existe vehicle_states.is_active).
--   · 20260731090007 aplicada (dejó ...008 con is_active = false).
--
-- Idempotente: el UPDATE es por id y converge al mismo valor; las transiciones
-- van con ON CONFLICT DO NOTHING.
-- No modifica ninguna política RLS existente.
-- =============================================================================

-- -----------------------------------------------------------------------------
-- 1. Reactivar, renombrar y reubicar el estado
-- -----------------------------------------------------------------------------
UPDATE "public"."vehicle_states"
   SET "is_active"   = true,
       "name"        = 'Alistamiento / preparación final',
       "description" = 'El vehículo ya está en Bolivia y pasa por taller/detailing antes de entregarse: ajustes, limpieza o algo detectado al llegar. NO es la chapería de Chile (esa es reparación estructural previa al cruce de frontera, estados "En chapería (Chile)" y "Chapería finalizada / control de calidad").',
       "sort_order"  = 85
 WHERE "id" = 'b0000000-0000-0000-0000-000000000008';


-- -----------------------------------------------------------------------------
-- 2. Transiciones En patio <-> Alistamiento
-- -----------------------------------------------------------------------------
-- Ambas ya existían desde el seed base (01_base.sql) y la jubilación no las
-- borró — solo las dejó sin efecto porque el destino estaba inactivo. Se
-- reinsertan con ON CONFLICT DO NOTHING para que la migración se sostenga sola
-- en una base donde falten.
DO $$
DECLARE
  v_creator uuid;
BEGIN
  SELECT "created_by" INTO v_creator
    FROM "public"."vehicle_states"
   WHERE "id" = 'b0000000-0000-0000-0000-000000000008';

  IF v_creator IS NULL THEN
    SELECT "id" INTO v_creator
      FROM "public"."profiles" WHERE "role" = 'owner' ORDER BY "created_at" LIMIT 1;
  END IF;

  IF v_creator IS NULL THEN
    RAISE NOTICE 'Transiciones de alistamiento omitidas: no hay perfil owner para atribuirlas.';
    RETURN;
  END IF;

  INSERT INTO "public"."vehicle_state_transitions" ("from_state_id", "to_state_id", "allowed_roles", "created_by") VALUES
    ('b0000000-0000-0000-0000-000000000009', 'b0000000-0000-0000-0000-000000000008', ARRAY['owner','admin']::"public"."user_role"[], v_creator),
    ('b0000000-0000-0000-0000-000000000008', 'b0000000-0000-0000-0000-000000000009', ARRAY['owner','admin']::"public"."user_role"[], v_creator)
  ON CONFLICT ("from_state_id", "to_state_id") DO NOTHING;
END $$;
