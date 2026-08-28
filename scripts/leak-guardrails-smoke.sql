-- =====================================================================
-- leak-guardrails-smoke.sql — F1/F2/F3/F5 (docs/buscador-global.md §11)
-- siguen cerradas.
--
-- A diferencia de rbac-smoke.sql (que hace un snapshot para diff), esto
-- son ASERCIONES puntuales sobre cuatro fugas ya cerradas por
-- 20260828030000/040000/050000/060000 — no caducan con el schema, no hay
-- baseline que regenerar. Cada assert imprime una NOTICE con el prefijo
-- LEAK|PASS| o LEAK|FAIL|; el wrapper (leak-guardrails-smoke.sh) las junta
-- y decide el exit code.
--
-- Corre entera en una transacción que termina en ROLLBACK (ver el
-- wrapper): las inserciones/updates de fixture (una nota privada, dos
-- leads, un nombre temporal con '%'/'_') no dejan rastro, así que es
-- seguro correrlo repetidas veces contra la misma base sembrada.
--
-- IDs de `supabase/seed/01_base.sql` (fijos, password de todos: "password123"):
--   002 Laura (admin) · 004 Sofía (asesor2) · 005 Diego (asesor3) ·
--   008 Ricardo (asesor4) · 009 Valeria (asesor5, sin usar acá)
-- Lead c0000000-...-000000000021 (`supabase/seed/04_crm.sql`, i=21):
-- created_by = Ricardo, compartido con Sofía como co-asesora.
-- =====================================================================

set local role authenticated;

-- ═══ F1 · check_lead_phone no revela identidad de un lead ajeno ═══
do $$
declare
  v_ricardo constant uuid := '00000000-0000-0000-0000-000000000008';
  v_diego   constant uuid := '00000000-0000-0000-0000-000000000005';
  v_l21     constant uuid := 'c0000000-0000-0000-0000-000000000021';
  v_phone   text;
  v_res     jsonb;
begin
  perform set_config('request.jwt.claims', format('{"sub":"%s","role":"authenticated"}', v_ricardo), true);
  select primary_phone into v_phone from public.leads where id = v_l21;

  perform set_config('request.jwt.claims', format('{"sub":"%s","role":"authenticated"}', v_diego), true);
  select public.check_lead_phone(v_phone) into v_res;

  if coalesce((v_res ->> 'is_mine')::boolean, false) = false and not (v_res ? 'existing_lead') then
    raise notice 'LEAK|PASS|F1|check_lead_phone: asesor sin acceso no recibe existing_lead del lead ajeno';
  else
    raise notice 'LEAK|FAIL|F1|check_lead_phone devolvio % , se esperaba is_mine=false y sin existing_lead', v_res;
  end if;
end;
$$;

-- ═══ F2 · seguimiento privado ajeno no se filtra por leads/leads_safe ═══
do $$
declare
  v_ricardo constant uuid := '00000000-0000-0000-0000-000000000008';
  v_sofia   constant uuid := '00000000-0000-0000-0000-000000000004';
  v_diego   constant uuid := '00000000-0000-0000-0000-000000000005';
  v_l21     constant uuid := 'c0000000-0000-0000-0000-000000000021';
  v_note    constant text := 'NOTA PRIVADA DE PRUEBA (leak-guardrails-smoke, no persiste)';
  v_new_fu  uuid;
  v_summary text;
  v_count   integer;
  v_ok      boolean;
begin
  select not exists (
    select 1 from information_schema.columns
     where table_schema = 'public' and table_name = 'leads' and column_name = 'last_follow_up_summary'
  ) into v_ok;
  if v_ok then
    raise notice 'LEAK|PASS|F2|leads.last_follow_up_summary ya no existe como columna denormalizada';
  else
    raise notice 'LEAK|FAIL|F2|leads.last_follow_up_summary volvio a existir como columna';
  end if;

  perform set_config('request.jwt.claims', format('{"sub":"%s","role":"authenticated"}', v_ricardo), true);
  insert into public.follow_ups (lead_id, advisor_id, type, visibility, summary, happened_at)
  values (v_l21, v_ricardo, 'call', 'private', v_note, now())
  returning id into v_new_fu;

  perform set_config('request.jwt.claims', format('{"sub":"%s","role":"authenticated"}', v_sofia), true);
  select last_follow_up_summary into v_summary from public.leads_safe where id = v_l21;
  if v_summary is distinct from v_note then
    raise notice 'LEAK|PASS|F2|Sofia (co-asesora, no autora) no ve el texto privado de Ricardo en leads_safe';
  else
    raise notice 'LEAK|FAIL|F2|Sofia vio el texto privado en leads_safe.last_follow_up_summary: %', v_summary;
  end if;

  perform set_config('request.jwt.claims', format('{"sub":"%s","role":"authenticated"}', v_diego), true);
  select count(*) into v_count from public.leads_safe where id = v_l21;
  if v_count = 0 then
    raise notice 'LEAK|PASS|F2|Diego (sin acceso al lead) no ve la fila en leads_safe';
  else
    raise notice 'LEAK|FAIL|F2|Diego (sin acceso) si ve el lead % en leads_safe', v_l21;
  end if;

  perform set_config('request.jwt.claims', format('{"sub":"%s","role":"authenticated"}', v_ricardo), true);
  select last_follow_up_summary into v_summary from public.leads_safe where id = v_l21;
  if v_summary = v_note then
    raise notice 'LEAK|PASS|F2|Ricardo (autor) si ve su propia nota privada en leads_safe';
  else
    raise notice 'LEAK|FAIL|F2|Ricardo no vio su propia nota privada, leads_safe devolvio: %', v_summary;
  end if;

  -- Borrado suave de esa nota: hoy solo alcanzable como postgres/DEFINER
  -- (follow_ups tiene la misma trampa de RLS que motiva esta migracion,
  -- documentada y sin cablear en la UI — ver docs/PLAN.md). Lo que se
  -- prueba acá es que, sin trigger de resync, la siguiente lectura ya
  -- refleja el borrado sola.
  reset role;
  update public.follow_ups set deleted_at = now() where id = v_new_fu;
  execute 'set local role authenticated';

  perform set_config('request.jwt.claims', format('{"sub":"%s","role":"authenticated"}', v_sofia), true);
  select count(*) into v_count
    from public.leads_safe l
   where l.id = v_l21 and l.last_follow_up_summary = v_note;
  if v_count = 0 then
    raise notice 'LEAK|PASS|F2|tras borrar la nota privada, deja de aparecer sin necesitar resync';
  else
    raise notice 'LEAK|FAIL|F2|la nota privada borrada sigue apareciendo en leads_safe';
  end if;
end;
$$;

-- ═══ F3 · acquire_inactive_lead: sigo la regla de negocio, no el sigilo ═══
do $$
declare
  v_ricardo constant uuid := '00000000-0000-0000-0000-000000000008';
  v_diego   constant uuid := '00000000-0000-0000-0000-000000000005';
  v_dormant uuid;
  v_recent  uuid;
  v_msg     text;
  v_ok      boolean;
begin
  reset role;
  insert into public.leads (full_name, primary_phone, type, created_by, created_at, updated_at)
  values ('Lead Dormido (leak-guardrails-smoke)', '+591 79900001', 'lead', v_ricardo, now() - interval '10 months', now() - interval '10 months')
  returning id into v_dormant;

  insert into public.leads (full_name, primary_phone, type, created_by, created_at, updated_at)
  values ('Lead Recien Creado (leak-guardrails-smoke)', '+591 79900002', 'lead', v_ricardo, now(), now())
  returning id into v_recent;
  execute 'set local role authenticated';

  perform set_config('request.jwt.claims', format('{"sub":"%s","role":"authenticated"}', v_diego), true);

  v_msg := null;
  begin
    perform public.acquire_inactive_lead(v_recent);
  exception when others then
    v_msg := sqlerrm;
  end;
  if v_msg is not null and v_msg ~* 'menos de 3 meses' then
    raise notice 'LEAK|PASS|F3|acquire_inactive_lead rechaza un lead creado hace segundos (%)', v_msg;
  else
    raise notice 'LEAK|FAIL|F3|acquire_inactive_lead sobre un lead recien creado no lo rechazo como se esperaba (mensaje: %)',
      coalesce(v_msg, '(sin error: lo adquirio)');
  end if;

  v_msg := null;
  begin
    perform public.acquire_inactive_lead(v_dormant);
  exception when others then
    v_msg := sqlerrm;
  end;
  if v_msg is null then
    raise notice 'LEAK|PASS|F3|acquire_inactive_lead adquiere un lead realmente dormido';
  else
    raise notice 'LEAK|FAIL|F3|acquire_inactive_lead fallo sobre un lead dormido: %', v_msg;
  end if;

  select exists(
    select 1 from public.lead_advisors
     where lead_id = v_dormant and advisor_id = v_diego and revoked_at is null
  ) into v_ok;
  if v_ok then
    raise notice 'LEAK|PASS|F3|Diego quedo vinculado al lead dormido tras adquirirlo (rastro en lead_advisors)';
  else
    raise notice 'LEAK|FAIL|F3|acquire_inactive_lead no dejo rastro en lead_advisors';
  end if;
end;
$$;

-- ═══ F5 · comodines escapados en search_leads / search_quote_vehicles ═══
do $$
declare
  v_laura   constant uuid := '00000000-0000-0000-0000-000000000002';
  v_target  constant uuid := 'c0000000-0000-0000-0000-000000000002';
  v_original_name text;
  v_count   integer;
  v_names   text[];
begin
  perform set_config('request.jwt.claims', format('{"sub":"%s","role":"authenticated"}', v_laura), true);

  select count(*) into v_count from public.search_leads('%', 500);
  if v_count = 0 then
    raise notice 'LEAK|PASS|F5|search_leads con comodin solo (porciento) no devuelve el universo completo';
  else
    raise notice 'LEAK|FAIL|F5|search_leads con comodin solo devolvio % filas, se esperaban 0', v_count;
  end if;

  select count(*) into v_count from public.search_leads('_', 500);
  if v_count = 0 then
    raise notice 'LEAK|PASS|F5|search_leads con comodin solo (guion bajo) no devuelve el universo completo';
  else
    raise notice 'LEAK|FAIL|F5|search_leads con guion bajo devolvio % filas, se esperaban 0', v_count;
  end if;

  reset role;
  select full_name into v_original_name from public.leads where id = v_target;
  update public.leads set full_name = 'Importadora 100pct Fierro_SRL (leak-guardrails-smoke)' where id = v_target;
  execute 'set local role authenticated';
  perform set_config('request.jwt.claims', format('{"sub":"%s","role":"authenticated"}', v_laura), true);

  select array_agg(full_name) into v_names from public.search_leads('Fierro_SRL', 5);
  if v_names is not null and v_names @> array['Importadora 100pct Fierro_SRL (leak-guardrails-smoke)'] then
    raise notice 'LEAK|PASS|F5|un nombre con guion bajo literal sigue siendo buscable por ese literal';
  else
    raise notice 'LEAK|FAIL|F5|no se encontro por su nombre literal con guion bajo, resultado: %', v_names;
  end if;

  reset role;
  update public.leads set full_name = v_original_name where id = v_target;
  execute 'set local role authenticated';
  perform set_config('request.jwt.claims', format('{"sub":"%s","role":"authenticated"}', v_laura), true);

  select total_count into v_count from public.search_quote_vehicles(p_q => '%', p_page_size => 1) limit 1;
  if coalesce(v_count, 0) = 0 then
    raise notice 'LEAK|PASS|F5|search_quote_vehicles con comodin solo no devuelve el universo completo';
  else
    raise notice 'LEAK|FAIL|F5|search_quote_vehicles con comodin solo devolvio total_count=%, se esperaban 0', v_count;
  end if;
end;
$$;

reset role;
