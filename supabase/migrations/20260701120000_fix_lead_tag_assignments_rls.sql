-- Fix: filtrar por etiqueta (y los chips de etiqueta) no devolvían nada.
--
-- Causa: la política SELECT de lead_tag_assignments comprobaba la propiedad de la
-- etiqueta con un EXISTS anidado sobre lead_tags. Ese subquery se evalúa bajo la
-- propia RLS de lead_tags y no resolvía de forma fiable en el contexto PostgREST/
-- authenticated, por lo que la lectura de asignaciones devolvía 0 filas incluso para
-- las etiquetas propias del usuario. Como leads/page.tsx convierte esa lista vacía en
-- un centinela, el filtro devolvía "0 leads" y las tarjetas no mostraban el chip.
--
-- Solución: comprobar la propiedad con un helper SECURITY DEFINER que consulta
-- lead_tags saltándose su RLS, manteniendo la semántica estrictamente personal
-- (owner_id = auth.uid()). Se reescriben las tres políticas para usar el helper.

create or replace function public.owns_lead_tag(p_tag uuid)
  returns boolean
  language sql
  stable
  security definer
  set search_path = public
as $$
  select exists (
    select 1 from public.lead_tags
    where id = p_tag and owner_id = auth.uid()
  );
$$;

revoke all on function public.owns_lead_tag(uuid) from public;
grant execute on function public.owns_lead_tag(uuid) to authenticated;

-- SELECT: leer asignaciones de las etiquetas propias.
drop policy if exists "lead_tag_assignments: leer" on public.lead_tag_assignments;
create policy "lead_tag_assignments: leer" on public.lead_tag_assignments
  for select to authenticated
  using (public.owns_lead_tag(tag_id));

-- INSERT: asignar una etiqueta propia a un lead accesible.
drop policy if exists "lead_tag_assignments: insertar" on public.lead_tag_assignments;
create policy "lead_tag_assignments: insertar" on public.lead_tag_assignments
  for insert to authenticated
  with check (public.owns_lead_tag(tag_id) and public.can_access_lead(lead_id));

-- DELETE: quitar una etiqueta propia.
drop policy if exists "lead_tag_assignments: eliminar" on public.lead_tag_assignments;
create policy "lead_tag_assignments: eliminar" on public.lead_tag_assignments
  for delete to authenticated
  using (public.owns_lead_tag(tag_id));
