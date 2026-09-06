-- ═══════════════════════════════════════════════════════════════════════════
-- Referenciar un vehículo, un lead o una cotización desde un mensaje de chat.
-- Misma FORMA que event_id/task_id (20260904010000): columna FK dedicada por
-- kind, CHECK estructural, gate (A) al escribir en "chat_messages: insertar".
--
-- DIFERENCIA DELIBERADA con event/task: ACÁ NO HAY (C). El incidente de
-- 20260904070000 cerró event/task con dos mitades -- (A) al escribir y (C) al
-- leer, esta última agregando una rama derivada de "soy miembro del chat" a
-- "events: leer"/"tasks: leer". Para vehicle/lead/quote esa rama (C) NO SE
-- CONSTRUYE: el alcance de lectura de esos tres dominios es exclusivamente el
-- suyo. Ni "leads: leer" ni "vehicles: leer todos autenticado" ni
-- "quotes: leer" se tocan en esta migración -- cero líneas. Ser miembro de
-- una conversación no da acceso a nada que esa RLS ya no diera.
-- Consecuencia: la ficha de chat es un puntero puro. Cuando alguien mira el
-- chat, la hidratación de la ficha corre como una SELECT normal bajo SU
-- PROPIA sesión (RLS de leads/vehicles/quotes de siempre) -- si no le
-- alcanza, la fila no vuelve y la tarjeta queda inerte, igual que ya le pasa
-- hoy a una ficha de evento/tarea sin resolver. Nada de esto necesita un
-- helper SECURITY DEFINER nuevo para LEER -- solo para el gate de ESCRIBIR.
--
-- Por qué igual hace falta (A): la FK no pasa por RLS. Sin el gate, cualquier
-- miembro de un chat propio podría plantar una ficha con el lead_id de
-- CUALQUIER lead del sistema -- no le daría acceso a leerlo (no hay (C)), pero
-- sí filtraría el simple HECHO de que ese lead existe y su id, a cualquier
-- otro miembro de esa conversación (la tarjeta "sin acceso" ya revela que
-- *algo* con ese id existe). (A) evita ese bootstrap: solo podés apuntar a lo
-- que ya podés ver por tus propias reglas.
--
-- ALCANCE DE "VEHÍCULO" EN ESTA ENTREGA: solo public.vehicles (USA).
-- catalog_vehicles/office_vehicles (China/Oficina, feature catalogo) quedan
-- afuera -- no tienen combobox ni quick-drawer ni ruta de ficha equivalentes
-- todavía. Ver README de chat.
-- ═══════════════════════════════════════════════════════════════════════════


-- ───────────────────────────────────────────────────────────────────────────
-- 1. Columnas nuevas + CHECK extendido.
--
--    Mismas reglas que event_id/task_id: FK RESTRICT (nunca CASCADE/SET
--    NULL -- las tres tablas referenciadas son de borrado suave o sin borrado,
--    un hard-delete real debe fallar fuerte, no reescribir la conversación en
--    silencio), sin UNIQUE (referenciar el mismo registro en varios mensajes o
--    varios chats es válido, igual que event_id -- a diferencia de task_id,
--    acá no hay ningún invariante de "ficha de origen").
-- ───────────────────────────────────────────────────────────────────────────
ALTER TABLE public.chat_messages
  ADD COLUMN vehicle_id uuid REFERENCES public.vehicles(id) ON DELETE RESTRICT,
  ADD COLUMN lead_id    uuid REFERENCES public.leads(id)    ON DELETE RESTRICT,
  ADD COLUMN quote_id   uuid REFERENCES public.quotes(id)   ON DELETE RESTRICT;

ALTER TABLE public.chat_messages DROP CONSTRAINT chat_messages_kind_chk;
ALTER TABLE public.chat_messages ADD CONSTRAINT chat_messages_kind_chk
  CHECK (kind IN ('text', 'event', 'task', 'vehicle', 'lead', 'quote'));

ALTER TABLE public.chat_messages DROP CONSTRAINT chat_messages_payload_chk;
ALTER TABLE public.chat_messages ADD CONSTRAINT chat_messages_payload_chk CHECK (
     (kind = 'text'    AND body IS NOT NULL AND btrim(body) <> '' AND event_id IS NULL     AND task_id IS NULL     AND vehicle_id IS NULL     AND lead_id IS NULL     AND quote_id IS NULL)
  OR (kind = 'event'   AND body IS NULL                           AND event_id IS NOT NULL AND task_id IS NULL     AND vehicle_id IS NULL     AND lead_id IS NULL     AND quote_id IS NULL)
  OR (kind = 'task'    AND body IS NULL                           AND event_id IS NULL     AND task_id IS NOT NULL AND vehicle_id IS NULL     AND lead_id IS NULL     AND quote_id IS NULL)
  OR (kind = 'vehicle' AND body IS NULL                           AND event_id IS NULL     AND task_id IS NULL     AND vehicle_id IS NOT NULL AND lead_id IS NULL     AND quote_id IS NULL)
  OR (kind = 'lead'    AND body IS NULL                           AND event_id IS NULL     AND task_id IS NULL     AND vehicle_id IS NULL     AND lead_id IS NOT NULL AND quote_id IS NULL)
  OR (kind = 'quote'   AND body IS NULL                           AND event_id IS NULL     AND task_id IS NULL     AND vehicle_id IS NULL     AND lead_id IS NULL     AND quote_id IS NOT NULL)
);

COMMENT ON TABLE public.chat_messages IS
  'Mensajes. kind = text (body con el texto) o event/task/vehicle/lead/quote
  (body NULL y la FK correspondiente poblada). chat_messages_payload_chk hace
  estructural que el tipo se corresponda con cual de las cinco FK esta
  poblada -- ver el comentario original de 20260904010000 para el porque de
  body NULL en una ficha, kind NOT NULL, y las FK en RESTRICT.
  vehicle_id/lead_id/quote_id (20260905040000) NO tienen la mitad (C) que
  event_id/task_id sí tienen (can_access_event/can_access_task): no existe
  ningun can_access_vehicle/can_access_lead/can_access_quote derivado de este
  chat, a proposito -- el alcance de lectura de esos tres dominios es
  exclusivamente el suyo, nunca el del chat. Solo tienen (A): el WITH CHECK de
  "chat_messages: insertar" exige que el remitente ya alcance la fila por sus
  reglas propias. Ver la cabecera de 20260905040000.';


-- ───────────────────────────────────────────────────────────────────────────
-- 2. (A) ¿Alcanzo esto por mis PROPIAS reglas? Sin mitad (C): estas tres
--    nunca se leen "por el chat", así que no hace falta la variante evaluada
--    sobre sender_id -- ver la cabecera del archivo.
-- ───────────────────────────────────────────────────────────────────────────
CREATE OR REPLACE FUNCTION public.can_see_vehicle_directly(p_vehicle_id uuid) RETURNS boolean
    LANGUAGE sql STABLE SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
  select exists (
    select 1 from public.vehicles v
    where v.id = p_vehicle_id and v.deleted_at is null
  );
$$;

ALTER FUNCTION public.can_see_vehicle_directly(uuid) OWNER TO postgres;

COMMENT ON FUNCTION public.can_see_vehicle_directly(uuid) IS
  '¿El remitente puede referenciar este vehículo? "vehicles: leer todos
  autenticado" es USING (deleted_at IS NULL), sin ningún scope por asesor --
  cualquier autenticado ve cualquier vehículo no borrado. El único gate real
  acá es existencia + no borrado; no hace falta nada más, y por eso NO hay
  can_access_vehicle (C): referenciarlo en un chat no habilita a nadie a ver
  algo que no pudiera ya ver abriendo /vehiculos.';

-- can_access_lead() YA EXISTE (20260824040742) y NO SE TOCA -- esta función
-- solo lo envuelve con la verificación de borrado suave que "leads: leer" ya
-- hace por su lado (can_access_lead no mira deleted_at por sí sola).
CREATE OR REPLACE FUNCTION public.can_see_lead_directly(p_lead_id uuid) RETURNS boolean
    LANGUAGE sql STABLE SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
  select exists (
    select 1 from public.leads l
    where l.id = p_lead_id and l.deleted_at is null
  ) and public.can_access_lead(p_lead_id);
$$;

ALTER FUNCTION public.can_see_lead_directly(uuid) OWNER TO postgres;

COMMENT ON FUNCTION public.can_see_lead_directly(uuid) IS
  '¿El remitente puede referenciar este lead? A diferencia de vehicle/quote,
  leads SÍ tiene scope real: exige can_access_lead(p_lead_id) (admin/owner, o
  lead_advisors vigente) -- la MISMA función que usa "leads: leer", sin
  duplicar sus ramas ni tocarla. Sin mitad (C) a propósito: ser miembro de la
  conversación donde se posteó esta ficha NUNCA da acceso al lead -- quien no
  tenga su propio can_access_lead ve la tarjeta inerte para siempre, incluso
  si el remitente sigue teniendo acceso. Es más estricto que event/task,
  deliberadamente: "el alcance de lectura de un lead es SUYO, no del chat".';

CREATE OR REPLACE FUNCTION public.can_see_quote_directly(p_quote_id uuid) RETURNS boolean
    LANGUAGE sql STABLE SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
  select exists (
    select 1 from public.quotes q
    where q.id = p_quote_id
  );
$$;

ALTER FUNCTION public.can_see_quote_directly(uuid) OWNER TO postgres;

COMMENT ON FUNCTION public.can_see_quote_directly(uuid) IS
  '¿El remitente puede referenciar esta cotización? "quotes: leer" es
  USING (true) -- lectura abierta a cualquier autenticado, sin scope y sin
  borrado suave (quotes no tiene deleted_at; se borra físico vía
  delete_quote()). El único gate acá es existencia; la propia FK de
  chat_messages.quote_id ya la garantiza al insertar, esta función solo hace
  explícito el mismo idioma (A) que las otras dos.';


-- ───────────────────────────────────────────────────────────────────────────
-- 3. El gate, en la policy. ALTER POLICY, no DROP+CREATE -- mismo idioma que
--    20260904070000. Las tres condiciones nuevas van con `IS NULL OR`, igual
--    que event_id/task_id: chat_messages_payload_chk ya garantiza la
--    coherencia kind↔FK, repetirla acá sería una segunda fuente de verdad, y
--    para el tráfico de texto (el 100% hoy) las cinco cortan antes de llamar
--    a nada.
-- ───────────────────────────────────────────────────────────────────────────
ALTER POLICY "chat_messages: insertar" ON public.chat_messages
  WITH CHECK (
    sender_id = auth.uid()
    AND public.is_chat_member(conversation_id)
    AND NOT COALESCE(
      (SELECT p.is_blocked FROM public.profiles p WHERE p.id = auth.uid()),
      false
    )
    AND (event_id IS NULL OR public.can_see_event_directly(event_id))
    AND (task_id IS NULL OR public.can_see_task_directly(task_id))
    AND (vehicle_id IS NULL OR public.can_see_vehicle_directly(vehicle_id))
    AND (lead_id IS NULL OR public.can_see_lead_directly(lead_id))
    AND (quote_id IS NULL OR public.can_see_quote_directly(quote_id))
  );


-- ───────────────────────────────────────────────────────────────────────────
-- 4. Índices de seguimiento -- NO únicos, ver punto 1.
-- ───────────────────────────────────────────────────────────────────────────
CREATE INDEX idx_chat_messages_vehicle ON public.chat_messages USING btree (vehicle_id) WHERE vehicle_id IS NOT NULL;
CREATE INDEX idx_chat_messages_lead    ON public.chat_messages USING btree (lead_id)    WHERE lead_id IS NOT NULL;
CREATE INDEX idx_chat_messages_quote   ON public.chat_messages USING btree (quote_id)   WHERE quote_id IS NOT NULL;

COMMENT ON INDEX public.idx_chat_messages_vehicle IS
  'NO es único: referenciar el mismo vehículo en más de un mensaje/chat es
  válido. Mismo criterio que idx_chat_messages_event.';
COMMENT ON INDEX public.idx_chat_messages_lead IS
  'NO es único: mismo criterio que idx_chat_messages_event/vehicle. A
  diferencia de esos dos, además no hay ninguna mitad (C) -- ver la cabecera
  del archivo.';
COMMENT ON INDEX public.idx_chat_messages_quote IS
  'NO es único: mismo criterio que idx_chat_messages_event/vehicle.';


-- ───────────────────────────────────────────────────────────────────────────
-- 5. Guard nuevo en delete_quote(): sin esto, la FK RESTRICT de arriba haría
--    fallar el DELETE con un 23503 crudo de Postgres apenas alguien
--    compartiera una cotización en un chat. Mismo lugar y mismo estilo que el
--    guard existente de quote_invoices (antes del DELETE físico).
-- ───────────────────────────────────────────────────────────────────────────
CREATE OR REPLACE FUNCTION "public"."delete_quote"("p_quote_id" "uuid") RETURNS "void"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO 'public'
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

ALTER FUNCTION "public"."delete_quote"("p_quote_id" "uuid") OWNER TO "postgres";

COMMENT ON FUNCTION "public"."delete_quote"("p_quote_id" "uuid") IS 'Borra una cotización si el llamante es su autor o admin/owner Y no tiene ningún comprobante emitido (vigente o anulado) NI está referenciada en un chat vivo: ambos FK (quote_invoices, chat_messages.quote_id) son RESTRICT.';
