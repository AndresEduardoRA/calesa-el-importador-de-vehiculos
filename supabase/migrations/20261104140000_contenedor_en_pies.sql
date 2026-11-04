-- El contenedor de la Compra dealer USA se muestra en «pies» (20 pies, 40 pies), no en «Tn». Sólo texto que ve una persona;
-- ningún identificador ni cálculo cambia (transport_20, price_40, dealer_container = 20 | 40 siguen igual).
--
-- Qué toca, y nada más de esas filas:
--   · quote_card_template_versions (dealer, en cualquier estado): los dos rótulos del `lookup` del banner,
--     «… CONTENEDOR DE 20 TN» / «… CONTENEDOR DE 40 TN» → «… 20 PIES» / «… 40 PIES». También las archivadas: desde el
--     historial se puede clonar una versión vieja y publicarla, y volvería a decir «TN». El reemplazo es de texto sobre la
--     definición, acotado a esas dos frases, y sin efecto en una segunda pasada.
--   · quote_formula_versions (dealer): el `note` de la versión inicial («20 Tn: …; 40 Tn: …»), que se ve en el historial de
--     versiones de la fórmula. Los `params` y `flags` no llevan texto.
--   · delete_quote(uuid): los dos mensajes «(la de % Tn)» que sale al intentar borrar una pareja dealer. Cuerpo idéntico al
--     de 20261104120000, salvo esas dos palabras; mismo nombre, firma, SECURITY DEFINER y search_path. Los REVOKE se repiten
--     porque la red de anon (test/sql-parity/anon-grants.test.ts) no mira la migración original.
--
-- No se tocan los COMMENT de objetos ni el DETAIL del trigger quotes_check_dealer_pair: son diagnóstico, no los ve nadie en la
-- interfaz.
--
-- Despliegue: sin orden. Código viejo contra la base nueva (o al revés): la tarjeta o el mensaje de borrado dicen «Tn» o
-- «pies» hasta que se despliegan los dos.

BEGIN;

UPDATE public.quote_card_template_versions
   SET definition = replace(replace(definition::text,
         'CONTENEDOR DE 20 TN', 'CONTENEDOR DE 20 PIES'),
         'CONTENEDOR DE 40 TN', 'CONTENEDOR DE 40 PIES')::jsonb
 WHERE import_source = 'dealer'
   AND (definition::text LIKE '%CONTENEDOR DE 20 TN%' OR definition::text LIKE '%CONTENEDOR DE 40 TN%');

UPDATE public.quote_formula_versions
   SET note = replace(replace(note, '20 Tn:', '20 pies:'), '40 Tn:', '40 pies:')
 WHERE import_source = 'dealer'
   AND (note LIKE '%20 Tn:%' OR note LIKE '%40 Tn:%');

CREATE OR REPLACE FUNCTION public.delete_quote(p_quote_id uuid) RETURNS void
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
DECLARE
  v_uid     uuid := auth.uid();
  v_role    text;
  v_owner   uuid;
  v_trashed timestamptz;
  v_pair    uuid;
  v_stop    smallint;
BEGIN
  PERFORM public.assert_authenticated();
  PERFORM public.assert_not_blocked();

  SELECT created_by, deleted_at, dealer_pair_id INTO v_owner, v_trashed, v_pair FROM quotes WHERE id = p_quote_id;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'cotización no encontrada';
  END IF;

  SELECT role INTO v_role FROM profiles WHERE id = v_uid;

  IF v_uid <> v_owner AND v_role NOT IN ('owner', 'admin') THEN
    RAISE EXCEPTION 'sin permiso para eliminar esta cotización';
  END IF;

  IF v_trashed IS NOT NULL THEN
    RAISE EXCEPTION
      'Esta cotización está en la papelera con su vehículo: se restaura o se purga con ese lote, no se elimina suelta.';
  END IF;

  -- La pareja 20/40 de una compra dealer (docs/dealer-pareja.md §8): se borran las DOS, nunca una sola (el trigger diferido
  -- lo impediría en el commit). Se bloquean en orden de id, como update_dealer_quote_pair, y los chequeos de abajo se
  -- hacen sobre las dos nombrando el contenedor que frena. El autor y el estado son compartidos: alcanza con mirar una fila.
  IF v_pair IS NOT NULL THEN
    PERFORM 1 FROM quotes WHERE dealer_pair_id = v_pair ORDER BY id FOR UPDATE;

    SELECT q.dealer_container INTO v_stop
      FROM quotes q
     WHERE q.dealer_pair_id = v_pair
       AND EXISTS (SELECT 1 FROM public.quote_invoices i WHERE i.quote_id = q.id)
     ORDER BY q.dealer_container
     LIMIT 1;
    IF FOUND THEN
      RAISE EXCEPTION
        'No se puede eliminar una cotización con comprobantes emitidos (la de % pies).', v_stop;
    END IF;

    SELECT q.dealer_container INTO v_stop
      FROM quotes q
     WHERE q.dealer_pair_id = v_pair
       AND EXISTS (
         SELECT 1 FROM public.chat_messages m
          WHERE m.quote_id = q.id AND m.deleted_at IS NULL
       )
     ORDER BY q.dealer_container
     LIMIT 1;
    IF FOUND THEN
      RAISE EXCEPTION
        'No se puede eliminar una cotización referenciada en un chat (la de % pies).', v_stop;
    END IF;

    DELETE FROM quotes WHERE dealer_pair_id = v_pair;
    RETURN;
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

  -- Mismo razonamiento que el guard de arriba, para chat_messages.quote_id
  -- (20260905040000): sin este chequeo, el FK RESTRICT abortaría el DELETE
  -- con un error crudo de Postgres en vez de un mensaje legible.
  IF EXISTS (
    SELECT 1 FROM public.chat_messages
    WHERE quote_id = p_quote_id AND deleted_at IS NULL
  ) THEN
    RAISE EXCEPTION
      'No se puede eliminar una cotización referenciada en un chat.';
  END IF;

  DELETE FROM quotes WHERE id = p_quote_id;
END;
$$;

COMMENT ON FUNCTION public.delete_quote(uuid) IS
  'Borra una cotización si el llamante es su autor o admin/owner Y no tiene ningún comprobante emitido (vigente o anulado) NI está referenciada en un chat vivo: ambos FK (quote_invoices, chat_messages.quote_id) son RESTRICT. Sobre una dealer emparejada (dealer_pair_id) borra las DOS (20 y 40 pies) y los chequeos miran las dos.';

REVOKE ALL ON FUNCTION public.delete_quote(uuid) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.delete_quote(uuid) FROM anon;

COMMIT;
