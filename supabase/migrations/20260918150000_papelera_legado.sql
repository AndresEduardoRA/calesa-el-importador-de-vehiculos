-- =============================================================================
-- 20260918150000 — Papelera, etapa 6: adopción del legado
-- -----------------------------------------------------------------------------
-- docs/papelera-vehiculos.md §11 etapa 6. Antes de la papelera, `delete_vehicle`
-- ya dejaba `vehicles.deleted_at` sin ningún lote: esta migración adopta esas
-- filas de una vez, para que `vehicles_trash_pair_chk` (NOT VALID desde
-- 20260918110000_papelera_estructura.sql) pueda validarse.
--
-- QUÉ HACE, por cada `vehicles` con `deleted_at IS NOT NULL` y
-- `trash_batch_id IS NULL`:
--   1. Un `trash_batches` `kind='legacy'` PROPIO (uno por vehículo, no uno
--      compartido — la columna `trash_batch_id` es la pertenencia real, §3):
--      `created_by = deleted_by`, `created_at = deleted_at`,
--      `purge_after = greatest(deleted_at, now()) + 30 días` — nunca en el
--      pasado, aunque el borrado original sea de hace meses: el reloj de la
--      purga arranca en el deploy, no en junio.
--   2. `vehicles.trash_batch_id` apunta a ese lote.
--   3. Sus cotizaciones se suman por la regla de la ancla propia (§2.1), vía
--      `_trash_traveling_quote_ids` — la misma función que usa `trash_vehicles`
--      en la etapa 5, una sola definición.
--   4. `ALTER TABLE vehicles VALIDATE CONSTRAINT vehicles_trash_pair_chk`.
--
-- LA TRAMPA (por qué esto no se puede probar tal cual contra la base local):
-- la base local YA tiene sus 4 USA borrados dentro de lotes `legacy`, porque
-- `seed/03_inventario.sql` los necesitaba para pasar el CHECK desde la etapa 2
-- (comentario ahí: "no es la adopción real del legado, es sólo mantener
-- consistente el fixture bajo el CHECK nuevo"). Con `trash_batch_id` ya
-- puesto, el `WHERE … IS NULL` de abajo no los toca — el caso real de
-- producción, una fila con `deleted_at` y SIN lote, no se puede reproducir en
-- un `db reset` limpio: hay que fabricarla a mano para probarlo (hecho y
-- documentado en docs/DECISIONES.md, no en este archivo).
--
-- EXPECTATIVA DE PRODUCCIÓN (medición de la etapa 0, docs/DECISIONES.md
-- 2026-09-18): 6 vehículos USA, borrados entre el 9 y el 15 de junio de 2026.
-- Entre los seis: una sola cotización (preliminary:active, lote 78132985,
-- Chevrolet Silverado K1500 Custom) y CERO de todo lo demás — comprobantes,
-- cotizaciones finales, ventas, pagos, reservas confirmadas, embarques y DUIs
-- activos. Esta migración no adopta a ciegas: por cada vehículo repite los
-- mismos bloqueos/advertencias duros de §7 (comprobante emitido, final activa,
-- venta, pagos, reserva, embarque, DUI) y si encuentra algo que la medición
-- dijo que era cero, ABORTA con un mensaje que dice qué encontró — adoptar un
-- comprobante sería meter en la papelera algo que después no se puede purgar
-- nunca (§6.4/§7). No hay quien confirme una advertencia en una migración, así
-- que acá cualquiera de esas categorías es motivo de abortar, no de avisar.
--
-- EFECTO VISIBLE EN PRODUCCIÓN, Y ES EL ÚNICO: esa cotización preliminar del
-- Silverado desaparece de los listados de cotizaciones (pasa a tener
-- `deleted_at`/`trash_batch_id`, y todo lector de la etapa 3a ya la filtra).
-- Los seis vehículos, que ya estaban invisibles desde antes de la papelera,
-- ahora además aparecen listados en `/vehiculos/papelera` con su lote.
--
-- IDEMPOTENTE: correrla dos veces no duplica nada — la segunda vez el
-- `WHERE trash_batch_id IS NULL` no encuentra ninguna fila (ya quedaron con
-- lote), así que el bucle no itera y el `VALIDATE` (ya válido) es barato.
-- Una cotización que ya esté en otro lote tampoco se toca:
-- `_trash_traveling_quote_ids` sólo mira `trash_batch_id IS NULL`.
--
-- QUÉ NO ENTRA: la purga ni los jobs de cron (etapa 7). `trash_batches.status`
-- de estos lotes queda en 'trashed', igual que cualquier lote de la etapa 5.
-- =============================================================================

SET search_path = '';

DO $$
DECLARE
  v_vehicle record;
  v_batch_id uuid;
  v_purge_after timestamptz;
  v_travel_ids uuid[];
  v_count int;
  v_adopted int := 0;
  v_quotes_adopted int := 0;
BEGIN
  FOR v_vehicle IN
    SELECT * FROM public.vehicles
     WHERE deleted_at IS NOT NULL AND trash_batch_id IS NULL
     ORDER BY deleted_at, id
     FOR UPDATE
  LOOP
    -- cotizaciones que viajarían con esta única raíz (regla de la ancla, §2.1)
    SELECT coalesce(array_agg(quote_id), '{}') INTO v_travel_ids
      FROM public._trash_traveling_quote_ids(
        jsonb_build_array(jsonb_build_object('origin', 'usa', 'id', v_vehicle.id)));

    -- BLOQUEO DURO (§7): comprobante emitido, incluso anulado
    SELECT count(*) INTO v_count
      FROM public.quote_invoices qi
     WHERE qi.quote_id = ANY(v_travel_ids);
    IF v_count > 0 THEN
      RAISE EXCEPTION 'Papelera etapa 6: el vehículo % (lote %, VIN %) tiene % comprobante(s) emitido(s) en sus cotizaciones. No se adopta en silencio (§7) — revisar a mano.',
        v_vehicle.id, v_vehicle.lot, v_vehicle.vin, v_count;
    END IF;

    -- ADVERTENCIA en el flujo interactivo, pero acá nadie puede confirmarla:
    -- cotización final activa (venta registrada)
    SELECT count(*) INTO v_count
      FROM public.quotes q
     WHERE q.id = ANY(v_travel_ids) AND q.kind = 'final' AND q.status = 'active';
    IF v_count > 0 THEN
      RAISE EXCEPTION 'Papelera etapa 6: el vehículo % (lote %, VIN %) tiene % cotización(es) final(es) activa(s) (venta). No se adopta en silencio — revisar a mano.',
        v_vehicle.id, v_vehicle.lot, v_vehicle.vin, v_count;
    END IF;

    IF EXISTS (SELECT 1 FROM public.sales WHERE vehicle_id = v_vehicle.id AND deleted_at IS NULL) THEN
      RAISE EXCEPTION 'Papelera etapa 6: el vehículo % (lote %) tiene una venta registrada (tabla sales). No se adopta en silencio — revisar a mano.',
        v_vehicle.id, v_vehicle.lot;
    END IF;

    IF EXISTS (SELECT 1 FROM public.vehicle_payments WHERE vehicle_id = v_vehicle.id AND deleted_at IS NULL) THEN
      RAISE EXCEPTION 'Papelera etapa 6: el vehículo % (lote %) tiene pagos registrados. No se adopta en silencio — revisar a mano.',
        v_vehicle.id, v_vehicle.lot;
    END IF;

    IF EXISTS (SELECT 1 FROM public.vehicle_reservations WHERE vehicle_id = v_vehicle.id AND status = 'confirmed') THEN
      RAISE EXCEPTION 'Papelera etapa 6: el vehículo % (lote %) tiene una reserva confirmada. No se adopta en silencio — revisar a mano.',
        v_vehicle.id, v_vehicle.lot;
    END IF;

    IF EXISTS (SELECT 1 FROM public.shipment_vehicles WHERE vehicle_id = v_vehicle.id AND removed_at IS NULL) THEN
      RAISE EXCEPTION 'Papelera etapa 6: el vehículo % (lote %) está en un embarque activo. No se adopta en silencio — revisar a mano.',
        v_vehicle.id, v_vehicle.lot;
    END IF;

    IF EXISTS (SELECT 1 FROM public.customs_declaration_vehicles WHERE vehicle_id = v_vehicle.id AND removed_at IS NULL) THEN
      RAISE EXCEPTION 'Papelera etapa 6: el vehículo % (lote %) está amparado por una DUI activa. No se adopta en silencio — revisar a mano.',
        v_vehicle.id, v_vehicle.lot;
    END IF;

    -- vínculos que la etapa 5 corta al entrar (§2.4): si el borrado viejo dejó
    -- alguno vivo es una sorpresa (delete_vehicle ya exigía desvincular el
    -- lead antes de borrar), así que aborta en vez de adoptar a medias.
    IF EXISTS (SELECT 1 FROM public.vehicle_leads WHERE vehicle_id = v_vehicle.id AND is_active) THEN
      RAISE EXCEPTION 'Papelera etapa 6: el vehículo % (lote %) todavía tiene un vínculo activo con un lead. No se adopta en silencio — revisar a mano.',
        v_vehicle.id, v_vehicle.lot;
    END IF;

    IF EXISTS (SELECT 1 FROM public.opportunities WHERE vehicle_id = v_vehicle.id AND deleted_at IS NULL) THEN
      RAISE EXCEPTION 'Papelera etapa 6: el vehículo % (lote %) todavía está vinculado a una oportunidad viva. No se adopta en silencio — revisar a mano.',
        v_vehicle.id, v_vehicle.lot;
    END IF;

    v_purge_after := greatest(v_vehicle.deleted_at, now()) + interval '30 days';

    INSERT INTO public.trash_batches (kind, created_by, created_at, purge_after, status, summary)
    VALUES (
      'legacy', v_vehicle.deleted_by, v_vehicle.deleted_at, v_purge_after, 'trashed',
      jsonb_build_object('roots', jsonb_build_array(jsonb_build_object(
        'origin', 'usa', 'id', v_vehicle.id, 'label', v_vehicle.name,
        'identity', coalesce(v_vehicle.platform::text, '') || ' · ' || v_vehicle.lot,
        'quotes_count', coalesce(array_length(v_travel_ids, 1), 0)))))
    RETURNING id INTO v_batch_id;

    UPDATE public.vehicles SET trash_batch_id = v_batch_id WHERE id = v_vehicle.id;

    UPDATE public.quotes
       SET deleted_at = v_vehicle.deleted_at, deleted_by = v_vehicle.deleted_by, trash_batch_id = v_batch_id
     WHERE id = ANY(v_travel_ids);

    v_adopted := v_adopted + 1;
    v_quotes_adopted := v_quotes_adopted + coalesce(array_length(v_travel_ids, 1), 0);
  END LOOP;

  RAISE NOTICE 'Papelera etapa 6: % vehículo(s) USA adoptado(s) del legado, % cotización(es) sumada(s) por la regla de ancla.',
    v_adopted, v_quotes_adopted;
END;
$$;

-- Invariante antes del VALIDATE: si algo quedó sin lote, algo no se adoptó
-- (o abortó arriba, y esta migración entera ya hizo rollback). Mensaje propio
-- en vez de dejar que el VALIDATE falle con el texto genérico de Postgres.
DO $$
DECLARE
  v_remaining bigint;
BEGIN
  SELECT count(*) INTO v_remaining FROM public.vehicles
   WHERE deleted_at IS NOT NULL AND trash_batch_id IS NULL;
  IF v_remaining <> 0 THEN
    RAISE EXCEPTION 'Papelera etapa 6: quedan % vehículo(s) USA con deleted_at sin trash_batch_id después de adoptar. No se fuerza el VALIDATE.', v_remaining;
  END IF;
END;
$$;

ALTER TABLE public.vehicles VALIDATE CONSTRAINT vehicles_trash_pair_chk;
