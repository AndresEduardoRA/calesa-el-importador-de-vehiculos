  -- =============================================================================
-- 20260731100002 — Reapunta los vehículos de prueba que quedaron en estados
--                  jubilados
-- -----------------------------------------------------------------------------
-- Qué hace:
--   · Mueve dos vehículos del seed de prueba (02_test_data.sql) desde estados
--     jubilados por 20260731090007 hacia su equivalente de la cadena granular:
--       d0000000-...-002 Ford F-150   : ...005 En tránsito -> ...018 Embarcado (naviera)
--       d0000000-...-006 Toyota Hilux : ...006 En aduana   -> ...023 En nacionalización (aduana Bolivia)
--   · Reporta por NOTICE cualquier OTRO vehículo que siga en un estado inactivo,
--     sin tocarlo.
--
-- Mapeo elegido (por la descripción del estado viejo, no por el nombre):
--   · "En tránsito" = "el vehículo está siendo transportado desde el país de
--     origen" -> el tramo marítimo, o sea "Embarcado (naviera)". NO es "En
--     tránsito terrestre a Bolivia", que en la cadena nueva es el tramo
--     Chile->Bolivia, posterior a la chapería.
--   · "En aduana" = "llegó al puerto/aduana, se tramitan declaraciones y pagos
--     arancelarios" -> "En nacionalización (aduana Bolivia)", que es
--     literalmente eso.
--
-- Por qué por id y no por estado de origen: en producción no hay vehículos en
-- esos estados (confirmado por el negocio), así que un UPDATE masivo por
-- current_state_id no tendría a quién mover y sí podría sorprender el día que
-- aparezca un caso real. Los ids son los del seed de prueba: en producción esta
-- migración no afecta ninguna fila. El NOTICE final es el que deja a la vista
-- cualquier vehículo estancado, para decidirlo a mano.
--
-- Qué NO hace: no escribe vehicle_state_history ni audit_logs. Es una
-- corrección de datos de prueba, no una transición de negocio; el seed tampoco
-- generó historial al asignarles el estado original.
--
-- Qué asume: 20260731090007 aplicada (existen los estados ...016 a ...024).
--
-- Idempotente: el UPDATE filtra por el estado de origen, así que en la segunda
-- pasada no encuentra filas.
-- No modifica ninguna política RLS existente.
-- =============================================================================

UPDATE "public"."vehicles"
   SET "current_state_id" = 'b0000000-0000-0000-0000-000000000018'  -- Embarcado (naviera)
 WHERE "id" = 'd0000000-0000-0000-0000-000000000002'
   AND "current_state_id" = 'b0000000-0000-0000-0000-000000000005'; -- En tránsito


UPDATE "public"."vehicles"
   SET "current_state_id" = 'b0000000-0000-0000-0000-000000000023'  -- En nacionalización (aduana Bolivia)
 WHERE "id" = 'd0000000-0000-0000-0000-000000000006'
   AND "current_state_id" = 'b0000000-0000-0000-0000-000000000006'; -- En aduana


-- Cualquier otro vehículo estancado en un estado inactivo se reporta, no se
-- mueve: elegir su destino es una decisión de negocio, no de esta migración.
DO $$
DECLARE
  v_stuck text;
BEGIN
  SELECT string_agg(v."name" || ' (' || v."lot" || ') -> ' || s."name", E'\n  ' ORDER BY v."name")
    INTO v_stuck
    FROM "public"."vehicles" v
    JOIN "public"."vehicle_states" s ON s."id" = v."current_state_id"
   WHERE v."deleted_at" IS NULL
     AND NOT s."is_active";

  IF v_stuck IS NOT NULL THEN
    RAISE NOTICE 'Vehículos en estados jubilados que siguen sin reapuntar (revisar a mano):%  %', E'\n', v_stuck;
  END IF;
END $$;
