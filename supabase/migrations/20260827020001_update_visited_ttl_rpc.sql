-- Ventana de vigencia del sistema de "visto" (`app_settings.visited_ttl_hours`,
-- ver 20260827010000_visited_items.sql) hasta ahora no tenía pantalla de
-- edición. La escritura NO puede ir por el patrón de `updateRegistrationOpen`
-- (UPDATE directo a app_settings): esa tabla sólo deja escribir a `owner` vía
-- RLS ("app_settings: owner editar"), y esto tiene que poder tocarlo un
-- admin también. Mismo patrón de gate que `update_quote_constants`:
-- SECURITY DEFINER + search_path fijo + assert_authenticated +
-- assert_not_blocked + chequeo de rol adentro + rastro en audit_logs. No es
-- la misma RPC: `update_quote_constants` sólo conoce columnas `quote_*`.
CREATE OR REPLACE FUNCTION public.update_visited_ttl(p_hours integer)
RETURNS void
LANGUAGE plpgsql SECURITY DEFINER
SET search_path TO 'public'
AS $$
declare v_role user_role := public.get_my_role();
begin
  perform public.assert_authenticated();
  perform public.assert_not_blocked();
  if v_role not in ('admin','owner') then raise exception 'Sin permisos'; end if;

  -- Validado en SQL, no sólo en TypeScript: PostgREST expone esta RPC
  -- directo al navegador. 1h a 720h (30 días): fuera de ese rango, mensaje
  -- claro en vez de un CHECK genérico de la columna.
  if p_hours is null or p_hours < 1 or p_hours > 720 then
    raise exception 'La ventana debe ser de 1 a 720 horas (30 días).';
  end if;

  update public.app_settings set
    visited_ttl_hours = p_hours,
    updated_by = auth.uid()
  where id = 1;

  insert into public.audit_logs (action, actor_id, target_table, new_data)
  values (
    'visited_ttl_updated', auth.uid(), 'app_settings',
    jsonb_build_object('visited_ttl_hours', p_hours)
  );
end; $$;

ALTER FUNCTION public.update_visited_ttl(integer) OWNER TO postgres;
GRANT ALL ON FUNCTION public.update_visited_ttl(integer) TO authenticated;
GRANT ALL ON FUNCTION public.update_visited_ttl(integer) TO service_role;
