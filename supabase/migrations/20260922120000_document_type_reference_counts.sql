-- =============================================================================
-- 20260922120000 — Conteo histórico seguro para borrar tipos de documento.
-- -----------------------------------------------------------------------------
-- `vehicle_documents: leer` oculta tanto filas con deleted_at como documentos
-- de vehículos en la papelera. Esa RLS es correcta para las pantallas de
-- logística, pero un tipo de documento NO se puede borrar mientras cualquiera
-- de esas filas conserve su FK. Este agregado devuelve sólo el conteo por tipo
-- al administrador del catálogo y permite que la UI anticipe exactamente la
-- misma condición que `delete_document_type` reafirma bajo candado.
-- =============================================================================

CREATE OR REPLACE FUNCTION "public"."get_document_type_reference_counts"()
RETURNS TABLE("document_type_id" "uuid", "reference_count" bigint)
    LANGUAGE "plpgsql" STABLE SECURITY DEFINER
    SET "search_path" TO 'public'
    AS $$
begin
  perform public.assert_authenticated();
  perform public.assert_not_blocked();

  if not public.has_permission('logistics.catalog.write') then
    raise exception 'No tenés permiso para editar el catálogo de documentos.'
      using errcode = '42501';
  end if;

  return query
    select vd.document_type_id, count(*)::bigint
      from public.vehicle_documents vd
     group by vd.document_type_id;
end;
$$;

ALTER FUNCTION "public"."get_document_type_reference_counts"() OWNER TO "postgres";

COMMENT ON FUNCTION "public"."get_document_type_reference_counts"() IS 'Cuenta todas las referencias de vehicle_documents por tipo, incluidas filas con borrado suave y documentos de vehículos en la papelera que RLS oculta. Sólo expone agregados al permiso logistics.catalog.write; delete_document_type vuelve a comprobar la ausencia bajo candado.';

REVOKE ALL ON FUNCTION "public"."get_document_type_reference_counts"() FROM PUBLIC;
REVOKE ALL ON FUNCTION "public"."get_document_type_reference_counts"() FROM "anon";
GRANT ALL ON FUNCTION "public"."get_document_type_reference_counts"() TO "authenticated";
GRANT ALL ON FUNCTION "public"."get_document_type_reference_counts"() TO "service_role";
