-- =============================================================================
-- 20260909040000 — Backfill: shipments.departure_at/eta/arrived_at corridos a
-- medianoche UTC en vez de medianoche de Bolivia
-- -----------------------------------------------------------------------------
-- PROBLEMA. Las tres son timestamptz, pero se editaban con <input type="date">
-- (shipment-form-modal.tsx) y el string crudo "YYYY-MM-DD" del FormData se
-- insertaba directo contra la columna (parseShipmentFields en
-- shipments-actions.ts); markShipmentArrived() tenía la misma clase de bug por
-- otro lado, escribiendo boliviaToday() (pensado para columnas `date`) directo
-- en una columna timestamptz. Postgres interpreta ese string como medianoche
-- UTC, que en Bolivia (UTC-4, sin DST) son las 20:00 del día ANTERIOR — cada
-- fila afectada muestra un día menos del que el usuario tipeó. El write path
-- ya se corrigió (mismo commit) para anclar a medianoche de Bolivia real vía
-- boliviaMidnightISO() en src/lib/dates.ts. Ver docs/DECISIONES.md (esta
-- fecha) para por qué se ancla a medianoche y no se captura hora real.
--
-- FIRMA DEL DATO CORROMPIDO, verificada contra la base antes de escribir este
-- UPDATE (no una suposición): una fila corrompida tiene el componente horario
-- exactamente en 00:00:00 UTC. Una fila ya escrita bien (antes o después de
-- este backfill) cae en 04:00:00 UTC — medianoche real de Bolivia expresada en
-- UTC. El predicado de abajo compara en UTC explícito, sin depender del
-- `TimeZone` de la sesión que corre la migración.
--
-- POR QUÉ SUMAR 4 HORAS Y NO RECALCULAR DESDE CERO. Sumar 4h a una fila en
-- 00:00:00 UTC la deja en 04:00:00 UTC del MISMO día calendario — exactamente
-- el día que el usuario tipeó, sin correrlo. Recalcular "restando un día y
-- poniendo 04:00" sería lo mismo pero más propenso a errores de borde
-- (cambio de mes/año) que una suma de intervalo directa sobre el timestamptz
-- ya existente.
--
-- IDEMPOTENTE POR CONSTRUCCIÓN. Una fila ya corregida queda en 04:00:00 UTC y
-- deja de calzar con el predicado — correr esta migración de nuevo no mueve
-- nada. No hay cambio de schema ni de función: es un backfill de datos puro,
-- no toca ningún objeto trackeado en test/sql-parity/manifest.ts.
--
-- SIN FILAS QUE TOCAR EN ESTA BASE. Verificado contra la base local: sus 7
-- filas de `shipments` vienen todas de supabase/seed/05_logistica_ops.sql,
-- que escribe `now() ± interval` directo en SQL — nunca pasaron por el write
-- path con el bug, así que ninguna tiene la firma 00:00:00 UTC. Este backfill
-- queda para cualquier entorno donde sí se haya escrito por la UI con el bug
-- todavía presente.
-- =============================================================================

BEGIN;

UPDATE public.shipments
SET departure_at = departure_at + interval '4 hours'
WHERE departure_at IS NOT NULL
  AND departure_at = date_trunc('day', departure_at AT TIME ZONE 'UTC') AT TIME ZONE 'UTC';

UPDATE public.shipments
SET eta = eta + interval '4 hours'
WHERE eta IS NOT NULL
  AND eta = date_trunc('day', eta AT TIME ZONE 'UTC') AT TIME ZONE 'UTC';

UPDATE public.shipments
SET arrived_at = arrived_at + interval '4 hours'
WHERE arrived_at IS NOT NULL
  AND arrived_at = date_trunc('day', arrived_at AT TIME ZONE 'UTC') AT TIME ZONE 'UTC';

COMMIT;
