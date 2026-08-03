-- =============================================================================
-- 20260802130003 — Programaciones de pg_cron, versionadas
-- -----------------------------------------------------------------------------
-- HALLAZGO QUE ORIGINA ESTA MIGRACIÓN
-- ---------------------------------------------------------------------------
-- `cron.job` estaba VACÍO. La extensión pg_cron (1.6.4) está instalada y su
-- worker cargado (`shared_preload_libraries` la incluye, `cron.database_name`
-- = postgres), pero no había ni un job agendado. Es decir: las dos funciones
-- del módulo de subastas que solo tienen sentido corriendo periódicamente
-- —`process_ended_auctions()` y `notify_auctions_ending_soon()`— **nunca se
-- ejecutaron**. El proyecto las trata como automatismos activos (el COMMENT de
-- vehicles.auction_end_at dice "Monitorada por cron job") y no lo estaban.
--
-- El README de migraciones ya registraba el hueco, sin resolverlo: la
-- frecuencia era "una decisión de negocio que no se puede derivar del código".
-- Esta migración lo salda con el mismo criterio que se usó para los triggers de
-- `auth` y los buckets de Storage (20260731110000-1): lo que la app necesita
-- para funcionar vive en una migración, no en un click en el dashboard.
--
-- ---------------------------------------------------------------------------
-- LOS DOS JOBS DE SUBASTAS QUEDAN AGENDADOS PERO **INACTIVOS**. LEER ESTO.
-- ---------------------------------------------------------------------------
-- Activar `process_ended_auctions()` en una base donde nunca corrió NO es un
-- cambio neutro: en su primera pasada procesa de una sola vez TODAS las
-- subastas vencidas sin procesar (auction_end_at <= now() y
-- auction_processed_at is null), cambiando el estado de cada vehículo,
-- escribiendo su historial y disparando `notify_auction_ended()` por cada uno
-- — que a su vez inserta en `notifications`, que a su vez dispara push. En la
-- base local de desarrollo ese backlog es de 1 vehículo; en producción se
-- desconoce y puede ser de meses.
--
-- Encender eso sin que nadie lo haya pedido es exactamente el tipo de efecto
-- irreversible que no corresponde decidir acá: son cambios de estado reales
-- sobre vehículos reales, con notificaciones a teléfonos reales. Por eso los
-- dos jobs quedan CREADOS y VERSIONADOS (la deuda de baseline queda saldada y
-- la frecuencia queda documentada) pero con active = false.
--
-- Para activarlos, primero medir el backlog:
--
--     SELECT count(*) FROM public.vehicles
--      WHERE auction_end_at <= now()
--        AND auction_processed_at IS NULL
--        AND auction_auto_state_id IS NOT NULL
--        AND deleted_at IS NULL;
--
-- Si ese número es grande y no se quiere la avalancha, marcar el backlog como
-- ya procesado antes de activar (UPDATE ... SET auction_processed_at = now()
-- sobre esas filas) y recién entonces:
--
--     SELECT cron.alter_job(
--       (SELECT jobid FROM cron.job WHERE jobname = 'auctions-process-ended'),
--       active := true
--     );
--     SELECT cron.alter_job(
--       (SELECT jobid FROM cron.job WHERE jobname = 'auctions-ending-soon'),
--       active := true
--     );
--
-- Esa decisión es del dueño del producto, no de esta migración.
--
-- ---------------------------------------------------------------------------
-- HORARIOS
-- ---------------------------------------------------------------------------
-- pg_cron interpreta los schedules en el timezone de la BD, que es **UTC**.
-- Bolivia es UTC−4, así que 12:00 UTC = 08:00 en Bolivia: las tres alertas
-- diarias caen a primera hora hábil, cuando todavía se puede actuar sobre lo
-- que avisan (pagar tributos, llamar al despachante, mover un vehículo).
--
-- Van escalonadas cada 10 minutos a propósito: las tres notifican a los mismos
-- admin/owner y `notifications` dispara push por fila. Lanzarlas al mismo
-- minuto sería una ráfaga de tres pushes simultáneos que se leen como una
-- sola molestia; separadas, cada una llega como un aviso distinto.
--
-- `auctions-ending-soon` va cada 10 minutos y no menos seguido: la función
-- busca subastas que terminen entre now()+50min y now()+70min — una ventana
-- de 20 minutos. Con un intervalo mayor a 20 minutos habría vehículos que
-- caen entre dos corridas y nunca se avisan. Cada 10 minutos da dos chances
-- por vehículo, y el anti-spam de 2 h que la función ya trae evita el
-- duplicado.
--
-- Idempotente: `cron.schedule(job_name, ...)` hace upsert por nombre (pg_cron
-- 1.4+), así que re-aplicar esta migración reprograma en vez de duplicar.
-- No modifica ninguna política RLS ni ninguna función.
-- =============================================================================


-- -----------------------------------------------------------------------------
-- 1. Alertas de logística (nuevas, activas)
-- -----------------------------------------------------------------------------
-- Sin backlog que temer: las tres funciones acotan su propia ventana de
-- vencidos a 30 días hacia atrás (ver 20260802130002), así que su primera
-- pasada no puede notificar sobre registros arbitrariamente viejos.

-- 08:00 Bolivia — la de mayor costo evitado va primera.
SELECT cron.schedule(
  'logistics-customs-tax-due',
  '0 12 * * *',
  $$SELECT public.notify_customs_tax_due();$$
);

-- 08:10 Bolivia
SELECT cron.schedule(
  'logistics-shipment-eta',
  '10 12 * * *',
  $$SELECT public.notify_shipment_eta_due();$$
);

-- 08:20 Bolivia — la más ruidosa en potencia va última.
SELECT cron.schedule(
  'logistics-stalled-vehicles',
  '20 12 * * *',
  $$SELECT public.notify_stalled_logistics_vehicles();$$
);


-- -----------------------------------------------------------------------------
-- 2. Automatismos de subastas (preexistentes, INACTIVOS — ver cabecera)
-- -----------------------------------------------------------------------------
SELECT cron.schedule(
  'auctions-process-ended',
  '*/5 * * * *',
  $$SELECT public.process_ended_auctions();$$
);

SELECT cron.schedule(
  'auctions-ending-soon',
  '*/10 * * * *',
  $$SELECT public.notify_auctions_ending_soon();$$
);


-- Se desactivan inmediatamente después de crearlos. `cron.schedule` no acepta
-- `active` como parámetro (sí lo hace `cron.schedule_in_database`, pero esa
-- variante obliga a fijar database/username a mano, que es justo lo que no
-- conviene hardcodear en una migración que corre en local y en producción).
DO $$
DECLARE
  v_jobid bigint;
BEGIN
  FOR v_jobid IN
    SELECT jobid FROM cron.job
     WHERE jobname IN ('auctions-process-ended', 'auctions-ending-soon')
  LOOP
    PERFORM cron.alter_job(v_jobid, active := false);
  END LOOP;
END $$;
