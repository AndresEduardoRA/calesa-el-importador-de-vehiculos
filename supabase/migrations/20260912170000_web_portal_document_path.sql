-- =============================================================================
-- 20260912170000 — web.portal_document_path
-- -----------------------------------------------------------------------------
-- El sitio necesita resolver el storage_path de un documento del portal sin
-- hacer joins con la service key. Los buckets `vehicle-files`/`quote-files`
-- son privados: el archivo se sirve con createSignedUrl() desde el servidor
-- de Next, recién después de verificar la cookie del cliente — para eso hace
-- falta una función en `web`, hermana de web.portal_snapshot.
--
-- QUÉ CAMBIA: agrega web.portal_document_path(p_lead_id, p_document_id),
-- SECURITY DEFINER, search_path a public, otorgada SOLO a service_role
-- (mismo patrón que web.portal_login/web.portal_snapshot: REVOKE ALL FROM
-- PUBLIC + GRANT ALL TO service_role — anon/authenticated nunca reciben
-- grant propio, así que ya quedan afuera).
--
-- Devuelve storage_path y el NOMBRE DEL TIPO (document_types.name), nunca
-- filename: es texto libre que eligió quien subió el archivo (puede nombrar
-- proveedores) — mismo motivo por el que 20260912160000 le sacó
-- referencia/origen/destino a `embarque` y canal/almacen a `aduana`. El sitio
-- arma el nombre de la descarga con el tipo, no con filename.
--
-- Las cuatro condiciones (no borrado, is_client_visible, tipo permitido en
-- document_types.is_client_visible_allowed, pertenencia del vehículo al
-- lead) van unidas por AND en una sola query de tabla: si falta cualquiera,
-- cero filas — todas las formas de fallar quedan indistinguibles entre sí,
-- mismo criterio que ya usa portal_login con código/clave incorrectos (si
-- "no existe" se pudiera distinguir de "no es tuyo", el id de documento sería
-- un oráculo). Por eso la función es RETURNS TABLE y no jsonb escalar: un
-- escalar siempre devuelve una fila (con null adentro), y acá hace falta
-- poder devolver CERO filas.
--
-- DUPLICACIÓN A PROPÓSITO: la pertenencia del vehículo al lead (current_lead_id
-- o una fila activa de vehicle_leads) es copia textual de la CTE
-- "mis_vehiculos" de web.portal_snapshot
-- (20260912160000_portal_snapshot_trims_embarque_aduana.sql). No se extrajo a
-- una función compartida: son 3 líneas, y unificarlas obligaría a tocar de
-- nuevo portal_snapshot (ya verificado a mano dos veces) solo para no
-- repetir una condición chica. SI ESTA REGLA CAMBIA, HAY QUE CAMBIAR LAS DOS
-- FUNCIONES JUNTAS. Ver docs/DECISIONES.md (2026-09-12).
-- =============================================================================

BEGIN;

CREATE OR REPLACE FUNCTION "web"."portal_document_path"("p_lead_id" "uuid", "p_document_id" "uuid") RETURNS TABLE("storage_path" "text", "tipo" "text")
    LANGUAGE "sql" STABLE SECURITY DEFINER
    SET "search_path" TO 'public'
    AS $$
  select d.storage_path, dt.name as tipo
    from public.vehicle_documents d
    join public.document_types dt on dt.id = d.document_type_id
    join public.vehicles v on v.id = d.vehicle_id
   where d.id = p_document_id
     and d.deleted_at is null
     and d.is_client_visible
     and dt.is_client_visible_allowed
     -- Pertenencia del vehículo al lead: copia textual de "mis_vehiculos" en
     -- web.portal_snapshot. Cambiar acá implica cambiar también esa función.
     and v.deleted_at is null
     and (v.current_lead_id = p_lead_id
          or exists (select 1 from public.vehicle_leads vl
                      where vl.vehicle_id = v.id and vl.lead_id = p_lead_id
                        and vl.is_active and vl.unlinked_at is null));
$$;

COMMENT ON FUNCTION "web"."portal_document_path"("p_lead_id" "uuid", "p_document_id" "uuid") IS 'Resuelve storage_path y tipo de un documento del portal del cliente. Nunca filename (texto libre de quien subió el archivo, puede nombrar proveedores). Cero filas si falta cualquiera de: no borrado, is_client_visible, document_types.is_client_visible_allowed, o el vehículo no pertenece al lead — las cuatro indistinguibles entre sí, para que el id no sea oráculo. NO se otorga a anon: recibe lead_id por parámetro, igual que portal_snapshot.';

REVOKE ALL ON FUNCTION "web"."portal_document_path"("p_lead_id" "uuid", "p_document_id" "uuid") FROM PUBLIC;
GRANT ALL ON FUNCTION "web"."portal_document_path"("p_lead_id" "uuid", "p_document_id" "uuid") TO "service_role";

COMMIT;
