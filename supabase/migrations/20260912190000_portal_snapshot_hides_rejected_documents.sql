-- =============================================================================
-- 20260912190000 — `web.portal_snapshot` no muestra documentos `rejected`
-- -----------------------------------------------------------------------------
-- Un documento rechazado es control de calidad INTERNO: el propio seed pone
-- como `notes` «Rechazado: el escaneo está cortado, falta el pie del
-- documento», que nunca sale en `documentos` (esa columna no se selecciona,
-- ver `05_logistica_ops.sql`/`docs/web-publica.md`). Pero hasta ahora
-- `is_client_visible` alcanzaba solo: un documento marcado visible y
-- `status = 'rejected'` igual aparecía en el portal con `estado: "rejected"`
-- y sin ningún motivo — el cliente no puede actuar sobre eso, y lo único que
-- genera es un llamado preguntando si hay un problema con su documento.
-- Cuando el reemplazo se sube y se aprueba, el documento vuelve a aparecer
-- solo.
--
-- QUÉ CAMBIA: la subquery de `documentos` agrega `and d.status <> 'rejected'`
-- a su `where` (junto a `d.deleted_at is null and d.is_client_visible`, que
-- ya estaban).
--
-- QUÉ NO CAMBIA: el resto del cuerpo es idéntico al de
-- `20260912160000_portal_snapshot_trims_embarque_aduana.sql` (`cliente`,
-- `asesor`, `fase` con su filtro `client_label is not null`, `linea_tiempo`
-- con el mismo filtro, `embarque`/`aduana` ya recortados, `notas`, `pagos`).
-- No hace falta repetir `REVOKE`/`GRANT`: `CREATE OR REPLACE FUNCTION` no
-- resetea los grants ya otorgados a `service_role`.
-- =============================================================================

BEGIN;

CREATE OR REPLACE FUNCTION "web"."portal_snapshot"("p_lead_id" "uuid") RETURNS "jsonb"
    LANGUAGE "sql" STABLE SECURITY DEFINER
    SET "search_path" TO 'public'
    AS $$
  with mis_vehiculos as (
    select distinct v.id
      from public.vehicles v
     where v.deleted_at is null
       and (v.current_lead_id = p_lead_id
            or exists (select 1 from public.vehicle_leads vl
                        where vl.vehicle_id = v.id and vl.lead_id = p_lead_id
                          and vl.is_active and vl.unlinked_at is null))
  )
  select jsonb_build_object(
    'cliente', (
      select jsonb_build_object('nombre', l.full_name, 'ciudad', l.city, 'desde', l.created_at)
        from public.leads l where l.id = p_lead_id and l.deleted_at is null
    ),
    'asesor', (
      select jsonb_build_object(
               'nombre', p.full_name, 'avatar', p.avatar_url, 'cargo', p.public_title,
               'whatsapp', p.public_whatsapp, 'handle', p.handle)
        from public.lead_advisors la
        join public.profiles p on p.id = la.advisor_id
       where la.lead_id = p_lead_id and la.revoked_at is null
       order by (la.access_type = 'owner') desc, la.acquired_at
       limit 1
    ),
    'vehiculos', coalesce((
      select jsonb_agg(x order by x->>'titulo')
        from (
          select jsonb_build_object(
            'id',           v.id,
            'titulo',       v.name,
            'anio',         v.year,
            'lote',         v.lot,
            'color',        v.color,
            'vin_parcial',  case when v.vin is null or length(v.vin) < 8 then null
                                 else left(v.vin, 3) || '·····' || right(v.vin, 4) end,
            'imagenes',     array_remove(array[v.image_url, v.image_url_2, v.image_url_3, v.image_url_4, v.image_url_5], null),
            'ubicacion',    v.location,

            -- Fase actual, con el nombre que el cliente entiende. Sin
            -- client_label cargado no hay fila: nunca cae al nombre interno.
            'fase', (
              select jsonb_build_object(
                       'nombre',      s.client_label,
                       'descripcion', s.client_description,
                       'color',       s.color,
                       'orden',       s.sort_order,
                       'final',       s.is_final)
                from public.vehicle_states s
               where s.id = v.current_state_id and s.is_client_visible and s.client_label is not null
            ),

            -- Línea de tiempo: solo las fases visibles Y con etiqueta cargada.
            'linea_tiempo', coalesce((
              select jsonb_agg(jsonb_build_object(
                       'fase',        s2.client_label,
                       'descripcion', s2.client_description,
                       'color',       s2.color,
                       'fecha',       h.changed_at) order by h.changed_at)
                from public.vehicle_state_history h
                join public.vehicle_states s2 on s2.id = h.to_state_id
               where h.vehicle_id = v.id and s2.is_client_visible and s2.client_label is not null
            ), '[]'::jsonb),

            -- Embarque vigente. Sin referencia ni puertos: son datos de
            -- proveedor/logística, no del vehículo del cliente.
            'embarque', (
              select jsonb_build_object(
                       'estado', sh.status,
                       'zarpe', sh.departure_at, 'eta', sh.eta, 'arribo', sh.arrived_at)
                from public.shipment_vehicles sv
                join public.shipments sh on sh.id = sv.shipment_id
               where sv.vehicle_id = v.id and sv.removed_at is null
               order by sh.created_at desc limit 1
            ),

            -- Aduana. Sin notas internas, despachante, canal de aforo ni
            -- almacén: eso es del CRM/logística, no del cliente.
            'aduana', (
              select jsonb_build_object(
                       'dui', cd.dui_number,
                       'aceptada', cd.accepted_at, 'vence_impuesto', cd.tax_due_date)
                from public.customs_declaration_vehicles cdv
                join public.customs_declarations cd on cd.id = cdv.declaration_id
               where cdv.vehicle_id = v.id and cdv.removed_at is null
               order by cd.created_at desc limit 1
            ),

            -- Documentos: nombre, tipo y fecha. NUNCA url ni storage_path —
            -- los buckets son privados y el archivo se sirve firmado, recién
            -- después de verificar la cookie del cliente en el servidor.
            -- Tampoco un 'rejected': es control de calidad interno, el
            -- cliente no puede hacer nada con eso y solo genera un llamado.
            'documentos', coalesce((
              select jsonb_agg(jsonb_build_object(
                       'id', d.id, 'tipo', dt.name, 'nombre', d.filename,
                       'estado', d.status, 'emitido', d.issued_at, 'recibido', d.received_at)
                     order by dt.sort_order, d.created_at)
                from public.vehicle_documents d
                join public.document_types dt on dt.id = d.document_type_id
               where d.vehicle_id = v.id and d.deleted_at is null and d.is_client_visible
                 and d.status <> 'rejected'
            ), '[]'::jsonb),

            -- Novedades marcadas para el cliente
            'notas', coalesce((
              select jsonb_agg(jsonb_build_object(
                       'resumen', f.summary, 'detalle', f.detail, 'fecha', f.happened_at)
                     order by f.happened_at desc)
                from public.vehicle_follow_ups f
               where f.vehicle_id = v.id and f.deleted_at is null and f.is_client_visible
            ), '[]'::jsonb),

            -- Pagos confirmados. La nota interna del pago no sale.
            'pagos', coalesce((
              select jsonb_agg(jsonb_build_object(
                       'concepto', pg.concept, 'usd', pg.amount_usd, 'bob', pg.amount_bob,
                       'fecha', pg.payment_date, 'medio', pg.payment_method,
                       'referencia', pg.reference)
                     order by pg.payment_date)
                from public.vehicle_payments pg
               where pg.vehicle_id = v.id and pg.lead_id = p_lead_id
                 and pg.deleted_at is null and pg.is_confirmed
            ), '[]'::jsonb)
          ) as x
          from public.vehicles v
          join mis_vehiculos mv on mv.id = v.id
        ) t
    ), '[]'::jsonb),
    'generado_en', now()
  );
$$;

COMMENT ON FUNCTION "web"."portal_snapshot"("p_lead_id" "uuid") IS 'Todo el expediente del cliente en un jsonb, ya filtrado por los flags is_client_visible, por client_label cargado y sin documentos rechazados. NO se otorga a anon: recibe el lead_id por parámetro, así que quien pueda llamarla con un uuid ajeno lee el expediente ajeno. La ata a una persona la cookie firmada que verifica el servidor de Next antes de llamarla.';

COMMIT;
