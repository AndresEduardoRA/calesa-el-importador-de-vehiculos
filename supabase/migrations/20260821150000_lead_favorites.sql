-- =============================================================================
-- 20260821150000 — Favoritos de leads, POR USUARIO
-- -----------------------------------------------------------------------------
-- POR QUÉ UNA TABLA PUENTE Y NO UNA COLUMNA `leads.is_favorite`
--
-- Porque un lead NO le pertenece a una sola persona. `lead_advisors` lo reparte
-- entre asesores (`share_lead`), admin/owner ven todos, y el creador sigue
-- viéndolo tras un `transfer_lead_ownership`. Una columna booleana en `leads`
-- sería un flag COMPARTIDO: el asesor A marca, y el asesor B y todos los admin
-- ven ese lead marcado. Eso no es «mis favoritos», es «lead destacado», que es
-- otra funcionalidad y no la que se pidió.
--
-- Hay dos costos más, menores pero reales, que la columna arrastraba:
--
--   1. `leads_safe` lista sus columnas EXPLÍCITAMENTE (no `select *`), así que
--      una columna nueva en `leads` es invisible para toda la app hasta
--      recrear la vista — y de ella cuelga `search_leads` por tipo de retorno.
--   2. `trg_log_leads` audita cada UPDATE con `to_jsonb(old)/to_jsonb(new)`:
--      cada clic en la estrella escribiría una fila en `audit_logs`. Marcar un
--      favorito no es un cambio del lead y no tiene por qué auditarse.
--
-- Con la tabla puente el cambio es puramente ADITIVO: no se toca `leads_safe`,
-- ni `search_leads`, ni `create_lead`, ni ninguna policy de `leads`.
--
-- PRECEDENTE
--
-- Esto es un calco de `quote_favorites` + `toggle_quote_favorite()` (ver el
-- dump base, :5495 y :4213), que resuelve exactamente el mismo problema en
-- cotizaciones. Se mantiene la forma para que las dos features se lean igual.
--
-- FUERA DE ALCANCE: el contador. `quotes.favorites_count` existe porque la UI
-- de cotizaciones muestra «cuánta gente lo marcó». El favorito de un lead es
-- privado y no se muestra ningún total, así que no hay columna denormalizada ni
-- trigger de conteo. Si algún día se necesita, se agrega entonces.
-- =============================================================================

-- -----------------------------------------------------------------------------
-- 1. La tabla
-- -----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.lead_favorites (
  id         uuid NOT NULL DEFAULT extensions.uuid_generate_v4(),
  lead_id    uuid NOT NULL,
  user_id    uuid NOT NULL,
  created_at timestamp with time zone NOT NULL DEFAULT now(),
  CONSTRAINT lead_favorites_pkey PRIMARY KEY (id),
  CONSTRAINT lead_favorites_lead_id_user_id_key UNIQUE (lead_id, user_id),
  CONSTRAINT lead_favorites_lead_id_fkey FOREIGN KEY (lead_id)
    REFERENCES public.leads (id) ON DELETE CASCADE,
  CONSTRAINT lead_favorites_user_id_fkey FOREIGN KEY (user_id)
    REFERENCES public.profiles (id) ON DELETE CASCADE
);

ALTER TABLE public.lead_favorites OWNER TO postgres;

COMMENT ON TABLE public.lead_favorites IS
  'Favoritos de leads POR USUARIO. Es privado: la RLS sólo deja ver las filas propias, así que el favorito de un asesor no lo ve nadie más aunque compartan el lead. A diferencia de quote_favorites NO tiene contador denormalizado, porque no se muestra ningún total.';

COMMENT ON COLUMN public.lead_favorites.lead_id IS
  'ON DELETE CASCADE: borrar el lead se lleva los favoritos. Ojo, el borrado de leads es SUAVE (deleted_at), así que en la práctica esto sólo actúa en un borrado duro.';

COMMENT ON COLUMN public.lead_favorites.user_id IS
  'Dueño del favorito. Lo fija toggle_lead_favorite() con auth.uid(); la policy de INSERT impide escribir el de otro.';

-- Sostiene «¿este lead es favorito mío?» (drawer y detalle) y el UNIQUE.
CREATE INDEX IF NOT EXISTS idx_lead_fav_lead
  ON public.lead_favorites (lead_id);

-- Sostiene «todos mis favoritos», que es el filtro del listado: se resuelve a
-- lista de ids y se intersecta con el ámbito del asesor y las etiquetas.
CREATE INDEX IF NOT EXISTS idx_lead_fav_user
  ON public.lead_favorites (user_id);

-- -----------------------------------------------------------------------------
-- 2. Permisos y RLS
-- -----------------------------------------------------------------------------
--
-- Las tres policies «propias» de quote_favorites, literales. `user_id =
-- auth.uid()` en las tres es lo que hace privado al favorito, y también lo que
-- permite que las queries del cliente NO filtren por usuario a mano
-- (`select lead_id from lead_favorites` ya devuelve sólo los míos).
--
-- No hay policy de UPDATE a propósito: un favorito no se edita, se crea o se
-- borra. Sin policy, un UPDATE no matchea ninguna fila y no hace nada.
GRANT ALL ON TABLE public.lead_favorites TO authenticated;
GRANT ALL ON TABLE public.lead_favorites TO service_role;
REVOKE ALL ON TABLE public.lead_favorites FROM anon;

ALTER TABLE public.lead_favorites ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "lead_favorites: leer propias" ON public.lead_favorites;

CREATE POLICY "lead_favorites: leer propias"
  ON public.lead_favorites
  FOR SELECT TO authenticated
  USING (user_id = auth.uid());

DROP POLICY IF EXISTS "lead_favorites: insertar propias" ON public.lead_favorites;

CREATE POLICY "lead_favorites: insertar propias"
  ON public.lead_favorites
  FOR INSERT TO authenticated
  WITH CHECK (user_id = auth.uid());

DROP POLICY IF EXISTS "lead_favorites: eliminar propias" ON public.lead_favorites;

CREATE POLICY "lead_favorites: eliminar propias"
  ON public.lead_favorites
  FOR DELETE TO authenticated
  USING (user_id = auth.uid());

-- -----------------------------------------------------------------------------
-- 3. El toggle
-- -----------------------------------------------------------------------------
--
-- Existe para que «marcar/desmarcar» sea UN viaje con estado de vuelta, en vez
-- de que el cliente tenga que leer primero y decidir después (dos viajes y una
-- carrera contra sí mismo si el usuario hace doble clic).
--
-- SECURITY DEFINER, y por eso el chequeo de acceso es OBLIGATORIO acá dentro:
-- al saltarse la RLS de `leads`, sin él cualquiera podría marcar un lead ajeno
-- por uuid y, de paso, confirmar que existe. `toggle_quote_favorite` no hace
-- este chequeo (las cotizaciones se leen entre todos los autenticados); los
-- leads sí están compartimentados, así que acá no se puede omitir.
--
-- El gate replica EXACTAMENTE la policy "leads: leer": deleted_at is null Y
-- (admin/owner O creador O can_access_lead). El brazo `created_by` no es
-- redundante con can_access_lead(): esa función sólo mira `lead_advisors`, y
-- aunque `trg_create_lead_owner_advisor` normalmente da de alta al creador, la
-- fila puede quedar revocada (revoked_at) tras una transferencia.
CREATE OR REPLACE FUNCTION public.toggle_lead_favorite(p_lead_id uuid)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $$
DECLARE
  v_uid    uuid := auth.uid();
  v_owner  uuid;
  v_exists boolean;
BEGIN
  PERFORM public.assert_authenticated();
  PERFORM public.assert_not_blocked();

  SELECT created_by INTO v_owner
  FROM public.leads
  WHERE id = p_lead_id AND deleted_at IS NULL;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Lead no encontrado';
  END IF;

  IF NOT (
    public.get_my_role() = ANY (ARRAY['admin'::public.user_role, 'owner'::public.user_role])
    OR v_owner = v_uid
    OR public.can_access_lead(p_lead_id)
  ) THEN
    RAISE EXCEPTION 'sin permiso para marcar este lead';
  END IF;

  SELECT EXISTS (
    SELECT 1 FROM public.lead_favorites
    WHERE lead_id = p_lead_id AND user_id = v_uid
  ) INTO v_exists;

  IF v_exists THEN
    DELETE FROM public.lead_favorites
    WHERE lead_id = p_lead_id AND user_id = v_uid;
  ELSE
    INSERT INTO public.lead_favorites (lead_id, user_id)
    VALUES (p_lead_id, v_uid)
    ON CONFLICT (lead_id, user_id) DO NOTHING;
  END IF;

  RETURN jsonb_build_object('favorited', NOT v_exists);
END;
$$;

ALTER FUNCTION public.toggle_lead_favorite(uuid) OWNER TO postgres;

REVOKE ALL ON FUNCTION public.toggle_lead_favorite(uuid) FROM PUBLIC;
GRANT ALL ON FUNCTION public.toggle_lead_favorite(uuid) TO authenticated;
GRANT ALL ON FUNCTION public.toggle_lead_favorite(uuid) TO service_role;

COMMENT ON FUNCTION public.toggle_lead_favorite(uuid) IS
  'Marca/desmarca el lead como favorito DEL LLAMANTE y devuelve {"favorited": bool} con el estado resultante. SECURITY DEFINER: valida el acceso al lead replicando la policy "leads: leer" antes de tocar nada.';
