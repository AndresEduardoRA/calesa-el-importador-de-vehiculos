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
--   4. El vínculo con una `opportunities` viva se corta y se anota en
--      `trash_batches.links` — el MISMO mecanismo que usa `trash_vehicles`
--      para este vínculo (§2.4), no un `UPDATE` suelto: si no, un lote
--      `legacy` restaurado se comportaría distinto de uno hecho por la RPC, y
--      la etapa 6 existe justamente para que el legado quede indistinguible.
--   5. `ALTER TABLE vehicles VALIDATE CONSTRAINT vehicles_trash_pair_chk`.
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
-- CADA GUARDA, CONTRA EL MISMO CRITERIO: ¿`delete_vehicle` (el borrado suave
-- de antes de la papelera) GARANTIZABA que esto no pasara, o esta migración
-- sólo lo ASUMÍA porque la etapa 0 midió cero? `delete_vehicle` viejo sólo
-- comprobaba un vínculo activo con un lead — nada más. La entrada de
-- DECISIONES 2026-09-18 tiene el detalle de las nueve; acá el resumen:
--   · **Comprobante emitido (`quote_invoices`)** — sigue ABORTANDO, pero no
--     por suposición: es el único bloqueo duro incluso en el flujo
--     interactivo (§7, `_trash_preview`) — ni admin/owner lo puede confirmar.
--     Adoptarlo en silencio dejaría en la papelera algo que después no se
--     puede purgar (§6.4/§7).
--   · **Vínculo con un lead (`vehicle_leads`)** — sigue ABORTANDO. Es la única
--     de las nueve que `delete_vehicle` sí garantizaba (exigía desvincular
--     antes de borrar): encontrar uno vivo acá no es un caso esperado del
--     legado, es una sorpresa real y se revisa a mano.
--   · **Final activa (venta), venta en `sales`, pagos, reserva confirmada,
--     embarque activo, DUI activa** — dejan de abortar. Son ADVERTENCIAS en
--     §7, no bloqueos: en el flujo interactivo un admin/owner las confirma y
--     el vehículo entra a la papelera igual, con la actividad adentro.
--     `delete_vehicle` viejo no las evitaba (ni conocía cotizaciones, ventas,
--     pagos, reservas, embarques o DUIs), así que encontrar una acá no es una
--     sorpresa. Nadie puede confirmar durante una migración, y "excluir el
--     vehículo" (como hace el borrado por lotes, §9) tampoco es una opción acá
--     — el `VALIDATE` final exige que TODOS terminen con lote. La resolución
--     es la del confirmado implícito: se adopta igual, con un `RAISE NOTICE`
--     que deja el detalle en el log — el mismo resultado que un admin
--     confirmando la advertencia a mano.
--   · **Vínculo con una oportunidad (`opportunities.vehicle_id`)** — deja de
--     abortar. `delete_vehicle` viejo nunca tocaba `opportunities`, así que
--     uno vivo acá tampoco es una sorpresa: es un VÍNCULO (§2.4), igual que
--     `vehicle_leads` en `trash_vehicles`, y se resuelve igual — se corta y se
--     anota para poder rehacerlo al restaurar (punto 4 de arriba). Encontrado
--     en el preflight de producción del 2026-09-18: el Kia Seltos (lote
--     53809166) tenía una oportunidad `open` con actividad de hace tres meses
--     — docs/DECISIONES.md tiene el caso completo.
--
-- EXPECTATIVA DE PRODUCCIÓN (medición de la etapa 0 + el preflight del
-- 2026-09-18, docs/DECISIONES.md): 6 vehículos USA, borrados entre el 9 y el
-- 15 de junio de 2026. Entre los seis: una sola cotización (preliminary:active,
-- lote 78132985, Chevrolet Silverado K1500 Custom), la oportunidad del Kia
-- Seltos de arriba, y CERO de todo lo demás — comprobantes, cotizaciones
-- finales, ventas, pagos, reservas confirmadas, embarques, DUIs activos y
-- vínculos con un lead.
--
-- EFECTO VISIBLE EN PRODUCCIÓN: esa cotización preliminar del Silverado
-- desaparece de los listados de cotizaciones (pasa a tener
-- `deleted_at`/`trash_batch_id`, y todo lector de la etapa 3a ya la filtra).
-- La tarjeta del Kia Seltos en el embudo de oportunidades pasa a "sin
-- vehículo" (§2.4) — vuelve a apuntarlo si el lote se restaura antes de que la
-- oportunidad reciba otro vehículo (§8.3). Los seis vehículos, que ya estaban
-- invisibles desde antes de la papelera, ahora además aparecen listados en
-- `/vehiculos/papelera` con su lote.
--
-- IDEMPOTENTE: correrla dos veces no duplica nada — la segunda vez el
-- `WHERE trash_batch_id IS NULL` no encuentra ninguna fila (ya quedaron con
-- lote), así que el bucle no itera y el `VALIDATE` (ya válido) es barato.
-- Una cotización que ya esté en otro lote tampoco se toca:
-- `_trash_traveling_quote_ids` sólo mira `trash_batch_id IS NULL`. Una
-- oportunidad ya sin `vehicle_id` tampoco vuelve a aparecer: el `SELECT` que
-- arma `v_opp_links` filtra `vehicle_id = v_vehicle.id`.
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
  v_warnings text[];
  v_opp_id uuid;
  v_opp_links jsonb;
  v_adopted int := 0;
  v_quotes_adopted int := 0;
  v_opportunities_unlinked int := 0;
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

    -- BLOQUEO DURO (§7): comprobante emitido, incluso anulado. El único que
    -- no se negocia ni en el flujo interactivo (`_trash_preview` jamás lo
    -- deja pasar, confirmado o no) — no es una suposición de esta migración.
    SELECT count(*) INTO v_count
      FROM public.quote_invoices qi
     WHERE qi.quote_id = ANY(v_travel_ids);
    IF v_count > 0 THEN
      RAISE EXCEPTION 'Papelera etapa 6: el vehículo % (lote %, VIN %) tiene % comprobante(s) emitido(s) en sus cotizaciones. No se adopta en silencio (§7) — revisar a mano.',
        v_vehicle.id, v_vehicle.lot, v_vehicle.vin, v_count;
    END IF;

    -- ADVERTENCIAS (§7): en el flujo interactivo un admin/owner las confirma
    -- y el vehículo entra igual, con esto adentro. `delete_vehicle` viejo no
    -- las evitaba, así que encontrar una acá no es una sorpresa que amerite
    -- abortar — es el confirmado implícito: se adopta igual y queda una
    -- NOTICE con el detalle.
    v_warnings := '{}';

    -- array_append(), no `||` con un literal: `text[] || 'texto'` es ambiguo
    -- entre "concatenar arrays" y "agregar un elemento", y Postgres resuelve
    -- para el lado de castear el literal como array — con un `RAISE
    -- EXCEPTION` de "malformed array literal" el primer día que esto encuentre
    -- una advertencia de verdad. Probado a mano contra la base local (ver
    -- docs/DECISIONES.md): con `||` esto rompía apenas había una venta.
    SELECT count(*) INTO v_count
      FROM public.quotes q
     WHERE q.id = ANY(v_travel_ids) AND q.kind = 'final' AND q.status = 'active';
    IF v_count > 0 THEN
      v_warnings := array_append(v_warnings, format('%s cotización(es) final(es) activa(s) (venta)', v_count));
    END IF;

    IF EXISTS (SELECT 1 FROM public.sales WHERE vehicle_id = v_vehicle.id AND deleted_at IS NULL) THEN
      v_warnings := array_append(v_warnings, 'una venta registrada (tabla sales)');
    END IF;

    SELECT count(*) INTO v_count
      FROM public.vehicle_payments WHERE vehicle_id = v_vehicle.id AND deleted_at IS NULL;
    IF v_count > 0 THEN
      v_warnings := array_append(v_warnings, format('%s pago(s) registrado(s)', v_count));
    END IF;

    IF EXISTS (SELECT 1 FROM public.vehicle_reservations WHERE vehicle_id = v_vehicle.id AND status = 'confirmed') THEN
      v_warnings := array_append(v_warnings, 'una reserva confirmada');
    END IF;

    IF EXISTS (SELECT 1 FROM public.shipment_vehicles WHERE vehicle_id = v_vehicle.id AND removed_at IS NULL) THEN
      v_warnings := array_append(v_warnings, 'un embarque activo');
    END IF;

    IF EXISTS (SELECT 1 FROM public.customs_declaration_vehicles WHERE vehicle_id = v_vehicle.id AND removed_at IS NULL) THEN
      v_warnings := array_append(v_warnings, 'una DUI activa');
    END IF;

    IF array_length(v_warnings, 1) > 0 THEN
      RAISE NOTICE 'Papelera etapa 6: el vehículo % (lote %, VIN %) se adopta con actividad real — %. Confirmado implícito, igual que trash_vehicles con la advertencia aceptada: no se aborta ni se corta nada.',
        v_vehicle.id, v_vehicle.lot, v_vehicle.vin, array_to_string(v_warnings, '; ');
    END IF;

    -- VÍNCULO GARANTIZADO (§2.4): `delete_vehicle` viejo sí exigía
    -- desvincular el lead antes de borrar, así que uno vivo acá es una
    -- sorpresa real (no un caso esperado del legado) y se revisa a mano.
    IF EXISTS (SELECT 1 FROM public.vehicle_leads WHERE vehicle_id = v_vehicle.id AND is_active) THEN
      RAISE EXCEPTION 'Papelera etapa 6: el vehículo % (lote %) todavía tiene un vínculo activo con un lead. No se adopta en silencio — revisar a mano.',
        v_vehicle.id, v_vehicle.lot;
    END IF;

    -- VÍNCULO NO GARANTIZADO (§2.4): `delete_vehicle` viejo nunca tocaba
    -- `opportunities`, así que uno vivo acá es un caso normal del legado. Se
    -- corta y se anota en `trash_batches.links` con el MISMO mecanismo que
    -- `trash_vehicles` (armado acá, antes del INSERT, para que quede en la
    -- misma fila) — no un UPDATE suelto: si no, un lote `legacy` restaurado
    -- se comportaría distinto de uno hecho por la RPC.
    v_opp_links := '[]'::jsonb;
    FOR v_opp_id IN
      SELECT id FROM public.opportunities WHERE vehicle_id = v_vehicle.id AND deleted_at IS NULL
    LOOP
      v_opp_links := v_opp_links || jsonb_build_array(jsonb_build_object(
        'kind', 'opportunities', 'origin', 'usa', 'root_id', v_vehicle.id, 'opportunity_id', v_opp_id));
    END LOOP;

    v_purge_after := greatest(v_vehicle.deleted_at, now()) + interval '30 days';

    INSERT INTO public.trash_batches (kind, created_by, created_at, purge_after, status, summary, links)
    VALUES (
      'legacy', v_vehicle.deleted_by, v_vehicle.deleted_at, v_purge_after, 'trashed',
      jsonb_build_object('roots', jsonb_build_array(jsonb_build_object(
        'origin', 'usa', 'id', v_vehicle.id, 'label', v_vehicle.name,
        'identity', coalesce(v_vehicle.platform::text, '') || ' · ' || v_vehicle.lot,
        'quotes_count', coalesce(array_length(v_travel_ids, 1), 0)))),
      v_opp_links)
    RETURNING id INTO v_batch_id;

    UPDATE public.vehicles SET trash_batch_id = v_batch_id WHERE id = v_vehicle.id;

    UPDATE public.opportunities SET vehicle_id = NULL
     WHERE vehicle_id = v_vehicle.id AND deleted_at IS NULL;

    UPDATE public.quotes
       SET deleted_at = v_vehicle.deleted_at, deleted_by = v_vehicle.deleted_by, trash_batch_id = v_batch_id
     WHERE id = ANY(v_travel_ids);

    v_adopted := v_adopted + 1;
    v_quotes_adopted := v_quotes_adopted + coalesce(array_length(v_travel_ids, 1), 0);
    v_opportunities_unlinked := v_opportunities_unlinked + coalesce(jsonb_array_length(v_opp_links), 0);
  END LOOP;

  RAISE NOTICE 'Papelera etapa 6: % vehículo(s) USA adoptado(s) del legado, % cotización(es) sumada(s) por la regla de ancla, % oportunidad(es) desvinculada(s).',
    v_adopted, v_quotes_adopted, v_opportunities_unlinked;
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
