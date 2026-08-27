-- Migra el sistema de "visto" de localStorage a base de datos: una fila por
-- (usuario, kind, entidad), sin log de historial. Ver docs/CLAUDE.md y el
-- README de cada feature consumidora (leads, cotizaciones, vehiculos,
-- catalogo, agenda, logistica) para el detalle de los 8 VisitedKind.

CREATE TABLE public.visited_items (
  user_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  kind text NOT NULL CHECK (kind IN (
    'lead','quote','vehicle','catalog-office','catalog-china',
    'event','shipment','customs'
  )),
  entity_id uuid NOT NULL,
  visited_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (user_id, kind, entity_id)
);

ALTER TABLE public.visited_items OWNER TO postgres;

COMMENT ON TABLE public.visited_items IS
  'Historial de "visto" por usuario, una fila por entidad -- no un log. Sin
  FK en entity_id: segun kind apunta a leads/quotes/vehicles/events/
  shipments/customs_declarations, seis tablas distintas; una entidad
  borrada deja una fila huerfana inofensiva que muere por TTL
  (app_settings.visited_ttl_hours). Es ayuda de interfaz personal, no dato
  de negocio: sin excepcion de RLS para admin/owner. Agregar un kind nuevo
  al vocabulario requiere migracion (actualizar este CHECK) + el
  VisitedKind de src/lib/visited-store.ts.';

COMMENT ON COLUMN public.visited_items.entity_id IS
  'Id de la entidad segun kind (lead, quote, vehicle...). Sin FK a proposito:
  ver comentario de la tabla.';

ALTER TABLE public.visited_items ENABLE ROW LEVEL SECURITY;

CREATE POLICY "visited_items: gestionar propias" ON public.visited_items
  FOR ALL TO authenticated
  USING (user_id = auth.uid())
  WITH CHECK (user_id = auth.uid());

ALTER TABLE public.app_settings
  ADD COLUMN visited_ttl_hours integer NOT NULL DEFAULT 36;

COMMENT ON COLUMN public.app_settings.visited_ttl_hours IS
  'Horas que dura la marca de "visto" (public.visited_items) antes de
  expirar. Sin pantalla de edicion todavia -- la SELECT-para-todo-
  authenticated ya existente sobre app_settings cubre leerla.';

CREATE OR REPLACE FUNCTION public.mark_visited(p_kind text, p_entity_id uuid)
RETURNS void
LANGUAGE plpgsql
SECURITY INVOKER
AS $$
DECLARE
  v_ttl_hours integer;
BEGIN
  PERFORM public.assert_authenticated();
  PERFORM public.assert_not_blocked();

  SELECT visited_ttl_hours INTO v_ttl_hours FROM public.app_settings WHERE id = 1;

  INSERT INTO public.visited_items (user_id, kind, entity_id, visited_at)
  VALUES (auth.uid(), p_kind, p_entity_id, now())
  ON CONFLICT (user_id, kind, entity_id) DO UPDATE SET visited_at = excluded.visited_at;

  -- Borrado explicito de lo vencido (no solo el filtro de lectura),
  -- amortizado sobre cada escritura del propio usuario -- sin pg_cron.
  DELETE FROM public.visited_items
    WHERE user_id = auth.uid()
      AND visited_at < now() - make_interval(hours => COALESCE(v_ttl_hours, 36));
END;
$$;

ALTER FUNCTION public.mark_visited(text, uuid) OWNER TO postgres;

COMMENT ON FUNCTION public.mark_visited(text, uuid) IS
  'Marca (kind, entity_id) como visitado por el usuario autenticado y poda
  sus propias filas vencidas. SECURITY INVOKER: auth.uid() y la RLS de
  visited_items ya alcanzan, no hace falta bypass. Identidad resuelta
  integramente en SQL via auth.uid() -- nunca confia en un id que mande el
  cliente, asi que un admin simulando otro rol con el switcher de
  perspectiva (una cookie que nunca llega al JWT) sigue marcando sus
  propios vistos sin logica especial.';

GRANT ALL ON FUNCTION public.mark_visited(text, uuid) TO authenticated;
GRANT ALL ON FUNCTION public.mark_visited(text, uuid) TO service_role;
