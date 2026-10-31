-- «Sacar de la papelera y reintentar» en el cotizador USA (P4, docs/DECISIONES.md 2026-10-31).
--
-- Al pegar el lote o la URL de un vehículo que está en la papelera, los lookups del cotizador no lo
-- veían (la RESTRICTIVE "vehicles: fuera de la papelera" lo esconde a todos los roles, al dueño
-- también), el panel decía «No está en la base todavía» y el alta creaba un duplicado; desde ahí el
-- de la papelera ya no se podía restaurar (docs/papelera-vehiculos.md §8.1). Medido con 50.000
-- vehículos y 2.500 en la papelera (scripts/medicion-papelera-lookup.sql): los lookups de hoy
-- encontraban 0 de 200.
--
-- Qué deja esta migración:
--   1. Dos índices parciales sobre las filas de la papelera (pocas): por clave de origen y por
--      (lote, plataforma). Sin ellos, buscar entre los de la papelera por clave es un Seq Scan.
--   2. public.vehicle_trash_lookup(p_source_key, p_platform, p_lot): ¿hay un vehículo en la
--      papelera con ese listado o ese lote? SECURITY DEFINER porque la RLS los esconde a todos y la
--      app no lee `vehicles` con el cliente de servicio (CLAUDE.md, «capa de datos»). Sólo lectura.
--      Devuelve 0 o 1 fila. A quien puede restaurarlo (la misma puerta que trash_restore: no
--      bloqueado y admin/owner o creador del lote) le da el lote y la ficha mínima; a cualquier
--      otro, sólo que existe (can_restore = false y todo lo demás NULL).
--   3. trash_restore_preview(p_batch_id) se redefine: (a) una raíz USA cuyo listado (source_key) ya
--      tiene un vivo es bloqueante, igual que (plataforma, lote) — la nota de 20261030150000 pedía
--      esto para «cuando el índice pase a único»; restaurarla dejaría el listado repetido; (b) cada
--      raíz USA trae `lot` y `returns` (cotizaciones que vuelven con ella, las suyas que quedaron
--      en otro lote, documentos, pagos y si vuelve a verse en la web), para que el modal diga qué
--      vuelve sin texto fijo. trash_restore lo hereda: salta las raíces bloqueantes.
--
-- No toca ninguna policy (tampoco "vehicles: editar") ni trash_restore.
--
-- Despliegue: la migración ANTES que el código. Código nuevo contra esquema viejo: la RPC no
-- existe, el cotizador dice «No se pudo comprobar si el lote ya está en la base» en cada lote que no
-- está vivo (sin «Importar datos») hasta aplicarla. Código viejo contra esquema nuevo: no usa la
-- RPC; la vista previa trae dos claves más que nadie lee, y la papelera ya no restaura un vehículo
-- con un gemelo vivo del mismo listado (el resto del lote sí).
--
-- Rollback: DROP FUNCTION public.vehicle_trash_lookup(text, public.auction_platform, text);
-- DROP INDEX idx_vehicles_trashed_source_key, idx_vehicles_trashed_lot; y volver a crear
-- trash_restore_preview con el cuerpo de 20261007120000_esquema.sql.

BEGIN;

-- ── 1. Índices de la papelera ───────────────────────────────────────────────────────────────
CREATE INDEX IF NOT EXISTS idx_vehicles_trashed_source_key
  ON public.vehicles USING btree (source_key)
  WHERE (deleted_at IS NOT NULL AND source_key IS NOT NULL);
COMMENT ON INDEX public.idx_vehicles_trashed_source_key IS 'Sostiene vehicle_trash_lookup: ¿este listado está en la papelera? Igualdad sobre source_key entre las filas en la papelera (el gemelo de idx_vehicles_source_key, que es de los vivos).';

CREATE INDEX IF NOT EXISTS idx_vehicles_trashed_lot
  ON public.vehicles USING btree (lot, platform)
  WHERE (deleted_at IS NOT NULL);
COMMENT ON INDEX public.idx_vehicles_trashed_lot IS 'Sostiene vehicle_trash_lookup por lote: lot = L con platform = P, con platform IS NULL, o sin plataforma conocida. `lot` primero para que sirva a las tres.';

ANALYZE public.vehicles (source_key, lot);

-- ── 2. ¿Está en la papelera? ────────────────────────────────────────────────────────────────
-- Los tres parámetros son opcionales (DEFAULT NULL): el cotizador manda la clave sólo si pegó una
-- URL reconocible, y el lote sólo si el número ES un lote (en IAAI la URL trae el itemID).
CREATE OR REPLACE FUNCTION public.vehicle_trash_lookup(
  p_source_key text DEFAULT NULL,
  p_platform public.auction_platform DEFAULT NULL,
  p_lot text DEFAULT NULL
)
  RETURNS TABLE (
    match_count integer,
    can_restore boolean,
    batch_id uuid,
    vehicle_id uuid,
    name text,
    lot text,
    image_url text
  )
  LANGUAGE plpgsql STABLE SECURITY DEFINER
  SET search_path TO 'public'
  AS $$
declare
  v_uid uuid := auth.uid();
  v_role public.user_role;
  v_blocked boolean;
  v_key text := nullif(btrim(p_source_key), '');
  v_lot text := nullif(btrim(p_lot), '');
  r record;
begin
  perform public.assert_authenticated();
  if v_key is null and v_lot is null then
    return;
  end if;

  -- Sin assert_not_blocked(): un bloqueado recibe «está en la papelera» sin poder restaurar, no un
  -- error que el panel mostraría como «no se pudo comprobar».
  select p.role, p.is_blocked into v_role, v_blocked from public.profiles p where p.id = v_uid;

  -- Las mismas formas que los lookups vivos (vehiculos/actions/vehicle-crud.ts), cada una con su
  -- índice parcial: por clave de origen; por lote con la plataforma conocida (más la fila sin
  -- plataforma, que el índice único no protege); por lote suelto si la plataforma no se conoce.
  with candidates as (
    select v.id from public.vehicles v
     where v_key is not null and v.source_key = v_key and v.deleted_at is not null
    union
    select v.id from public.vehicles v
     where v_lot is not null and p_platform is not null
       and v.lot = v_lot and v.platform = p_platform and v.deleted_at is not null
    union
    select v.id from public.vehicles v
     where v_lot is not null and p_platform is not null
       and v.lot = v_lot and v.platform is null and v.deleted_at is not null
    union
    select v.id from public.vehicles v
     where v_lot is not null and p_platform is null
       and v.lot = v_lot and v.deleted_at is not null
  ),
  ranked as (
    select v.id, v.trash_batch_id, v.name, v.lot, v.image_url, v.created_at,
           -- La puerta de trash_restore: no bloqueado y (admin/owner o creador del lote).
           (not coalesce(v_blocked, true)
             and (v_role in ('admin', 'owner') or b.created_by = v_uid)) as restorable
      from candidates c
      join public.vehicles v on v.id = c.id
      join public.trash_batches b on b.id = v.trash_batch_id
  )
  select count(*) over () as n, ranked.*
    into r
    from ranked
   -- Determinista y estable: uno que se pueda restaurar primero, después el más antiguo.
   order by restorable desc, created_at, id
   limit 1;

  if not found then
    return;
  end if;

  if not r.restorable then
    -- Sólo que existe: ni el lote, ni el vehículo, ni cuántos son.
    return query select null::integer, false, null::uuid, null::uuid, null::text, null::text, null::text;
    return;
  end if;

  return query select r.n::integer, true, r.trash_batch_id, r.id, r.name, r.lot, r.image_url;
end;
$$;

ALTER FUNCTION public.vehicle_trash_lookup(text, public.auction_platform, text) OWNER TO postgres;

COMMENT ON FUNCTION public.vehicle_trash_lookup(text, public.auction_platform, text) IS '¿El listado (source_key) o el lote pegado en el cotizador USA corresponde a un vehículo en la papelera? (P4, docs/DECISIONES.md 2026-10-31). Sólo lectura. SECURITY DEFINER porque la RESTRICTIVE de la papelera esconde esas filas a todos los roles. 0 filas = no hay; 1 fila: con can_restore (la puerta de trash_restore: no bloqueado y admin/owner o creador del lote) trae lote, vehículo, nombre, lote e imagen y cuántos coinciden; sin can_restore, todo NULL (sólo «existe»). Varios candidatos: el restaurable primero y después el más antiguo. Índices: idx_vehicles_trashed_source_key, idx_vehicles_trashed_lot.';

REVOKE ALL ON FUNCTION public.vehicle_trash_lookup(text, public.auction_platform, text) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.vehicle_trash_lookup(text, public.auction_platform, text) FROM anon;
GRANT ALL ON FUNCTION public.vehicle_trash_lookup(text, public.auction_platform, text) TO authenticated;
GRANT ALL ON FUNCTION public.vehicle_trash_lookup(text, public.auction_platform, text) TO service_role;

-- ── 3. La vista previa de restaurar: listado repetido y qué vuelve ──────────────────────────
CREATE OR REPLACE FUNCTION public.trash_restore_preview(p_batch_id uuid) RETURNS jsonb
    LANGUAGE plpgsql STABLE SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
declare
  v_batch public.trash_batches;
  v_role public.user_role;
  v_roots jsonb := '[]'::jsonb;
  v_links_out jsonb := '[]'::jsonb;
  v_quotes_elsewhere jsonb;
  v_link jsonb;
  v_show_usa boolean;
  r record;
begin
  perform public.assert_authenticated();
  perform public.assert_not_blocked();
  v_role := public.get_my_role();

  select * into v_batch from public.trash_batches where id = p_batch_id;
  if not found then
    raise exception 'Lote no encontrado';
  end if;
  if v_role not in ('admin', 'owner') and v_batch.created_by is distinct from auth.uid() then
    raise exception 'No podés ver este lote';
  end if;

  select ws.show_usa into v_show_usa from public.web_settings ws where ws.id = 1;

  for r in select v.id, 'usa'::text as origin, v.platform, v.lot, v.vin, v.name as label,
                  v.source_key, v.is_public, v.current_state_id
             from public.vehicles v where v.trash_batch_id = p_batch_id
  loop
    v_roots := v_roots || jsonb_build_array(jsonb_build_object(
      'origin', r.origin, 'id', r.id, 'label', r.label, 'lot', r.lot,
      'conflict', case
        when exists (
          select 1 from public.vehicles v2
           where v2.id <> r.id and v2.deleted_at is null and v2.platform = r.platform and v2.lot = r.lot
        ) then jsonb_build_object('blocking', true, 'reason', 'Ya hay otro vehículo vivo con esa plataforma y lote. Este no se puede restaurar; el resto del lote sí.')
        -- El mismo listado (mismo enlace de la subasta) ya tiene un vivo: restaurarlo lo dejaría
        -- repetido. idx_vehicles_source_key no es único (20261030150000), así que la base no lo
        -- frenaría: lo frena esto.
        when r.source_key is not null and exists (
          select 1 from public.vehicles v2
           where v2.id <> r.id and v2.deleted_at is null and v2.source_key = r.source_key
        ) then jsonb_build_object('blocking', true, 'reason', 'Ya hay otro vehículo vivo del mismo listado (el mismo enlace de la subasta). Este no se puede restaurar; el resto del lote sí.')
        else null end,
      'advisory', case when exists (
          select 1 from public.vehicles v2 where v2.id <> r.id and v2.deleted_at is null and v2.vin is not null and v2.vin = r.vin
        ) then 'Hay otro vehículo vivo con el mismo VIN.' else null end,
      -- Lo que vuelve con esta raíz. Las cotizaciones son las que este lote marcó ancladas a ella
      -- (las que trash_restore desmarca); los hijos viajan por el padre (§2.2) y se cuentan
      -- vivos por su borrado suave propio. `web` es el WHERE de web.vehiculos_usa sin el
      -- deleted_at: si cambia la vista, cambia esto (lo ata la sonda de gen:sql-snapshot).
      'returns', jsonb_build_object(
        'quotes', (select count(*) from public.quotes q
                    where q.trash_batch_id = p_batch_id and q.import_source = 'usa' and q.vehicle_id = r.id),
        'quotes_elsewhere', (select count(*) from public.quotes q
                              where q.trash_batch_id is not null and q.trash_batch_id <> p_batch_id
                                and q.vehicle_id = r.id),
        'documents', (select count(*) from public.vehicle_documents d
                       where d.vehicle_id = r.id and d.deleted_at is null),
        'payments', (select count(*) from public.vehicle_payments p
                      where p.vehicle_id = r.id and p.deleted_at is null),
        'web', coalesce(r.is_public, false)
               and coalesce(v_show_usa, false)
               and exists (select 1 from public.vehicle_states s
                            where s.id = r.current_state_id and s.is_public_listing and s.is_active))));
  end loop;

  for r in select c.id, 'china'::text as origin, c.description as label
             from public.catalog_vehicles c where c.trash_batch_id = p_batch_id
  loop
    v_roots := v_roots || jsonb_build_array(jsonb_build_object(
      'origin', r.origin, 'id', r.id, 'label', r.label, 'conflict', null,
      'advisory', case when exists (
          select 1 from public.catalog_vehicles c2 where c2.id <> r.id and c2.deleted_at is null and c2.description = r.label
        ) then 'Hay otro modelo vivo con la misma descripción.' else null end,
      'returns', null));
  end loop;

  for r in select o.id, 'oficina'::text as origin, o.title as label, o.plate, o.vin
             from public.office_vehicles o where o.trash_batch_id = p_batch_id
  loop
    v_roots := v_roots || jsonb_build_array(jsonb_build_object(
      'origin', r.origin, 'id', r.id, 'label', r.label,
      'conflict', case when exists (
          select 1 from public.office_vehicles o2
           where o2.id <> r.id and o2.deleted_at is null
             and ((r.plate is not null and o2.plate = r.plate) or (r.vin is not null and o2.vin = r.vin))
        ) then jsonb_build_object('blocking', true, 'reason', 'Ya hay otra unidad viva con esa placa o VIN. Esta no se puede restaurar; el resto del lote sí.')
        else null end,
      'advisory', null,
      'returns', null));
  end loop;

  for v_link in select * from jsonb_array_elements(coalesce(v_batch.links, '[]'::jsonb))
  loop
    declare
      v_kind text := v_link->>'kind';
      v_origin text := v_link->>'origin';
      v_root_id uuid := nullif(v_link->>'root_id', '')::uuid;
      v_lead_id uuid := nullif(v_link->>'lead_id', '')::uuid;
      v_opp_id uuid := nullif(v_link->>'opportunity_id', '')::uuid;
      v_will boolean := false;
      v_reason text := null;
    begin
      if v_kind = 'vehicle_leads' then
        if v_lead_id is null or exists (select 1 from public.leads where id = v_lead_id and deleted_at is not null) then
          v_reason := 'El cliente fue borrado; no se puede rehacer el vínculo.';
        elsif exists (select 1 from public.vehicle_leads where vehicle_id = v_root_id and is_active) then
          v_reason := 'El vehículo ya tiene otro cliente vinculado.';
        else
          v_will := true;
        end if;
      elsif v_kind = 'reserved_for_lead_id' then
        if v_lead_id is null or exists (select 1 from public.leads where id = v_lead_id and deleted_at is not null) then
          v_reason := 'El cliente fue borrado; no se puede rehacer la reserva.';
        elsif exists (select 1 from public.office_vehicles where id = v_root_id and (status in ('sold','reserved'))) then
          v_reason := 'La unidad ya se vendió o se reservó a otro.';
        else
          v_will := true;
        end if;
      elsif v_kind = 'opportunities' then
        if not exists (select 1 from public.opportunities where id = v_opp_id and deleted_at is null) then
          v_reason := 'La oportunidad se borró.';
        elsif exists (select 1 from public.opportunities where id = v_opp_id and vehicle_id is not null) then
          v_reason := 'Le asignaron otro vehículo mientras tanto.';
        else
          v_will := true;
        end if;
      end if;

      v_links_out := v_links_out || jsonb_build_array(jsonb_build_object(
        'kind', v_kind, 'origin', v_origin, 'root_id', v_root_id, 'lead_id', v_lead_id,
        'opportunity_id', v_opp_id, 'will_relink', v_will, 'reason', v_reason));
    end;
  end loop;

  select coalesce(jsonb_agg(jsonb_build_object('quote_id', q.id, 'other_batch_id', q.trash_batch_id)), '[]'::jsonb)
    into v_quotes_elsewhere
    from public.quotes q
   where q.trash_batch_id is not null and q.trash_batch_id <> p_batch_id
     and ((q.vehicle_id in (select id from public.vehicles where trash_batch_id = p_batch_id))
          or (q.catalog_vehicle_id in (select id from public.catalog_vehicles where trash_batch_id = p_batch_id))
          or (q.office_vehicle_id in (select id from public.office_vehicles where trash_batch_id = p_batch_id)));

  return jsonb_build_object(
    'batch', jsonb_build_object(
      'id', v_batch.id, 'kind', v_batch.kind, 'status', v_batch.status,
      'created_at', v_batch.created_at, 'purge_after', v_batch.purge_after,
      'note', v_batch.note),
    'roots', v_roots, 'links', v_links_out, 'quotes_elsewhere', v_quotes_elsewhere);
end;
$$;

ALTER FUNCTION public.trash_restore_preview(p_batch_id uuid) OWNER TO postgres;

COMMENT ON FUNCTION public.trash_restore_preview(p_batch_id uuid) IS 'Vista previa de restaurar un lote (docs/papelera-vehiculos.md §8): conflictos de identidad (placa/VIN/lote reusado y, en USA, el mismo listado —source_key— ya vivo desde 20261031120000; bloqueantes por raíz — el resto del lote no se frena), advisories no bloqueantes, qué vínculos con el lead se van a poder rehacer y por qué no si no, qué cotizaciones del vehículo quedaron en OTRO lote (§8.4) y, por raíz USA, `lot` y `returns` {quotes, quotes_elsewhere, documents, payments, web}: lo que vuelve con ella, para que el modal lo diga sin texto fijo.';

REVOKE ALL ON FUNCTION public.trash_restore_preview(p_batch_id uuid) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.trash_restore_preview(uuid) FROM anon;
GRANT ALL ON FUNCTION public.trash_restore_preview(p_batch_id uuid) TO authenticated;
GRANT ALL ON FUNCTION public.trash_restore_preview(p_batch_id uuid) TO service_role;

COMMIT;
