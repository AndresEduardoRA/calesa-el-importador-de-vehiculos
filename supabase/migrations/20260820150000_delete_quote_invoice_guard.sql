-- =============================================================================
-- 20260820150000 — `delete_quote`: cualquier comprobante bloquea el borrado
-- -----------------------------------------------------------------------------
-- QUÉ ESTABA MAL
--
-- El guard que introdujo 20260820130200 sólo miraba comprobantes VIGENTES:
--
--   WHERE quote_id = p_quote_id AND voided_at IS NULL
--
-- La intención era razonable —«una factura anulada ya no representa nada y no
-- tiene por qué inmovilizar la cotización para siempre»— pero choca con el FK:
-- `quote_invoices_quote_id_fkey` es ON DELETE RESTRICT y **no distingue**
-- anulados. Con todos los comprobantes anulados, el guard dejaba pasar y el
-- DELETE reventaba con el error crudo de Postgres:
--
--   ERROR: update or delete on table "quotes" violates foreign key constraint
--          "quote_invoices_quote_id_fkey" on table "quote_invoices"
--
-- Justo lo que el guard existía para evitar, y sólo en la mitad de los casos.
--
-- POR QUÉ SE ARREGLA EL GUARD Y NO EL FK
--
-- Porque RESTRICT es la semántica correcta. Un comprobante anulado sigue siendo
-- un documento con NÚMERO ENTREGADO al cliente: la anulación lo invalida, no lo
-- hace desaparecer (por eso la tabla ni siquiera tiene policy de DELETE). Si la
-- cotización que lo originó pudiera borrarse, quedaría un comprobante apuntando
-- a una venta inexistente. Aflojar el FK a SET NULL o CASCADE sería peor.
--
-- Cambia también el mensaje: «anulá la factura primero» ya no es un consejo
-- útil, porque anular no destraba nada.
-- =============================================================================

CREATE OR REPLACE FUNCTION public.delete_quote(p_quote_id uuid)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $$
DECLARE
  v_uid   uuid := auth.uid();
  v_role  text;
  v_owner uuid;
BEGIN
  PERFORM public.assert_authenticated();
  PERFORM public.assert_not_blocked();

  SELECT created_by INTO v_owner FROM quotes WHERE id = p_quote_id;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'cotización no encontrada';
  END IF;

  SELECT role INTO v_role FROM profiles WHERE id = v_uid;

  IF v_uid <> v_owner AND v_role NOT IN ('owner', 'admin') THEN
    RAISE EXCEPTION 'sin permiso para eliminar esta cotización';
  END IF;

  -- SIN filtrar por `voided_at`, a propósito: el FK es ON DELETE RESTRICT sobre
  -- TODAS las filas. Filtrar por vigentes dejaría pasar el caso «todos anulados»
  -- y el usuario vería el error de FK en crudo. No lo "arregles" de vuelta.
  IF EXISTS (
    SELECT 1 FROM public.quote_invoices WHERE quote_id = p_quote_id
  ) THEN
    RAISE EXCEPTION
      'No se puede eliminar una cotización con comprobantes emitidos.';
  END IF;

  DELETE FROM quotes WHERE id = p_quote_id;
END;
$$;

ALTER FUNCTION public.delete_quote(uuid) OWNER TO postgres;

COMMENT ON FUNCTION public.delete_quote(uuid) IS
  'Borra una cotización si el llamante es su autor o admin/owner Y no tiene ningún comprobante emitido (vigente o anulado): el FK de quote_invoices es RESTRICT y un comprobante anulado sigue siendo un documento con número entregado.';
