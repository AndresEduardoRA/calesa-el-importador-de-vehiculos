-- =====================================================================
-- leak-guardrails-smoke.sql — F1/F2/F3/F5 y la
-- escalada de las fichas de chat (CHAT, incidente del 2026-09-04) siguen
-- cerradas.
--
-- A diferencia de rbac-smoke.sql (que hace un snapshot para diff), esto
-- son ASERCIONES puntuales sobre fugas ya cerradas por
-- 20260828030000/040000/050000/060000 y 20260904070000/080000/090000 — no
-- caducan con el schema, no hay baseline que regenerar. Cada assert imprime una NOTICE con el prefijo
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

-- ═══ BG · buscador global: los cuatro RPC no devuelven de mas ═══
--
-- No es una fuga cerrada como F1-F5: es la superficie que este arnes existe
-- para vigilar. El criterio es que un
-- asesor atacando por PostgREST directo no obtiene, por ninguna consulta del
-- buscador, una fila ni un campo que no obtendria hoy desde las listas.
do $$
declare
  v_laura     constant uuid := '00000000-0000-0000-0000-000000000002';  -- admin
  v_diego     constant uuid := '00000000-0000-0000-0000-000000000005';  -- asesor
  v_l21       constant uuid := 'c0000000-0000-0000-0000-000000000021';  -- de Ricardo, compartido con Sofia
  v_name      text;
  v_count     integer;
  v_orig      text;
  v_orig_id   uuid;
  v_orig_seq  integer;
  v_l21_seq   integer;
  v_names   text[];
  v_sig     text;
  v_col     text;
  v_fn      text;
  v_bad     text[] := '{}';
  v_bad_row boolean;
begin
  -- Los dos nombres de fixture se leen como postgres, no como authenticated:
  -- al entrar a este bloque todavia no hay `request.jwt.claims` propias y
  -- `leads` tiene RLS, asi que leerlas con el rol authenticated devolveria
  -- NULL y TODOS los asserts de abajo pasarian por vacuidad — buscar NULL no
  -- devuelve nada. Funcionaba igual por heredar las claims que dejaba el
  -- bloque F5, que es exactamente la clase de dependencia entre bloques que
  -- vuelve mentiroso a un arnes.
  reset role;
  select l.full_name, l.creator_seq into v_name, v_l21_seq
    from public.leads l where l.id = v_l21;
  -- `order by creator_seq asc`: la primera fila de Diego, casi seguro con
  -- creator_seq de un solo digito — es el fixture que necesita la seccion 12
  -- de abajo (identificador por debajo del piso de 3 caracteres).
  select l.id, l.full_name, l.creator_seq into v_orig_id, v_orig, v_orig_seq
    from public.leads l
   where l.created_by = v_diego and l.deleted_at is null
   order by l.creator_seq asc
   limit 1;
  execute 'set local role authenticated';

  if v_name is not null and v_orig is not null
     and v_orig_seq is not null and v_l21_seq is not null then
    raise notice 'LEAK|PASS|BG|fixture leida (lead ajeno y lead propio, con creator_seq): los asserts de abajo no corren en vacio';
  else
    raise notice 'LEAK|FAIL|BG|no se leyeron los nombres/creator_seq de fixture (ajeno=%/%, propio=%/%)',
      v_name, v_l21_seq, v_orig, v_orig_seq;
  end if;

  -- ── 1. Un lead fuera de alcance no aparece, y p_own_only=false no ayuda ──
  perform set_config('request.jwt.claims', format('{"sub":"%s","role":"authenticated"}', v_diego), true);
  select count(*) into v_count from public.search_leads_scoped(v_name, true, 20);
  if v_count = 0 then
    raise notice 'LEAK|PASS|BG|search_leads_scoped: un asesor sin acceso no ve el lead ajeno';
  else
    raise notice 'LEAK|FAIL|BG|un asesor sin acceso vio % filas del lead ajeno', v_count;
  end if;

  select count(*) into v_count from public.search_leads_scoped(v_name, false, 20);
  if v_count = 0 then
    raise notice 'LEAK|PASS|BG|p_own_only=false NO amplia: la RLS sigue siendo el piso';
  else
    raise notice 'LEAK|FAIL|BG|p_own_only=false le devolvio % filas ajenas a un asesor', v_count;
  end if;

  -- ── 2. El ambito recorta de verdad al admin que simula, y no de mas ──
  perform set_config('request.jwt.claims', format('{"sub":"%s","role":"authenticated"}', v_laura), true);
  select count(*) into v_count from public.search_leads_scoped(v_name, false, 20);
  if v_count > 0 then
    raise notice 'LEAK|PASS|BG|admin sin simular si ve el lead (el recorte no es un bug de la consulta)';
  else
    raise notice 'LEAK|FAIL|BG|admin sin simular tampoco ve el lead: la consulta esta rota, no acotada';
  end if;

  select count(*) into v_count from public.search_leads_scoped(v_name, true, 20);
  if v_count = 0 then
    raise notice 'LEAK|PASS|BG|admin SIMULANDO asesor no ve el lead fuera de su alcance';
  else
    raise notice 'LEAK|FAIL|BG|la perspectiva simulada no recorta: admin vio % filas', v_count;
  end if;

  -- Olvidar el parametro tiene que recortar de MAS, nunca de menos.
  select count(*) into v_count from public.search_leads_scoped(v_name);
  if v_count = 0 then
    raise notice 'LEAK|PASS|BG|p_own_only omitido cae del lado acotado (default true)';
  else
    raise notice 'LEAK|FAIL|BG|el default de p_own_only abre en vez de cerrar';
  end if;

  -- ── 3. No recorta de mas: un lead propio del asesor si aparece ──
  perform set_config('request.jwt.claims', format('{"sub":"%s","role":"authenticated"}', v_diego), true);
  select count(*) into v_count from public.search_leads_scoped(v_orig, true, 20);
  if v_count > 0 then
    raise notice 'LEAK|PASS|BG|el ambito no recorta de mas: el asesor si encuentra un lead propio';
  else
    raise notice 'LEAK|FAIL|BG|el ambito recorta de mas: el asesor no encuentra su propio lead "%"', v_orig;
  end if;

  -- ── 4. Comodines: % _ y \ escapados en los cuatro ──
  perform set_config('request.jwt.claims', format('{"sub":"%s","role":"authenticated"}', v_laura), true);
  select count(*) into v_count from public.search_leads_scoped('%a%', false, 100);
  v_count := v_count + (select count(*) from public.search_vehicles_global('%a%', 100));
  v_count := v_count + (select count(*) from public.search_catalog_vehicles('%a%', 100));
  v_count := v_count + (select count(*) from public.search_office_vehicles('%a%', 100));
  if v_count = 0 then
    raise notice 'LEAK|PASS|BG|"%%a%%" (3 caracteres, elude el piso) no devuelve el universo en ninguno de los 4';
  else
    raise notice 'LEAK|FAIL|BG|"%%a%%" devolvio % filas entre los 4 RPC', v_count;
  end if;

  select count(*) into v_count from public.search_leads_scoped('_a_', false, 100);
  v_count := v_count + (select count(*) from public.search_vehicles_global('_a_', 100));
  v_count := v_count + (select count(*) from public.search_catalog_vehicles('_a_', 100));
  v_count := v_count + (select count(*) from public.search_office_vehicles('_a_', 100));
  if v_count = 0 then
    raise notice 'LEAK|PASS|BG|"_a_" no es comodin en ninguno de los 4';
  else
    raise notice 'LEAK|FAIL|BG|"_a_" devolvio % filas entre los 4 RPC', v_count;
  end if;

  -- El CUARTO caracter: por RPC el asterisco es literal, no el alias de % que
  -- PostgREST usa en SU sintaxis de filtros. Se prueba con 3 caracteres para
  -- que el piso no lo tape y el 0 signifique lo que tiene que significar.
  select count(*) into v_count from public.search_leads_scoped('*a*', false, 100);
  v_count := v_count + (select count(*) from public.search_vehicles_global('*a*', 100));
  v_count := v_count + (select count(*) from public.search_catalog_vehicles('*a*', 100));
  v_count := v_count + (select count(*) from public.search_office_vehicles('*a*', 100));
  if v_count = 0 then
    raise notice 'LEAK|PASS|BG|"*a*" no es comodin por RPC (el asterisco es alias solo en filtros PostgREST)';
  else
    raise notice 'LEAK|FAIL|BG|"*a*" devolvio % filas entre los 4 RPC', v_count;
  end if;

  -- ── 5. El piso de 3 tambien esta en SQL, no solo en TypeScript ──
  select count(*) into v_count from public.search_leads_scoped('an', false, 100);
  v_count := v_count + (select count(*) from public.search_vehicles_global('to', 100));
  v_count := v_count + (select count(*) from public.search_catalog_vehicles('mo', 100));
  v_count := v_count + (select count(*) from public.search_office_vehicles('to', 100));
  if v_count = 0 then
    raise notice 'LEAK|PASS|BG|el piso de 3 caracteres tambien corre en SQL, no solo en lib/search-term.ts';
  else
    raise notice 'LEAK|FAIL|BG|un termino de 2 caracteres devolvio % filas por RPC directo', v_count;
  end if;

  -- ── 6. Un literal con _ sigue siendo buscable por ese literal ──
  reset role;
  update public.leads set full_name = 'Importadora 100pct Fierro_SRL (leak-guardrails-smoke)'
   where id = 'c0000000-0000-0000-0000-000000000002';
  execute 'set local role authenticated';
  perform set_config('request.jwt.claims', format('{"sub":"%s","role":"authenticated"}', v_laura), true);
  select array_agg(full_name) into v_names from public.search_leads_scoped('Fierro_SRL', false, 5);
  if v_names is not null and v_names @> array['Importadora 100pct Fierro_SRL (leak-guardrails-smoke)'] then
    raise notice 'LEAK|PASS|BG|escapar no rompe la busqueda: un nombre con _ literal se encuentra por su literal';
  else
    raise notice 'LEAK|FAIL|BG|el escapado rompio la busqueda del literal con _, resultado: %', v_names;
  end if;
  reset role;
  execute 'set local role authenticated';
  perform set_config('request.jwt.claims', format('{"sub":"%s","role":"authenticated"}', v_laura), true);

  -- ── 7. Ninguna columna prohibida en la FIRMA de los cuatro RPC ──
  -- Es el assert que sobrevive a que alguien agregue una columna "de paso":
  -- lee el tipo de retorno declarado, no una fila de ejemplo.
  foreach v_fn in array array['search_leads_scoped','search_vehicles_global',
                              'search_catalog_vehicles','search_office_vehicles']
  loop
    select pg_get_function_result(p.oid) into v_sig
      from pg_proc p join pg_namespace n on n.oid = p.pronamespace
     where n.nspname = 'public' and p.proname = v_fn;
    foreach v_col in array array['purchase_price_china','min_price_usd','note',
                                 'primary_phone','sold_price_usd','fob_usd',
                                 'buy_now_price','estimated_retail_value',
                                 'notes','address','auction_note','source_url']
    loop
      if v_sig ilike '%' || v_col || '%' then
        v_bad := v_bad || (v_fn || '.' || v_col);
      end if;
    end loop;
  end loop;
  if array_length(v_bad, 1) is null then
    raise notice 'LEAK|PASS|BG|ninguno de los 4 RPC declara una columna prohibida en su tipo de retorno';
  else
    raise notice 'LEAK|FAIL|BG|columnas prohibidas en la firma de un RPC del buscador: %', v_bad;
  end if;

  -- ── 8. Archivados: fijo para todos salvo search_catalog_vehicles, que
  --      admin/owner real puede levantar con p_include_inactive ──
  reset role;
  update public.catalog_vehicles set is_active = false, description = 'ARCHIVADO leak-guardrails-smoke zzqq'
   where id = (select id from public.catalog_vehicles limit 1);
  update public.office_vehicles set is_active = false, title = 'ARCHIVADO leak-guardrails-smoke zzqq'
   where id = (select id from public.office_vehicles limit 1);
  execute 'set local role authenticated';
  perform set_config('request.jwt.claims', format('{"sub":"%s","role":"authenticated"}', v_laura), true);

  -- 8a. Sin pedirlo (default p_include_inactive=false), ni admin lo ve.
  select (select count(*) from public.search_catalog_vehicles('zzqq', 20))
       + (select count(*) from public.search_office_vehicles('zzqq', 20)) into v_count;
  if v_count = 0 then
    raise notice 'LEAK|PASS|BG|un catalogo archivado (is_active=false) no aparece por defecto, ni para admin';
  else
    raise notice 'LEAK|FAIL|BG|un archivado aparecio % veces sin pedirlo', v_count;
  end if;

  -- 8b. El booleano NO es el gate: un asesor que lo pide igual no lo ve.
  perform set_config('request.jwt.claims', format('{"sub":"%s","role":"authenticated"}', v_diego), true);
  select count(*) into v_count from public.search_catalog_vehicles('zzqq', 20, true);
  if v_count = 0 then
    raise notice 'LEAK|PASS|BG|search_catalog_vehicles: un asesor con p_include_inactive=true sigue sin ver archivados';
  else
    raise notice 'LEAK|FAIL|BG|un asesor con p_include_inactive=true vio % archivados', v_count;
  end if;

  -- 8c. Admin/owner real, pidiéndolo, sí lo ve — y marcado is_active=false.
  perform set_config('request.jwt.claims', format('{"sub":"%s","role":"authenticated"}', v_laura), true);
  select count(*), bool_and(not is_active) into v_count, v_bad_row
    from public.search_catalog_vehicles('zzqq', 20, true);
  if v_count = 1 and v_bad_row then
    raise notice 'LEAK|PASS|BG|admin real con p_include_inactive=true ve el archivado, marcado is_active=false';
  else
    raise notice 'LEAK|FAIL|BG|admin real con p_include_inactive=true: % filas, is_active=false en todas: %', v_count, v_bad_row;
  end if;

  -- ── 9. Sin contadores: los 4 RPC no devuelven ningun total ──
  v_bad := '{}';
  foreach v_fn in array array['search_leads_scoped','search_vehicles_global',
                              'search_catalog_vehicles','search_office_vehicles']
  loop
    select pg_get_function_result(p.oid) into v_sig
      from pg_proc p join pg_namespace n on n.oid = p.pronamespace
     where n.nspname = 'public' and p.proname = v_fn;
    if v_sig ~* '(total|count)' then
      v_bad := v_bad || v_fn;
    end if;
  end loop;
  if array_length(v_bad, 1) is null then
    raise notice 'LEAK|PASS|BG|ningun RPC del buscador devuelve un contador (fuga por existencia, §8.1)';
  else
    raise notice 'LEAK|FAIL|BG|un RPC del buscador devuelve un contador: %', v_bad;
  end if;

  -- ── 10. Los cuatro son SECURITY INVOKER, y search_pattern tambien ──
  select array_agg(p.proname order by p.proname) into v_bad
    from pg_proc p join pg_namespace n on n.oid = p.pronamespace
   where n.nspname = 'public'
     and p.proname in ('search_leads_scoped','search_vehicles_global',
                       'search_catalog_vehicles','search_office_vehicles',
                       'search_pattern','search_leads','search_quote_vehicles')
     and p.prosecdef;
  if array_length(v_bad, 1) is null then
    raise notice 'LEAK|PASS|BG|las 7 funciones de busqueda son SECURITY INVOKER, ninguna DEFINER';
  else
    raise notice 'LEAK|FAIL|BG|una funcion de busqueda es SECURITY DEFINER: %', v_bad;
  end if;

  -- ── 11a. La ACL de los 13 RPC (4 de busqueda + 9 agujeros de
  -- ESTADO.md) no le da EXECUTE a anon ──
  -- Hoy anon tampoco obtendria filas de los 4 de busqueda (las policies de
  -- lectura son TO authenticated), pero eso depende de una policy que en
  -- este repo YA fue TO public una vez: el COMMENT de "vehicles: leer todos
  -- autenticado" documenta que antes dejaba a anon leer lote, VIN y precios
  -- sin autenticarse. El REVOKE es la segunda capa; esto lee la ACL, que es
  -- lo unico que falsea de verdad un GRANT de vuelta.
  -- De los 4, `search_catalog_vehicles` tiene su REVOKE desde
  -- 20260914100000 (nacio de ahi, via DROP+CREATE); los otros tres
  -- (`search_leads_scoped`, `search_office_vehicles`,
  -- `search_vehicles_global`) son las hermanas que se quedaron sin el suyo
  -- y que este mismo assert veia en rojo hasta 20260914110000.
  --
  -- Las 9 que se suman (docs/ESTADO.md, "Deuda abierta: anon tiene EXECUTE
  -- sobre casi todo public") no tienen ese respaldo de RLS: son
  -- SECURITY DEFINER sin guarda, de lectura (`get_vehicle_estimate`,
  -- `my_role_context`, `get_owner_id`) o de escritura sin limite
  -- (`next_invoice_number`, las tres `web_*`, `process_ended_auctions`,
  -- `seed_default_pipeline`) — para esas, la ACL ES la unica defensa, no
  -- una segunda capa.
  --
  -- Las 12 (9 + las 3 hermanas de busqueda) se cerraron juntas en
  -- 20260914110000_revoke_anon_execute_rpc_holes.sql.
  select array_agg(p.proname order by p.proname) into v_bad
    from pg_proc p join pg_namespace n on n.oid = p.pronamespace
   where n.nspname = 'public'
     and p.proname in ('search_leads_scoped','search_vehicles_global',
                       'search_catalog_vehicles','search_office_vehicles',
                       'get_vehicle_estimate','next_invoice_number',
                       'web_purge_old_events','web_anonymize_stale_contact_requests',
                       'web_expire_stale_requests','process_ended_auctions',
                       'seed_default_pipeline','my_role_context','get_owner_id')
     and has_function_privilege('anon', p.oid, 'EXECUTE');
  if array_length(v_bad, 1) is null then
    raise notice 'LEAK|PASS|BG|anon no tiene EXECUTE sobre ninguno de los 13 RPC (4 de busqueda + 9 de 20260914110000)';
  else
    raise notice 'LEAK|FAIL|BG|anon tiene EXECUTE sobre: %', v_bad;
  end if;

  -- ── 11b. Y una llamada como anon no devuelve filas, sea por el permiso de
  -- la funcion, por el de la tabla o por la RLS. Es la garantia de
  -- comportamiento; 11a es la de configuracion. Las dos, porque cada una
  -- sobrevive a que la otra se afloje.
  v_bad := '{}';
  foreach v_fn in array array['search_leads_scoped','search_vehicles_global',
                              'search_catalog_vehicles','search_office_vehicles']
  loop
    begin
      execute 'set local role anon';
      if v_fn = 'search_leads_scoped' then
        execute format('select count(*) from public.%I($1, false, 100)', v_fn)
          into v_count using 'a e';
      else
        execute format('select count(*) from public.%I($1, 100)', v_fn)
          into v_count using 'a e';
      end if;
      if v_count <> 0 then
        v_bad := v_bad || (v_fn || ' devolvio ' || v_count);
      end if;
    exception when others then
      null;  -- cualquier error deja a anon sin filas, que es lo que importa
    end;
    execute 'set local role authenticated';
  end loop;
  if array_length(v_bad, 1) is null then
    raise notice 'LEAK|PASS|BG|una llamada como anon no devuelve ni una fila por ninguno de los 4';
  else
    raise notice 'LEAK|FAIL|BG|anon obtuvo filas: %', v_bad;
  end if;

  -- ── 12. Identificador exacto elude el piso de 3 caracteres, pero no el
  -- ambito del asesor (20260828100000). `#<seq>` de un solo digito es un
  -- termino de 2 caracteres — por debajo del piso — asi que estas
  -- aserciones solo pasan si la rama de identificador quedo afuera del AND
  -- de char_length Y el AND de p_own_only sigue alcanzandola (el bug de
  -- precedencia "or ... and" que describe la migracion).
  --
  -- `creator_seq` es unico por (created_by, creator_seq), NO globalmente
  -- — confirmado contra el seed local, cada
  -- valor 1..10 lo repiten 5-6 creadores distintos. Por eso estas
  -- aserciones chequean la PRESENCIA del id puntual en el resultado
  -- (`filter (where id = ...)`), no `count(*)`: un asesor puede tener
  -- legitimamente su propio lead con el mismo numero que el lead ajeno que
  -- se esta probando, y un `count(*) = 0` a secas daria un falso rojo.
  perform set_config('request.jwt.claims', format('{"sub":"%s","role":"authenticated"}', v_diego), true);
  select count(*) filter (where id = v_orig_id) into v_count
    from public.search_leads_scoped('#' || v_orig_seq, true, 20);
  if v_count = 1 then
    raise notice 'LEAK|PASS|BG|identificador de un digito ("#%") por debajo del piso encuentra el lead propio', v_orig_seq;
  else
    raise notice 'LEAK|FAIL|BG|identificador propio "#%" no encontro el lead propio (id presente % veces, se esperaba 1)', v_orig_seq, v_count;
  end if;

  select count(*) filter (where id = v_l21) into v_count
    from public.search_leads_scoped('#' || v_l21_seq, true, 20);
  if v_count = 0 then
    raise notice 'LEAK|PASS|BG|el identificador de un lead ajeno ("#%") no elude el ambito del asesor', v_l21_seq;
  else
    raise notice 'LEAK|FAIL|BG|un asesor sin acceso encontro el lead ajeno por su identificador — el AND de p_own_only no alcanza a la rama de identificador';
  end if;

  select count(*) into v_count
    from public.search_leads_scoped('ab', true, 100);
  if v_count = 0 then
    raise notice 'LEAK|PASS|BG|un termino generico de 2 caracteres sin "#" sigue bloqueado por el piso: la excepcion no es una puerta general';
  else
    raise notice 'LEAK|FAIL|BG|"ab" (2 caracteres, sin "#") devolvio % filas: el piso de texto libre se aflojo', v_count;
  end if;

  perform set_config('request.jwt.claims', format('{"sub":"%s","role":"authenticated"}', v_laura), true);
  select count(*) filter (where id = v_l21) into v_count
    from public.search_leads_scoped('#' || v_l21_seq, false, 20);
  if v_count = 1 then
    raise notice 'LEAK|PASS|BG|el mismo identificador, sin recorte de ambito, si encuentra el lead ajeno — confirma que el 0 de arriba es el ambito y no un bypass roto';
  else
    raise notice 'LEAK|FAIL|BG|sin recorte de ambito "#%" no encontro el lead ajeno: el bypass de identificador esta roto', v_l21_seq;
  end if;
end;
$$;

-- ═══ CHAT · una ficha de chat no concede acceso a lo que su remitente no veia ═══
-- Incidente del 2026-09-04 (migraciones 20260904070000 / 080000 / 090000).
-- Cuatro cosas distintas, y las cuatro tienen que seguir siendo ciertas:
--   CHAT-1  el ataque falla: plantar una ficha apuntando a un evento/tarea
--           ajenos ya no se puede, y una ficha forjada de ANTES tampoco
--           concede nada (el chequeo tambien corre al leer -> es retroactivo)
--   CHAT-2  los tres caminos legitimos que 20260904060000 vino a abrir siguen
--           vivos, incluido el dificil: un evento 'private' posteado en un
--           grupo, resolviendo para OTRO miembro
--   CHAT-3  la agenda personal no hereda los eventos del chat
--   CHAT-4  reasignar una tarea no puede regalar lectura
--
-- Ids fijos de supabase/seed/ (NO se usan los tres eventos de UUID aleatorio
-- que hay en la base local: son residuo de verificaciones manuales, no del
-- seed). 009 Valeria hace de atacante: es la unica del seed sin membresia de
-- chat ni tareas propias.
--   evento victima  13000000-…-0022  'private', creado por Miguel (003)
--   tarea victima   19000000-…-0001  creada por Laura (002) para Miguel (003),
--                                    SIN ficha viva -> el caso que el indice
--                                    unico parcial de task_id no cubre

reset role;

-- La lista completa de eventos, tomada sin RLS, para el assert anti-deriva de
-- mas abajo: como `authenticated` es imposible enumerarlos, y justamente de eso
-- se trata.
create temp table _leak_chat_events on commit drop as
  select id from public.events where deleted_at is null;
grant select on _leak_chat_events to authenticated;

-- Ficha FORJADA plantada sin RLS a proposito: reproduce el estado en que
-- quedaria una base que ya vivio el agujero. Plantarla como `authenticated` ya
-- es imposible (eso es CHAT-1a); este fixture existe para probar que aunque la
-- fila EXISTA no alcanza (CHAT-1c).
insert into public.chat_conversations (id, kind, name, is_everyone, created_by)
values ('aaaa0000-0000-0000-0000-000000000001', 'group',
        'LEAK smoke: grupo del atacante (no persiste)', false,
        '00000000-0000-0000-0000-000000000009');
insert into public.chat_conversation_members (conversation_id, member_id)
values ('aaaa0000-0000-0000-0000-000000000001', '00000000-0000-0000-0000-000000000009'),
       ('aaaa0000-0000-0000-0000-000000000001', '00000000-0000-0000-0000-000000000005');
insert into public.chat_messages (id, conversation_id, sender_id, kind, event_id)
values ('bbbb0000-0000-0000-0000-000000000001',
        'aaaa0000-0000-0000-0000-000000000001',
        '00000000-0000-0000-0000-000000000009', 'event',
        '13000000-0000-0000-0000-000000000022');

set local role authenticated;

do $$
declare
  v_valeria constant uuid := '00000000-0000-0000-0000-000000000009';
  v_diego   constant uuid := '00000000-0000-0000-0000-000000000005';
  v_miguel  constant uuid := '00000000-0000-0000-0000-000000000003';
  v_sofia   constant uuid := '00000000-0000-0000-0000-000000000004';
  v_evt     constant uuid := '13000000-0000-0000-0000-000000000022';
  v_task    constant uuid := '19000000-0000-0000-0000-000000000001';
  v_conv_atacante constant uuid := 'aaaa0000-0000-0000-0000-000000000001';
  v_conv uuid; v_priv uuid; v_sel uuid; v_pub uuid; v_new_task uuid;
  v_count integer; v_vis text; v_drift integer; v_equipo uuid;
begin
  -- ── Guarda anti-vacuidad: sin esto, TODO lo de abajo pasaria por no
  --    encontrar nada. Mismo criterio que el bloque BG.
  perform set_config('request.jwt.claims', format('{"sub":"%s","role":"authenticated"}', v_miguel), true);
  select count(*) into v_count from public.events where id = v_evt;
  if v_count = 1 then
    raise notice 'LEAK|PASS|CHAT|fixture leida: el evento victima existe y su creador si lo ve — los asserts de abajo no corren en vacio';
  else
    raise notice 'LEAK|FAIL|CHAT|el evento victima 13000000-…-0022 no existe o su creador no lo ve: revisar el seed antes de creerle a este bloque';
  end if;

  -- ══════════ CHAT-1 · el ataque ══════════
  perform set_config('request.jwt.claims', format('{"sub":"%s","role":"authenticated"}', v_valeria), true);

  select count(*) into v_count from public.events where id = v_evt;
  if v_count = 0 then
    raise notice 'LEAK|PASS|CHAT-1|Valeria no ve el evento privado ajeno por la via normal (linea base del ataque)';
  else
    raise notice 'LEAK|FAIL|CHAT-1|Valeria ya veia el evento privado ajeno SIN atacar: la linea base esta rota';
  end if;

  begin
    insert into public.chat_messages (conversation_id, sender_id, kind, event_id)
    values (v_conv_atacante, v_valeria, 'event', v_evt);
    raise notice 'LEAK|FAIL|CHAT-1a|se pudo plantar una ficha apuntando a un evento ajeno — la escalada de 2026-09-04 esta reabierta';
  exception when insufficient_privilege then
    raise notice 'LEAK|PASS|CHAT-1a|plantar una ficha de EVENTO ajeno se rechaza con 42501';
  end;

  begin
    insert into public.chat_messages (conversation_id, sender_id, kind, task_id)
    values (v_conv_atacante, v_valeria, 'task', v_task);
    raise notice 'LEAK|FAIL|CHAT-1b|se pudo plantar una ficha apuntando a una tarea ajena — lectura Y escritura sobre esa tarea';
  exception when insufficient_privilege then
    raise notice 'LEAK|PASS|CHAT-1b|plantar una ficha de TAREA ajena se rechaza con 42501';
  end;

  -- Retroactividad: la ficha forjada de arriba YA EXISTE en la conversacion de
  -- Valeria y Diego. Si el chequeo viviera solo en el WITH CHECK del INSERT,
  -- los dos seguirian leyendo el evento para siempre.
  select count(*) into v_count from public.events where id = v_evt;
  if v_count = 0 then
    raise notice 'LEAK|PASS|CHAT-1c|una ficha forjada YA EXISTENTE no concede lectura a quien la planto (el chequeo tambien corre al leer)';
  else
    raise notice 'LEAK|FAIL|CHAT-1c|la ficha forjada preexistente sigue concediendo lectura: can_access_event no valida al remitente';
  end if;

  perform set_config('request.jwt.claims', format('{"sub":"%s","role":"authenticated"}', v_diego), true);
  select count(*) into v_count from public.events where id = v_evt;
  if v_count = 0 then
    raise notice 'LEAK|PASS|CHAT-1d|tampoco la concede al OTRO miembro de esa conversacion (el danio de una ficha forjada es cero, no solo para quien la puso)';
  else
    raise notice 'LEAK|FAIL|CHAT-1d|Diego lee el evento ajeno por la ficha que planto Valeria';
  end if;

  -- ══════════ CHAT-2 · los caminos legitimos ══════════
  perform set_config('request.jwt.claims', format('{"sub":"%s","role":"authenticated"}', v_miguel), true);
  v_conv := public.create_chat_conversation('group', 'LEAK smoke: grupo legitimo', array[v_sofia], false);

  v_priv := public.create_chat_event(v_conv, 'LEAK smoke private', null, now() + interval '1 day', null, null, array[]::uuid[]);
  v_sel  := public.create_chat_event(v_conv, 'LEAK smoke selected', null, now() + interval '1 day', null, null, array[v_sofia]);
  v_new_task := public.create_chat_task(v_conv, 'LEAK smoke tarea', null, null, v_sofia);

  select visibility::text into v_vis from public.events where id = v_priv;
  if v_vis = 'private' then
    raise notice 'LEAK|PASS|CHAT-2|create_chat_event sigue andando bajo SECURITY INVOKER y sigue naciendo private con nadie marcado';
  else
    raise notice 'LEAK|FAIL|CHAT-2|create_chat_event dio visibility=% en vez de private', v_vis;
  end if;

  -- El caso dificil, y la razon de ser de la ronda anterior: Sofia no es
  -- creadora, ni admin/owner, ni destinataria, y el evento es 'private'.
  perform set_config('request.jwt.claims', format('{"sub":"%s","role":"authenticated"}', v_sofia), true);
  select count(*) into v_count from public.events where id in (v_priv, v_sel);
  if v_count = 2 then
    raise notice 'LEAK|PASS|CHAT-2|un evento private y uno selected posteados en un grupo siguen resolviendo para OTRO miembro — el arreglo no cerro el caso legitimo';
  else
    raise notice 'LEAK|FAIL|CHAT-2|el arreglo rompio la ficha de evento en el chat: Sofia ve % de 2', v_count;
  end if;

  select count(*) into v_count from public.tasks where id = v_new_task;
  if v_count = 1 then
    raise notice 'LEAK|PASS|CHAT-2|la ficha de tarea sigue resolviendo para el otro miembro del grupo';
  else
    raise notice 'LEAK|FAIL|CHAT-2|el arreglo rompio la ficha de tarea en el chat';
  end if;

  -- No-reenvio: lo que Sofia alcanza SOLO por la ficha no lo puede republicar.
  -- Sin esto el permiso se encadena y borrar la ficha original no revoca nada.
  begin
    insert into public.chat_messages (conversation_id, sender_id, kind, event_id)
    values (v_conv, v_sofia, 'event', v_priv);
    raise notice 'LEAK|FAIL|CHAT-2|Sofia repostea un evento que solo alcanza POR la ficha: el permiso se encadena';
  exception when insufficient_privilege then
    raise notice 'LEAK|PASS|CHAT-2|quien solo alcanza el evento por la ficha no puede republicarlo (el permiso no se encadena)';
  end;

  -- El camino public, por el grupo real "Equipo completo" del seed.
  perform set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-000000000001","role":"authenticated"}', true);
  v_equipo := '17000000-0000-0000-0000-000000000001';
  v_pub := public.create_chat_event(
    v_equipo, 'LEAK smoke public', null, now() + interval '1 day', null, null,
    array(select cm.member_id from public.chat_conversation_members cm
           where cm.conversation_id = v_equipo
             and cm.member_id <> '00000000-0000-0000-0000-000000000001'::uuid));
  select visibility::text into v_vis from public.events where id = v_pub;
  perform set_config('request.jwt.claims', format('{"sub":"%s","role":"authenticated"}', v_valeria), true);
  select count(*) into v_count from public.events where id = v_pub;
  if v_vis = 'public' and v_count = 1 then
    raise notice 'LEAK|PASS|CHAT-2|el camino public (Equipo completo, todos marcados) sigue naciendo public y lo lee todo el equipo';
  else
    raise notice 'LEAK|FAIL|CHAT-2|el camino public se rompio: visibility=%, lecturas=%', v_vis, v_count;
  end if;

  -- ══════════ CHAT-3 · la agenda personal no hereda del chat ══════════
  perform set_config('request.jwt.claims', format('{"sub":"%s","role":"authenticated"}', v_sofia), true);
  select count(*) into v_count from public.events_agenda where id = v_priv;
  if v_count = 0 then
    raise notice 'LEAK|PASS|CHAT-3|un evento private de chat NO entra en la agenda personal de los demas miembros (events_agenda)';
  else
    raise notice 'LEAK|FAIL|CHAT-3|el evento private del chat aparece en el calendario de Sofia: "Solo vos lo ves en tu agenda" volvio a ser falso';
  end if;

  select count(*) into v_count from public.events where id = v_priv;
  if v_count = 1 then
    raise notice 'LEAK|PASS|CHAT-3|…y sin embargo su ficha en el chat sigue abriendo: events_agenda recorta la agenda, no la lectura';
  else
    raise notice 'LEAK|FAIL|CHAT-3|events_agenda se llevo puesta tambien la ficha del chat';
  end if;

  -- Anti-deriva: can_see_event_directly duplica a proposito cuatro de las cinco
  -- ramas de "events: leer" (medido: al reves cuesta 6,4x). Si esa policy se
  -- vuelve mas RESTRICTIVA y el helper no la sigue, la duplicacion pasa a dar
  -- falsos positivos, o sea un agujero. Esa direccion es la que se vigila.
  select count(*) into v_drift
    from _leak_chat_events le
   where public.can_see_event_directly(le.id)
     and not exists (select 1 from public.events e where e.id = le.id);
  if v_drift = 0 then
    raise notice 'LEAK|PASS|CHAT-3|can_see_event_directly sigue siendo un subconjunto de "events: leer" (sin deriva entre la policy y el helper)';
  else
    raise notice 'LEAK|FAIL|CHAT-3|% evento(s) pasan can_see_event_directly pero NO "events: leer": el helper quedo mas permisivo que la policy', v_drift;
  end if;

  -- ══════════ CHAT-4 · reasignar no regala lectura ══════════
  begin
    update public.tasks set assignee_id = v_valeria where id = v_new_task;
    raise notice 'LEAK|FAIL|CHAT-4|assignee_id volvio a ser escribible directo: reasignar regala lectura a cualquiera';
  exception when insufficient_privilege then
    raise notice 'LEAK|PASS|CHAT-4|un UPDATE directo de tasks.assignee_id se rechaza con 42501 (salio del GRANT de columna)';
  end;

  begin
    perform public.reassign_task(v_new_task, v_valeria);
    raise notice 'LEAK|FAIL|CHAT-4|reassign_task acepto a alguien de afuera de la conversacion';
  exception when insufficient_privilege then
    raise notice 'LEAK|PASS|CHAT-4|reassign_task rechaza a un responsable que no alcanza la tarea';
  end;

  perform public.reassign_task(v_new_task, v_miguel);
  select count(*) into v_count from public.tasks where id = v_new_task and assignee_id = v_miguel;
  if v_count = 1 then
    raise notice 'LEAK|PASS|CHAT-4|reassign_task si acepta a un miembro de la conversacion — la capacidad no se perdio, se encauzo';
  else
    raise notice 'LEAK|FAIL|CHAT-4|reassign_task no pudo reasignar a un miembro legitimo: se cerro de mas';
  end if;

  -- El indice unico parcial de task_id sigue siendo un invariante de MODELO
  -- (una ficha viva por tarea). No es un control de seguridad — durante el
  -- incidente fue lo unico que limito el alcance del ataque de tareas, y no lo
  -- cerro — pero si se cae, "de que mensaje salio esta tarea" deja de tener
  -- una sola respuesta.
  perform set_config('request.jwt.claims', format('{"sub":"%s","role":"authenticated"}', v_miguel), true);
  begin
    insert into public.chat_messages (conversation_id, sender_id, kind, task_id)
    values (v_conv, v_miguel, 'task', v_new_task);
    raise notice 'LEAK|FAIL|CHAT-4|se pudo crear una SEGUNDA ficha viva para la misma tarea: idx_chat_messages_task dejo de ser unico';
  exception when unique_violation then
    raise notice 'LEAK|PASS|CHAT-4|una segunda ficha viva para la misma tarea sigue dando 23505 (invariante del indice unico parcial)';
  end;
end;
$$;


reset role;

-- ═══ CHAT-5 · chat_unread_total() == SUM(unread_count) de chat_conversation_summaries ═══
-- El criterio de "no leido" esta escrito dos veces en SQL (la vista
-- 20260904040000 y la funcion 20260904100000), a proposito: la vista trae
-- cuatro LATERAL por conversacion para el listado completo, la funcion solo
-- necesita un entero para el badge del sidebar. Nada ata a las dos — si
-- alguna vez divergen, no rompe nada, solo miente el badge en silencio. Este
-- bloque las compara para cada perfil del seed.

do $$
declare
  v_profile record;
  v_total   integer;
  v_sum     integer;
  v_bad     text[] := '{}';
  v_checked integer := 0;
begin
  reset role;
  for v_profile in select id, full_name from public.profiles loop
    perform set_config('request.jwt.claims', format('{"sub":"%s","role":"authenticated"}', v_profile.id), true);
    set local role authenticated;

    select public.chat_unread_total() into v_total;
    select coalesce(sum(unread_count), 0) into v_sum from public.chat_conversation_summaries;

    reset role;
    v_checked := v_checked + 1;
    if v_total is distinct from v_sum then
      v_bad := v_bad || format('%s (total=%s, suma_vista=%s)', v_profile.full_name, v_total, v_sum);
    end if;
  end loop;

  if v_checked = 0 then
    raise notice 'LEAK|FAIL|CHAT-5|no hay perfiles en el seed: el assert no corrio en ningun caso real';
  elsif array_length(v_bad, 1) is null then
    raise notice 'LEAK|PASS|CHAT-5|chat_unread_total() coincide con SUM(unread_count) de chat_conversation_summaries para los % perfiles del seed', v_checked;
  else
    raise notice 'LEAK|FAIL|CHAT-5|diverge para: %', array_to_string(v_bad, '; ');
  end if;
end;
$$;

reset role;

-- ═══ CHAT-6 · el texto de assert_not_blocked() es carga estructural, no solo el codigo ═══
-- conversation-actions.ts#BLOCKED_MESSAGE compara este texto con === para
-- distinguir sus dos origenes posibles de 42501 (bloqueado vs. gate de rol
-- de is_everyone). Nada mas ataba las dos puntas -- este bloque si: si
-- alguien reescribe el mensaje (o el COMMENT ON FUNCTION que ahora lo
-- advierte, 20260904110000) sin tocar la constante de TS, esta asercion es
-- la que se pone en rojo en vez de que un bloqueado vuelva a leer el error
-- de "solo un admin" en silencio.

do $$
declare
  v_bloqueado constant uuid := '00000000-0000-0000-0000-000000000006';
  v_msg text;
  -- Copia deliberada de conversation-actions.ts#BLOCKED_MESSAGE. Mantener
  -- las dos en sincro a mano es la razon de ser de este bloque.
  v_expected constant text := 'Tu cuenta está bloqueada. Contacta al administrador.';
begin
  perform set_config('request.jwt.claims', format('{"sub":"%s","role":"authenticated"}', v_bloqueado), true);
  set local role authenticated;
  begin
    perform public.assert_not_blocked();
    raise notice 'LEAK|FAIL|CHAT-6|assert_not_blocked() no lanzo nada para un perfil bloqueado del seed (bloqueado@importadora.bo)';
  exception when insufficient_privilege then
    v_msg := sqlerrm;
    if v_msg = v_expected then
      raise notice 'LEAK|PASS|CHAT-6|el texto de assert_not_blocked() sigue coincidiendo con conversation-actions.ts#BLOCKED_MESSAGE';
    else
      raise notice 'LEAK|FAIL|CHAT-6|assert_not_blocked() cambio de texto sin actualizar BLOCKED_MESSAGE: recibido "%", se esperaba "%"', v_msg, v_expected;
    end if;
  end;
  reset role;
end;
$$;

reset role;

-- ═══ CHAT-7 · una tarea sin conversacion: reasignar sigue sin regalar lectura ═══
-- 20260905020000_standalone_tasks.sql. Una tarea puede nacer en la agenda, sin
-- chat, y ahi la validacion de 20260904090000 no tiene contra que correr: el
-- EXISTS sobre chat_messages da false, asi que solo calificaban el creador y
-- el responsable actual. Se abrio UNA rama nueva y este bloque vigila sus dos
-- bordes, que son los unicos lugares por donde podria conceder de mas:
--   CHAT-7a  el responsable actual NO puede pasarla a un tercero (no escribio
--            el contenido; repartirlo seria conceder lectura de lo ajeno)
--   CHAT-7b  el creador SI puede (desclasificacion de lo propio), y el destino
--            pasa a leerla de verdad -- la capacidad no quedo decorativa
--   CHAT-7c  el destino tiene que ser del equipo, activo y no bloqueado
--   CHAT-7d  EL LAVADO: borrar la ficha de una tarea nacida en el chat NO la
--            convierte en suelta, asi que su creador tampoco puede repartirla.
--            Es el borde que separa esta rama de una reapertura de la fuga.
--
-- Tarea suelta del seed 19000000-…-0001 (`supabase/seed/`): creada por Laura
-- (002) para Miguel (003), sin ficha. Ricardo (008) es el tercero legitimo
-- (activo, no bloqueado); Valeria (009) esta is_active = false y Pedro (006)
-- is_blocked = true, asi que los dos sirven de destino invalido.

do $$
declare
  v_laura   constant uuid := '00000000-0000-0000-0000-000000000002';
  v_miguel  constant uuid := '00000000-0000-0000-0000-000000000003';
  v_sofia   constant uuid := '00000000-0000-0000-0000-000000000004';
  v_pedro   constant uuid := '00000000-0000-0000-0000-000000000006';
  v_ricardo constant uuid := '00000000-0000-0000-0000-000000000008';
  v_valeria constant uuid := '00000000-0000-0000-0000-000000000009';
  v_task    constant uuid := '19000000-0000-0000-0000-000000000001';
  v_conv uuid; v_chat_task uuid; v_msg uuid; v_count integer;
begin
  set local role authenticated;

  -- Guarda anti-vacuidad: la fixture existe, no tiene ficha, y su creadora la ve.
  perform set_config('request.jwt.claims', format('{"sub":"%s","role":"authenticated"}', v_laura), true);
  select count(*) into v_count from public.tasks where id = v_task;
  if v_count = 1 and public.is_standalone_task(v_task) then
    raise notice 'LEAK|PASS|CHAT-7|fixture leida: la tarea suelta del seed existe, no tiene ficha y su creadora la ve — los asserts de abajo no corren en vacio';
  else
    raise notice 'LEAK|FAIL|CHAT-7|la tarea suelta 19000000-…-0001 no existe, no la ve su creadora, o dejo de ser suelta: revisar el seed antes de creerle a este bloque';
  end if;

  -- Linea base: un tercero no la alcanza por ninguna de las tres ramas.
  perform set_config('request.jwt.claims', format('{"sub":"%s","role":"authenticated"}', v_ricardo), true);
  select count(*) into v_count from public.tasks where id = v_task;
  if v_count = 0 then
    raise notice 'LEAK|PASS|CHAT-7|un tercero no lee una tarea suelta ajena (linea base: can_access_task es false sin ficha)';
  else
    raise notice 'LEAK|FAIL|CHAT-7|un tercero ya leia la tarea suelta ajena SIN reasignar: la linea base esta rota';
  end if;

  -- ══════════ CHAT-7a · el responsable actual no reparte lo que no escribio ══════════
  perform set_config('request.jwt.claims', format('{"sub":"%s","role":"authenticated"}', v_miguel), true);
  begin
    perform public.reassign_task(v_task, v_ricardo);
    raise notice 'LEAK|FAIL|CHAT-7a|el responsable actual pudo pasarle una tarea suelta a un tercero: la rama nueva concede lectura de contenido ajeno';
  exception when insufficient_privilege then
    raise notice 'LEAK|PASS|CHAT-7a|el responsable actual NO puede pasar una tarea suelta a un tercero (solo el creador, que la escribio)';
  end;

  -- Y alguien que no es ni creador ni responsable ni siquiera la alcanza.
  perform set_config('request.jwt.claims', format('{"sub":"%s","role":"authenticated"}', v_sofia), true);
  begin
    perform public.reassign_task(v_task, v_sofia);
    raise notice 'LEAK|FAIL|CHAT-7a|un ajeno pudo reasignar una tarea suelta que ni siquiera puede leer';
  exception when insufficient_privilege then
    raise notice 'LEAK|PASS|CHAT-7a|un ajeno no puede reasignar una tarea suelta (el permiso del llamante sigue siendo el de "tasks: editar")';
  end;

  -- ══════════ CHAT-7c · el destino tiene que ser del equipo ══════════
  perform set_config('request.jwt.claims', format('{"sub":"%s","role":"authenticated"}', v_laura), true);
  begin
    perform public.reassign_task(v_task, v_pedro);
    raise notice 'LEAK|FAIL|CHAT-7c|se pudo asignar una tarea suelta a un perfil BLOQUEADO';
  exception when insufficient_privilege then
    raise notice 'LEAK|PASS|CHAT-7c|un perfil bloqueado no puede ser responsable de una tarea suelta';
  end;
  begin
    perform public.reassign_task(v_task, v_valeria);
    raise notice 'LEAK|FAIL|CHAT-7c|se pudo asignar una tarea suelta a un perfil INACTIVO';
  exception when insufficient_privilege then
    raise notice 'LEAK|PASS|CHAT-7c|un perfil inactivo no puede ser responsable de una tarea suelta';
  end;

  -- ══════════ CHAT-7b · el creador si puede, y el destino pasa a leerla ══════════
  perform public.reassign_task(v_task, v_ricardo);
  select count(*) into v_count from public.tasks where id = v_task and assignee_id = v_ricardo;
  if v_count = 1 then
    raise notice 'LEAK|PASS|CHAT-7b|el creador de una tarea suelta si puede pasarla a un tercero — la capacidad existe, no quedo decorativa';
  else
    raise notice 'LEAK|FAIL|CHAT-7b|el creador no pudo reasignar su propia tarea suelta: se cerro de mas';
  end if;

  perform set_config('request.jwt.claims', format('{"sub":"%s","role":"authenticated"}', v_ricardo), true);
  select count(*) into v_count from public.tasks where id = v_task;
  if v_count = 1 then
    raise notice 'LEAK|PASS|CHAT-7b|…y el nuevo responsable la lee de verdad (rama assignee_id de "tasks: leer")';
  else
    raise notice 'LEAK|FAIL|CHAT-7b|el nuevo responsable no lee la tarea que le acaban de asignar';
  end if;

  -- ══════════ CHAT-7d · el lavado por delete_chat_message ══════════
  -- Una tarea nacida en el chat cuya ficha se borra NO pasa a ser suelta. Si
  -- pasara, borrar la ficha seria el paso de lavado que le permite al creador
  -- repartir a un tercero un titulo que el prototipo precarga con el TEXTO del
  -- mensaje -- justo lo que "tasks: leer" evita al no tener rama admin/owner.
  perform set_config('request.jwt.claims', format('{"sub":"%s","role":"authenticated"}', v_miguel), true);
  v_conv := public.create_chat_conversation('group', 'LEAK smoke: grupo del lavado', array[v_sofia], false);
  v_chat_task := public.create_chat_task(v_conv, 'LEAK smoke tarea que cita un DM', null, now(), v_sofia);
  select id into v_msg from public.chat_messages where task_id = v_chat_task and deleted_at is null;
  perform public.delete_chat_message(v_msg);

  if not public.is_standalone_task(v_chat_task) then
    raise notice 'LEAK|PASS|CHAT-7d|borrar la ficha NO convierte una tarea de chat en suelta (is_standalone_task no filtra por deleted_at)';
  else
    raise notice 'LEAK|FAIL|CHAT-7d|delete_chat_message lavo una tarea de chat en suelta: is_standalone_task volvio a filtrar por deleted_at';
  end if;

  begin
    perform public.reassign_task(v_chat_task, v_ricardo);
    raise notice 'LEAK|FAIL|CHAT-7d|el creador repartio una tarea NACIDA EN EL CHAT a alguien de afuera tras borrar la ficha: la fuga de 20260904090000 esta reabierta por la puerta de al lado';
  exception when insufficient_privilege then
    raise notice 'LEAK|PASS|CHAT-7d|tras borrar la ficha, el creador TAMPOCO puede repartir una tarea de chat a un tercero';
  end;
end;
$$;

reset role;

-- ═══ CHAT-8 · renombrar un grupo no se cuela sobre "Equipo completo" ═══
-- 20260905030000 agrego `AND NOT is_everyone` al WITH CHECK de
-- "chat_conversations: editar". Antes de ese archivo, el creador de "Equipo
-- completo" (Carlos, owner) podia renombrarla igual que cualquier otro grupo
-- suyo -- el gate de rol de 20260904020000 protegia el SLOT unico, no el
-- NOMBRE de la fila una vez que ya existia. Ids del seed
-- (supabase/seed/09_chat.sql): "Equipo completo" = 17000000-...-0001
-- (is_everyone, creada por Carlos); "Comercial" = 17000000-...-0002 (grupo
-- normal, creada por Laura, admin).
do $$
declare
  v_carlos constant uuid := '00000000-0000-0000-0000-000000000001';
  v_laura  constant uuid := '00000000-0000-0000-0000-000000000002';
  v_equipo constant uuid := '17000000-0000-0000-0000-000000000001';
  v_comercial constant uuid := '17000000-0000-0000-0000-000000000002';
  v_name   text;
  v_count  integer;
begin
  set local role authenticated;

  -- ══════════ CHAT-8a · ni el creador ni el owner alcanzan si is_everyone ══════════
  perform set_config('request.jwt.claims', format('{"sub":"%s","role":"authenticated"}', v_carlos), true);
  begin
    update public.chat_conversations set name = 'Equipo (secuestrado)' where id = v_equipo;
    raise notice 'LEAK|FAIL|CHAT-8a|Carlos (creador Y owner de Equipo completo) pudo renombrarla: is_everyone dejo de proteger la fila';
  exception when insufficient_privilege then
    raise notice 'LEAK|PASS|CHAT-8a|ni ser el creador ni ser owner alcanza para renombrar Equipo completo';
  end;

  -- ══════════ CHAT-8b · el camino legitimo sigue abierto (control positivo) ══════════
  perform set_config('request.jwt.claims', format('{"sub":"%s","role":"authenticated"}', v_laura), true);
  update public.chat_conversations set name = 'Comercial (renombrado)' where id = v_comercial;
  select name into v_name from public.chat_conversations where id = v_comercial;
  if v_name = 'Comercial (renombrado)' then
    raise notice 'LEAK|PASS|CHAT-8b|la creadora de un grupo normal (Laura, admin) todavia puede renombrarlo -- el cierre de CHAT-8a no se llevo puesto el caso legitimo';
  else
    raise notice 'LEAK|FAIL|CHAT-8b|renombrar un grupo normal desde su propia creadora dejo de funcionar: se cerro de mas';
  end if;

  -- ══════════ CHAT-8c · miembro sin ser el creador, ni siquiera el owner ══════════
  perform set_config('request.jwt.claims', format('{"sub":"%s","role":"authenticated"}', v_carlos), true);
  update public.chat_conversations set name = 'Comercial (hijack)' where id = v_comercial;
  get diagnostics v_count = row_count;
  if v_count = 0 then
    raise notice 'LEAK|PASS|CHAT-8c|Carlos (miembro de Comercial pero no su creador, aunque es owner) no puede renombrarlo -- USING no se aflojo';
  else
    raise notice 'LEAK|FAIL|CHAT-8c|un miembro que no es el creador pudo renombrar el grupo: USING dejo de exigir created_by = auth.uid()';
  end if;
end;
$$;

reset role;

-- ═══ CHAT-9 · referenciar un lead en el chat NO da acceso derivado (20260905040000) ═══
-- A diferencia de event/task (arriba), acá NO hay mitad (C): ningún
-- can_access_lead deriva de "sos miembro de la conversación". El único gate
-- es (A), al escribir (can_see_lead_directly), y la lectura de la ficha pasa
-- entera por la RLS normal de leads_safe -- sin excepción. Ids del seed
-- (supabase/seed/04_crm.sql): created_by cicla por índice `1 + (i % 6)` sobre
-- [003,004,005,008,009,001], así que i=1 (creado por Sofía/004) es "ajeno"
-- para Valeria, e i=4 (creado por Valeria/009, dueña vía
-- trg_create_lead_owner_advisor) es su propio lead.
reset role;
do $$
declare
  v_valeria constant uuid := '00000000-0000-0000-0000-000000000009';
  v_diego   constant uuid := '00000000-0000-0000-0000-000000000005';
  v_conv_atacante constant uuid := 'aaaa0000-0000-0000-0000-000000000001';
  v_lead_ajeno  constant uuid := 'c0000000-0000-0000-0000-000000000001';
  v_lead_propio constant uuid := 'c0000000-0000-0000-0000-000000000004';
  v_count integer;
begin
  set local role authenticated;
  perform set_config('request.jwt.claims', format('{"sub":"%s","role":"authenticated"}', v_valeria), true);

  -- ══════════ CHAT-9a · no se puede plantar una ficha de un lead ajeno ══════════
  begin
    insert into public.chat_messages (conversation_id, sender_id, kind, lead_id)
    values (v_conv_atacante, v_valeria, 'lead', v_lead_ajeno);
    raise notice 'LEAK|FAIL|CHAT-9a|Valeria planto una ficha apuntando al lead de Sofia sin tener can_access_lead sobre el';
  exception when insufficient_privilege then
    raise notice 'LEAK|PASS|CHAT-9a|plantar una ficha de LEAD ajeno se rechaza con 42501 (can_see_lead_directly)';
  end;

  -- ══════════ CHAT-9b · control positivo: referenciar el lead PROPIO sigue andando ══════════
  begin
    insert into public.chat_messages (conversation_id, sender_id, kind, lead_id)
    values (v_conv_atacante, v_valeria, 'lead', v_lead_propio);
    raise notice 'LEAK|PASS|CHAT-9b|Valeria referencia su propio lead sin problema -- el gate (A) no se paso de restrictivo';
  exception when others then
    raise notice 'LEAK|FAIL|CHAT-9b|referenciar el lead PROPIO fallo (%): can_see_lead_directly quedo mas angosto que can_access_lead', sqlstate;
  end;

  -- ══════════ CHAT-9c · lo central: ser miembro de la conversación NO da acceso al lead ══════════
  -- La ficha de CHAT-9b ya esta plantada, legitima, en una conversacion de la
  -- que Diego tambien es miembro. Si existiera una mitad (C) como la de
  -- event/task, Diego heredaria lectura del lead de Valeria por estar en el
  -- mismo chat -- y eso es exactamente lo que este diseño decide NO hacer.
  perform set_config('request.jwt.claims', format('{"sub":"%s","role":"authenticated"}', v_diego), true);
  select count(*) into v_count from public.leads_safe where id = v_lead_propio;
  if v_count = 0 then
    raise notice 'LEAK|PASS|CHAT-9c|Diego (mero miembro de la conversacion) NO ve el lead de Valeria referenciado ahi -- no hay acceso derivado del chat';
  else
    raise notice 'LEAK|FAIL|CHAT-9c|Diego lee el lead de Valeria solo por compartir una conversacion con una ficha que lo referencia -- se coló una rama derivada';
  end if;
end;
$$;

reset role;

-- ═══ CHAT-10 · referenciar vehículo/cotización: solo existencia (no hay scope que estrechar) ═══
-- vehicles/quotes son de lectura abierta a cualquier autenticado
-- ("vehicles: leer todos autenticado" / "quotes: leer" USING (true)) -- acá
-- NO hay nada que testear del estilo CHAT-9c (Diego ya podía leer cualquier
-- vehículo/cotización sin pasar por el chat). Lo único que puede fallar es el
-- chequeo de existencia/no-borrado. Vehículo 12 (`d0000000-...-0012`) es de
-- los 4 con `deleted_at` seteado en el seed (03_inventario.sql).
do $$
declare
  v_valeria constant uuid := '00000000-0000-0000-0000-000000000009';
  v_conv_atacante constant uuid := 'aaaa0000-0000-0000-0000-000000000001';
  v_vehicle_borrado constant uuid := 'd0000000-0000-0000-0000-000000000012';
  v_vehicle_ok      constant uuid := 'd0000000-0000-0000-0000-000000000001';
  v_quote_ok        constant uuid := 'f0000000-0000-0000-0000-000000000001';
begin
  set local role authenticated;
  perform set_config('request.jwt.claims', format('{"sub":"%s","role":"authenticated"}', v_valeria), true);

  -- ══════════ CHAT-10a · un vehículo soft-deleted no se puede referenciar ══════════
  begin
    insert into public.chat_messages (conversation_id, sender_id, kind, vehicle_id)
    values (v_conv_atacante, v_valeria, 'vehicle', v_vehicle_borrado);
    raise notice 'LEAK|FAIL|CHAT-10a|se pudo plantar una ficha de un vehiculo con deleted_at seteado';
  exception when insufficient_privilege then
    raise notice 'LEAK|PASS|CHAT-10a|referenciar un vehiculo soft-deleted se rechaza con 42501 (can_see_vehicle_directly)';
  end;

  -- ══════════ CHAT-10b · control positivo: cualquier vehículo vivo, sin scope ══════════
  begin
    insert into public.chat_messages (conversation_id, sender_id, kind, vehicle_id)
    values (v_conv_atacante, v_valeria, 'vehicle', v_vehicle_ok);
    raise notice 'LEAK|PASS|CHAT-10b|Valeria referencia un vehiculo que no le pertenece sin problema -- vehicles es de lectura abierta, por diseño';
  exception when others then
    raise notice 'LEAK|FAIL|CHAT-10b|referenciar un vehiculo vivo cualquiera fallo (%): el gate se paso de restrictivo', sqlstate;
  end;

  -- ══════════ CHAT-10c · control positivo: cualquier cotización, sin scope ══════════
  begin
    insert into public.chat_messages (conversation_id, sender_id, kind, quote_id)
    values (v_conv_atacante, v_valeria, 'quote', v_quote_ok);
    raise notice 'LEAK|PASS|CHAT-10c|Valeria referencia una cotizacion que no le pertenece sin problema -- quotes es de lectura abierta, por diseño';
  exception when others then
    raise notice 'LEAK|FAIL|CHAT-10c|referenciar una cotizacion cualquiera fallo (%): el gate se paso de restrictivo', sqlstate;
  end;
end;
$$;

reset role;

-- ═══ CHAT-11 · responder a un mensaje NO puede citar otra conversación (20260905050000) ═══
-- La trampa de este prompt: reply_to_message_id es una FK que no pasa por
-- RLS. Sin reply_target_in_conversation() en el WITH CHECK, cualquier
-- miembro de SU PROPIA conversación podría insertar una respuesta cuyo
-- puntero apunte a un mensaje de una conversación AJENA -- y la cita
-- renderizaría ese contenido a todos los miembros de la suya.
-- Mensaje ajeno real del seed (09_chat.sql): 18000000-…-0013 (Directo
-- admin↔bloqueado, conversación 17000000-…-0005) -- Valeria no es miembro de
-- esa conversación. Grupo propio de Valeria: el fixture
-- aaaa0000-…-0001 ("LEAK smoke: grupo del atacante", creado más arriba en
-- este archivo), con el mensaje bbbb0000-…-0001 (kind = 'event') ya plantado
-- ahí.
do $$
declare
  v_valeria      constant uuid := '00000000-0000-0000-0000-000000000009';
  v_conv_propio  constant uuid := 'aaaa0000-0000-0000-0000-000000000001';
  v_msg_propio   constant uuid := 'bbbb0000-0000-0000-0000-000000000001';
  v_msg_ajeno    constant uuid := '18000000-0000-0000-0000-000000000013';
begin
  set local role authenticated;
  perform set_config('request.jwt.claims', format('{"sub":"%s","role":"authenticated"}', v_valeria), true);

  -- ══════════ CHAT-11a · citar un mensaje de OTRA conversación se rechaza ══════════
  begin
    insert into public.chat_messages (conversation_id, sender_id, kind, body, reply_to_message_id)
    values (v_conv_propio, v_valeria, 'text', 'cita cruzada', v_msg_ajeno);
    raise notice 'LEAK|FAIL|CHAT-11a|Valeria pudo citar un mensaje de una conversación de la que no es miembro -- la cita filtraría ese contenido a todo su grupo';
  exception when insufficient_privilege then
    raise notice 'LEAK|PASS|CHAT-11a|citar un mensaje de otra conversación se rechaza con 42501 (reply_target_in_conversation)';
  end;

  -- ══════════ CHAT-11b · control positivo: responder dentro de la MISMA conversación ══════════
  begin
    insert into public.chat_messages (conversation_id, sender_id, kind, body, reply_to_message_id)
    values (v_conv_propio, v_valeria, 'text', 'respondiendo bien', v_msg_propio);
    raise notice 'LEAK|PASS|CHAT-11b|responder a un mensaje de la MISMA conversación sigue funcionando -- el gate no se pasó de restrictivo';
  exception when others then
    raise notice 'LEAK|FAIL|CHAT-11b|responder dentro de la misma conversación falló (%): reply_target_in_conversation quedó más angosto de lo debido', sqlstate;
  end;
end;
$$;

reset role;

-- ══════════ CHAT-11c · una respuesta no puede citarse a sí misma (CHECK, no RLS) ══════════
-- Corre SIN `set local role authenticated` a propósito: como dueño de la
-- tabla (sin RLS de por medio, mismo motivo que el resto del archivo cuando
-- planta fixtures), lo único que puede rechazar esta fila es
-- chat_messages_reply_not_self_chk. Probarlo como `authenticated` no
-- serviría: reply_target_in_conversation() nunca puede ver una fila que
-- todavía se está insertando, así que una autocita ya se rechazaría por RLS
-- (42501) ANTES de llegar al CHECK -- confirmaría que la autocita falla,
-- pero no que el CHECK específicamente esté activo. Este bloque aísla la
-- constraint sacando esa otra causa de en medio.
do $$
declare
  v_valeria     constant uuid := '00000000-0000-0000-0000-000000000009';
  v_conv_propio constant uuid := 'aaaa0000-0000-0000-0000-000000000001';
  v_self_id     constant uuid := 'cccc0000-0000-0000-0000-000000000001';
begin
  begin
    insert into public.chat_messages (id, conversation_id, sender_id, kind, body, reply_to_message_id)
    values (v_self_id, v_conv_propio, v_valeria, 'text', 'auto-cita', v_self_id);
    raise notice 'LEAK|FAIL|CHAT-11c|un mensaje pudo citarse a sí mismo -- chat_messages_reply_not_self_chk no está activo';
  exception when check_violation then
    raise notice 'LEAK|PASS|CHAT-11c|un mensaje no puede citarse a sí mismo (chat_messages_reply_not_self_chk)';
  end;
end;
$$;

reset role;

-- ═══════════════════════════════════════════════════════════════════════
-- CHAT-12 · la señal en vivo de las fichas reparte SOLO a la conversación
-- ═══════════════════════════════════════════════════════════════════════
-- Desde 20260908140000 el estado de una ficha de evento/tarea se refresca en
-- vivo. La vía obvia — publicar `events` y `tasks` en `supabase_realtime` —
-- se descartó porque `postgres_changes` reparte según la RLS de ESA tabla, y
-- la de events/tasks es mucho más ancha que "los miembros de esta
-- conversación". En su lugar la señal viaja por un UPDATE del `chat_messages`
-- que ancla la ficha, tabla ya publicada y con el reparto correcto.
--
-- Estos asserts fijan esa decisión. El reparto de realtime se comprueba con
-- el MISMO chequeo que hace walrus por suscriptor
-- (`realtime.build_prepared_statement_sql`): un
-- `select exists(select 1 from <tabla> where <pk> = <valor>)` bajo el rol y
-- los claims de esa sesión. Si eso da false, ese suscriptor no recibe nada.
create or replace function pg_temp.walrus_entregaria(p_tbl text, p_id uuid, p_uid uuid)
returns boolean language plpgsql as $$
declare r boolean;
begin
  perform set_config('role', 'authenticated', true);
  perform set_config('request.jwt.claims', json_build_object('sub', p_uid, 'role', 'authenticated')::text, true);
  execute format('select exists(select 1 from public.%I where id = %L)', p_tbl, p_id) into r;
  perform set_config('role', null, true);
  return r;
end $$;

do $$
declare
  -- Ficha de tarea del seed (supabase/seed/09_chat.sql): la tarea
  -- "Preparar reporte mensual de ventas" posteada en un grupo de 4.
  v_msg        constant uuid := '18000000-0000-0000-0000-000000000006';
  v_task       constant uuid := '19000000-0000-0000-0000-000000000004';
  v_conv       constant uuid := '17000000-0000-0000-0000-000000000002';
  v_responsable constant uuid := '00000000-0000-0000-0000-000000000002';
  -- Miembro de la conversación que NO es creador ni responsable: alcanza la
  -- ficha solo por `can_access_task`. Es el suscriptor que TIENE que recibir.
  v_miembro    constant uuid := '00000000-0000-0000-0000-000000000003';
  -- Valeria: no es miembro de esa conversación. No tiene que recibir nada.
  v_ajeno      constant uuid := '00000000-0000-0000-0000-000000000009';
  -- Ficha de EVENTO del seed, en otro hilo: la usa CHAT-12e para medir el
  -- reparto de la via descartada donde de verdad se abre.
  v_evento       constant uuid := '13000000-0000-0000-0000-000000000002';
  v_conv_evento  constant uuid := '17000000-0000-0000-0000-000000000003';
  v_miembros   int;
  v_antes      timestamptz;
  v_despues    timestamptz;
  v_n          int;
begin
  -- ══════════ CHAT-12 · fixture ══════════
  select count(*) into v_n
    from public.chat_messages m
   where m.id = v_msg and m.task_id = v_task and m.conversation_id = v_conv
     and m.deleted_at is null;
  if v_n = 1 then
    raise notice 'LEAK|PASS|CHAT-12|fixture leida: la ficha de tarea del seed existe y esta viva — los asserts de abajo no corren en vacio';
  else
    raise notice 'LEAK|FAIL|CHAT-12|la ficha 18000000-…-0006 no existe o no apunta a la tarea esperada: revisar el seed antes de creerle a este bloque';
    return;
  end if;

  -- ══════════ CHAT-12a · events/tasks siguen FUERA de la publicación ══════════
  -- Es el assert que impide que alguien "arregle" esto en el futuro por la
  -- vía descartada sin volver a discutirla.
  select count(*) into v_n
    from pg_publication_tables
   where pubname = 'supabase_realtime'
     and schemaname = 'public'
     and tablename in ('events', 'tasks');
  if v_n = 0 then
    raise notice 'LEAK|PASS|CHAT-12a|events/tasks siguen fuera de supabase_realtime: la señal de ficha no se reparte por la RLS de esas tablas';
  else
    raise notice 'LEAK|FAIL|CHAT-12a|% tabla(s) de events/tasks entraron a supabase_realtime: el reparto de la señal ya no es la conversacion (ver 20260908140000)', v_n;
  end if;

  -- ══════════ CHAT-12b · el trigger existe y marca la ficha ══════════
  select updated_at into v_antes from public.chat_messages where id = v_msg;

  set local role authenticated;
  perform set_config('request.jwt.claims', format('{"sub":"%s","role":"authenticated"}', v_responsable), true);
  update public.tasks set status = 'completed' where id = v_task;
  reset role;
  perform set_config('request.jwt.claims', null, true);

  select updated_at into v_despues from public.chat_messages where id = v_msg;
  if v_despues > v_antes then
    raise notice 'LEAK|PASS|CHAT-12b|marcar la tarea hecha marca el chat_messages que ancla la ficha (trg_tasks_touch_chat_ficha)';
  else
    raise notice 'LEAK|FAIL|CHAT-12b|cambiar el estado de la tarea NO toco la ficha: la ficha del chat se queda vieja hasta un refresh manual';
  end if;

  -- ══════════ CHAT-12c/d · el reparto de esa señal ES la conversacion ══════════
  if pg_temp.walrus_entregaria('chat_messages', v_msg, v_miembro) then
    raise notice 'LEAK|PASS|CHAT-12c|un miembro que alcanza la tarea SOLO por la ficha si recibe la señal (walrus le entrega el UPDATE de chat_messages)';
  else
    raise notice 'LEAK|FAIL|CHAT-12c|un miembro de la conversacion NO recibe la señal: la ficha no se actualiza para el, la feature no sirve';
  end if;

  if pg_temp.walrus_entregaria('chat_messages', v_msg, v_ajeno) then
    raise notice 'LEAK|FAIL|CHAT-12d|un NO miembro recibe la señal de una ficha ajena: el reparto se paso de ancho';
  else
    raise notice 'LEAK|PASS|CHAT-12d|un NO miembro no recibe nada — el reparto es exactamente la conversacion, ni uno mas';
  end if;

  -- ══════════ CHAT-12e · la via descartada habria repartido MAS ancho ══════════
  -- No es una fuga (walrus aplica la misma policy de SELECT, asi que nadie
  -- recibe una fila que no pudiera consultar por su cuenta), pero fija con un
  -- numero por que se eligio la otra. Se mide sobre una ficha de EVENTO, no de
  -- tarea: "tasks: leer" ya es casi tan angosta como la conversacion
  -- (responsable/creador/can_access_task), asi que ahi el hueco no se ve. El
  -- hueco esta en "events: leer", que suma las ramas admin/owner,
  -- visibility='public' y event_recipients — ninguna de las tres tiene nada
  -- que ver con quien esta en el hilo.
  select count(*) into v_n
    from public.profiles p
   where p.is_active and pg_temp.walrus_entregaria('events', v_evento, p.id);
  select count(*) into v_miembros
    from public.chat_conversation_members where conversation_id = v_conv_evento;
  if v_n > v_miembros then
    raise notice 'LEAK|PASS|CHAT-12e|publicar events habria despachado esta ficha a % sesion(es) vs. % miembro(s) del hilo — el motivo del trigger, medido',
      v_n, v_miembros;
  else
    raise notice 'LEAK|PASS|CHAT-12e|publicar events habria despachado a % vs. % miembros: en esta base el hueco no se abre, pero la razon estructural (ramas admin/owner, public y recipients de "events: leer") sigue en pie',
      v_n, v_miembros;
  end if;

  -- ══════════ CHAT-12f · el borrado suave NO se despacha (limite conocido) ══════════
  -- Fijado a proposito: walrus re-consulta la fila por PK bajo la RLS del
  -- suscriptor, y toda policy de este repo exige deleted_at IS NULL. Si algun
  -- dia esto pasa a PASS-al-reves, es que alguien aflojo un `deleted_at IS
  -- NULL` en una policy de lectura — mucho mas grave que la ficha vieja.
  update public.tasks set deleted_at = now() where id = v_task;
  if pg_temp.walrus_entregaria('tasks', v_task, v_responsable)
     or pg_temp.walrus_entregaria('tasks', v_task, v_miembro) then
    raise notice 'LEAK|FAIL|CHAT-12f|una tarea borrada en suave sigue siendo legible por alguien: alguna policy perdio su deleted_at IS NULL';
  else
    raise notice 'LEAK|PASS|CHAT-12f|una tarea borrada en suave no la lee nadie — por eso el borrado NO se puede notificar por postgres_changes (limite documentado en 20260908140000)';
  end if;
end;
$$;

reset role;

-- ═══ WEB · el schema web no filtra el margen de la fórmula de precio público ═══
-- docs/precio-publico.md §9.2, Red 2 — la propiedad que el catálogo congelado
-- de sql-parity (Red 1, test/sql-parity/web-price-leak.sql-parity.test.ts) NO
-- puede ver: qué alcanza a leer `anon` EN RUNTIME. `pg_get_viewdef()` no pide
-- permisos (§2.1) y `anon` tiene USAGE sobre `web`, así que todo lo que esté
-- escrito en el cuerpo de una vista está publicado, sea o no columna del
-- SELECT final.
do $$
declare
  v_view          text;
  v_def           text;
  v_bad           text[] := '{}';
  v_col           text;
  v_count         integer;
  v_formula_cols  text[];
  v_slack_cols    text[];
begin
  reset role;

  -- 1. Ningún coeficiente de fórmula (columnas quote_% de app_settings,
  -- salvo los dos tipos de cambio que el sello de §5.3 SÍ nombra a
  -- propósito: son "los dos tipos de cambio que cualquiera conoce", no un
  -- coeficiente) ni el nombre de ninguna columna price_range_slack_% (la
  -- holgura) puede aparecer en el cuerpo de ninguna de las 4 vistas.
  select array_agg(column_name order by column_name) into v_formula_cols
    from information_schema.columns
   where table_schema = 'public' and table_name = 'app_settings'
     and column_name like 'quote\_%' escape '\'
     and column_name not in ('quote_blue_dollar', 'quote_official_dollar');

  select array_agg(column_name order by column_name) into v_slack_cols
    from information_schema.columns
   where table_schema = 'public' and table_name = 'web_settings'
     and column_name like 'price\_range\_slack\_%' escape '\';

  foreach v_view in array array['vehiculos_usa','vehiculos_china','vehiculos_oficina','vehiculos']
  loop
    select pg_get_viewdef(('web.' || v_view)::regclass, true) into v_def;
    foreach v_col in array (v_formula_cols || v_slack_cols)
    loop
      if v_def ilike ('%' || v_col || '%') then
        v_bad := v_bad || (v_view || '.' || v_col);
      end if;
    end loop;
  end loop;
  if array_length(v_bad, 1) is null then
    raise notice 'LEAK|PASS|WEB|ninguna de las 4 vistas de web menciona un coeficiente de formula ni la holgura en su cuerpo (pg_get_viewdef, como lo leeria anon)';
  else
    raise notice 'LEAK|FAIL|WEB|coeficiente de formula u holgura expuestos en el cuerpo de una vista: %', v_bad;
  end if;

  -- 2. anon no puede leer directo ninguna de las 5 tablas base: las tres de
  -- vehiculos, mas app_settings y quote_formula_versions (que hoy tienen su
  -- propia policy "TO authenticated" — bien, pero eso no es razon para no
  -- fijarlo el dia que el sitio dependa de que siga siendo asi).
  v_bad := '{}';
  foreach v_view in array array['catalog_vehicles','office_vehicles','vehicles','app_settings','quote_formula_versions']
  loop
    begin
      execute 'set local role anon';
      execute format('select count(*) from public.%I', v_view) into v_count;
      v_bad := v_bad || v_view;
    exception when others then
      null;  -- se esperaba que falle por permisos
    end;
    execute 'set local role postgres';
  end loop;
  if array_length(v_bad, 1) is null then
    raise notice 'LEAK|PASS|WEB|anon no puede leer directo ninguna de las 5 tablas base (catalog_vehicles, office_vehicles, vehicles, app_settings, quote_formula_versions)';
  else
    raise notice 'LEAK|FAIL|WEB|anon pudo leer directo: %', v_bad;
  end if;
end;
$$;

reset role;

-- ═══ F6 · _vehicle_field_is_set() ya no es un oráculo de dato para authenticated,
-- y anon no tiene EXECUTE pese al REVOKE … FROM PUBLIC de 20261001160000 ═══
-- Cerrado en 20261001170000 (fix sobre A5b, sin editar la migración ya
-- aplicada): la función pasó de SECURITY DEFINER sin chequeo de alcance a
-- SECURITY INVOKER, así que ahora es la RLS de vehicle_transport/vehicles la
-- que decide qué ve cada llamante — igual que si consultara esas tablas
-- directo. Antes, cualquier authenticated podía invocarla con un
-- p_vehicle_id arbitrario y aprender si ese vehículo tenía un dato cargado,
-- sin tener logistics.read.all ni can_access_vehicle_logistics().
do $$
declare
  v_diego  constant uuid := '00000000-0000-0000-0000-000000000005';
  v_vid    uuid;
  v_res    boolean;
  v_ok     boolean;
begin
  -- Vehículo con transport.carrier CARGADO (para que un resultado 'true'
  -- filtrado sería inequívocamente una fuga, no un falso negativo), que
  -- Diego (asesor3) no registró, no tiene como lead vigente ni por
  -- vehicle_leads — así que hoy no puede leer su vehicle_transport.
  reset role;
  select v.id into v_vid
    from public.vehicles v
    join public.vehicle_transport vt on vt.vehicle_id = v.id
   where v.deleted_at is null
     and vt.carrier_company_id is not null
     and v.created_by <> v_diego
     and v.current_lead_id is null
     and not exists (
       select 1 from public.vehicle_leads vl
        where vl.vehicle_id = v.id and vl.is_active
          and vl.lead_id in (select id from public.leads)
     )
   limit 1;
  execute 'set local role authenticated';

  -- anon: ni el GRANT (REVOKE … FROM PUBLIC no alcanzaba, pg_default_acl sí
  -- le daba EXECUTE) ni el resultado deberían sobrevivir.
  begin
    execute 'set local role anon';
    perform public._vehicle_field_is_set(v_vid, 'transport.carrier');
    v_ok := false;
  exception when insufficient_privilege then
    v_ok := true;
  end;
  execute 'set local role authenticated';
  if v_ok then
    raise notice 'LEAK|PASS|F6|anon no tiene EXECUTE sobre _vehicle_field_is_set (42501)';
  else
    raise notice 'LEAK|FAIL|F6|anon pudo ejecutar _vehicle_field_is_set — pg_default_acl sigue dando EXECUTE pese al REVOKE';
  end if;

  -- Diego, sobre un vehículo cuya logística no puede leer y que SÍ tiene el
  -- dato cargado (carrier_company_id not null): antes del fix, SECURITY
  -- DEFINER bypaseaba la RLS de vehicle_transport y le devolvía 'true' igual
  -- — el oráculo. Ahora, como INVOKER, la RLS de vehicle_transport no le deja
  -- ver la fila, así que da 'false': el mismo resultado que tendría
  -- consultando vehicle_transport directo, no la verdad del dato.
  perform set_config('request.jwt.claims', format('{"sub":"%s","role":"authenticated"}', v_diego), true);
  select public._vehicle_field_is_set(v_vid, 'transport.carrier') into v_res;
  if v_res = false then
    raise notice 'LEAK|PASS|F6|un asesor sin acceso a la logística de ese vehículo no distingue "dato no cargado" de "no puedo verlo" — ambos dan false, pese a que el dato SÍ está cargado';
  else
    raise notice 'LEAK|FAIL|F6|un asesor sin acceso igual vio que transport.carrier está cargado: %', v_res;
  end if;
end;
$$;

reset role;

-- ═══ F7 · Las concesiones del flujo de vehículos (A7) no tienen puerta lateral ═══
-- 20261002110000 (docs/repuestos-y-flujos.md §4.2): las dos tablas puente
-- deciden QUIÉN mueve vehículos por una fase o una transición. Su única
-- puerta de escritura son set_vehicle_state_allowed_roles() y
-- set_vehicle_transition_roles(), que exigen la clave y la regla de
-- dominancia. Una fuga acá no expone datos: ESCALA. Tres cosas:
--   1. anon no tiene EXECUTE sobre las dos RPC ni sobre el trigger (el REVOKE
--      … FROM PUBLIC no alcanza contra pg_default_acl, mismo motivo que F6);
--   2. anon no tiene NINGÚN privilegio sobre las dos tablas;
--   3. authenticated sólo puede LEERLAS: un INSERT directo por PostgREST
--      saltearía la dominancia (por eso no hay política de escritura).
do $$
declare
  v_bad text;
begin
  reset role;
  select string_agg(p.proname, ', ' order by p.proname) into v_bad
    from pg_proc p join pg_namespace n on n.oid = p.pronamespace
   where n.nspname = 'public'
     and p.proname in ('set_vehicle_state_allowed_roles', 'set_vehicle_transition_roles',
                       'enforce_vehicle_state_role_grant_not_system')
     and has_function_privilege('anon', p.oid, 'EXECUTE');
  if v_bad is null then
    raise notice 'LEAK|PASS|F7|anon no tiene EXECUTE sobre las RPC de concesión del flujo ni sobre su trigger';
  else
    raise notice 'LEAK|FAIL|F7|anon tiene EXECUTE sobre: %', v_bad;
  end if;

  select string_agg(t.tbl || ':' || t.priv, ', ' order by t.tbl, t.priv) into v_bad
    from unnest(array['public.vehicle_state_allowed_roles',
                      'public.vehicle_state_transition_allowed_roles']) as t0(tbl)
   cross join unnest(array['SELECT', 'INSERT', 'UPDATE', 'DELETE', 'TRUNCATE']) as p0(priv)
   cross join lateral (select t0.tbl, p0.priv) t
   where has_table_privilege('anon', t.tbl, t.priv);
  if v_bad is null then
    raise notice 'LEAK|PASS|F7|anon no tiene ningún privilegio sobre las dos tablas puente del flujo';
  else
    raise notice 'LEAK|FAIL|F7|anon tiene privilegios sobre las tablas puente: %', v_bad;
  end if;

  select string_agg(t.tbl || ':' || t.priv, ', ' order by t.tbl, t.priv) into v_bad
    from unnest(array['public.vehicle_state_allowed_roles',
                      'public.vehicle_state_transition_allowed_roles']) as t0(tbl)
   cross join unnest(array['INSERT', 'UPDATE', 'DELETE', 'TRUNCATE']) as p0(priv)
   cross join lateral (select t0.tbl, p0.priv) t
   where has_table_privilege('authenticated', t.tbl, t.priv);
  if v_bad is null then
    raise notice 'LEAK|PASS|F7|authenticated no puede escribir las tablas puente por fuera de las RPC (sin GRANT de escritura)';
  else
    raise notice 'LEAK|FAIL|F7|authenticated puede escribir directo: %', v_bad;
  end if;
end;
$$;

reset role;

-- ═══ F8 · Los catálogos de repuestos (B1) no se leen sin la clave, y anon no los toca ═══
-- 20261002130000 (docs/repuestos-y-flujos.md §6.6, §6.7): cinco tablas
-- nuevas y ocho funciones. El riesgo de una tabla nueva es el mismo de F6/F7:
-- pg_default_acl le suma privilegios (y EXECUTE) a `anon` pese al REVOKE …
-- FROM PUBLIC. Cuatro cosas:
--   1. anon no tiene NINGÚN privilegio sobre las cinco tablas, y un SELECT
--      real como anon falla con 42501 (el grant, no sólo la falta de filas);
--   2. anon no tiene EXECUTE sobre las seis RPC ni sobre los dos helpers, y
--      authenticated no lo tiene sobre los helpers (sólo las llaman las RPC);
--   3. un asesor SIN parts.project.read ve cero filas aunque la fila exista
--      (control positivo: el dueño sí la ve);
--   4. ese mismo asesor no escribe: ni por la RPC (42501) ni por un INSERT
--      directo (RLS, 42501).
do $$
declare
  v_owner  constant uuid := '00000000-0000-0000-0000-000000000001';
  v_diego  constant uuid := '00000000-0000-0000-0000-000000000005';
  v_tables constant text[] := array[
    'part_conditions', 'part_transport_modes', 'part_types',
    'part_origin_countries', 'part_document_types'];
  v_bad    text;
  v_t      text;
  v_ok     boolean;
  v_n      integer;
begin
  reset role;

  -- 1a. Ningún privilegio de tabla para anon.
  select string_agg(t || ':' || p, ', ' order by t, p) into v_bad
    from unnest(v_tables) as t
   cross join unnest(array['SELECT', 'INSERT', 'UPDATE', 'DELETE', 'TRUNCATE', 'REFERENCES', 'TRIGGER']) as p
   where has_table_privilege('anon', 'public.' || t, p);
  if v_bad is null then
    raise notice 'LEAK|PASS|F8|anon no tiene ningún privilegio sobre las cinco tablas de catálogos de repuestos';
  else
    raise notice 'LEAK|FAIL|F8|anon tiene privilegios sobre catálogos de repuestos: %', v_bad;
  end if;

  -- 1b. Y una lectura real como anon falla por permisos en cada una.
  v_bad := null;
  foreach v_t in array v_tables loop
    begin
      execute 'set local role anon';
      execute format('select count(*) from public.%I', v_t) into v_n;
      v_ok := false;
    exception when insufficient_privilege then
      v_ok := true;
    end;
    reset role;
    if not v_ok then
      v_bad := concat_ws(', ', v_bad, v_t);
    end if;
  end loop;
  if v_bad is null then
    raise notice 'LEAK|PASS|F8|un SELECT como anon sobre cada catálogo de repuestos falla con 42501';
  else
    raise notice 'LEAK|FAIL|F8|anon pudo leer: %', v_bad;
  end if;

  -- 2. EXECUTE de las funciones.
  select string_agg(p.proname, ', ' order by p.proname) into v_bad
    from pg_proc p
   where p.pronamespace = 'public'::regnamespace
     and p.proname in (
       'create_parts_catalog_entry', 'update_parts_catalog_entry',
       'set_parts_catalog_entry_active', 'swap_parts_catalog_sort_order',
       'get_parts_catalog_reference_counts', 'delete_parts_catalog_entry',
       '_parts_catalog_meta', '_parts_catalog_reference_sql')
     and has_function_privilege('anon', p.oid, 'EXECUTE');
  if v_bad is null then
    raise notice 'LEAK|PASS|F8|anon no tiene EXECUTE sobre las seis RPC de catálogos de repuestos ni sobre sus dos helpers';
  else
    raise notice 'LEAK|FAIL|F8|anon tiene EXECUTE sobre: %', v_bad;
  end if;

  select string_agg(p.proname, ', ' order by p.proname) into v_bad
    from pg_proc p
   where p.pronamespace = 'public'::regnamespace
     and p.proname in ('_parts_catalog_meta', '_parts_catalog_reference_sql')
     and has_function_privilege('authenticated', p.oid, 'EXECUTE');
  if v_bad is null then
    raise notice 'LEAK|PASS|F8|authenticated no puede ejecutar los helpers internos de catálogos de repuestos';
  else
    raise notice 'LEAK|FAIL|F8|authenticated tiene EXECUTE sobre helpers internos: %', v_bad;
  end if;

  -- 3. Una fila existe; el asesor sin la clave no la ve, el dueño sí.
  insert into public.part_conditions (name, sort_order) values ('LEAK-PROBE F8', 10);

  perform set_config('request.jwt.claims', format('{"sub":"%s","role":"authenticated"}', v_diego), true);
  execute 'set local role authenticated';
  select count(*) into v_n from public.part_conditions where name = 'LEAK-PROBE F8';
  if v_n = 0 then
    raise notice 'LEAK|PASS|F8|un asesor sin parts.project.read lee 0 filas de part_conditions aunque exista una';
  else
    raise notice 'LEAK|FAIL|F8|un asesor sin parts.project.read leyó % fila(s) de part_conditions', v_n;
  end if;

  -- 4. Y no escribe: ni por la RPC ni directo.
  begin
    perform public.create_parts_catalog_entry('conditions', 'LEAK-PROBE F8 asesor');
    v_ok := false;
  exception when insufficient_privilege then
    v_ok := true;
  end;
  if v_ok then
    raise notice 'LEAK|PASS|F8|un asesor sin parts.catalog.write no crea un valor por la RPC (42501)';
  else
    raise notice 'LEAK|FAIL|F8|un asesor sin parts.catalog.write creó un valor por la RPC';
  end if;

  begin
    insert into public.part_conditions (name) values ('LEAK-PROBE F8 directo');
    v_ok := false;
  exception when insufficient_privilege then
    v_ok := true;
  end;
  if v_ok then
    raise notice 'LEAK|PASS|F8|un asesor sin parts.catalog.write no inserta directo en part_conditions (RLS, 42501)';
  else
    raise notice 'LEAK|FAIL|F8|un asesor sin parts.catalog.write insertó directo en part_conditions';
  end if;

  reset role;
  perform set_config('request.jwt.claims', format('{"sub":"%s","role":"authenticated"}', v_owner), true);
  execute 'set local role authenticated';
  select count(*) into v_n from public.part_conditions where name = 'LEAK-PROBE F8';
  if v_n = 1 then
    raise notice 'LEAK|PASS|F8|control positivo: el dueño (con parts.project.read) sí lee la fila';
  else
    raise notice 'LEAK|FAIL|F8|control positivo roto: el dueño leyó % fila(s), se esperaba 1', v_n;
  end if;
end;
$$;

reset role;

-- ═══ F9 · El flujo de repuestos (B2a): sin la clave no se escribe, y anon no toca nada ═══
-- 20261002140000 (docs/repuestos-y-flujos.md §1.1, §5.1, §5.4): cuatro tablas
-- nuevas, once RPC de configuración y dos helpers. El riesgo de una tabla o una
-- función nueva es el de F6/F7/F8 (pg_default_acl le suma privilegios y EXECUTE
-- a `anon` pese al REVOKE … FROM PUBLIC), más uno propio: las concesiones de
-- rol (part_state_allowed_roles) deciden QUIÉN mueve repuestos, así que una
-- puerta lateral no expone datos — ESCALA. Cinco cosas:
--   1. anon no tiene NINGÚN privilegio sobre las cuatro tablas, y un SELECT
--      real como anon falla con 42501 (el grant, no sólo la falta de filas);
--   2. anon no tiene EXECUTE sobre las once RPC ni sobre los dos helpers, y
--      authenticated no lo tiene sobre los helpers (sólo los llaman las RPC);
--   3. authenticated no escribe part_state_allowed_roles por fuera de la RPC
--      (sin INSERT/UPDATE/DELETE: saltearía la dominancia de §4.5) ni edita
--      part_state_transitions (alta y baja, nada que editar);
--   4. un asesor SIN flows.parts.write no escribe: ni por la RPC (42501) ni
--      directo en las tres tablas de configuración (RLS), y sus UPDATE/DELETE
--      no tocan ninguna fila;
--   5. control positivo: el dueño sí crea una fase por la RPC y sí edita una.
do $$
declare
  v_owner   constant uuid := '00000000-0000-0000-0000-000000000001';
  v_diego   constant uuid := '00000000-0000-0000-0000-000000000005';
  v_tables  constant text[] := array[
    'part_states', 'part_state_transitions', 'part_state_requirements',
    'part_state_allowed_roles'];
  v_funcs   constant text[] := array[
    'create_part_state', 'update_part_state', 'reorder_part_states',
    'delete_part_state', 'add_part_state_transition',
    'remove_part_state_transition', 'add_part_state_requirement',
    'set_part_state_requirement_blocking', 'set_part_state_requirement_shape',
    'remove_part_state_requirement', 'set_part_state_allowed_roles'];
  v_helpers constant text[] := array[
    '_part_state_requirement_fields', 'enforce_part_state_requirement_shape'];
  v_bad     text;
  v_t       text;
  v_stmt    text;
  v_ok      boolean;
  v_n       integer;
  v_a       uuid;
  v_b       uuid;
  v_dt      uuid;
  v_new     uuid;
begin
  reset role;

  -- 1a. Ningún privilegio de tabla para anon.
  select string_agg(t || ':' || p, ', ' order by t, p) into v_bad
    from unnest(v_tables) as t
   cross join unnest(array['SELECT', 'INSERT', 'UPDATE', 'DELETE', 'TRUNCATE', 'REFERENCES', 'TRIGGER']) as p
   where has_table_privilege('anon', 'public.' || t, p);
  if v_bad is null then
    raise notice 'LEAK|PASS|F9|anon no tiene ningún privilegio sobre las cuatro tablas del flujo de repuestos';
  else
    raise notice 'LEAK|FAIL|F9|anon tiene privilegios sobre el flujo de repuestos: %', v_bad;
  end if;

  -- 1b. Y una lectura real como anon falla por permisos en cada una.
  v_bad := null;
  foreach v_t in array v_tables loop
    begin
      execute 'set local role anon';
      execute format('select count(*) from public.%I', v_t) into v_n;
      v_ok := false;
    exception when insufficient_privilege then
      v_ok := true;
    end;
    reset role;
    if not v_ok then
      v_bad := concat_ws(', ', v_bad, v_t);
    end if;
  end loop;
  if v_bad is null then
    raise notice 'LEAK|PASS|F9|un SELECT como anon sobre cada tabla del flujo de repuestos falla con 42501';
  else
    raise notice 'LEAK|FAIL|F9|anon pudo leer: %', v_bad;
  end if;

  -- 2. EXECUTE de las funciones.
  select string_agg(p.proname, ', ' order by p.proname) into v_bad
    from pg_proc p
   where p.pronamespace = 'public'::regnamespace
     and p.proname = any(v_funcs || v_helpers)
     and has_function_privilege('anon', p.oid, 'EXECUTE');
  if v_bad is null then
    raise notice 'LEAK|PASS|F9|anon no tiene EXECUTE sobre las once RPC del flujo de repuestos ni sobre sus dos helpers';
  else
    raise notice 'LEAK|FAIL|F9|anon tiene EXECUTE sobre: %', v_bad;
  end if;

  select string_agg(p.proname, ', ' order by p.proname) into v_bad
    from pg_proc p
   where p.pronamespace = 'public'::regnamespace
     and p.proname = any(v_helpers)
     and has_function_privilege('authenticated', p.oid, 'EXECUTE');
  if v_bad is null then
    raise notice 'LEAK|PASS|F9|authenticated no puede ejecutar los helpers internos del flujo de repuestos';
  else
    raise notice 'LEAK|FAIL|F9|authenticated tiene EXECUTE sobre helpers internos: %', v_bad;
  end if;

  -- 3. Las concesiones de rol sólo se escriben por la RPC (dominancia).
  select string_agg(x.tbl || ':' || x.priv, ', ' order by x.tbl, x.priv) into v_bad
    from (values
      ('public.part_state_allowed_roles', 'INSERT'),
      ('public.part_state_allowed_roles', 'UPDATE'),
      ('public.part_state_allowed_roles', 'DELETE'),
      ('public.part_state_allowed_roles', 'TRUNCATE'),
      ('public.part_state_transitions',   'UPDATE')
    ) as x(tbl, priv)
   where has_table_privilege('authenticated', x.tbl, x.priv);
  if v_bad is null then
    raise notice 'LEAK|PASS|F9|authenticated no escribe las concesiones de rol por fuera de la RPC ni edita las transiciones (sin GRANT)';
  else
    raise notice 'LEAK|FAIL|F9|authenticated puede escribir directo: %', v_bad;
  end if;

  -- 4. Un asesor sin flows.parts.write no escribe. Fixture como postgres.
  insert into public.part_states (name, sort_order) values ('LEAK-PROBE F9 A', 10) returning id into v_a;
  insert into public.part_states (name, sort_order) values ('LEAK-PROBE F9 B', 20) returning id into v_b;
  insert into public.part_document_types (name) values ('LEAK-PROBE F9 doc') returning id into v_dt;

  perform set_config('request.jwt.claims', format('{"sub":"%s","role":"authenticated"}', v_diego), true);
  execute 'set local role authenticated';

  begin
    perform public.create_part_state('LEAK-PROBE F9 asesor');
    v_ok := false;
  exception when insufficient_privilege then
    v_ok := true;
  end;
  if v_ok then
    raise notice 'LEAK|PASS|F9|un asesor sin flows.parts.write no crea una fase por la RPC (42501)';
  else
    raise notice 'LEAK|FAIL|F9|un asesor sin flows.parts.write creó una fase por la RPC';
  end if;

  v_bad := null;
  foreach v_stmt in array array[
    'insert into public.part_states (name) values (''LEAK-PROBE F9 directo'')',
    format('insert into public.part_state_transitions (from_state_id, to_state_id) values (%L, %L)', v_a, v_b),
    format('insert into public.part_state_requirements (state_id, kind, document_type_id) values (%L, ''document'', %L)', v_a, v_dt)
  ] loop
    begin
      execute v_stmt;
      v_bad := concat_ws('; ', v_bad, v_stmt);
    exception when insufficient_privilege then
      null;
    end;
  end loop;
  if v_bad is null then
    raise notice 'LEAK|PASS|F9|un asesor sin flows.parts.write no inserta directo en las tres tablas de configuración (RLS, 42501)';
  else
    raise notice 'LEAK|FAIL|F9|un asesor sin flows.parts.write insertó directo: %', v_bad;
  end if;

  -- UPDATE/DELETE: la RLS filtra en silencio (0 filas), así que se mide el efecto.
  update public.part_states set name = 'LEAK-PROBE F9 editada' where id = v_a;
  get diagnostics v_n = row_count;
  v_bad := case when v_n > 0 then format('update (%s fila(s))', v_n) end;
  delete from public.part_states where id = v_b;
  get diagnostics v_n = row_count;
  if v_n > 0 then
    v_bad := concat_ws(', ', v_bad, format('delete (%s fila(s))', v_n));
  end if;
  if v_bad is null then
    raise notice 'LEAK|PASS|F9|un asesor sin flows.parts.write no edita ni borra fases (0 filas afectadas)';
  else
    raise notice 'LEAK|FAIL|F9|un asesor sin flows.parts.write modificó fases: %', v_bad;
  end if;

  -- 5. Control positivo: el dueño sí.
  reset role;
  perform set_config('request.jwt.claims', format('{"sub":"%s","role":"authenticated"}', v_owner), true);
  execute 'set local role authenticated';
  v_new := public.create_part_state('LEAK-PROBE F9 dueño');
  select count(*) into v_n from public.part_states where id = v_new;
  if v_n = 1 then
    raise notice 'LEAK|PASS|F9|control positivo: el dueño crea una fase por la RPC y la lee';
  else
    raise notice 'LEAK|FAIL|F9|control positivo roto: el dueño no vio la fase que creó (% fila(s))', v_n;
  end if;
  update public.part_states set name = 'LEAK-PROBE F9 editada por el dueño' where id = v_a;
  get diagnostics v_n = row_count;
  if v_n = 1 then
    raise notice 'LEAK|PASS|F9|control positivo: el dueño sí edita una fase directo (la RLS lo deja con la clave)';
  else
    raise notice 'LEAK|FAIL|F9|control positivo roto: el dueño editó % fila(s), se esperaba 1', v_n;
  end if;
end;
$$;

reset role;

-- ═══ F10 · anon no ejecuta ninguna función SECURITY DEFINER de public (salvo la lista del sitio público) ═══
-- Incidente medido el 2026-10-02 (docs/DECISIONES.md, «anon cerrado», 2.ª parte):
-- 36 funciones SECURITY DEFINER de `public` —delete_event, delete_task,
-- delete_vehicle_document, create_vehicle_state…— tenían EXECUTE de PUBLIC, o
-- sea de `anon`, que nunca se revocó. Todas las que mutan se frenaban SOLO por
-- el `assert_authenticated()` de su cuerpo; once helpers booleanos
-- no tenían ninguna barrera, y cinco (can_see_quote_directly,
-- can_see_vehicle_directly, can_see_event_directly, is_standalone_task,
-- reply_target_in_conversation) devolvían un dato a anon. Un REVOKE cierra el
-- grant; un `assert_*` es una segunda línea que un CREATE OR REPLACE
-- distraído puede borrar sin que ningún test lo note.
--
-- A diferencia de F6-F9, esto no enumera funciones: mira el CATÁLOGO, así que
-- una función DEFINER nueva (o un CREATE OR REPLACE que reabra el grant) que
-- nazca ejecutable por anon falla acá aunque nadie la haya listado.
--   1. anon no tiene EXECUTE sobre ninguna SECURITY DEFINER de `public` fuera
--      de v_public_site (lo que el sitio público llama como anon desde
--      `public`; las RPC de elimportador-web viven en el esquema `web`);
--   2. la lista blanca no creció en silencio: está VACÍA desde que el alta es sólo
--      por invitación (se fue get_registration_open) y anon no ejecuta ninguna;
--   3. revocar PUBLIC no le quitó el acceso a quien lo necesita: authenticated
--      y service_role siguen ejecutando las RPC de la app.
do $$
declare
  v_public_site constant text[] := '{}'::text[];
  v_app_rpcs    constant text[] := array[
    'add_vehicle_state_transition', 'create_document_type',
    'create_vehicle_state', 'delete_chat_message', 'delete_event',
    'delete_task', 'delete_vehicle_document', 'delete_vehicle_expense',
    'reassign_task', 'remove_vehicle_state_transition',
    'rename_document_type', 'set_document_type_active',
    'swap_document_type_sort_order', 'update_visited_ttl',
    'can_access_event', 'can_access_task', 'can_see_event_directly',
    'can_see_lead_directly', 'can_see_quote_directly',
    'can_see_task_directly', 'can_see_vehicle_directly',
    'is_chat_conversation_creator', 'is_chat_member', 'is_standalone_task',
    'reply_target_in_conversation'];
  v_bad  text;
  v_n    integer;
begin
  reset role;

  -- 1. Ninguna SECURITY DEFINER de public ejecutable por anon, fuera de la lista.
  select string_agg(p.oid::regprocedure::text, ', ' order by p.proname) into v_bad
    from pg_proc p
    join pg_namespace n on n.oid = p.pronamespace
   where n.nspname = 'public'
     and p.prosecdef
     and p.proname <> all (v_public_site)
     and has_function_privilege('anon', p.oid, 'EXECUTE')
     -- las de extensiones no son de la app (unaccent, pg_trgm…)
     and not exists (
       select 1 from pg_depend d
        where d.classid = 'pg_proc'::regclass and d.objid = p.oid and d.deptype = 'e');
  if v_bad is null then
    raise notice 'LEAK|PASS|F10|anon no ejecuta ninguna función SECURITY DEFINER de public fuera de la lista del sitio público';
  else
    raise notice 'LEAK|FAIL|F10|anon ejecuta SECURITY DEFINER de public: %', v_bad;
  end if;

  -- 2. La lista blanca sigue existiendo y anon sigue pudiendo.
  select count(*) into v_n
    from unnest(v_public_site) f
    join pg_proc p on p.proname = f and p.pronamespace = 'public'::regnamespace
   where has_function_privilege('anon', p.oid, 'EXECUTE');
  if v_n = cardinality(v_public_site) then
    raise notice 'LEAK|PASS|F10|la lista del sitio público está vacía: anon no ejecuta ninguna función SECURITY DEFINER de public';
  else
    raise notice 'LEAK|FAIL|F10|la lista del sitio público perdió EXECUTE de anon (% de %)', v_n, cardinality(v_public_site);
  end if;

  -- 3. authenticated y service_role siguen ejecutando las RPC de la app.
  select string_agg(f || ':' || r, ', ' order by f, r) into v_bad
    from unnest(v_app_rpcs) f
   cross join unnest(array['authenticated', 'service_role']) r
    left join pg_proc p on p.proname = f and p.pronamespace = 'public'::regnamespace
   where p.oid is null or not has_function_privilege(r, p.oid, 'EXECUTE');
  if v_bad is null then
    raise notice 'LEAK|PASS|F10|authenticated y service_role ejecutan las 25 RPC/helpers de la app (el REVOKE de PUBLIC no les quitó nada)';
  else
    raise notice 'LEAK|FAIL|F10|sin EXECUTE para quien lo necesita: %', v_bad;
  end if;
end;
$$;

reset role;

-- ═══ F11 · Proyectos e ítems de repuestos (B3a): sin la clave no se lee ni se escribe, y anon no toca nada ═══
-- 20261002190000 (docs/repuestos-y-flujos.md §3.4, §5.1, §6.1–§6.3, §6.7): cuatro
-- tablas nuevas (con el nombre y el celular de clientes), tres funciones nuevas
-- para el usuario y una guarda. El riesgo de una tabla o una función nueva es el
-- de F6–F10 (pg_default_acl le suma privilegios y EXECUTE a `anon` pese al
-- REVOKE … FROM PUBLIC), más dos propios: part_projects.client_phone lo lee
-- CUALQUIERA con parts.project.read (decisión #1), así que una lectura sin la
-- clave sería una fuga de teléfonos de clientes; y current_state_id / el
-- historial son lo que hace que parts.item.advance gobierne algo — una puerta
-- lateral ESCALA. Seis cosas:
--   1. anon no tiene NINGÚN privilegio sobre las cuatro tablas, y un SELECT real
--      como anon falla con 42501;
--   2. anon no tiene EXECUTE sobre delete_part_project, parts_contact_options ni
--      parts_contact_names, ni sobre la guarda; authenticated no ejecuta la guarda;
--   3. authenticated no tiene DELETE en ninguna tabla, ni escritura alguna en el
--      historial, ni UPDATE sobre current_state_id / project_id (grant por columna);
--   4. un asesor SIN parts.project.read lee 0 filas de cada tabla aunque existan;
--   5. un asesor SIN las claves no escribe (RLS 42501) y las tres RPC le dan 42501;
--   6. control positivo: el dueño sí lee las cuatro y sí llama a las RPC.
do $$
declare
  v_owner   constant uuid := '00000000-0000-0000-0000-000000000001';
  v_diego   constant uuid := '00000000-0000-0000-0000-000000000005';
  v_tables  constant text[] := array[
    'part_projects', 'part_items', 'part_item_state_history', 'part_item_notes'];
  v_funcs   constant text[] := array[
    'delete_part_project', 'parts_contact_options', 'parts_contact_names',
    'enforce_part_project_vehicle_unique',
    -- B4b: la única puerta para borrar un repuesto y la guarda de autoría de notas.
    'delete_part_item', 'enforce_part_item_note_author'];
  v_bad     text;
  v_t       text;
  v_stmt    text;
  v_ok      boolean;
  v_n       integer;
  v_state   uuid;
  v_project uuid;
  v_item    uuid;
begin
  reset role;

  -- 1a. Ningún privilegio de tabla para anon.
  select string_agg(t || ':' || p, ', ' order by t, p) into v_bad
    from unnest(v_tables) as t
   cross join unnest(array['SELECT', 'INSERT', 'UPDATE', 'DELETE', 'TRUNCATE', 'REFERENCES', 'TRIGGER']) as p
   where has_table_privilege('anon', 'public.' || t, p);
  if v_bad is null then
    raise notice 'LEAK|PASS|F11|anon no tiene ningún privilegio sobre las cuatro tablas de proyectos e ítems de repuestos';
  else
    raise notice 'LEAK|FAIL|F11|anon tiene privilegios sobre proyectos e ítems de repuestos: %', v_bad;
  end if;

  -- 1b. Y una lectura real como anon falla por permisos en cada una.
  v_bad := null;
  foreach v_t in array v_tables loop
    begin
      execute 'set local role anon';
      execute format('select count(*) from public.%I', v_t) into v_n;
      v_ok := false;
    exception when insufficient_privilege then
      v_ok := true;
    end;
    reset role;
    if not v_ok then
      v_bad := concat_ws(', ', v_bad, v_t);
    end if;
  end loop;
  if v_bad is null then
    raise notice 'LEAK|PASS|F11|un SELECT como anon sobre cada tabla de proyectos e ítems de repuestos falla con 42501';
  else
    raise notice 'LEAK|FAIL|F11|anon pudo leer: %', v_bad;
  end if;

  -- 2. EXECUTE de las funciones.
  select string_agg(p.proname, ', ' order by p.proname) into v_bad
    from pg_proc p
   where p.pronamespace = 'public'::regnamespace
     and p.proname = any(v_funcs)
     and has_function_privilege('anon', p.oid, 'EXECUTE');
  if v_bad is null then
    raise notice 'LEAK|PASS|F11|anon no tiene EXECUTE sobre las RPC de proyectos y repuestos (borrar, contactos) ni sobre sus guardas';
  else
    raise notice 'LEAK|FAIL|F11|anon tiene EXECUTE sobre: %', v_bad;
  end if;

  select string_agg(p.proname, ', ' order by p.proname) into v_bad
    from pg_proc p
   where p.pronamespace = 'public'::regnamespace
     and p.proname in ('enforce_part_project_vehicle_unique', 'enforce_part_item_note_author')
     and has_function_privilege('authenticated', p.oid, 'EXECUTE');
  if v_bad is null then
    raise notice 'LEAK|PASS|F11|authenticated no puede ejecutar las guardas internas de proyectos y notas de repuestos';
  else
    raise notice 'LEAK|FAIL|F11|authenticated tiene EXECUTE sobre la guarda interna: %', v_bad;
  end if;

  -- 3. Lo que authenticated NO puede escribir, ni siquiera con la clave.
  select string_agg(x.what, ', ' order by x.what) into v_bad
    from (
      select 'DELETE ' || t as what
        from unnest(v_tables) t
       where has_table_privilege('authenticated', 'public.' || t, 'DELETE')
      union all
      select p || ' part_item_state_history'
        from unnest(array['INSERT', 'UPDATE', 'TRUNCATE']) p
       where has_table_privilege('authenticated', 'public.part_item_state_history', p)
      union all
      select 'UPDATE part_items.' || c
        from unnest(array['current_state_id', 'project_id', 'created_by']) c
       where has_column_privilege('authenticated', 'public.part_items', c, 'UPDATE')
    ) x;
  if v_bad is null then
    raise notice 'LEAK|PASS|F11|authenticated no borra directo, no escribe el historial y no mueve current_state_id/project_id (sin GRANT)';
  else
    raise notice 'LEAK|FAIL|F11|authenticated puede escribir directo: %', v_bad;
  end if;

  -- 4. Fixture como postgres: una fila en cada tabla.
  select id into v_state from public.part_states where is_initial and is_active limit 1;
  if v_state is null then
    insert into public.part_states (name, sort_order, is_initial) values ('LEAK-PROBE F11', 10, true) returning id into v_state;
  end if;
  insert into public.part_projects (vehicle_label, client_name, client_phone)
  values ('LEAK-PROBE F11', 'LEAK-PROBE F11 cliente', '+591 000 11111') returning id into v_project;
  insert into public.part_items (project_id, description, current_state_id)
  values (v_project, 'LEAK-PROBE F11', v_state) returning id into v_item;
  insert into public.part_item_state_history (item_id, to_state_id) values (v_item, v_state);
  insert into public.part_item_notes (item_id, body) values (v_item, 'LEAK-PROBE F11');

  perform set_config('request.jwt.claims', format('{"sub":"%s","role":"authenticated"}', v_diego), true);
  execute 'set local role authenticated';

  -- 4. Un asesor sin parts.project.read lee 0 filas de cada tabla.
  v_bad := null;
  foreach v_t in array v_tables loop
    execute format('select count(*) from public.%I', v_t) into v_n;
    if v_n <> 0 then
      v_bad := concat_ws(', ', v_bad, format('%s (%s fila(s))', v_t, v_n));
    end if;
  end loop;
  if v_bad is null then
    raise notice 'LEAK|PASS|F11|un asesor sin parts.project.read lee 0 filas de proyectos, ítems, historial y notas (incluido client_phone)';
  else
    raise notice 'LEAK|FAIL|F11|un asesor sin parts.project.read leyó: %', v_bad;
  end if;

  -- 5. Un asesor sin las claves no escribe: ni directo (RLS) ni por las RPC.
  v_bad := null;
  foreach v_stmt in array array[
    'insert into public.part_projects (vehicle_label, client_name) values (''LEAK-PROBE F11 directo'', ''x'')',
    format('insert into public.part_items (project_id, description, current_state_id) values (%L, ''LEAK-PROBE F11 directo'', %L)', v_project, v_state),
    format('insert into public.part_item_notes (item_id, body) values (%L, ''LEAK-PROBE F11 directo'')', v_item)
  ] loop
    begin
      execute v_stmt;
      v_bad := concat_ws('; ', v_bad, v_stmt);
    exception when insufficient_privilege then
      null;
    end;
  end loop;
  if v_bad is null then
    raise notice 'LEAK|PASS|F11|un asesor sin parts.project.write no inserta directo en proyectos, ítems ni notas (RLS, 42501)';
  else
    raise notice 'LEAK|FAIL|F11|un asesor sin parts.project.write insertó directo: %', v_bad;
  end if;

  v_bad := null;
  foreach v_stmt in array array[
    format('select public.delete_part_project(%L::uuid)', v_project),
    format('select public.delete_part_item(%L::uuid)', v_item),
    'select public.parts_contact_options(''naviera'')',
    'select * from public.parts_contact_names(array[''00000000-0000-0000-0000-00000000ffff''::uuid])'
  ] loop
    begin
      execute v_stmt;
      v_bad := concat_ws('; ', v_bad, v_stmt);
    exception when insufficient_privilege then
      null;
    end;
  end loop;
  if v_bad is null then
    raise notice 'LEAK|PASS|F11|un asesor sin las claves recibe 42501 de delete_part_project, de delete_part_item y de las dos RPC de contactos';
  else
    raise notice 'LEAK|FAIL|F11|un asesor sin las claves ejecutó: %', v_bad;
  end if;

  -- 6. Control positivo: el dueño sí lee y sí llama a las RPC.
  reset role;
  perform set_config('request.jwt.claims', format('{"sub":"%s","role":"authenticated"}', v_owner), true);
  execute 'set local role authenticated';
  select count(*) into v_n from public.part_projects where id = v_project and client_phone = '+591 000 11111';
  if v_n = 1 then
    raise notice 'LEAK|PASS|F11|control positivo: el dueño (con parts.project.read) lee el proyecto con su client_phone';
  else
    raise notice 'LEAK|FAIL|F11|control positivo roto: el dueño leyó % fila(s), se esperaba 1', v_n;
  end if;
  begin
    perform public.parts_contact_options('naviera');
    perform * from public.parts_contact_names(array[]::uuid[]);
    raise notice 'LEAK|PASS|F11|control positivo: el dueño llama a las dos RPC de contactos';
  exception when others then
    raise notice 'LEAK|FAIL|F11|control positivo roto: las RPC de contactos fallaron para el dueño (%)', sqlerrm;
  end;
end;
$$;

reset role;

-- ═══ F12 · Cambio de fase de repuestos (B3b): sólo por las RPC y con la clave, y anon no toca nada ═══
-- 20261002210000 (docs/repuestos-y-flujos.md §2.2, §6.8): dos RPC DEFINER que son la
-- ÚNICA puerta de part_items.current_state_id y del historial de fases, y un
-- evaluador interno. El riesgo es el de F6–F11 (pg_default_acl le suma EXECUTE a
-- `anon` pese al REVOKE … FROM PUBLIC), más uno propio: una función DEFINER que
-- mueve repuestos sin pedir la clave es una escalada para quien sólo lee. Cuatro cosas:
--   1. anon no tiene EXECUTE sobre ninguna de las tres;
--   2. authenticated ejecuta las dos RPC (control: el REVOKE de PUBLIC no se las
--      quitó) y NO el evaluador (sólo lo llaman las RPC: no es un oráculo);
--   3. un asesor SIN parts.item.advance recibe 42501 de las dos RPC, y el ítem
--      no se mueve;
--   4. control positivo: el dueño (con la clave) mueve un ítem por la RPC y deja su
--      historial, y el mismo dueño NO puede hacerlo por un UPDATE directo.
do $$
declare
  v_owner  constant uuid := '00000000-0000-0000-0000-000000000001';
  v_diego  constant uuid := '00000000-0000-0000-0000-000000000005';
  v_funcs  constant text[] := array['change_part_item_state', 'change_part_items_state'];
  v_helper constant text := '_part_item_field_is_set';
  v_bad    text;
  v_stmt   text;
  v_a      uuid;
  v_b      uuid;
  v_project uuid;
  v_item   uuid;
  v_n      integer;
begin
  reset role;

  -- 1. anon sin EXECUTE sobre ninguna de las tres.
  select string_agg(p.proname, ', ' order by p.proname) into v_bad
    from pg_proc p join pg_namespace n on n.oid = p.pronamespace
   where n.nspname = 'public'
     and p.proname = any (v_funcs || v_helper)
     and has_function_privilege('anon', p.oid, 'EXECUTE');
  if v_bad is null then
    raise notice 'LEAK|PASS|F12|anon no tiene EXECUTE sobre change_part_item_state, change_part_items_state ni _part_item_field_is_set';
  else
    raise notice 'LEAK|FAIL|F12|anon puede ejecutar: %', v_bad;
  end if;

  -- 2a. authenticated SÍ ejecuta las dos RPC (control: el REVOKE no le quitó nada).
  select string_agg(f, ', ' order by f) into v_bad
    from unnest(v_funcs) f
   where not exists (
     select 1 from pg_proc p join pg_namespace n on n.oid = p.pronamespace
      where n.nspname = 'public' and p.proname = f
        and has_function_privilege('authenticated', p.oid, 'EXECUTE'));
  if v_bad is null then
    raise notice 'LEAK|PASS|F12|authenticated ejecuta las dos RPC de cambio de fase de repuestos (el REVOKE de PUBLIC no se las quitó)';
  else
    raise notice 'LEAK|FAIL|F12|authenticated no puede ejecutar: %', v_bad;
  end if;

  -- 2b. …y NO el evaluador interno.
  select string_agg(p.proname, ', ') into v_bad
    from pg_proc p join pg_namespace n on n.oid = p.pronamespace
   where n.nspname = 'public' and p.proname = v_helper
     and has_function_privilege('authenticated', p.oid, 'EXECUTE');
  if v_bad is null then
    raise notice 'LEAK|PASS|F12|authenticated no puede ejecutar el evaluador interno _part_item_field_is_set';
  else
    raise notice 'LEAK|FAIL|F12|authenticated tiene EXECUTE sobre el evaluador interno: %', v_bad;
  end if;

  -- Fixture como postgres: dos fases con su transición, un proyecto y un ítem.
  insert into public.part_states (name, sort_order, is_initial) values ('LEAK-PROBE F12 inicial', 10, true) returning id into v_a;
  insert into public.part_states (name, sort_order) values ('LEAK-PROBE F12 destino', 11) returning id into v_b;
  insert into public.part_state_transitions (from_state_id, to_state_id) values (v_a, v_b);
  insert into public.part_projects (vehicle_label, client_name)
  values ('LEAK-PROBE F12', 'LEAK-PROBE F12 cliente') returning id into v_project;
  insert into public.part_items (project_id, description, current_state_id)
  values (v_project, 'LEAK-PROBE F12', v_a) returning id into v_item;

  -- 3. Un asesor sin parts.item.advance no mueve: 42501 de las dos RPC.
  perform set_config('request.jwt.claims', format('{"sub":"%s","role":"authenticated"}', v_diego), true);
  execute 'set local role authenticated';
  v_bad := null;
  foreach v_stmt in array array[
    format('select public.change_part_item_state(%L::uuid, %L::uuid)', v_item, v_b),
    format('select * from public.change_part_items_state(array[%L::uuid], %L::uuid)', v_item, v_b)
  ] loop
    begin
      execute v_stmt;
      v_bad := concat_ws('; ', v_bad, v_stmt);
    exception when insufficient_privilege then
      null;
    end;
  end loop;
  reset role;
  select count(*) into v_n from public.part_items where id = v_item and current_state_id = v_a;
  if v_bad is null and v_n = 1 then
    raise notice 'LEAK|PASS|F12|un asesor sin parts.item.advance recibe 42501 de las dos RPC de cambio de fase y el repuesto no se mueve';
  else
    raise notice 'LEAK|FAIL|F12|un asesor sin parts.item.advance movió o pudo ejecutar: % (repuesto sin mover: %)', coalesce(v_bad, '-'), v_n;
  end if;

  -- 4. Control positivo: el dueño mueve por la RPC (y queda su historial)…
  perform set_config('request.jwt.claims', format('{"sub":"%s","role":"authenticated"}', v_owner), true);
  execute 'set local role authenticated';
  begin
    perform public.change_part_item_state(v_item, v_b, 'LEAK-PROBE F12');
    reset role;
    select count(*) into v_n
      from public.part_items i
      join public.part_item_state_history h on h.item_id = i.id and h.to_state_id = v_b
     where i.id = v_item and i.current_state_id = v_b;
    if v_n = 1 then
      raise notice 'LEAK|PASS|F12|control positivo: el dueño (con parts.item.advance) mueve el repuesto por la RPC y queda su historial';
    else
      raise notice 'LEAK|FAIL|F12|control positivo roto: el dueño movió pero quedaron % fila(s) coherentes, se esperaba 1', v_n;
    end if;
  exception when others then
    reset role;
    raise notice 'LEAK|FAIL|F12|control positivo roto: la RPC falló para el dueño (%)', sqlerrm;
  end;

  -- …y el mismo dueño no puede hacerlo por un UPDATE directo (la RPC es la única puerta).
  perform set_config('request.jwt.claims', format('{"sub":"%s","role":"authenticated"}', v_owner), true);
  execute 'set local role authenticated';
  begin
    execute format('update public.part_items set current_state_id = %L where id = %L', v_a, v_item);
    reset role;
    raise notice 'LEAK|FAIL|F12|el dueño movió un repuesto con un UPDATE directo (sin RPC, sin historial, sin requisitos)';
  exception when insufficient_privilege then
    reset role;
    raise notice 'LEAK|PASS|F12|ni el dueño mueve un repuesto con un UPDATE directo: la RPC es la única puerta';
  end;
end;
$$;

reset role;

-- ═══ F13 · B4a: los conteos por fase no son un oráculo, y el vínculo con un lead respeta su RLS ═══
-- 20261002230000 / 20261002240000 (docs/repuestos-y-flujos.md §12, B4a):
--   · `part_flow_counts()` es DEFINER y devuelve sólo agregados por fase, para quien
--     tenga flows.parts.write O parts.project.read. El riesgo es el de siempre
--     (pg_default_acl le suma EXECUTE a `anon`) más uno propio: dar conteos de
--     repuestos a quien no tiene ninguna de las dos claves.
--   · `enforce_part_project_lead_visible()` es el trigger INVOKER que exige que el lead
--     de un proyecto sea visible para quien escribe: sin él, quien escribe repuestos
--     vincula a ciegas un lead que la RLS de leads le esconde, y la FK distingue «existe»
--     de «no existe». Cuatro cosas:
--   1. anon sin EXECUTE sobre ninguna de las dos; authenticated ejecuta `part_flow_counts`
--      (control) y NO la función del trigger;
--   2. un asesor sin ninguna de las dos claves recibe 42501 de `part_flow_counts`; el dueño
--      (control positivo) recibe una fila por fase con sus conteos;
--   3. un asesor CON parts.project.write que no ve el lead del dueño recibe 42501 al vincularlo;
--   4. …y el MISMO SQLSTATE y el MISMO mensaje al vincular un uuid que no existe: no confirma
--      si el uuid existe.
do $$
declare
  v_owner  constant uuid := '00000000-0000-0000-0000-000000000001';
  v_diego  constant uuid := '00000000-0000-0000-0000-000000000005';
  v_ghost  constant uuid := '00000000-0000-0000-0000-00000000dead';
  v_bad    text;
  v_state  uuid;
  v_role   uuid;
  v_lead   uuid;
  v_code_a text;
  v_msg_a  text;
  v_code_b text;
  v_msg_b  text;
  v_n      integer;
begin
  reset role;

  -- 1. EXECUTE de anon y de authenticated.
  select string_agg(p.proname, ', ' order by p.proname) into v_bad
    from pg_proc p join pg_namespace n on n.oid = p.pronamespace
   where n.nspname = 'public'
     and p.proname in ('part_flow_counts', 'enforce_part_project_lead_visible')
     and has_function_privilege('anon', p.oid, 'EXECUTE');
  if v_bad is null then
    raise notice 'LEAK|PASS|F13|anon no tiene EXECUTE sobre part_flow_counts ni sobre la guarda del lead';
  else
    raise notice 'LEAK|FAIL|F13|anon puede ejecutar: %', v_bad;
  end if;

  select string_agg(p.proname, ', ' order by p.proname) into v_bad
    from pg_proc p join pg_namespace n on n.oid = p.pronamespace
   where n.nspname = 'public'
     and ((p.proname = 'part_flow_counts' and not has_function_privilege('authenticated', p.oid, 'EXECUTE'))
       or (p.proname = 'enforce_part_project_lead_visible' and has_function_privilege('authenticated', p.oid, 'EXECUTE')));
  if v_bad is null then
    raise notice 'LEAK|PASS|F13|authenticated ejecuta part_flow_counts y no puede ejecutar la guarda interna del lead';
  else
    raise notice 'LEAK|FAIL|F13|permisos de EXECUTE mal en: %', v_bad;
  end if;

  -- Fixture como postgres: una fase, un lead del dueño y un rol aditivo (leer y
  -- escribir repuestos) para Diego, que NO ve ese lead.
  insert into public.part_states (name, sort_order, is_initial) values ('LEAK-PROBE F13', 10, true) returning id into v_state;
  insert into public.leads (full_name, primary_phone, created_by)
  values ('LEAK-PROBE F13 lead', '+591 000 13131', v_owner) returning id into v_lead;
  insert into public.roles (key, name, is_system, sort_order)
  values ('leak_probe_f13', 'LEAK-PROBE F13', false, 990) returning id into v_role;
  insert into public.role_permissions (role_id, permission_key)
  values (v_role, 'parts.project.read'), (v_role, 'parts.project.write');

  -- 2. Diego, SIN ninguna de las dos claves: 42501.
  perform set_config('request.jwt.claims', format('{"sub":"%s","role":"authenticated"}', v_diego), true);
  execute 'set local role authenticated';
  begin
    perform * from public.part_flow_counts();
    reset role;
    raise notice 'LEAK|FAIL|F13|un asesor sin flows.parts.write ni parts.project.read pudo llamar a part_flow_counts';
  exception when insufficient_privilege then
    reset role;
    raise notice 'LEAK|PASS|F13|un asesor sin flows.parts.write ni parts.project.read recibe 42501 de part_flow_counts';
  end;

  -- Control positivo: el dueño recibe una fila por fase.
  perform set_config('request.jwt.claims', format('{"sub":"%s","role":"authenticated"}', v_owner), true);
  execute 'set local role authenticated';
  select count(*) into v_n from public.part_flow_counts() where state_id = v_state and item_count = 0 and history_count = 0;
  reset role;
  if v_n = 1 then
    raise notice 'LEAK|PASS|F13|control positivo: el dueño recibe la fila de la fase con sus conteos';
  else
    raise notice 'LEAK|FAIL|F13|control positivo roto: el dueño recibió % fila(s) para la fase de prueba, se esperaba 1', v_n;
  end if;

  -- 3 y 4. Diego, ahora CON las claves de leer y escribir repuestos.
  insert into public.user_roles (user_id, role_id, is_primary) values (v_diego, v_role, false);
  perform set_config('request.jwt.claims', format('{"sub":"%s","role":"authenticated"}', v_diego), true);
  execute 'set local role authenticated';
  begin
    execute format('insert into public.part_projects (vehicle_label, client_name, lead_id) values (''LEAK-PROBE F13'', ''x'', %L)', v_lead);
    v_code_a := null;
  exception when others then
    v_code_a := sqlstate;
    v_msg_a := sqlerrm;
  end;
  reset role;
  if v_code_a = '42501' and v_msg_a not ilike '%foreign key%' then
    raise notice 'LEAK|PASS|F13|un asesor con parts.project.write no vincula un lead que no ve (42501)';
  else
    raise notice 'LEAK|FAIL|F13|vincular un lead invisible dio: % / %', coalesce(v_code_a, 'entró'), v_msg_a;
  end if;

  perform set_config('request.jwt.claims', format('{"sub":"%s","role":"authenticated"}', v_diego), true);
  execute 'set local role authenticated';
  begin
    execute format('insert into public.part_projects (vehicle_label, client_name, lead_id) values (''LEAK-PROBE F13'', ''x'', %L)', v_ghost);
    v_code_b := null;
  exception when others then
    v_code_b := sqlstate;
    v_msg_b := sqlerrm;
  end;
  reset role;
  if v_code_b is not distinct from v_code_a and v_msg_b is not distinct from v_msg_a and v_code_b is not null then
    raise notice 'LEAK|PASS|F13|un lead que no existe y uno que no se ve dan el mismo SQLSTATE y el mismo mensaje (no confirma si el uuid existe)';
  else
    raise notice 'LEAK|FAIL|F13|distingue «existe» de «no existe»: (%, %) contra (%, %)', v_code_a, v_msg_a, v_code_b, v_msg_b;
  end if;
end;
$$;

reset role;

-- ═══ F14 · B5: la política aditiva de vehicle_transport no abre más de lo que dice ═══
-- 20261002270000 (docs/repuestos-y-flujos.md §8, B5): quien tiene parts.project.read
-- lee la fila de transporte de un vehículo SÓLO si un proyecto de repuestos lo vincula
-- (la llegada estimada de la tarjeta del proyecto). El riesgo es que esa política sea el
-- atajo a TODO el transporte (naviera, puertos, contenedor, booking) de la flota.
--   1. anon sin EXECUTE sobre `part_projects_vehicle_status`; authenticated la ejecuta;
--   2. un asesor SIN parts.project.read no lee el transporte de un vehículo que SÍ tiene
--      proyecto (la clave es la mitad de la regla);
--   3. el mismo asesor, CON la clave, lee el de ese vehículo y NO el de uno sin proyecto
--      (el vínculo es la otra mitad);
--   4. con la clave no escribe transporte (la política es sólo de lectura);
--   5. sin la clave, la regla de la llegada no le devuelve ningún proyecto.
do $$
declare
  v_owner   constant uuid := '00000000-0000-0000-0000-000000000001';
  v_diego   constant uuid := '00000000-0000-0000-0000-000000000005';
  v_bad     text;
  v_state   uuid;
  v_with    uuid;
  v_without uuid;
  v_proj    uuid;
  v_role    uuid;
  v_n       integer;
  v_upd     integer;
begin
  reset role;

  -- 1. EXECUTE.
  if has_function_privilege('anon', 'public.part_projects_vehicle_status(uuid[])', 'EXECUTE') then
    raise notice 'LEAK|FAIL|F14|anon puede ejecutar part_projects_vehicle_status';
  else
    raise notice 'LEAK|PASS|F14|anon no tiene EXECUTE sobre part_projects_vehicle_status';
  end if;
  if has_function_privilege('authenticated', 'public.part_projects_vehicle_status(uuid[])', 'EXECUTE') then
    raise notice 'LEAK|PASS|F14|authenticated ejecuta part_projects_vehicle_status (es INVOKER: la RLS de quien llama manda)';
  else
    raise notice 'LEAK|FAIL|F14|authenticated no puede ejecutar part_projects_vehicle_status';
  end if;

  -- Las secciones anteriores le dieron a Diego roles aditivos de prueba (F13 le dio
  -- parts.project.read) y todo vive en una sola transacción: se los quita para medir
  -- el caso «sin la clave» de verdad.
  delete from public.user_roles
   where user_id = v_diego
     and role_id in (select id from public.roles where key like 'leak_probe_%');

  -- Fixture como postgres: dos vehículos del dueño con transporte, un proyecto que
  -- vincula sólo al primero, y un rol aditivo (sólo leer repuestos) para Diego.
  select id into v_state from public.vehicle_states where is_initial limit 1;
  insert into public.vehicles (lot, name, brand, model, created_by, updated_by, current_state_id)
  values ('LEAKF14A', 'LEAK-PROBE F14 con proyecto', 'X', 'Y', v_owner, v_owner, v_state) returning id into v_with;
  insert into public.vehicles (lot, name, brand, model, created_by, updated_by, current_state_id)
  values ('LEAKF14B', 'LEAK-PROBE F14 sin proyecto', 'X', 'Y', v_owner, v_owner, v_state) returning id into v_without;
  insert into public.vehicle_transport (vehicle_id, container_number, updated_by)
  values (v_with, 'LEAK-F14-A', v_owner), (v_without, 'LEAK-F14-B', v_owner);
  insert into public.part_projects (vehicle_id, vehicle_label, client_name, created_by)
  values (v_with, 'LEAK-PROBE F14', 'x', v_owner) returning id into v_proj;
  insert into public.roles (key, name, is_system, sort_order)
  values ('leak_probe_f14', 'LEAK-PROBE F14', false, 991) returning id into v_role;
  insert into public.role_permissions (role_id, permission_key) values (v_role, 'parts.project.read');

  -- 2 y 5. Diego, SIN la clave.
  perform set_config('request.jwt.claims', format('{"sub":"%s","role":"authenticated"}', v_diego), true);
  execute 'set local role authenticated';
  select count(*) into v_n from public.vehicle_transport where vehicle_id in (v_with, v_without);
  reset role;
  if v_n = 0 then
    raise notice 'LEAK|PASS|F14|un asesor sin parts.project.read no lee el transporte de un vehículo con proyecto';
  else
    raise notice 'LEAK|FAIL|F14|un asesor sin parts.project.read leyó % fila(s) de vehicle_transport', v_n;
  end if;

  perform set_config('request.jwt.claims', format('{"sub":"%s","role":"authenticated"}', v_diego), true);
  execute 'set local role authenticated';
  select count(*) into v_n from public.part_projects_vehicle_status(array[v_proj]);
  reset role;
  if v_n = 0 then
    raise notice 'LEAK|PASS|F14|sin parts.project.read la regla de la llegada no devuelve ningún proyecto';
  else
    raise notice 'LEAK|FAIL|F14|un asesor sin parts.project.read recibió % proyecto(s) de part_projects_vehicle_status', v_n;
  end if;

  -- 3 y 4. Diego, ahora CON la clave.
  insert into public.user_roles (user_id, role_id, is_primary) values (v_diego, v_role, false);
  perform set_config('request.jwt.claims', format('{"sub":"%s","role":"authenticated"}', v_diego), true);
  execute 'set local role authenticated';
  select count(*) into v_n from public.vehicle_transport where vehicle_id = v_with;
  reset role;
  if v_n = 1 then
    raise notice 'LEAK|PASS|F14|control positivo: con parts.project.read lee el transporte del vehículo que un proyecto vincula';
  else
    raise notice 'LEAK|FAIL|F14|control positivo roto: leyó % fila(s) del vehículo con proyecto, se esperaba 1', v_n;
  end if;

  perform set_config('request.jwt.claims', format('{"sub":"%s","role":"authenticated"}', v_diego), true);
  execute 'set local role authenticated';
  select count(*) into v_n from public.vehicle_transport where vehicle_id = v_without;
  reset role;
  if v_n = 0 then
    raise notice 'LEAK|PASS|F14|con parts.project.read NO lee el transporte de un vehículo que ningún proyecto vincula';
  else
    raise notice 'LEAK|FAIL|F14|con parts.project.read leyó % fila(s) de un vehículo sin proyecto', v_n;
  end if;

  perform set_config('request.jwt.claims', format('{"sub":"%s","role":"authenticated"}', v_diego), true);
  execute 'set local role authenticated';
  with u as (update public.vehicle_transport set container_number = 'LEAK-F14-HACK' where vehicle_id = v_with returning 1)
  select count(*) into v_upd from u;
  reset role;
  if v_upd = 0 then
    raise notice 'LEAK|PASS|F14|con parts.project.read no edita el transporte (la política es sólo de lectura)';
  else
    raise notice 'LEAK|FAIL|F14|con parts.project.read editó % fila(s) de vehicle_transport', v_upd;
  end if;
end;
$$;

reset role;

-- ═══ F15 · B6: los documentos de un repuesto no se leen sin la clave ni se escriben cruzando prefijos ═══
-- 20261002290000 (docs/repuestos-y-flujos.md §6.4, B6): los archivos de un repuesto viven en
-- `vehicle-files` bajo `parts/`. El riesgo es doble: que la lectura de la tabla se abra más allá
-- de parts.project.read (un DUI es evidencia), y que las políticas por prefijo dejen cruzar una
-- clave a la zona de la otra (logistics.document.write escribiendo en parts/, o al revés).
--   1. anon sin privilegios sobre la tabla ni EXECUTE sobre `delete_part_item_document`;
--   2. un asesor SIN parts.project.read no lee ningún documento (ni vivo ni por id);
--   3. con SÓLO parts.project.read lee el vivo y no el borrado suave, y no inserta, no
--      modifica y no borra (42501 / 0 filas);
--   4. con SÓLO logistics.document.write no se sube a `parts/` (storage) y sí a su zona;
--   5. con SÓLO parts.document.write no se sube fuera de `parts/` y sí adentro;
--   6. control positivo: con parts.document.write inserta un documento.
do $$
declare
  v_owner  constant uuid := '00000000-0000-0000-0000-000000000001';
  v_diego  constant uuid := '00000000-0000-0000-0000-000000000005';
  v_ps     uuid;
  v_proj   uuid;
  v_item   uuid;
  v_type   uuid;
  v_live   uuid;
  v_gone   uuid;
  v_r_read uuid;
  v_r_log  uuid;
  v_r_docs uuid;
  v_n      integer;
  v_ok     boolean;
  v_state  text;
begin
  reset role;

  -- 1. anon.
  if has_table_privilege('anon', 'public.part_item_documents', 'select')
     or has_any_column_privilege('anon', 'public.part_item_documents', 'select')
     or has_any_column_privilege('anon', 'public.part_item_documents', 'insert')
     or has_any_column_privilege('anon', 'public.part_item_documents', 'update')
     or has_table_privilege('anon', 'public.part_item_documents', 'delete') then
    raise notice 'LEAK|FAIL|F15|anon tiene algún privilegio sobre part_item_documents';
  else
    raise notice 'LEAK|PASS|F15|anon no tiene ningún privilegio sobre part_item_documents';
  end if;
  if has_function_privilege('anon', 'public.delete_part_item_document(uuid)', 'EXECUTE') then
    raise notice 'LEAK|FAIL|F15|anon puede ejecutar delete_part_item_document';
  else
    raise notice 'LEAK|PASS|F15|anon no tiene EXECUTE sobre delete_part_item_document';
  end if;

  -- Las secciones anteriores le dieron a Diego roles aditivos de prueba: se los quita para
  -- medir el caso «sin ninguna clave» de verdad (todo vive en una sola transacción).
  delete from public.user_roles
   where user_id = v_diego
     and role_id in (select id from public.roles where key like 'leak_probe_%');

  -- Fixture como postgres: un repuesto con un documento vivo y uno borrado suave.
  insert into public.part_states (name, created_by, sort_order, is_initial)
  values ('LEAK-PROBE F15', v_owner, 9890, true) returning id into v_ps;
  insert into public.part_projects (vehicle_label, client_name, created_by)
  values ('LEAK-PROBE F15', 'x', v_owner) returning id into v_proj;
  insert into public.part_items (project_id, description, current_state_id, created_by)
  values (v_proj, 'LEAK-PROBE F15', v_ps, v_owner) returning id into v_item;
  insert into public.part_document_types (name, created_by) values ('LEAK-PROBE F15', v_owner) returning id into v_type;
  insert into public.part_item_documents (item_id, document_type_id, status, storage_path, filename)
  values (v_item, v_type, 'approved', format('parts/%s/%s/vivo.pdf', v_proj, v_item), 'vivo.pdf') returning id into v_live;
  insert into public.part_item_documents (item_id, document_type_id, status, storage_path, filename, deleted_at)
  values (v_item, v_type, 'approved', format('parts/%s/%s/borrado.pdf', v_proj, v_item), 'borrado.pdf', now()) returning id into v_gone;

  insert into public.roles (key, name, is_system, sort_order) values ('leak_probe_f15_read', 'LEAK-PROBE F15 leer', false, 992) returning id into v_r_read;
  insert into public.role_permissions (role_id, permission_key) values (v_r_read, 'parts.project.read');
  insert into public.roles (key, name, is_system, sort_order) values ('leak_probe_f15_log', 'LEAK-PROBE F15 logística', false, 993) returning id into v_r_log;
  insert into public.role_permissions (role_id, permission_key) values (v_r_log, 'logistics.document.write');
  insert into public.roles (key, name, is_system, sort_order) values ('leak_probe_f15_docs', 'LEAK-PROBE F15 documentos', false, 994) returning id into v_r_docs;
  insert into public.role_permissions (role_id, permission_key) values (v_r_docs, 'parts.document.write');

  -- 2. Diego, SIN ninguna clave.
  perform set_config('request.jwt.claims', format('{"sub":"%s","role":"authenticated"}', v_diego), true);
  execute 'set local role authenticated';
  select count(*) into v_n from public.part_item_documents where item_id = v_item or id in (v_live, v_gone);
  reset role;
  if v_n = 0 then
    raise notice 'LEAK|PASS|F15|un asesor sin parts.project.read no lee ningún documento de repuestos';
  else
    raise notice 'LEAK|FAIL|F15|un asesor sin parts.project.read leyó % documento(s) de repuestos', v_n;
  end if;

  -- 3. Diego, con SÓLO parts.project.read.
  insert into public.user_roles (user_id, role_id, is_primary) values (v_diego, v_r_read, false);
  perform set_config('request.jwt.claims', format('{"sub":"%s","role":"authenticated"}', v_diego), true);
  execute 'set local role authenticated';
  select count(*) into v_n from public.part_item_documents where id = v_live;
  reset role;
  if v_n = 1 then
    raise notice 'LEAK|PASS|F15|control positivo: con parts.project.read lee el documento vivo';
  else
    raise notice 'LEAK|FAIL|F15|control positivo roto: leyó % fila(s) del documento vivo, se esperaba 1', v_n;
  end if;

  perform set_config('request.jwt.claims', format('{"sub":"%s","role":"authenticated"}', v_diego), true);
  execute 'set local role authenticated';
  select count(*) into v_n from public.part_item_documents where id = v_gone;
  reset role;
  if v_n = 0 then
    raise notice 'LEAK|PASS|F15|un documento borrado suave no se lee, ni con parts.project.read';
  else
    raise notice 'LEAK|FAIL|F15|con parts.project.read leyó un documento borrado suave';
  end if;

  v_ok := false;
  begin
    perform set_config('request.jwt.claims', format('{"sub":"%s","role":"authenticated"}', v_diego), true);
    execute 'set local role authenticated';
    insert into public.part_item_documents (item_id, document_type_id, status, storage_path)
    values (v_item, v_type, 'uploaded', format('parts/%s/%s/hack.pdf', v_proj, v_item));
    v_ok := true;
  exception when others then
    v_state := sqlstate;
  end;
  reset role;
  if v_ok then
    raise notice 'LEAK|FAIL|F15|con sólo parts.project.read insertó un documento';
  else
    raise notice 'LEAK|PASS|F15|con sólo parts.project.read no inserta documentos (%)', v_state;
  end if;

  perform set_config('request.jwt.claims', format('{"sub":"%s","role":"authenticated"}', v_diego), true);
  execute 'set local role authenticated';
  with u as (update public.part_item_documents set status = 'rejected' where id = v_live returning 1)
  select count(*) into v_n from u;
  reset role;
  if v_n = 0 then
    raise notice 'LEAK|PASS|F15|con sólo parts.project.read no modifica documentos';
  else
    raise notice 'LEAK|FAIL|F15|con sólo parts.project.read modificó % documento(s)', v_n;
  end if;

  v_ok := false;
  begin
    perform set_config('request.jwt.claims', format('{"sub":"%s","role":"authenticated"}', v_diego), true);
    execute 'set local role authenticated';
    perform public.delete_part_item_document(v_live);
    v_ok := true;
  exception when others then
    v_state := sqlstate;
  end;
  reset role;
  if v_ok then
    raise notice 'LEAK|FAIL|F15|con sólo parts.project.read borró un documento';
  else
    raise notice 'LEAK|PASS|F15|con sólo parts.project.read no borra documentos (%)', v_state;
  end if;

  -- 4. Diego, con SÓLO logistics.document.write: su zona sí, parts/ no.
  delete from public.user_roles where user_id = v_diego and role_id = v_r_read;
  insert into public.user_roles (user_id, role_id, is_primary) values (v_diego, v_r_log, false);

  v_ok := false;
  begin
    perform set_config('request.jwt.claims', format('{"sub":"%s","role":"authenticated"}', v_diego), true);
    execute 'set local role authenticated';
    insert into storage.objects (bucket_id, name, owner_id) values ('vehicle-files', 'parts/leak-f15/hack.pdf', 'leak');
    v_ok := true;
  exception when others then
    v_state := sqlstate;
  end;
  reset role;
  if v_ok then
    raise notice 'LEAK|FAIL|F15|con sólo logistics.document.write se subió un objeto a parts/';
  else
    raise notice 'LEAK|PASS|F15|con sólo logistics.document.write no se sube a parts/ (%)', v_state;
  end if;

  v_ok := false;
  begin
    perform set_config('request.jwt.claims', format('{"sub":"%s","role":"authenticated"}', v_diego), true);
    execute 'set local role authenticated';
    insert into storage.objects (bucket_id, name, owner_id) values ('vehicle-files', 'leak-f15-veh/doc.pdf', 'leak');
    v_ok := true;
  exception when others then
    v_state := sqlstate;
  end;
  reset role;
  if v_ok then
    raise notice 'LEAK|PASS|F15|control positivo: con logistics.document.write se sube fuera de parts/';
  else
    raise notice 'LEAK|FAIL|F15|control positivo roto: logistics.document.write no pudo subir fuera de parts/ (%)', v_state;
  end if;

  -- 5. Diego, con SÓLO parts.document.write: parts/ sí, el resto no.
  delete from public.user_roles where user_id = v_diego and role_id = v_r_log;
  insert into public.user_roles (user_id, role_id, is_primary) values (v_diego, v_r_docs, false);

  v_ok := false;
  begin
    perform set_config('request.jwt.claims', format('{"sub":"%s","role":"authenticated"}', v_diego), true);
    execute 'set local role authenticated';
    insert into storage.objects (bucket_id, name, owner_id) values ('vehicle-files', 'leak-f15-veh/doc2.pdf', 'leak');
    v_ok := true;
  exception when others then
    v_state := sqlstate;
  end;
  reset role;
  if v_ok then
    raise notice 'LEAK|FAIL|F15|con sólo parts.document.write se subió un objeto fuera de parts/';
  else
    raise notice 'LEAK|PASS|F15|con sólo parts.document.write no se sube fuera de parts/ (%)', v_state;
  end if;

  v_ok := false;
  begin
    perform set_config('request.jwt.claims', format('{"sub":"%s","role":"authenticated"}', v_diego), true);
    execute 'set local role authenticated';
    insert into storage.objects (bucket_id, name, owner_id) values ('vehicle-files', 'parts/leak-f15/ok.pdf', 'leak');
    v_ok := true;
  exception when others then
    v_state := sqlstate;
  end;
  reset role;
  if v_ok then
    raise notice 'LEAK|PASS|F15|control positivo: con parts.document.write se sube a parts/';
  else
    raise notice 'LEAK|FAIL|F15|control positivo roto: parts.document.write no pudo subir a parts/ (%)', v_state;
  end if;

  -- 6. Control positivo de la tabla: con parts.document.write inserta un documento (y la base
  -- le pone quién lo subió).
  v_ok := false;
  begin
    perform set_config('request.jwt.claims', format('{"sub":"%s","role":"authenticated"}', v_diego), true);
    execute 'set local role authenticated';
    insert into public.part_item_documents (item_id, document_type_id, status, storage_path)
    values (v_item, v_type, 'uploaded', format('parts/%s/%s/ok.pdf', v_proj, v_item));
    v_ok := true;
  exception when others then
    v_state := sqlstate;
  end;
  reset role;
  if v_ok and exists (select 1 from public.part_item_documents where storage_path = format('parts/%s/%s/ok.pdf', v_proj, v_item) and uploaded_by = v_diego) then
    raise notice 'LEAK|PASS|F15|control positivo: con parts.document.write inserta un documento y queda como quien lo subió';
  else
    raise notice 'LEAK|FAIL|F15|control positivo roto: parts.document.write no pudo insertar un documento (%)', v_state;
  end if;
end;
$$;

reset role;

-- ═══ F16 · B7: el admin (sin parts.cost.read) no lee NINGÚN costo de repuestos por la API ═══
-- 20261002300000 (docs/repuestos-y-flujos.md §5.1, §6.5, §6.7, §14 #2): compras y pagos del cliente
-- viven en dos tablas propias y la clave de lectura (parts.cost.read) se siembra SÓLO en `owner`:
-- el admin no recibe nada por migración. La regla es que sin la clave ninguna llamada a la API
-- devuelve un costo — ni por las tablas, ni por una vista, ni por la RPC del margen, ni por un
-- join, ni por el nombre de un proveedor que sólo una compra referencia. El riesgo es el de F6–F11
-- (una tabla o función nueva con privilegios de más) más uno propio de los costos: que otra puerta
-- de lectura —una vista, una función DEFINER— los devuelva sin pasar por la RLS. Siete cosas:
--   1. anon no tiene privilegio alguno sobre las dos tablas ni EXECUTE sobre el margen;
--   2. authenticated no tiene INSERT/UPDATE de tabla entera (sólo por columna: el cliente no escribe
--      created_by/updated_by ni mueve una compra de proyecto);
--   3. el admin y un asesor sin la clave leen 0 filas de cada tabla, 0 por id y 0 por un join;
--   4. la RPC del margen les da 42501, no un margen de «precios menos cero»;
--   5. el nombre de un proveedor que sólo referencia una compra no se revela sin la clave;
--   6. BARRIDO: ninguna tabla ni vista de public y web, leída como admin, contiene un valor sembrado
--      de costos (incluidas todas las que no son de repuestos);
--   7. controles positivos: el dueño sí las lee, el margen cuadra, y el admin NO tiene las claves.
do $$
declare
  v_owner    constant uuid := '00000000-0000-0000-0000-000000000001';
  v_admin    constant uuid := '00000000-0000-0000-0000-000000000002';
  v_diego    constant uuid := '00000000-0000-0000-0000-000000000005';
  v_pattern  constant text := '(91234\.56|45617\.28|83456\.78|SENTINELA-F16)';
  v_ps       uuid;
  v_proj     uuid;
  v_item     uuid;
  v_item2    uuid;
  v_co       uuid;
  v_role     uuid;
  v_n        bigint;
  v_bad      text;
  v_ok       boolean;
  v_state    text;
  v_margin   jsonb;
  r          record;
  v_cols     text;
  v_hits     text[] := '{}';
  v_errors   text[] := '{}';
  v_checked  integer := 0;
  v_actor    text;
  v_uid      uuid;
begin
  reset role;

  -- 1. anon: ningún privilegio, ni de tabla ni de columna, y la RPC cerrada.
  select string_agg(t || ':' || p, ', ' order by t, p) into v_bad
    from unnest(array['part_purchases', 'part_project_payments']) t
   cross join unnest(array['SELECT', 'INSERT', 'UPDATE', 'DELETE', 'TRUNCATE', 'REFERENCES', 'TRIGGER']) p
   where has_table_privilege('anon', 'public.' || t, p)
      or (p in ('SELECT', 'INSERT', 'UPDATE', 'REFERENCES') and has_any_column_privilege('anon', 'public.' || t, p));
  if v_bad is null then
    raise notice 'LEAK|PASS|F16|anon no tiene ningún privilegio sobre las tablas de costos de repuestos';
  else
    raise notice 'LEAK|FAIL|F16|anon tiene privilegios sobre costos de repuestos: %', v_bad;
  end if;
  v_ok := false;
  begin
    execute 'set local role anon';
    perform count(*) from public.part_purchases;
    v_ok := true;
  exception when insufficient_privilege then
    v_ok := false;
  end;
  reset role;
  if v_ok then
    raise notice 'LEAK|FAIL|F16|anon pudo leer part_purchases';
  else
    raise notice 'LEAK|PASS|F16|un SELECT como anon sobre part_purchases falla con 42501';
  end if;
  select string_agg(p.proname, ', ' order by p.proname) into v_bad
    from pg_proc p
   where p.pronamespace = 'public'::regnamespace
     and p.proname in ('part_projects_margin', 'stamp_part_cost_row', 'enforce_part_purchase_item_project')
     and has_function_privilege('anon', p.oid, 'EXECUTE');
  if v_bad is null then
    raise notice 'LEAK|PASS|F16|anon no tiene EXECUTE sobre el margen ni sobre las guardas de costos';
  else
    raise notice 'LEAK|FAIL|F16|anon tiene EXECUTE sobre: %', v_bad;
  end if;

  -- 2. authenticated: nada de tabla entera para escribir, nada de TRUNCATE.
  select string_agg(t || ':' || p, ', ' order by t, p) into v_bad
    from unnest(array['part_purchases', 'part_project_payments']) t
   cross join unnest(array['INSERT', 'UPDATE', 'TRUNCATE']) p
   where has_table_privilege('authenticated', 'public.' || t, p);
  if v_bad is null then
    raise notice 'LEAK|PASS|F16|authenticated no tiene INSERT/UPDATE/TRUNCATE de tabla entera sobre los costos (sólo por columna)';
  else
    raise notice 'LEAK|FAIL|F16|authenticated puede escribir de tabla entera: %', v_bad;
  end if;
  select string_agg(t || '.' || c, ', ' order by t, c) into v_bad
    from unnest(array['part_purchases', 'part_project_payments']) t
   cross join unnest(array['created_by', 'updated_by', 'created_at', 'id']) c
   where has_column_privilege('authenticated', 'public.' || t, c, 'INSERT')
      or has_column_privilege('authenticated', 'public.' || t, c, 'UPDATE');
  if v_bad is null then
    raise notice 'LEAK|PASS|F16|el cliente no escribe created_by/updated_by/created_at/id de compras ni pagos';
  else
    raise notice 'LEAK|FAIL|F16|el cliente puede escribir columnas selladas: %', v_bad;
  end if;

  -- Las secciones anteriores le dieron a Diego roles aditivos de prueba: se los quita para medir el
  -- caso «sin ninguna clave» de verdad (todo vive en una sola transacción).
  delete from public.user_roles
   where user_id = v_diego
     and role_id in (select id from public.roles where key like 'leak_probe_%');

  -- Fixture como postgres. Dos monedas, y valores que NADA más del sistema contiene.
  insert into public.part_states (name, created_by, sort_order, is_initial)
  values ('LEAK-PROBE F16', v_owner, 9895, true) returning id into v_ps;
  insert into public.part_projects (vehicle_label, client_name, created_by)
  values ('LEAK-PROBE F16', 'x', v_owner) returning id into v_proj;
  insert into public.part_items (project_id, description, current_state_id, price, price_currency, created_by)
  values (v_proj, 'LEAK-PROBE F16 i1', v_ps, 100.00, 'USD', v_owner) returning id into v_item;
  insert into public.part_items (project_id, description, current_state_id, price, price_currency, created_by)
  values (v_proj, 'LEAK-PROBE F16 i2', v_ps, 700.00, 'BOB', v_owner) returning id into v_item2;
  insert into public.contact_companies (name, visibility, owner_id)
  values ('LEAK-PROBE F16 proveedor', 'shared', v_owner) returning id into v_co;
  insert into public.part_purchases (project_id, item_id, supplier_company_id, description, quantity, unit_cost, total, currency, created_by)
  values (v_proj, v_item, v_co, 'SENTINELA-F16 compra USD', 2, 45617.28, 91234.56, 'USD', v_owner);
  insert into public.part_purchases (project_id, description, quantity, total, currency, created_by)
  values (v_proj, 'LEAK-PROBE F16 compra BOB', 1, 300.00, 'BOB', v_owner);
  insert into public.part_project_payments (project_id, amount, currency, created_by)
  values (v_proj, 83456.78, 'BOB', v_owner);

  insert into public.roles (key, name, is_system, sort_order)
  values ('leak_probe_f16_read', 'LEAK-PROBE F16 ver repuestos', false, 995) returning id into v_role;
  insert into public.role_permissions (role_id, permission_key) values (v_role, 'parts.project.read');
  insert into public.user_roles (user_id, role_id, is_primary) values (v_diego, v_role, false);

  -- 3-5. El admin (Laura: sin parts.cost.read) y Diego (con parts.project.read y SIN costos).
  foreach v_actor in array array['admin', 'asesor con parts.project.read'] loop
    v_uid := case when v_actor = 'admin' then v_admin else v_diego end;

    perform set_config('request.jwt.claims', format('{"sub":"%s","role":"authenticated"}', v_uid), true);
    execute 'set local role authenticated';
    select count(*) into v_n from public.part_purchases;
    reset role;
    if v_n = 0 then
      raise notice 'LEAK|PASS|F16|% lee 0 compras aunque existen', v_actor;
    else
      raise notice 'LEAK|FAIL|F16|% leyó % compra(s) sin parts.cost.read', v_actor, v_n;
    end if;

    perform set_config('request.jwt.claims', format('{"sub":"%s","role":"authenticated"}', v_uid), true);
    execute 'set local role authenticated';
    select count(*) into v_n from public.part_project_payments;
    reset role;
    if v_n = 0 then
      raise notice 'LEAK|PASS|F16|% lee 0 pagos del cliente aunque existen', v_actor;
    else
      raise notice 'LEAK|FAIL|F16|% leyó % pago(s) sin parts.cost.read', v_actor, v_n;
    end if;

    perform set_config('request.jwt.claims', format('{"sub":"%s","role":"authenticated"}', v_uid), true);
    execute 'set local role authenticated';
    select count(*) into v_n
      from public.part_projects p
      join public.part_purchases pu on pu.project_id = p.id
      left join public.part_items i on i.id = pu.item_id
     where p.id = v_proj;
    reset role;
    if v_n = 0 then
      raise notice 'LEAK|PASS|F16|% no trae compras por un join desde el proyecto ni desde el repuesto', v_actor;
    else
      raise notice 'LEAK|FAIL|F16|% trajo % fila(s) de compras por un join', v_actor, v_n;
    end if;

    -- 4. La RPC del margen se NIEGA.
    v_ok := false;
    begin
      perform set_config('request.jwt.claims', format('{"sub":"%s","role":"authenticated"}', v_uid), true);
      execute 'set local role authenticated';
      select to_jsonb(m) into v_margin from public.part_projects_margin(array[v_proj]) m limit 1;
      v_ok := true;
    exception when others then
      v_state := sqlstate;
    end;
    reset role;
    if v_ok then
      raise notice 'LEAK|FAIL|F16|% obtuvo un margen sin parts.cost.read: %', v_actor, v_margin;
    elsif v_state = '42501' then
      raise notice 'LEAK|PASS|F16|% no obtiene el margen: 42501', v_actor;
    else
      raise notice 'LEAK|FAIL|F16|el margen para % falló con % en vez de 42501', v_actor, v_state;
    end if;

    -- 5. El proveedor que sólo referencia una compra no se nombra.
    perform set_config('request.jwt.claims', format('{"sub":"%s","role":"authenticated"}', v_uid), true);
    execute 'set local role authenticated';
    select count(*) into v_n from public.parts_contact_names(array[v_co]);
    reset role;
    if v_n = 0 then
      raise notice 'LEAK|PASS|F16|% no obtiene el nombre del proveedor de una compra', v_actor;
    else
      raise notice 'LEAK|FAIL|F16|% obtuvo el nombre del proveedor de una compra', v_actor;
    end if;

    -- 6. BARRIDO: toda tabla y vista de public y web, con las columnas legibles para ese actor.
    v_hits := '{}'; v_errors := '{}'; v_checked := 0;
    for r in
      select n.nspname as sch, c.relname as rel, c.oid as oid
        from pg_class c
        join pg_namespace n on n.oid = c.relnamespace
       where n.nspname in ('public', 'web') and c.relkind in ('r', 'v', 'm', 'p')
       order by n.nspname, c.relname
    loop
      begin
        perform set_config('request.jwt.claims', format('{"sub":"%s","role":"authenticated"}', v_uid), true);
        execute 'set local role authenticated';
        select string_agg(quote_ident(a.attname), ', ' order by a.attnum) into v_cols
          from pg_attribute a
         where a.attrelid = r.oid and a.attnum > 0 and not a.attisdropped
           and has_column_privilege(r.oid, a.attnum, 'SELECT');
        if v_cols is not null then
          execute format('select count(*) from (select %s from %I.%I) t where to_jsonb(t)::text ~ %L',
                         v_cols, r.sch, r.rel, v_pattern) into v_n;
          v_checked := v_checked + 1;
          if v_n > 0 then
            v_hits := v_hits || (r.sch || '.' || r.rel);
          end if;
        end if;
      exception when others then
        v_errors := v_errors || (r.sch || '.' || r.rel || ':' || sqlstate);
      end;
      reset role;
    end loop;
    if cardinality(v_errors) = 0 and v_checked > 100 and cardinality(v_hits) = 0 then
      raise notice 'LEAK|PASS|F16|barrido como %: % tablas y vistas de public y web, ninguna contiene un valor de costos', v_actor, v_checked;
    else
      raise notice 'LEAK|FAIL|F16|barrido como %: % revisadas, aciertos [%], errores [%]', v_actor, v_checked, array_to_string(v_hits, ', '), array_to_string(v_errors, ', ');
    end if;
  end loop;

  -- 7. Controles positivos. El dueño lee las tablas y el margen cuadra POR MONEDA.
  perform set_config('request.jwt.claims', format('{"sub":"%s","role":"authenticated"}', v_owner), true);
  execute 'set local role authenticated';
  select count(*) into v_n from public.part_purchases where project_id = v_proj;
  select coalesce(jsonb_object_agg(m.currency, jsonb_build_object('sales', m.sales, 'purchases', m.purchases, 'margin', m.margin)), '{}'::jsonb)
    into v_margin from public.part_projects_margin(array[v_proj]) m;
  reset role;
  if v_n = 2 then
    raise notice 'LEAK|PASS|F16|control positivo: el dueño lee las 2 compras del proyecto';
  else
    raise notice 'LEAK|FAIL|F16|control positivo roto: el dueño leyó % compra(s), se esperaban 2', v_n;
  end if;
  if (v_margin -> 'USD' ->> 'margin')::numeric = 100.00 - 91234.56
     and (v_margin -> 'BOB' ->> 'margin')::numeric = 700.00 - 300.00 then
    raise notice 'LEAK|PASS|F16|control positivo: el margen del dueño cuadra por moneda (USD 100 − 91234,56; BOB 700 − 300), sin restar monedas distintas';
  else
    raise notice 'LEAK|FAIL|F16|control positivo roto: margen del dueño = %', v_margin;
  end if;

  -- El admin NO tiene las claves de costos (decisión #2: sólo owner, por migración).
  perform set_config('request.jwt.claims', format('{"sub":"%s","role":"authenticated"}', v_admin), true);
  execute 'set local role authenticated';
  select count(*) into v_n
    from unnest(array['parts.cost.read', 'parts.cost.write']) k
   where public.has_permission(k);
  reset role;
  if v_n = 0 then
    raise notice 'LEAK|PASS|F16|el admin no tiene parts.cost.read ni parts.cost.write (la migración las siembra sólo en owner)';
  else
    raise notice 'LEAK|FAIL|F16|el admin tiene % clave(s) de costos', v_n;
  end if;
  perform set_config('request.jwt.claims', format('{"sub":"%s","role":"authenticated"}', v_owner), true);
  execute 'set local role authenticated';
  select count(*) into v_n
    from unnest(array['parts.cost.read', 'parts.cost.write']) k
   where public.has_permission(k);
  reset role;
  if v_n = 2 then
    raise notice 'LEAK|PASS|F16|control positivo: el dueño tiene las dos claves de costos';
  else
    raise notice 'LEAK|FAIL|F16|control positivo roto: el dueño tiene % de 2 claves de costos', v_n;
  end if;
end;
$$;

-- ═══ F17 · B8: el stock se escribe sólo por RPC, y mover un repuesto con compras no revela ningún costo ═══
-- 20261002320000 (docs/repuestos-y-flujos.md §6.2, §10.2, decisión #6 de §14): el stock de repuestos
-- (surplus_at / surplus_note), sus dos salidas (reasignar o vender suelto) y los contenedores
-- agregan cuatro funciones para el usuario y dos guardas. El riesgo es el de F11–F16 (una función
-- nueva con EXECUTE de más) más uno propio: move_part_item_to_project es DEFINER y MUEVE compras
-- (costos) con el repuesto, y la hoja del stock nace al lado de los costos. Cinco cosas:
--   1. anon no tiene EXECUTE sobre ninguna de las seis, y authenticated no ejecuta las guardas;
--   2. authenticated no puede escribir surplus_at ni surplus_note: la única puerta son las RPC;
--   3. el admin (SIN parts.cost.read) mueve un repuesto con una compra de monto centinela y la
--      respuesta NO cuenta compras ni nombra un monto; la compra viajó igual (el margen de los dos
--      proyectos tiene que quedar bien);
--   4. la cuenta de compras de un proveedor es un entero, y borrar al proveedor da un mensaje
--      legible que no trae ningún monto;
--   5. control positivo: el dueño (con la clave) sí recibe la cuenta de compras movidas.
do $$
declare
  v_owner    constant uuid := '00000000-0000-0000-0000-000000000001';
  v_admin    constant uuid := '00000000-0000-0000-0000-000000000002';
  v_funcs    constant text[] := array[
    'mark_part_item_surplus', 'move_part_item_to_project', 'part_container_groups',
    'part_company_purchase_count', 'enforce_part_project_kind_immutable',
    'enforce_contact_company_no_part_purchases'];
  v_bad      text;
  v_ok       boolean;
  v_state    uuid;
  v_pa       uuid;
  v_pb       uuid;
  v_item     uuid;
  v_co       uuid;
  v_res      jsonb;
  v_msg      text;
  v_where    uuid;
begin
  reset role;

  -- 1. EXECUTE de las seis.
  select string_agg(p.proname, ', ' order by p.proname) into v_bad
    from pg_proc p
   where p.pronamespace = 'public'::regnamespace
     and p.proname = any(v_funcs)
     and has_function_privilege('anon', p.oid, 'EXECUTE');
  if v_bad is null then
    raise notice 'LEAK|PASS|F17|anon no tiene EXECUTE sobre las RPC de stock y contenedores ni sobre sus guardas';
  else
    raise notice 'LEAK|FAIL|F17|anon tiene EXECUTE sobre: %', v_bad;
  end if;

  select string_agg(p.proname, ', ' order by p.proname) into v_bad
    from pg_proc p
   where p.pronamespace = 'public'::regnamespace
     and p.proname in ('enforce_part_project_kind_immutable', 'enforce_contact_company_no_part_purchases')
     and has_function_privilege('authenticated', p.oid, 'EXECUTE');
  if v_bad is null then
    raise notice 'LEAK|PASS|F17|authenticated no puede ejecutar las guardas internas del stock';
  else
    raise notice 'LEAK|FAIL|F17|authenticated tiene EXECUTE sobre la guarda interna: %', v_bad;
  end if;

  -- 2. El stock no se escribe por la API.
  select string_agg('UPDATE part_items.' || c, ', ' order by c) into v_bad
    from unnest(array['surplus_at', 'surplus_note', 'project_id']) c
   where has_column_privilege('authenticated', 'public.part_items', c, 'UPDATE')
      or has_column_privilege('anon', 'public.part_items', c, 'UPDATE');
  if v_bad is null then
    raise notice 'LEAK|PASS|F17|nadie escribe surplus_at, surplus_note ni project_id por la API (sólo las RPC)';
  else
    raise notice 'LEAK|FAIL|F17|columnas de stock escribibles por la API: %', v_bad;
  end if;

  -- 3. Un repuesto con una compra de monto centinela, movido por el admin.
  insert into public.part_states (name, sort_order, is_initial)
  values ('F17 inicial', 99990, true) returning id into v_state;
  insert into public.part_projects (vehicle_label, client_name)
  values ('F17 A', 'Cliente F17 A') returning id into v_pa;
  insert into public.part_projects (vehicle_label, client_name)
  values ('F17 B', 'Cliente F17 B') returning id into v_pb;
  insert into public.part_items (project_id, description, current_state_id, price, price_currency)
  values (v_pa, 'F17 repuesto', v_state, 10, 'USD') returning id into v_item;
  insert into public.part_purchases (project_id, item_id, description, total, currency)
  values (v_pa, v_item, 'compra F17', 77777.77, 'USD');

  perform set_config('request.jwt.claims', format('{"sub":"%s","role":"authenticated"}', v_admin), true);
  execute 'set local role authenticated';
  perform public.mark_part_item_surplus(v_item, 'sobrante F17');
  v_res := public.move_part_item_to_project(v_item, v_pa, v_pb);
  reset role;
  if v_res ->> 'purchases_moved' is null and v_res::text !~ '77777' and v_res::text !~ 'USD' then
    raise notice 'LEAK|PASS|F17|el admin mueve un repuesto con compras y la respuesta no cuenta compras ni trae un monto';
  else
    raise notice 'LEAK|FAIL|F17|la respuesta de mover un repuesto reveló costos al admin: %', v_res;
  end if;
  select pu.project_id into v_where from public.part_purchases pu where pu.item_id = v_item;
  if v_where = v_pb then
    raise notice 'LEAK|PASS|F17|la compra viajó con el repuesto aunque quien lo movió no tenga parts.cost.read';
  else
    raise notice 'LEAK|FAIL|F17|la compra quedó en el proyecto de origen: el margen de los dos proyectos quedaría mal';
  end if;

  -- 4. La cuenta de compras de un proveedor y el mensaje de borrado: un entero, ningún monto.
  insert into public.contact_companies (name, visibility, owner_id)
  values ('F17 proveedor', 'shared', v_owner) returning id into v_co;
  update public.part_purchases set supplier_company_id = v_co where item_id = v_item;
  perform set_config('request.jwt.claims', format('{"sub":"%s","role":"authenticated"}', v_admin), true);
  execute 'set local role authenticated';
  v_ok := public.part_company_purchase_count(v_co) = 1;
  v_msg := null;
  begin
    delete from public.contact_companies where id = v_co;
  exception when others then
    v_msg := sqlerrm;
  end;
  reset role;
  if v_ok and v_msg is not null and v_msg ~ '1 compra' and v_msg !~ '77777' then
    raise notice 'LEAK|PASS|F17|el admin ve la cuenta de compras de un proveedor (1) y el borrado se frena sin revelar un monto';
  else
    raise notice 'LEAK|FAIL|F17|cuenta/borrado del proveedor: ok=% mensaje=%', v_ok, v_msg;
  end if;

  -- 5. Control positivo: el dueño (con la clave) recibe la cuenta de compras movidas.
  update public.part_items set surplus_at = now(), surplus_note = 'otra vez F17' where id = v_item;
  perform set_config('request.jwt.claims', format('{"sub":"%s","role":"authenticated"}', v_owner), true);
  execute 'set local role authenticated';
  v_res := public.move_part_item_to_project(v_item, v_pb, v_pa);
  reset role;
  if (v_res ->> 'purchases_moved')::integer = 1 then
    raise notice 'LEAK|PASS|F17|control positivo: el dueño sí recibe cuántas compras viajaron con el repuesto';
  else
    raise notice 'LEAK|FAIL|F17|control positivo roto: el dueño recibió %', v_res;
  end if;
end;
$$;

-- ═══ F18 · B9: la configuración del cotizador de repuestos no se lee ni se escribe sin su clave, y sólo se agrega ═══
-- 20261002330000 y 20261002350000 (docs/repuestos-y-flujos.md §9.1, §5.1): part_quote_settings,
-- part_logistics_brackets, part_type_box_rates y part_box_sizes se leen y se escriben con
-- parts.quote_config.write (la lectura la abre además parts.quote.write, F19). El factor de los importados es el
-- margen del negocio: no es para todo el que lee repuestos. Cinco cosas:
--   1. anon no tiene ningún privilegio sobre las cuatro tablas ni EXECUTE sobre sus dos funciones;
--   2. un asesor SIN la clave no lee ni una fila de las cuatro (aunque haya) y no puede insertar en ninguna;
--   3. part_quote_settings sólo se agrega: ni el dueño la actualiza ni la borra;
--   4. la clave la tienen owner y admin, y nadie más;
--   5. control positivo: el dueño y el admin sí leen y sí insertan (sin esto 1–3 pasarían con las tablas rotas).
do $$
declare
  v_owner    constant uuid := '00000000-0000-0000-0000-000000000001';
  v_admin    constant uuid := '00000000-0000-0000-0000-000000000002';
  v_adv      constant uuid := '00000000-0000-0000-0000-000000000004';
  v_tables   constant text[] := array['part_quote_settings', 'part_logistics_brackets', 'part_type_box_rates', 'part_box_sizes'];
  v_type     uuid;
  v_bad      text;
  v_n        bigint;
  v_total    bigint := 0;
  v_ok       boolean;
  v_holders  text;
  v_actor    uuid;
  r          record;
begin
  reset role;

  -- 1. anon.
  select string_agg(t || ':' || p, ', ' order by t, p) into v_bad
    from unnest(v_tables) t
   cross join unnest(array['SELECT', 'INSERT', 'UPDATE', 'DELETE', 'TRUNCATE', 'REFERENCES', 'TRIGGER']) p
   where has_table_privilege('anon', 'public.' || t, p)
      or (p in ('SELECT', 'INSERT', 'UPDATE', 'REFERENCES') and has_any_column_privilege('anon', 'public.' || t, p));
  if v_bad is null then
    raise notice 'LEAK|PASS|F18|anon no tiene ningún privilegio sobre las tablas de la configuración del cotizador de repuestos';
  else
    raise notice 'LEAK|FAIL|F18|anon tiene privilegios sobre la configuración del cotizador: %', v_bad;
  end if;
  select string_agg(p.proname, ', ' order by p.proname) into v_bad
    from pg_proc p
   where p.pronamespace = 'public'::regnamespace
     and p.proname in ('stamp_part_quote_config_row', 'enforce_part_logistics_bracket_overlap')
     and (has_function_privilege('anon', p.oid, 'EXECUTE') or has_function_privilege('authenticated', p.oid, 'EXECUTE'));
  if v_bad is null then
    raise notice 'LEAK|PASS|F18|ni anon ni authenticated ejecutan las dos guardas de la configuración del cotizador';
  else
    raise notice 'LEAK|FAIL|F18|se pueden ejecutar desde la API: %', v_bad;
  end if;

  -- Fixture (como postgres): una fila en cada tabla, que alguien SIN la clave no tiene que ver.
  insert into public.part_types (name) values ('F18 tipo') returning id into v_type;
  insert into public.part_quote_settings (import_factor, local_surcharge) values (1.15, 0.04);
  insert into public.part_logistics_brackets (min_cost, max_cost, amount) values (0, 100, 30);
  insert into public.part_type_box_rates (part_type_id, amount) values (v_type, 12);
  insert into public.part_box_sizes (amount) values (20);

  -- 2. Un asesor sin la clave: ni una fila, ni un insert.
  perform set_config('request.jwt.claims', format('{"sub":"%s","role":"authenticated"}', v_adv), true);
  execute 'set local role authenticated';
  for r in select t from unnest(v_tables) t loop
    execute format('select count(*) from public.%I', r.t) into v_n;
    v_total := v_total + v_n;
  end loop;
  reset role;
  if v_total = 0 then
    raise notice 'LEAK|PASS|F18|un asesor sin parts.quote_config.write no lee ni una fila de las cuatro tablas de la configuración';
  else
    raise notice 'LEAK|FAIL|F18|un asesor sin la clave leyó % fila(s) de la configuración del cotizador', v_total;
  end if;
  v_bad := '';
  perform set_config('request.jwt.claims', format('{"sub":"%s","role":"authenticated"}', v_adv), true);
  for r in
    select * from (values
      ('part_quote_settings',    'insert into public.part_quote_settings (import_factor, local_surcharge) values (2, 0.1)'),
      ('part_logistics_brackets','insert into public.part_logistics_brackets (min_cost, max_cost, amount) values (500, 600, 1)'),
      ('part_type_box_rates',    format('insert into public.part_type_box_rates (part_type_id, amount, currency) values (%L, 1, ''BOB'')', v_type)),
      ('part_box_sizes',         'insert into public.part_box_sizes (amount) values (60)')
    ) x(t, q)
  loop
    v_ok := false;
    begin
      execute 'set local role authenticated';
      execute r.q;
      v_ok := true;
    exception when insufficient_privilege then
      v_ok := false;
    end;
    reset role;
    if v_ok then
      v_bad := v_bad || r.t || ' ';
    end if;
  end loop;
  if v_bad = '' then
    raise notice 'LEAK|PASS|F18|un asesor sin la clave no puede insertar en ninguna de las cuatro tablas (42501)';
  else
    raise notice 'LEAK|FAIL|F18|un asesor sin la clave insertó en: %', v_bad;
  end if;

  -- 3. part_quote_settings sólo se agrega: ni el dueño actualiza ni borra.
  perform set_config('request.jwt.claims', format('{"sub":"%s","role":"authenticated"}', v_owner), true);
  v_bad := '';
  foreach v_holders in array array['update public.part_quote_settings set import_factor = 9', 'delete from public.part_quote_settings'] loop
    v_ok := false;
    begin
      execute 'set local role authenticated';
      execute v_holders;
      v_ok := true;
    exception when insufficient_privilege then
      v_ok := false;
    end;
    reset role;
    if v_ok then
      v_bad := v_bad || v_holders || '; ';
    end if;
  end loop;
  if v_bad = '' then
    raise notice 'LEAK|PASS|F18|ni el dueño actualiza ni borra part_quote_settings: sólo se agrega';
  else
    raise notice 'LEAK|FAIL|F18|part_quote_settings se pudo modificar: %', v_bad;
  end if;

  -- 4. Quién tiene la clave.
  select string_agg(r2.key, ',' order by r2.key) into v_holders
    from public.role_permissions rp join public.roles r2 on r2.id = rp.role_id
   where rp.permission_key = 'parts.quote_config.write';
  if v_holders = 'admin,owner' then
    raise notice 'LEAK|PASS|F18|parts.quote_config.write la tienen owner y admin, y ningún otro rol';
  else
    raise notice 'LEAK|FAIL|F18|parts.quote_config.write la tienen: %', coalesce(v_holders, '(nadie)');
  end if;

  -- 5. Control positivo: el dueño y el admin leen las tres tablas e insertan.
  v_bad := '';
  foreach v_actor in array array[v_owner, v_admin] loop
    perform set_config('request.jwt.claims', format('{"sub":"%s","role":"authenticated"}', v_actor), true);
    execute 'set local role authenticated';
    v_total := 0;
    for r in select t from unnest(v_tables) t loop
      execute format('select count(*) from public.%I', r.t) into v_n;
      if v_n = 0 then
        v_bad := v_bad || v_actor || ':' || r.t || ' ';
      end if;
    end loop;
    begin
      insert into public.part_logistics_brackets (min_cost, max_cost, amount) values (1000, 1100, 90);
      delete from public.part_logistics_brackets where min_cost = 1000;
    exception when others then
      v_bad := v_bad || v_actor || ':insert(' || sqlstate || ') ';
    end;
    reset role;
  end loop;
  if v_bad = '' then
    raise notice 'LEAK|PASS|F18|control positivo: el dueño y el admin leen las cuatro tablas e insertan un tramo';
  else
    raise notice 'LEAK|FAIL|F18|control positivo roto: %', v_bad;
  end if;
end;
$$;

reset role;

-- ═══ F19 · B10: las cotizaciones de repuestos llevan costos y se abren sólo con su clave; la foto no se escribe ═══
-- 20261002360000 (docs/repuestos-y-flujos.md §5.1, §6.7, §9.2): part_quotes y part_quote_lines llevan el costo,
-- la logística y la caja de cada línea. Se LEEN con parts.quote.write O parts.cost.read (quien cotiza ve lo que
-- cotiza; el dueño ve los costos) y con NINGUNA otra clave: ni con parts.project.read ni con parts.project.write.
-- Lo que se escribe pasa por create_part_quote / accept_part_quote, no por la API directa. Siete cosas:
--   1. anon no tiene privilegio alguno sobre las dos tablas ni EXECUTE sobre las dos funciones;
--   2. authenticated no inserta de tabla entera ni toca la foto, el estado, el proyecto ni la moneda de una
--      cotización, ni el quote_id ni el ítem de una línea (grants por columna);
--   3. quien lee y escribe repuestos pero no tiene ninguna de las dos claves lee 0 filas, por la tabla y por un
--      join, y no crea cotizaciones ni líneas (42501); parts.cost.read lee pero no escribe;
--   4. BARRIDO: ninguna tabla ni vista de public y web, leída por ese actor, contiene un valor sembrado de la
--      cotización (el costo, la descripción); y leída por quien sólo tiene parts.cost.read, sólo lo contiene
--      part_quote_lines — ninguna vista, ninguna otra tabla, ningún registro de auditoría;
--   5. accept_part_quote pide las DOS claves (sólo quote.write: 42501; sólo project.write: 42501) y no
--      devuelve costos;
--   6. la clave la tienen owner y admin, y nadie más;
--   7. controles positivos: quien cotiza y quien tiene parts.cost.read leen el valor sembrado; el dueño crea,
--      acepta (un ítem por línea, con el precio y la moneda) y la segunda aceptación da PT409 sin duplicar.
do $$
declare
  v_owner    constant uuid := '00000000-0000-0000-0000-000000000001';
  v_quote_u  constant uuid := '00000000-0000-0000-0000-000000000003';
  v_cost_u   constant uuid := '00000000-0000-0000-0000-000000000004';
  v_none_u   constant uuid := '00000000-0000-0000-0000-000000000005';
  v_pw_u     constant uuid := '00000000-0000-0000-0000-000000000008';
  v_pattern  constant text := '(66666\.66|SENTINELA-F19)';
  v_ps       uuid;
  v_proj     uuid;
  v_quote    uuid;
  v_role     uuid;
  v_n        bigint;
  v_bad      text;
  v_ok       boolean;
  v_state    text;
  v_stmt     text;
  v_res      jsonb;
  v_holders  text;
  v_actor    text;
  v_uid      uuid;
  v_hits     text[];
  v_errors   text[];
  v_checked  integer;
  v_cols     text;
  v_items    integer;
  r          record;
begin
  reset role;

  -- 1. anon: ningún privilegio, ni de tabla ni de columna, y las funciones cerradas.
  select string_agg(t || ':' || p, ', ' order by t, p) into v_bad
    from unnest(array['part_quotes', 'part_quote_lines']) t
   cross join unnest(array['SELECT', 'INSERT', 'UPDATE', 'DELETE', 'TRUNCATE', 'REFERENCES', 'TRIGGER']) p
   where has_table_privilege('anon', 'public.' || t, p)
      or (p in ('SELECT', 'INSERT', 'UPDATE', 'REFERENCES') and has_any_column_privilege('anon', 'public.' || t, p));
  if v_bad is null then
    raise notice 'LEAK|PASS|F19|anon no tiene ningún privilegio sobre las tablas de cotizaciones de repuestos';
  else
    raise notice 'LEAK|FAIL|F19|anon tiene privilegios sobre cotizaciones de repuestos: %', v_bad;
  end if;
  select string_agg(p.proname, ', ' order by p.proname) into v_bad
    from pg_proc p
   where p.pronamespace = 'public'::regnamespace
     and p.proname in ('create_part_quote', 'accept_part_quote')
     and has_function_privilege('anon', p.oid, 'EXECUTE');
  if v_bad is null then
    raise notice 'LEAK|PASS|F19|anon no tiene EXECUTE sobre create_part_quote ni accept_part_quote';
  else
    raise notice 'LEAK|FAIL|F19|anon tiene EXECUTE sobre: %', v_bad;
  end if;

  -- 2. Lo que authenticated NO escribe directo.
  select string_agg(x, ', ' order by x) into v_bad
    from (
      select 'part_quotes:INSERT' as x
       where has_table_privilege('authenticated', 'public.part_quotes', 'INSERT')
          or has_any_column_privilege('authenticated', 'public.part_quotes', 'INSERT')
      union all select 'part_quotes:UPDATE(tabla)'
       where has_table_privilege('authenticated', 'public.part_quotes', 'UPDATE')
      union all select 'part_quote_lines:INSERT(tabla)'
       where has_table_privilege('authenticated', 'public.part_quote_lines', 'INSERT')
      union all select 'part_quote_lines:UPDATE(tabla)'
       where has_table_privilege('authenticated', 'public.part_quote_lines', 'UPDATE')
      union all select 'TRUNCATE ' || t from unnest(array['part_quotes', 'part_quote_lines']) t
       where has_table_privilege('authenticated', 'public.' || t, 'TRUNCATE')
      union all select 'part_quotes.' || c || ':UPDATE'
        from unnest(array['project_id', 'currency', 'status', 'config_snapshot', 'accepted_at', 'accepted_by', 'created_by', 'updated_by', 'id']) c
       where has_column_privilege('authenticated', 'public.part_quotes', c, 'UPDATE')
      union all select 'part_quote_lines.' || c || ':' || p
        from unnest(array['quote_id', 'part_item_id', 'created_by', 'updated_by', 'created_at', 'id']) c
       cross join unnest(array['UPDATE', 'INSERT']) p
       where has_column_privilege('authenticated', 'public.part_quote_lines', c, p)
         and not (c = 'quote_id' and p = 'INSERT')
    ) q;
  if v_bad is null then
    raise notice 'LEAK|PASS|F19|authenticated no inserta cotizaciones y no toca su foto, estado, proyecto ni moneda; una línea no cambia de cotización ni escribe su ítem';
  else
    raise notice 'LEAK|FAIL|F19|authenticated puede escribir directo: %', v_bad;
  end if;

  -- Los actores: se les quitan los roles de prueba de las secciones anteriores y se les arma uno con SÓLO sus
  -- claves (todo vive en una sola transacción).
  delete from public.user_roles
   where user_id in (v_quote_u, v_cost_u, v_none_u, v_pw_u)
     and role_id in (select id from public.roles where key like 'leak_probe_%');

  insert into public.roles (key, name, is_system, sort_order)
  values ('leak_probe_f19_quote', 'LEAK-PROBE F19 cotizar', false, 996) returning id into v_role;
  insert into public.role_permissions (role_id, permission_key) values (v_role, 'parts.quote.write'), (v_role, 'parts.project.read');
  insert into public.user_roles (user_id, role_id, is_primary) values (v_quote_u, v_role, false);
  insert into public.roles (key, name, is_system, sort_order)
  values ('leak_probe_f19_cost', 'LEAK-PROBE F19 costos', false, 997) returning id into v_role;
  insert into public.role_permissions (role_id, permission_key) values (v_role, 'parts.cost.read');
  insert into public.user_roles (user_id, role_id, is_primary) values (v_cost_u, v_role, false);
  insert into public.roles (key, name, is_system, sort_order)
  values ('leak_probe_f19_rw', 'LEAK-PROBE F19 leer y escribir repuestos', false, 998) returning id into v_role;
  insert into public.role_permissions (role_id, permission_key)
  values (v_role, 'parts.project.read'), (v_role, 'parts.project.write'), (v_role, 'parts.item.advance');
  insert into public.user_roles (user_id, role_id, is_primary) values (v_none_u, v_role, false);
  insert into public.roles (key, name, is_system, sort_order)
  values ('leak_probe_f19_pw', 'LEAK-PROBE F19 sólo escribir repuestos', false, 999) returning id into v_role;
  insert into public.role_permissions (role_id, permission_key) values (v_role, 'parts.project.write'), (v_role, 'parts.project.read');
  insert into public.user_roles (user_id, role_id, is_primary) values (v_pw_u, v_role, false);

  -- Fixture (como postgres): configuración mínima en USD, una fase inicial, un proyecto, y UNA cotización creada
  -- por create_part_quote como el dueño con una línea de valores que nada más del sistema contiene.
  -- (F18 dejó sus propias filas en esta transacción: se empieza de cero.)
  delete from public.part_logistics_brackets;
  insert into public.part_quote_settings (import_factor, local_surcharge) values (1.15, 0.04);
  insert into public.part_logistics_brackets (min_cost, max_cost, amount) values (0, 100000, 30);
  insert into public.part_states (name, created_by, sort_order, is_initial)
  values ('LEAK-PROBE F19', v_owner, 9896, true) returning id into v_ps;
  insert into public.part_projects (vehicle_label, client_name, created_by)
  values ('LEAK-PROBE F19', 'x', v_owner) returning id into v_proj;

  perform set_config('request.jwt.claims', format('{"sub":"%s","role":"authenticated"}', v_owner), true);
  execute 'set local role authenticated';
  select public.create_part_quote(v_proj) into v_quote;
  reset role;
  insert into public.part_quote_lines (quote_id, block, description, quantity, cost, logistics_suggested, logistics_used, box_used, total)
  values (v_quote, 'import', 'SENTINELA-F19 línea', 3, 66666.66, 30, 30, 20, 99999.99);

  -- 3. Quien lee y escribe repuestos, sin ninguna de las dos claves.
  perform set_config('request.jwt.claims', format('{"sub":"%s","role":"authenticated"}', v_none_u), true);
  execute 'set local role authenticated';
  select count(*) into v_n from public.part_quotes;
  v_n := v_n + (select count(*) from public.part_quote_lines);
  v_n := v_n + (
    select count(*) from public.part_projects p
      join public.part_quotes q on q.project_id = p.id
      left join public.part_quote_lines l on l.quote_id = q.id
     where p.id = v_proj);
  reset role;
  if v_n = 0 then
    raise notice 'LEAK|PASS|F19|quien lee y escribe repuestos sin parts.quote.write ni parts.cost.read lee 0 cotizaciones y 0 líneas, también por un join';
  else
    raise notice 'LEAK|FAIL|F19|sin las claves se leyeron % fila(s) de cotizaciones', v_n;
  end if;
  foreach v_stmt in array array[
    format('select public.create_part_quote(%L)', v_proj),
    format('insert into public.part_quote_lines (quote_id, block, description, cost) values (%L, ''import'', ''x'', 1)', v_quote)
  ] loop
    v_ok := false;
    begin
      perform set_config('request.jwt.claims', format('{"sub":"%s","role":"authenticated"}', v_none_u), true);
      execute 'set local role authenticated';
      execute v_stmt;
      v_ok := true;
    exception when others then
      v_ok := false;
    end;
    reset role;
    if v_ok then
      raise notice 'LEAK|FAIL|F19|quien no tiene parts.quote.write pudo: %', left(v_stmt, 60);
    else
      raise notice 'LEAK|PASS|F19|sin parts.quote.write no se puede: %', left(v_stmt, 60);
    end if;
  end loop;
  -- parts.cost.read sólo LEE: tampoco escribe.
  v_ok := false;
  begin
    perform set_config('request.jwt.claims', format('{"sub":"%s","role":"authenticated"}', v_cost_u), true);
    execute 'set local role authenticated';
    insert into public.part_quote_lines (quote_id, block, description, cost) values (v_quote, 'import', 'x', 1);
    v_ok := true;
  exception when others then
    v_ok := false;
  end;
  reset role;
  if v_ok then
    raise notice 'LEAK|FAIL|F19|con sólo parts.cost.read se insertó una línea de cotización';
  else
    raise notice 'LEAK|PASS|F19|parts.cost.read lee las cotizaciones pero no las escribe';
  end if;

  -- 4. BARRIDO. Primero quien no tiene ninguna de las dos claves: el valor sembrado no está en NINGÚN lado.
  -- Después quien sólo tiene parts.cost.read: está en part_quote_lines y en ningún otro lado.
  foreach v_actor in array array['sin claves', 'parts.cost.read'] loop
    v_uid := case when v_actor = 'sin claves' then v_none_u else v_cost_u end;
    v_hits := '{}'; v_errors := '{}'; v_checked := 0;
    for r in
      select n.nspname as sch, c.relname as rel, c.oid as oid
        from pg_class c
        join pg_namespace n on n.oid = c.relnamespace
       where n.nspname in ('public', 'web') and c.relkind in ('r', 'v', 'm', 'p')
       order by n.nspname, c.relname
    loop
      begin
        perform set_config('request.jwt.claims', format('{"sub":"%s","role":"authenticated"}', v_uid), true);
        execute 'set local role authenticated';
        select string_agg(quote_ident(a.attname), ', ' order by a.attnum) into v_cols
          from pg_attribute a
         where a.attrelid = r.oid and a.attnum > 0 and not a.attisdropped
           and has_column_privilege(r.oid, a.attnum, 'SELECT');
        if v_cols is not null then
          execute format('select count(*) from (select %s from %I.%I) t where to_jsonb(t)::text ~ %L',
                         v_cols, r.sch, r.rel, v_pattern) into v_n;
          v_checked := v_checked + 1;
          if v_n > 0 then
            v_hits := v_hits || (r.sch || '.' || r.rel);
          end if;
        end if;
      exception when others then
        v_errors := v_errors || (r.sch || '.' || r.rel || ':' || sqlstate);
      end;
      reset role;
    end loop;
    if cardinality(v_errors) = 0 and v_checked > 100
       and ((v_actor = 'sin claves' and cardinality(v_hits) = 0)
         or (v_actor = 'parts.cost.read' and v_hits = array['public.part_quote_lines'])) then
      raise notice 'LEAK|PASS|F19|barrido como %: % tablas y vistas de public y web; el valor sembrado aparece donde debe (%)', v_actor, v_checked, coalesce(nullif(array_to_string(v_hits, ', '), ''), 'en ninguna');
    else
      raise notice 'LEAK|FAIL|F19|barrido como %: % revisadas, aciertos [%], errores [%]', v_actor, v_checked, array_to_string(v_hits, ', '), array_to_string(v_errors, ', ');
    end if;
  end loop;

  -- 5. Aceptar pide las DOS claves.
  foreach v_uid in array array[v_quote_u, v_pw_u] loop
    v_ok := false;
    v_state := null;
    begin
      perform set_config('request.jwt.claims', format('{"sub":"%s","role":"authenticated"}', v_uid), true);
      execute 'set local role authenticated';
      perform public.accept_part_quote(v_quote, v_ps);
      v_ok := true;
    exception when others then
      v_state := sqlstate;
    end;
    reset role;
    if v_ok then
      raise notice 'LEAK|FAIL|F19|% aceptó una cotización con una sola de las dos claves', v_uid;
    elsif v_state = '42501' then
      raise notice 'LEAK|PASS|F19|aceptar con una sola de las dos claves (%): 42501', case when v_uid = v_quote_u then 'sólo parts.quote.write' else 'sólo parts.project.write' end;
    else
      raise notice 'LEAK|FAIL|F19|aceptar sin las dos claves falló con % en vez de 42501', v_state;
    end if;
  end loop;

  -- 6. Quién tiene la clave.
  select string_agg(r2.key, ',' order by r2.key) into v_holders
    from public.role_permissions rp join public.roles r2 on r2.id = rp.role_id
   where rp.permission_key = 'parts.quote.write' and not r2.key like 'leak_probe_%';
  if v_holders = 'admin,owner' then
    raise notice 'LEAK|PASS|F19|parts.quote.write la tienen owner y admin, y ningún otro rol';
  else
    raise notice 'LEAK|FAIL|F19|parts.quote.write la tienen: %', coalesce(v_holders, '(nadie)');
  end if;

  -- 7. Controles positivos.
  perform set_config('request.jwt.claims', format('{"sub":"%s","role":"authenticated"}', v_quote_u), true);
  execute 'set local role authenticated';
  select count(*) into v_n from public.part_quote_lines where description like 'SENTINELA-F19%';
  reset role;
  if v_n = 1 then
    raise notice 'LEAK|PASS|F19|control positivo: quien cotiza lee la línea sembrada';
  else
    raise notice 'LEAK|FAIL|F19|control positivo roto: quien cotiza leyó % línea(s), se esperaba 1', v_n;
  end if;
  perform set_config('request.jwt.claims', format('{"sub":"%s","role":"authenticated"}', v_cost_u), true);
  execute 'set local role authenticated';
  select count(*) into v_n from public.part_quote_lines where cost = 66666.66;
  reset role;
  if v_n = 1 then
    raise notice 'LEAK|PASS|F19|control positivo: con parts.cost.read se lee el costo de la línea sembrada';
  else
    raise notice 'LEAK|FAIL|F19|control positivo roto: con parts.cost.read se leyeron % línea(s), se esperaba 1', v_n;
  end if;

  perform set_config('request.jwt.claims', format('{"sub":"%s","role":"authenticated"}', v_owner), true);
  execute 'set local role authenticated';
  select public.accept_part_quote(v_quote, v_ps) into v_res;
  reset role;
  select count(*) into v_items from public.part_items
   where project_id = v_proj and price = 99999.99 and price_currency = 'USD' and current_state_id = v_ps;
  if jsonb_array_length(v_res -> 'item_ids') = 1 and v_items = 1 and not (v_res::text ~ v_pattern) then
    raise notice 'LEAK|PASS|F19|control positivo: el dueño acepta, nace un ítem con el precio y la moneda, y la respuesta no trae costos';
  else
    raise notice 'LEAK|FAIL|F19|control positivo roto: aceptar devolvió % y dejó % ítem(s) esperados', v_res, v_items;
  end if;
  v_ok := false;
  v_state := null;
  begin
    perform set_config('request.jwt.claims', format('{"sub":"%s","role":"authenticated"}', v_owner), true);
    execute 'set local role authenticated';
    perform public.accept_part_quote(v_quote, v_ps);
    v_ok := true;
  exception when others then
    v_state := sqlstate;
  end;
  reset role;
  select count(*) into v_items from public.part_items where project_id = v_proj;
  if not v_ok and v_state = 'PT409' and v_items = 1 then
    raise notice 'LEAK|PASS|F19|aceptar por segunda vez da PT409 y no duplica los repuestos';
  else
    raise notice 'LEAK|FAIL|F19|la segunda aceptación terminó ok=% (%), con % ítem(s)', v_ok, v_state, v_items;
  end if;
  -- La auditoría de aceptar no guarda costos (sólo cuántos ítems y el total al cliente).
  select count(*) into v_n from public.audit_logs
   where action = 'part_quote_accepted' and (old_data::text ~ v_pattern or new_data::text ~ '66666\.66|SENTINELA-F19');
  if v_n = 0 then
    raise notice 'LEAK|PASS|F19|la fila de auditoría de aceptar no guarda el costo de las líneas';
  else
    raise notice 'LEAK|FAIL|F19|la auditoría de aceptar guarda el costo de las líneas';
  end if;
end;
$$;

-- ═══ F20 · La vitrina de un vehículo se publica con una clave, y sólo sus cuatro columnas ═══
-- 20261003120000: vehicles.showcase.write (owner, admin y advisor) abre set_vehicle_showcase y
-- apply_vehicle_public_price — dos RPC DEFINER con una lista cerrada de columnas. La RLS de vehicles,
-- catalog_vehicles y office_vehicles NO se tocó. Seis cosas:
--   1. anon no ejecuta ninguna de las dos RPC;
--   2. un asesor que NO creó el vehículo sigue sin poder hacer UPDATE directo (0 filas) en las tres tablas:
--      la clave no abrió la fila entera;
--   3. sin la clave, las dos RPC dan 42501 y no escriben nada;
--   4. con la clave, ese mismo asesor publica un USA y un China y el precio derivado se materializa
--      (control positivo: sin esto 2 y 3 pasarían con las RPC rotas);
--   5. un campo que no es de vitrina se rechaza (22023) y la fila no cambia;
--   6. un vehículo en la papelera no se publica ni se le recalcula el precio (HINT en_papelera).
do $$
declare
  v_adv      constant uuid := '00000000-0000-0000-0000-000000000005';
  v_owner    constant uuid := '00000000-0000-0000-0000-000000000001';
  v_key      constant text := 'vehicles.showcase.write';
  v_usa      uuid;
  v_china    uuid;
  v_office   uuid;
  v_batch    uuid;
  v_role_adv uuid;
  v_n        integer;
  v_bad      text;
  v_state    text;
  v_hint     text;
  v_ok       boolean;
  v_pub      boolean;
  v_hl       boolean;
  v_price    numeric;
  v_from     numeric;
begin
  reset role;
  select id into v_role_adv from public.roles where key = 'advisor';

  select id into v_usa from public.vehicles where created_by <> v_adv and deleted_at is null order by id limit 1;
  select id into v_china from public.catalog_vehicles where created_by <> v_adv and deleted_at is null order by id limit 1;
  select id into v_office from public.office_vehicles where created_by <> v_adv and deleted_at is null order by id limit 1;

  -- 1. anon.
  select string_agg(f, ', ') into v_bad
    from unnest(array[
      'public.set_vehicle_showcase(text, uuid, jsonb)',
      'public.apply_vehicle_public_price(text, uuid, numeric, numeric, uuid, numeric, numeric)']) f
   where has_function_privilege('anon', f, 'execute') or has_function_privilege('public', f, 'execute');
  if v_bad is null then
    raise notice 'LEAK|PASS|F20|anon no ejecuta set_vehicle_showcase ni apply_vehicle_public_price';
  else
    raise notice 'LEAK|FAIL|F20|anon ejecuta: %', v_bad;
  end if;

  -- 2. El UPDATE directo sigue cerrado para quien no creó la ficha, aunque tenga la clave.
  perform set_config('request.jwt.claims', format('{"sub":"%s","role":"authenticated"}', v_adv), true);
  execute 'set local role authenticated';
  v_bad := '';
  update public.vehicles set color = color where id = v_usa;
  get diagnostics v_n = row_count;
  if v_n <> 0 then v_bad := v_bad || ' vehicles'; end if;
  update public.catalog_vehicles set is_public = not is_public where id = v_china;
  get diagnostics v_n = row_count;
  if v_n <> 0 then v_bad := v_bad || ' catalog_vehicles'; end if;
  update public.office_vehicles set is_public = not is_public where id = v_office;
  get diagnostics v_n = row_count;
  if v_n <> 0 then v_bad := v_bad || ' office_vehicles'; end if;
  reset role;
  if v_bad = '' then
    raise notice 'LEAK|PASS|F20|un asesor que no creó el vehículo sigue sin poder hacer UPDATE directo en las tres tablas (la clave no abrió la fila entera)';
  else
    raise notice 'LEAK|FAIL|F20|un asesor con la clave pudo hacer UPDATE directo en:%', v_bad;
  end if;

  -- 3. Sin la clave: 42501, y no se escribe nada.
  delete from public.role_permissions where role_id = v_role_adv and permission_key = v_key;
  select is_public into v_pub from public.vehicles where id = v_usa;
  v_bad := '';
  declare
    v_stmt text;
  begin
    foreach v_stmt in array array[
      format($q$select public.set_vehicle_showcase('usa', %L, '{"is_public":%s}'::jsonb)$q$, v_usa, (not v_pub)::text),
      format($q$select public.apply_vehicle_public_price('usa', %L, 1, 2, null, 10, 7)$q$, v_usa)]
    loop
      v_state := null;
      begin
        perform set_config('request.jwt.claims', format('{"sub":"%s","role":"authenticated"}', v_adv), true);
        execute 'set local role authenticated';
        execute v_stmt;
      exception when others then
        v_state := sqlstate;
      end;
      reset role;
      if v_state is distinct from '42501' then
        v_bad := v_bad || ' ' || left(v_stmt, 40) || '=' || coalesce(v_state, 'ok');
      end if;
    end loop;
  end;
  if v_bad = '' and (select is_public from public.vehicles where id = v_usa) = v_pub then
    raise notice 'LEAK|PASS|F20|sin vehicles.showcase.write las dos RPC dan 42501 y no escriben nada';
  else
    raise notice 'LEAK|FAIL|F20|sin la clave:%', v_bad;
  end if;
  insert into public.role_permissions (role_id, permission_key) values (v_role_adv, v_key);

  -- 4. Con la clave: publica un USA y un China, y el precio derivado se materializa.
  v_ok := false;
  begin
    perform set_config('request.jwt.claims', format('{"sub":"%s","role":"authenticated"}', v_adv), true);
    execute 'set local role authenticated';
    perform public.set_vehicle_showcase('usa', v_usa, '{"is_public":false,"public_highlight":true,"public_price_usd":45000}'::jsonb);
    perform public.apply_vehicle_public_price('usa', v_usa, 40000, 50000, null, 10, 7);
    perform public.set_vehicle_showcase('china', v_china, '{"is_public":true,"public_highlight":true,"public_price_usd":55000}'::jsonb);
    perform public.apply_vehicle_public_price('china', v_china, 50000, 60000, null, 10, 7);
    v_ok := true;
  exception when others then
    v_state := sqlstate;
  end;
  reset role;
  select is_public, public_highlight, public_price_usd, public_price_from_usd into v_pub, v_hl, v_price, v_from
    from public.vehicles where id = v_usa;
  if v_ok and v_pub = false and v_hl and v_price = 45000 and v_from = 40000
     and (select is_public and public_highlight and public_price_usd = 55000 and public_price_to_usd = 60000
            from public.catalog_vehicles where id = v_china) then
    raise notice 'LEAK|PASS|F20|control positivo: un asesor que no creó el vehículo publica un USA y un China y el precio público se materializa';
  else
    raise notice 'LEAK|FAIL|F20|control positivo roto: ok=% (%), usa=% %/% %', v_ok, v_state, v_pub, v_hl, v_price, v_from;
  end if;

  -- 5. Un campo que no es de vitrina: 22023, la fila no cambia.
  select buy_now_price into v_price from public.vehicles where id = v_usa;
  v_state := null;
  begin
    perform set_config('request.jwt.claims', format('{"sub":"%s","role":"authenticated"}', v_adv), true);
    execute 'set local role authenticated';
    perform public.set_vehicle_showcase('usa', v_usa, '{"is_public":true,"buy_now_price":1}'::jsonb);
  exception when others then
    v_state := sqlstate;
  end;
  reset role;
  if v_state = '22023' and (select is_public from public.vehicles where id = v_usa) = false
     and (select buy_now_price from public.vehicles where id = v_usa) is not distinct from v_price then
    raise notice 'LEAK|PASS|F20|un campo que no es de vitrina se rechaza (22023) y no se escribe ni la parte válida del parche';
  else
    raise notice 'LEAK|FAIL|F20|un campo ajeno terminó con % (is_public=%)', v_state, (select is_public from public.vehicles where id = v_usa);
  end if;

  -- 6. La papelera: ni se publica ni se le recalcula el precio.
  insert into public.trash_batches (kind, created_by, purge_after)
  values ('single', v_owner, now() + interval '30 days') returning id into v_batch;
  update public.vehicles set deleted_at = now(), deleted_by = v_owner, trash_batch_id = v_batch where id = v_usa;
  v_bad := '';
  declare
    v_stmt text;
  begin
    foreach v_stmt in array array[
      format($q$select public.set_vehicle_showcase('usa', %L, '{"is_public":true}'::jsonb)$q$, v_usa),
      format($q$select public.apply_vehicle_public_price('usa', %L, 1, 2, null, 10, 7)$q$, v_usa)]
    loop
      v_hint := null;
      begin
        perform set_config('request.jwt.claims', format('{"sub":"%s","role":"authenticated"}', v_adv), true);
        execute 'set local role authenticated';
        execute v_stmt;
      exception when others then
        get stacked diagnostics v_hint = pg_exception_hint;
      end;
      reset role;
      if v_hint is distinct from 'en_papelera' then
        v_bad := v_bad || ' ' || left(v_stmt, 40);
      end if;
    end loop;
  end;
  if v_bad = '' then
    raise notice 'LEAK|PASS|F20|un vehículo en la papelera no se publica ni se le recalcula el precio (HINT en_papelera)';
  else
    raise notice 'LEAK|FAIL|F20|la papelera no frenó:%', v_bad;
  end if;
  -- El vehículo vuelve de la papelera: esta transacción la comparten los bloques de abajo. `v_usa` sale de
  -- `order by id limit 1` entre uuid aleatorios (los vehículos que los bloques de arriba insertan) y del seed
  -- (`d0000000-…-0001`): con probabilidad ≈ 4 % ningún aleatorio ordena antes y F20 elige el vehículo del seed, que F23
  -- usa para su control positivo. Sin esta línea F23 daba «source=missing» una de cada ~25 corridas.
  update public.vehicles set deleted_at = null, deleted_by = null, trash_batch_id = null where id = v_usa;
end;
$$;

-- ═══ F21 · Las reglas de un flujo: nadie las escribe sin la clave, y apagar una calla a quien lee el umbral ═══
-- 20261003140000: flow_settings (sin política de escritura), set_flow_rule (la única puerta, gate por la clave del
-- flujo), un trigger que impide marcar una fase con la regla apagada y flow_stale_threshold (el umbral de demora
-- efectivo, 0 con la regla apagada). Seis cosas:
--   1. anon no ejecuta ninguna función nueva ni el cron, y no lee flow_settings;
--   2. authenticated no ejecuta las internas (flow_rule_enabled, flow_stale_threshold, _flow_supports,
--      _flow_rule_default, el trigger, el cron): sólo set_flow_rule;
--   3. nadie —ni el dueño— escribe flow_settings directo (42501), y la lectura es abierta;
--   4. sin la clave (asesor) set_flow_rule da 42501 y no escribe fila;
--   5. control positivo: el dueño apaga la demora, se escribe la fila y el umbral efectivo pasa a 0 para TODA fase
--      (sin esto 3 y 4 pasarían con la RPC rota);
--   6. con la vitrina apagada, marcar una fase por la API directa da 23514, y un asesor (sin la clave de configurar
--      el flujo) no marca nada.
do $$
declare
  v_adv      constant uuid := '00000000-0000-0000-0000-000000000005';
  v_owner    constant uuid := '00000000-0000-0000-0000-000000000001';
  v_bad      text;
  v_state    text;
  v_n        integer;
  v_stmt     text;
  v_state_id uuid;
begin
  reset role;
  delete from public.flow_settings;

  -- 1. anon.
  select string_agg(f, ', ') into v_bad
    from unnest(array[
      'public._flow_supports(text, text)',
      'public._flow_rule_default(text, text)',
      'public.flow_rule_enabled(text, text)',
      'public.flow_stale_threshold(text, integer)',
      'public.set_flow_rule(text, text, boolean, timestamp with time zone)',
      'public.enforce_vehicle_state_rule_marks()',
      'public.notify_stalled_logistics_vehicles()']) f
   where has_function_privilege('anon', f, 'execute') or has_function_privilege('public', f, 'execute');
  if v_bad is null and not has_table_privilege('anon', 'public.flow_settings', 'select') then
    raise notice 'LEAK|PASS|F21|anon no ejecuta ninguna función de las reglas de flujo ni el cron, y no lee flow_settings';
  else
    raise notice 'LEAK|FAIL|F21|anon: funciones=% lee=%', v_bad, has_table_privilege('anon', 'public.flow_settings', 'select');
  end if;

  -- 2. authenticated sólo ejecuta set_flow_rule.
  select string_agg(f, ', ') into v_bad
    from unnest(array[
      'public._flow_supports(text, text)',
      'public._flow_rule_default(text, text)',
      'public.flow_rule_enabled(text, text)',
      'public.flow_stale_threshold(text, integer)',
      'public.enforce_vehicle_state_rule_marks()',
      'public.notify_stalled_logistics_vehicles()']) f
   where has_function_privilege('authenticated', f, 'execute');
  if v_bad is null and has_function_privilege('authenticated', 'public.set_flow_rule(text, text, boolean, timestamp with time zone)', 'execute') then
    raise notice 'LEAK|PASS|F21|authenticated sólo ejecuta set_flow_rule: las internas y el cron no se llaman desde la API';
  else
    raise notice 'LEAK|FAIL|F21|authenticated ejecuta: %', v_bad;
  end if;

  -- 3. Nadie escribe flow_settings directo; todos leen.
  v_bad := '';
  foreach v_stmt in array array[
    $q$insert into public.flow_settings (flow_key, logistics, stale_alert, public_showcase, client_portal) values ('usa', true, true, true, true)$q$,
    $q$update public.flow_settings set stale_alert = false$q$,
    $q$delete from public.flow_settings$q$]
  loop
    foreach v_state in array array['00000000-0000-0000-0000-000000000001', '00000000-0000-0000-0000-000000000005']
    loop
      begin
        perform set_config('request.jwt.claims', format('{"sub":"%s","role":"authenticated"}', v_state), true);
        execute 'set local role authenticated';
        execute v_stmt;
        v_bad := v_bad || ' ' || left(v_stmt, 24) || '(' || right(v_state, 1) || ')';
      exception when insufficient_privilege then null;
      end;
      reset role;
    end loop;
  end loop;
  if v_bad = '' then
    raise notice 'LEAK|PASS|F21|ni el dueño ni un asesor escriben flow_settings directo: INSERT, UPDATE y DELETE dan 42501';
  else
    raise notice 'LEAK|FAIL|F21|se pudo escribir directo:%', v_bad;
  end if;

  -- 4. Sin la clave, 42501 y sin fila.
  begin
    perform set_config('request.jwt.claims', format('{"sub":"%s","role":"authenticated"}', v_adv), true);
    execute 'set local role authenticated';
    perform public.set_flow_rule('usa', 'stale_alert', false);
    v_state := 'sin error';
  exception when others then
    v_state := sqlstate;
  end;
  reset role;
  select count(*) into v_n from public.flow_settings;
  if v_state = '42501' and v_n = 0 then
    raise notice 'LEAK|PASS|F21|un asesor (sin la clave de configurar el flujo) recibe 42501 y no se escribe ninguna fila';
  else
    raise notice 'LEAK|FAIL|F21|asesor: sqlstate=% filas=%', v_state, v_n;
  end if;

  -- 5. Control positivo: el dueño apaga la demora.
  begin
    perform set_config('request.jwt.claims', format('{"sub":"%s","role":"authenticated"}', v_owner), true);
    execute 'set local role authenticated';
    perform public.set_flow_rule('usa', 'stale_alert', false);
    v_state := 'ok';
  exception when others then
    v_state := sqlstate;
  end;
  reset role;
  select count(*) into v_n from public.flow_settings where flow_key = 'usa' and not stale_alert;
  if v_state = 'ok' and v_n = 1
     and public.flow_stale_threshold('usa', null) = 0 and public.flow_stale_threshold('usa', 7) = 0 then
    raise notice 'LEAK|PASS|F21|control positivo: el dueño apaga la demora, se escribe la fila y el umbral efectivo de TODA fase pasa a 0';
  else
    raise notice 'LEAK|FAIL|F21|control positivo roto: estado=% filas=% umbral=%', v_state, v_n, public.flow_stale_threshold('usa', 7);
  end if;

  -- 6. Con la vitrina apagada no se marca una fase; un asesor no marca nada.
  update public.vehicle_states set is_public_listing = false where is_public_listing;
  select id into v_state_id from public.vehicle_states where name = 'En patio';
  perform set_config('request.jwt.claims', format('{"sub":"%s","role":"authenticated"}', v_owner), true);
  execute 'set local role authenticated';
  perform public.set_flow_rule('usa', 'public_showcase', false);
  begin
    update public.vehicle_states set is_public_listing = true where id = v_state_id;
    v_state := 'sin error';
  exception when others then
    v_state := sqlstate;
  end;
  reset role;
  perform set_config('request.jwt.claims', format('{"sub":"%s","role":"authenticated"}', v_adv), true);
  execute 'set local role authenticated';
  update public.vehicle_states set is_public_listing = true where id = v_state_id;
  get diagnostics v_n = row_count;
  reset role;
  if v_state = '23514' and v_n = 0
     and not (select is_public_listing from public.vehicle_states where id = v_state_id) then
    raise notice 'LEAK|PASS|F21|con la vitrina apagada marcar una fase por la API directa da 23514, y un asesor no marca nada (0 filas)';
  else
    raise notice 'LEAK|FAIL|F21|trigger: dueño=% asesor filas=%', v_state, v_n;
  end if;
end;
$$;

-- ═══ F22 · La oferta de transporte de un flujo: nadie la escribe sin la clave de configurar ESE flujo ═══
-- 20261003160000: flow_transport_ports y flow_transport_carriers (sin política de escritura), set_flow_transport_offer
-- (la única puerta, gate por la clave de configurar el flujo), flow_transport_options (la clave de EDITAR el transporte
-- del flujo) y flow_transport_carrier_candidates (quien configura, dueño o admin). Siete cosas:
--   1. anon no ejecuta ninguna función nueva ni lee las dos tablas;
--   2. authenticated ejecuta las tres RPC y no el trigger que impide encadenar;
--   3. nadie —ni el dueño— escribe las dos tablas directo (42501);
--   4. un asesor sin ninguna clave recibe 42501 en las tres RPC, en los dos flujos, y no se escribe ninguna fila;
--   5. quien sólo EDITA el transporte (logistics.transport.write, parts.project.write) lee lo que ofrece el flujo pero
--      no escribe la oferta ni lee entre quiénes se elige — es la separación que el documento pide, y la prueba de
--      que la RPC de lectura no abre la de escritura;
--   6. control positivo: con la clave de configurar USA se escribe la oferta de USA y la de Repuestos sigue cerrada;
--      con la de Repuestos, la de Repuestos (sin esto 3 a 5 pasarían con la RPC rota);
--   7. el dueño escribe, y lo ofrecido es lo escrito.
do $$
declare
  v_adv      constant uuid := '00000000-0000-0000-0000-000000000005';
  v_owner    constant uuid := '00000000-0000-0000-0000-000000000001';
  v_port     uuid;
  v_edit     uuid;
  v_cfg_usa  uuid;
  v_cfg_part uuid;
  v_bad      text;
  v_state    text;
  v_n        integer;
  v_stmt     text;
  v_who      text;
  v_calls    text[];
  v_call     text;
  v_offer    jsonb;
begin
  reset role;
  delete from public.flow_transport_ports;
  delete from public.flow_transport_carriers;
  delete from public.flow_settings;
  -- Los bloques de arriba corren en esta misma transacción y alguno le deja a Diego un rol aditivo con
  -- parts.project.write: este bloque parte de un asesor SIN claves propias, o «sin ninguna clave» no lo sería.
  delete from public.user_roles where user_id = v_adv and not is_primary;
  select id into v_port from public.ports where is_available order by name limit 1;

  -- 1. anon.
  select string_agg(f, ', ') into v_bad
    from unnest(array[
      'public.flow_transport_options(text)',
      'public.flow_transport_carrier_candidates(text)',
      'public.set_flow_transport_offer(text, uuid[], uuid[], uuid[], text, timestamp with time zone)',
      'public.enforce_flow_offer_no_chain()']) f
   where has_function_privilege('anon', f, 'execute') or has_function_privilege('public', f, 'execute');
  if v_bad is null
     and not has_table_privilege('anon', 'public.flow_transport_ports', 'select')
     and not has_table_privilege('anon', 'public.flow_transport_carriers', 'select') then
    raise notice 'LEAK|PASS|F22|anon no ejecuta ninguna función de la oferta de transporte y no lee sus dos tablas';
  else
    raise notice 'LEAK|FAIL|F22|anon: funciones=%', v_bad;
  end if;

  -- 2. authenticated: las tres RPC sí, el trigger no.
  select string_agg(f, ', ') into v_bad
    from unnest(array[
      'public.flow_transport_options(text)',
      'public.flow_transport_carrier_candidates(text)',
      'public.set_flow_transport_offer(text, uuid[], uuid[], uuid[], text, timestamp with time zone)']) f
   where not has_function_privilege('authenticated', f, 'execute');
  if v_bad is null and not has_function_privilege('authenticated', 'public.enforce_flow_offer_no_chain()', 'execute') then
    raise notice 'LEAK|PASS|F22|authenticated ejecuta las tres RPC (gatean adentro) y no el trigger que impide encadenar';
  else
    raise notice 'LEAK|FAIL|F22|authenticated: RPC sin EXECUTE=% (o ejecuta el trigger)', v_bad;
  end if;

  -- 3. Nadie escribe las dos tablas directo.
  v_bad := '';
  foreach v_stmt in array array[
    format($q$insert into public.flow_transport_ports (flow_key, port_id, role) values ('usa', %L, 'origin')$q$, v_port),
    $q$update public.flow_transport_ports set role = 'destination'$q$,
    $q$delete from public.flow_transport_ports$q$,
    $q$insert into public.flow_transport_carriers (flow_key, company_id) select 'usa', id from public.contact_companies limit 1$q$,
    $q$delete from public.flow_transport_carriers$q$]
  loop
    foreach v_who in array array['00000000-0000-0000-0000-000000000001', '00000000-0000-0000-0000-000000000005']
    loop
      begin
        perform set_config('request.jwt.claims', format('{"sub":"%s","role":"authenticated"}', v_who), true);
        execute 'set local role authenticated';
        execute v_stmt;
        v_bad := v_bad || ' ' || left(v_stmt, 28) || '(' || right(v_who, 1) || ')';
      exception when insufficient_privilege then null;
      end;
      reset role;
    end loop;
  end loop;
  if v_bad = '' then
    raise notice 'LEAK|PASS|F22|ni el dueño ni un asesor escriben las dos tablas de la oferta directo: INSERT, UPDATE y DELETE dan 42501';
  else
    raise notice 'LEAK|FAIL|F22|se pudo escribir directo:%', v_bad;
  end if;

  -- 4. Un asesor sin ninguna clave: 42501 en las tres RPC, en los dos flujos.
  v_calls := array[
    $q$select public.set_flow_transport_offer('usa', '{}', '{}', '{}')$q$,
    $q$select public.set_flow_transport_offer('parts', '{}', '{}', '{}')$q$,
    $q$select public.flow_transport_options('usa')$q$,
    $q$select public.flow_transport_options('parts')$q$,
    $q$select public.flow_transport_carrier_candidates('usa')$q$,
    $q$select public.flow_transport_carrier_candidates('parts')$q$];
  v_bad := '';
  foreach v_call in array v_calls loop
    begin
      perform set_config('request.jwt.claims', format('{"sub":"%s","role":"authenticated"}', v_adv), true);
      execute 'set local role authenticated';
      execute v_call;
      v_bad := v_bad || ' ' || left(v_call, 50);
    exception when others then
      if sqlstate <> '42501' then
        v_bad := v_bad || ' ' || left(v_call, 50) || '=' || sqlstate;
      end if;
    end;
    reset role;
  end loop;
  select count(*) into v_n from public.flow_settings;
  if v_bad = '' and v_n = 0 then
    raise notice 'LEAK|PASS|F22|un asesor sin ninguna clave recibe 42501 en las tres RPC, en USA y en Repuestos, y no se escribe ninguna fila';
  else
    raise notice 'LEAK|FAIL|F22|asesor sin clave:% filas=%', v_bad, v_n;
  end if;

  -- 5. Con SÓLO las claves de editar el transporte: lee lo que ofrece, no escribe ni lee entre quiénes elige.
  insert into public.roles (key, name, is_system, sort_order) values ('leak_probe_f22_edit', 'LEAK-PROBE F22 editar', false, 995) returning id into v_edit;
  insert into public.role_permissions (role_id, permission_key) values (v_edit, 'logistics.transport.write'), (v_edit, 'parts.project.write');
  insert into public.user_roles (user_id, role_id, is_primary) values (v_adv, v_edit, false);

  v_bad := '';
  foreach v_call in array array[
    $q$select public.flow_transport_options('usa')$q$,
    $q$select public.flow_transport_options('parts')$q$] loop
    begin
      perform set_config('request.jwt.claims', format('{"sub":"%s","role":"authenticated"}', v_adv), true);
      execute 'set local role authenticated';
      execute v_call;
    exception when others then
      v_bad := v_bad || ' ' || left(v_call, 44) || '=' || sqlstate;
    end;
    reset role;
  end loop;
  if v_bad = '' then
    raise notice 'LEAK|PASS|F22|control positivo: con sólo las claves de editar el transporte se lee lo que ofrece cada flujo';
  else
    raise notice 'LEAK|FAIL|F22|control positivo roto (lectura):%', v_bad;
  end if;

  v_bad := '';
  foreach v_call in array array[
    $q$select public.set_flow_transport_offer('usa', '{}', '{}', '{}')$q$,
    $q$select public.set_flow_transport_offer('parts', '{}', '{}', '{}')$q$,
    $q$select public.flow_transport_carrier_candidates('usa')$q$,
    $q$select public.flow_transport_carrier_candidates('parts')$q$] loop
    begin
      perform set_config('request.jwt.claims', format('{"sub":"%s","role":"authenticated"}', v_adv), true);
      execute 'set local role authenticated';
      execute v_call;
      v_bad := v_bad || ' ' || left(v_call, 50);
    exception when others then
      if sqlstate <> '42501' then
        v_bad := v_bad || ' ' || left(v_call, 50) || '=' || sqlstate;
      end if;
    end;
    reset role;
  end loop;
  select count(*) into v_n from public.flow_settings;
  if v_bad = '' and v_n = 0 then
    raise notice 'LEAK|PASS|F22|quien sólo edita el transporte no escribe la oferta ni lee entre quiénes se elige (42501): leer lo que ofrece un flujo no abre su configuración';
  else
    raise notice 'LEAK|FAIL|F22|sólo editar transporte:% filas=%', v_bad, v_n;
  end if;

  -- 6. Control positivo: la clave de configurar USA abre la oferta de USA y no la de Repuestos.
  insert into public.roles (key, name, is_system, sort_order) values ('leak_probe_f22_cfg_usa', 'LEAK-PROBE F22 configurar USA', false, 996) returning id into v_cfg_usa;
  insert into public.role_permissions (role_id, permission_key) values (v_cfg_usa, 'logistics.state_config.write');
  insert into public.user_roles (user_id, role_id, is_primary) values (v_adv, v_cfg_usa, false);
  begin
    perform set_config('request.jwt.claims', format('{"sub":"%s","role":"authenticated"}', v_adv), true);
    execute 'set local role authenticated';
    perform public.set_flow_transport_offer('usa', array[v_port], '{}', '{}');
    v_state := 'ok';
  exception when others then
    v_state := sqlstate;
  end;
  reset role;
  select count(*) into v_n from public.flow_transport_ports where flow_key = 'usa';
  if v_state = 'ok' and v_n = 1 then
    raise notice 'LEAK|PASS|F22|control positivo: con la clave de configurar USA se escribe la oferta de USA';
  else
    raise notice 'LEAK|FAIL|F22|control positivo roto (USA): estado=% filas=%', v_state, v_n;
  end if;

  begin
    perform set_config('request.jwt.claims', format('{"sub":"%s","role":"authenticated"}', v_adv), true);
    execute 'set local role authenticated';
    perform public.set_flow_transport_offer('parts', array[v_port], '{}', '{}');
    v_state := 'sin error';
  exception when others then
    v_state := sqlstate;
  end;
  reset role;
  select count(*) into v_n from public.flow_transport_ports where flow_key = 'parts';
  if v_state = '42501' and v_n = 0 then
    raise notice 'LEAK|PASS|F22|la clave de configurar USA no abre la oferta de Repuestos (42501, ninguna fila)';
  else
    raise notice 'LEAK|FAIL|F22|USA abrió Repuestos: estado=% filas=%', v_state, v_n;
  end if;

  insert into public.roles (key, name, is_system, sort_order) values ('leak_probe_f22_cfg_parts', 'LEAK-PROBE F22 configurar Repuestos', false, 997) returning id into v_cfg_part;
  insert into public.role_permissions (role_id, permission_key) values (v_cfg_part, 'flows.parts.write');
  insert into public.user_roles (user_id, role_id, is_primary) values (v_adv, v_cfg_part, false);
  begin
    perform set_config('request.jwt.claims', format('{"sub":"%s","role":"authenticated"}', v_adv), true);
    execute 'set local role authenticated';
    perform public.set_flow_transport_offer('parts', array[v_port], '{}', '{}');
    v_state := 'ok';
  exception when others then
    v_state := sqlstate;
  end;
  reset role;
  select count(*) into v_n from public.flow_transport_ports where flow_key = 'parts';
  if v_state = 'ok' and v_n = 1 then
    raise notice 'LEAK|PASS|F22|control positivo: con la clave de configurar Repuestos se escribe la oferta de Repuestos';
  else
    raise notice 'LEAK|FAIL|F22|control positivo roto (Repuestos): estado=% filas=%', v_state, v_n;
  end if;

  -- 7. El dueño escribe y lo ofrecido es lo escrito.
  begin
    perform set_config('request.jwt.claims', format('{"sub":"%s","role":"authenticated"}', v_owner), true);
    execute 'set local role authenticated';
    perform public.set_flow_transport_offer('usa', array[v_port], array[v_port], '{}');
    v_offer := public.flow_transport_options('usa');
    v_state := 'ok';
  exception when others then
    v_state := sqlstate;
  end;
  reset role;
  if v_state = 'ok'
     and jsonb_array_length(v_offer -> 'originPorts') = 1
     and jsonb_array_length(v_offer -> 'destinationPorts') = 1
     and (v_offer -> 'originPorts' -> 0 ->> 'id')::uuid = v_port then
    raise notice 'LEAK|PASS|F22|el dueño escribe la oferta y el selector ofrece exactamente lo escrito';
  else
    raise notice 'LEAK|FAIL|F22|dueño: estado=% oferta=%', v_state, v_offer;
  end if;
end;
$$;

-- ═══ F23 · Un repuesto que viaja con su vehículo lee su transporte sin abrir nada que estuviera cerrado ═══
-- 20261003170000: part_items.transport_follows, la vista part_item_transport (security_invoker, con el filtro de la
-- papelera escrito adentro) y las funciones que la leen. El riesgo es que «leer el transporte del vehículo a través de
-- un repuesto» sea una puerta lateral a vehicle_transport. Siete cosas:
--   1. anon no ejecuta ninguna función nueva ni lee la vista;
--   2. un asesor sin parts.project.read no lee ni un repuesto por la vista, aunque exista y viaje con un vehículo;
--   3. con SÓLO parts.project.read se lee el transporte del vehículo de un repuesto que viaja con él (control positivo,
--      la política aditiva de B5) y NO se lee el de un vehículo sin proyecto (la vista no es un oráculo);
--   4. con SÓLO parts.project.read no se marca ni se desmarca «viaja con el vehículo» (0 filas) ni se escribe transporte;
--   5. un vehículo en la papelera no presta su transporte, ni a quien lo lee por la vista ni al evaluador (postgres);
--   6. un repuesto de un proyecto externo no se marca (23514), aunque quien escribe tenga parts.project.write;
--   7. parts_contact_names no nombra la naviera de un vehículo si ningún repuesto la hereda.
do $$
declare
  v_adv     constant uuid := '00000000-0000-0000-0000-000000000005';
  v_owner   constant uuid := '00000000-0000-0000-0000-000000000001';
  v_v1      constant uuid := 'd0000000-0000-0000-0000-000000000001';
  v_v2      constant uuid := 'd0000000-0000-0000-0000-000000000002';
  v_read    uuid;
  v_init    uuid;
  v_co      uuid;
  v_hou     uuid;
  v_pa      uuid;
  v_pe      uuid;
  v_item    uuid;
  v_ext     uuid;
  v_batch   uuid;
  v_bad     text;
  v_state   text;
  v_n       integer;
  v_src     text;
  v_cont    text;
  v_call    text;
  v_names   integer;
begin
  reset role;
  -- Los bloques de arriba corren en esta misma transacción y alguno le deja a Diego un rol aditivo (F22, F15…): este
  -- bloque parte de un asesor SIN claves propias, o «sin parts.project.read» no lo sería.
  delete from public.user_roles where user_id = v_adv and not is_primary;
  select id into v_hou from public.ports where name = 'Port of Houston';

  -- 1. anon.
  select string_agg(f, ', ') into v_bad
    from unnest(array[
      'public.part_container_groups(uuid[], text, integer, integer)',
      'public.parts_contact_names(uuid[])',
      'public.part_item_transport(public.part_items)',
      'public._part_item_field_is_set(uuid, text)',
      'public.enforce_part_item_transport_follows()']) f
   where has_function_privilege('anon', f, 'execute') or has_function_privilege('public', f, 'execute');
  if v_bad is null and not has_table_privilege('anon', 'public.part_item_transport', 'select') then
    raise notice 'LEAK|PASS|F23|anon no ejecuta ninguna función de viajar juntos ni lee la vista part_item_transport';
  else
    raise notice 'LEAK|FAIL|F23|anon: funciones=% lee la vista=%', v_bad, has_table_privilege('anon', 'public.part_item_transport', 'select');
  end if;

  -- Fixture: un proyecto con vehículo (con transporte), un repuesto que viaja con él, y un proyecto externo.
  insert into public.part_states (name, sort_order, is_initial, created_by)
  values ('LEAK-PROBE F23 inicial', 9970, true, v_owner) returning id into v_init;
  insert into public.contact_companies (name, visibility, owner_id)
  values ('LEAK-PROBE F23 naviera', 'shared', v_owner) returning id into v_co;
  delete from public.vehicle_transport where vehicle_id in (v_v1, v_v2);
  insert into public.vehicle_transport (vehicle_id, carrier_company_id, origin_port_id, container_number, eta, updated_by)
  values (v_v1, v_co, v_hou, 'LEAK-F23-1', '2030-01-20', v_owner),
         (v_v2, null, v_hou, 'LEAK-F23-SIN-PROYECTO', '2030-02-02', v_owner);
  insert into public.part_projects (vehicle_id, vehicle_label, client_name, created_by)
  values (v_v1, 'LEAK-PROBE F23', 'x', v_owner) returning id into v_pa;
  insert into public.part_projects (vehicle_label, client_name, created_by)
  values ('LEAK-PROBE F23 externo', 'x', v_owner) returning id into v_pe;
  insert into public.part_items (project_id, description, current_state_id, created_by)
  values (v_pa, 'LEAK-PROBE F23', v_init, v_owner) returning id into v_item;
  insert into public.part_items (project_id, description, current_state_id, created_by)
  values (v_pe, 'LEAK-PROBE F23 externo', v_init, v_owner) returning id into v_ext;
  update public.part_items set transport_follows = 'vehicle' where id = v_item;

  -- 2. Sin parts.project.read: ni un repuesto por la vista.
  perform set_config('request.jwt.claims', format('{"sub":"%s","role":"authenticated"}', v_adv), true);
  execute 'set local role authenticated';
  select count(*) into v_n from public.part_item_transport where item_id in (v_item, v_ext);
  reset role;
  if v_n = 0 then
    raise notice 'LEAK|PASS|F23|un asesor sin parts.project.read no lee ningún repuesto por part_item_transport, aunque viaje con un vehículo';
  else
    raise notice 'LEAK|FAIL|F23|un asesor sin parts.project.read leyó % fila(s) de part_item_transport', v_n;
  end if;

  -- 3. Con SÓLO parts.project.read: control positivo (lee el transporte del vehículo del proyecto) y la vista no es un oráculo.
  insert into public.roles (key, name, is_system, sort_order) values ('leak_probe_f23_read', 'LEAK-PROBE F23 leer', false, 998) returning id into v_read;
  insert into public.role_permissions (role_id, permission_key) values (v_read, 'parts.project.read');
  insert into public.user_roles (user_id, role_id, is_primary) values (v_adv, v_read, false);
  perform set_config('request.jwt.claims', format('{"sub":"%s","role":"authenticated"}', v_adv), true);
  execute 'set local role authenticated';
  select source, container_number into v_src, v_cont from public.part_item_transport where item_id = v_item;
  select count(*) into v_n from public.vehicle_transport where container_number = 'LEAK-F23-SIN-PROYECTO';
  reset role;
  if v_src = 'usa' and v_cont = 'LEAK-F23-1' then
    raise notice 'LEAK|PASS|F23|control positivo: con sólo parts.project.read se lee el transporte del vehículo de un repuesto que viaja con él';
  else
    raise notice 'LEAK|FAIL|F23|control positivo roto: source=% contenedor=%', v_src, v_cont;
  end if;
  if v_n = 0 then
    raise notice 'LEAK|PASS|F23|el transporte de un vehículo SIN proyecto de repuestos sigue sin leerse: la vista sólo presta el del vehículo del propio proyecto';
  else
    raise notice 'LEAK|FAIL|F23|se leyó el transporte de un vehículo sin proyecto de repuestos';
  end if;

  -- 4. Con SÓLO parts.project.read no se marca ni se escribe transporte.
  select count(*) into v_n from public.part_items where id = v_item and transport_follows = 'vehicle';
  perform set_config('request.jwt.claims', format('{"sub":"%s","role":"authenticated"}', v_adv), true);
  execute 'set local role authenticated';
  with u as (update public.part_items set transport_follows = 'own' where id = v_item returning 1)
  select count(*) into v_names from u;
  reset role;
  perform set_config('request.jwt.claims', format('{"sub":"%s","role":"authenticated"}', v_adv), true);
  execute 'set local role authenticated';
  with u as (update public.part_items set transport_follows = 'vehicle' where id = v_ext returning 1)
  select count(*) into v_n from u;
  reset role;
  if v_names = 0 and v_n = 0
     and (select transport_follows from public.part_items where id = v_item) = 'vehicle'
     and (select transport_follows from public.part_items where id = v_ext) = 'own' then
    raise notice 'LEAK|PASS|F23|con sólo parts.project.read no se marca ni se desmarca «viaja con el vehículo» (0 filas)';
  else
    raise notice 'LEAK|FAIL|F23|sólo leer marcó/desmarcó: desmarcar=% marcar=%', v_names, v_n;
  end if;

  -- 5. Un vehículo en la papelera no presta su transporte: ni por la vista ni al evaluador (corre como postgres).
  insert into public.trash_batches (kind, purge_after, created_by)
  values ('single', now() + interval '30 days', v_owner) returning id into v_batch;
  update public.vehicles set deleted_at = now(), trash_batch_id = v_batch where id = v_v1;
  perform set_config('request.jwt.claims', format('{"sub":"%s","role":"authenticated"}', v_adv), true);
  execute 'set local role authenticated';
  select source, container_number into v_src, v_cont from public.part_item_transport where item_id = v_item;
  reset role;
  if v_src = 'missing' and v_cont is null
     and not public._part_item_field_is_set(v_item, 'item.container_number')
     and not public._part_item_field_is_set(v_item, 'item.eta') then
    raise notice 'LEAK|PASS|F23|un vehículo en la papelera no presta su transporte: la vista da missing y el evaluador (postgres, sin RLS) no cumple nada';
  else
    raise notice 'LEAK|FAIL|F23|la papelera filtró el transporte: source=% contenedor=%', v_src, v_cont;
  end if;
  update public.vehicles set deleted_at = null, trash_batch_id = null where id = v_v1;

  -- 6. Con parts.project.write, un repuesto de un proyecto externo no se marca (23514).
  v_state := 'sin error';
  begin
    perform set_config('request.jwt.claims', format('{"sub":"%s","role":"authenticated"}', v_owner), true);
    execute 'set local role authenticated';
    update public.part_items set transport_follows = 'vehicle' where id = v_ext;
  exception when others then
    v_state := sqlstate;
  end;
  reset role;
  if v_state = '23514' and (select transport_follows from public.part_items where id = v_ext) = 'own' then
    raise notice 'LEAK|PASS|F23|un repuesto de un proyecto externo no se marca «viaja con el vehículo», ni por el dueño (23514)';
  else
    raise notice 'LEAK|FAIL|F23|externo: estado=%', v_state;
  end if;

  -- 7. parts_contact_names no nombra la naviera de un vehículo si ningún repuesto la hereda.
  -- Separarlo COPIA el transporte del vehículo a sus columnas propias (el trigger): se vacía la naviera
  -- aparte, para medir sólo la rama de lo heredado.
  update public.part_items set transport_follows = 'own' where id = v_item;
  update public.part_items set carrier_company_id = null where id = v_item;
  perform set_config('request.jwt.claims', format('{"sub":"%s","role":"authenticated"}', v_adv), true);
  execute 'set local role authenticated';
  select count(*) into v_n from public.parts_contact_names(array[v_co]);
  reset role;
  update public.part_items set transport_follows = 'vehicle' where id = v_item;
  perform set_config('request.jwt.claims', format('{"sub":"%s","role":"authenticated"}', v_adv), true);
  execute 'set local role authenticated';
  select count(*) into v_names from public.parts_contact_names(array[v_co]);
  reset role;
  if v_n = 0 and v_names = 1 then
    raise notice 'LEAK|PASS|F23|la naviera de un vehículo se nombra sólo mientras un repuesto la hereda (control positivo incluido): no es un volcado del directorio';
  else
    raise notice 'LEAK|FAIL|F23|nombres: sin heredero=% con heredero=%', v_n, v_names;
  end if;
end;
$$;

-- ═══ F24 · R2: la clave de mover en cualquier fase salta las LISTAS de rol y nada más ═══
-- 20261003180000: logistics.state.transition.any en change_vehicle_state(). El riesgo es doble: que la clave sea una
-- puerta que se salte lo que no debía (el grafo, los requisitos, la cuenta bloqueada) y que alguien pueda dársela sin
-- poder. Siete cosas:
--   1. anon no ejecuta change_vehicle_state; authenticated sí (la función gatea adentro);
--   2. la clave la traen sólo dueño y admin: el asesor del seed no la tiene;
--   3. un asesor sin la clave no entra a una fase restringida a dueño y admin, y su intento no escribe nada;
--   4. control positivo: con un rol que la trae, el mismo asesor sí entra (sin esto 3, 5, 6 y 7 pasarían con la rama rota);
--   5. con la clave, un requisito bloqueante de dato frena igual (la clave no es un permiso para saltarse requisitos);
--   6. con la clave no se llega por un camino que no existe (el grafo vale igual);
--   7. con la clave pero con la cuenta bloqueada no se mueve, y un asesor no se la puede dar (42501) ni a un rol ni a sí mismo.
do $$
declare
  v_adv     constant uuid := '00000000-0000-0000-0000-000000000005';
  v_owner   constant uuid := '00000000-0000-0000-0000-000000000001';
  v_key     constant text := 'logistics.state.transition.any';
  v_role    uuid;
  v_from    uuid;
  v_dest    uuid;
  v_data    uuid;
  v_isolated uuid;
  v_vehicle uuid;
  v_bad     text;
  v_state   text;
  v_hist    integer;
  v_cur     uuid;
  v_who     text;
  v_got     text;
begin
  reset role;
  -- Parte de un asesor SIN claves propias: alguno de los bloques de arriba le deja roles aditivos.
  delete from public.user_roles where user_id = v_adv and not is_primary;
  update public.profiles set is_blocked = false where id = v_adv;

  -- 1. anon / authenticated.
  if not has_function_privilege('anon', 'public.change_vehicle_state(uuid, uuid, text)', 'execute')
     and not has_function_privilege('public', 'public.change_vehicle_state(uuid, uuid, text)', 'execute')
     and has_function_privilege('authenticated', 'public.change_vehicle_state(uuid, uuid, text)', 'execute') then
    raise notice 'LEAK|PASS|F24|anon no ejecuta change_vehicle_state; authenticated sí (gatea adentro)';
  else
    raise notice 'LEAK|FAIL|F24|ACL de change_vehicle_state: anon o public la ejecutan, o authenticated no';
  end if;

  -- 2. Quién trae la clave.
  select string_agg(r.key, ',' order by r.key) into v_bad
    from public.role_permissions rp join public.roles r on r.id = rp.role_id
   where rp.permission_key = v_key;
  if v_bad = 'admin,owner'
     and not exists (select 1 from public.user_roles ur join public.role_permissions rp on rp.role_id = ur.role_id
                      where ur.user_id = v_adv and rp.permission_key = v_key) then
    raise notice 'LEAK|PASS|F24|la clave la traen sólo owner y admin; el asesor del seed no la tiene';
  else
    raise notice 'LEAK|FAIL|F24|quién trae la clave: %', v_bad;
  end if;

  -- Fixture: origen → destino restringido, → destino con un dato bloqueante, y una fase aislada (sin transición).
  insert into public.vehicle_states (name, allowed_roles, created_by, sort_order)
  values ('LEAK-PROBE F24 origen', '{owner,admin}', v_owner, 9990) returning id into v_from;
  insert into public.vehicle_states (name, allowed_roles, created_by, sort_order)
  values ('LEAK-PROBE F24 restringida', '{owner,admin}', v_owner, 9991) returning id into v_dest;
  insert into public.vehicle_states (name, allowed_roles, created_by, sort_order)
  values ('LEAK-PROBE F24 con dato', '{owner,admin}', v_owner, 9992) returning id into v_data;
  insert into public.vehicle_states (name, allowed_roles, created_by, sort_order)
  values ('LEAK-PROBE F24 aislada', '{owner,admin}', v_owner, 9993) returning id into v_isolated;
  insert into public.vehicle_state_transitions (from_state_id, to_state_id, allowed_roles, created_by)
  values (v_from, v_dest, null, v_owner), (v_from, v_data, null, v_owner);
  insert into public.vehicle_state_requirements (state_id, kind, field_key, is_blocking, created_by)
  values (v_data, 'field', 'transport.carrier', true, v_owner);
  insert into public.vehicles (lot, name, brand, model, created_by, updated_by, current_state_id)
  values ('LEAKF24', 'LEAK-PROBE F24', 'X', 'Y', v_owner, v_owner, v_from) returning id into v_vehicle;
  insert into public.roles (key, name, is_system, sort_order)
  values ('leak_probe_f24_key', 'LEAK-PROBE F24 con clave', false, 997) returning id into v_role;
  insert into public.role_permissions (role_id, permission_key) values (v_role, v_key);

  -- 3. Sin la clave, el asesor no entra a la fase restringida y no se escribe nada.
  v_state := 'sin error';
  begin
    perform set_config('request.jwt.claims', format('{"sub":"%s","role":"authenticated"}', v_adv), true);
    execute 'set local role authenticated';
    perform public.change_vehicle_state(v_vehicle, v_dest, 'leak f24');
  exception when others then
    v_state := sqlstate;
  end;
  reset role;
  select current_state_id into v_cur from public.vehicles where id = v_vehicle;
  select count(*) into v_hist from public.vehicle_state_history where vehicle_id = v_vehicle and note = 'leak f24';
  if v_state = 'P0001' and v_cur = v_from and v_hist = 0 then
    raise notice 'LEAK|PASS|F24|un asesor sin la clave no entra a una fase restringida a dueño y admin, y no se escribe nada';
  else
    raise notice 'LEAK|FAIL|F24|sin la clave: estado=% fase_cambió=% historial=%', v_state, v_cur <> v_from, v_hist;
  end if;

  -- 5 y 6 (con la clave): el requisito bloqueante y el grafo valen igual. Se miden ANTES del positivo para que el
  -- vehículo siga en el origen.
  insert into public.user_roles (user_id, role_id, is_primary) values (v_adv, v_role, false);
  v_bad := '';
  foreach v_who in array array['data', 'isolated']
  loop
    v_got := 'sin error';
    begin
      perform set_config('request.jwt.claims', format('{"sub":"%s","role":"authenticated"}', v_adv), true);
      execute 'set local role authenticated';
      perform public.change_vehicle_state(v_vehicle, case v_who when 'data' then v_data else v_isolated end, 'leak f24');
    exception when others then
      v_got := sqlstate || ':' || left(sqlerrm, 28);
    end;
    reset role;
    select current_state_id into v_cur from public.vehicles where id = v_vehicle;
    if v_cur <> v_from or v_got not like 'P0001:%' then
      v_bad := v_bad || format(' %s(%s)', v_who, v_got);
    end if;
  end loop;
  if v_bad = '' then
    raise notice 'LEAK|PASS|F24|con la clave, un requisito bloqueante de dato frena igual y no hay camino a una fase sin transición (P0001, el vehículo no se mueve)';
  else
    raise notice 'LEAK|FAIL|F24|con la clave se saltó algo:%', v_bad;
  end if;

  -- 7a. Con la clave pero la cuenta bloqueada: no se mueve.
  update public.profiles set is_blocked = true where id = v_adv;
  v_state := 'sin error';
  begin
    perform set_config('request.jwt.claims', format('{"sub":"%s","role":"authenticated"}', v_adv), true);
    execute 'set local role authenticated';
    perform public.change_vehicle_state(v_vehicle, v_dest, 'leak f24');
  exception when others then
    v_state := sqlstate;
  end;
  reset role;
  update public.profiles set is_blocked = false where id = v_adv;
  select current_state_id into v_cur from public.vehicles where id = v_vehicle;
  if v_state <> 'sin error' and v_cur = v_from then
    raise notice 'LEAK|PASS|F24|con la clave pero con la cuenta bloqueada no se mueve (%)', v_state;
  else
    raise notice 'LEAK|FAIL|F24|una cuenta bloqueada con la clave movió el vehículo';
  end if;

  -- 4. Control positivo: con la clave el asesor entra a la fase restringida a dueño y admin.
  v_state := 'sin error';
  begin
    perform set_config('request.jwt.claims', format('{"sub":"%s","role":"authenticated"}', v_adv), true);
    execute 'set local role authenticated';
    perform public.change_vehicle_state(v_vehicle, v_dest, 'leak f24');
  exception when others then
    v_state := sqlstate || ':' || sqlerrm;
  end;
  reset role;
  select current_state_id into v_cur from public.vehicles where id = v_vehicle;
  if v_state = 'sin error' and v_cur = v_dest then
    raise notice 'LEAK|PASS|F24|control positivo: con un rol que trae la clave el asesor entra a una fase restringida a dueño y admin';
  else
    raise notice 'LEAK|FAIL|F24|con la clave no entró: % (fase=%)', v_state, v_cur;
  end if;

  -- 7b. Nadie sin poder se da la clave: un asesor no la agrega a un rol (ni al propio ni a otro).
  delete from public.user_roles where user_id = v_adv and role_id = v_role;
  v_state := 'sin error';
  begin
    perform set_config('request.jwt.claims', format('{"sub":"%s","role":"authenticated"}', v_adv), true);
    execute 'set local role authenticated';
    perform public.rbac_set_role_permissions(v_role, array[v_key, 'logistics.read.all']);
  exception when others then
    v_state := sqlstate;
  end;
  reset role;
  if v_state = '42501'
     and (select count(*) from public.role_permissions where role_id = v_role) = 1 then
    raise notice 'LEAK|PASS|F24|un asesor no puede modificar los permisos de un rol para darse la clave (42501, sin escribir)';
  else
    raise notice 'LEAK|FAIL|F24|el asesor tocó permisos de un rol: estado=%', v_state;
  end if;
end;
$$;

-- ═══ F25 · E1: una espera entre flujos la escribe quien configura el flujo QUE ESPERA, y no deja borrar la fase esperada ═══
-- 20261003190000: add_vehicle_state_wait / add_part_state_wait y el chequeo de delete_*_state. El riesgo es que la espera
-- sea una puerta lateral a la configuración de OTRO flujo: que alguien sin la clave de un flujo le agregue (o le quite) una
-- condición, o que borrar una fase de un flujo deshaga en silencio lo que otro flujo configuró. Seis cosas:
--   1. anon no ejecuta ninguna de las dos RPC; authenticated sí (gatean adentro);
--   2. un asesor sin ninguna clave recibe 42501 en las dos, no puede insertar ni borrar una espera por la API directa
--      (RLS), y no se escribe ninguna fila;
--   3. la clave es la del flujo QUE ESPERA: quien sólo configura USA agrega una espera de USA y no una de Repuestos, y al
--      revés — tener la clave de un flujo no abre la configuración del otro;
--   4. control positivo: con la clave de cada flujo la espera se escribe (sin esto 2 y 3 pasarían con la RPC rota);
--   5. borrar una fase que otro flujo espera da 23514 aun a quien tiene la clave de SU flujo, y no se borra nada (la espera
--      es configuración del otro flujo: no se le deshace por cascada);
--   6. un DELETE directo de esa fase por la API también falla (23503, la FK es RESTRICT).
do $$
declare
  v_adv      constant uuid := '00000000-0000-0000-0000-000000000005';
  v_owner    constant uuid := '00000000-0000-0000-0000-000000000001';
  v_vs_a     uuid;
  v_vs_b     uuid;
  v_ps_a     uuid;
  v_ps_b     uuid;
  v_role_usa uuid;
  v_role_par uuid;
  v_bad      text;
  v_state    text;
  v_n        integer;
  v_stmt     text;
begin
  reset role;
  -- Parte de un asesor SIN claves propias: alguno de los bloques de arriba le deja roles aditivos.
  delete from public.user_roles where user_id = v_adv and not is_primary;
  update public.profiles set is_blocked = false where id = v_adv;

  -- Fixture: dos fases de cada flujo.
  insert into public.vehicle_states (name, allowed_roles, created_by, sort_order)
  values ('LEAK-PROBE F25 USA A', '{owner,admin}', v_owner, 9990) returning id into v_vs_a;
  insert into public.vehicle_states (name, allowed_roles, created_by, sort_order)
  values ('LEAK-PROBE F25 USA B', '{owner,admin}', v_owner, 9991) returning id into v_vs_b;
  insert into public.part_states (name, created_by, sort_order)
  values ('LEAK-PROBE F25 Rep A', v_owner, 9990) returning id into v_ps_a;
  insert into public.part_states (name, created_by, sort_order)
  values ('LEAK-PROBE F25 Rep B', v_owner, 9991) returning id into v_ps_b;
  insert into public.roles (key, name, is_system, sort_order)
  values ('leak_probe_f25_usa', 'LEAK-PROBE F25 sólo USA', false, 996) returning id into v_role_usa;
  insert into public.role_permissions (role_id, permission_key) values (v_role_usa, 'logistics.state_config.write');
  insert into public.roles (key, name, is_system, sort_order)
  values ('leak_probe_f25_par', 'LEAK-PROBE F25 sólo Repuestos', false, 997) returning id into v_role_par;
  insert into public.role_permissions (role_id, permission_key) values (v_role_par, 'flows.parts.write');

  -- 1. anon / authenticated.
  select string_agg(f, ', ') into v_bad
    from unnest(array[
      'public.add_vehicle_state_wait(uuid, uuid, boolean, text)',
      'public.add_part_state_wait(uuid, uuid, boolean, text)']) f
   where has_function_privilege('anon', f, 'execute') or has_function_privilege('public', f, 'execute')
      or not has_function_privilege('authenticated', f, 'execute');
  if v_bad is null then
    raise notice 'LEAK|PASS|F25|anon no ejecuta add_vehicle_state_wait ni add_part_state_wait; authenticated sí (gatean adentro)';
  else
    raise notice 'LEAK|FAIL|F25|ACL de las RPC de espera: %', v_bad;
  end if;

  -- 2. Un asesor sin claves: 42501 en las dos RPC y por la API directa; no se escribe nada.
  v_bad := '';
  foreach v_stmt in array array[
    format($q$select public.add_vehicle_state_wait(%L, %L)$q$, v_vs_a, v_ps_a),
    format($q$select public.add_part_state_wait(%L, %L)$q$, v_ps_a, v_vs_a),
    format($q$insert into public.vehicle_state_requirements (state_id, kind, wait_part_state_id) values (%L, 'wait', %L)$q$, v_vs_a, v_ps_a),
    format($q$insert into public.part_state_requirements (state_id, kind, wait_vehicle_state_id) values (%L, 'wait', %L)$q$, v_ps_a, v_vs_a)]
  loop
    begin
      perform set_config('request.jwt.claims', format('{"sub":"%s","role":"authenticated"}', v_adv), true);
      execute 'set local role authenticated';
      execute v_stmt;
      v_bad := v_bad || ' ' || left(v_stmt, 40);
    exception when others then
      if sqlstate <> '42501' then
        v_bad := v_bad || ' ' || left(v_stmt, 40) || '=' || sqlstate;
      end if;
    end;
    reset role;
  end loop;
  select (select count(*) from public.vehicle_state_requirements where kind = 'wait')
       + (select count(*) from public.part_state_requirements where kind = 'wait') into v_n;
  if v_bad = '' and v_n = 0 then
    raise notice 'LEAK|PASS|F25|un asesor sin claves recibe 42501 en las dos RPC y en el INSERT directo, y no se escribe ninguna espera';
  else
    raise notice 'LEAK|FAIL|F25|asesor sin claves:% esperas=%', v_bad, v_n;
  end if;

  -- 3 y 4. La clave es la del flujo que espera. Con la de USA: una espera de USA sí, una de Repuestos no.
  insert into public.user_roles (user_id, role_id, is_primary) values (v_adv, v_role_usa, false);
  v_bad := '';
  begin
    perform set_config('request.jwt.claims', format('{"sub":"%s","role":"authenticated"}', v_adv), true);
    execute 'set local role authenticated';
    perform public.add_vehicle_state_wait(v_vs_a, v_ps_a);
  exception when others then
    v_bad := v_bad || ' usa→usa=' || sqlstate;
  end;
  reset role;
  v_state := 'sin error';
  begin
    perform set_config('request.jwt.claims', format('{"sub":"%s","role":"authenticated"}', v_adv), true);
    execute 'set local role authenticated';
    perform public.add_part_state_wait(v_ps_a, v_vs_a);
  exception when others then
    v_state := sqlstate;
  end;
  reset role;
  if v_state <> '42501' then
    v_bad := v_bad || ' usa→repuestos=' || v_state;
  end if;
  if v_bad = ''
     and (select count(*) from public.vehicle_state_requirements where kind = 'wait' and state_id = v_vs_a) = 1
     and (select count(*) from public.part_state_requirements where kind = 'wait') = 0 then
    raise notice 'LEAK|PASS|F25|control positivo: quien sólo configura USA agrega una espera de USA, y no una de Repuestos (42501)';
  else
    raise notice 'LEAK|FAIL|F25|con la clave de USA:%', v_bad;
  end if;

  -- Y al revés: con la de Repuestos, una espera de Repuestos sí y una de USA no.
  delete from public.user_roles where user_id = v_adv and role_id = v_role_usa;
  insert into public.user_roles (user_id, role_id, is_primary) values (v_adv, v_role_par, false);
  v_bad := '';
  begin
    perform set_config('request.jwt.claims', format('{"sub":"%s","role":"authenticated"}', v_adv), true);
    execute 'set local role authenticated';
    perform public.add_part_state_wait(v_ps_a, v_vs_a);
  exception when others then
    v_bad := v_bad || ' repuestos→repuestos=' || sqlstate;
  end;
  reset role;
  v_state := 'sin error';
  begin
    perform set_config('request.jwt.claims', format('{"sub":"%s","role":"authenticated"}', v_adv), true);
    execute 'set local role authenticated';
    perform public.add_vehicle_state_wait(v_vs_b, v_ps_b);
  exception when others then
    v_state := sqlstate;
  end;
  reset role;
  if v_state <> '42501' then
    v_bad := v_bad || ' repuestos→usa=' || v_state;
  end if;
  if v_bad = ''
     and (select count(*) from public.part_state_requirements where kind = 'wait' and state_id = v_ps_a) = 1
     and (select count(*) from public.vehicle_state_requirements where kind = 'wait' and state_id = v_vs_b) = 0 then
    raise notice 'LEAK|PASS|F25|control positivo: quien sólo configura Repuestos agrega una espera de Repuestos, y no una de USA (42501)';
  else
    raise notice 'LEAK|FAIL|F25|con la clave de Repuestos:%', v_bad;
  end if;

  -- 5. Borrar la fase esperada: 23514 aun con la clave de su propio flujo. Hay dos esperas:
  --    USA A espera a Rep A, y Rep A espera a USA A.
  delete from public.user_roles where user_id = v_adv and role_id = v_role_par;
  insert into public.user_roles (user_id, role_id, is_primary) values (v_adv, v_role_usa, false), (v_adv, v_role_par, false);
  v_bad := '';
  foreach v_stmt in array array[
    format($q$select public.delete_part_state(%L)$q$, v_ps_a),
    format($q$select public.delete_vehicle_state(%L)$q$, v_vs_a)]
  loop
    v_state := 'sin error';
    begin
      perform set_config('request.jwt.claims', format('{"sub":"%s","role":"authenticated"}', v_adv), true);
      execute 'set local role authenticated';
      execute v_stmt;
    exception when others then
      v_state := sqlstate;
    end;
    reset role;
    if v_state <> '23514' then
      v_bad := v_bad || ' ' || left(v_stmt, 34) || '=' || v_state;
    end if;
  end loop;
  if v_bad = ''
     and exists (select 1 from public.part_states where id = v_ps_a)
     and exists (select 1 from public.vehicle_states where id = v_vs_a)
     and (select count(*) from public.vehicle_state_requirements where kind = 'wait' and state_id = v_vs_a) = 1
     and (select count(*) from public.part_state_requirements where kind = 'wait' and state_id = v_ps_a) = 1 then
    raise notice 'LEAK|PASS|F25|borrar una fase que otro flujo espera da 23514 aun con la clave de su flujo: no se borra ni se deshace la espera';
  else
    raise notice 'LEAK|FAIL|F25|borrar una fase esperada:% ', v_bad;
  end if;

  -- 6. Un DELETE directo (por la API, con la clave) de la fase esperada falla por la FK.
  v_bad := '';
  foreach v_stmt in array array[
    format($q$delete from public.part_states where id = %L$q$, v_ps_a),
    format($q$delete from public.vehicle_states where id = %L$q$, v_vs_a)]
  loop
    v_state := 'sin error';
    begin
      perform set_config('request.jwt.claims', format('{"sub":"%s","role":"authenticated"}', v_adv), true);
      execute 'set local role authenticated';
      execute v_stmt;
    exception when others then
      v_state := sqlstate;
    end;
    reset role;
    if v_state not in ('23503', '42501') then
      v_bad := v_bad || ' ' || left(v_stmt, 34) || '=' || v_state;
    end if;
  end loop;
  if v_bad = ''
     and exists (select 1 from public.part_states where id = v_ps_a)
     and exists (select 1 from public.vehicle_states where id = v_vs_a) then
    raise notice 'LEAK|PASS|F25|un DELETE directo de la fase esperada falla (FK RESTRICT o RLS) y la fase sigue';
  else
    raise notice 'LEAK|FAIL|F25|DELETE directo de una fase esperada:%', v_bad;
  end if;
end;
$$;

reset role;

-- ═══ F26 · E2: una espera se lee con números y con el gate de quien mira; repuestos ajenos no se filtran ═══
-- 20261003200000: vehicle_waits, part_project_waits, _vehicle_parts_wait y su cuenta sin gate. El riesgo es que contar
-- «cuántos repuestos le faltan a este vehículo» —que cruza permisos: quien mueve un vehículo puede no leer repuestos— sea
-- un oráculo de repuestos ajenos o de vehículos que quien mira no puede ver. Ocho cosas:
--   1. anon no ejecuta ninguna función de las esperas; authenticated ejecuta todas menos la cuenta SIN gate;
--   2. la cuenta sin gate (_vehicle_parts_wait_facts) no se puede llamar desde la API (42501): es el cálculo de las RPC
--      DEFINER de cambio de fase, que tienen que frenar aunque quien mueve no lea repuestos;
--   3. un asesor sin acceso al vehículo no recibe ninguna fila de vehicle_waits ni de _vehicle_parts_wait: el gate es el del
--      VEHÍCULO, no el de repuestos;
--   4. control positivo: el dueño recibe el número (llegaron 0 de 1) — sin esto 3 pasaría con la función rota;
--   5. un admin SIN parts.project.read no lee ningún repuesto (0 filas de part_items) y aun así recibe el número: la espera
--      muestra cuántos, nunca cuáles;
--   6. part_project_waits es INVOKER: sin parts.project.read ninguna fila, con ella sí (control positivo);
--   7. ninguna función de las esperas devuelve una columna de descripción, precio o proveedor, y ninguna es volátil
--      (salvo el preview, que no escribe: ver 8);
--   8. preview_vehicle_state_changes (el selector de la ficha USA): anon no la ejecuta; quien no puede mover el vehículo
--      recibe el mensaje del gate de rol y NADA de lo que frena (no es un oráculo de requisitos); el dueño recibe el
--      mensaje real de la espera (control positivo); y no mueve ni escribe nada.
do $$
declare
  v_adv      constant uuid := '00000000-0000-0000-0000-000000000005';
  v_owner    constant uuid := '00000000-0000-0000-0000-000000000001';
  v_admin    uuid;
  v_admin_role uuid;
  v_role_read uuid;
  v_vs_a     uuid;
  v_vs_dest  uuid;
  v_ps_a     uuid;
  v_ps_q     uuid;
  v_ps_vq    uuid;
  v_vehicle  uuid;
  v_project  uuid;
  v_item     uuid;
  v_ps_dest  uuid;
  v_bad      text;
  v_state    text;
  v_n        integer;
  v_label    text;
  v_stmt     text;
begin
  reset role;
  delete from public.user_roles where user_id = v_adv and not is_primary;
  update public.profiles set is_blocked = false where id = v_adv;
  select id into v_admin from public.profiles
   where role = 'admin' and is_active and not is_blocked order by email limit 1;

  -- Fixture: un vehículo del dueño (el asesor NO lo creó ni tiene un lead suyo), con un proyecto y un repuesto
  -- pendiente; una espera bloqueante de la fase destino a «Instalado».
  insert into public.vehicle_states (name, allowed_roles, created_by, sort_order)
  values ('LEAK-PROBE F26 USA A', '{owner,admin}', v_owner, 9980) returning id into v_vs_a;
  insert into public.vehicle_states (name, allowed_roles, created_by, sort_order)
  values ('LEAK-PROBE F26 USA destino', '{owner,admin}', v_owner, 9981) returning id into v_vs_dest;
  insert into public.part_states (name, created_by, sort_order, is_initial)
  values ('LEAK-PROBE F26 Rep inicial', v_owner, 9980, true) returning id into v_ps_a;
  insert into public.part_states (name, created_by, sort_order)
  values ('LEAK-PROBE F26 Rep Instalado', v_owner, 9981) returning id into v_ps_q;
  insert into public.part_states (name, created_by, sort_order)
  values ('LEAK-PROBE F26 Rep destino', v_owner, 9982) returning id into v_ps_dest;
  insert into public.vehicle_states (name, allowed_roles, created_by, sort_order)
  values ('LEAK-PROBE F26 USA esperada', '{owner,admin}', v_owner, 9982) returning id into v_ps_vq;
  insert into public.vehicles (lot, name, brand, model, created_by, updated_by, current_state_id)
  values ('LEAKF26' || substr(md5(clock_timestamp()::text), 1, 8), 'LEAK-PROBE F26 vehículo', 'X', 'Y', v_owner, v_owner, v_vs_a)
  returning id into v_vehicle;
  insert into public.part_projects (vehicle_id, vehicle_label, client_name, created_by)
  values (v_vehicle, 'LEAK-PROBE F26 proyecto', 'Cliente F26', v_owner) returning id into v_project;
  insert into public.part_items (project_id, description, current_state_id, created_by)
  values (v_project, 'LEAK-PROBE F26 descripción secreta del repuesto', v_ps_a, v_owner) returning id into v_item;
  insert into public.vehicle_state_requirements (state_id, kind, wait_part_state_id, is_blocking, created_by)
  values (v_vs_dest, 'wait', v_ps_q, true, v_owner);
  insert into public.part_state_requirements (state_id, kind, wait_vehicle_state_id, is_blocking, created_by)
  values (v_ps_dest, 'wait', v_ps_vq, true, v_owner);

  -- 1. anon / authenticated.
  select string_agg(f, ', ') into v_bad
    from unnest(array[
      'public._vehicle_reached_state(uuid, uuid)', 'public._part_item_reached_state(uuid, uuid)',
      'public._project_vehicle_wait(uuid, uuid)', 'public._vehicle_parts_wait_facts(uuid, uuid)',
      'public._vehicle_parts_wait(uuid, uuid)', 'public.vehicle_waits(uuid[])', 'public.part_project_waits(uuid[])',
      'public._parts_wait_label(text, integer, integer, integer)', 'public._vehicle_wait_label(text, text, text)']) f
   where has_function_privilege('anon', f, 'execute') or has_function_privilege('public', f, 'execute');
  select string_agg(f, ', ') into v_label
    from unnest(array[
      'public._vehicle_reached_state(uuid, uuid)', 'public._part_item_reached_state(uuid, uuid)',
      'public._project_vehicle_wait(uuid, uuid)', 'public._vehicle_parts_wait(uuid, uuid)',
      'public.vehicle_waits(uuid[])', 'public.part_project_waits(uuid[])',
      'public._parts_wait_label(text, integer, integer, integer)', 'public._vehicle_wait_label(text, text, text)']) f
   where not has_function_privilege('authenticated', f, 'execute');
  if v_bad is null and v_label is null then
    raise notice 'LEAK|PASS|F26|anon no ejecuta ninguna función de las esperas; authenticated ejecuta las que llaman los lectores INVOKER';
  else
    raise notice 'LEAK|FAIL|F26|ACL de las esperas: anon/public=% sin authenticated=%', v_bad, v_label;
  end if;

  -- 2. La cuenta sin gate no se llama desde la API: ni el asesor ni el dueño.
  v_bad := '';
  foreach v_stmt in array array[
    format($q$select * from public._vehicle_parts_wait_facts(%L, %L)$q$, v_vehicle, v_ps_q)]
  loop
    foreach v_label in array array[v_adv::text, v_owner::text]
    loop
      v_state := 'sin error';
      begin
        perform set_config('request.jwt.claims', format('{"sub":"%s","role":"authenticated"}', v_label), true);
        execute 'set local role authenticated';
        execute v_stmt;
      exception when others then
        v_state := sqlstate;
      end;
      reset role;
      if v_state <> '42501' then
        v_bad := v_bad || ' ' || left(v_label, 8) || '=' || v_state;
      end if;
    end loop;
  end loop;
  if v_bad = '' then
    raise notice 'LEAK|PASS|F26|_vehicle_parts_wait_facts (la cuenta sin gate) da 42501 por la API, también al dueño';
  else
    raise notice 'LEAK|FAIL|F26|la cuenta sin gate es ejecutable:%', v_bad;
  end if;

  -- 3. Un asesor sin acceso al vehículo: ninguna fila, ni de la lista ni de la cuenta.
  perform set_config('request.jwt.claims', format('{"sub":"%s","role":"authenticated"}', v_adv), true);
  execute 'set local role authenticated';
  select (select count(*) from public.vehicle_waits(array[v_vehicle]))
       + (select count(*) from public._vehicle_parts_wait(v_vehicle, v_ps_q)) into v_n;
  reset role;
  if v_n = 0 then
    raise notice 'LEAK|PASS|F26|un asesor sin acceso al vehículo no recibe ninguna fila de vehicle_waits ni de _vehicle_parts_wait';
  else
    raise notice 'LEAK|FAIL|F26|un asesor sin acceso recibió % filas', v_n;
  end if;

  -- 4. Control positivo: el dueño recibe el número.
  perform set_config('request.jwt.claims', format('{"sub":"%s","role":"authenticated"}', v_owner), true);
  execute 'set local role authenticated';
  select format('%s de %s (pendientes %s)', w.arrived, w.total, w.pending) into v_label
    from public.vehicle_waits(array[v_vehicle]) w where w.state_id = v_vs_dest;
  reset role;
  if v_label = '0 de 1 (pendientes 1)' then
    raise notice 'LEAK|PASS|F26|control positivo: el dueño recibe el número de la espera (llegaron 0 de 1, 1 pendiente)';
  else
    raise notice 'LEAK|FAIL|F26|control positivo roto: dueño recibió «%»', v_label;
  end if;

  -- 5. Un admin SIN parts.project.read: no lee repuestos y aun así recibe el número.
  select r.id into v_admin_role from public.roles r where r.key = 'admin';
  delete from public.role_permissions where role_id = v_admin_role and permission_key = 'parts.project.read';
  perform set_config('request.jwt.claims', format('{"sub":"%s","role":"authenticated"}', v_admin), true);
  execute 'set local role authenticated';
  select count(*) into v_n from public.part_items;
  select format('%s de %s (pendientes %s)', w.arrived, w.total, w.pending) into v_label
    from public.vehicle_waits(array[v_vehicle]) w where w.state_id = v_vs_dest;
  reset role;
  insert into public.role_permissions (role_id, permission_key) values (v_admin_role, 'parts.project.read');
  if v_n = 0 and v_label = '0 de 1 (pendientes 1)' then
    raise notice 'LEAK|PASS|F26|un admin sin parts.project.read no lee ningún repuesto (0 filas) y recibe sólo el número de la espera';
  else
    raise notice 'LEAK|FAIL|F26|admin sin parts.project.read: part_items=% número=«%»', v_n, v_label;
  end if;

  -- 6. part_project_waits es INVOKER: sin la clave de leer repuestos, nada; con ella, sí.
  perform set_config('request.jwt.claims', format('{"sub":"%s","role":"authenticated"}', v_adv), true);
  execute 'set local role authenticated';
  select count(*) into v_n from public.part_project_waits(array[v_project]) w where w.state_id = v_ps_dest;
  reset role;
  insert into public.roles (key, name, is_system, sort_order)
  values ('leak_probe_f26_read', 'LEAK-PROBE F26 leer repuestos', false, 998) returning id into v_role_read;
  insert into public.role_permissions (role_id, permission_key) values (v_role_read, 'parts.project.read');
  insert into public.user_roles (user_id, role_id, is_primary) values (v_adv, v_role_read, false);
  perform set_config('request.jwt.claims', format('{"sub":"%s","role":"authenticated"}', v_adv), true);
  execute 'set local role authenticated';
  select format('%s', count(*)) into v_label from public.part_project_waits(array[v_project]) w where w.state_id = v_ps_dest;
  reset role;
  if v_n = 0 and v_label = '1' then
    raise notice 'LEAK|PASS|F26|part_project_waits: sin parts.project.read ninguna fila; con ella, la espera del proyecto (control positivo)';
  else
    raise notice 'LEAK|FAIL|F26|part_project_waits: sin la clave=% con la clave=%', v_n, v_label;
  end if;

  -- 7. Ninguna columna de descripción, precio ni proveedor; ninguna función de las esperas escribe.
  select string_agg(p.proname, ', ') into v_bad
    from pg_proc p join pg_namespace n on n.oid = p.pronamespace
   where n.nspname = 'public'
     and p.proname in ('_vehicle_reached_state', '_part_item_reached_state', '_project_vehicle_wait',
                       '_vehicle_parts_wait_facts', '_vehicle_parts_wait', 'vehicle_waits', 'part_project_waits',
                       '_parts_wait_label', '_vehicle_wait_label')
     and (pg_get_function_result(p.oid) ~* '(description|descripcion|price|precio|supplier|proveedor|client|cliente|phone|notes)'
          or p.provolatile = 'v');
  if v_bad is null then
    raise notice 'LEAK|PASS|F26|ninguna función de las esperas devuelve descripción, precio, proveedor ni cliente, y ninguna es volátil';
  else
    raise notice 'LEAK|FAIL|F26|columnas o volatilidad de:%', v_bad;
  end if;

  -- 8. preview_vehicle_state_changes.
  insert into public.vehicle_state_transitions (from_state_id, to_state_id, allowed_roles, created_by)
  values (v_vs_a, v_vs_dest, null, v_owner);
  if has_function_privilege('anon', 'public.preview_vehicle_state_changes(uuid, uuid[])', 'execute')
     or has_function_privilege('public', 'public.preview_vehicle_state_changes(uuid, uuid[])', 'execute')
     or not has_function_privilege('authenticated', 'public.preview_vehicle_state_changes(uuid, uuid[])', 'execute') then
    raise notice 'LEAK|FAIL|F26|ACL del preview: anon o public lo ejecutan, o authenticated no';
  else
    raise notice 'LEAK|PASS|F26|anon no ejecuta preview_vehicle_state_changes; authenticated sí (gatea la base, no ella)';
  end if;

  -- El asesor sin acceso ni rol para esa fase: el gate de rol, y nada de lo que frena.
  perform set_config('request.jwt.claims', format('{"sub":"%s","role":"authenticated"}', v_adv), true);
  execute 'set local role authenticated';
  select message into v_label from public.preview_vehicle_state_changes(v_vehicle, array[v_vs_dest]);
  reset role;
  if v_label = 'Tu rol no tiene permiso para esta transición' then
    raise notice 'LEAK|PASS|F26|el preview no es un oráculo de requisitos: quien no puede mover el vehículo recibe el mensaje del gate de rol y nada de lo que frena';
  else
    raise notice 'LEAK|FAIL|F26|un asesor sin permiso recibió «%»', v_label;
  end if;

  -- Control positivo: el dueño recibe el mensaje real (con los números), y nada se movió ni se escribió.
  select count(*) into v_n from public.audit_logs;
  perform set_config('request.jwt.claims', format('{"sub":"%s","role":"authenticated"}', v_owner), true);
  execute 'set local role authenticated';
  select message into v_label from public.preview_vehicle_state_changes(v_vehicle, array[v_vs_dest]);
  reset role;
  if v_label = 'Faltan esperas obligatorias para "LEAK-PROBE F26 USA destino": Repuestos en «LEAK-PROBE F26 Rep Instalado» (llegaron 0 de 1)'
     and (select current_state_id from public.vehicles where id = v_vehicle) = v_vs_a
     and (select count(*) from public.audit_logs) = v_n
     and current_setting('transaction_read_only') = 'off' then
    raise notice 'LEAK|PASS|F26|control positivo: el dueño recibe el mensaje de la espera con sus números; el vehículo no se movió, no se escribió ninguna auditoría y la transacción volvió a su modo';
  else
    raise notice 'LEAK|FAIL|F26|preview del dueño: «%» estado=% modo=%', v_label,
      (select current_state_id from public.vehicles where id = v_vehicle), current_setting('transaction_read_only');
  end if;
end;
$$;

reset role;

-- ═══ F27 · C1: el flujo China se configura sólo con su clave, y esa clave no abre ni USA ni Repuestos ═══
-- 20261003210000 (docs/flujos-por-origen.md §6.3, §10.5): cuatro tablas, doce RPC y dos helpers para
-- las fases de China, más `flows.china.write` (sembrada sólo en dueño y admin: decisión #5, §14). El riesgo
-- es el de F9 —una tabla o función nueva que pg_default_acl deja abierta a `anon`— más dos propios: las
-- concesiones de rol (china_unit_state_allowed_roles) deciden QUIÉN mueve unidades, así que una puerta
-- lateral ESCALA; y una clave nueva que abriera otra pestaña sería peor que no tenerla. Seis cosas:
--   1. anon no tiene NINGÚN privilegio sobre las cuatro tablas, ni EXECUTE sobre las doce RPC ni los dos
--      helpers; authenticated no lo tiene sobre los helpers; un SELECT real como anon falla con 42501;
--   2. authenticated no escribe las concesiones por fuera de la RPC ni edita las transiciones (sin GRANT);
--   3. un asesor SIN la clave no escribe: ni por las RPC (42501) ni directo en las tres tablas (RLS), y sus
--      UPDATE/DELETE no tocan ninguna fila;
--   4. un rol aditivo con SÓLO flows.china.write configura China y no escribe ni USA ni Repuestos (42501);
--   5. lo inverso: con las claves de USA y de Repuestos pero sin la de China, nadie escribe China;
--   6. control positivo: el dueño crea y edita una fase por la RPC, y la clave nació en dueño y admin y no
--      en el asesor.
do $$
declare
  v_owner   constant uuid := '00000000-0000-0000-0000-000000000001';
  v_diego   constant uuid := '00000000-0000-0000-0000-000000000005';
  v_tables  constant text[] := array[
    'china_unit_states', 'china_unit_state_transitions', 'china_unit_state_requirements',
    'china_unit_state_allowed_roles'];
  v_funcs   constant text[] := array[
    'create_china_unit_state', 'update_china_unit_state', 'reorder_china_unit_states',
    'delete_china_unit_state', 'add_china_unit_state_transition',
    'remove_china_unit_state_transition', 'add_china_unit_state_requirement',
    'set_china_unit_state_requirement_blocking', 'set_china_unit_state_requirement_shape',
    'remove_china_unit_state_requirement', 'set_china_unit_state_allowed_roles',
    'add_china_unit_state_wait'];
  v_helpers constant text[] := array[
    '_china_unit_state_requirement_fields', 'enforce_china_unit_state_requirement_shape'];
  v_bad     text;
  v_t       text;
  v_stmt    text;
  v_ok      boolean;
  v_state   text;
  v_n       integer;
  v_a       uuid;
  v_b       uuid;
  v_new     uuid;
  v_ps      uuid;
  v_role_c  uuid;
  v_role_up uuid;
begin
  reset role;

  -- 1a. Ningún privilegio de tabla para anon.
  select string_agg(t || ':' || p, ', ' order by t, p) into v_bad
    from unnest(v_tables) as t
   cross join unnest(array['SELECT', 'INSERT', 'UPDATE', 'DELETE', 'TRUNCATE', 'REFERENCES', 'TRIGGER']) as p
   where has_table_privilege('anon', 'public.' || t, p);
  if v_bad is null then
    raise notice 'LEAK|PASS|F27|anon no tiene ningún privilegio sobre las cuatro tablas del flujo China';
  else
    raise notice 'LEAK|FAIL|F27|anon tiene privilegios sobre el flujo China: %', v_bad;
  end if;

  -- 1b. Y una lectura real como anon falla por permisos en cada una.
  v_bad := null;
  foreach v_t in array v_tables loop
    begin
      execute 'set local role anon';
      execute format('select count(*) from public.%I', v_t) into v_n;
      v_ok := false;
    exception when insufficient_privilege then
      v_ok := true;
    end;
    reset role;
    if not v_ok then
      v_bad := concat_ws(', ', v_bad, v_t);
    end if;
  end loop;
  if v_bad is null then
    raise notice 'LEAK|PASS|F27|un SELECT como anon sobre cada tabla del flujo China falla con 42501';
  else
    raise notice 'LEAK|FAIL|F27|anon pudo leer: %', v_bad;
  end if;

  -- 1c. EXECUTE de las funciones.
  select string_agg(p.proname, ', ' order by p.proname) into v_bad
    from pg_proc p
   where p.pronamespace = 'public'::regnamespace
     and p.proname = any(v_funcs || v_helpers)
     and has_function_privilege('anon', p.oid, 'EXECUTE');
  if v_bad is null then
    raise notice 'LEAK|PASS|F27|anon no tiene EXECUTE sobre las doce RPC del flujo China ni sobre sus dos helpers';
  else
    raise notice 'LEAK|FAIL|F27|anon tiene EXECUTE sobre: %', v_bad;
  end if;

  select string_agg(p.proname, ', ' order by p.proname) into v_bad
    from pg_proc p
   where p.pronamespace = 'public'::regnamespace
     and p.proname = any(v_helpers)
     and has_function_privilege('authenticated', p.oid, 'EXECUTE');
  if v_bad is null then
    raise notice 'LEAK|PASS|F27|authenticated no puede ejecutar los helpers internos del flujo China';
  else
    raise notice 'LEAK|FAIL|F27|authenticated tiene EXECUTE sobre helpers internos: %', v_bad;
  end if;

  -- 2. Las concesiones de rol sólo se escriben por la RPC (dominancia).
  select string_agg(x.tbl || ':' || x.priv, ', ' order by x.tbl, x.priv) into v_bad
    from (values
      ('public.china_unit_state_allowed_roles', 'INSERT'),
      ('public.china_unit_state_allowed_roles', 'UPDATE'),
      ('public.china_unit_state_allowed_roles', 'DELETE'),
      ('public.china_unit_state_allowed_roles', 'TRUNCATE'),
      ('public.china_unit_state_transitions',   'UPDATE')
    ) as x(tbl, priv)
   where has_table_privilege('authenticated', x.tbl, x.priv);
  if v_bad is null then
    raise notice 'LEAK|PASS|F27|authenticated no escribe las concesiones de rol por fuera de la RPC ni edita las transiciones (sin GRANT)';
  else
    raise notice 'LEAK|FAIL|F27|authenticated puede escribir directo: %', v_bad;
  end if;

  -- Fixture como postgres: dos fases de China y de Repuestos, y un rol aditivo con SÓLO la clave de China.
  insert into public.china_unit_states (name, sort_order) values ('LEAK-PROBE F27 A', 10) returning id into v_a;
  insert into public.china_unit_states (name, sort_order) values ('LEAK-PROBE F27 B', 20) returning id into v_b;
  insert into public.part_states (name, sort_order) values ('LEAK-PROBE F27 Rep fixture', 9990) returning id into v_ps;
  insert into public.roles (key, name, is_system, sort_order)
  values ('leak_probe_f27_china', 'LEAK-PROBE F27 sólo China', false, 995) returning id into v_role_c;
  insert into public.role_permissions (role_id, permission_key) values (v_role_c, 'flows.china.write');
  insert into public.roles (key, name, is_system, sort_order)
  values ('leak_probe_f27_usa_rep', 'LEAK-PROBE F27 USA y Repuestos', false, 996) returning id into v_role_up;
  insert into public.role_permissions (role_id, permission_key)
  values (v_role_up, 'logistics.state_config.write'), (v_role_up, 'flows.parts.write');

  -- 3. Un asesor sin ninguna clave de flujo no escribe China.
  perform set_config('request.jwt.claims', format('{"sub":"%s","role":"authenticated"}', v_diego), true);
  execute 'set local role authenticated';
  begin
    perform public.create_china_unit_state('LEAK-PROBE F27 asesor');
    v_ok := false;
  exception when insufficient_privilege then
    v_ok := true;
  end;
  if v_ok then
    raise notice 'LEAK|PASS|F27|un asesor sin flows.china.write no crea una fase de China por la RPC (42501)';
  else
    raise notice 'LEAK|FAIL|F27|un asesor sin flows.china.write creó una fase por la RPC';
  end if;

  v_bad := null;
  foreach v_stmt in array array[
    'insert into public.china_unit_states (name) values (''LEAK-PROBE F27 directo'')',
    format('insert into public.china_unit_state_transitions (from_state_id, to_state_id) values (%L, %L)', v_a, v_b),
    format('insert into public.china_unit_state_requirements (state_id, kind, wait_part_state_id) values (%L, ''wait'', %L)', v_a, v_ps)
  ] loop
    begin
      execute v_stmt;
      v_bad := concat_ws('; ', v_bad, v_stmt);
    exception when insufficient_privilege then
      null;
    end;
  end loop;
  if v_bad is null then
    raise notice 'LEAK|PASS|F27|un asesor sin flows.china.write no inserta directo en las tres tablas de configuración (RLS, 42501)';
  else
    raise notice 'LEAK|FAIL|F27|un asesor sin flows.china.write insertó directo: %', v_bad;
  end if;

  -- UPDATE/DELETE: la RLS filtra en silencio (0 filas), así que se mide el efecto.
  update public.china_unit_states set name = 'LEAK-PROBE F27 editada' where id = v_a;
  get diagnostics v_n = row_count;
  v_bad := case when v_n > 0 then format('update (%s fila(s))', v_n) end;
  delete from public.china_unit_states where id = v_b;
  get diagnostics v_n = row_count;
  if v_n > 0 then
    v_bad := concat_ws(', ', v_bad, format('delete (%s fila(s))', v_n));
  end if;
  if v_bad is null then
    raise notice 'LEAK|PASS|F27|un asesor sin flows.china.write no edita ni borra fases de China (0 filas afectadas)';
  else
    raise notice 'LEAK|FAIL|F27|un asesor sin flows.china.write modificó fases: %', v_bad;
  end if;
  reset role;

  -- 4. Un rol aditivo con SÓLO la clave de China: China sí; USA y Repuestos no.
  insert into public.user_roles (user_id, role_id, is_primary) values (v_diego, v_role_c, false);
  perform set_config('request.jwt.claims', format('{"sub":"%s","role":"authenticated"}', v_diego), true);
  execute 'set local role authenticated';
  v_bad := '';
  begin
    v_new := public.create_china_unit_state('LEAK-PROBE F27 con la clave');
  exception when others then
    v_bad := v_bad || ' china=' || sqlstate;
  end;
  foreach v_stmt in array array[
    $q$select public.create_vehicle_state('LEAK-PROBE F27 USA')$q$,
    $q$select public.create_part_state('LEAK-PROBE F27 Rep')$q$
  ] loop
    v_state := 'sin error';
    begin
      execute v_stmt;
    exception when others then
      v_state := sqlstate;
    end;
    if v_state <> '42501' then
      v_bad := v_bad || ' ' || left(v_stmt, 38) || '=' || v_state;
    end if;
  end loop;
  reset role;
  if v_bad = ''
     and (select count(*) from public.china_unit_states where id = v_new) = 1
     and (select count(*) from public.vehicle_states where name = 'LEAK-PROBE F27 USA') = 0
     and (select count(*) from public.part_states where name = 'LEAK-PROBE F27 Rep') = 0 then
    raise notice 'LEAK|PASS|F27|con SÓLO flows.china.write se configura China y no se escribe ni USA ni Repuestos (42501)';
  else
    raise notice 'LEAK|FAIL|F27|con la clave de China:%', v_bad;
  end if;

  -- 5. Lo inverso: con las claves de USA y de Repuestos y sin la de China, China no se escribe.
  delete from public.user_roles where user_id = v_diego and role_id = v_role_c;
  insert into public.user_roles (user_id, role_id, is_primary) values (v_diego, v_role_up, false);
  perform set_config('request.jwt.claims', format('{"sub":"%s","role":"authenticated"}', v_diego), true);
  execute 'set local role authenticated';
  v_state := 'sin error';
  begin
    perform public.create_china_unit_state('LEAK-PROBE F27 sin la clave');
  exception when others then
    v_state := sqlstate;
  end;
  reset role;
  if v_state = '42501'
     and (select count(*) from public.china_unit_states where name = 'LEAK-PROBE F27 sin la clave') = 0 then
    raise notice 'LEAK|PASS|F27|con las claves de USA y de Repuestos pero sin la de China, nadie escribe el flujo China (42501)';
  else
    raise notice 'LEAK|FAIL|F27|sin la clave de China: sqlstate=%', v_state;
  end if;
  delete from public.user_roles where user_id = v_diego and role_id = v_role_up;

  -- 6. Control positivo: el dueño sí; y la clave nació en dueño y admin, no en el asesor.
  perform set_config('request.jwt.claims', format('{"sub":"%s","role":"authenticated"}', v_owner), true);
  execute 'set local role authenticated';
  v_new := public.create_china_unit_state('LEAK-PROBE F27 dueño');
  select count(*) into v_n from public.china_unit_states where id = v_new;
  if v_n = 1 then
    raise notice 'LEAK|PASS|F27|control positivo: el dueño crea una fase de China por la RPC y la lee';
  else
    raise notice 'LEAK|FAIL|F27|control positivo roto: el dueño no vio la fase que creó (% fila(s))', v_n;
  end if;
  update public.china_unit_states set name = 'LEAK-PROBE F27 editada por el dueño' where id = v_a;
  get diagnostics v_n = row_count;
  if v_n = 1 then
    raise notice 'LEAK|PASS|F27|control positivo: el dueño sí edita una fase de China directo (la RLS lo deja con la clave)';
  else
    raise notice 'LEAK|FAIL|F27|control positivo roto: el dueño editó % fila(s), se esperaba 1', v_n;
  end if;
  reset role;

  select string_agg(r.key, ', ' order by r.key) into v_bad
    from public.role_permissions rp join public.roles r on r.id = rp.role_id
   where rp.permission_key = 'flows.china.write' and r.key not like 'leak\_probe\_%';
  if v_bad = 'admin, owner' then
    raise notice 'LEAK|PASS|F27|flows.china.write está en dueño y admin y en ningún otro rol del seed (el asesor, ninguna)';
  else
    raise notice 'LEAK|FAIL|F27|quién tiene flows.china.write: %', v_bad;
  end if;
end;
$$;

reset role;

-- ═══ F28 · C2: sin china.unit.read no se lee ninguna fila de una unidad; crear, fijar N y mover tienen cada uno su clave ═══
-- 20261003230000 (docs/flujos-por-origen.md §2, §6.3, §10.5): cuatro tablas, seis RPC y seis helpers/triggers
-- para las unidades China, más `china.unit.read`, `china.unit.write` y `china.unit.advance` (sembradas sólo en
-- dueño y admin: decisión #5, §14). Una unidad lleva el NOMBRE y el CELULAR de un cliente, así que el riesgo
-- es de lectura (una política que la dejara abierta, o una clave de escribir o de mover que además leyera) y de
-- escalada (una clave que abriera la puerta de otra). Ocho cosas:
--   1. anon no tiene NINGÚN privilegio sobre las cuatro tablas, ni EXECUTE sobre las seis RPC ni los seis
--      helpers; authenticated no lo tiene sobre los helpers; un SELECT real como anon falla con 42501;
--   2. authenticated no inserta ni borra unidades, no escribe el historial ni la cantidad de una venta, y no
--      tiene UPDATE sobre la fase, la venta, el modelo ni su foto (grants por columna);
--   3. SIN china.unit.read no se lee ninguna fila de china_units, china_unit_transport ni
--      china_unit_state_history: quien sólo escribe (aunque acabe de crear la unidad), quien sólo mueve y quien
--      tiene las claves de los otros dos flujos y la de configurar China ven 0 filas;
--   4. sólo china.unit.advance mueve (42501 para quien lee, escribe o tiene las otras), y la fase no se escribe
--      directo ni con la clave de escribir;
--   5. sólo china.unit.write crea unidades, anota N, borra y lee las opciones de transporte de China; quien sólo
--      lee o sólo mueve recibe 42501, y quien sólo lee no edita ninguna fila ni inserta transporte;
--   6. la cantidad de una venta no se escribe directo (sin GRANT) y la lee quien lee la cotización;
--   7. el celular de un lead que quien crea la unidad no puede ver NO viaja a la unidad;
--   8. control positivo: el dueño crea, lee y mueve; y las tres claves nacieron en dueño y admin y en ningún otro
--      rol del seed.
do $$
declare
  v_owner   constant uuid := '00000000-0000-0000-0000-000000000001';
  v_diego   constant uuid := '00000000-0000-0000-0000-000000000005';
  v_tables  constant text[] := array[
    'china_units', 'china_unit_transport', 'china_unit_state_history', 'china_quote_units'];
  v_rpcs    constant text[] := array[
    'set_china_quote_units', 'create_china_units_from_quote', 'delete_china_unit',
    'change_china_unit_state', 'change_china_units_state', 'china_unit_waits'];
  v_helpers constant text[] := array[
    '_china_quote_units_blocker', '_china_unit_field_is_set', '_china_unit_parts_wait_facts',
    'enforce_china_unit_quote_cap', 'enforce_quote_units_floor', 'enforce_china_unit_lead_visible'];
  v_bad     text;
  v_t       text;
  v_ok      boolean;
  v_n       integer;
  v_cat     uuid;
  v_cv      uuid;
  v_lead    uuid;
  v_quote   uuid;
  v_quote2  uuid;
  v_s1      uuid;
  v_s2      uuid;
  v_ids     uuid[];
  v_role    uuid;
  v_r_read  uuid;
  v_r_write uuid;
  v_r_adv   uuid;
  v_r_other uuid;
  v_res     jsonb := '{}'::jsonb;
  v_one     jsonb;
  v_state   text;
  v_phone   text;
begin
  reset role;

  -- 1a. Ningún privilegio de tabla para anon.
  select string_agg(t || ':' || p, ', ' order by t, p) into v_bad
    from unnest(v_tables) as t
   cross join unnest(array['SELECT', 'INSERT', 'UPDATE', 'DELETE', 'TRUNCATE', 'REFERENCES', 'TRIGGER']) as p
   where has_table_privilege('anon', 'public.' || t, p);
  if v_bad is null then
    raise notice 'LEAK|PASS|F28|anon no tiene ningún privilegio sobre las cuatro tablas de las unidades China';
  else
    raise notice 'LEAK|FAIL|F28|anon tiene privilegios sobre las unidades China: %', v_bad;
  end if;

  -- 1b. Y una lectura real como anon falla por permisos en cada una.
  v_bad := null;
  foreach v_t in array v_tables loop
    begin
      execute 'set local role anon';
      execute format('select count(*) from public.%I', v_t) into v_n;
      v_ok := false;
    exception when insufficient_privilege then
      v_ok := true;
    end;
    reset role;
    if not v_ok then
      v_bad := concat_ws(', ', v_bad, v_t);
    end if;
  end loop;
  if v_bad is null then
    raise notice 'LEAK|PASS|F28|un SELECT como anon sobre cada tabla de las unidades China falla con 42501';
  else
    raise notice 'LEAK|FAIL|F28|anon pudo leer: %', v_bad;
  end if;

  -- 1c. EXECUTE de las funciones.
  select string_agg(p.proname, ', ' order by p.proname) into v_bad
    from pg_proc p
   where p.pronamespace = 'public'::regnamespace
     and p.proname = any(v_rpcs || v_helpers)
     and has_function_privilege('anon', p.oid, 'EXECUTE');
  if v_bad is null then
    raise notice 'LEAK|PASS|F28|anon no tiene EXECUTE sobre las seis RPC de las unidades China ni sobre sus seis helpers';
  else
    raise notice 'LEAK|FAIL|F28|anon tiene EXECUTE sobre: %', v_bad;
  end if;

  select string_agg(p.proname, ', ' order by p.proname) into v_bad
    from pg_proc p
   where p.pronamespace = 'public'::regnamespace
     and p.proname = any(v_helpers)
     and has_function_privilege('authenticated', p.oid, 'EXECUTE');
  if v_bad is null then
    raise notice 'LEAK|PASS|F28|authenticated no puede ejecutar los helpers ni los triggers internos de las unidades China';
  else
    raise notice 'LEAK|FAIL|F28|authenticated tiene EXECUTE sobre helpers internos: %', v_bad;
  end if;

  select string_agg(v, ', ' order by v) into v_bad
    from unnest(v_rpcs) as v
   where not exists (
     select 1 from pg_proc p
      where p.pronamespace = 'public'::regnamespace and p.proname = v
        and has_function_privilege('authenticated', p.oid, 'EXECUTE'));
  if v_bad is null then
    raise notice 'LEAK|PASS|F28|authenticated ejecuta las seis RPC (su clave se mide adentro)';
  else
    raise notice 'LEAK|FAIL|F28|authenticated no puede ejecutar: %', v_bad;
  end if;

  -- 2. Lo que authenticated NO escribe, por privilegio de tabla y de columna.
  select string_agg(x.tbl || ':' || x.priv, ', ' order by x.tbl, x.priv) into v_bad
    from (values
      ('public.china_units', 'INSERT'),
      ('public.china_units', 'DELETE'),
      ('public.china_units', 'TRUNCATE'),
      ('public.china_unit_state_history', 'INSERT'),
      ('public.china_unit_state_history', 'UPDATE'),
      ('public.china_unit_state_history', 'DELETE'),
      ('public.china_quote_units', 'INSERT'),
      ('public.china_quote_units', 'UPDATE'),
      ('public.china_quote_units', 'DELETE'),
      ('public.china_unit_transport', 'DELETE')
    ) as x(tbl, priv)
   where has_table_privilege('authenticated', x.tbl, x.priv);
  if v_bad is null then
    raise notice 'LEAK|PASS|F28|authenticated no inserta ni borra unidades, no escribe el historial ni la cantidad de una venta y no borra transporte (sin GRANT)';
  else
    raise notice 'LEAK|FAIL|F28|authenticated puede escribir directo: %', v_bad;
  end if;

  select string_agg(c, ', ' order by c) into v_bad
    from unnest(array['current_state_id', 'quote_id', 'catalog_vehicle_id', 'model_label', 'id', 'created_by', 'created_at']) as c
   where has_column_privilege('authenticated', 'public.china_units', c, 'UPDATE');
  if v_bad is null
     and has_column_privilege('authenticated', 'public.china_units', 'vin', 'UPDATE')
     and has_column_privilege('authenticated', 'public.china_units', 'notes', 'UPDATE') then
    raise notice 'LEAK|PASS|F28|authenticated no tiene UPDATE sobre la fase, la venta, el modelo ni su foto, y sí sobre los datos propios (vin, cliente, notas)';
  else
    raise notice 'LEAK|FAIL|F28|UPDATE por columna sobre china_units: %', coalesce(v_bad, 'faltan los datos propios');
  end if;

  -- Fixture como postgres: un cliente que NO es del dueño (lo creó Diego, que es su único asesor), dos
  -- cotizaciones China finales de Diego, dos fases, y cuatro roles aditivos con exactamente las claves del caso.
  insert into public.catalog_categories (name, created_by, is_active)
  values ('LEAK-PROBE F28 categoría', v_owner, true) returning id into v_cat;
  insert into public.catalog_vehicles (category_id, description, brand, model, year, created_by)
  values (v_cat, 'LEAK-PROBE F28 modelo', 'Leak', 'F28', 2025, v_owner) returning id into v_cv;
  insert into public.leads (full_name, primary_phone, created_by)
  values ('LEAK-PROBE F28 cliente', '+59170009999', v_diego) returning id into v_lead;
  insert into public.quotes (created_by, import_source, kind, status, catalog_vehicle_id, lead_id, title)
  values (v_diego, 'china', 'final', 'active', v_cv, v_lead, 'LEAK-PROBE F28 cotización') returning id into v_quote;
  insert into public.quotes (created_by, import_source, kind, status, catalog_vehicle_id, lead_id, title)
  values (v_diego, 'china', 'final', 'active', v_cv, v_lead, 'LEAK-PROBE F28 cotización 2') returning id into v_quote2;
  insert into public.china_unit_states (name, sort_order, is_initial) values ('LEAK-PROBE F28 inicial', 9990, true) returning id into v_s1;
  insert into public.china_unit_states (name, sort_order) values ('LEAK-PROBE F28 destino', 9991) returning id into v_s2;
  insert into public.china_unit_state_transitions (from_state_id, to_state_id) values (v_s1, v_s2);

  insert into public.roles (key, name, is_system, sort_order)
  values ('leak_probe_f28_read', 'LEAK-PROBE F28 sólo leer', false, 997) returning id into v_r_read;
  insert into public.role_permissions (role_id, permission_key) values (v_r_read, 'china.unit.read');
  insert into public.roles (key, name, is_system, sort_order)
  values ('leak_probe_f28_write', 'LEAK-PROBE F28 sólo escribir', false, 998) returning id into v_r_write;
  insert into public.role_permissions (role_id, permission_key) values (v_r_write, 'china.unit.write');
  insert into public.roles (key, name, is_system, sort_order)
  values ('leak_probe_f28_adv', 'LEAK-PROBE F28 sólo mover', false, 999) returning id into v_r_adv;
  insert into public.role_permissions (role_id, permission_key) values (v_r_adv, 'china.unit.advance');
  insert into public.roles (key, name, is_system, sort_order)
  values ('leak_probe_f28_other', 'LEAK-PROBE F28 las otras claves', false, 1000) returning id into v_r_other;
  insert into public.role_permissions (role_id, permission_key)
  values (v_r_other, 'flows.china.write'), (v_r_other, 'logistics.state_config.write'),
         (v_r_other, 'flows.parts.write'), (v_r_other, 'parts.project.read'),
         (v_r_other, 'parts.item.advance'), (v_r_other, 'logistics.state.transition.any');

  -- El dueño crea dos unidades de la cotización 1 (N = 2) por las RPC y se les carga transporte: es lo que
  -- los demás NO tienen que poder leer.
  perform set_config('request.jwt.claims', format('{"sub":"%s","role":"authenticated"}', v_owner), true);
  execute 'set local role authenticated';
  perform public.set_china_quote_units(v_quote, 2);
  v_ids := public.create_china_units_from_quote(v_quote, 2, v_s1);
  select count(*) into v_n from public.china_units where id = any(v_ids);
  reset role;
  insert into public.china_unit_transport (unit_id, container_number) values (v_ids[1], 'LEAK-F28-CONT');

  -- 7. El celular del lead de Diego no viaja a una unidad que creó el dueño (que no tiene acceso a ese lead).
  select client_phone into v_phone from public.china_units where id = v_ids[1];
  if v_n = 2 and v_phone is null then
    raise notice 'LEAK|PASS|F28|el dueño crea dos unidades por la RPC, las lee, y el celular de un lead que no ve NO se copia a la unidad';
  else
    raise notice 'LEAK|FAIL|F28|control positivo: dueño vio % de 2 unidades; celular copiado=«%»', v_n, v_phone;
  end if;

  -- 3, 4, 5, 6. Un rol aditivo a la vez sobre Diego, con las pruebas que cada uno tiene que pasar.
  -- Orden: leer, mover, las otras claves y, al final, escribir (crear y borrar cambian lo que los demás ven).
  foreach v_t in array array['read', 'advance', 'other', 'write'] loop
    v_role := case v_t when 'read' then v_r_read when 'advance' then v_r_adv
                       when 'other' then v_r_other else v_r_write end;
    insert into public.user_roles (user_id, role_id, is_primary) values (v_diego, v_role, false);
    perform set_config('request.jwt.claims', format('{"sub":"%s","role":"authenticated"}', v_diego), true);
    execute 'set local role authenticated';
    v_one := '{}'::jsonb;

    select count(*) into v_n from public.china_units where model_label = 'Leak F28 2025';
    v_one := v_one || jsonb_build_object('units', v_n);
    select count(*) into v_n from public.china_unit_transport where container_number = 'LEAK-F28-CONT';
    v_one := v_one || jsonb_build_object('transport', v_n);
    select count(*) into v_n from public.china_unit_state_history where unit_id = any(v_ids);
    v_one := v_one || jsonb_build_object('history', v_n);
    -- La cantidad de una venta la lee quien lee la cotización (Diego la hizo): una cantidad, no una unidad.
    select count(*) into v_n from public.china_quote_units where quote_id = v_quote;
    v_one := v_one || jsonb_build_object('quoteUnits', v_n);

    v_state := 'ok';
    begin
      perform public.create_china_units_from_quote(v_quote2, 1, v_s1);
    exception when others then v_state := sqlstate;
    end;
    v_one := v_one || jsonb_build_object('create', v_state);

    v_state := 'ok';
    begin
      perform public.set_china_quote_units(v_quote2, 2);
    exception when others then v_state := sqlstate;
    end;
    v_one := v_one || jsonb_build_object('setN', v_state);

    v_state := 'ok';
    begin
      perform public.change_china_unit_state(case v_t when 'advance' then v_ids[1] else v_ids[2] end, v_s2);
    exception when others then v_state := sqlstate;
    end;
    v_one := v_one || jsonb_build_object('move', v_state);

    v_state := 'ok';
    begin
      perform public.flow_transport_options('china');
    exception when others then v_state := sqlstate;
    end;
    v_one := v_one || jsonb_build_object('options', v_state);

    v_state := 'ok';
    begin
      update public.china_units set current_state_id = v_s1 where id = v_ids[2];
    exception when others then v_state := sqlstate;
    end;
    v_one := v_one || jsonb_build_object('directState', v_state);

    update public.china_units set notes = 'LEAK-PROBE F28 no debería' where id = v_ids[2];
    get diagnostics v_n = row_count;
    v_one := v_one || jsonb_build_object('updatedRows', v_n);

    v_state := 'ok';
    begin
      insert into public.china_unit_transport (unit_id, eta) values (v_ids[2], current_date);
    exception when others then v_state := sqlstate;
    end;
    v_one := v_one || jsonb_build_object('transportInsert', v_state);

    v_state := 'ok';
    begin
      insert into public.china_quote_units (quote_id, units_count) values (v_quote2, 5);
    exception when others then v_state := sqlstate;
    end;
    v_one := v_one || jsonb_build_object('quoteUnitsInsert', v_state);

    -- delete va al final de lo que se mide: sólo quien escribe borra (la unidad 2 no se movió).
    v_state := 'ok';
    begin
      perform public.delete_china_unit(v_ids[2]);
    exception when others then v_state := sqlstate;
    end;
    v_one := v_one || jsonb_build_object('delete', v_state);

    reset role;
    delete from public.user_roles where user_id = v_diego and role_id = v_role;
    v_res := v_res || jsonb_build_object(v_t, v_one);
  end loop;

  -- 3. SIN china.unit.read no se lee ninguna fila: quien sólo escribe (aunque la RPC acaba de crear la unidad),
  -- quien sólo mueve y quien tiene las otras claves ven 0; quien sólo lee ve las dos.
  v_bad := null;
  foreach v_t in array array['advance', 'other', 'write'] loop
    if (v_res -> v_t ->> 'units')::int <> 0 or (v_res -> v_t ->> 'transport')::int <> 0
       or (v_res -> v_t ->> 'history')::int <> 0 then
      v_bad := concat_ws(', ', v_bad, v_t || '=' || (v_res -> v_t)::text);
    end if;
  end loop;
  if v_bad is null and (v_res -> 'read' ->> 'units')::int = 2 and (v_res -> 'read' ->> 'transport')::int = 1
     and (v_res -> 'read' ->> 'history')::int >= 2 then
    raise notice 'LEAK|PASS|F28|sin china.unit.read no se lee ninguna fila de china_units, china_unit_transport ni china_unit_state_history (sólo escribir, sólo mover y las claves de los otros flujos: 0 filas); sólo leer, sí';
  else
    raise notice 'LEAK|FAIL|F28|lectura por rol: % / sólo leer: %', v_bad, v_res -> 'read';
  end if;

  -- 4. Sólo china.unit.advance mueve; la fase no se escribe directo con ninguna.
  v_bad := null;
  foreach v_t in array array['read', 'other', 'write'] loop
    if (v_res -> v_t ->> 'move') <> '42501' then
      v_bad := concat_ws(', ', v_bad, v_t || '=' || (v_res -> v_t ->> 'move'));
    end if;
  end loop;
  if v_bad is null and (v_res -> 'advance' ->> 'move') = 'ok'
     and not exists (select 1 from public.china_units where id = v_ids[2] and current_state_id <> v_s1) then
    raise notice 'LEAK|PASS|F28|sólo china.unit.advance mueve una unidad: quien lee, escribe o tiene las otras claves recibe 42501';
  else
    raise notice 'LEAK|FAIL|F28|mover por rol: % / sólo mover: %', v_bad, v_res -> 'advance' ->> 'move';
  end if;
  v_bad := null;
  foreach v_t in array array['read', 'advance', 'other', 'write'] loop
    if (v_res -> v_t ->> 'directState') <> '42501' then
      v_bad := concat_ws(', ', v_bad, v_t || '=' || (v_res -> v_t ->> 'directState'));
    end if;
  end loop;
  if v_bad is null then
    raise notice 'LEAK|PASS|F28|ningún rol escribe current_state_id directo, tampoco con china.unit.write (42501)';
  else
    raise notice 'LEAK|FAIL|F28|escritura directa de la fase: %', v_bad;
  end if;

  -- 5. Sólo china.unit.write crea, anota N, borra y abre las opciones de transporte.
  v_bad := null;
  foreach v_t in array array['read', 'advance', 'other'] loop
    if (v_res -> v_t ->> 'create') <> '42501' or (v_res -> v_t ->> 'setN') <> '42501'
       or (v_res -> v_t ->> 'delete') <> '42501' or (v_res -> v_t ->> 'options') <> '42501' then
      v_bad := concat_ws(', ', v_bad, v_t || '=' || (v_res -> v_t)::text);
    end if;
  end loop;
  if v_bad is null and (v_res -> 'write' ->> 'create') = 'ok' and (v_res -> 'write' ->> 'setN') = 'ok'
     and (v_res -> 'write' ->> 'delete') = 'ok' and (v_res -> 'write' ->> 'options') = 'ok' then
    raise notice 'LEAK|PASS|F28|sólo china.unit.write crea unidades, anota N, borra y lee las opciones de transporte de China: quien lee, mueve o tiene las otras claves recibe 42501';
  else
    raise notice 'LEAK|FAIL|F28|escribir por rol: % / sólo escribir: %', v_bad, v_res -> 'write';
  end if;

  -- 5b. Quien sólo lee no edita ninguna fila ni inserta transporte; quien sólo escribe no ve la unidad que
  -- edita (la RLS le pide verla), así que tampoco la toca.
  if (v_res -> 'read' ->> 'updatedRows')::int = 0 and (v_res -> 'read' ->> 'transportInsert') = '42501'
     and (v_res -> 'advance' ->> 'updatedRows')::int = 0 and (v_res -> 'other' ->> 'updatedRows')::int = 0
     and (v_res -> 'write' ->> 'updatedRows')::int = 0 then
    raise notice 'LEAK|PASS|F28|quien sólo lee, sólo mueve, sólo escribe o tiene las otras claves no edita ninguna fila de china_units, y quien sólo lee no inserta transporte (42501)';
  else
    raise notice 'LEAK|FAIL|F28|edición por rol: %', v_res;
  end if;

  -- 6. La cantidad de una venta no se escribe directo, con ninguna clave; la leen todos los que leen la cotización.
  v_bad := null;
  foreach v_t in array array['read', 'advance', 'other', 'write'] loop
    if (v_res -> v_t ->> 'quoteUnitsInsert') <> '42501' then
      v_bad := concat_ws(', ', v_bad, v_t || '=' || (v_res -> v_t ->> 'quoteUnitsInsert'));
    end if;
    if (v_res -> v_t ->> 'quoteUnits')::int <> 1 then
      v_bad := concat_ws(', ', v_bad, v_t || ' no leyó la cantidad de su cotización');
    end if;
  end loop;
  if v_bad is null then
    raise notice 'LEAK|PASS|F28|china_quote_units no se escribe directo con ninguna clave (42501) y quien lee la cotización lee su cantidad';
  else
    raise notice 'LEAK|FAIL|F28|china_quote_units: %', v_bad;
  end if;

  -- 8. Control positivo: el dueño mueve; y las tres claves nacieron en dueño y admin.
  perform set_config('request.jwt.claims', format('{"sub":"%s","role":"authenticated"}', v_owner), true);
  execute 'set local role authenticated';
  v_state := 'ok';
  begin
    perform public.change_china_unit_state(v_ids[1], v_s1);
  exception when others then v_state := sqlstate;
  end;
  reset role;
  -- La unidad 1 la movió «sólo mover» a v_s2; v_s2 → v_s1 no tiene transición: lo que importa es que el
  -- dueño cruzó la puerta de la clave (P0001 de la secuencia, no 42501).
  if v_state = 'P0001' then
    raise notice 'LEAK|PASS|F28|control positivo: el dueño cruza la puerta de china.unit.advance (el rechazo es el de la secuencia, P0001, no el de la clave)';
  else
    raise notice 'LEAK|FAIL|F28|control positivo roto: el dueño recibió % al mover', v_state;
  end if;

  select string_agg(k.permission_key || '=' || k.holders, '; ' order by k.permission_key) into v_bad
    from (
      select rp.permission_key,
             string_agg(r.key, ',' order by r.key) as holders
        from public.role_permissions rp join public.roles r on r.id = rp.role_id
       where rp.permission_key in ('china.unit.read', 'china.unit.write', 'china.unit.advance')
         and r.key not like 'leak\_probe\_%'
       group by rp.permission_key) k;
  if v_bad = 'china.unit.advance=admin,owner; china.unit.read=admin,owner; china.unit.write=admin,owner' then
    raise notice 'LEAK|PASS|F28|las tres claves de las unidades China están en dueño y admin y en ningún otro rol del seed (el asesor, ninguna)';
  else
    raise notice 'LEAK|FAIL|F28|quién tiene las claves de las unidades China: %', v_bad;
  end if;
end;
$$;

reset role;

-- ═══ F29 · C3: los conteos por fase, las navieras y el cliente de una venta sin lead no abren lo que sus claves no abren ═══
-- 20261004100000 (docs/flujos-por-origen.md §2.2, §2.4, §12): `china_flow_counts()` (agregados por fase),
-- `china_contact_names(uuid[])` (id y nombre de la naviera de una unidad) y el cuarto argumento de
-- `create_china_units_from_quote` (el nombre del cliente de una venta sin lead). Tres riesgos:
--   1. una función nueva que anon pueda ejecutar, o una sobrecarga que dejara la firma vieja viva;
--   2. un lector DEFINER que diera de más: los conteos son para quien configura el flujo o lee unidades (no para
--      quien sólo escribe o sólo mueve) y los nombres de empresas, sólo para quien lee unidades y sólo de las que
--      alguna unidad usa;
--   3. que el nombre tecleado abra una puerta: sin china.unit.write no se crea ni con nombre, y una unidad sin
--      lead nace sin celular.
do $$
declare
  v_owner   constant uuid := '00000000-0000-0000-0000-000000000001';
  v_diego   constant uuid := '00000000-0000-0000-0000-000000000005';
  v_bad     text;
  v_n       integer;
  v_cat     uuid;
  v_cv      uuid;
  v_lead    uuid;
  v_quote   uuid;
  v_quote2  uuid;
  v_s1      uuid;
  v_co_used uuid;
  v_co_free uuid;
  v_ids     uuid[];
  v_role    uuid;
  v_r_read  uuid;
  v_r_write uuid;
  v_r_flow  uuid;
  v_r_adv   uuid;
  v_t       text;
  v_state   text;
  v_one     jsonb;
  v_res     jsonb := '{}'::jsonb;
  v_name    text;
  v_phone   text;
  v_leadid  uuid;
begin
  reset role;

  -- 1. EXECUTE: anon no, authenticated sí; y una sola firma de create_china_units_from_quote.
  select string_agg(p.proname, ', ' order by p.proname) into v_bad
    from pg_proc p
   where p.pronamespace = 'public'::regnamespace
     and p.proname in ('china_flow_counts', 'china_contact_names', 'create_china_units_from_quote')
     and has_function_privilege('anon', p.oid, 'EXECUTE');
  if v_bad is null then
    raise notice 'LEAK|PASS|F29|anon no tiene EXECUTE sobre los conteos por fase, los nombres de naviera ni el alta de unidades';
  else
    raise notice 'LEAK|FAIL|F29|anon tiene EXECUTE sobre: %', v_bad;
  end if;

  select count(*) into v_n
    from pg_proc p
   where p.pronamespace = 'public'::regnamespace
     and p.proname in ('china_flow_counts', 'china_contact_names', 'create_china_units_from_quote')
     and has_function_privilege('authenticated', p.oid, 'EXECUTE');
  if v_n = 3 then
    raise notice 'LEAK|PASS|F29|authenticated ejecuta las tres (su clave se mide adentro)';
  else
    raise notice 'LEAK|FAIL|F29|authenticated ejecuta % de las 3 funciones', v_n;
  end if;

  select count(*) into v_n
    from pg_proc p
   where p.pronamespace = 'public'::regnamespace and p.proname = 'create_china_units_from_quote';
  if v_n = 1 then
    raise notice 'LEAK|PASS|F29|create_china_units_from_quote tiene UNA sola firma (el DROP de la de tres argumentos no dejó dos candidatas)';
  else
    raise notice 'LEAK|FAIL|F29|create_china_units_from_quote tiene % firmas', v_n;
  end if;

  -- Fixture como postgres: un cliente que NO es del dueño, una cotización con lead y una SIN lead, una fase
  -- inicial, dos empresas (una la usa una unidad, otra no) y cuatro roles aditivos con exactamente las claves.
  insert into public.catalog_categories (name, created_by, is_active)
  values ('LEAK-PROBE F29 categoría', v_owner, true) returning id into v_cat;
  insert into public.catalog_vehicles (category_id, description, brand, model, year, created_by)
  values (v_cat, 'LEAK-PROBE F29 modelo', 'Leak', 'F29', 2025, v_owner) returning id into v_cv;
  insert into public.leads (full_name, primary_phone, created_by)
  values ('LEAK-PROBE F29 cliente', '+59170008888', v_diego) returning id into v_lead;
  insert into public.quotes (created_by, import_source, kind, status, catalog_vehicle_id, lead_id, title)
  values (v_diego, 'china', 'final', 'active', v_cv, v_lead, 'LEAK-PROBE F29 con lead') returning id into v_quote;
  insert into public.quotes (created_by, import_source, kind, status, catalog_vehicle_id, title)
  values (v_diego, 'china', 'final', 'active', v_cv, 'LEAK-PROBE F29 sin lead') returning id into v_quote2;
  update public.china_unit_states set is_initial = false;
  insert into public.china_unit_states (name, sort_order, is_initial) values ('LEAK-PROBE F29 inicial', 9990, true) returning id into v_s1;
  insert into public.contact_companies (name, relation, city, address, phone, email, notes, visibility, owner_id)
  values ('LEAK-PROBE F29 naviera usada', 'company', 'x', 'x', '555-0001', 'a@leak.invalid', 'secreto', 'shared', v_owner) returning id into v_co_used;
  insert into public.contact_companies (name, relation, city, address, phone, email, notes, visibility, owner_id)
  values ('LEAK-PROBE F29 empresa libre', 'company', 'x', 'x', '555-0002', 'b@leak.invalid', 'secreto', 'shared', v_owner) returning id into v_co_free;

  insert into public.roles (key, name, is_system, sort_order)
  values ('leak_probe_f29_read', 'LEAK-PROBE F29 sólo leer', false, 997) returning id into v_r_read;
  insert into public.role_permissions (role_id, permission_key) values (v_r_read, 'china.unit.read');
  insert into public.roles (key, name, is_system, sort_order)
  values ('leak_probe_f29_write', 'LEAK-PROBE F29 sólo escribir', false, 998) returning id into v_r_write;
  insert into public.role_permissions (role_id, permission_key) values (v_r_write, 'china.unit.write');
  insert into public.roles (key, name, is_system, sort_order)
  values ('leak_probe_f29_flow', 'LEAK-PROBE F29 sólo configurar', false, 999) returning id into v_r_flow;
  insert into public.role_permissions (role_id, permission_key) values (v_r_flow, 'flows.china.write');
  insert into public.roles (key, name, is_system, sort_order)
  values ('leak_probe_f29_adv', 'LEAK-PROBE F29 sólo mover', false, 1000) returning id into v_r_adv;
  insert into public.role_permissions (role_id, permission_key) values (v_r_adv, 'china.unit.advance');

  -- El dueño crea una unidad de la venta con lead y se le carga naviera: es lo que los demás NO tienen que poder leer.
  perform set_config('request.jwt.claims', format('{"sub":"%s","role":"authenticated"}', v_owner), true);
  execute 'set local role authenticated';
  v_ids := public.create_china_units_from_quote(v_quote, 1, v_s1);
  reset role;
  insert into public.china_unit_transport (unit_id, carrier_company_id) values (v_ids[1], v_co_used);

  -- 2 y 3. Un rol aditivo a la vez sobre Diego (creó el lead y las dos cotizaciones: ve el teléfono).
  foreach v_t in array array['read', 'flow', 'advance', 'write'] loop
    v_role := case v_t when 'read' then v_r_read when 'flow' then v_r_flow
                       when 'advance' then v_r_adv else v_r_write end;
    insert into public.user_roles (user_id, role_id, is_primary) values (v_diego, v_role, false);
    perform set_config('request.jwt.claims', format('{"sub":"%s","role":"authenticated"}', v_diego), true);
    execute 'set local role authenticated';
    v_one := '{}'::jsonb;

    v_state := 'ok';
    begin
      select count(*) into v_n from public.china_flow_counts();
      v_one := v_one || jsonb_build_object('countsRows', v_n);
    exception when others then v_state := sqlstate;
    end;
    v_one := v_one || jsonb_build_object('counts', v_state);

    v_state := 'ok';
    begin
      select count(*) into v_n from public.china_contact_names(array[v_co_used, v_co_free]);
      v_one := v_one || jsonb_build_object('namesRows', v_n);
    exception when others then v_state := sqlstate;
    end;
    v_one := v_one || jsonb_build_object('names', v_state);

    -- Crear SIN lead y CON nombre: sólo con china.unit.write.
    v_state := 'ok';
    begin
      perform public.create_china_units_from_quote(v_quote2, 1, v_s1, 'Cliente tecleado F29');
    exception when others then v_state := sqlstate;
    end;
    v_one := v_one || jsonb_build_object('createNamed', v_state);

    reset role;
    delete from public.user_roles where user_id = v_diego and role_id = v_role;
    v_res := v_res || jsonb_build_object(v_t, v_one);
  end loop;

  -- 2a. Los conteos: los ve quien configura el flujo o lee unidades, con la fila de la fase; no quien sólo
  --     escribe ni quien sólo mueve.
  if (v_res -> 'read' ->> 'counts') = 'ok' and (v_res -> 'flow' ->> 'counts') = 'ok'
     and (v_res -> 'advance' ->> 'counts') = '42501' and (v_res -> 'write' ->> 'counts') = '42501'
     and (v_res -> 'read' ->> 'countsRows')::integer >= 1 and (v_res -> 'flow' ->> 'countsRows')::integer >= 1 then
    raise notice 'LEAK|PASS|F29|china_flow_counts: lo ve quien lee unidades o configura el flujo; quien sólo mueve o sólo escribe recibe 42501';
  else
    raise notice 'LEAK|FAIL|F29|china_flow_counts por clave: %', v_res;
  end if;

  -- 2b. Los nombres: sólo con china.unit.read, y sólo de la empresa que una unidad usa (no del directorio).
  if (v_res -> 'read' ->> 'names') = 'ok' and (v_res -> 'read' ->> 'namesRows')::integer = 1
     and (v_res -> 'flow' ->> 'names') = '42501' and (v_res -> 'advance' ->> 'names') = '42501'
     and (v_res -> 'write' ->> 'names') = '42501' then
    raise notice 'LEAK|PASS|F29|china_contact_names: sólo con china.unit.read, y devuelve UNA empresa de dos (la que una unidad usa, no el directorio)';
  else
    raise notice 'LEAK|FAIL|F29|china_contact_names por clave: %', v_res;
  end if;

  -- 3a. Crear con nombre: sólo con china.unit.write.
  if (v_res -> 'write' ->> 'createNamed') = 'ok'
     and (v_res -> 'read' ->> 'createNamed') = '42501' and (v_res -> 'flow' ->> 'createNamed') = '42501'
     and (v_res -> 'advance' ->> 'createNamed') = '42501' then
    raise notice 'LEAK|PASS|F29|sólo china.unit.write crea unidades, también con el nombre de una venta sin lead: quien lee, configura o mueve recibe 42501';
  else
    raise notice 'LEAK|FAIL|F29|crear con nombre por clave: %', v_res;
  end if;

  -- 3b. La unidad sin lead nace con el nombre tecleado, sin lead y sin celular.
  select client_name, client_phone, lead_id into v_name, v_phone, v_leadid
    from public.china_units where quote_id = v_quote2;
  if v_name = 'Cliente tecleado F29' and v_phone is null and v_leadid is null then
    raise notice 'LEAK|PASS|F29|la unidad de una venta sin lead nace con el nombre tecleado, sin lead y sin celular';
  else
    raise notice 'LEAK|FAIL|F29|unidad sin lead: nombre=«%» celular=«%» lead=«%»', v_name, v_phone, v_leadid;
  end if;

  -- 3c. Sin nombre y sin lead, el mismo rechazo de C2 (23514): el cuarto argumento no es una puerta nueva.
  perform set_config('request.jwt.claims', format('{"sub":"%s","role":"authenticated"}', v_owner), true);
  execute 'set local role authenticated';
  insert into public.quotes (created_by, import_source, kind, status, catalog_vehicle_id, title)
  values (v_owner, 'china', 'final', 'active', v_cv, 'LEAK-PROBE F29 sin lead ni nombre') returning id into v_quote2;
  v_state := 'ok';
  begin
    perform public.create_china_units_from_quote(v_quote2, 1, v_s1);
  exception when others then v_state := sqlstate;
  end;
  reset role;
  if v_state = '23514' then
    raise notice 'LEAK|PASS|F29|una venta sin lead y sin nombre se rechaza (23514), como en C2';
  else
    raise notice 'LEAK|FAIL|F29|sin lead ni nombre devolvió %', v_state;
  end if;
end;
$$;

-- ═══ F30 · C4: los contenedores de China no abren lo que sus claves no abren ═══
-- 20261004120000 (docs/flujos-por-origen.md §2.3, §12): `china_container_groups` (la hoja) y
-- `set_china_container_transport` (editar el transporte de un contenedor por lote). Cuatro riesgos:
--   1. una función nueva que anon pueda ejecutar;
--   2. la hoja leída sin china.unit.read (tampoco con sólo escribir o sólo mover);
--   3. EDITAR a ciegas: set_china_container_transport es DEFINER y edita por NÚMERO de contenedor, así que con
--      sólo china.unit.write (sin ver las unidades) se tocarían unidades que no se pueden ver: pide las dos claves;
--   4. que la edición pise lo que no es suyo: una unidad entregada con el mismo número (un contenedor que se
--      reusó) no se toca, y una clave vieja (PT409) no escribe nada.
do $$
declare
  v_owner   constant uuid := '00000000-0000-0000-0000-000000000001';
  v_diego   constant uuid := '00000000-0000-0000-0000-000000000005';
  v_bad     text;
  v_n       integer;
  v_s_init  uuid;
  v_s_final uuid;
  v_u1      uuid;
  v_u2      uuid;
  v_u_final uuid;
  v_old     timestamptz := now() - interval '1 hour';
  v_tok     timestamptz;
  v_r_read  uuid;
  v_r_write uuid;
  v_r_adv   uuid;
  v_t       text;
  v_state   text;
  v_one     jsonb;
  v_res     jsonb := '{}'::jsonb;
  v_mark    bigint;
  v_cols    text[];
begin
  reset role;

  -- 1. EXECUTE: anon no, authenticated sí; y una sola firma de cada una.
  select string_agg(p.proname, ', ' order by p.proname) into v_bad
    from pg_proc p
   where p.pronamespace = 'public'::regnamespace
     and p.proname in ('china_container_groups', 'set_china_container_transport')
     and has_function_privilege('anon', p.oid, 'EXECUTE');
  if v_bad is null then
    raise notice 'LEAK|PASS|F30|anon no tiene EXECUTE sobre la hoja de contenedores ni sobre editar su transporte';
  else
    raise notice 'LEAK|FAIL|F30|anon tiene EXECUTE sobre: %', v_bad;
  end if;

  select count(*) into v_n
    from pg_proc p
   where p.pronamespace = 'public'::regnamespace
     and p.proname in ('china_container_groups', 'set_china_container_transport')
     and has_function_privilege('authenticated', p.oid, 'EXECUTE');
  if v_n = 2 then
    raise notice 'LEAK|PASS|F30|authenticated ejecuta las dos (su clave se mide adentro)';
  else
    raise notice 'LEAK|FAIL|F30|authenticated ejecuta % de las 2 funciones', v_n;
  end if;

  select count(*) into v_n
    from pg_proc p
   where p.pronamespace = 'public'::regnamespace
     and p.proname in ('china_container_groups', 'set_china_container_transport');
  if v_n = 2 then
    raise notice 'LEAK|PASS|F30|cada una tiene UNA sola firma';
  else
    raise notice 'LEAK|FAIL|F30|hay % firmas para 2 funciones', v_n;
  end if;

  -- La hoja no devuelve nada de la unidad más que fechas y conteos: ni cliente, ni VIN, ni cotización.
  select p.proargnames into v_cols
    from pg_proc p
   where p.pronamespace = 'public'::regnamespace and p.proname = 'china_container_groups';
  if not exists (select 1 from unnest(v_cols) c where c ~* 'client|lead|vin|quote|model|phone') then
    raise notice 'LEAK|PASS|F30|china_container_groups no devuelve cliente, VIN, cotización ni modelo';
  else
    raise notice 'LEAK|FAIL|F30|china_container_groups devuelve columnas de la unidad: %', v_cols;
  end if;

  -- Fixture como postgres: dos fases (una final) y tres unidades con el MISMO número de contenedor, dos en curso
  -- y una entregada; tres roles aditivos con exactamente una clave.
  update public.china_unit_states set is_initial = false;
  insert into public.china_unit_states (name, sort_order, is_initial) values ('LEAK-PROBE F30 inicial', 9991, true) returning id into v_s_init;
  insert into public.china_unit_states (name, sort_order, is_final) values ('LEAK-PROBE F30 entregada', 9992, true) returning id into v_s_final;
  insert into public.china_units (model_label, client_name, current_state_id)
  values ('LEAK-PROBE F30 u1', 'LEAK-PROBE F30 cliente', v_s_init) returning id into v_u1;
  insert into public.china_units (model_label, client_name, current_state_id)
  values ('LEAK-PROBE F30 u2', 'LEAK-PROBE F30 cliente', v_s_init) returning id into v_u2;
  insert into public.china_units (model_label, client_name, current_state_id)
  values ('LEAK-PROBE F30 u3', 'LEAK-PROBE F30 cliente', v_s_final) returning id into v_u_final;
  insert into public.china_unit_transport (unit_id, container_number, booking_reference, updated_at) values
    (v_u1, 'LEAKF30-100', 'BK-VIEJO', v_old),
    (v_u2, ' leakf30-100', 'BK-VIEJO', v_old),
    (v_u_final, 'LEAKF30-100', 'BK-ENTREGADA', v_old);

  insert into public.roles (key, name, is_system, sort_order)
  values ('leak_probe_f30_read', 'LEAK-PROBE F30 sólo leer', false, 1001) returning id into v_r_read;
  insert into public.role_permissions (role_id, permission_key) values (v_r_read, 'china.unit.read');
  insert into public.roles (key, name, is_system, sort_order)
  values ('leak_probe_f30_write', 'LEAK-PROBE F30 sólo escribir', false, 1002) returning id into v_r_write;
  insert into public.role_permissions (role_id, permission_key) values (v_r_write, 'china.unit.write');
  insert into public.roles (key, name, is_system, sort_order)
  values ('leak_probe_f30_adv', 'LEAK-PROBE F30 sólo mover', false, 1003) returning id into v_r_adv;
  insert into public.role_permissions (role_id, permission_key) values (v_r_adv, 'china.unit.advance');

  -- La clave de la edición, tal como la lee la pantalla (el dueño ve todo).
  perform set_config('request.jwt.claims', format('{"sub":"%s","role":"authenticated"}', v_owner), true);
  execute 'set local role authenticated';
  select g.last_updated_at into v_tok
    from public.china_container_groups(array[v_s_init], '%LEAKF30%', 25, 0) g limit 1;
  reset role;

  -- 2 y 3. Una clave (o dos) a la vez sobre Diego, sin las de China por rol de base (es asesor).
  foreach v_t in array array['read', 'write', 'advance', 'read+write'] loop
    if v_t in ('read', 'read+write') then
      insert into public.user_roles (user_id, role_id, is_primary) values (v_diego, v_r_read, false);
    end if;
    if v_t in ('write', 'read+write') then
      insert into public.user_roles (user_id, role_id, is_primary) values (v_diego, v_r_write, false);
    end if;
    if v_t = 'advance' then
      insert into public.user_roles (user_id, role_id, is_primary) values (v_diego, v_r_adv, false);
    end if;
    perform set_config('request.jwt.claims', format('{"sub":"%s","role":"authenticated"}', v_diego), true);
    execute 'set local role authenticated';
    v_one := '{}'::jsonb;

    v_state := 'ok';
    begin
      select count(*) into v_n from public.china_container_groups(array[v_s_init], '%LEAKF30%', 25, 0);
      v_one := v_one || jsonb_build_object('groupsRows', v_n);
    exception when others then v_state := sqlstate;
    end;
    v_one := v_one || jsonb_build_object('groups', v_state);

    -- Editar con la clave BUENA y sin escribir nada (booking idéntico al que ya hay en u1 y u2 no: se prueba el
    -- permiso con un valor que SÍ cambia y se deshace con RB000 para que el siguiente rol parta de lo mismo).
    v_state := 'ok';
    begin
      perform public.set_china_container_transport('LEAKF30-100', '{"booking_reference":"BK-PROBE-ROL"}'::jsonb, v_tok);
      raise exception 'sonda rollback' using errcode = 'RB000';
    exception
      when sqlstate 'RB000' then null;
      when others then v_state := sqlstate;
    end;
    v_one := v_one || jsonb_build_object('set', v_state);

    reset role;
    delete from public.user_roles where user_id = v_diego and role_id in (v_r_read, v_r_write, v_r_adv);
    v_res := v_res || jsonb_build_object(v_t, v_one);
  end loop;

  -- 2a. La hoja: sólo con china.unit.read.
  if (v_res -> 'read' ->> 'groups') = 'ok' and (v_res -> 'read+write' ->> 'groups') = 'ok'
     and (v_res -> 'write' ->> 'groups') = '42501' and (v_res -> 'advance' ->> 'groups') = '42501'
     and (v_res -> 'read' ->> 'groupsRows')::integer = 1 then
    raise notice 'LEAK|PASS|F30|china_container_groups: sólo con china.unit.read; quien sólo escribe o sólo mueve recibe 42501';
  else
    raise notice 'LEAK|FAIL|F30|china_container_groups por clave: %', v_res;
  end if;

  -- 3. Editar: hacen falta LAS DOS claves. Con sólo escribir (sin ver las unidades) no se edita a ciegas.
  if (v_res -> 'read+write' ->> 'set') = 'ok'
     and (v_res -> 'write' ->> 'set') = '42501'
     and (v_res -> 'read' ->> 'set') = '42501'
     and (v_res -> 'advance' ->> 'set') = '42501' then
    raise notice 'LEAK|PASS|F30|set_china_container_transport: pide china.unit.write Y china.unit.read; con una sola (o sólo mover) recibe 42501';
  else
    raise notice 'LEAK|FAIL|F30|set_china_container_transport por clave: %', v_res;
  end if;

  -- 4a. Una clave vieja da PT409 y no escribe nada (el dueño, con la clave de hace un minuto).
  perform set_config('request.jwt.claims', format('{"sub":"%s","role":"authenticated"}', v_owner), true);
  execute 'set local role authenticated';
  v_state := 'ok';
  begin
    perform public.set_china_container_transport('LEAKF30-100', '{"booking_reference":"BK-NO-DEBE-ESCRIBIRSE"}'::jsonb, v_tok - interval '1 minute');
  exception when others then v_state := sqlstate;
  end;
  reset role;
  select count(*) into v_n from public.china_unit_transport where booking_reference = 'BK-NO-DEBE-ESCRIBIRSE';
  if v_state = 'PT409' and v_n = 0 then
    raise notice 'LEAK|PASS|F30|una clave vieja da PT409 y no escribe nada';
  else
    raise notice 'LEAK|FAIL|F30|clave vieja: sqlstate=% filas escritas=%', v_state, v_n;
  end if;

  -- 4b. La edición buena escribe las dos unidades en curso, audita una fila por unidad y NO toca la entregada
  --     que tiene el mismo número (un contenedor que se reusó).
  v_mark := coalesce((select max(id) from public.audit_logs), 0);
  perform set_config('request.jwt.claims', format('{"sub":"%s","role":"authenticated"}', v_owner), true);
  execute 'set local role authenticated';
  v_state := 'ok';
  begin
    select public.set_china_container_transport('  LEAKF30-100 ', '{"booking_reference":"BK-NUEVO-F30"}'::jsonb, v_tok) into v_n;
  exception when others then v_state := sqlstate; v_n := -1;
  end;
  reset role;
  if v_state = 'ok' and v_n = 2
     and (select count(*) from public.china_unit_transport where booking_reference = 'BK-NUEVO-F30') = 2
     and (select booking_reference from public.china_unit_transport where unit_id = v_u_final) = 'BK-ENTREGADA'
     and (select count(*) from public.audit_logs where id > v_mark and action::text = 'china_container_transport_updated') = 2 then
    raise notice 'LEAK|PASS|F30|editar un contenedor escribe las unidades en curso, audita una fila por unidad y no toca una entregada con el mismo número';
  else
    raise notice 'LEAK|FAIL|F30|edición: sqlstate=% escritas=%', v_state, v_n;
  end if;
end;
$$;

-- ═══ F31 · C5: los documentos de una unidad China no abren lo que sus claves no abren, y el prefijo china/ es de China ═══
-- 20261004130000 (docs/flujos-por-origen.md §2.6, §6.3, §12): `china_unit_documents`, `china_document_types`, sus RPC y las
-- tres políticas de `storage.objects` por prefijo, más las de logística ACOTADAS (están en producción). Cinco riesgos:
--   1. una función o tabla nueva que anon pueda ejecutar o leer;
--   2. un documento leído sin china.unit.read, o revisado (aprobado) por quien no lo ve;
--   3. el prefijo china/ de Storage escrito con la clave de logística, o lo de USA escrito con la de China;
--   4. el catálogo de tipos de documento escrito con la clave de subir documentos (o al revés);
--   5. el borrado suave de un documento sin china.document.write.
-- Cada rol aditivo tiene exactamente UNA clave (o dos), y se mide con la misma tabla de operaciones.
do $$
declare
  v_owner   constant uuid := '00000000-0000-0000-0000-000000000001';
  v_diego   constant uuid := '00000000-0000-0000-0000-000000000005';
  v_usa     constant text := 'a0eebc99-9c0b-4ef8-bb6d-6bb9bd380a99/1700000000000-leakf31.pdf';
  v_bad     text;
  v_n       integer;
  v_s       uuid;
  v_u       uuid;
  v_dt      uuid;
  v_doc     uuid;
  v_o_china uuid;
  v_o_usa   uuid;
  v_r_read  uuid;
  v_r_docs  uuid;
  v_r_dr    uuid;
  v_r_log   uuid;
  v_r_cat   uuid;
  v_t       text;
  v_state   text;
  v_one     jsonb;
  v_res     jsonb := '{}'::jsonb;
  v_china   text;
  v_expect  jsonb;
begin
  reset role;

  -- 1. anon: ninguna función nueva ni ningún privilegio sobre las dos tablas; authenticated ejecuta las RPC (se
  --    miden adentro) y no el trigger que sella quién subió.
  select string_agg(p.proname, ', ' order by p.proname) into v_bad
    from pg_proc p
   where p.pronamespace = 'public'::regnamespace
     and p.proname in ('create_china_document_type', 'update_china_document_type', 'set_china_document_type_active',
                       'swap_china_document_type_sort_order', 'get_china_document_type_reference_counts',
                       'delete_china_document_type', 'delete_china_unit_document', 'stamp_china_unit_document')
     and has_function_privilege('anon', p.oid, 'EXECUTE');
  if v_bad is null
     and not has_table_privilege('anon', 'public.china_unit_documents', 'select')
     and not has_any_column_privilege('anon', 'public.china_unit_documents', 'select')
     and not has_any_column_privilege('anon', 'public.china_unit_documents', 'insert')
     and not has_any_column_privilege('anon', 'public.china_unit_documents', 'update')
     and not has_table_privilege('anon', 'public.china_unit_documents', 'delete')
     and not has_table_privilege('anon', 'public.china_document_types', 'select')
     and not has_any_column_privilege('anon', 'public.china_document_types', 'insert')
     and not has_any_column_privilege('anon', 'public.china_document_types', 'update')
     and not has_table_privilege('anon', 'public.china_document_types', 'delete') then
    raise notice 'LEAK|PASS|F31|anon no ejecuta ninguna función de los documentos de China ni lee ni escribe sus dos tablas';
  else
    raise notice 'LEAK|FAIL|F31|anon: funciones=% (o toca una de las tablas)', v_bad;
  end if;

  select string_agg(p.proname, ', ' order by p.proname) into v_bad
    from pg_proc p
   where p.pronamespace = 'public'::regnamespace
     and ((p.proname in ('create_china_document_type', 'update_china_document_type', 'set_china_document_type_active',
                         'swap_china_document_type_sort_order', 'get_china_document_type_reference_counts',
                         'delete_china_document_type', 'delete_china_unit_document')
           and not has_function_privilege('authenticated', p.oid, 'EXECUTE'))
          or (p.proname = 'stamp_china_unit_document' and has_function_privilege('authenticated', p.oid, 'EXECUTE')));
  if v_bad is null then
    raise notice 'LEAK|PASS|F31|authenticated ejecuta las siete RPC (gatean adentro) y no el trigger que sella quién subió';
  else
    raise notice 'LEAK|FAIL|F31|authenticated: ejecuta de menos o de más:%', v_bad;
  end if;

  -- Fixture como postgres: una fase, una unidad, un tipo, un documento vivo y dos objetos de storage (uno en china/ y
  -- uno con la forma de USA); cinco roles aditivos con exactamente las claves de su nombre.
  insert into public.china_unit_states (name, sort_order) values ('LEAK-PROBE F31 fase', 9993) returning id into v_s;
  insert into public.china_units (model_label, client_name, current_state_id)
  values ('LEAK-PROBE F31 u', 'LEAK-PROBE F31 cliente', v_s) returning id into v_u;
  insert into public.china_document_types (name) values ('LEAK-PROBE F31 tipo') returning id into v_dt;
  v_china := format('china/%s/leakf31.pdf', v_u);
  insert into public.china_unit_documents (unit_id, document_type_id, status, storage_path, filename, mime_type)
  values (v_u, v_dt, 'uploaded', v_china, 'leakf31.pdf', 'application/pdf') returning id into v_doc;
  insert into storage.objects (bucket_id, name, owner_id) values ('vehicle-files', v_china, 'leak-f31') returning id into v_o_china;
  insert into storage.objects (bucket_id, name, owner_id) values ('vehicle-files', v_usa, 'leak-f31') returning id into v_o_usa;

  insert into public.roles (key, name, is_system, sort_order)
  values ('leak_probe_f31_read', 'LEAK-PROBE F31 sólo leer', false, 1011) returning id into v_r_read;
  insert into public.role_permissions (role_id, permission_key) values (v_r_read, 'china.unit.read');
  insert into public.roles (key, name, is_system, sort_order)
  values ('leak_probe_f31_docs', 'LEAK-PROBE F31 sólo subir', false, 1012) returning id into v_r_docs;
  insert into public.role_permissions (role_id, permission_key) values (v_r_docs, 'china.document.write');
  insert into public.roles (key, name, is_system, sort_order)
  values ('leak_probe_f31_dr', 'LEAK-PROBE F31 leer y subir', false, 1013) returning id into v_r_dr;
  insert into public.role_permissions (role_id, permission_key) values (v_r_dr, 'china.unit.read'), (v_r_dr, 'china.document.write');
  insert into public.roles (key, name, is_system, sort_order)
  values ('leak_probe_f31_log', 'LEAK-PROBE F31 sólo logística', false, 1014) returning id into v_r_log;
  insert into public.role_permissions (role_id, permission_key) values (v_r_log, 'logistics.document.write');
  insert into public.roles (key, name, is_system, sort_order)
  values ('leak_probe_f31_cat', 'LEAK-PROBE F31 sólo catálogo', false, 1015) returning id into v_r_cat;
  insert into public.role_permissions (role_id, permission_key) values (v_r_cat, 'china.catalog.write');

  -- 2 a 5. Un rol a la vez sobre Diego (un asesor, sin ninguna clave de China por rol de base).
  foreach v_t in array array['read', 'docs', 'docread', 'log', 'cat'] loop
    insert into public.user_roles (user_id, role_id, is_primary) values (v_diego,
      case v_t when 'read' then v_r_read when 'docs' then v_r_docs when 'docread' then v_r_dr
               when 'log' then v_r_log else v_r_cat end, false);
    perform set_config('request.jwt.claims', format('{"sub":"%s","role":"authenticated"}', v_diego), true);
    perform set_config('storage.allow_delete_query', 'true', true);
    execute 'set local role authenticated';
    v_one := '{}'::jsonb;

    select count(*) into v_n from public.china_unit_documents where unit_id = v_u;
    v_one := v_one || jsonb_build_object('leer', v_n);
    select count(*) into v_n from public.china_document_types where name like 'LEAK-PROBE F31%';
    v_one := v_one || jsonb_build_object('leerTipos', v_n);

    v_state := 'ok';
    begin
      insert into public.china_unit_documents (unit_id, document_type_id, status, storage_path)
      values (v_u, v_dt, 'uploaded', format('china/%s/nuevo.pdf', v_u));
      raise exception 'sonda rollback' using errcode = 'RB000';
    exception when sqlstate 'RB000' then null; when others then v_state := sqlstate;
    end;
    v_one := v_one || jsonb_build_object('subirFila', v_state);

    begin
      update public.china_unit_documents set status = 'approved' where id = v_doc;
      get diagnostics v_n = row_count;
      raise exception 'sonda rollback' using errcode = 'RB000';
    exception when sqlstate 'RB000' then null; when others then v_n := -1;
    end;
    v_one := v_one || jsonb_build_object('aprobarFilas', v_n);

    v_state := 'ok';
    begin
      perform public.delete_china_unit_document(v_doc);
      raise exception 'sonda rollback' using errcode = 'RB000';
    exception when sqlstate 'RB000' then null; when others then v_state := sqlstate;
    end;
    v_one := v_one || jsonb_build_object('borrarSuave', v_state);

    v_state := 'ok';
    begin
      insert into storage.objects (bucket_id, name, owner_id) values ('vehicle-files', format('china/%s/otro.pdf', v_u), 'leak-f31');
      raise exception 'sonda rollback' using errcode = 'RB000';
    exception when sqlstate 'RB000' then null; when others then v_state := sqlstate;
    end;
    v_one := v_one || jsonb_build_object('storageSubirChina', v_state);

    begin
      delete from storage.objects where id = v_o_china;
      get diagnostics v_n = row_count;
      raise exception 'sonda rollback' using errcode = 'RB000';
    exception when sqlstate 'RB000' then null; when others then v_n := -1;
    end;
    v_one := v_one || jsonb_build_object('storageBorrarChina', v_n);

    v_state := 'ok';
    begin
      insert into storage.objects (bucket_id, name, owner_id)
      values ('vehicle-files', 'a0eebc99-9c0b-4ef8-bb6d-6bb9bd380a99/1700000000001-otro.pdf', 'leak-f31');
      raise exception 'sonda rollback' using errcode = 'RB000';
    exception when sqlstate 'RB000' then null; when others then v_state := sqlstate;
    end;
    v_one := v_one || jsonb_build_object('storageSubirUsa', v_state);

    begin
      delete from storage.objects where id = v_o_usa;
      get diagnostics v_n = row_count;
      raise exception 'sonda rollback' using errcode = 'RB000';
    exception when sqlstate 'RB000' then null; when others then v_n := -1;
    end;
    v_one := v_one || jsonb_build_object('storageBorrarUsa', v_n);

    v_state := 'ok';
    begin
      perform public.create_china_document_type('LEAK-PROBE F31 nuevo');
      raise exception 'sonda rollback' using errcode = 'RB000';
    exception when sqlstate 'RB000' then null; when others then v_state := sqlstate;
    end;
    v_one := v_one || jsonb_build_object('catalogoCrear', v_state);

    v_state := 'ok';
    begin
      perform * from public.get_china_document_type_reference_counts();
    exception when others then v_state := sqlstate;
    end;
    v_one := v_one || jsonb_build_object('catalogoConteos', v_state);

    reset role;
    delete from public.user_roles where user_id = v_diego;
    v_res := v_res || jsonb_build_object(v_t, v_one);
  end loop;

  -- 2. Leer y revisar: sólo con china.unit.read se ve el documento; quien sólo sube no lo ve y por eso no lo aprueba
  --    (el UPDATE necesita ver la fila); quien sólo lee no sube ni borra.
  if (v_res -> 'read' ->> 'leer')::int = 1 and (v_res -> 'docread' ->> 'leer')::int = 1
     and (v_res -> 'docs' ->> 'leer')::int = 0 and (v_res -> 'log' ->> 'leer')::int = 0 and (v_res -> 'cat' ->> 'leer')::int = 0
     and (v_res -> 'read' ->> 'subirFila') = '42501'
     and (v_res -> 'read' ->> 'aprobarFilas')::int = 0 and (v_res -> 'docs' ->> 'aprobarFilas')::int = 0
     and (v_res -> 'docread' ->> 'subirFila') = 'ok' and (v_res -> 'docread' ->> 'aprobarFilas')::int = 1 then
    raise notice 'LEAK|PASS|F31|un documento se lee sólo con china.unit.read; quien sólo lee no sube, y quien sólo sube no lo ve ni lo aprueba (0 filas)';
  else
    raise notice 'LEAK|FAIL|F31|leer/revisar por clave: %', v_res;
  end if;

  -- 5. El borrado suave: sólo con china.document.write.
  if (v_res -> 'docs' ->> 'borrarSuave') = 'ok' and (v_res -> 'docread' ->> 'borrarSuave') = 'ok'
     and (v_res -> 'read' ->> 'borrarSuave') = '42501' and (v_res -> 'log' ->> 'borrarSuave') = '42501'
     and (v_res -> 'cat' ->> 'borrarSuave') = '42501' then
    raise notice 'LEAK|PASS|F31|delete_china_unit_document: sólo con china.document.write; leer, logística o el catálogo reciben 42501';
  else
    raise notice 'LEAK|FAIL|F31|borrado suave por clave: %', v_res;
  end if;

  -- 3. Storage: china/ es de china.document.write y nada más; lo de USA, de logistics.document.write y nada más.
  if (v_res -> 'docs' ->> 'storageSubirChina') = 'ok' and (v_res -> 'docs' ->> 'storageBorrarChina')::int = 1
     and (v_res -> 'docread' ->> 'storageSubirChina') = 'ok' and (v_res -> 'docread' ->> 'storageBorrarChina')::int = 1
     and (v_res -> 'log' ->> 'storageSubirChina') = '42501' and (v_res -> 'log' ->> 'storageBorrarChina')::int = 0
     and (v_res -> 'read' ->> 'storageSubirChina') = '42501' and (v_res -> 'read' ->> 'storageBorrarChina')::int = 0
     and (v_res -> 'cat' ->> 'storageSubirChina') = '42501' and (v_res -> 'cat' ->> 'storageBorrarChina')::int = 0 then
    raise notice 'LEAK|PASS|F31|china/ en storage: se sube y se borra con china.document.write; con sólo logística, sólo leer o sólo el catálogo, 42501 y 0 filas';
  else
    raise notice 'LEAK|FAIL|F31|china/ por clave: %', v_res;
  end if;

  if (v_res -> 'log' ->> 'storageSubirUsa') = 'ok' and (v_res -> 'log' ->> 'storageBorrarUsa')::int = 1
     and (v_res -> 'docs' ->> 'storageSubirUsa') = '42501' and (v_res -> 'docs' ->> 'storageBorrarUsa')::int = 0
     and (v_res -> 'docread' ->> 'storageSubirUsa') = '42501' and (v_res -> 'docread' ->> 'storageBorrarUsa')::int = 0
     and (v_res -> 'read' ->> 'storageSubirUsa') = '42501' and (v_res -> 'cat' ->> 'storageSubirUsa') = '42501' then
    raise notice 'LEAK|PASS|F31|control positivo y su espejo: logística sigue subiendo y borrando un documento de USA, y con china.document.write no se toca nada de USA (42501, 0 filas)';
  else
    raise notice 'LEAK|FAIL|F31|USA en storage por clave: %', v_res;
  end if;

  -- 4. El catálogo: sólo con china.catalog.write se crea y se leen las referencias; subir documentos no lo abre; y sin
  --    china.unit.read no se lee ni el catálogo (aunque se lo pueda escribir por la RPC).
  if (v_res -> 'cat' ->> 'catalogoCrear') = 'ok' and (v_res -> 'cat' ->> 'catalogoConteos') = 'ok'
     and (v_res -> 'docs' ->> 'catalogoCrear') = '42501' and (v_res -> 'docread' ->> 'catalogoCrear') = '42501'
     and (v_res -> 'read' ->> 'catalogoCrear') = '42501' and (v_res -> 'log' ->> 'catalogoCrear') = '42501'
     and (v_res -> 'docs' ->> 'catalogoConteos') = '42501' and (v_res -> 'read' ->> 'catalogoConteos') = '42501'
     and (v_res -> 'read' ->> 'leerTipos')::int = 1 and (v_res -> 'docread' ->> 'leerTipos')::int = 1
     and (v_res -> 'docs' ->> 'leerTipos')::int = 0 and (v_res -> 'cat' ->> 'leerTipos')::int = 0 then
    raise notice 'LEAK|PASS|F31|el catálogo de tipos: sólo china.catalog.write lo escribe y ve sus referencias; subir documentos o leer no lo abren, y los tipos se leen sólo con china.unit.read';
  else
    raise notice 'LEAK|FAIL|F31|catálogo por clave: %', v_res;
  end if;

  -- El dueño (todas las claves) con la misma tabla: control positivo de punta a punta.
  perform set_config('request.jwt.claims', format('{"sub":"%s","role":"authenticated"}', v_owner), true);
  execute 'set local role authenticated';
  v_state := 'ok';
  begin
    insert into storage.objects (bucket_id, name, owner_id) values ('vehicle-files', format('china/%s/dueno.pdf', v_u), 'leak-f31');
    insert into public.china_unit_documents (unit_id, document_type_id, status, storage_path)
    values (v_u, v_dt, 'uploaded', format('china/%s/dueno.pdf', v_u));
    perform public.create_china_document_type('LEAK-PROBE F31 del dueño');
    raise exception 'sonda rollback' using errcode = 'RB000';
  exception when sqlstate 'RB000' then null; when others then v_state := sqlstate;
  end;
  reset role;
  if v_state = 'ok' then
    raise notice 'LEAK|PASS|F31|control positivo: el dueño sube el objeto a china/, registra el documento y crea un tipo (todo en una pasada)';
  else
    raise notice 'LEAK|FAIL|F31|control positivo roto: %', v_state;
  end if;
end;
$$;

-- ═══ F32 · C6: quien sólo tiene parts.project.read lee la unidad que un proyecto vincula y NINGUNA otra ═══
-- 20261004140000 (docs/flujos-por-origen.md §3.1, §3.6, §12). Tres políticas ADITIVAS le abren a quien tiene
-- parts.project.read la unidad China, su transporte y su historial SI un proyecto la vincula. Cinco riesgos:
--   1. una función nueva (o rehecha) que anon pueda ejecutar, o la cuenta SIN gate que authenticated pueda llamar;
--   2. que esas políticas abran más que la unidad vinculada: otra unidad, todas con sólo tener la clave, una
--      con un proyecto pero SIN la clave, o que escriban;
--   3. VINCULAR A CIEGAS: sin el guardia, quien escribe proyectos (y no ve China) vincularía un uuid cualquiera y
--      la política le abriría esa unidad —cliente y teléfono incluidos—;
--   4. que la hoja de contenedores de China cuente repuestos a quien no los lee (un 0 sería un dato falso), o que
--      china_unit_waits devuelva números a quien no lee unidades;
--   5. que una unidad con proyecto se borre.
do $$
declare
  v_owner   constant uuid := '00000000-0000-0000-0000-000000000001';
  v_diego   constant uuid := '00000000-0000-0000-0000-000000000005';
  v_bad     text;
  v_n       bigint;
  v_s       uuid;
  v_ps      uuid;
  v_u1      uuid;
  v_u2      uuid;
  v_u3      uuid;
  v_p1      uuid;
  v_r_read  uuid;
  v_r_wr    uuid;
  v_r_both  uuid;
  v_r_china uuid;
  v_state   text;
  v_seen    text;
  v_cnt     bigint;
  v_part    bigint;
  v_hist    bigint;
  v_pc      integer;
begin
  reset role;

  -- 1. EXECUTE: anon no ejecuta ninguna; authenticated no ejecuta la cuenta sin gate ni los disparadores.
  select string_agg(p.proname, ', ' order by p.proname) into v_bad
    from pg_proc p
   where p.pronamespace = 'public'::regnamespace
     and p.proname in ('_china_unit_reached_state', '_project_china_wait', '_china_unit_parts_wait_facts',
                       'part_projects_vehicle_status', 'part_project_waits', 'china_container_groups',
                       'enforce_part_project_china_unit', 'update_china_unit_state', 'add_part_state_wait',
                       'change_part_item_state', 'delete_china_unit', 'delete_china_unit_state',
                       'enforce_part_item_transport_follows', 'parts_contact_names')
     and has_function_privilege('anon', p.oid, 'EXECUTE');
  if v_bad is null then
    raise notice 'LEAK|PASS|F32|anon no tiene EXECUTE sobre ninguna función que C6 crea o rehace';
  else
    raise notice 'LEAK|FAIL|F32|anon tiene EXECUTE sobre: %', v_bad;
  end if;

  select string_agg(p.proname, ', ' order by p.proname) into v_bad
    from pg_proc p
   where p.pronamespace = 'public'::regnamespace
     and p.proname in ('_china_unit_parts_wait_facts', 'enforce_part_project_china_unit', 'enforce_part_item_transport_follows')
     and has_function_privilege('authenticated', p.oid, 'EXECUTE');
  if v_bad is null then
    raise notice 'LEAK|PASS|F32|authenticated no ejecuta la cuenta de repuestos sin gate ni los disparadores';
  else
    raise notice 'LEAK|FAIL|F32|authenticated ejecuta: %', v_bad;
  end if;

  select count(*) into v_n
    from pg_proc p
   where p.pronamespace = 'public'::regnamespace
     and p.proname in ('part_projects_vehicle_status', 'china_container_groups', 'part_project_waits', 'add_part_state_wait');
  if v_n = 4 then
    raise notice 'LEAK|PASS|F32|cada función que cambió de columnas o de forma tiene UNA sola firma';
  else
    raise notice 'LEAK|FAIL|F32|hay % firmas para 4 funciones', v_n;
  end if;

  select count(*) into v_n
    from (values ('china_units'), ('china_unit_transport'), ('china_unit_state_history'), ('part_item_transport')) t(tbl)
   where has_table_privilege('anon', format('public.%I', t.tbl), 'SELECT');
  if v_n = 0 then
    raise notice 'LEAK|PASS|F32|anon no lee la unidad, su transporte, su historial ni el transporte efectivo de un repuesto';
  else
    raise notice 'LEAK|FAIL|F32|anon lee % de las 4 tablas', v_n;
  end if;

  -- Fixture como postgres: una fase de China, tres unidades con transporte e historial, una fase de Repuestos y
  -- cuatro roles ADITIVOS con exactamente las claves del caso.
  insert into public.china_unit_states (name, sort_order, is_initial) values ('LEAK-PROBE F32 inicial', 9993, true) returning id into v_s;
  insert into public.china_units (model_label, vin, client_name, client_phone, current_state_id)
  values ('LEAK-PROBE F32 u1', 'VINF32U1', 'LEAK-PROBE F32 cliente', '+59170009991', v_s) returning id into v_u1;
  insert into public.china_units (model_label, vin, client_name, client_phone, current_state_id)
  values ('LEAK-PROBE F32 u2', 'VINF32U2', 'LEAK-PROBE F32 cliente', '+59170009992', v_s) returning id into v_u2;
  insert into public.china_units (model_label, vin, client_name, client_phone, current_state_id)
  values ('LEAK-PROBE F32 u3', 'VINF32U3', 'LEAK-PROBE F32 cliente', '+59170009993', v_s) returning id into v_u3;
  insert into public.china_unit_transport (unit_id, container_number, booking_reference) values
    (v_u1, 'LEAKF32-1', 'BK-F32-1'), (v_u2, 'LEAKF32-2', 'BK-F32-2'), (v_u3, 'LEAKF32-3', 'BK-F32-3');
  insert into public.china_unit_state_history (unit_id, to_state_id) values (v_u1, v_s), (v_u2, v_s), (v_u3, v_s);
  insert into public.part_states (name, sort_order, is_initial) values ('LEAK-PROBE F32 P', 9994, true) returning id into v_ps;

  insert into public.roles (key, name, is_system, sort_order)
  values ('leak_probe_f32_read', 'LEAK-PROBE F32 sólo leer repuestos', false, 1010) returning id into v_r_read;
  insert into public.role_permissions (role_id, permission_key) values (v_r_read, 'parts.project.read');
  insert into public.roles (key, name, is_system, sort_order)
  values ('leak_probe_f32_wr', 'LEAK-PROBE F32 leer y escribir repuestos', false, 1011) returning id into v_r_wr;
  insert into public.role_permissions (role_id, permission_key) values (v_r_wr, 'parts.project.read'), (v_r_wr, 'parts.project.write');
  insert into public.roles (key, name, is_system, sort_order)
  values ('leak_probe_f32_both', 'LEAK-PROBE F32 repuestos y China', false, 1012) returning id into v_r_both;
  insert into public.role_permissions (role_id, permission_key)
  values (v_r_both, 'parts.project.read'), (v_r_both, 'parts.project.write'), (v_r_both, 'china.unit.read');
  insert into public.roles (key, name, is_system, sort_order)
  values ('leak_probe_f32_china', 'LEAK-PROBE F32 sólo China', false, 1013) returning id into v_r_china;
  insert into public.role_permissions (role_id, permission_key) values (v_r_china, 'china.unit.read');

  -- 2a. SIN proyecto que la vincule, quien sólo tiene parts.project.read NO lee ninguna de las tres tablas.
  insert into public.user_roles (user_id, role_id, is_primary) values (v_diego, v_r_read, false);
  perform set_config('request.jwt.claims', format('{"sub":"%s","role":"authenticated"}', v_diego), true);
  execute 'set local role authenticated';
  select count(*) into v_cnt from public.china_units where model_label like 'LEAK-PROBE F32 u%';
  select count(*) into v_part from public.china_unit_transport where container_number like 'LEAKF32-%';
  select count(*) into v_hist from public.china_unit_state_history where unit_id in (v_u1, v_u2, v_u3);
  reset role;
  if v_cnt = 0 and v_part = 0 and v_hist = 0 then
    raise notice 'LEAK|PASS|F32|sin proyecto que la vincule, parts.project.read no lee ninguna unidad, transporte ni historial (0, 0, 0)';
  else
    raise notice 'LEAK|FAIL|F32|parts.project.read lee sin proyecto: unidades=%, transporte=%, historial=%', v_cnt, v_part, v_hist;
  end if;

  -- 2b. CON un proyecto que vincula u1: lee u1 (la unidad, su transporte y su historial) y NINGUNA otra.
  insert into public.part_projects (vehicle_label, client_name, china_unit_id)
  values ('LEAK-PROBE F32 proyecto de u1', 'LEAK-PROBE F32 cliente', v_u1) returning id into v_p1;
  perform set_config('request.jwt.claims', format('{"sub":"%s","role":"authenticated"}', v_diego), true);
  execute 'set local role authenticated';
  select string_agg(model_label, ', ' order by model_label) into v_seen from public.china_units where model_label like 'LEAK-PROBE F32 u%';
  select count(*) into v_part from public.china_unit_transport where container_number like 'LEAKF32-%';
  select count(*) into v_hist from public.china_unit_state_history where unit_id in (v_u1, v_u2, v_u3);
  reset role;
  if v_seen = 'LEAK-PROBE F32 u1' and v_part = 1 and v_hist = 1 then
    raise notice 'LEAK|PASS|F32|con un proyecto que vincula u1, parts.project.read lee u1 —unidad, transporte e historial— y ninguna otra (u2 y u3 no)';
  else
    raise notice 'LEAK|FAIL|F32|parts.project.read lee de más o de menos: unidades=[%], transporte=%, historial=%', v_seen, v_part, v_hist;
  end if;

  -- 2c. Con el proyecto pero SIN la clave no se lee nada: la política pide las DOS cosas.
  delete from public.user_roles where user_id = v_diego and role_id = v_r_read;
  perform set_config('request.jwt.claims', format('{"sub":"%s","role":"authenticated"}', v_diego), true);
  execute 'set local role authenticated';
  select count(*) into v_cnt from public.china_units where model_label like 'LEAK-PROBE F32 u%';
  reset role;
  if v_cnt = 0 then
    raise notice 'LEAK|PASS|F32|con el proyecto pero SIN parts.project.read no se lee ninguna unidad';
  else
    raise notice 'LEAK|FAIL|F32|sin parts.project.read se leen % unidades', v_cnt;
  end if;

  -- 2d. Las políticas aditivas no escriben: ni UPDATE (0 filas), ni INSERT, ni DELETE.
  insert into public.user_roles (user_id, role_id, is_primary) values (v_diego, v_r_read, false);
  perform set_config('request.jwt.claims', format('{"sub":"%s","role":"authenticated"}', v_diego), true);
  execute 'set local role authenticated';
  v_state := 'ok';
  begin
    with u as (update public.china_units set notes = 'x' where id = v_u1 returning 1) select count(*) into v_n from u;
    if v_n <> 0 then v_state := 'update unidad: ' || v_n; end if;
    with u as (update public.china_unit_transport set eta = date '2030-01-01' where unit_id = v_u1 returning 1) select count(*) into v_n from u;
    if v_n <> 0 then v_state := 'update transporte: ' || v_n; end if;
  exception when others then v_state := 'error ' || sqlstate;
  end;
  begin
    insert into public.china_unit_transport (unit_id) values (v_u3);
    v_state := 'insert transporte pasó';
  exception when others then null;
  end;
  begin
    insert into public.china_unit_state_history (unit_id, to_state_id) values (v_u1, v_s);
    v_state := 'insert historial pasó';
  exception when others then null;
  end;
  begin
    delete from public.china_units where id = v_u1;
    get diagnostics v_n = row_count;
    if v_n <> 0 then v_state := 'delete unidad: ' || v_n; end if;
  exception when others then null;
  end;
  reset role;
  if v_state = 'ok' then
    raise notice 'LEAK|PASS|F32|las tres políticas aditivas son de sólo lectura: ni update, ni insert, ni delete';
  else
    raise notice 'LEAK|FAIL|F32|una política aditiva escribe: %', v_state;
  end if;

  -- 3. Vincular a ciegas. Quien escribe proyectos y NO ve China no vincula u3 (ni un uuid cualquiera), con el MISMO
  --    SQLSTATE y mensaje para «no existe» y «no la ves»; con china.unit.read sí.
  delete from public.user_roles where user_id = v_diego and role_id = v_r_read;
  insert into public.user_roles (user_id, role_id, is_primary) values (v_diego, v_r_wr, false);
  perform set_config('request.jwt.claims', format('{"sub":"%s","role":"authenticated"}', v_diego), true);
  execute 'set local role authenticated';
  v_state := 'ok';
  begin
    insert into public.part_projects (vehicle_label, client_name, china_unit_id) values ('LEAK-PROBE F32 a ciegas', 'x', v_u3);
    v_state := 'vinculó una unidad que no ve';
  exception when others then v_state := sqlstate || ' ' || sqlerrm;
  end;
  v_seen := v_state;
  v_state := 'ok';
  begin
    insert into public.part_projects (vehicle_label, client_name, china_unit_id)
    values ('LEAK-PROBE F32 inexistente', 'x', '00000000-0000-0000-0000-00000000f32f');
    v_state := 'vinculó una unidad inexistente';
  exception when others then v_state := sqlstate || ' ' || sqlerrm;
  end;
  reset role;
  if v_seen = v_state and v_seen like '42501%' then
    raise notice 'LEAK|PASS|F32|quien escribe proyectos y no ve China no vincula una unidad: «no existe» y «no la ves» dan lo mismo (42501)';
  else
    raise notice 'LEAK|FAIL|F32|vincular a ciegas: no-la-ve=[%] inexistente=[%]', v_seen, v_state;
  end if;

  delete from public.user_roles where user_id = v_diego and role_id = v_r_wr;
  insert into public.user_roles (user_id, role_id, is_primary) values (v_diego, v_r_both, false);
  perform set_config('request.jwt.claims', format('{"sub":"%s","role":"authenticated"}', v_diego), true);
  execute 'set local role authenticated';
  v_state := 'ok';
  begin
    insert into public.part_projects (vehicle_label, client_name, china_unit_id) values ('LEAK-PROBE F32 vinculado', 'x', v_u3);
  exception when others then v_state := sqlstate || ' ' || sqlerrm;
  end;
  reset role;
  if v_state = 'ok' then
    raise notice 'LEAK|PASS|F32|control positivo: con parts.project.write y china.unit.read sí se vincula una unidad';
  else
    raise notice 'LEAK|FAIL|F32|control positivo roto: %', v_state;
  end if;

  -- 4a. La hoja de contenedores de China: part_count es NULL —no 0— para quien tiene china.unit.read y no lee
  --     repuestos; con parts.project.read cuenta. (u1 tiene un repuesto que viaja con ella.)
  insert into public.part_items (project_id, description, current_state_id, transport_follows)
  values (v_p1, 'LEAK-PROBE F32 viaja', v_ps, 'vehicle');
  delete from public.user_roles where user_id = v_diego and role_id = v_r_both;
  insert into public.user_roles (user_id, role_id, is_primary) values (v_diego, v_r_china, false);
  perform set_config('request.jwt.claims', format('{"sub":"%s","role":"authenticated"}', v_diego), true);
  execute 'set local role authenticated';
  select g.part_count into v_pc from public.china_container_groups(array[v_s], '%LEAKF32-1%', 25, 0) g limit 1;
  reset role;
  if v_pc is null then
    raise notice 'LEAK|PASS|F32|china.unit.read sin parts.project.read ve part_count NULL en la hoja de contenedores, no un 0 falso';
  else
    raise notice 'LEAK|FAIL|F32|part_count para quien no lee repuestos: %', v_pc;
  end if;

  -- 4b. china_unit_waits devuelve números sólo con china.unit.read (aunque haya proyecto y repuestos que cuenten).
  insert into public.china_unit_state_requirements (state_id, kind, wait_part_state_id, is_blocking)
  values (v_s, 'wait', v_ps, true);
  perform set_config('request.jwt.claims', format('{"sub":"%s","role":"authenticated"}', v_diego), true);
  execute 'set local role authenticated';
  select count(*) into v_cnt from public.china_unit_waits(array[v_u1]);
  reset role;
  delete from public.user_roles where user_id = v_diego and role_id = v_r_china;
  insert into public.user_roles (user_id, role_id, is_primary) values (v_diego, v_r_read, false);
  perform set_config('request.jwt.claims', format('{"sub":"%s","role":"authenticated"}', v_diego), true);
  execute 'set local role authenticated';
  select count(*) into v_part from public.china_unit_waits(array[v_u1]);
  begin
    select g.part_count into v_pc from public.china_container_groups(array[v_s], '%LEAKF32-1%', 25, 0) g limit 1;
    v_state := 'ok ' || coalesce(v_pc::text, 'NULL');
  exception when others then v_state := sqlstate;
  end;
  reset role;
  if v_cnt = 1 and v_part = 0 then
    raise notice 'LEAK|PASS|F32|china_unit_waits da su fila sólo con china.unit.read: con parts.project.read solo, 0 filas';
  else
    raise notice 'LEAK|FAIL|F32|china_unit_waits: con china.unit.read=% filas, con parts.project.read solo=%', v_cnt, v_part;
  end if;
  if v_state = '42501' then
    raise notice 'LEAK|PASS|F32|quien sólo lee repuestos no entra a la hoja de contenedores de China (42501)';
  else
    raise notice 'LEAK|FAIL|F32|la hoja de China para parts.project.read solo: %', v_state;
  end if;

  -- 4c. Con las dos claves la hoja cuenta (control positivo de part_count).
  delete from public.user_roles where user_id = v_diego and role_id = v_r_read;
  insert into public.user_roles (user_id, role_id, is_primary) values (v_diego, v_r_both, false);
  perform set_config('request.jwt.claims', format('{"sub":"%s","role":"authenticated"}', v_diego), true);
  execute 'set local role authenticated';
  select g.part_count into v_pc from public.china_container_groups(array[v_s], '%LEAKF32-1%', 25, 0) g limit 1;
  reset role;
  if v_pc = 1 then
    raise notice 'LEAK|PASS|F32|control positivo: con parts.project.read y china.unit.read la hoja cuenta el repuesto que viaja (1)';
  else
    raise notice 'LEAK|FAIL|F32|part_count con las dos claves: %', v_pc;
  end if;

  -- 5. Una unidad con proyecto no se borra: ni por la RPC (mensaje legible) ni por SQL directo (FK RESTRICT).
  perform set_config('request.jwt.claims', format('{"sub":"%s","role":"authenticated"}', v_owner), true);
  execute 'set local role authenticated';
  v_state := 'ok';
  begin
    perform public.delete_china_unit(v_u1);
  exception when others then v_state := sqlstate;
  end;
  reset role;
  v_seen := 'ok';
  begin
    delete from public.china_units where id = v_u1;
  exception when others then v_seen := sqlstate;
  end;
  if v_state = '23514' and v_seen = '23503' then
    raise notice 'LEAK|PASS|F32|una unidad con proyecto no se borra: delete_china_unit da 23514 y el DELETE directo, 23503';
  else
    raise notice 'LEAK|FAIL|F32|borrar una unidad con proyecto: rpc=% directo=%', v_state, v_seen;
  end if;
end;
$$;

-- ═══ F33 · D1: la demora en China no se llama desde la API, no se edita sin la clave y su aviso no llega a quien no lo recibe ═══
-- 20261004160000 (docs/flujos-por-origen.md §12): `notify_stalled_china_units()` (el cron), `stale_after_days` en
-- `update_china_unit_state` y el aviso `china_unit_stalled`. Cuatro riesgos:
--   1. que anon o authenticated ejecuten el cron (hace fan-out sobre toda la base y escribe avisos de otros);
--   2. que una cuenta sin flows.china.write fije el umbral de una fase (por la RPC o por SQL directo);
--   3. que el aviso llegue a quien no puede mover la unidad, o que una cuenta lea el aviso de otra;
--   4. que apagar la regla no calle el cron (control: con la regla apagada no avisa a nadie).
-- Control positivo: con la regla encendida el dueño recibe el aviso de su unidad, con el modelo y SIN el cliente.
do $$
declare
  v_owner  constant uuid := '00000000-0000-0000-0000-000000000001';
  v_diego  constant uuid := '00000000-0000-0000-0000-000000000005';
  v_bad    text;
  v_state  text;
  v_n      bigint;
  v_s1     uuid;
  v_s2     uuid;
  v_u      uuid;
  v_body   text;
  v_stale  integer;
begin
  reset role;
  delete from public.flow_settings where flow_key = 'china';
  delete from public.notifications where type = 'china_unit_stalled';

  -- 1. EXECUTE del cron: ni anon ni authenticated.
  select string_agg(r, ', ') into v_bad
    from unnest(array['anon', 'authenticated']) r
   where has_function_privilege(r, 'public.notify_stalled_china_units()', 'EXECUTE');
  if v_bad is null then
    raise notice 'LEAK|PASS|F33|ni anon ni authenticated ejecutan notify_stalled_china_units (sólo pg_cron)';
  else
    raise notice 'LEAK|FAIL|F33|ejecutan el cron: %', v_bad;
  end if;

  insert into public.china_unit_states (name, sort_order, is_initial, stale_after_days)
  values ('LEAK-PROBE F33 abierta', 9930, true, 1) returning id into v_s1;
  insert into public.china_unit_states (name, sort_order) values ('LEAK-PROBE F33 destino', 9931) returning id into v_s2;
  insert into public.china_unit_state_transitions (from_state_id, to_state_id) values (v_s1, v_s2);
  insert into public.china_units (model_label, client_name, current_state_id, created_at)
  values ('LEAK-PROBE F33 modelo', 'LEAK-PROBE F33 cliente secreto', v_s1, now() - interval '10 days') returning id into v_u;
  insert into public.china_unit_state_history (unit_id, from_state_id, to_state_id, changed_at)
  values (v_u, null, v_s1, now() - interval '10 days');

  -- 2. Sin flows.china.write no se fija el umbral: ni por la RPC (42501) ni por SQL directo (queda como estaba).
  perform set_config('request.jwt.claims', format('{"sub":"%s","role":"authenticated"}', v_diego), true);
  execute 'set local role authenticated';
  v_state := 'ok';
  begin
    perform public.update_china_unit_state(v_s2, '{"stale_after_days": 5}'::jsonb);
  exception when others then v_state := sqlstate;
  end;
  begin
    update public.china_unit_states set stale_after_days = 5 where id = v_s2;
  exception when others then null;
  end;
  reset role;
  select stale_after_days into v_stale from public.china_unit_states where id = v_s2;
  if v_state = '42501' and v_stale is null then
    raise notice 'LEAK|PASS|F33|sin flows.china.write el umbral de una fase no se escribe: la RPC da 42501 y el UPDATE directo no cambia nada';
  else
    raise notice 'LEAK|FAIL|F33|umbral sin la clave: rpc=% valor=%', v_state, v_stale;
  end if;

  -- 4. Con la regla apagada (como nace) el cron no avisa a nadie, aunque la unidad esté vencida.
  perform public.notify_stalled_china_units();
  select count(*) into v_n from public.notifications where type = 'china_unit_stalled' and ref_id = v_u;
  if v_n = 0 then
    raise notice 'LEAK|PASS|F33|con la regla apagada el cron no avisa de una unidad vencida';
  else
    raise notice 'LEAK|FAIL|F33|con la regla apagada el cron avisó % veces', v_n;
  end if;

  -- Control positivo: el dueño enciende la regla y recibe el aviso de la unidad (con el modelo, sin el cliente).
  perform set_config('request.jwt.claims', format('{"sub":"%s","role":"authenticated"}', v_owner), true);
  execute 'set local role authenticated';
  perform public.set_flow_rule('china', 'stale_alert', true);
  reset role;
  perform public.notify_stalled_china_units();
  select body into v_body from public.notifications
   where type = 'china_unit_stalled' and ref_id = v_u and recipient_id = v_owner;
  if v_body is not null and position('LEAK-PROBE F33 modelo' in v_body) > 0
     and position('cliente' in v_body) = 0 then
    raise notice 'LEAK|PASS|F33|control positivo: con la regla encendida el dueño recibe el aviso de la unidad, con el modelo y sin el cliente';
  else
    raise notice 'LEAK|FAIL|F33|control positivo roto: aviso del dueño=%', v_body;
  end if;

  -- 3. Quien no puede mover la unidad no recibe el aviso, y no lee el de otro: el asesor del seed (sin ninguna clave de China).
  select count(*) into v_n from public.notifications
   where type = 'china_unit_stalled' and ref_id = v_u and recipient_id = v_diego;
  if v_n = 0 then
    raise notice 'LEAK|PASS|F33|una cuenta sin china.unit.advance no recibe el aviso de la unidad';
  else
    raise notice 'LEAK|FAIL|F33|el asesor sin la clave recibió el aviso (% filas)', v_n;
  end if;
  perform set_config('request.jwt.claims', format('{"sub":"%s","role":"authenticated"}', v_diego), true);
  execute 'set local role authenticated';
  select count(*) into v_n from public.notifications where type = 'china_unit_stalled' and ref_id = v_u;
  reset role;
  if v_n = 0 then
    raise notice 'LEAK|PASS|F33|el aviso del dueño no lo lee otra cuenta (sólo su destinatario)';
  else
    raise notice 'LEAK|FAIL|F33|otra cuenta lee % avisos de la unidad', v_n;
  end if;

  delete from public.flow_settings where flow_key = 'china';
end;
$$;


-- ═══ F34 · H1: la fase de un vehículo USA sólo cambia por change_vehicle_state ═══
-- 20261004170000 (docs/auditoria-coherencia.md, H1; sondas a4, d4 y x1). Cuatro riesgos:
--   1. que `authenticated` recupere UPDATE sobre `vehicles.current_state_id` (de tabla o de columna), o que `anon` toque la tabla;
--   2. a4: que un UPDATE directo mueva un vehículo —el dueño, el admin o el asesor que lo creó— sin grafo, roles,
--      requisitos, esperas ni historial; incluido el que manda la columna con el MISMO valor (el privilegio se chequea
--      contra el SET, no contra el cambio);
--   3. x1: que un INSERT haga nacer un vehículo en una fase, inicial o no;
--   4. que se haya roto lo que funciona por la UI: el alta sin fase, la edición de las demás columnas y la RPC
--      (el vehículo nacido sin fase entra a la inicial con su historial).
-- Los tres actores son los de la auditoría: dueño, admin y el asesor creador del vehículo.
do $$
declare
  v_owner  constant uuid := '00000000-0000-0000-0000-000000000001';
  v_admin  constant uuid := '00000000-0000-0000-0000-000000000002';
  v_adv    constant uuid := '00000000-0000-0000-0000-000000000005';
  v_actors uuid[] := array[v_owner, v_admin, v_adv];
  v_actor  uuid;
  v_ini    uuid;
  v_far    uuid;
  v_veh    uuid;
  v_new    uuid;
  v_owner_new uuid;
  v_st     text;
  v_bad    text;
  v_bad_a4 text := '';
  v_bad_x1 text := '';
  v_bad_ok text := '';
  v_n      bigint;
  v_h0     bigint;
  v_now    uuid;
begin
  reset role;
  select id into v_ini from public.vehicle_states where is_initial and is_active order by sort_order limit 1;
  select id into v_far from public.vehicle_states where is_final and is_active order by sort_order desc limit 1;

  -- Fixture, como postgres (la seed, los fixtures de e2e y las funciones DEFINER siguen escribiendo la fase): un vehículo del
  -- asesor, parado en la fase inicial.
  insert into public.vehicles (lot, name, created_by, current_state_id)
  values ('LEAK-PROBE F34', 'LEAK-PROBE F34', v_adv, v_ini) returning id into v_veh;
  select count(*) into v_h0 from public.vehicle_state_history where vehicle_id = v_veh;

  -- 1. Privilegios: ni de tabla ni de columna; anon, nada. Control: el resto de las columnas sigue escribible.
  select string_agg(x.what, ', ' order by x.what) into v_bad
    from (
      select 'UPDATE de tabla' as what
       where has_table_privilege('authenticated', 'public.vehicles', 'UPDATE')
      union all
      select 'UPDATE current_state_id'
       where has_column_privilege('authenticated', 'public.vehicles', 'current_state_id', 'UPDATE')
      union all
      select 'anon ' || p
        from unnest(array['INSERT', 'UPDATE']) p
       where has_table_privilege('anon', 'public.vehicles', p) or has_any_column_privilege('anon', 'public.vehicles', p)
    ) x;
  if v_bad is null then
    raise notice 'LEAK|PASS|F34|authenticated no tiene UPDATE de tabla ni de la columna current_state_id sobre vehicles, y anon no escribe nada';
  else
    raise notice 'LEAK|FAIL|F34|se reabrió un privilegio sobre vehicles: %', v_bad;
  end if;
  select string_agg(c, ', ') into v_bad
    from unnest(array['name', 'lot', 'image_url', 'public_price_from_usd', 'color', 'sale_status', 'updated_by']) c
   where not has_column_privilege('authenticated', 'public.vehicles', c, 'UPDATE');
  if v_bad is null then
    raise notice 'LEAK|PASS|F34|control: las demás columnas de vehicles (la edición, las fotos, el precio público, la vitrina) siguen escribibles';
  else
    raise notice 'LEAK|FAIL|F34|control roto: authenticated perdió UPDATE sobre: %', v_bad;
  end if;

  foreach v_actor in array v_actors loop
    perform set_config('request.jwt.claims', format('{"sub":"%s","role":"authenticated"}', v_actor), true);
    execute 'set local role authenticated';

    -- 2. a4: el UPDATE directo de la fase, a un destino sin arista desde la inicial; y el que manda el MISMO valor.
    v_st := 'ok';
    begin
      execute format('update public.vehicles set current_state_id = %L where id = %L', v_far, v_veh);
    exception when others then v_st := sqlstate;
    end;
    if v_st <> '42501' then v_bad_a4 := v_bad_a4 || format(' %s:a4=%s', right(v_actor::text, 1), v_st); end if;
    v_st := 'ok';
    begin
      execute format('update public.vehicles set current_state_id = current_state_id where id = %L', v_veh);
    exception when others then v_st := sqlstate;
    end;
    if v_st <> '42501' then v_bad_a4 := v_bad_a4 || format(' %s:a4-mismo-valor=%s', right(v_actor::text, 1), v_st); end if;

    -- 3. x1: nacer en una fase no inicial, en la inicial, y con la fase NULL escrita a mano (ésta última NO es una fase: pasa).
    v_st := 'ok';
    begin
      execute format('insert into public.vehicles (lot, name, created_by, current_state_id) values (%L, %L, %L, %L)',
                     'LEAK-PROBE F34 x1 ' || right(v_actor::text, 1), 'LEAK-PROBE F34 x1', v_actor, v_far);
    exception when others then v_st := sqlstate;
    end;
    if v_st <> '42501' then v_bad_x1 := v_bad_x1 || format(' %s:x1=%s', right(v_actor::text, 1), v_st); end if;
    v_st := 'ok';
    begin
      execute format('insert into public.vehicles (lot, name, created_by, current_state_id) values (%L, %L, %L, %L)',
                     'LEAK-PROBE F34 x1b ' || right(v_actor::text, 1), 'LEAK-PROBE F34 x1b', v_actor, v_ini);
    exception when others then v_st := sqlstate;
    end;
    if v_st <> '42501' then v_bad_x1 := v_bad_x1 || format(' %s:x1-inicial=%s', right(v_actor::text, 1), v_st); end if;

    -- 4. Lo que funciona por la UI: el alta sin fase, y la edición de otras columnas de un vehículo (el suyo, o el de otro
    -- para el dueño y el admin).
    v_st := 'ok';
    begin
      execute format('insert into public.vehicles (lot, name, created_by) values (%L, %L, %L) returning id',
                     'LEAK-PROBE F34 alta ' || right(v_actor::text, 1), 'LEAK-PROBE F34 alta', v_actor) into v_new;
    exception when others then v_st := sqlstate;
    end;
    if v_st <> 'ok' or v_new is null then v_bad_ok := v_bad_ok || format(' %s:alta=%s', right(v_actor::text, 1), v_st); end if;
    if v_actor = v_owner then v_owner_new := v_new; end if;
    v_st := 'ok';
    begin
      execute format('update public.vehicles set name = %L, image_url = %L, color = %L, updated_by = %L where id = %L',
                     'LEAK-PROBE F34 editado', 'https://x', 'n', v_actor, v_veh);
      get diagnostics v_n = row_count;
      if v_n <> 1 then v_st := 'filas=' || v_n; end if;
    exception when others then v_st := sqlstate;
    end;
    if v_st <> 'ok' then v_bad_ok := v_bad_ok || format(' %s:edición=%s', right(v_actor::text, 1), v_st); end if;

    reset role;
  end loop;

  if v_bad_a4 = '' then
    raise notice 'LEAK|PASS|F34|a4: el UPDATE directo de la fase da 42501 para el dueño, el admin y el asesor creador, también con el mismo valor';
  else
    raise notice 'LEAK|FAIL|F34|a4: un UPDATE directo de la fase no dio 42501:%', v_bad_a4;
  end if;
  select current_state_id into v_now from public.vehicles where id = v_veh;
  select count(*) into v_n from public.vehicle_state_history where vehicle_id = v_veh;
  if v_now = v_ini and v_n = v_h0 then
    raise notice 'LEAK|PASS|F34|a4: el vehículo sigue en su fase y sin una fila nueva de historial';
  else
    raise notice 'LEAK|FAIL|F34|a4: el vehículo quedó en % (esperaba %) con % filas de historial (había %)', v_now, v_ini, v_n, v_h0;
  end if;

  if v_bad_x1 = '' then
    raise notice 'LEAK|PASS|F34|x1: un INSERT que nace en una fase (inicial o no) da 42501 para el dueño, el admin y el asesor';
  else
    raise notice 'LEAK|FAIL|F34|x1: un INSERT en una fase no dio 42501:%', v_bad_x1;
  end if;
  select count(*) into v_n from public.vehicles where lot like 'LEAK-PROBE F34 x1%';
  if v_n = 0 then
    raise notice 'LEAK|PASS|F34|x1: ningún vehículo nació en una fase';
  else
    raise notice 'LEAK|FAIL|F34|x1: nacieron % vehículos con fase', v_n;
  end if;

  if v_bad_ok = '' then
    raise notice 'LEAK|PASS|F34|control: el alta sin fase y la edición de las demás columnas siguen funcionando para el dueño, el admin y el asesor';
  else
    raise notice 'LEAK|FAIL|F34|control roto:%', v_bad_ok;
  end if;

  -- Control: la RPC es la puerta. El vehículo nacido sin fase entra a la inicial por change_vehicle_state, con su historial.
  perform set_config('request.jwt.claims', format('{"sub":"%s","role":"authenticated"}', v_owner), true);
  execute 'set local role authenticated';
  v_st := 'ok';
  begin
    perform public.change_vehicle_state(v_owner_new, v_ini, 'LEAK-PROBE F34');
  exception when others then v_st := sqlstate || ' ' || sqlerrm;
  end;
  reset role;
  select current_state_id into v_now from public.vehicles where id = v_owner_new;
  select count(*) into v_n from public.vehicle_state_history where vehicle_id = v_owner_new and from_state_id is null and to_state_id = v_ini;
  if v_st = 'ok' and v_now = v_ini and v_n = 1 then
    raise notice 'LEAK|PASS|F34|control: change_vehicle_state mueve el vehículo nacido sin fase a la inicial y deja su fila de historial';
  else
    raise notice 'LEAK|FAIL|F34|control roto: la RPC dio % y el vehículo quedó en % con % filas de historial', v_st, v_now, v_n;
  end if;
end;
$$;

reset role;

-- ═══ F35 · H2: lo que la fase actual pide de forma bloqueante no se puede vaciar desde la propia entidad ═══
-- 20261004180000 (docs/auditoria-coherencia.md, H2; sondas a5, ea5, ra5 y x2). Cuatro riesgos:
--   1. a5 / ea5 / ra5 («borrar después»): que un dato que la fase ACTUAL pide como bloqueante se pueda vaciar —un UPDATE a
--      NULL, el DELETE de la fila de transporte, un VIN en blanco, «Viaja con el vehículo» sin dato en el vehículo, el contenedor
--      entero de China— sin que la base lo rechace nombrando la fase y el requisito;
--   2. x2: que un documento que la fase exige se pueda dejar por debajo de lo pedido (borrado suave, borrado físico,
--      cambio de tipo, o los DOS de un solo UPDATE);
--   3. que la regla frene lo que NO tiene que frenar: cambiar un valor, un requisito que sólo avisa, lo que ya estaba fuera de
--      regla, un documento rechazado en la revisión, el transporte heredado que vacía otro flujo, un repuesto en stock, los
--      requisitos project.*, y las escrituras de la base misma (el cambio de fase, el CASCADE, el SET NULL, la papelera);
--   4. que rechazar escriba algo a medias (el contenedor de China: ninguna unidad queda escrita).
-- Cada caso se mide como el dueño y como el admin (los rechazos) y como el dueño (lo que debe pasar).
create function pg_temp.f35_try(p_actor uuid, p_sql text) returns text
language plpgsql as $f$
begin
  -- p_actor NULL: se corre como postgres, sin RLS (para medir el trigger solo, donde la RLS se adelantaría).
  if p_actor is not null then
    perform set_config('request.jwt.claims', format('{"sub":"%s","role":"authenticated"}', p_actor), true);
    execute 'set local role authenticated';
  end if;
  begin
    execute p_sql;
    execute 'reset role';
    return 'ok';
  exception when others then
    execute 'reset role';
    return sqlstate || '|' || sqlerrm;
  end;
end $f$;

-- Rechazo: 23514 y el mensaje trae TODAS las piezas (entidad, fase, requisito, «No se guardó»).
create function pg_temp.f35_reject(p_label text, p_actor uuid, p_sql text, p_needles text[]) returns void
language plpgsql as $f$
declare
  v_res text := pg_temp.f35_try(p_actor, p_sql);
  v_miss text;
begin
  select string_agg(n, ' / ') into v_miss from unnest(p_needles) n where position(n in coalesce(v_res, '')) = 0;
  if left(v_res, 6) = '23514|' and v_miss is null and position('No se guardó el cambio' in v_res) > 0 then
    raise notice 'LEAK|PASS|F35|%', p_label;
  else
    raise notice 'LEAK|FAIL|F35|% — respuesta: % (faltó: %)', p_label, v_res, coalesce(v_miss, '—');
  end if;
end $f$;

create function pg_temp.f35_ok(p_label text, p_actor uuid, p_sql text) returns void
language plpgsql as $f$
declare
  v_res text := pg_temp.f35_try(p_actor, p_sql);
begin
  if v_res = 'ok' then
    raise notice 'LEAK|PASS|F35|%', p_label;
  else
    raise notice 'LEAK|FAIL|F35|% — respuesta: %', p_label, v_res;
  end if;
end $f$;

create function pg_temp.f35_assert(p_label text, p_cond boolean, p_detail text) returns void
language plpgsql as $f$
begin
  if coalesce(p_cond, false) then
    raise notice 'LEAK|PASS|F35|%', p_label;
  else
    raise notice 'LEAK|FAIL|F35|% — %', p_label, p_detail;
  end if;
end $f$;

do $$
declare
  v_owner  constant uuid := '00000000-0000-0000-0000-000000000001';
  v_admin  constant uuid := '00000000-0000-0000-0000-000000000002';
  v_actors uuid[] := array[v_owner, v_admin];
  v_actor  uuid;
  v_who    text;
  v_co1 uuid; v_co2 uuid;
  v_p1 uuid; v_p2 uuid; v_p3 uuid; v_pscratch uuid;
  -- USA
  v_us1 uuid; v_us2 uuid; v_veh uuid; v_veh_free uuid; v_veh_empty uuid; v_veh_lead uuid; v_lead uuid;
  v_doc_t constant uuid := 'e1000000-0000-0000-0000-000000000002';
  v_vd1 uuid; v_vd2 uuid; v_vd_new uuid;
  -- China
  v_cs1 uuid; v_cs2 uuid; v_cdt uuid; v_cu1 uuid; v_cu2 uuid; v_cdoc uuid;
  v_cu2_id constant uuid := 'f3500000-0000-4000-8000-000000000001';
  v_cu1_id constant uuid := 'f3500000-0000-4000-8000-000000000002';
  -- Repuestos
  v_ps1 uuid; v_ps2 uuid; v_pdt uuid; v_proj_free uuid; v_proj_empty uuid; v_proj_loose uuid;
  v_i1 uuid; v_i2 uuid; v_i3 uuid; v_i4 uuid; v_i5 uuid; v_i6 uuid; v_pdoc uuid;
  v_n bigint;
begin
  reset role;
  select id into v_co1 from public.contact_companies order by name limit 1;
  select id into v_co2 from public.contact_companies order by name offset 1 limit 1;
  select id into v_p1 from public.ports order by name limit 1;
  select id into v_p2 from public.ports order by name offset 1 limit 1;
  select id into v_p3 from public.ports order by name offset 2 limit 1;
  insert into public.ports (name, latitude, longitude, created_by) values ('LEAK-PROBE F35 puerto', 0, 0, v_owner) returning id into v_pscratch;

  -- ───────── Fixture USA (como postgres) ─────────
  -- «pide»: exige naviera, puertos de origen y destino, VIN, cliente vinculado y un Bill of Lading (min 2: los dos de un solo UPDATE);
  -- además la llegada estimada, que SÓLO AVISA. «libre»: ningún requisito.
  insert into public.vehicle_states (name, sort_order, created_by) values ('LEAK-PROBE F35 USA pide', 9950, v_owner) returning id into v_us1;
  insert into public.vehicle_states (name, sort_order, created_by) values ('LEAK-PROBE F35 USA libre', 9951, v_owner) returning id into v_us2;
  insert into public.vehicle_state_requirements (state_id, kind, field_key, is_blocking)
  select v_us1, 'field', k, true from unnest(array['transport.carrier', 'transport.origin_port', 'transport.destination_port',
                                                   'vehicle.vin', 'vehicle.current_lead']) k;
  insert into public.vehicle_state_requirements (state_id, kind, field_key, is_blocking) values (v_us1, 'field', 'transport.eta', false);
  insert into public.vehicle_state_requirements (state_id, kind, document_type_id, min_files, is_blocking) values (v_us1, 'document', v_doc_t, 2, true);
  insert into public.leads (full_name, primary_phone, created_by) values ('LEAK-PROBE F35 lead', '70000035', v_owner) returning id into v_lead;

  insert into public.vehicles (lot, name, created_by, current_state_id, vin, current_lead_id)
  values ('LEAK-F35-USA', 'LEAK-PROBE F35 vehículo', v_owner, v_us1, 'F35VIN0001', v_lead) returning id into v_veh;
  insert into public.vehicle_transport (vehicle_id, carrier_company_id, origin_port_id, destination_port_id, container_number, eta)
  values (v_veh, v_co1, v_p1, v_p2, 'LEAK-F35-USA', current_date + 30);
  insert into public.vehicle_documents (vehicle_id, document_type_id, status, storage_path, filename, mime_type)
  values (v_veh, v_doc_t, 'approved', v_veh || '/f35-a.pdf', 'a.pdf', 'application/pdf') returning id into v_vd1;
  insert into public.vehicle_documents (vehicle_id, document_type_id, status, storage_path, filename, mime_type)
  values (v_veh, v_doc_t, 'approved', v_veh || '/f35-b.pdf', 'b.pdf', 'application/pdf') returning id into v_vd2;

  -- Un vehículo SIN requisitos, con transporte (del que viaja un repuesto), y uno con transporte vacío.
  insert into public.vehicles (lot, name, created_by, current_state_id, vin)
  values ('LEAK-F35-FREE', 'LEAK-PROBE F35 libre', v_owner, v_us2, 'F35VIN0002') returning id into v_veh_free;
  insert into public.vehicle_transport (vehicle_id, carrier_company_id, origin_port_id, destination_port_id, container_number)
  values (v_veh_free, v_co2, v_p2, v_p3, 'LEAK-F35-FREE');
  insert into public.vehicles (lot, name, created_by, current_state_id) values ('LEAK-F35-EMPTY', 'LEAK-PROBE F35 sin transporte', v_owner, v_us2) returning id into v_veh_empty;
  insert into public.vehicle_transport (vehicle_id) values (v_veh_empty);

  -- ───────── a5 (USA): «borrar después» ─────────
  foreach v_actor in array v_actors loop
    v_who := case when v_actor = v_owner then 'dueño' else 'admin' end;
    perform pg_temp.f35_reject('a5 [' || v_who || '] vaciar la naviera (UPDATE a NULL) se rechaza nombrando el vehículo, la fase y «Naviera»', v_actor,
      format('update public.vehicle_transport set carrier_company_id = null where vehicle_id = %L', v_veh),
      array['LEAK-PROBE F35 vehículo', 'LEAK-PROBE F35 USA pide', 'el dato Naviera']);
    perform pg_temp.f35_reject('a5 [' || v_who || '] vaciar dos datos a la vez nombra los dos', v_actor,
      format('update public.vehicle_transport set origin_port_id = null, destination_port_id = null where vehicle_id = %L', v_veh),
      array['LEAK-PROBE F35 USA pide', 'los datos Puerto de destino, Puerto de origen']);
    perform pg_temp.f35_reject('a5 [' || v_who || '] el DELETE de la fila de transporte se rechaza', v_actor,
      format('delete from public.vehicle_transport where vehicle_id = %L', v_veh),
      array['LEAK-PROBE F35 USA pide', 'Naviera']);
    perform pg_temp.f35_reject('a5 [' || v_who || '] lo que hace «Editar» (upsert con la naviera en blanco) se rechaza', v_actor,
      format('insert into public.vehicle_transport (vehicle_id, carrier_company_id, origin_port_id, destination_port_id) values (%L, null, %L, %L) on conflict (vehicle_id) do update set carrier_company_id = excluded.carrier_company_id, origin_port_id = excluded.origin_port_id, destination_port_id = excluded.destination_port_id', v_veh, v_p1, v_p2),
      array['LEAK-PROBE F35 USA pide', 'Naviera']);
    perform pg_temp.f35_reject('a5 [' || v_who || '] el VIN de un vehículo (NULL, o en blanco) no se vacía', v_actor,
      format('update public.vehicles set vin = null where id = %L', v_veh), array['VIN', 'LEAK-PROBE F35 USA pide']);
    perform pg_temp.f35_reject('a5 [' || v_who || '] un VIN de sólo espacios es vacío para el evaluador: se rechaza', v_actor,
      format('update public.vehicles set vin = %L where id = %L', '   ', v_veh), array['VIN']);
  end loop;
  select count(*) into v_n from public.vehicle_transport where vehicle_id = v_veh and carrier_company_id = v_co1 and origin_port_id = v_p1 and destination_port_id = v_p2;
  perform pg_temp.f35_assert('a5: tras los rechazos el transporte del vehículo está intacto', v_n = 1, 'filas intactas=' || v_n);
  select count(*) into v_n from public.vehicles where id = v_veh and vin = 'F35VIN0001';
  perform pg_temp.f35_assert('a5: tras los rechazos el VIN está intacto', v_n = 1, 'filas=' || v_n);

  -- Lo que SÍ pasa (control: la regla no es un candado ciego).
  perform pg_temp.f35_ok('control: cambiar la naviera, un puerto y el VIN por OTRO valor pasa (cambiar no es vaciar)', v_owner,
    format('update public.vehicle_transport set carrier_company_id = %L, origin_port_id = %L where vehicle_id = %L; update public.vehicles set vin = %L where id = %L',
           v_co2, v_p3, v_veh, 'F35VIN0001B', v_veh));
  perform pg_temp.f35_ok('control: la llegada estimada, que SÓLO AVISA, se vacía', v_owner,
    format('update public.vehicle_transport set eta = null where vehicle_id = %L', v_veh));
  perform pg_temp.f35_ok('control: un dato que la fase no pide (contenedor) se vacía', v_owner,
    format('update public.vehicle_transport set container_number = null where vehicle_id = %L', v_veh));
  perform pg_temp.f35_ok('control: guardar el mismo transporte con otras notas (formulario completo) pasa', v_owner,
    format('insert into public.vehicle_transport (vehicle_id, carrier_company_id, origin_port_id, destination_port_id, notes) values (%L, %L, %L, %L, %L) on conflict (vehicle_id) do update set carrier_company_id = excluded.carrier_company_id, origin_port_id = excluded.origin_port_id, destination_port_id = excluded.destination_port_id, notes = excluded.notes', v_veh, v_co2, v_p3, v_p2, 'n'));

  -- ───────── x2 (USA): los documentos ─────────
  foreach v_actor in array v_actors loop
    v_who := case when v_actor = v_owner then 'dueño' else 'admin' end;
    perform pg_temp.f35_reject('x2 [' || v_who || '] borrar UNO de los dos documentos (pide 2) por la RPC se rechaza: documento, fase y cuenta', v_actor,
      format('select public.delete_vehicle_document(%L)', v_vd1),
      array['LEAK-PROBE F35 USA pide', 'el documento Bill of Lading (quedaría en 1 de 2)']);
    perform pg_temp.f35_reject('x2 [' || v_who || '] el DELETE físico se rechaza', v_actor,
      format('delete from public.vehicle_documents where id = %L', v_vd1), array['Bill of Lading']);
    perform pg_temp.f35_reject('x2 [' || v_who || '] reclasificar el documento a otro tipo se rechaza', v_actor,
      format('update public.vehicle_documents set document_type_id = %L where id = %L', 'e1000000-0000-0000-0000-000000000001', v_vd1), array['Bill of Lading']);
  end loop;
  -- El borrado suave sólo existe por la RPC (la RLS esconde la fila borrada del propio UPDATE): el UPDATE directo y el de VARIAS filas
  -- de la misma entidad se miden como postgres, donde el trigger aplica igual.
  perform pg_temp.f35_reject('x2: el UPDATE directo de deleted_at (como postgres) se rechaza', null,
    format('update public.vehicle_documents set deleted_at = now() where id = %L', v_vd1), array['Bill of Lading']);
  perform pg_temp.f35_reject('x2: borrar LOS DOS de un solo UPDATE se rechaza (el segundo BEFORE ya ve el primero aplicado: los snapshots se unen)', null,
    format('update public.vehicle_documents set deleted_at = now() where vehicle_id = %L', v_veh), array['quedaría en 0 de 2']);
  select count(*) into v_n from public.vehicle_documents where vehicle_id = v_veh and deleted_at is null and status = 'approved';
  perform pg_temp.f35_assert('x2: tras los rechazos los dos documentos siguen vivos y aprobados', v_n = 2, 'vivos=' || v_n);

  perform pg_temp.f35_ok('control: un documento RECHAZADO en la revisión pasa (queda fuera de regla, H3)', v_owner,
    format('update public.vehicle_documents set status = %L where id = %L', 'rejected', v_vd1));
  perform pg_temp.f35_ok('control: ya fuera de regla (1 de 2), borrar el que queda NO vuelve a frenar: sólo se mira lo que se cumplía', v_owner,
    format('select public.delete_vehicle_document(%L)', v_vd2));
  -- Reemplazo: se vuelve a la regla (2 documentos aprobados), se sube el nuevo, se aprueba y recién ahí se borra el viejo.
  update public.vehicle_documents set deleted_at = null, status = 'approved' where id in (v_vd1, v_vd2);
  insert into public.vehicle_documents (vehicle_id, document_type_id, status, storage_path, filename, mime_type)
  values (v_veh, v_doc_t, 'uploaded', v_veh || '/f35-c.pdf', 'c.pdf', 'application/pdf') returning id into v_vd_new;
  perform pg_temp.f35_reject('x2: reemplazar subiendo el nuevo SIN aprobarlo y borrando el viejo se rechaza (el nuevo no cuenta hasta aprobarse)', v_owner,
    format('select public.delete_vehicle_document(%L); ', v_vd1) , array['Bill of Lading']);
  update public.vehicle_documents set status = 'approved' where id = v_vd_new;
  perform pg_temp.f35_ok('x2: con el nuevo ya aprobado, borrar el viejo pasa (reemplazar)', v_owner,
    format('select public.delete_vehicle_document(%L)', v_vd1));

  -- ───────── El vehículo en la papelera, el CASCADE y el SET NULL de un puerto ─────────
  perform pg_temp.f35_ok('control: mandar a la papelera un vehículo en una fase que pide cliente vinculado (la RPC desvincula el lead) pasa', v_owner,
    format('select public.trash_vehicles(%L::jsonb, %L, %L, true, null)',
           jsonb_build_array(jsonb_build_object('origin', 'usa', 'id', v_veh))::text, 'single', 'sonda F35'));
  select count(*) into v_n from public.vehicles where id = v_veh and deleted_at is not null and current_lead_id is null;
  perform pg_temp.f35_assert('control: el vehículo quedó en la papelera, sin lead, y su transporte sigue ahí', v_n = 1
    and exists (select 1 from public.vehicle_transport where vehicle_id = v_veh), 'filas=' || v_n);
  delete from public.vehicle_transport where vehicle_id = v_veh;  -- postgres, vehículo en la papelera: no rechaza
  perform pg_temp.f35_assert('control: la limpieza como postgres de un vehículo en la papelera no se rechaza', not exists (select 1 from public.vehicle_transport where vehicle_id = v_veh), 'quedó la fila');

  insert into public.vehicles (lot, name, created_by, current_state_id, vin, current_lead_id)
  values ('LEAK-F35-CASC', 'LEAK-PROBE F35 cascada', v_owner, v_us1, 'F35VIN0003', v_lead) returning id into v_veh_lead;
  insert into public.vehicle_transport (vehicle_id, carrier_company_id, origin_port_id, destination_port_id) values (v_veh_lead, v_co1, v_pscratch, v_p2);
  insert into public.vehicle_documents (vehicle_id, document_type_id, status, storage_path, filename, mime_type)
  values (v_veh_lead, v_doc_t, 'approved', v_veh_lead || '/f35.pdf', 'a.pdf', 'application/pdf');
  begin
    delete from public.ports where id = v_pscratch;
    perform pg_temp.f35_assert('control: borrar un puerto en uso (ON DELETE SET NULL) pasa aunque la fase lo pida: no es «vaciar desde la propia entidad»',
      exists (select 1 from public.vehicle_transport where vehicle_id = v_veh_lead and origin_port_id is null), 'origin_port_id no quedó NULL');
  exception when others then
    raise notice 'LEAK|FAIL|F35|borrar un puerto en uso se rechazó: % %', sqlstate, sqlerrm;
  end;
  begin
    delete from public.vehicles where id = v_veh_lead;
    select count(*) into v_n from public.vehicle_transport where vehicle_id = v_veh_lead;
    perform pg_temp.f35_assert('control: borrar un vehículo en una fase que lo pide arrastra su transporte y sus documentos (el CASCADE no se rechaza)', v_n = 0
      and not exists (select 1 from public.vehicle_documents where vehicle_id = v_veh_lead), 'quedaron filas');
  exception when others then
    raise notice 'LEAK|FAIL|F35|el CASCADE de un vehículo se rechazó: % %', sqlstate, sqlerrm;
  end;

  -- ───────── ea5 (China) ─────────
  insert into public.china_unit_states (name, sort_order, is_initial) values ('LEAK-PROBE F35 China pide', 9952, true) returning id into v_cs1;
  insert into public.china_unit_states (name, sort_order) values ('LEAK-PROBE F35 China libre', 9953) returning id into v_cs2;
  insert into public.china_unit_state_transitions (from_state_id, to_state_id) values (v_cs1, v_cs2);
  insert into public.china_unit_state_requirements (state_id, kind, field_key, is_blocking)
  select v_cs1, 'field', k, true from unnest(array['unit.vin', 'unit.carrier', 'unit.destination_port']) k;
  insert into public.china_document_types (name) values ('LEAK-PROBE F35 factura') returning id into v_cdt;
  insert into public.china_unit_state_requirements (state_id, kind, document_type_id, min_files, is_blocking) values (v_cs1, 'document', v_cdt, 1, true);
  insert into public.china_units (id, model_label, client_name, current_state_id, vin) values (v_cu1_id, 'LEAK-PROBE F35 unidad pide', 'cliente', v_cs1, 'F35CVIN1') returning id into v_cu1;
  insert into public.china_units (id, model_label, client_name, current_state_id, vin) values (v_cu2_id, 'LEAK-PROBE F35 unidad libre', 'cliente', v_cs2, 'F35CVIN2') returning id into v_cu2;
  insert into public.china_unit_transport (unit_id, container_number, carrier_company_id, origin_port_id, destination_port_id)
  values (v_cu1, 'LEAK-F35-CONT', v_co1, v_p1, v_p2), (v_cu2, 'LEAK-F35-CONT', v_co1, v_p1, v_p2);
  insert into public.china_unit_documents (unit_id, document_type_id, status, storage_path, filename, mime_type)
  values (v_cu1, v_cdt, 'approved', 'china/' || v_cu1 || '/f35.pdf', 'f.pdf', 'application/pdf') returning id into v_cdoc;

  foreach v_actor in array v_actors loop
    v_who := case when v_actor = v_owner then 'dueño' else 'admin' end;
    perform pg_temp.f35_reject('ea5 [' || v_who || '] vaciar el puerto de destino desde la ficha se rechaza nombrando la unidad (modelo y VIN), la fase y el dato', v_actor,
      format('update public.china_unit_transport set destination_port_id = null where unit_id = %L', v_cu1),
      array['«LEAK-PROBE F35 unidad pide» (VIN F35CVIN1)', 'LEAK-PROBE F35 China pide', 'el dato Puerto de destino']);
    perform pg_temp.f35_reject('ea5 [' || v_who || '] el VIN de la unidad no se vacía', v_actor,
      format('update public.china_units set vin = null where id = %L', v_cu1), array['VIN', 'LEAK-PROBE F35 China pide']);
    perform pg_temp.f35_reject('ea5 [' || v_who || '] el contenedor entero con un campo en null se rechaza nombrando la unidad que la fase obliga', v_actor,
      format('select public.set_china_container_transport(%L, %L::jsonb, %L)', 'LEAK-F35-CONT', '{"destination_port_id": null}',
             (select max(updated_at) from public.china_unit_transport where container_number = 'LEAK-F35-CONT')),
      array['«LEAK-PROBE F35 unidad pide»', 'Puerto de destino']);
    perform pg_temp.f35_reject('x2 China [' || v_who || '] borrar el único documento que la fase exige se rechaza', v_actor,
      format('select public.delete_china_unit_document(%L)', v_cdoc), array['el documento LEAK-PROBE F35 factura (quedaría en 0 de 1)', 'LEAK-PROBE F35 China pide']);
  end loop;
  select count(*) into v_n from public.china_unit_transport where container_number = 'LEAK-F35-CONT' and destination_port_id = v_p2;
  perform pg_temp.f35_assert('ea5: tras el rechazo del contenedor NINGUNA unidad quedó escrita (la libre, que se procesa primero, también conserva el destino)', v_n = 2, 'unidades con destino intacto=' || v_n);
  perform pg_temp.f35_ok('control: cambiar el puerto de destino por otro pasa (cambiar no es vaciar)', v_owner,
    format('update public.china_unit_transport set destination_port_id = %L where unit_id = %L', v_p3, v_cu1));
  perform pg_temp.f35_ok('control: el contenedor entero cambia de naviera sin vaciar nada', v_owner,
    format('select public.set_china_container_transport(%L, %L::jsonb, %L)', 'LEAK-F35-CONT', jsonb_build_object('carrier_company_id', v_co2),
           (select max(updated_at) from public.china_unit_transport where container_number = 'LEAK-F35-CONT')));
  perform pg_temp.f35_ok('control: vaciar un dato que la fase NO pide (booking) en el contenedor entero pasa', v_owner,
    format('select public.set_china_container_transport(%L, %L::jsonb, %L)', 'LEAK-F35-CONT', '{"booking_reference": null}',
           (select max(updated_at) from public.china_unit_transport where container_number = 'LEAK-F35-CONT')));
  perform pg_temp.f35_ok('control: la unidad pasa de fase por change_china_unit_state (el cambio de fase no es «vaciar»)', v_owner,
    format('select public.change_china_unit_state(%L, %L)', v_cu1, v_cs2));
  perform pg_temp.f35_ok('control: ya en la fase libre, vaciar el destino pasa', v_owner,
    format('update public.china_unit_transport set destination_port_id = null where unit_id = %L', v_cu1));

  -- ───────── ra5 (Repuestos) ─────────
  insert into public.part_states (name, sort_order, is_initial) values ('LEAK-PROBE F35 Repuesto pide', 9954, true) returning id into v_ps1;
  insert into public.part_states (name, sort_order) values ('LEAK-PROBE F35 Repuesto libre', 9955) returning id into v_ps2;
  insert into public.part_state_transitions (from_state_id, to_state_id) values (v_ps1, v_ps2);
  insert into public.part_state_requirements (state_id, kind, field_key, is_blocking)
  select v_ps1, 'field', k, true from unnest(array['item.carrier', 'item.container_number', 'item.supplier', 'project.client_paid']) k;
  insert into public.part_document_types (name) values ('LEAK-PROBE F35 comprobante') returning id into v_pdt;
  insert into public.part_state_requirements (state_id, kind, document_type_id, min_files, is_blocking) values (v_ps1, 'document', v_pdt, 1, true);

  insert into public.part_projects (vehicle_label, client_name, kind, created_by) values ('LEAK-PROBE F35 suelta', 'cliente', 'loose_sale', v_owner) returning id into v_proj_loose;
  insert into public.part_projects (vehicle_id, vehicle_label, client_name, created_by) values (v_veh_free, 'LEAK-PROBE F35 con vehículo', 'cliente', v_owner) returning id into v_proj_free;
  insert into public.part_projects (vehicle_id, vehicle_label, client_name, created_by) values (v_veh_empty, 'LEAK-PROBE F35 vehículo vacío', 'cliente', v_owner) returning id into v_proj_empty;

  -- i1: transporte propio, completo. i2: viaja con el vehículo (que tiene el dato). i3: propio, en el proyecto del vehículo SIN transporte.
  -- i4: propio, en el proyecto del vehículo CON transporte. i5 y i6: propios, para stock y para el cambio de fase.
  insert into public.part_items (project_id, description, current_state_id, supplier_company_id, carrier_company_id, origin_port_id, destination_port_id, container_number, created_by)
  values (v_proj_loose, 'LEAK-PROBE F35 i1', v_ps1, v_co1, v_co1, v_p1, v_p2, 'F35-C1', v_owner) returning id into v_i1;
  insert into public.part_items (project_id, description, current_state_id, supplier_company_id, transport_follows, created_by)
  values (v_proj_free, 'LEAK-PROBE F35 i2', v_ps1, v_co1, 'vehicle', v_owner) returning id into v_i2;
  insert into public.part_items (project_id, description, current_state_id, supplier_company_id, carrier_company_id, origin_port_id, destination_port_id, container_number, created_by)
  values (v_proj_empty, 'LEAK-PROBE F35 i3', v_ps1, v_co1, v_co1, v_p1, v_p2, 'F35-C3', v_owner) returning id into v_i3;
  insert into public.part_items (project_id, description, current_state_id, supplier_company_id, carrier_company_id, origin_port_id, destination_port_id, container_number, created_by)
  values (v_proj_free, 'LEAK-PROBE F35 i4', v_ps1, v_co1, v_co1, v_p1, v_p2, 'F35-C4', v_owner) returning id into v_i4;
  insert into public.part_items (project_id, description, current_state_id, supplier_company_id, carrier_company_id, origin_port_id, destination_port_id, container_number, created_by)
  values (v_proj_loose, 'LEAK-PROBE F35 i5', v_ps1, v_co1, v_co1, v_p1, v_p2, 'F35-C5', v_owner) returning id into v_i5;
  insert into public.part_items (project_id, description, current_state_id, supplier_company_id, carrier_company_id, origin_port_id, destination_port_id, container_number, created_by)
  values (v_proj_loose, 'LEAK-PROBE F35 i6', v_ps1, v_co1, v_co1, v_p1, v_p2, 'F35-C6', v_owner) returning id into v_i6;
  insert into public.part_item_documents (item_id, document_type_id, status, storage_path, filename, mime_type)
  values (v_i1, v_pdt, 'approved', 'parts/x/' || v_i1 || '/f35.pdf', 'p.pdf', 'application/pdf') returning id into v_pdoc;

  foreach v_actor in array v_actors loop
    v_who := case when v_actor = v_owner then 'dueño' else 'admin' end;
    perform pg_temp.f35_reject('ra5 [' || v_who || '] vaciar el contenedor propio del repuesto se rechaza nombrando el repuesto, la fase y «Contenedor»', v_actor,
      format('update public.part_items set container_number = null where id = %L', v_i1),
      array['LEAK-PROBE F35 i1', 'LEAK-PROBE F35 Repuesto pide', 'el dato Contenedor']);
    perform pg_temp.f35_reject('ra5 [' || v_who || '] vaciar la naviera y el proveedor a la vez nombra los dos', v_actor,
      format('update public.part_items set carrier_company_id = null, supplier_company_id = null where id = %L', v_i1),
      array['los datos Naviera, Proveedor']);
    perform pg_temp.f35_reject('ra5 [' || v_who || '] pasar «Viaja con el vehículo» cuando el vehículo NO tiene el dato (es el propio repuesto el que lo vacía) se rechaza', v_actor,
      format('update public.part_items set transport_follows = %L where id = %L', 'vehicle', v_i3),
      array['LEAK-PROBE F35 i3', 'Naviera']);
    perform pg_temp.f35_reject('x2 Repuestos [' || v_who || '] borrar el comprobante que la fase exige se rechaza', v_actor,
      format('select public.delete_part_item_document(%L)', v_pdoc),
      array['el documento LEAK-PROBE F35 comprobante (quedaría en 0 de 1)', 'LEAK-PROBE F35 Repuesto pide']);
  end loop;
  select count(*) into v_n from public.part_items where id = v_i1 and container_number = 'F35-C1' and carrier_company_id = v_co1 and supplier_company_id = v_co1;
  perform pg_temp.f35_assert('ra5: tras los rechazos el repuesto está intacto', v_n = 1, 'filas=' || v_n);
  select count(*) into v_n from public.part_items where id = v_i3 and transport_follows = 'own' and container_number = 'F35-C3';
  perform pg_temp.f35_assert('ra5: el repuesto que no pudo viajar con el vehículo conserva su transporte propio', v_n = 1, 'filas=' || v_n);

  perform pg_temp.f35_ok('control: cambiar el contenedor y el proveedor por otros pasa', v_owner,
    format('update public.part_items set container_number = %L, supplier_company_id = %L where id = %L', 'F35-C1B', v_co2, v_i1));
  perform pg_temp.f35_ok('control: pasar «Viaja con el vehículo» cuando el vehículo SÍ tiene el dato pasa', v_owner,
    format('update public.part_items set transport_follows = %L where id = %L', 'vehicle', v_i4));
  perform pg_temp.f35_ok('control: un repuesto que no pide la descripción ni la nota la edita sin tocar la regla', v_owner,
    format('update public.part_items set notes = %L where id = %L', 'n', v_i1));
  perform pg_temp.f35_ok('control: el requisito project.client_paid (un hecho del proyecto, no un dato del repuesto) no frena la edición del repuesto', v_owner,
    format('update public.part_items set quantity = 2 where id = %L', v_i1));
  perform pg_temp.f35_ok('control: el repuesto pasa de fase por change_part_item_state con el dato y el comprobante en regla (el cambio de fase no es «vaciar»)', v_owner,
    format('select public.change_part_item_state(%L, %L)', v_i6, v_ps2));

  -- El transporte HEREDADO que vacía otro flujo no se bloquea: el vehículo (sin requisitos) pierde su naviera y el repuesto que viaja
  -- con él (i2, en una fase que la pide) se queda sin ella. Es H3.
  perform pg_temp.f35_ok('ra5 (heredado): vaciar el transporte DEL VEHÍCULO, del que depende el repuesto que viaja con él, pasa (queda fuera de regla, H3)', v_owner,
    format('update public.vehicle_transport set carrier_company_id = null where vehicle_id = %L', v_veh_free));
  select count(*) into v_n from public.part_item_transport where item_id = v_i2 and source = 'usa' and carrier_company_id is null;
  perform pg_temp.f35_assert('ra5 (heredado): el repuesto sigue en su fase, ahora con la naviera sin dato', v_n = 1
    and exists (select 1 from public.part_items where id = v_i2 and current_state_id = v_ps1), 'filas=' || v_n);
  perform pg_temp.f35_ok('control: y ya fuera de regla el repuesto se sigue editando (sólo se mira lo que se cumplía)', v_owner,
    format('update public.part_items set notes = %L where id = %L', 'sigue editable', v_i2));

  -- Un repuesto EN STOCK está fuera del flujo.
  perform pg_temp.f35_ok('control: pasar un repuesto a stock pasa', v_owner, format('select public.mark_part_item_surplus(%L, %L)', v_i5, 'sobrante F35'));
  perform pg_temp.f35_ok('control: en stock sus datos se vacían (fuera del flujo, como lo trata la espera)', v_owner,
    format('update public.part_items set carrier_company_id = null, container_number = null where id = %L', v_i5));

  perform pg_temp.f35_assert('la base no guardó nada: ningún snapshot pendiente quedó en la sesión',
    coalesce(nullif(current_setting('phase_keep.v_' || replace(v_veh::text, '-', ''), true), ''), '-') = '-', 'quedó un snapshot pendiente');
end;
$$;

reset role;
drop function pg_temp.f35_try(uuid, text);
drop function pg_temp.f35_reject(text, uuid, text, text[]);
drop function pg_temp.f35_ok(text, uuid, text);
drop function pg_temp.f35_assert(text, boolean, text);

-- ═══ F36 · H3: quiénes están «fuera de regla», sin contar ni nombrar lo que quien mira no ve ═══
-- 20261005100000 (docs/auditoria-coherencia.md, H3). Cuatro riesgos:
--   1. el lector es SECURITY DEFINER (los evaluadores de dato no los puede llamar authenticated): que NOMBRE o CUENTE entidades
--      que quien mira no ve (USA: por vehículo, can_access_vehicle_logistics; China: china.unit.read; Repuestos:
--      parts.project.read), incluso pidiéndolas por id, o que su «cuántos quedarían» las cuente;
--   2. que sirva de ORÁCULO: que devuelva un valor (VIN, contenedor, naviera) en vez de nombres y etiquetas, o que
--      authenticated pueda llamar a un evaluador interno suelto, o que anon llame a cualquiera de los seis;
--   3. que muestre lo que no se evalúa: un vehículo en la papelera, un repuesto en stock, un requisito project.*;
--   4. que no muestre a quien SÍ está fuera de regla (el control: cada actor ve exactamente lo suyo).
create function pg_temp.f36_as(p_actor uuid, p_sql text) returns jsonb
language plpgsql as $f$
declare
  v_res jsonb;
begin
  perform set_config('request.jwt.claims', format('{"sub":"%s","role":"authenticated"}', p_actor), true);
  execute 'set local role authenticated';
  begin
    execute 'select coalesce(jsonb_agg(to_jsonb(r)), ''[]''::jsonb) from (' || p_sql || ') r' into v_res;
  exception when others then
    execute 'reset role';
    return jsonb_build_object('error', sqlstate || '|' || sqlerrm);
  end;
  execute 'reset role';
  return v_res;
end $f$;

create function pg_temp.f36_denied(p_role text, p_actor uuid, p_sql text) returns text
language plpgsql as $f$
begin
  if p_actor is not null then
    perform set_config('request.jwt.claims', format('{"sub":"%s","role":"authenticated"}', p_actor), true);
  end if;
  execute 'set local role ' || p_role;
  begin
    execute p_sql;
    execute 'reset role';
    return 'ok';
  exception when others then
    execute 'reset role';
    return sqlstate;
  end;
end $f$;

create function pg_temp.f36_assert(p_label text, p_cond boolean, p_detail text) returns void
language plpgsql as $f$
begin
  if coalesce(p_cond, false) then
    raise notice 'LEAK|PASS|F36|%', p_label;
  else
    raise notice 'LEAK|FAIL|F36|% — %', p_label, p_detail;
  end if;
end $f$;

do $$
declare
  v_owner  constant uuid := '00000000-0000-0000-0000-000000000001';
  v_admin  constant uuid := '00000000-0000-0000-0000-000000000002';
  v_adv_a  constant uuid := '00000000-0000-0000-0000-000000000003';  -- crea un vehículo: lo ve
  v_adv_b  constant uuid := '00000000-0000-0000-0000-000000000004';  -- sin nada: no ve ninguno; + parts.project.read
  v_adv_c  constant uuid := '00000000-0000-0000-0000-000000000005';  -- + china.unit.read
  v_doc_t  constant uuid := 'e1000000-0000-0000-0000-000000000002';
  v_co uuid; v_role_parts uuid; v_role_china uuid; v_batch uuid;
  v_us uuid; v_v_adv uuid; v_v_own uuid; v_v_trash uuid; v_v_ok uuid;
  v_cs uuid; v_cu_miss uuid; v_cu_ok uuid;
  v_ps uuid; v_proj uuid; v_i_miss uuid; v_i_ok uuid; v_i_stock uuid;
  v_r jsonb;
  v_fn text;
  v_res text;
  v_bad text := '';
begin
  reset role;
  -- Los bloques de arriba corren en la MISMA transacción y dejan roles aditivos en estos tres asesores: se parte de cero (todo se
  -- deshace al final), para medir lo que ve un asesor «pelado» y no el residuo de otro bloque.
  delete from public.user_roles
   where user_id in (v_adv_a, v_adv_b, v_adv_c)
     and role_id in (select id from public.roles where not is_system);
  select id into v_co from public.contact_companies order by name limit 1;
  insert into public.roles (key, name, is_system, sort_order) values ('leak_f36_parts', 'LEAK-PROBE F36 repuestos', false, 990) returning id into v_role_parts;
  insert into public.role_permissions (role_id, permission_key) values (v_role_parts, 'parts.project.read');
  insert into public.user_roles (user_id, role_id, is_primary) values (v_adv_b, v_role_parts, false);
  insert into public.roles (key, name, is_system, sort_order) values ('leak_f36_china', 'LEAK-PROBE F36 China', false, 991) returning id into v_role_china;
  insert into public.role_permissions (role_id, permission_key) values (v_role_china, 'china.unit.read');
  insert into public.user_roles (user_id, role_id, is_primary) values (v_adv_c, v_role_china, false);

  -- ───────── USA: dos vehículos fuera de regla (uno del asesor A, uno del dueño), uno en regla y uno en la papelera ─────────
  insert into public.vehicle_states (name, sort_order, created_by) values ('LEAK-PROBE F36 USA', 9960, v_owner) returning id into v_us;
  insert into public.vehicle_state_requirements (state_id, kind, field_key, is_blocking) values (v_us, 'field', 'transport.carrier', true);
  insert into public.vehicle_state_requirements (state_id, kind, document_type_id, min_files, is_blocking) values (v_us, 'document', v_doc_t, 1, true);
  insert into public.vehicles (lot, name, created_by, current_state_id, vin) values ('LEAK-F36-A', 'LEAK-PROBE F36 del asesor', v_adv_a, v_us, 'F36VIN-A') returning id into v_v_adv;
  insert into public.vehicles (lot, name, created_by, current_state_id, vin) values ('LEAK-F36-O', 'LEAK-PROBE F36 del dueño', v_owner, v_us, 'F36VIN-O') returning id into v_v_own;
  insert into public.vehicles (lot, name, created_by, current_state_id) values ('LEAK-F36-OK', 'LEAK-PROBE F36 en regla', v_owner, v_us) returning id into v_v_ok;
  insert into public.vehicles (lot, name, created_by, current_state_id) values ('LEAK-F36-T', 'LEAK-PROBE F36 papelera', v_owner, v_us) returning id into v_v_trash;
  insert into public.vehicle_transport (vehicle_id, carrier_company_id, container_number) values (v_v_ok, v_co, 'F36-SECRET-CONT');
  insert into public.vehicle_documents (vehicle_id, document_type_id, status) values (v_v_ok, v_doc_t, 'approved');
  insert into public.trash_batches (kind, note, created_by, purge_after) values ('single', 'LEAK-PROBE F36', v_owner, now() + interval '30 days') returning id into v_batch;
  update public.vehicles set deleted_at = now(), deleted_by = v_owner, trash_batch_id = v_batch where id = v_v_trash;

  -- El dueño y el admin ven los dos fuera de regla —y sólo ésos— con lo que les falta, por etiqueta.
  v_r := pg_temp.f36_as(v_owner, format('select vehicle_name, missing_fields, missing_docs, total from public.vehicle_out_of_rule(%L::uuid) order by vehicle_name', v_us));
  perform pg_temp.f36_assert('USA [dueño] ve los dos vehículos fuera de regla, con la naviera y el documento que les faltan',
    jsonb_array_length(v_r) = 2
    and v_r -> 0 ->> 'vehicle_name' = 'LEAK-PROBE F36 del asesor' and v_r -> 1 ->> 'vehicle_name' = 'LEAK-PROBE F36 del dueño'
    and v_r -> 0 -> 'missing_fields' = '["Naviera"]'::jsonb and jsonb_array_length(v_r -> 0 -> 'missing_docs') = 1
    and (v_r -> 0 ->> 'total')::int = 2, v_r::text);
  v_r := pg_temp.f36_as(v_admin, format('select vehicle_name from public.vehicle_out_of_rule(%L::uuid) order by vehicle_name', v_us));
  perform pg_temp.f36_assert('USA [admin] ve los mismos dos', jsonb_array_length(v_r) = 2, v_r::text);
  perform pg_temp.f36_assert('USA: el vehículo en regla y el de la papelera no figuran',
    not exists (select 1 from jsonb_array_elements(pg_temp.f36_as(v_owner, format('select vehicle_name from public.vehicle_out_of_rule(%L::uuid)', v_us))) e
                 where e ->> 'vehicle_name' in ('LEAK-PROBE F36 en regla', 'LEAK-PROBE F36 papelera')), 'figuró uno que no corresponde');

  -- El asesor A ve el SUYO y nada más, y el total es el de lo que ve (no cuenta el del dueño).
  v_r := pg_temp.f36_as(v_adv_a, format('select vehicle_name, total from public.vehicle_out_of_rule(%L::uuid)', v_us));
  perform pg_temp.f36_assert('USA [asesor A] ve sólo el vehículo que registró, y su total no cuenta el que no ve',
    jsonb_array_length(v_r) = 1 and v_r -> 0 ->> 'vehicle_name' = 'LEAK-PROBE F36 del asesor' and (v_r -> 0 ->> 'total')::int = 1, v_r::text);
  -- Un asesor sin ninguno no ve ninguno, ni pidiéndolos por id (no sirve de oráculo por id).
  v_r := pg_temp.f36_as(v_adv_b, format('select vehicle_name from public.vehicle_out_of_rule(%L::uuid)', v_us));
  perform pg_temp.f36_assert('USA [asesor B] sin acceso a ninguno: ninguna fila', jsonb_array_length(v_r) = 0, v_r::text);
  v_r := pg_temp.f36_as(v_adv_b, format('select vehicle_name from public.vehicle_out_of_rule(null, array[%L::uuid, %L::uuid])', v_v_own, v_v_adv));
  perform pg_temp.f36_assert('USA [asesor B] pedirlos por id tampoco los nombra', jsonb_array_length(v_r) = 0, v_r::text);
  v_r := pg_temp.f36_as(v_adv_a, format('select vehicle_name from public.vehicle_out_of_rule(null, array[%L::uuid])', v_v_own));
  perform pg_temp.f36_assert('USA [asesor A] pedir por id el vehículo de OTRO no lo nombra', jsonb_array_length(v_r) = 0, v_r::text);

  -- «Cuántos quedarían»: sólo cuenta lo que quien mira ve (el vehículo de la papelera no cuenta para nadie).
  v_r := pg_temp.f36_as(v_owner, format('select checked, unmet from public.vehicle_requirement_impact(%L::uuid, ''field'', ''transport.carrier'')', v_us));
  perform pg_temp.f36_assert('USA [dueño] «cuántos quedarían»: 3 vivos en la fase, 2 sin naviera (la papelera no cuenta)',
    (v_r -> 0 ->> 'checked')::int = 3 and (v_r -> 0 ->> 'unmet')::int = 2, v_r::text);
  v_r := pg_temp.f36_as(v_adv_a, format('select checked, unmet from public.vehicle_requirement_impact(%L::uuid, ''field'', ''transport.carrier'')', v_us));
  perform pg_temp.f36_assert('USA [asesor A] «cuántos quedarían»: 1 de 1 (no cuenta los que no ve)',
    (v_r -> 0 ->> 'checked')::int = 1 and (v_r -> 0 ->> 'unmet')::int = 1, v_r::text);
  v_r := pg_temp.f36_as(v_adv_b, format('select checked, unmet from public.vehicle_requirement_impact(%L::uuid, ''field'', ''transport.carrier'')', v_us));
  perform pg_temp.f36_assert('USA [asesor B] «cuántos quedarían»: 0 de 0',
    (v_r -> 0 ->> 'checked')::int = 0 and (v_r -> 0 ->> 'unmet')::int = 0, v_r::text);

  -- Etiquetas y nombres, nunca un valor: ni el VIN ni el contenedor ni la naviera aparecen.
  v_r := pg_temp.f36_as(v_owner, format('select * from public.vehicle_out_of_rule(%L::uuid)', v_us));
  perform pg_temp.f36_assert('USA: lo que devuelve no trae ningún valor (ni el VIN, ni el contenedor, ni la naviera)',
    position('F36VIN' in v_r::text) = 0 and position('F36-SECRET' in v_r::text) = 0 and position(v_co::text in v_r::text) = 0, 'apareció un valor');

  -- ───────── China: sin china.unit.read ninguna fila; con parts.project.read sola tampoco; con china.unit.read, la suya ─────────
  insert into public.china_unit_states (name, sort_order, created_by) values ('LEAK-PROBE F36 China', 9960, v_owner) returning id into v_cs;
  insert into public.china_unit_state_requirements (state_id, kind, field_key, is_blocking) values (v_cs, 'field', 'unit.carrier', true);
  insert into public.china_units (model_label, client_name, current_state_id, created_by, vin) values ('LEAK-PROBE F36 U sin naviera', 'Cliente F36', v_cs, v_owner, 'F36VIN-CU') returning id into v_cu_miss;
  insert into public.china_units (model_label, client_name, current_state_id, created_by) values ('LEAK-PROBE F36 U en regla', 'Cliente F36', v_cs, v_owner) returning id into v_cu_ok;
  insert into public.china_unit_transport (unit_id, carrier_company_id) values (v_cu_ok, v_co);

  v_r := pg_temp.f36_as(v_owner, format('select model_label, missing_fields from public.china_unit_out_of_rule(%L::uuid)', v_cs));
  perform pg_temp.f36_assert('China [dueño] ve la unidad sin naviera y no la que está en regla',
    jsonb_array_length(v_r) = 1 and v_r -> 0 ->> 'model_label' = 'LEAK-PROBE F36 U sin naviera' and v_r -> 0 -> 'missing_fields' = '["Naviera"]'::jsonb, v_r::text);
  v_r := pg_temp.f36_as(v_adv_a, format('select model_label from public.china_unit_out_of_rule(%L::uuid)', v_cs));
  perform pg_temp.f36_assert('China [asesor sin china.unit.read] ninguna fila', jsonb_array_length(v_r) = 0, v_r::text);
  v_r := pg_temp.f36_as(v_adv_b, format('select model_label from public.china_unit_out_of_rule(null, array[%L::uuid])', v_cu_miss));
  perform pg_temp.f36_assert('China [asesor con SÓLO parts.project.read] no la ve ni por id (sus documentos no los lee)', jsonb_array_length(v_r) = 0, v_r::text);
  v_r := pg_temp.f36_as(v_adv_c, format('select model_label from public.china_unit_out_of_rule(%L::uuid)', v_cs));
  perform pg_temp.f36_assert('China [asesor con china.unit.read] ve la suya', jsonb_array_length(v_r) = 1, v_r::text);
  v_r := pg_temp.f36_as(v_adv_a, format('select checked, unmet from public.china_unit_requirement_impact(%L::uuid, ''field'', ''unit.carrier'')', v_cs));
  perform pg_temp.f36_assert('China [sin la clave] «cuántos quedarían»: 0 de 0', (v_r -> 0 ->> 'checked')::int = 0 and (v_r -> 0 ->> 'unmet')::int = 0, v_r::text);
  v_r := pg_temp.f36_as(v_owner, format('select checked, unmet from public.china_unit_requirement_impact(%L::uuid, ''field'', ''unit.carrier'')', v_cs));
  perform pg_temp.f36_assert('China [dueño] «cuántos quedarían»: 1 de 2', (v_r -> 0 ->> 'checked')::int = 2 and (v_r -> 0 ->> 'unmet')::int = 1, v_r::text);

  -- ───────── Repuestos: sin parts.project.read ninguna fila; con ella, sólo los item.* y sin el stock ─────────
  insert into public.part_states (name, sort_order, created_by) values ('LEAK-PROBE F36 Repuesto', 9960, v_owner) returning id into v_ps;
  insert into public.part_state_requirements (state_id, kind, field_key, is_blocking) values (v_ps, 'field', 'item.carrier', true), (v_ps, 'field', 'project.client_paid', true);
  insert into public.part_projects (vehicle_label, client_name, created_by) values ('LEAK-PROBE F36 proyecto', 'Cliente F36', v_owner) returning id into v_proj;
  insert into public.part_items (project_id, description, current_state_id, created_by) values (v_proj, 'LEAK-PROBE F36 i sin naviera', v_ps, v_owner) returning id into v_i_miss;
  insert into public.part_items (project_id, description, current_state_id, created_by, carrier_company_id) values (v_proj, 'LEAK-PROBE F36 i en regla', v_ps, v_owner, v_co) returning id into v_i_ok;
  insert into public.part_items (project_id, description, current_state_id, created_by, surplus_at, surplus_note) values (v_proj, 'LEAK-PROBE F36 i en stock', v_ps, v_owner, now(), 'F36') returning id into v_i_stock;

  v_r := pg_temp.f36_as(v_owner, format('select description, missing_fields from public.part_item_out_of_rule(%L::uuid)', v_ps));
  perform pg_temp.f36_assert('Repuestos [dueño] ve el repuesto sin naviera con SÓLO «Naviera» (el project.client_paid y el stock no se evalúan)',
    jsonb_array_length(v_r) = 1 and v_r -> 0 ->> 'description' = 'LEAK-PROBE F36 i sin naviera' and v_r -> 0 -> 'missing_fields' = '["Naviera"]'::jsonb, v_r::text);
  v_r := pg_temp.f36_as(v_adv_a, format('select description from public.part_item_out_of_rule(%L::uuid)', v_ps));
  perform pg_temp.f36_assert('Repuestos [asesor sin parts.project.read] ninguna fila', jsonb_array_length(v_r) = 0, v_r::text);
  v_r := pg_temp.f36_as(v_adv_a, format('select description from public.part_item_out_of_rule(null, array[%L::uuid])', v_i_miss));
  perform pg_temp.f36_assert('Repuestos [asesor sin la clave] no lo ve ni por id', jsonb_array_length(v_r) = 0, v_r::text);
  v_r := pg_temp.f36_as(v_adv_b, format('select description from public.part_item_out_of_rule(%L::uuid)', v_ps));
  perform pg_temp.f36_assert('Repuestos [asesor con parts.project.read] ve el suyo', jsonb_array_length(v_r) = 1, v_r::text);
  v_r := pg_temp.f36_as(v_adv_a, format('select checked, unmet from public.part_item_requirement_impact(%L::uuid, ''field'', ''item.carrier'')', v_ps));
  perform pg_temp.f36_assert('Repuestos [sin la clave] «cuántos quedarían»: 0 de 0', (v_r -> 0 ->> 'checked')::int = 0 and (v_r -> 0 ->> 'unmet')::int = 0, v_r::text);
  v_r := pg_temp.f36_as(v_owner, format('select checked, unmet from public.part_item_requirement_impact(%L::uuid, ''field'', ''item.carrier'')', v_ps));
  perform pg_temp.f36_assert('Repuestos [dueño] «cuántos quedarían»: 1 de 2 (el stock no cuenta)', (v_r -> 0 ->> 'checked')::int = 2 and (v_r -> 0 ->> 'unmet')::int = 1, v_r::text);
  v_r := pg_temp.f36_as(v_owner, format('select checked, unmet from public.part_item_requirement_impact(%L::uuid, ''field'', ''project.client_paid'')', v_ps));
  perform pg_temp.f36_assert('Repuestos: un requisito project.* como candidato no se evalúa (0 quedan afuera)', (v_r -> 0 ->> 'unmet')::int = 0, v_r::text);

  -- ───────── Ni anon ni una cuenta cualquiera llaman lo que no es suyo ─────────
  foreach v_fn in array array[
    'public.vehicle_out_of_rule()', 'public.china_unit_out_of_rule()', 'public.part_item_out_of_rule()',
    'public.vehicle_requirement_impact(null, ''field'')', 'public.china_unit_requirement_impact(null, ''field'')', 'public.part_item_requirement_impact(null, ''field'')'] loop
    v_res := pg_temp.f36_denied('anon', null, 'select * from ' || v_fn);
    if v_res <> '42501' then
      v_bad := v_bad || ' ' || v_fn || '(anon)=' || v_res;
    end if;
  end loop;
  perform pg_temp.f36_assert('anon no ejecuta ninguno de los seis lectores', v_bad = '', v_bad);

  v_bad := '';
  foreach v_fn in array array[
    format('public._vehicle_out_of_rule_missing(%L::uuid)', v_v_own),
    format('public._china_unit_out_of_rule_missing(%L::uuid)', v_cu_miss),
    format('public._part_item_out_of_rule_missing(%L::uuid)', v_i_miss),
    format('public._vehicle_requirement_unmet(%L::uuid, ''field'', ''transport.carrier'', null, 1, null, null)', v_v_own),
    format('public._china_unit_requirement_unmet(%L::uuid, ''field'', ''unit.carrier'', null, 1, null, null)', v_cu_miss),
    format('public._part_item_requirement_unmet(%L::uuid, ''field'', ''item.carrier'', null, 1, null, null)', v_i_miss),
    format('public._vehicle_doc_matching_count(%L::uuid, %L::uuid, null)', v_v_own, v_doc_t),
    'public._doc_requirement_shortfall(''x'', 0, 1, null, null)'] loop
    v_res := pg_temp.f36_denied('authenticated', v_owner, 'select * from ' || v_fn);
    if v_res <> '42501' then
      v_bad := v_bad || ' ' || split_part(v_fn, '(', 1) || '(dueño)=' || v_res;
    end if;
  end loop;
  perform pg_temp.f36_assert('ni el dueño llama a un evaluador interno suelto: no hay oráculo', v_bad = '', v_bad);
end;
$$;

reset role;
drop function pg_temp.f36_as(uuid, text);
drop function pg_temp.f36_denied(text, uuid, text);
drop function pg_temp.f36_assert(text, boolean, text);

-- ═══ F37 · H15: la identidad, la papelera, la subasta, el lead y la vitrina de un vehículo USA no se escriben por la API ═══
-- 20261005110000 (docs/auditoria-coherencia.md, H15). Cuatro riesgos:
--   1. que `authenticated` recupere el privilegio de UPDATE o de INSERT sobre alguna de las 13 columnas cerradas
--      (`id`, `created_by`, `deleted_at`, `deleted_by`, `trash_batch_id`, `auction_auto_state_id`, `auction_processed_at`,
--      `current_lead_id`, `is_public`, `public_highlight`, `public_slug`, `public_price_usd`, `public_price_note`);
--   2. que un PATCH las escriba —el dueño, el admin o el asesor que creó el vehículo—, también con el MISMO valor
--      (el privilegio se chequea contra el SET, no contra el cambio), y también la papelera forjada a mano
--      (`deleted_at` + `trash_batch_id` juntos, que el CHECK `vehicles_trash_pair_chk` deja pasar);
--   3. que un INSERT las nazca escritas (menos `created_by`, que sí manda el alta y la política exige `= auth.uid()`);
--   4. que se haya roto lo que funciona por la pantalla: el alta, la edición, el precio público recalculado por PATCH,
--      la vitrina y el precio por sus RPC, el vínculo con el lead, y la papelera entera (la vista previa con el aviso de
--      repuestos en curso, mandar, restaurar y purgar).
-- Los tres actores son los de la auditoría. Cada rechazo se mide como los tres; cada control, como quien lo hace en la pantalla.
create function pg_temp.f37_try(p_actor uuid, p_sql text) returns text
language plpgsql as $f$
begin
  perform set_config('request.jwt.claims', format('{"sub":"%s","role":"authenticated"}', p_actor), true);
  execute 'set local role authenticated';
  begin
    execute p_sql;
    execute 'reset role';
    return 'ok';
  exception when others then
    execute 'reset role';
    return sqlstate;
  end;
end $f$;

create function pg_temp.f37_assert(p_what text, p_ok boolean, p_detail text default '') returns void
language plpgsql as $f$
begin
  if p_ok then
    raise notice 'LEAK|PASS|F37|%', p_what;
  else
    raise notice 'LEAK|FAIL|F37|%', p_what || case when p_detail = '' then '' else ': ' || p_detail end;
  end if;
end $f$;

do $$
declare
  v_owner  constant uuid := '00000000-0000-0000-0000-000000000001';
  v_admin  constant uuid := '00000000-0000-0000-0000-000000000002';
  v_adv    constant uuid := '00000000-0000-0000-0000-000000000005';
  v_actors uuid[] := array[v_owner, v_admin, v_adv];
  v_actor  uuid;
  v_closed_upd text[] := array['id', 'created_by', 'deleted_at', 'deleted_by', 'trash_batch_id', 'auction_auto_state_id',
    'auction_processed_at', 'current_lead_id', 'is_public', 'public_highlight', 'public_slug', 'public_price_usd', 'public_price_note'];
  v_closed_ins text[] := array['id', 'deleted_at', 'deleted_by', 'trash_batch_id', 'auction_auto_state_id',
    'auction_processed_at', 'current_lead_id', 'is_public', 'public_highlight', 'public_slug', 'public_price_usd', 'public_price_note'];
  v_open_upd text[] := array['name', 'lot', 'color', 'image_url', 'sale_status', 'updated_by', 'public_price_from_usd',
    'public_price_to_usd', 'public_price_version_id', 'public_price_blue', 'public_price_official', 'public_price_at'];
  v_open_ins text[] := array['name', 'lot', 'color', 'image_url', 'created_by', 'current_state_id', 'updated_by', 'public_price_from_usd'];
  v_veh    uuid;
  v_veh2   uuid;
  v_lead   uuid;
  v_state  uuid;
  v_batch  uuid;
  v_batch2 uuid;
  v_proj   uuid;
  v_ps     uuid;
  v_res    jsonb;
  v_st     text;
  v_bad    text;
  v_n      bigint;
  v_set    text;
  v_col    text;
  v_stmt   text;
  v_tag    text;
begin
  reset role;
  select id into v_lead from public.leads order by id limit 1;
  select id into v_state from public.vehicle_states order by sort_order limit 1;
  insert into public.vehicles (lot, name, created_by) values ('LEAK-PROBE F37', 'LEAK-PROBE F37', v_adv) returning id into v_veh;
  insert into public.trash_batches (kind, created_by, purge_after) values ('single', v_owner, now() + interval '30 days') returning id into v_batch;

  -- 1. Privilegios: ninguna cerrada, ni por UPDATE ni (las que no manda el alta) por INSERT; las abiertas siguen abiertas.
  select string_agg(c || ':UPDATE', ', ') into v_bad from unnest(v_closed_upd) c
   where has_column_privilege('authenticated', 'public.vehicles', c, 'UPDATE');
  v_bad := concat_ws(', ', v_bad, (select string_agg(c || ':INSERT', ', ') from unnest(v_closed_ins) c
    where has_column_privilege('authenticated', 'public.vehicles', c, 'INSERT')));
  perform pg_temp.f37_assert('authenticated no tiene UPDATE de las 13 columnas cerradas ni INSERT de las 12 que no escribe el alta', coalesce(v_bad, '') = '', v_bad);
  select string_agg(c, ', ') into v_bad from unnest(v_open_upd) c
   where not has_column_privilege('authenticated', 'public.vehicles', c, 'UPDATE');
  v_bad := concat_ws(' / ', v_bad, (select string_agg(c || ':INSERT', ', ') from unnest(v_open_ins) c
    where not has_column_privilege('authenticated', 'public.vehicles', c, 'INSERT')));
  perform pg_temp.f37_assert('control: lo que la edición, las fotos, el precio recalculado y el alta escriben sigue abierto', coalesce(v_bad, '') = '', v_bad);

  -- 2. PATCH de cada columna cerrada (y la papelera forjada, y el mismo valor), como los tres actores.
  v_bad := '';
  foreach v_actor in array v_actors loop
    foreach v_set in array array[
      'id = gen_random_uuid()',
      'id = id',
      format('created_by = %L', v_actor),
      'created_by = created_by',
      'deleted_at = now()',
      format('deleted_by = %L', v_actor),
      format('trash_batch_id = %L', v_batch),
      format('deleted_at = now(), deleted_by = %L, trash_batch_id = %L', v_actor, v_batch),
      format('auction_auto_state_id = %L', v_state),
      'auction_processed_at = now()',
      format('current_lead_id = %L', v_lead),
      'is_public = false',
      'is_public = is_public',
      'public_highlight = true',
      'public_slug = ''f37-forjado''',
      'public_price_usd = 1',
      'public_price_note = ''f37'''] loop
      v_st := pg_temp.f37_try(v_actor, format('update public.vehicles set %s where id = %L', v_set, v_veh));
      if v_st <> '42501' then
        v_bad := v_bad || format(' %s:[%s]=%s', right(v_actor::text, 1), v_set, v_st);
      end if;
    end loop;
  end loop;
  perform pg_temp.f37_assert('el PATCH de cada columna cerrada da 42501 para el dueño, el admin y el asesor creador (también con el mismo valor y con la papelera forjada)', v_bad = '', v_bad);
  select count(*) into v_n from public.vehicles
   where id = v_veh and created_by = v_adv and deleted_at is null and deleted_by is null and trash_batch_id is null
     and auction_auto_state_id is null and auction_processed_at is null and current_lead_id is null
     and is_public and not public_highlight and public_price_usd is null and public_price_note is null
     and public_slug is distinct from 'f37-forjado';
  perform pg_temp.f37_assert('los PATCH rechazados no dejaron nada escrito', v_n = 1, 'filas intactas=' || v_n);

  -- 3. INSERT que nace con cada columna cerrada escrita; y con created_by de otro (la política).
  v_bad := '';
  foreach v_actor in array v_actors loop
    foreach v_col in array v_closed_ins loop
      v_stmt := format('insert into public.vehicles (lot, name, created_by, %I) values (%L, %L, %L, %s)',
        v_col, 'LEAK-PROBE F37 ins ' || right(v_actor::text, 1) || v_col, 'LEAK-PROBE F37 ins', v_actor,
        case v_col
          when 'id' then 'gen_random_uuid()'
          when 'deleted_at' then 'now()'
          when 'deleted_by' then quote_literal(v_actor)
          when 'trash_batch_id' then quote_literal(v_batch)
          when 'auction_auto_state_id' then quote_literal(v_state)
          when 'auction_processed_at' then 'now()'
          when 'current_lead_id' then quote_literal(v_lead)
          when 'is_public' then 'false'
          when 'public_highlight' then 'true'
          when 'public_slug' then '''f37-forjado'''
          when 'public_price_usd' then '1'
          else '''f37''' end);
      v_st := pg_temp.f37_try(v_actor, v_stmt);
      if v_st <> '42501' then
        v_bad := v_bad || format(' %s:%s=%s', right(v_actor::text, 1), v_col, v_st);
      end if;
    end loop;
  end loop;
  perform pg_temp.f37_assert('un INSERT que escribe una columna cerrada da 42501 para el dueño, el admin y el asesor', v_bad = '', v_bad);
  select count(*) into v_n from public.vehicles where lot like 'LEAK-PROBE F37 ins%';
  perform pg_temp.f37_assert('ningún vehículo nació con una columna cerrada escrita', v_n = 0, v_n || ' nacieron');
  v_st := pg_temp.f37_try(v_adv, format('insert into public.vehicles (lot, name, created_by) values (%L, %L, %L)',
    'LEAK-PROBE F37 otro', 'LEAK-PROBE F37 otro', v_owner));
  perform pg_temp.f37_assert('created_by tiene que ser quien inserta: el asesor no da de alta a nombre del dueño (42501 de la política)', v_st = '42501', v_st);

  -- 4. Control: el alta y la edición por la pantalla, y el precio recalculado por PATCH, como cada actor.
  v_bad := '';
  foreach v_actor in array v_actors loop
    v_tag := right(v_actor::text, 1);
    v_st := pg_temp.f37_try(v_actor, format($q$insert into public.vehicles (lot, name, created_by, vin, year, color, image_url, sale_status, buy_now_price, platform, current_state_id)
      values (%L, %L, %L, 'F37VIN%s', 2020, 'rojo', 'https://x', 'UNKNOWN', 1000, 'copart', null)$q$, 'LEAK-PROBE F37 alta ' || v_tag, 'LEAK-PROBE F37 alta', v_actor, v_tag));
    if v_st <> 'ok' then v_bad := v_bad || format(' %s:alta=%s', v_tag, v_st); end if;
  end loop;
  select count(*) into v_n from public.vehicles
   where lot like 'LEAK-PROBE F37 alta %' and deleted_at is null and deleted_by is null and trash_batch_id is null
     and current_lead_id is null and auction_processed_at is null and auction_auto_state_id is null and is_public and not public_highlight
     and public_slug is not null;
  if v_n <> 3 then v_bad := v_bad || format(' altas-con-sus-DEFAULT=%s', v_n); end if;
  foreach v_actor in array v_actors loop
    v_tag := right(v_actor::text, 1);
    v_st := pg_temp.f37_try(v_actor, format('update public.vehicles set name = %L, color = %L, image_url = %L, updated_by = %L where id = %L',
      'LEAK-PROBE F37 editado', 'azul', 'https://y', v_actor, v_veh));
    if v_st <> 'ok' then v_bad := v_bad || format(' %s:edición=%s', v_tag, v_st); end if;
    v_st := pg_temp.f37_try(v_actor, format('update public.vehicles set public_price_from_usd = 1000, public_price_to_usd = 1200, public_price_version_id = null, public_price_blue = 10, public_price_official = 7, public_price_at = now() where id = %L', v_veh));
    if v_st <> 'ok' then v_bad := v_bad || format(' %s:precio-por-PATCH=%s', v_tag, v_st); end if;
  end loop;
  perform pg_temp.f37_assert('control: el alta (sus columnas, con los DEFAULT de lo cerrado), la edición y el precio recalculado por PATCH siguen funcionando', v_bad = '', v_bad);

  -- 5. Control: la vitrina y el precio público por sus RPC (DEFINER: no pasan por el GRANT), y el vínculo con el lead.
  perform pg_temp.f37_try(v_owner, format($q$select public.set_vehicle_showcase('usa', %L, '{"is_public":false,"public_highlight":true,"public_price_usd":123,"public_price_note":"nota"}'::jsonb)$q$, v_veh));
  select count(*) into v_n from public.vehicles where id = v_veh and not is_public and public_highlight and public_price_usd = 123 and public_price_note = 'nota';
  perform pg_temp.f37_assert('control: set_vehicle_showcase escribe is_public, public_highlight, public_price_usd y public_price_note', v_n = 1, 'filas=' || v_n);
  perform pg_temp.f37_try(v_owner, format($q$select public.apply_vehicle_public_price('usa', %L, 2000, 2400, null, 10, 7)$q$, v_veh));
  select count(*) into v_n from public.vehicles where id = v_veh and public_price_from_usd = 2000 and public_price_to_usd = 2400 and public_price_blue = 10 and public_price_official = 7;
  perform pg_temp.f37_assert('control: apply_vehicle_public_price escribe el rango y los dos tipos de cambio', v_n = 1, 'filas=' || v_n);
  v_st := pg_temp.f37_try(v_owner, format('select public.link_vehicle_to_lead(%L::uuid, %L::uuid, null)', v_veh, v_lead));
  select count(*) into v_n from public.vehicles where id = v_veh and current_lead_id = v_lead;
  perform pg_temp.f37_assert('control: link_vehicle_to_lead vincula el vehículo al lead', v_st = 'ok' and v_n = 1, v_st || ' filas=' || v_n);
  v_st := pg_temp.f37_try(v_owner, format('select public.unlink_vehicle_from_lead(%L::uuid, null)', v_veh));
  select count(*) into v_n from public.vehicles where id = v_veh and current_lead_id is null;
  perform pg_temp.f37_assert('control: unlink_vehicle_from_lead lo desvincula', v_st = 'ok' and v_n = 1, v_st || ' filas=' || v_n);

  -- 6. Control: la papelera entera. Un repuesto en curso para que la vista previa traiga su aviso.
  select id into v_ps from public.part_states where not is_final and not is_initial order by sort_order limit 1;
  if v_ps is null then
    insert into public.part_states (name, sort_order, created_by) values ('LEAK-PROBE F37 en curso', 9901, v_owner) returning id into v_ps;
  end if;
  insert into public.part_projects (vehicle_id, vehicle_label, client_name, created_by)
  values (v_veh, 'LEAK-PROBE F37', 'Cliente F37', v_owner) returning id into v_proj;
  insert into public.part_items (project_id, description, current_state_id, created_by)
  values (v_proj, 'Parachoque F37', v_ps, v_owner);

  perform set_config('request.jwt.claims', format('{"sub":"%s","role":"authenticated"}', v_owner), true);
  execute 'set local role authenticated';
  v_res := public.trash_preview(jsonb_build_array(jsonb_build_object('origin', 'usa', 'id', v_veh)));
  reset role;
  perform pg_temp.f37_assert('control: la vista previa de la papelera trae el aviso de repuestos en curso',
    exists (select 1 from jsonb_array_elements(v_res -> 'roots' -> 0 -> 'warnings') w where w ->> 'code' = 'repuestos_en_curso'), left(v_res::text, 200));

  perform set_config('request.jwt.claims', format('{"sub":"%s","role":"authenticated"}', v_owner), true);
  execute 'set local role authenticated';
  v_res := public.trash_vehicles(jsonb_build_array(jsonb_build_object('origin', 'usa', 'id', v_veh)), 'single', 'F37', true, null);
  reset role;
  v_batch2 := (v_res ->> 'batch_id')::uuid;
  select count(*) into v_n from public.vehicles
   where id = v_veh and deleted_at is not null and deleted_by = v_owner and trash_batch_id = v_batch2 and current_lead_id is null;
  perform pg_temp.f37_assert('control: trash_vehicles manda el vehículo a la papelera (deleted_at, deleted_by, trash_batch_id)', v_n = 1, 'filas=' || v_n);

  perform set_config('request.jwt.claims', format('{"sub":"%s","role":"authenticated"}', v_owner), true);
  execute 'set local role authenticated';
  perform public.trash_restore(v_batch2);
  reset role;
  select count(*) into v_n from public.vehicles
   where id = v_veh and deleted_at is null and deleted_by is null and trash_batch_id is null;
  perform pg_temp.f37_assert('control: trash_restore lo restaura y vacía las tres columnas', v_n = 1, 'filas=' || v_n);

  perform set_config('request.jwt.claims', format('{"sub":"%s","role":"authenticated"}', v_owner), true);
  execute 'set local role authenticated';
  v_res := public.trash_vehicles(jsonb_build_array(jsonb_build_object('origin', 'usa', 'id', v_veh)), 'single', 'F37', true, null);
  v_batch2 := (v_res ->> 'batch_id')::uuid;
  perform public.trash_purge_batch(v_batch2);
  reset role;
  perform pg_temp.f37_assert('control: trash_purge_batch purga el vehículo', not exists (select 1 from public.vehicles where id = v_veh));

  -- El asesor creador manda a la papelera su propio vehículo limpio (lo que su pantalla le deja).
  insert into public.vehicles (lot, name, created_by) values ('LEAK-PROBE F37 2', 'LEAK-PROBE F37 2', v_adv) returning id into v_veh2;
  perform set_config('request.jwt.claims', format('{"sub":"%s","role":"authenticated"}', v_adv), true);
  execute 'set local role authenticated';
  v_st := 'ok';
  begin
    v_res := public.trash_vehicles(jsonb_build_array(jsonb_build_object('origin', 'usa', 'id', v_veh2)), 'single', 'F37', false, null);
  exception when others then v_st := sqlstate || ' ' || sqlerrm;
  end;
  reset role;
  select count(*) into v_n from public.vehicles where id = v_veh2 and deleted_at is not null and deleted_by = v_adv and trash_batch_id is not null;
  perform pg_temp.f37_assert('control: el asesor creador manda a la papelera su propio vehículo', v_st = 'ok' and v_n = 1, v_st || ' filas=' || v_n);
end;
$$;

reset role;
drop function pg_temp.f37_try(uuid, text);
drop function pg_temp.f37_assert(text, boolean, text);

-- ═══ F38 · H9: el contenedor sólo se asigna en las fases que lo permiten, en los tres flujos ═══
-- 20261005120000 (docs/auditoria-coherencia.md, H9; sondas b3, eb1, eb3 y rb1). Cinco riesgos:
--   1. b3 / eb1 / rb1: que, por la API, se pueda PONER, CAMBIAR o VACIAR el contenedor (y en USA la referencia de embarque) de una
--      entidad cuya fase tiene la marca apagada, en los tres flujos y por cada camino (UPDATE, upsert, DELETE de la fila, el
--      contenedor entero de China, «Viaja con el vehículo» en Repuestos);
--   2. que la regla frene lo que NO tiene que frenar: lo mismo de siempre (un upsert con el mismo contenedor), lo que no es el
--      contenedor (naviera, notas), el transporte HEREDADO que cambia el vehículo, un repuesto en stock,
--      el cambio de fase, el CASCADE, y todo lo de las fases con la marca encendida;
--   3. que rechazar escriba algo a medias (el contenedor entero de China: ninguna unidad queda escrita);
--   4. quién enciende y apaga la marca (set_phase_container_window: la clave de configurar las fases de cada flujo, PT409, sin
--      cambio no audita) y que nadie la escriba por el PATCH de la tabla sin esa clave;
--   5. que el valor inicial sea «se puede»: ninguna fase que ya existía quedó apagada, y la columna nace en true.
-- Cada caso se mide como el dueño y como el admin (los rechazos) y como el dueño (lo que debe pasar).
create function pg_temp.f38_try(p_actor uuid, p_sql text) returns text
language plpgsql as $f$
begin
  if p_actor is not null then
    perform set_config('request.jwt.claims', format('{"sub":"%s","role":"authenticated"}', p_actor), true);
    execute 'set local role authenticated';
  end if;
  begin
    execute p_sql;
    execute 'reset role';
    return 'ok';
  exception when others then
    execute 'reset role';
    return sqlstate || '|' || sqlerrm;
  end;
end $f$;

-- Rechazo: 23514 y el mensaje trae TODAS las piezas (entidad, fase, lo que se intentó, «se conserva», «No se guardó»).
create function pg_temp.f38_reject(p_label text, p_actor uuid, p_sql text, p_needles text[]) returns void
language plpgsql as $f$
declare
  v_res text := pg_temp.f38_try(p_actor, p_sql);
  v_miss text;
begin
  select string_agg(n, ' / ') into v_miss from unnest(p_needles) n where position(n in coalesce(v_res, '')) = 0;
  if left(v_res, 6) = '23514|' and v_miss is null then
    raise notice 'LEAK|PASS|F38|%', p_label;
  else
    raise notice 'LEAK|FAIL|F38|% — respuesta: % (faltó: %)', p_label, v_res, coalesce(v_miss, '—');
  end if;
end $f$;

create function pg_temp.f38_ok(p_label text, p_actor uuid, p_sql text) returns void
language plpgsql as $f$
declare
  v_res text := pg_temp.f38_try(p_actor, p_sql);
begin
  if v_res = 'ok' then
    raise notice 'LEAK|PASS|F38|%', p_label;
  else
    raise notice 'LEAK|FAIL|F38|% — respuesta: %', p_label, v_res;
  end if;
end $f$;

-- Un SQLSTATE puntual (para la RPC de la marca: 42501, 22023, 23503, PT409).
create function pg_temp.f38_state(p_label text, p_actor uuid, p_sql text, p_sqlstate text) returns void
language plpgsql as $f$
declare
  v_res text := pg_temp.f38_try(p_actor, p_sql);
begin
  if left(v_res, length(p_sqlstate) + 1) = p_sqlstate || '|' then
    raise notice 'LEAK|PASS|F38|%', p_label;
  else
    raise notice 'LEAK|FAIL|F38|% — esperaba %, respuesta: %', p_label, p_sqlstate, v_res;
  end if;
end $f$;

create function pg_temp.f38_assert(p_label text, p_cond boolean, p_detail text) returns void
language plpgsql as $f$
begin
  if coalesce(p_cond, false) then
    raise notice 'LEAK|PASS|F38|%', p_label;
  else
    raise notice 'LEAK|FAIL|F38|% — %', p_label, p_detail;
  end if;
end $f$;

do $$
declare
  v_owner  constant uuid := '00000000-0000-0000-0000-000000000001';
  v_admin  constant uuid := '00000000-0000-0000-0000-000000000002';
  v_adv    constant uuid := '00000000-0000-0000-0000-000000000003';
  v_actors uuid[] := array[v_owner, v_admin];
  v_actor  uuid;
  v_who    text;
  v_co1 uuid; v_co2 uuid;
  v_p1 uuid; v_p2 uuid;
  v_n bigint;
  v_rows bigint;
  -- USA
  v_us_off uuid; v_us_on uuid;
  v_va uuid; v_vb uuid; v_vc uuid; v_vd uuid; v_vnew uuid; v_vgone uuid; v_vtrash uuid;
  -- China
  v_cs_off uuid; v_cs_on uuid;
  v_cu1_id constant uuid := 'f3800000-0000-4000-8000-000000000001';
  v_cu2_id constant uuid := 'f3800000-0000-4000-8000-000000000002';
  v_cu3_id constant uuid := 'f3800000-0000-4000-8000-000000000003';
  v_cu4_id constant uuid := 'f3800000-0000-4000-8000-000000000004';
  v_cu5_id constant uuid := 'f3800000-0000-4000-8000-000000000005';
  v_cu1 uuid; v_cu2 uuid; v_cu3 uuid; v_cu4 uuid; v_cu5 uuid;
  -- Repuestos
  v_ps_off uuid; v_ps_on uuid;
  v_proj_loose uuid; v_proj_veh uuid; v_proj_vempty uuid;
  v_ia uuid; v_ib uuid; v_ic uuid; v_id uuid; v_ie uuid; v_if uuid; v_ig uuid; v_ih uuid;
  v_veh_with uuid; v_veh_empty uuid;
  v_audit_before bigint;
begin
  reset role;
  select id into v_co1 from public.contact_companies order by name limit 1;
  select id into v_co2 from public.contact_companies order by name offset 1 limit 1;
  select id into v_p1 from public.ports order by name limit 1;
  select id into v_p2 from public.ports order by name offset 1 limit 1;

  -- ───────── 5. El valor inicial: «se puede» en toda fase que ya existía ─────────
  perform pg_temp.f38_assert('valor inicial: la columna nace en true en las tres tablas de fases',
    (select count(*) from information_schema.columns
      where table_schema = 'public' and column_name = 'allows_container_assignment'
        and table_name in ('vehicle_states', 'china_unit_states', 'part_states')
        and column_default = 'true' and is_nullable = 'NO') = 3,
    'faltó la columna, su DEFAULT true o su NOT NULL en alguna de las tres');
  perform pg_temp.f38_assert('valor inicial: ninguna fase que ya existía (la seed) quedó con la marca apagada',
    (select count(*) from public.vehicle_states where not allows_container_assignment)
    + (select count(*) from public.china_unit_states where not allows_container_assignment)
    + (select count(*) from public.part_states where not allows_container_assignment) = 0,
    'hay fases con la marca apagada antes de que nadie la toque');

  -- ───────── Fixtures (como postgres) ─────────
  -- USA: una fase «fuera» y una «dentro». va: en «fuera» con contenedor y referencia. vb: en «fuera», sin contenedor.
  -- vc: en «dentro». vd: en «fuera» y SIN fila de transporte.
  insert into public.vehicle_states (name, sort_order, created_by) values ('LEAK-PROBE F38 USA fuera', 9960, v_owner) returning id into v_us_off;
  insert into public.vehicle_states (name, sort_order, created_by) values ('LEAK-PROBE F38 USA dentro', 9961, v_owner) returning id into v_us_on;
  perform pg_temp.f38_assert('valor inicial: una fase nueva de USA nace con la marca encendida',
    (select allows_container_assignment from public.vehicle_states where id = v_us_off), 'nació apagada');
  insert into public.vehicles (lot, name, created_by, current_state_id) values ('LEAK-F38-A', 'LEAK-PROBE F38 vehículo A', v_owner, v_us_off) returning id into v_va;
  insert into public.vehicles (lot, name, created_by, current_state_id) values ('LEAK-F38-B', 'LEAK-PROBE F38 vehículo B', v_owner, v_us_off) returning id into v_vb;
  insert into public.vehicles (lot, name, created_by, current_state_id) values ('LEAK-F38-C', 'LEAK-PROBE F38 vehículo C', v_owner, v_us_on) returning id into v_vc;
  insert into public.vehicles (lot, name, created_by, current_state_id) values ('LEAK-F38-D', 'LEAK-PROBE F38 vehículo D', v_owner, v_us_off) returning id into v_vd;
  insert into public.vehicles (lot, name, created_by, current_state_id) values ('LEAK-F38-N', 'LEAK-PROBE F38 vehículo N', v_owner, v_us_on) returning id into v_vnew;
  insert into public.vehicles (lot, name, created_by, current_state_id) values ('LEAK-F38-T', 'LEAK-PROBE F38 vehículo T', v_owner, v_us_off) returning id into v_vtrash;
  insert into public.vehicles (lot, name, created_by, current_state_id) values ('LEAK-F38-G', 'LEAK-PROBE F38 vehículo G', v_owner, v_us_off) returning id into v_vgone;
  -- Con la marca encendida (como nace) el alta con contenedor pasa: la fixture no se frena a sí misma.
  insert into public.vehicle_transport (vehicle_id, carrier_company_id, container_number, booking_reference)
  values (v_va, v_co1, 'F38-USA-A', 'BK-F38-A');
  insert into public.vehicle_transport (vehicle_id, carrier_company_id) values (v_vb, v_co1);
  insert into public.vehicle_transport (vehicle_id, carrier_company_id, container_number, booking_reference)
  values (v_vc, v_co1, 'F38-USA-C', 'BK-F38-C');
  insert into public.vehicle_transport (vehicle_id, container_number) values (v_vgone, 'F38-USA-G'), (v_vtrash, 'F38-USA-T');

  -- La marca se apaga como la apaga la pantalla: con la RPC, como el dueño.
  perform set_config('request.jwt.claims', format('{"sub":"%s","role":"authenticated"}', v_owner), true);
  execute 'set local role authenticated';
  perform public.set_phase_container_window('usa', v_us_off, false, (select updated_at from public.vehicle_states where id = v_us_off));
  reset role;
  perform pg_temp.f38_assert('control: set_phase_container_window apagó la marca de la fase de USA',
    (select not allows_container_assignment from public.vehicle_states where id = v_us_off), 'sigue encendida');

  -- ───────── 1. USA ─────────
  foreach v_actor in array v_actors loop
    v_who := case when v_actor = v_owner then 'dueño' else 'admin' end;
    perform pg_temp.f38_reject('b3 [' || v_who || '] USA: cambiar el contenedor por UPDATE se rechaza nombrando el vehículo, la fase y lo que se conserva', v_actor,
      format('update public.vehicle_transport set container_number = %L where vehicle_id = %L', 'F38-OTRO', v_va),
      array['El vehículo «LEAK-PROBE F38 vehículo A» (lote LEAK-F38-A)', 'LEAK-PROBE F38 USA fuera', 'cambiar el contenedor', 'Lo que ya tiene se conserva', 'No se guardó el cambio']);
    perform pg_temp.f38_reject('b3 [' || v_who || '] USA: vaciar el contenedor se rechaza', v_actor,
      format('update public.vehicle_transport set container_number = null where vehicle_id = %L', v_va),
      array['LEAK-PROBE F38 USA fuera', 'vaciar el contenedor', 'No se guardó el cambio']);
    perform pg_temp.f38_reject('b3 [' || v_who || '] USA: poner un contenedor donde no había se rechaza', v_actor,
      format('update public.vehicle_transport set container_number = %L where vehicle_id = %L', 'F38-NUEVO', v_vb),
      array['LEAK-PROBE F38 USA fuera', 'poner el contenedor', 'No se guardó el cambio']);
    perform pg_temp.f38_reject('b3 [' || v_who || '] USA: la referencia de embarque también se cambia y se vacía sólo donde se puede', v_actor,
      format('update public.vehicle_transport set booking_reference = %L where vehicle_id = %L', 'BK-OTRA', v_va),
      array['LEAK-PROBE F38 USA fuera', 'cambiar la referencia (booking / BL)', 'No se guardó el cambio']);
    perform pg_temp.f38_reject('b3 [' || v_who || '] USA: vaciar la referencia de embarque se rechaza', v_actor,
      format('update public.vehicle_transport set booking_reference = null where vehicle_id = %L', v_va),
      array['vaciar la referencia (booking / BL)', 'No se guardó el cambio']);
    perform pg_temp.f38_reject('b3 [' || v_who || '] USA: el contenedor y la referencia a la vez nombran las dos cosas', v_actor,
      format('update public.vehicle_transport set container_number = %L, booking_reference = %L where vehicle_id = %L', 'F38-X', 'BK-X', v_va),
      array['cambiar el contenedor ni cambiar la referencia (booking / BL)']);
    perform pg_temp.f38_reject('b3 [' || v_who || '] USA: el upsert (lo que hace «Guardar» en la tarjeta) con OTRO contenedor se rechaza', v_actor,
      format('insert into public.vehicle_transport (vehicle_id, container_number) values (%L, %L) on conflict (vehicle_id) do update set container_number = excluded.container_number', v_va, 'F38-OTRO'),
      array['cambiar el contenedor', 'LEAK-PROBE F38 USA fuera']);
    perform pg_temp.f38_reject('b3 [' || v_who || '] USA: el alta de una fila de transporte con contenedor se rechaza', v_actor,
      format('insert into public.vehicle_transport (vehicle_id, container_number) values (%L, %L)', v_vd, 'F38-ALTA'),
      array['El vehículo «LEAK-PROBE F38 vehículo D»', 'poner el contenedor']);
    perform pg_temp.f38_reject('b3 [' || v_who || '] USA: borrar la fila que lleva el contenedor es vaciarlo y se rechaza', v_actor,
      format('delete from public.vehicle_transport where vehicle_id = %L', v_va),
      array['vaciar el contenedor', 'vaciar la referencia (booking / BL)']);
  end loop;
  select count(*) into v_n from public.vehicle_transport
   where vehicle_id = v_va and container_number = 'F38-USA-A' and booking_reference = 'BK-F38-A';
  perform pg_temp.f38_assert('USA: tras los rechazos lo que el vehículo ya tenía se conserva (contenedor y referencia)', v_n = 1, 'filas intactas=' || v_n);
  select count(*) into v_n from public.vehicle_transport where vehicle_id = v_vb and container_number is null;
  perform pg_temp.f38_assert('USA: y el que no tenía contenedor sigue sin él', v_n = 1, 'filas=' || v_n);
  select count(*) into v_n from public.vehicle_transport where vehicle_id = v_vd;
  perform pg_temp.f38_assert('USA: el alta rechazada no dejó la fila', v_n = 0, 'filas=' || v_n);

  perform pg_temp.f38_ok('control: en la fase que no deja, cambiar la naviera y las notas pasa (no es el contenedor)', v_owner,
    format('update public.vehicle_transport set carrier_company_id = %L, notes = %L where vehicle_id = %L', v_co2, 'nota F38', v_va));
  perform pg_temp.f38_ok('control: el upsert con el MISMO contenedor y la misma referencia pasa (reenviar el formulario no es un cambio)', v_owner,
    format('insert into public.vehicle_transport (vehicle_id, carrier_company_id, container_number, booking_reference) values (%L, %L, %L, %L) on conflict (vehicle_id) do update set carrier_company_id = excluded.carrier_company_id, container_number = excluded.container_number, booking_reference = excluded.booking_reference', v_va, v_co1, 'F38-USA-A', 'BK-F38-A'));
  perform pg_temp.f38_ok('control: el mismo contenedor con espacios de más (lo recortado es lo mismo) pasa', v_owner,
    format('update public.vehicle_transport set container_number = %L where vehicle_id = %L', '  F38-USA-A ', v_va));
  perform pg_temp.f38_ok('control: la fase que SÍ deja: poner, cambiar y vaciar el contenedor y la referencia pasan', v_owner,
    format('update public.vehicle_transport set container_number = %L, booking_reference = %L where vehicle_id = %L; update public.vehicle_transport set container_number = null, booking_reference = null where vehicle_id = %L', 'F38-C2', 'BK-C2', v_vc, v_vc));
  perform pg_temp.f38_ok('control: en la fase que deja se puede dar de alta la fila con contenedor', v_owner,
    format('insert into public.vehicle_transport (vehicle_id, container_number) values (%L, %L)', v_vnew, 'F38-ALTA-DENTRO'));

  -- El CASCADE de borrar el vehículo y la papelera no son «asignar contenedor» (corren dentro de otro trigger / sin fase viva).
  perform pg_temp.f38_ok('control: borrar el vehículo (el CASCADE a su transporte) pasa aunque su contenedor esté en una fase que no deja', null,
    format('delete from public.vehicles where id = %L', v_vgone));
  perform pg_temp.f38_ok('control: mandar a la papelera un vehículo con contenedor en una fase que no deja pasa', v_owner,
    format('select public.trash_vehicles(jsonb_build_array(jsonb_build_object(%L, %L, %L, %L)), %L, %L, true, null)', 'origin', 'usa', 'id', v_vtrash, 'single', 'F38'));

  -- Encender la marca desde la RPC levanta la restricción; apagarla la vuelve a poner.
  perform set_config('request.jwt.claims', format('{"sub":"%s","role":"authenticated"}', v_owner), true);
  execute 'set local role authenticated';
  perform public.set_phase_container_window('usa', v_us_off, true, null);
  reset role;
  perform pg_temp.f38_ok('control: con la marca encendida otra vez el contenedor del mismo vehículo se cambia', v_owner,
    format('update public.vehicle_transport set container_number = %L where vehicle_id = %L', 'F38-USA-A2', v_va));
  perform set_config('request.jwt.claims', format('{"sub":"%s","role":"authenticated"}', v_owner), true);
  execute 'set local role authenticated';
  perform public.set_phase_container_window('usa', v_us_off, false, null);
  reset role;
  perform pg_temp.f38_reject('apagarla otra vez vuelve a rechazar lo mismo', v_owner,
    format('update public.vehicle_transport set container_number = %L where vehicle_id = %L', 'F38-USA-A3', v_va),
    array['LEAK-PROBE F38 USA fuera', 'cambiar el contenedor']);

  -- ───────── 1. China ─────────
  insert into public.china_unit_states (name, sort_order, is_initial) values ('LEAK-PROBE F38 China fuera', 9962, true) returning id into v_cs_off;
  insert into public.china_unit_states (name, sort_order) values ('LEAK-PROBE F38 China dentro', 9963) returning id into v_cs_on;
  insert into public.china_unit_state_transitions (from_state_id, to_state_id) values (v_cs_off, v_cs_on);
  perform pg_temp.f38_assert('valor inicial: una fase nueva de China nace con la marca encendida',
    (select allows_container_assignment from public.china_unit_states where id = v_cs_off), 'nació apagada');
  -- cu1 y cu2 comparten contenedor (cu1 en «fuera», cu2 en «dentro»); cu3 sólo en «dentro»; cu4 en «fuera» sin contenedor;
  -- cu5 en «fuera» con su propio contenedor, para el borrado.
  insert into public.china_units (id, model_label, client_name, current_state_id, vin) values (v_cu1_id, 'LEAK-PROBE F38 unidad 1', 'cliente', v_cs_off, 'F38CVIN1') returning id into v_cu1;
  insert into public.china_units (id, model_label, client_name, current_state_id, vin) values (v_cu2_id, 'LEAK-PROBE F38 unidad 2', 'cliente', v_cs_on, 'F38CVIN2') returning id into v_cu2;
  insert into public.china_units (id, model_label, client_name, current_state_id, vin) values (v_cu3_id, 'LEAK-PROBE F38 unidad 3', 'cliente', v_cs_on, 'F38CVIN3') returning id into v_cu3;
  insert into public.china_units (id, model_label, client_name, current_state_id, vin) values (v_cu4_id, 'LEAK-PROBE F38 unidad 4', 'cliente', v_cs_off, null) returning id into v_cu4;
  insert into public.china_units (id, model_label, client_name, current_state_id, vin) values (v_cu5_id, 'LEAK-PROBE F38 unidad 5', 'cliente', v_cs_off, 'F38CVIN5') returning id into v_cu5;
  insert into public.china_unit_transport (unit_id, container_number, carrier_company_id, booking_reference)
  values (v_cu1, 'F38-CN-MIX', v_co1, 'BK-1'), (v_cu2, 'F38-CN-MIX', v_co1, 'BK-1'),
         (v_cu3, 'F38-CN-ON', v_co1, 'BK-3'), (v_cu5, 'F38-CN-5', v_co1, 'BK-5');
  insert into public.china_unit_transport (unit_id) values (v_cu4);

  perform set_config('request.jwt.claims', format('{"sub":"%s","role":"authenticated"}', v_owner), true);
  execute 'set local role authenticated';
  perform public.set_phase_container_window('china', v_cs_off, false, null);
  reset role;

  foreach v_actor in array v_actors loop
    v_who := case when v_actor = v_owner then 'dueño' else 'admin' end;
    perform pg_temp.f38_reject('eb1 [' || v_who || '] China: cambiar el contenedor de la unidad se rechaza nombrando la unidad (modelo y VIN) y la fase', v_actor,
      format('update public.china_unit_transport set container_number = %L where unit_id = %L', 'F38-OTRO', v_cu1),
      array['La unidad «LEAK-PROBE F38 unidad 1» (VIN F38CVIN1)', 'LEAK-PROBE F38 China fuera', 'cambiar el contenedor', 'Lo que ya tiene se conserva', 'No se guardó el cambio']);
    perform pg_temp.f38_reject('eb1 [' || v_who || '] China: vaciar el contenedor de la unidad se rechaza', v_actor,
      format('update public.china_unit_transport set container_number = null where unit_id = %L', v_cu1),
      array['LEAK-PROBE F38 China fuera', 'vaciar el contenedor', 'No se guardó el cambio']);
    perform pg_temp.f38_reject('eb1 [' || v_who || '] China: poner un contenedor donde no había se rechaza', v_actor,
      format('update public.china_unit_transport set container_number = %L where unit_id = %L', 'F38-NUEVO', v_cu4),
      array['La unidad «LEAK-PROBE F38 unidad 4»', 'poner el contenedor']);
    perform pg_temp.f38_reject('eb1 [' || v_who || '] China: el contenedor ENTERO con una unidad en una fase que no deja se rechaza nombrándola, y no escribe ninguna', v_actor,
      format('select public.set_china_container_transport(%L, %L::jsonb, %L)', 'F38-CN-MIX', jsonb_build_object('carrier_company_id', v_co2),
             (select max(updated_at) from public.china_unit_transport where container_number = 'F38-CN-MIX')),
      array['No se pudo editar el contenedor "F38-CN-MIX"', 'hay 1 unidad', '«LEAK-PROBE F38 unidad 1» (VIN F38CVIN1) en «LEAK-PROBE F38 China fuera»', 'No se cambió ninguna unidad', 'esa unidad']);
  end loop;
  select count(*) into v_n from public.china_unit_transport where container_number = 'F38-CN-MIX' and carrier_company_id = v_co1;
  perform pg_temp.f38_assert('eb1: tras el rechazo del contenedor entero NINGUNA unidad quedó escrita (la de la fase que sí deja, que se procesa después, tampoco)', v_n = 2, 'unidades intactas=' || v_n);
  select count(*) into v_n from public.audit_logs where action = 'china_container_transport_updated' and target_id in (v_cu1, v_cu2);
  perform pg_temp.f38_assert('eb1: el contenedor entero rechazado no dejó ninguna fila de auditoría', v_n = 0, 'filas=' || v_n);
  select count(*) into v_n from public.china_unit_transport where unit_id = v_cu1 and container_number = 'F38-CN-MIX';
  perform pg_temp.f38_assert('eb1: la unidad conserva su contenedor', v_n = 1, 'filas=' || v_n);

  perform pg_temp.f38_ok('control: en la fase que no deja, la naviera de la unidad se cambia (no es el contenedor)', v_owner,
    format('update public.china_unit_transport set carrier_company_id = %L where unit_id = %L', v_co2, v_cu1));
  -- Paso de Embarques (20261005140000, decisión del dueño posterior a H9): en China la referencia (booking / BL) también la
  -- gobierna la marca, como en USA. Antes este control la dejaba pasar.
  perform pg_temp.f38_reject('eb1 China: en la fase que no deja, cambiar la referencia (booking / BL) de la unidad se rechaza', v_owner,
    format('update public.china_unit_transport set booking_reference = %L where unit_id = %L', 'BK-NUEVO', v_cu1),
    array['La unidad «LEAK-PROBE F38 unidad 1» (VIN F38CVIN1)', 'LEAK-PROBE F38 China fuera', 'cambiar la referencia (booking / BL)', 'No se guardó el cambio']);
  perform pg_temp.f38_ok('control: el mismo contenedor con otro formato de espacios pasa', v_owner,
    format('update public.china_unit_transport set container_number = %L where unit_id = %L', ' F38-CN-MIX ', v_cu1));
  perform pg_temp.f38_ok('control: el contenedor entero cuyas unidades están TODAS en fases que dejan se edita', v_owner,
    format('select public.set_china_container_transport(%L, %L::jsonb, %L)', 'F38-CN-ON', jsonb_build_object('carrier_company_id', v_co2),
           (select max(updated_at) from public.china_unit_transport where container_number = 'F38-CN-ON')));
  perform pg_temp.f38_ok('control: la fase que SÍ deja: poner, cambiar y vaciar el contenedor de la unidad pasan', v_owner,
    format('update public.china_unit_transport set container_number = %L where unit_id = %L; update public.china_unit_transport set container_number = %L where unit_id = %L; update public.china_unit_transport set container_number = null where unit_id = %L', 'F38-CN-ON2', v_cu3, 'F38-CN-ON3', v_cu3, v_cu3));
  perform pg_temp.f38_ok('control: borrar la unidad (el CASCADE a su transporte) pasa aunque su contenedor esté en una fase que no deja', null,
    format('delete from public.china_units where id = %L', v_cu5));
  -- Mover la unidad a la fase que deja y reintentar el contenedor entero (lo que dice el mensaje: «pasá esa unidad a otra fase»).
  perform pg_temp.f38_ok('control: la unidad pasa de fase por change_china_unit_state (el cambio de fase no es asignar contenedor)', v_owner,
    format('select public.change_china_unit_state(%L, %L)', v_cu1, v_cs_on));
  perform pg_temp.f38_ok('control: y ahora el contenedor entero que se rechazaba se edita', v_owner,
    format('select public.set_china_container_transport(%L, %L::jsonb, %L)', 'F38-CN-MIX', jsonb_build_object('carrier_company_id', v_co2),
           (select max(updated_at) from public.china_unit_transport where container_number = 'F38-CN-MIX')));

  -- ───────── 1. Repuestos ─────────
  insert into public.part_states (name, sort_order, is_initial) values ('LEAK-PROBE F38 Repuesto fuera', 9964, true) returning id into v_ps_off;
  insert into public.part_states (name, sort_order) values ('LEAK-PROBE F38 Repuesto dentro', 9965) returning id into v_ps_on;
  insert into public.part_state_transitions (from_state_id, to_state_id) values (v_ps_off, v_ps_on);
  perform pg_temp.f38_assert('valor inicial: una fase nueva de Repuestos nace con la marca encendida',
    (select allows_container_assignment from public.part_states where id = v_ps_off), 'nació apagada');
  -- Dos vehículos del sistema, en la fase de USA que SÍ deja: uno con contenedor y otro sin.
  insert into public.vehicles (lot, name, created_by, current_state_id) values ('LEAK-F38-VW', 'LEAK-PROBE F38 vehículo con contenedor', v_owner, v_us_on) returning id into v_veh_with;
  insert into public.vehicles (lot, name, created_by, current_state_id) values ('LEAK-F38-VE', 'LEAK-PROBE F38 vehículo sin contenedor', v_owner, v_us_on) returning id into v_veh_empty;
  insert into public.vehicle_transport (vehicle_id, carrier_company_id, container_number) values (v_veh_with, v_co1, 'F38-VEH-W');
  insert into public.vehicle_transport (vehicle_id, carrier_company_id) values (v_veh_empty, v_co1);
  insert into public.part_projects (vehicle_label, client_name, kind, created_by) values ('LEAK-PROBE F38 suelta', 'cliente', 'loose_sale', v_owner) returning id into v_proj_loose;
  insert into public.part_projects (vehicle_id, vehicle_label, client_name, created_by) values (v_veh_with, 'LEAK-PROBE F38 con contenedor', 'cliente', v_owner) returning id into v_proj_veh;
  insert into public.part_projects (vehicle_id, vehicle_label, client_name, created_by) values (v_veh_empty, 'LEAK-PROBE F38 sin contenedor', 'cliente', v_owner) returning id into v_proj_vempty;
  -- ia: propio, con contenedor, en «fuera». ib: propio, sin contenedor, en «fuera». ic: propio, con contenedor, en «dentro».
  -- id: propio con contenedor, en el proyecto del vehículo CON contenedor, en «fuera» (para pasar «Viaja con el vehículo»).
  -- ie: propio SIN contenedor, en el proyecto del vehículo con contenedor, en «fuera» (poner por viajar con el vehículo).
  -- if: propio SIN contenedor, en el proyecto del vehículo SIN contenedor, en «fuera» (viajar no cambia nada).
  -- ig: viaja con el vehículo CON contenedor, en «fuera» (separarlo y el heredado). ih: propio con contenedor, en stock.
  insert into public.part_items (project_id, description, current_state_id, carrier_company_id, container_number, created_by)
  values (v_proj_loose, 'LEAK-PROBE F38 ia', v_ps_off, v_co1, 'F38-P-A', v_owner) returning id into v_ia;
  insert into public.part_items (project_id, description, current_state_id, created_by)
  values (v_proj_loose, 'LEAK-PROBE F38 ib', v_ps_off, v_owner) returning id into v_ib;
  insert into public.part_items (project_id, description, current_state_id, container_number, created_by)
  values (v_proj_loose, 'LEAK-PROBE F38 ic', v_ps_on, 'F38-P-C', v_owner) returning id into v_ic;
  insert into public.part_items (project_id, description, current_state_id, container_number, created_by)
  values (v_proj_veh, 'LEAK-PROBE F38 id', v_ps_off, 'F38-P-D', v_owner) returning id into v_id;
  insert into public.part_items (project_id, description, current_state_id, created_by)
  values (v_proj_veh, 'LEAK-PROBE F38 ie', v_ps_off, v_owner) returning id into v_ie;
  insert into public.part_items (project_id, description, current_state_id, created_by)
  values (v_proj_vempty, 'LEAK-PROBE F38 if', v_ps_off, v_owner) returning id into v_if;
  insert into public.part_items (project_id, description, current_state_id, transport_follows, created_by)
  values (v_proj_veh, 'LEAK-PROBE F38 ig', v_ps_off, 'vehicle', v_owner) returning id into v_ig;
  insert into public.part_items (project_id, description, current_state_id, container_number, created_by)
  values (v_proj_loose, 'LEAK-PROBE F38 ih', v_ps_off, 'F38-P-H', v_owner) returning id into v_ih;
  update public.part_items set surplus_at = now(), surplus_note = 'sobrante F38' where id = v_ih;

  perform set_config('request.jwt.claims', format('{"sub":"%s","role":"authenticated"}', v_owner), true);
  execute 'set local role authenticated';
  perform public.set_phase_container_window('parts', v_ps_off, false, null);
  reset role;

  foreach v_actor in array v_actors loop
    v_who := case when v_actor = v_owner then 'dueño' else 'admin' end;
    perform pg_temp.f38_reject('rb1 [' || v_who || '] Repuestos: cambiar el contenedor propio se rechaza nombrando el repuesto, su proyecto y la fase', v_actor,
      format('update public.part_items set container_number = %L where id = %L', 'F38-OTRO', v_ia),
      array['El repuesto «LEAK-PROBE F38 ia» (LEAK-PROBE F38 suelta)', 'LEAK-PROBE F38 Repuesto fuera', 'cambiar el contenedor', 'Lo que ya tiene se conserva', 'No se guardó el cambio']);
    perform pg_temp.f38_reject('rb1 [' || v_who || '] Repuestos: vaciar el contenedor propio se rechaza', v_actor,
      format('update public.part_items set container_number = null where id = %L', v_ia),
      array['LEAK-PROBE F38 Repuesto fuera', 'vaciar el contenedor']);
    perform pg_temp.f38_reject('rb1 [' || v_who || '] Repuestos: poner un contenedor donde no había se rechaza', v_actor,
      format('update public.part_items set container_number = %L where id = %L', 'F38-NUEVO', v_ib),
      array['LEAK-PROBE F38 Repuesto fuera', 'poner el contenedor']);
    perform pg_temp.f38_reject('rb1 [' || v_who || '] Repuestos: pasar «Viaja con el vehículo» CAMBIA el contenedor (el del vehículo reemplaza al propio) y lo gobierna la fase del repuesto', v_actor,
      format('update public.part_items set transport_follows = %L where id = %L', 'vehicle', v_id),
      array['El repuesto «LEAK-PROBE F38 id»', 'LEAK-PROBE F38 Repuesto fuera', 'cambiar el contenedor']);
    perform pg_temp.f38_reject('rb1 [' || v_who || '] Repuestos: pasar «Viaja con el vehículo» PONE el contenedor del vehículo donde el repuesto no tenía', v_actor,
      format('update public.part_items set transport_follows = %L where id = %L', 'vehicle', v_ie),
      array['LEAK-PROBE F38 ie', 'poner el contenedor']);
    perform pg_temp.f38_reject('rb1 [' || v_who || '] Repuestos: el alta de un repuesto con contenedor en la fase que no deja se rechaza', v_actor,
      format('insert into public.part_items (project_id, description, current_state_id, container_number) values (%L, %L, %L, %L)', v_proj_loose, 'LEAK-PROBE F38 nuevo', v_ps_off, 'F38-ALTA'),
      array['LEAK-PROBE F38 nuevo', 'poner el contenedor']);
  end loop;
  select count(*) into v_n from public.part_items where id = v_ia and container_number = 'F38-P-A';
  perform pg_temp.f38_assert('rb1: tras los rechazos el repuesto conserva su contenedor', v_n = 1, 'filas=' || v_n);
  select count(*) into v_n from public.part_items where id = v_id and transport_follows = 'own' and container_number = 'F38-P-D';
  perform pg_temp.f38_assert('rb1: el que no pudo viajar con el vehículo conserva el transporte propio', v_n = 1, 'filas=' || v_n);
  select count(*) into v_n from public.part_items where project_id = v_proj_loose and description = 'LEAK-PROBE F38 nuevo';
  perform pg_temp.f38_assert('rb1: el alta rechazada no dejó el repuesto', v_n = 0, 'filas=' || v_n);

  perform pg_temp.f38_ok('control: en la fase que no deja, la naviera y las notas del repuesto se cambian', v_owner,
    format('update public.part_items set carrier_company_id = %L, notes = %L where id = %L', v_co2, 'nota F38', v_ia));
  perform pg_temp.f38_ok('control: reenviar el mismo contenedor pasa', v_owner,
    format('update public.part_items set container_number = %L where id = %L', ' F38-P-A ', v_ia));
  perform pg_temp.f38_ok('control: pasar «Viaja con el vehículo» cuando el vehículo tampoco tiene contenedor no cambia nada y pasa', v_owner,
    format('update public.part_items set transport_follows = %L where id = %L', 'vehicle', v_if));
  perform pg_temp.f38_ok('control: SEPARAR del vehículo copia su contenedor: el repuesto sigue viendo el mismo y pasa', v_owner,
    format('update public.part_items set transport_follows = %L where id = %L', 'own', v_ig));
  select count(*) into v_n from public.part_item_transport where item_id = v_ig and container_number = 'F38-VEH-W' and source = 'own';
  perform pg_temp.f38_assert('control: el repuesto separado conserva el contenedor que traía (ahora propio)', v_n = 1, 'filas=' || v_n);
  perform pg_temp.f38_ok('control: el repuesto pasa de fase por change_part_item_state (el cambio de fase no es asignar contenedor)', v_owner,
    format('select public.change_part_item_state(%L, %L)', v_ib, v_ps_on));
  perform pg_temp.f38_ok('control: un repuesto EN STOCK está fuera del flujo: su contenedor se cambia aunque su fase no deje', v_owner,
    format('update public.part_items set container_number = %L where id = %L', 'F38-P-H2', v_ih));
  perform pg_temp.f38_ok('control: la fase que SÍ deja: poner, cambiar y vaciar el contenedor del repuesto pasan', v_owner,
    format('update public.part_items set container_number = %L where id = %L; update public.part_items set container_number = %L where id = %L; update public.part_items set container_number = null where id = %L', 'F38-P-C2', v_ic, 'F38-P-C3', v_ic, v_ic));

  -- El transporte HEREDADO que cambia el vehículo no lo frena la fase del repuesto (mismo criterio que H2): ie viaja ahora
  -- con el vehículo de v_proj_veh... se prueba con un repuesto nuevo que viaja con el vehículo, en la fase que no deja.
  insert into public.part_items (project_id, description, current_state_id, transport_follows, created_by)
  values (v_proj_veh, 'LEAK-PROBE F38 heredero', v_ps_on, 'vehicle', v_owner) returning id into v_ig;
  perform set_config('request.jwt.claims', format('{"sub":"%s","role":"authenticated"}', v_owner), true);
  execute 'set local role authenticated';
  perform public.set_phase_container_window('parts', v_ps_on, false, null);
  reset role;
  perform pg_temp.f38_ok('control: el vehículo cambia SU contenedor mientras el repuesto que viaja con él está en una fase que no deja: pasa (lo heredado no lo frena la fase del repuesto)', v_owner,
    format('update public.vehicle_transport set container_number = %L where vehicle_id = %L', 'F38-VEH-W2', v_veh_with));
  select count(*) into v_n from public.part_item_transport where item_id = v_ig and container_number = 'F38-VEH-W2' and source = 'usa';
  perform pg_temp.f38_assert('control: y el repuesto ve el contenedor nuevo del vehículo', v_n = 1, 'filas=' || v_n);
  perform pg_temp.f38_ok('control: el vehículo VACÍA su contenedor y el repuesto que viaja con él (en una fase que no deja) queda sin él: pasa', v_owner,
    format('update public.vehicle_transport set container_number = null where vehicle_id = %L', v_veh_with));

  -- ───────── 4. La RPC de la marca ─────────
  select count(*) into v_audit_before from public.audit_logs where action = 'state_updated' and target_id = v_us_on;
  perform pg_temp.f38_state('RPC: sin la clave de configurar las fases de USA, 42501', v_adv,
    format('select public.set_phase_container_window(%L, %L, false, null)', 'usa', v_us_on), '42501');
  perform pg_temp.f38_state('RPC: sin la clave de configurar las fases de China, 42501', v_adv,
    format('select public.set_phase_container_window(%L, %L, false, null)', 'china', v_cs_on), '42501');
  perform pg_temp.f38_state('RPC: sin la clave de configurar las fases de Repuestos, 42501', v_adv,
    format('select public.set_phase_container_window(%L, %L, false, null)', 'parts', v_ps_on), '42501');
  perform pg_temp.f38_state('RPC: el flujo que no existe, 22023', v_owner,
    format('select public.set_phase_container_window(%L, %L, false, null)', 'asia', v_us_on), '22023');
  perform pg_temp.f38_state('RPC: sin decir si se puede o no, 22023', v_owner,
    format('select public.set_phase_container_window(%L, %L, null, null)', 'usa', v_us_on), '22023');
  perform pg_temp.f38_state('RPC: una fase que no existe, 23503', v_owner,
    format('select public.set_phase_container_window(%L, %L, false, null)', 'usa', gen_random_uuid()), '23503');
  perform pg_temp.f38_state('RPC: un updated_at que ya no es el de la fase da PT409 (nunca 40001)', v_owner,
    format('select public.set_phase_container_window(%L, %L, false, %L)', 'usa', v_us_on, now() - interval '1 day'), 'PT409');
  select count(*) into v_n from public.vehicle_states where id = v_us_on and allows_container_assignment;
  perform pg_temp.f38_assert('RPC: ningún rechazo cambió la fase', v_n = 1, 'filas=' || v_n);
  perform pg_temp.f38_ok('RPC: el admin enciende y apaga la marca de China', v_admin,
    format('select public.set_phase_container_window(%L, %L, true, null)', 'china', v_cs_off));
  perform pg_temp.f38_ok('RPC: con el updated_at que vio la pantalla pasa', v_owner,
    format('select public.set_phase_container_window(%L, %L, false, %L)', 'usa', v_us_on, (select updated_at from public.vehicle_states where id = v_us_on)));
  select count(*) into v_n from public.audit_logs
   where action = 'state_updated' and target_id = v_us_on and target_table = 'vehicle_states'
     and old_data = jsonb_build_object('name', 'LEAK-PROBE F38 USA dentro', 'allows_container_assignment', true)
     and new_data = jsonb_build_object('name', 'LEAK-PROBE F38 USA dentro', 'allows_container_assignment', false);
  perform pg_temp.f38_assert('RPC: el cambio dejó UNA fila state_updated con el nombre de la fase y la marca vieja y la nueva', v_n = 1 and
    (select count(*) from public.audit_logs where action = 'state_updated' and target_id = v_us_on) = v_audit_before + 1, 'filas=' || v_n);
  perform pg_temp.f38_ok('RPC: repetir el mismo valor no escribe', v_owner,
    format('select public.set_phase_container_window(%L, %L, false, null)', 'usa', v_us_on));
  perform pg_temp.f38_assert('RPC: y no dejó otra fila de bitácora',
    (select count(*) from public.audit_logs where action = 'state_updated' and target_id = v_us_on) = v_audit_before + 1, 'hay más filas de las esperadas');

  -- El PATCH de la tabla sin la clave no escribe la marca (la RLS la esconde: 0 filas).
  v_rows := 0;
  perform set_config('request.jwt.claims', format('{"sub":"%s","role":"authenticated"}', v_adv), true);
  execute 'set local role authenticated';
  update public.vehicle_states set allows_container_assignment = true where id = v_us_off;
  get diagnostics v_n = row_count;
  v_rows := v_rows + v_n;
  update public.china_unit_states set allows_container_assignment = false where id = v_cs_on;
  get diagnostics v_n = row_count;
  v_rows := v_rows + v_n;
  update public.part_states set allows_container_assignment = true where id = v_ps_off;
  get diagnostics v_n = row_count;
  v_rows := v_rows + v_n;
  reset role;
  perform pg_temp.f38_assert('el PATCH de las tres tablas de fases sin la clave no escribe la marca (0 filas, nada cambió)',
    v_rows = 0 and (select not allows_container_assignment from public.vehicle_states where id = v_us_off)
    and (select allows_container_assignment from public.china_unit_states where id = v_cs_on)
    and (select not allows_container_assignment from public.part_states where id = v_ps_off), 'filas=' || v_rows);

  -- anon no ejecuta ni la RPC ni nada de lo nuevo.
  perform pg_temp.f38_assert('anon no tiene EXECUTE sobre la RPC ni sobre las funciones de la marca',
    not has_function_privilege('anon', 'public.set_phase_container_window(text, uuid, boolean, timestamp with time zone)', 'execute')
    and not has_function_privilege('anon', 'public._container_window_verb(text, text)', 'execute')
    and not has_function_privilege('anon', 'public._container_window_message(text, text, text[], text)', 'execute')
    and not has_function_privilege('anon', 'public._part_project_container(uuid)', 'execute')
    and not has_function_privilege('anon', 'public.set_china_container_transport(text, jsonb, timestamp with time zone)', 'execute'),
    'anon puede ejecutar alguna');
end;
$$;

reset role;
drop function pg_temp.f38_try(uuid, text);
drop function pg_temp.f38_reject(text, uuid, text, text[]);
drop function pg_temp.f38_ok(text, uuid, text);
drop function pg_temp.f38_state(text, uuid, text, text);
drop function pg_temp.f38_assert(text, boolean, text);

-- ═══ F39 · Paso de Embarques: el embarque es una vista sobre el transporte (H4, H5, H6, H7) ═══
-- 20261005140000 (docs/auditoria-coherencia.md, H4–H7; sondas b1, b2, b4, b5, a3). Un embarque es el grupo de vehículos USA con la
-- misma referencia de embarque (vehicle_transport.booking_reference); shipments y shipment_vehicles quedaron CONGELADAS. Riesgos:
--   1. b1 / b2: que se escriba shipments o shipment_vehicles por la API (como el dueño, el admin, el asesor o con la clave de
--      servicio): INSERT, UPDATE y DELETE se rechazan (42501) y los datos no cambian; la lectura sigue;
--   2. H4: que se meta (o se saque) un vehículo de un embarque fuera de las fases con «Se puede asignar contenedor»;
--   3. editar el embarque entero (set_vehicle_shipment_transport) saltándose H9 (un vehículo en curso en una fase sin la marca) o
--      H2 (vaciar lo que la fase de uno pide de forma bloqueante): el cambio entero se rechaza y NINGÚN vehículo queda escrito ni
--      auditado;
--   4. la RPC: su gate (logistics.transport.write), PT409 con la clave vieja, 22023 con la referencia o el contenedor en el cambio,
--      y que el camino bueno escriba sólo los vehículos en curso del grupo (no el terminado ni el de la papelera), con una fila de
--      auditoría por vehículo;
--   5. anon no ejecuta ninguna de las dos funciones nuevas.
create function pg_temp.f39_try(p_actor uuid, p_sql text, p_role text default 'authenticated') returns text
language plpgsql as $f$
begin
  if p_actor is not null then
    perform set_config('request.jwt.claims', format('{"sub":"%s","role":"%s"}', p_actor, p_role), true);
  end if;
  if p_role is not null then
    execute format('set local role %I', p_role);
  end if;
  begin
    execute p_sql;
    execute 'reset role';
    return 'ok';
  exception when others then
    execute 'reset role';
    return sqlstate || '|' || sqlerrm;
  end;
end $f$;

-- Rechazo con un SQLSTATE puntual y, si se piden, las piezas del mensaje.
create function pg_temp.f39_reject(p_label text, p_actor uuid, p_sql text, p_sqlstate text, p_needles text[] default '{}', p_role text default 'authenticated') returns void
language plpgsql as $f$
declare
  v_res text := pg_temp.f39_try(p_actor, p_sql, p_role);
  v_miss text;
begin
  select string_agg(n, ' / ') into v_miss from unnest(p_needles) n where position(n in coalesce(v_res, '')) = 0;
  if left(v_res, length(p_sqlstate) + 1) = p_sqlstate || '|' and v_miss is null then
    raise notice 'LEAK|PASS|F39|%', p_label;
  else
    raise notice 'LEAK|FAIL|F39|% — esperaba %, respuesta: % (faltó: %)', p_label, p_sqlstate, v_res, coalesce(v_miss, '—');
  end if;
end $f$;

create function pg_temp.f39_ok(p_label text, p_actor uuid, p_sql text) returns void
language plpgsql as $f$
declare
  v_res text := pg_temp.f39_try(p_actor, p_sql);
begin
  if v_res = 'ok' then
    raise notice 'LEAK|PASS|F39|%', p_label;
  else
    raise notice 'LEAK|FAIL|F39|% — respuesta: %', p_label, v_res;
  end if;
end $f$;

create function pg_temp.f39_assert(p_label text, p_cond boolean, p_detail text) returns void
language plpgsql as $f$
begin
  if coalesce(p_cond, false) then
    raise notice 'LEAK|PASS|F39|%', p_label;
  else
    raise notice 'LEAK|FAIL|F39|% — %', p_label, p_detail;
  end if;
end $f$;

do $$
declare
  v_owner  constant uuid := '00000000-0000-0000-0000-000000000001';
  v_admin  constant uuid := '00000000-0000-0000-0000-000000000002';
  v_adv    constant uuid := '00000000-0000-0000-0000-000000000003';
  v_actors uuid[] := array[v_owner, v_admin, v_adv];
  v_actor  uuid;
  v_who    text;
  v_co1 uuid; v_co2 uuid;
  v_s_on uuid; v_s_off uuid; v_s_req uuid; v_s_end uuid;
  v_va uuid; v_vb uuid; v_vc uuid; v_vd uuid; v_ve uuid; v_vf uuid; v_vx uuid; v_vy uuid; v_vz uuid; v_vdone uuid; v_vtrash uuid;
  v_ship uuid; v_sv uuid; v_veh uuid;
  v_ships bigint; v_svs bigint;
  v_n bigint;
  v_key timestamptz;
  v_res text;
begin
  reset role;
  select id into v_co1 from public.contact_companies order by name limit 1;
  select id into v_co2 from public.contact_companies order by name offset 1 limit 1;
  select id, (select sv.id from public.shipment_vehicles sv where sv.shipment_id = s.id limit 1),
         (select sv.vehicle_id from public.shipment_vehicles sv where sv.shipment_id = s.id limit 1)
    into v_ship, v_sv, v_veh
    from public.shipments s
   where exists (select 1 from public.shipment_vehicles sv where sv.shipment_id = s.id)
   order by s.id limit 1;
  select count(*) into v_ships from public.shipments;
  select count(*) into v_svs from public.shipment_vehicles;
  perform pg_temp.f39_assert('fixture: la seed trae embarques congelados con vehículos para intentar escribirlos', v_ship is not null and v_sv is not null,
    'no hay shipments con shipment_vehicles en la seed');

  -- ───────── 1. shipments y shipment_vehicles: congeladas ─────────
  foreach v_actor in array v_actors loop
    v_who := case v_actor when v_owner then 'dueño' when v_admin then 'admin' else 'asesor' end;
    perform pg_temp.f39_reject('b1 [' || v_who || '] INSERT en shipments se rechaza', v_actor,
      'insert into public.shipments (reference) values (''F39-NUEVO'')', '42501');
    perform pg_temp.f39_reject('b1 [' || v_who || '] UPDATE de shipments se rechaza', v_actor,
      format('update public.shipments set notes = %L where id = %L', 'F39', v_ship), '42501');
    perform pg_temp.f39_reject('b1 [' || v_who || '] DELETE de shipments se rechaza', v_actor,
      format('delete from public.shipments where id = %L', v_ship), '42501');
    perform pg_temp.f39_reject('b2 [' || v_who || '] INSERT en shipment_vehicles se rechaza', v_actor,
      format('insert into public.shipment_vehicles (shipment_id, vehicle_id) values (%L, %L)', v_ship, v_veh), '42501');
    perform pg_temp.f39_reject('b2 [' || v_who || '] UPDATE de shipment_vehicles (sacar un vehículo) se rechaza', v_actor,
      format('update public.shipment_vehicles set removed_at = now() where id = %L', v_sv), '42501');
    perform pg_temp.f39_reject('b2 [' || v_who || '] DELETE de shipment_vehicles se rechaza', v_actor,
      format('delete from public.shipment_vehicles where id = %L', v_sv), '42501');
  end loop;
  perform pg_temp.f39_reject('b1 [clave de servicio] INSERT en shipments se rechaza', null,
    'insert into public.shipments (reference) values (''F39-SERVICIO'')', '42501', '{}', 'service_role');
  perform pg_temp.f39_reject('b1 [clave de servicio] DELETE de shipments se rechaza', null,
    format('delete from public.shipments where id = %L', v_ship), '42501', '{}', 'service_role');
  perform pg_temp.f39_reject('b2 [clave de servicio] UPDATE de shipment_vehicles se rechaza', null,
    format('update public.shipment_vehicles set removed_at = now() where id = %L', v_sv), '42501', '{}', 'service_role');
  perform pg_temp.f39_assert('los datos no se borran ni cambian: mismas filas en las dos tablas',
    (select count(*) from public.shipments) = v_ships and (select count(*) from public.shipment_vehicles) = v_svs
    and (select removed_at is null from public.shipment_vehicles where id = v_sv), 'cambió alguna fila');
  perform set_config('request.jwt.claims', format('{"sub":"%s","role":"authenticated"}', v_owner), true);
  execute 'set local role authenticated';
  select count(*) into v_n from public.shipments;
  reset role;
  perform pg_temp.f39_assert('la lectura sigue: el dueño ve los embarques congelados (para llegar al grupo desde un enlace viejo)', v_n = v_ships, 've ' || v_n);
  perform pg_temp.f39_assert('ninguna política de escritura quedó en las dos tablas',
    not exists (select 1 from pg_policies where schemaname = 'public' and tablename in ('shipments', 'shipment_vehicles')
                  and cmd in ('INSERT', 'UPDATE', 'DELETE', 'ALL')), 'hay alguna');

  -- ───────── Fixtures (como postgres) ─────────
  -- Cuatro fases: «dentro» (marca encendida), «fuera» (apagada), «pide naviera» (encendida, con la naviera bloqueante: H2) y una final.
  insert into public.vehicle_states (name, sort_order, created_by) values ('LEAK-PROBE F39 dentro', 9970, v_owner) returning id into v_s_on;
  insert into public.vehicle_states (name, sort_order, created_by) values ('LEAK-PROBE F39 fuera', 9971, v_owner) returning id into v_s_off;
  insert into public.vehicle_states (name, sort_order, created_by) values ('LEAK-PROBE F39 pide naviera', 9972, v_owner) returning id into v_s_req;
  insert into public.vehicle_states (name, sort_order, created_by, is_final) values ('LEAK-PROBE F39 terminado', 9973, v_owner, true) returning id into v_s_end;
  insert into public.vehicle_state_requirements (state_id, kind, field_key, is_blocking) values (v_s_req, 'field', 'transport.carrier', true);
  -- G1: dos en «dentro», más uno terminado y uno en la papelera con la misma referencia (no son del grupo en curso).
  insert into public.vehicles (lot, name, created_by, current_state_id) values ('LEAK-F39-A', 'LEAK-PROBE F39 vehículo A', v_owner, v_s_on) returning id into v_va;
  insert into public.vehicles (lot, name, created_by, current_state_id) values ('LEAK-F39-B', 'LEAK-PROBE F39 vehículo B', v_owner, v_s_on) returning id into v_vb;
  insert into public.vehicles (lot, name, created_by, current_state_id) values ('LEAK-F39-K', 'LEAK-PROBE F39 vehículo terminado', v_owner, v_s_end) returning id into v_vdone;
  insert into public.vehicles (lot, name, created_by, current_state_id) values ('LEAK-F39-T', 'LEAK-PROBE F39 vehículo papelera', v_owner, v_s_on) returning id into v_vtrash;
  -- G2: uno en «dentro» y otro en «fuera» (H9).
  insert into public.vehicles (lot, name, created_by, current_state_id) values ('LEAK-F39-C', 'LEAK-PROBE F39 vehículo C', v_owner, v_s_on) returning id into v_vc;
  insert into public.vehicles (lot, name, created_by, current_state_id) values ('LEAK-F39-D', 'LEAK-PROBE F39 vehículo D', v_owner, v_s_on) returning id into v_vd;
  -- G3: uno en «pide naviera» y otro en «dentro» (H2).
  insert into public.vehicles (lot, name, created_by, current_state_id) values ('LEAK-F39-E', 'LEAK-PROBE F39 vehículo E', v_owner, v_s_req) returning id into v_ve;
  insert into public.vehicles (lot, name, created_by, current_state_id) values ('LEAK-F39-F', 'LEAK-PROBE F39 vehículo F', v_owner, v_s_on) returning id into v_vf;
  -- Meter y sacar: x en «fuera» sin referencia, y en «dentro» sin referencia, z en «fuera» con su propio embarque (G4).
  insert into public.vehicles (lot, name, created_by, current_state_id) values ('LEAK-F39-X', 'LEAK-PROBE F39 vehículo X', v_owner, v_s_on) returning id into v_vx;
  insert into public.vehicles (lot, name, created_by, current_state_id) values ('LEAK-F39-Y', 'LEAK-PROBE F39 vehículo Y', v_owner, v_s_on) returning id into v_vy;
  insert into public.vehicles (lot, name, created_by, current_state_id) values ('LEAK-F39-Z', 'LEAK-PROBE F39 vehículo Z', v_owner, v_s_on) returning id into v_vz;
  insert into public.vehicle_transport (vehicle_id, carrier_company_id, container_number, booking_reference) values
    (v_va, v_co1, 'F39-CNT-A', 'F39-G1'), (v_vb, v_co1, 'F39-CNT-B', ' f39-g1 '),
    (v_vdone, v_co1, null, 'F39-G1'), (v_vtrash, v_co1, null, 'F39-G1'),
    (v_vc, v_co1, null, 'F39-G2'), (v_vd, v_co1, null, 'F39-G2'),
    (v_ve, v_co1, null, 'F39-G3'), (v_vf, v_co1, null, 'F39-G3'),
    (v_vz, v_co1, null, 'F39-G4');
  -- A la papelera como la manda la RPC (el par deleted_at / trash_batch_id lo exige un CHECK).
  perform set_config('request.jwt.claims', format('{"sub":"%s","role":"authenticated"}', v_owner), true);
  execute 'set local role authenticated';
  perform public.trash_vehicles(jsonb_build_array(jsonb_build_object('origin', 'usa', 'id', v_vtrash)), 'single', 'F39', true, null);
  reset role;
  -- D y X pasan a «fuera» (la fase no cambia el transporte) y la marca se apaga con la RPC, como el dueño.
  update public.vehicles set current_state_id = v_s_off where id in (v_vd, v_vx, v_vz);
  perform set_config('request.jwt.claims', format('{"sub":"%s","role":"authenticated"}', v_owner), true);
  execute 'set local role authenticated';
  perform public.set_phase_container_window('usa', v_s_off, false, null);
  reset role;

  -- ───────── 2. H4: meter y sacar un vehículo es su referencia, y la gobierna la marca ─────────
  foreach v_actor in array array[v_owner, v_admin] loop
    v_who := case v_actor when v_owner then 'dueño' else 'admin' end;
    perform pg_temp.f39_reject('H4 [' || v_who || '] meter un vehículo en una fase sin la marca (upsert de la referencia) se rechaza nombrándolo', v_actor,
      format('insert into public.vehicle_transport (vehicle_id, booking_reference) values (%L, %L) on conflict (vehicle_id) do update set booking_reference = excluded.booking_reference', v_vx, 'F39-G1'),
      '23514', array['El vehículo «LEAK-PROBE F39 vehículo X» (lote LEAK-F39-X)', 'LEAK-PROBE F39 fuera', 'poner la referencia (booking / BL)']);
    perform pg_temp.f39_reject('H4 [' || v_who || '] sacar un vehículo de un embarque en una fase sin la marca se rechaza', v_actor,
      format('update public.vehicle_transport set booking_reference = null where vehicle_id = %L', v_vz),
      '23514', array['LEAK-PROBE F39 fuera', 'vaciar la referencia (booking / BL)']);
    perform pg_temp.f39_reject('H4 [' || v_who || '] pasarlo a otro embarque en una fase sin la marca se rechaza', v_actor,
      format('update public.vehicle_transport set booking_reference = %L where vehicle_id = %L', 'F39-G2', v_vz),
      '23514', array['cambiar la referencia (booking / BL)']);
  end loop;
  perform pg_temp.f39_reject('H4 [asesor] sin logistics.transport.write no mete a nadie en un embarque', v_adv,
    format('insert into public.vehicle_transport (vehicle_id, booking_reference) values (%L, %L)', v_vy, 'F39-G1'), '42501');
  perform pg_temp.f39_ok('control: en una fase con la marca, meter un vehículo (sólo su referencia) pasa', v_owner,
    format('insert into public.vehicle_transport (vehicle_id, booking_reference) values (%L, %L) on conflict (vehicle_id) do update set booking_reference = excluded.booking_reference', v_vy, 'F39-G1'));
  perform pg_temp.f39_ok('control: y sacarlo también', v_owner,
    format('update public.vehicle_transport set booking_reference = null where vehicle_id = %L', v_vy));

  -- ───────── 3 y 4. Editar el embarque entero ─────────
  -- H9: G2 tiene un vehículo en curso en «fuera».
  select max(vt.updated_at) into v_key from public.vehicle_transport vt where vt.vehicle_id in (v_vc, v_vd);
  foreach v_actor in array array[v_owner, v_admin] loop
    v_who := case v_actor when v_owner then 'dueño' else 'admin' end;
    perform pg_temp.f39_reject('H9 [' || v_who || '] editar el embarque con un vehículo en una fase sin la marca se rechaza nombrándolo', v_actor,
      format('select public.set_vehicle_shipment_transport(%L, %L::jsonb, %L)', 'F39-G2', jsonb_build_object('carrier_company_id', v_co2), v_key),
      '23514', array['No se pudo editar el embarque "F39-G2"', 'hay 1 vehículo', '«LEAK-PROBE F39 vehículo D» (lote LEAK-F39-D) en «LEAK-PROBE F39 fuera»', 'No se cambió ningún vehículo']);
  end loop;
  perform pg_temp.f39_assert('H9: tras el rechazo NINGÚN vehículo de G2 quedó escrito (tampoco el de la fase que sí deja)',
    (select count(*) from public.vehicle_transport where vehicle_id in (v_vc, v_vd) and carrier_company_id = v_co1) = 2, 'se escribió alguno');

  -- H2: G3 tiene un vehículo en una fase que pide la naviera; vaciarla se rechaza entero.
  select max(vt.updated_at) into v_key from public.vehicle_transport vt where vt.vehicle_id in (v_ve, v_vf);
  foreach v_actor in array array[v_owner, v_admin] loop
    v_who := case v_actor when v_owner then 'dueño' else 'admin' end;
    perform pg_temp.f39_reject('H2 [' || v_who || '] vaciar la naviera del embarque con un vehículo en una fase que la pide se rechaza', v_actor,
      format('select public.set_vehicle_shipment_transport(%L, %L::jsonb, %L)', 'F39-G3', jsonb_build_object('carrier_company_id', null), v_key),
      '23514', array['LEAK-PROBE F39 pide naviera', 'Naviera', 'No se guardó el cambio']);
  end loop;
  perform pg_temp.f39_assert('H2: tras el rechazo NINGÚN vehículo de G3 quedó escrito (tampoco el que no la pide)',
    (select count(*) from public.vehicle_transport where vehicle_id in (v_ve, v_vf) and carrier_company_id = v_co1) = 2, 'se escribió alguno');
  perform pg_temp.f39_assert('H9 y H2: los rechazos no dejaron filas de auditoría',
    (select count(*) from public.audit_logs where action = 'vehicle_shipment_transport_updated' and target_id in (v_vc, v_vd, v_ve, v_vf)) = 0, 'hay filas');
  perform pg_temp.f39_ok('control: cambiar la naviera de G3 por otra (no vaciarla) pasa', v_owner,
    format('select public.set_vehicle_shipment_transport(%L, %L::jsonb, %L)', 'F39-G3', jsonb_build_object('carrier_company_id', v_co2), v_key));

  -- La RPC: gate, forma del cambio, PT409.
  select max(vt.updated_at) into v_key from public.vehicle_transport vt where vt.vehicle_id in (v_va, v_vb);
  perform pg_temp.f39_reject('RPC [asesor] sin logistics.transport.write: 42501', v_adv,
    format('select public.set_vehicle_shipment_transport(%L, %L::jsonb, %L)', 'F39-G1', jsonb_build_object('eta', '2026-12-01'), v_key), '42501');
  perform pg_temp.f39_reject('RPC: la referencia no se cambia por embarque (es la clave del grupo): 22023', v_owner,
    format('select public.set_vehicle_shipment_transport(%L, %L::jsonb, %L)', 'F39-G1', jsonb_build_object('booking_reference', 'OTRA'), v_key), '22023');
  perform pg_temp.f39_reject('RPC: el contenedor no se cambia por embarque (es de cada vehículo): 22023', v_owner,
    format('select public.set_vehicle_shipment_transport(%L, %L::jsonb, %L)', 'F39-G1', jsonb_build_object('container_number', 'OTRO'), v_key), '22023');
  perform pg_temp.f39_reject('RPC: con la clave de un estado viejo, PT409 (nunca 40001)', v_owner,
    format('select public.set_vehicle_shipment_transport(%L, %L::jsonb, %L)', 'F39-G1', jsonb_build_object('eta', '2026-12-01'), v_key - interval '1 second'), 'PT409');
  perform pg_temp.f39_reject('RPC: fechas al revés en un vehículo: 23514 sin escribir ninguno', v_owner,
    format('select public.set_vehicle_shipment_transport(%L, %L::jsonb, %L)', 'F39-G1', jsonb_build_object('departed_at', '2026-12-10', 'eta', '2026-12-01'), v_key), '23514',
    array['La llegada estimada no puede ser anterior a la salida', 'No se cambió ningún vehículo']);

  -- El camino bueno: G1 (referencia escrita con espacios y minúsculas en un vehículo) escribe sus DOS en curso.
  v_res := pg_temp.f39_try(v_owner, format('select public.set_vehicle_shipment_transport(%L, %L::jsonb, %L)', 'F39-G1',
    jsonb_build_object('carrier_company_id', v_co2, 'eta', '2026-12-01'), v_key));
  perform pg_temp.f39_assert('camino bueno: el embarque entero se edita', v_res = 'ok', v_res);
  perform pg_temp.f39_assert('camino bueno: escribe los dos vehículos en curso (sin distinguir mayúsculas ni espacios en la referencia)',
    (select count(*) from public.vehicle_transport where vehicle_id in (v_va, v_vb) and carrier_company_id = v_co2 and eta = '2026-12-01') = 2, 'no los dos');
  perform pg_temp.f39_assert('camino bueno: no toca el terminado ni el de la papelera, aunque tengan la misma referencia',
    (select count(*) from public.vehicle_transport where vehicle_id in (v_vdone, v_vtrash) and carrier_company_id = v_co1 and eta is null) = 2, 'tocó alguno');
  perform pg_temp.f39_assert('camino bueno: el contenedor de cada vehículo se conserva',
    (select count(*) from public.vehicle_transport where (vehicle_id, container_number) in ((v_va, 'F39-CNT-A'), (v_vb, 'F39-CNT-B'))) = 2, 'cambió');
  perform pg_temp.f39_assert('camino bueno: una fila de auditoría por vehículo escrito, con la referencia y lo que cambió',
    (select count(*) from public.audit_logs where action = 'vehicle_shipment_transport_updated' and target_table = 'vehicle_transport'
       and target_id in (v_va, v_vb) and new_data ? 'carrier' and new_data ? 'eta' and old_data ? 'booking_reference') = 2, 'no son dos');

  -- La hoja: el grupo se lee como el dueño, con la referencia agrupada y sin la papelera.
  perform set_config('request.jwt.claims', format('{"sub":"%s","role":"authenticated"}', v_owner), true);
  execute 'set local role authenticated';
  select vehicle_count into v_n
    from public.vehicle_shipment_groups(array[v_s_on, v_s_off, v_s_end]::uuid[], '%F39-G1%', 10, 0);
  reset role;
  perform pg_temp.f39_assert('la hoja: F39-G1 junta las escrituras de la referencia (con espacios y minúsculas) y deja afuera el de la papelera (3 vehículos)', v_n = 3, 'vehículos=' || coalesce(v_n::text, 'ninguno'));

  -- ───────── 5. anon ─────────
  perform pg_temp.f39_assert('anon no ejecuta ninguna de las dos funciones nuevas',
    not has_function_privilege('anon', 'public.set_vehicle_shipment_transport(text, jsonb, timestamp with time zone)', 'execute')
    and not has_function_privilege('anon', 'public.vehicle_shipment_groups(uuid[], text, integer, integer)', 'execute'),
    'anon puede ejecutar alguna');
end;
$$;

reset role;
drop function pg_temp.f39_try(uuid, text, text);
drop function pg_temp.f39_reject(text, uuid, text, text, text[], text);
drop function pg_temp.f39_ok(text, uuid, text);
drop function pg_temp.f39_assert(text, boolean, text);

-- ═══ F40 · Paso de Nacionalización: la declaración atada a las fases y a los requisitos (H8, H13) ═══
-- 20261005160000 (docs/auditoria-coherencia.md, H8 —sondas c1–c4— y H13). Cinco riesgos:
--   1. c1: que, por la API, se pueda METER o SACAR un vehículo de una declaración (o borrar la declaración que lo ampara)
--      estando en una fase con la ventana apagada;
--   2. c2/c3/c4: que se ENTRE a una fase que pide «Tiene DUI» o «Tributos pagados» sin cumplirlas, o que estando en ella se
--      SAQUE el vehículo, se vacíe el número, se anule el pago, se sume un vehículo sin pagar a su DUI, se borre la
--      declaración o se desmarque la categoría de tributos;
--   3. que la RPC de cambio de fase sea un ORÁCULO para quien mueve un vehículo cuya logística no ve: tiene que contestarle
--      lo mismo con la DUI pagada que sin declaración;
--   4. quién escribe la ventana y las marcas (la clave de cada una, PT409, la marca única);
--   5. que frene lo que no tiene que frenar: la fase que deja, cambiar de fase (no es perder), lo que ya estaba fuera de
--      regla, los datos de la DUI que no son su composición.
-- Cada rechazo se mide como el dueño y como el admin; lo que debe pasar, como el dueño.
create function pg_temp.f40_try(p_actor uuid, p_sql text) returns text
language plpgsql as $f$
begin
  if p_actor is not null then
    perform set_config('request.jwt.claims', format('{"sub":"%s","role":"authenticated"}', p_actor), true);
    execute 'set local role authenticated';
  end if;
  begin
    execute p_sql;
    execute 'reset role';
    return 'ok';
  exception when others then
    execute 'reset role';
    return sqlstate || '|' || sqlerrm;
  end;
end $f$;

-- Un SQLSTATE y TODAS las piezas del mensaje.
create function pg_temp.f40_reject(p_label text, p_actor uuid, p_sql text, p_sqlstate text, p_needles text[]) returns void
language plpgsql as $f$
declare
  v_res text := pg_temp.f40_try(p_actor, p_sql);
  v_miss text;
begin
  select string_agg(n, ' / ') into v_miss from unnest(p_needles) n where position(n in coalesce(v_res, '')) = 0;
  if left(v_res, length(p_sqlstate) + 1) = p_sqlstate || '|' and v_miss is null then
    raise notice 'LEAK|PASS|F40|%', p_label;
  else
    raise notice 'LEAK|FAIL|F40|% — esperaba %, respuesta: % (faltó: %)', p_label, p_sqlstate, v_res, coalesce(v_miss, '—');
  end if;
end $f$;

create function pg_temp.f40_ok(p_label text, p_actor uuid, p_sql text) returns void
language plpgsql as $f$
declare
  v_res text := pg_temp.f40_try(p_actor, p_sql);
begin
  if v_res = 'ok' then
    raise notice 'LEAK|PASS|F40|%', p_label;
  else
    raise notice 'LEAK|FAIL|F40|% — respuesta: %', p_label, v_res;
  end if;
end $f$;

create function pg_temp.f40_assert(p_label text, p_cond boolean, p_detail text) returns void
language plpgsql as $f$
begin
  if coalesce(p_cond, false) then
    raise notice 'LEAK|PASS|F40|%', p_label;
  else
    raise notice 'LEAK|FAIL|F40|% — %', p_label, p_detail;
  end if;
end $f$;

do $$
declare
  v_owner  constant uuid := '00000000-0000-0000-0000-000000000001';
  v_admin  constant uuid := '00000000-0000-0000-0000-000000000002';
  v_adv    constant uuid := '00000000-0000-0000-0000-000000000003';
  v_actors uuid[] := array[v_owner, v_admin];
  v_actor  uuid;
  v_who    text;
  v_tax    uuid;
  v_other_cat uuid;
  v_s_pre uuid; v_s_nac uuid; v_s_post uuid; v_s_off uuid;
  v_d1 uuid; v_d2 uuid; v_d3 uuid; v_d4 uuid;
  v_va uuid; v_vb uuid; v_vc uuid; v_vd uuid; v_ve uuid; v_vf uuid; v_vg uuid; v_vh uuid; v_vi uuid;
  v_exp_a uuid;
  v_res_f text; v_res_g text;
  v_b boolean;
  v_n bigint;
begin
  reset role;
  select id into v_tax from public.expense_categories where purpose_key = 'customs_taxes';
  select id into v_other_cat from public.expense_categories where purpose_key is null order by sort_order limit 1;

  -- ───────── 0. El valor inicial: nada cambia hasta que alguien configure ─────────
  perform pg_temp.f40_assert('valor inicial: la ventana nace en true y ninguna fase que ya existía quedó apagada',
    (select count(*) from public.vehicle_states where not allows_customs_declaration) = 0
    and (select column_default from information_schema.columns where table_schema = 'public'
          and table_name = 'vehicle_states' and column_name = 'allows_customs_declaration') = 'true',
    'hay fases apagadas o la columna no nace en true');
  perform pg_temp.f40_assert('valor inicial: la marca de tributos es la categoría de hoy (e2…011) y la del comprobante, el tipo de hoy (e1…010)',
    v_tax = 'e2000000-0000-0000-0000-000000000011'
    and (select id from public.document_types where purpose_key = 'customs_tax_receipt') = 'e1000000-0000-0000-0000-000000000010',
    'marca de tributos=' || coalesce(v_tax::text, 'ninguna'));
  perform pg_temp.f40_assert('valor inicial: ninguna fase pide las claves de aduana (nadie nuevo queda fuera de regla)',
    (select count(*) from public.vehicle_state_requirements where field_key like 'customs.%') = 0, 'hay alguna');

  -- ───────── Fixtures (como postgres) ─────────
  -- PRE → NAC → POST. NAC pide «Tiene DUI» y «Tributos pagados» (bloqueantes) y el asesor puede entrar. OFF: ventana apagada.
  insert into public.vehicle_states (name, sort_order, created_by, allowed_roles)
  values ('LEAK-PROBE F40 previa', 9970, v_owner, '{owner,admin,advisor}') returning id into v_s_pre;
  insert into public.vehicle_states (name, sort_order, created_by, allowed_roles)
  values ('LEAK-PROBE F40 nacionalización', 9971, v_owner, '{owner,admin,advisor}') returning id into v_s_nac;
  insert into public.vehicle_states (name, sort_order, created_by, allowed_roles)
  values ('LEAK-PROBE F40 después', 9972, v_owner, '{owner,admin,advisor}') returning id into v_s_post;
  insert into public.vehicle_states (name, sort_order, created_by)
  values ('LEAK-PROBE F40 fuera', 9973, v_owner) returning id into v_s_off;
  insert into public.vehicle_state_transitions (from_state_id, to_state_id, created_by)
  values (v_s_pre, v_s_nac, v_owner), (v_s_nac, v_s_post, v_owner);
  insert into public.vehicle_state_requirements (state_id, kind, field_key, is_blocking)
  values (v_s_nac, 'field', 'customs.dui', true), (v_s_nac, 'field', 'customs.taxes_paid', true);

  -- D1: con número; va (pagado). D2: sin número; vc (pagado), ve (en OFF). D3: con número; vf (pagado, del dueño).
  -- D4: con número; vh (pagado, del ASESOR). vb, vg, vi: sin declaración. vd: en OFF, sin declaración.
  insert into public.customs_declarations (dui_number) values ('F40-DUI-1') returning id into v_d1;
  insert into public.customs_declarations (dui_number) values (null) returning id into v_d2;
  insert into public.customs_declarations (dui_number) values ('F40-DUI-3') returning id into v_d3;
  insert into public.customs_declarations (dui_number) values ('F40-DUI-4') returning id into v_d4;
  insert into public.vehicles (lot, name, created_by, current_state_id) values ('LEAK-F40-A', 'LEAK-PROBE F40 vehículo A', v_owner, v_s_pre) returning id into v_va;
  insert into public.vehicles (lot, name, created_by, current_state_id) values ('LEAK-F40-B', 'LEAK-PROBE F40 vehículo B', v_owner, v_s_pre) returning id into v_vb;
  insert into public.vehicles (lot, name, created_by, current_state_id) values ('LEAK-F40-C', 'LEAK-PROBE F40 vehículo C', v_owner, v_s_pre) returning id into v_vc;
  insert into public.vehicles (lot, name, created_by, current_state_id) values ('LEAK-F40-D', 'LEAK-PROBE F40 vehículo D', v_owner, v_s_off) returning id into v_vd;
  insert into public.vehicles (lot, name, created_by, current_state_id) values ('LEAK-F40-E', 'LEAK-PROBE F40 vehículo E', v_owner, v_s_off) returning id into v_ve;
  insert into public.vehicles (lot, name, created_by, current_state_id) values ('LEAK-F40-F', 'LEAK-PROBE F40 vehículo F', v_owner, v_s_pre) returning id into v_vf;
  insert into public.vehicles (lot, name, created_by, current_state_id) values ('LEAK-F40-G', 'LEAK-PROBE F40 vehículo G', v_owner, v_s_pre) returning id into v_vg;
  insert into public.vehicles (lot, name, created_by, current_state_id) values ('LEAK-F40-H', 'LEAK-PROBE F40 vehículo H', v_adv, v_s_pre) returning id into v_vh;
  insert into public.vehicles (lot, name, created_by, current_state_id) values ('LEAK-F40-I', 'LEAK-PROBE F40 vehículo I', v_owner, v_s_pre) returning id into v_vi;
  insert into public.customs_declaration_vehicles (declaration_id, vehicle_id) values
    (v_d1, v_va), (v_d2, v_vc), (v_d2, v_ve), (v_d3, v_vf), (v_d4, v_vh);
  insert into public.vehicle_expenses (vehicle_id, expense_category_id, kind, currency, amount)
  values (v_va, v_tax, 'internal', 'usd', 100) returning id into v_exp_a;
  insert into public.vehicle_expenses (vehicle_id, expense_category_id, kind, currency, amount) values
    (v_vc, v_tax, 'internal', 'usd', 100), (v_vf, v_tax, 'internal', 'usd', 100), (v_vh, v_tax, 'internal', 'usd', 100);

  -- La ventana se apaga como la apaga la pantalla: con la RPC, como el dueño.
  perform set_config('request.jwt.claims', format('{"sub":"%s","role":"authenticated"}', v_owner), true);
  execute 'set local role authenticated';
  perform public.set_phase_customs_window(v_s_off, false, (select updated_at from public.vehicle_states where id = v_s_off));
  reset role;
  perform pg_temp.f40_assert('control: set_phase_customs_window apagó la ventana',
    (select not allows_customs_declaration from public.vehicle_states where id = v_s_off), 'sigue encendida');

  -- ───────── 1. La ventana (c1) ─────────
  foreach v_actor in array v_actors loop
    v_who := case when v_actor = v_owner then 'dueño' else 'admin' end;
    perform pg_temp.f40_reject('c1 [' || v_who || '] meter en una declaración un vehículo en una fase con la ventana apagada se rechaza', v_actor,
      format('insert into public.customs_declaration_vehicles (declaration_id, vehicle_id) values (%L, %L)', v_d1, v_vd), '23514',
      array['El vehículo «LEAK-PROBE F40 vehículo D» (lote LEAK-F40-D)', 'LEAK-PROBE F40 fuera', 'meterlo en una declaración', 'No se guardó el cambio']);
    perform pg_temp.f40_reject('c1 [' || v_who || '] sacarlo (removed_at) estando en una fase con la ventana apagada se rechaza', v_actor,
      format('update public.customs_declaration_vehicles set removed_at = now() where vehicle_id = %L and removed_at is null', v_ve), '23514',
      array['LEAK-PROBE F40 vehículo E', 'sacarlo de la declaración']);
    perform pg_temp.f40_reject('c1 [' || v_who || '] borrar la fila que lo ampara es sacarlo y se rechaza', v_actor,
      format('delete from public.customs_declaration_vehicles where vehicle_id = %L', v_ve), '23514',
      array['LEAK-PROBE F40 vehículo E', 'sacarlo de la declaración']);
    perform pg_temp.f40_reject('c1 [' || v_who || '] pasarlo a otra declaración se rechaza', v_actor,
      format('update public.customs_declaration_vehicles set declaration_id = %L where vehicle_id = %L and removed_at is null', v_d1, v_ve), '23514',
      array['LEAK-PROBE F40 vehículo E', 'pasarlo a otra declaración']);
    perform pg_temp.f40_reject('c1 [' || v_who || '] borrar la declaración que ampara a un vehículo en una fase apagada se rechaza (el CASCADE no lo esquiva)', v_actor,
      format('delete from public.customs_declarations where id = %L', v_d2), '23514',
      array['LEAK-PROBE F40 vehículo E', 'borrar la declaración que lo ampara']);
  end loop;
  perform pg_temp.f40_assert('c1: tras los rechazos la composición quedó como estaba',
    (select count(*) from public.customs_declaration_vehicles where vehicle_id = v_ve and declaration_id = v_d2 and removed_at is null) = 1
    and (select count(*) from public.customs_declaration_vehicles where vehicle_id = v_vd) = 0
    and exists (select 1 from public.customs_declarations where id = v_d2), 'cambió algo');
  perform pg_temp.f40_ok('control: en una fase con la ventana apagada, el número de la DUI sigue editándose (no es la composición)', v_owner,
    format('update public.customs_declarations set customs_warehouse = %L where id = %L', 'Recinto F40', v_d2));
  perform pg_temp.f40_ok('control: en la fase que deja, meter un vehículo pasa', v_owner,
    format('insert into public.customs_declaration_vehicles (declaration_id, vehicle_id) values (%L, %L)', v_d3, v_vg));
  perform pg_temp.f40_ok('control: y sacarlo también', v_owner,
    format('update public.customs_declaration_vehicles set removed_at = now() where vehicle_id = %L and removed_at is null', v_vg));

  -- ───────── 2. Entrar a una fase que pide las claves (c2, c3) ─────────
  foreach v_actor in array v_actors loop
    v_who := case when v_actor = v_owner then 'dueño' else 'admin' end;
    perform pg_temp.f40_reject('c3 [' || v_who || '] entrar sin declaración se rechaza nombrando las dos claves', v_actor,
      format('select public.change_vehicle_state(%L, %L, null)', v_vb, v_s_nac), 'P0001',
      array['Faltan datos obligatorios para "LEAK-PROBE F40 nacionalización"', 'Tiene DUI', 'Tributos pagados']);
    perform pg_temp.f40_reject('c2 [' || v_who || '] con declaración SIN número y tributos pagados se rechaza por «Tiene DUI»', v_actor,
      format('select public.change_vehicle_state(%L, %L, null)', v_vc, v_s_nac), 'P0001',
      array['Faltan datos obligatorios', 'Tiene DUI']);
  end loop;
  perform pg_temp.f40_assert('c2: la aduana libera por DUI: C pagó lo suyo, pero su DUI tiene a E sin pagar (parcial), así que también le falta «Tributos pagados»',
    position('Tributos pagados' in pg_temp.f40_try(v_owner, format('select public.change_vehicle_state(%L, %L, null)', v_vc, v_s_nac))) > 0,
    'no nombró Tributos pagados');
  perform pg_temp.f40_ok('control: con DUI con número y pagada entera, entra', v_owner,
    format('select public.change_vehicle_state(%L, %L, null)', v_va, v_s_nac));

  -- ───────── 3. Sin oráculo para quien no ve la logística del vehículo ─────────
  v_res_f := pg_temp.f40_try(v_adv, format('select public.change_vehicle_state(%L, %L, null)', v_vf, v_s_nac));
  v_res_g := pg_temp.f40_try(v_adv, format('select public.change_vehicle_state(%L, %L, null)', v_vg, v_s_nac));
  perform pg_temp.f40_assert('oráculo: el asesor que no ve la logística recibe EXACTAMENTE la misma respuesta con la DUI pagada (F) que sin declaración (G)',
    v_res_f = v_res_g and position('Tiene DUI' in v_res_f) > 0 and position('Tributos pagados' in v_res_f) > 0,
    'F=' || v_res_f || ' G=' || v_res_g);
  perform pg_temp.f40_ok('oráculo (control): el dueño, que sí ve, mueve el mismo vehículo F', v_owner,
    format('select public.change_vehicle_state(%L, %L, null)', v_vf, v_s_nac));
  perform pg_temp.f40_ok('oráculo (control): el asesor mueve SU vehículo (H) con la DUI pagada: la clave se le cumple a quien ve', v_adv,
    format('select public.change_vehicle_state(%L, %L, null)', v_vh, v_s_nac));
  perform set_config('request.jwt.claims', format('{"sub":"%s","role":"authenticated"}', v_adv), true);
  execute 'set local role authenticated';
  select public._vehicle_customs_fact(v_vf, 'customs.taxes_paid') into v_b;
  reset role;
  perform pg_temp.f40_assert('oráculo: llamar directo a _vehicle_customs_fact sobre un vehículo que no ve da false (aunque esté pagado)', v_b = false, 'dio ' || coalesce(v_b::text, 'null'));
  perform pg_temp.f40_reject('oráculo: la verdad sin regla de acceso no la ejecuta authenticated', v_adv,
    format('select public._vehicle_customs_truth(%L, %L)', v_vf, 'customs.dui'), '42501', array['permission denied']);

  -- ───────── 4. Permanencia: estando en la fase que lo pide (c4 y H2) ─────────
  foreach v_actor in array v_actors loop
    v_who := case when v_actor = v_owner then 'dueño' else 'admin' end;
    perform pg_temp.f40_reject('perm [' || v_who || '] sacar el vehículo de su declaración se rechaza', v_actor,
      format('update public.customs_declaration_vehicles set removed_at = now() where vehicle_id = %L and removed_at is null', v_va), '23514',
      array['El vehículo «LEAK-PROBE F40 vehículo A» (lote LEAK-F40-A)', 'LEAK-PROBE F40 nacionalización', '«Tiene DUI»', '«Tributos pagados»', 'No se guardó el cambio']);
    perform pg_temp.f40_reject('perm [' || v_who || '] borrar la fila que lo ampara se rechaza', v_actor,
      format('delete from public.customs_declaration_vehicles where vehicle_id = %L', v_va), '23514',
      array['LEAK-PROBE F40 vehículo A', 'No se guardó el cambio']);
    perform pg_temp.f40_reject('perm [' || v_who || '] vaciar el número de su DUI se rechaza por «Tiene DUI»', v_actor,
      format('update public.customs_declarations set dui_number = null where id = %L', v_d1), '23514',
      array['LEAK-PROBE F40 vehículo A', '«Tiene DUI»']);
    perform pg_temp.f40_reject('perm [' || v_who || '] dejar el número en blanco también', v_actor,
      format('update public.customs_declarations set dui_number = %L where id = %L', '   ', v_d1), '23514',
      array['«Tiene DUI»']);
    perform pg_temp.f40_reject('perm [' || v_who || '] anular el pago con la RPC (delete_vehicle_expense) se rechaza por «Tributos pagados»', v_actor,
      format('select public.delete_vehicle_expense(%L, %L)', v_va, v_exp_a), '23514',
      array['LEAK-PROBE F40 vehículo A', '«Tributos pagados»']);
    perform pg_temp.f40_reject('perm [' || v_who || '] anular el pago con un PATCH de deleted_at tampoco (la RLS ya lo cierra: el borrado suave va sólo por la RPC)', v_actor,
      format('update public.vehicle_expenses set deleted_at = now() where id = %L', v_exp_a), '42501',
      array['row-level security']);
    perform pg_temp.f40_reject('perm [' || v_who || '] cambiarle la categoría al pago se rechaza', v_actor,
      format('update public.vehicle_expenses set expense_category_id = %L where id = %L', v_other_cat, v_exp_a), '23514',
      array['«Tributos pagados»']);
    perform pg_temp.f40_reject('perm [' || v_who || '] borrar el pago se rechaza', v_actor,
      format('delete from public.vehicle_expenses where id = %L', v_exp_a), '23514',
      array['«Tributos pagados»']);
    perform pg_temp.f40_reject('perm [' || v_who || '] sumar a su DUI un vehículo sin pagar (la DUI queda parcial) se rechaza nombrando al que está en la fase', v_actor,
      format('insert into public.customs_declaration_vehicles (declaration_id, vehicle_id) values (%L, %L)', v_d1, v_vi), '23514',
      array['LEAK-PROBE F40 vehículo A', '«Tributos pagados»']);
    perform pg_temp.f40_reject('perm [' || v_who || '] borrar su declaración se rechaza', v_actor,
      format('delete from public.customs_declarations where id = %L', v_d1), '23514',
      array['LEAK-PROBE F40 vehículo A']);
    perform pg_temp.f40_reject('perm [' || v_who || '] desmarcar la categoría de tributos con la RPC se rechaza', v_actor,
      format('select public.set_expense_category_purpose(%L, %L)', v_tax, ''), '23514',
      array['«Tributos pagados»', 'Le pasa lo mismo a']);
    perform pg_temp.f40_reject('perm [' || v_who || '] y por la API también', v_actor,
      format('update public.expense_categories set purpose_key = null where id = %L', v_tax), '23514',
      array['«Tributos pagados»']);
  end loop;
  perform pg_temp.f40_assert('perm: tras los rechazos todo sigue como estaba (composición, número, pago y marca)',
    (select count(*) from public.customs_declaration_vehicles where declaration_id = v_d1 and removed_at is null) = 1
    and (select dui_number from public.customs_declarations where id = v_d1) = 'F40-DUI-1'
    and (select deleted_at is null and expense_category_id = v_tax from public.vehicle_expenses where id = v_exp_a)
    and (select purpose_key from public.expense_categories where id = v_tax) = 'customs_taxes', 'cambió algo');
  perform pg_temp.f40_ok('control: lo que no toca las claves pasa (el plazo de tributos y el recinto de la DUI)', v_owner,
    format('update public.customs_declarations set tax_due_date = current_date + 5, customs_warehouse = %L where id = %L', 'Recinto F40', v_d1));
  perform pg_temp.f40_ok('control: un segundo pago sobre el mismo vehículo, y anularlo, pasan (sigue pagado)', v_owner,
    format('insert into public.vehicle_expenses (vehicle_id, expense_category_id, kind, currency, amount) values (%L, %L, %L, %L, 5); select public.delete_vehicle_expense(%L, (select id from public.vehicle_expenses where vehicle_id = %L and amount = 5 and deleted_at is null))', v_va, v_tax, 'internal', 'usd', v_va, v_va));
  perform pg_temp.f40_ok('control: cambiar de fase no es perder: el vehículo pasa a la siguiente', v_owner,
    format('select public.change_vehicle_state(%L, %L, null)', v_va, v_s_post));
  perform pg_temp.f40_ok('control: fuera de la fase que lo pide, ya se puede vaciar el número y sacarlo', v_owner,
    format('update public.customs_declarations set dui_number = null where id = %L; update public.customs_declaration_vehicles set removed_at = now() where vehicle_id = %L and removed_at is null', v_d1, v_va));

  -- ───────── 5. Quién escribe la ventana y las marcas ─────────
  perform pg_temp.f40_reject('RPC: el asesor no enciende ni apaga la ventana (42501)', v_adv,
    format('select public.set_phase_customs_window(%L, true, null)', v_s_off), '42501', array['No tenés permiso']);
  perform pg_temp.f40_reject('RPC: con la versión de la fase vieja, PT409', v_owner,
    format('select public.set_phase_customs_window(%L, true, %L)', v_s_off, now() - interval '1 day'), 'PT409', array['cambió en otra pestaña']);
  select count(*) into v_n from public.audit_logs where target_id = v_s_off and action = 'state_updated' and new_data ? 'allows_customs_declaration';
  perform pg_temp.f40_assert('RPC: apagar la ventana dejó UNA fila state_updated con la marca vieja y la nueva', v_n = 1, 'filas=' || v_n);
  perform pg_temp.f40_ok('RPC: sin cambio real no escribe (ya está apagada)', v_owner,
    format('select public.set_phase_customs_window(%L, false, null)', v_s_off));
  perform pg_temp.f40_assert('RPC: … y no audita',
    (select count(*) from public.audit_logs where target_id = v_s_off and action = 'state_updated' and new_data ? 'allows_customs_declaration') = 1, 'auditó');
  perform pg_temp.f40_reject('marca: el asesor no marca una categoría (42501)', v_adv,
    format('select public.set_expense_category_purpose(%L, %L)', v_other_cat, 'customs_taxes'), '42501', array['No tenés permiso']);
  perform pg_temp.f40_reject('marca: otra categoría ya es la de tributos: 23505 nombrándola', v_owner,
    format('select public.set_expense_category_purpose(%L, %L)', v_other_cat, 'customs_taxes'), '23505',
    array['«Tributos aduaneros» ya se usa como Tributos aduaneros']);
  perform pg_temp.f40_reject('marca: un propósito que no existe, 22023', v_owner,
    format('select public.set_document_type_purpose(%L, %L)', (select id from public.document_types where purpose_key is null limit 1), 'otro'), '22023',
    array['no existe']);
  perform pg_temp.f40_reject('marca: el tipo del comprobante también es único (23505)', v_owner,
    format('select public.set_document_type_purpose(%L, %L)', (select id from public.document_types where purpose_key is null limit 1), 'customs_tax_receipt'), '23505',
    array['ya se usa como comprobante de tributos']);
  perform pg_temp.f40_ok('marca (control): desmarcar el tipo del comprobante pasa: no decide ningún veredicto', v_owner,
    format('select public.set_document_type_purpose(%L, %L)', 'e1000000-0000-0000-0000-000000000010', ''));
  perform pg_temp.f40_assert('marca: desmarcar auditó document_type_updated con la marca vieja',
    exists (select 1 from public.audit_logs where action = 'document_type_updated' and target_id = 'e1000000-0000-0000-0000-000000000010'
             and old_data ->> 'purpose_key' = 'customs_tax_receipt'), 'no auditó');
  perform pg_temp.f40_ok('marca: el PATCH de la tabla sin la clave del catálogo (el asesor) no escribe nada (la RLS no le deja ninguna fila)', v_adv,
    format('update public.expense_categories set purpose_key = null where id = %L', v_tax));
  select count(*) into v_n from public.expense_categories where id = v_tax and purpose_key = 'customs_taxes';
  perform pg_temp.f40_assert('marca: … y sigue marcada', v_n = 1, 'se desmarcó');

  -- ───────── 6. anon ─────────
  perform pg_temp.f40_assert('anon no ejecuta ninguna de las funciones nuevas',
    not has_function_privilege('anon', 'public.set_phase_customs_window(uuid, boolean, timestamp with time zone)', 'execute')
    and not has_function_privilege('anon', 'public.set_expense_category_purpose(uuid, text)', 'execute')
    and not has_function_privilege('anon', 'public.set_document_type_purpose(uuid, text)', 'execute')
    and not has_function_privilege('anon', 'public._vehicle_customs_fact(uuid, text)', 'execute')
    and not has_function_privilege('anon', 'public.vehicle_customs_facts(uuid[])', 'execute')
    and not has_function_privilege('anon', 'public.customs_declaration_list(text, text, boolean, integer)', 'execute')
    and not has_function_privilege('anon', 'public._customs_tax_category_id()', 'execute'),
    'anon puede ejecutar alguna');
end;
$$;

reset role;
drop function pg_temp.f40_try(uuid, text);
drop function pg_temp.f40_reject(text, uuid, text, text, text[]);
drop function pg_temp.f40_ok(text, uuid, text);
drop function pg_temp.f40_assert(text, boolean, text);

-- ═══ F41 · Una espera que se apaga desde el otro flujo (H10) ═══
-- 20261005180000 (docs/auditoria-coherencia.md, H10 —sondas d5, d6, d7 y ed4—). Cerrar el proyecto de repuestos de un vehículo o
-- de una unidad en curso, o pasar a stock el repuesto que le faltaba, destraba una espera con `parts.project.write` y sin
-- ninguna clave de logística. Es diseño y no se frena; lo que se mide acá es que lo nuevo no abra nada:
--   1. la bitácora (`flow_wait_lifted`) la escribe SÓLO la base: nadie la fabrica por la API, y sólo owner y admin la leen;
--   2. la vista previa, el panel de las dos fichas y la vista previa de la papelera son DEFINER con SU gate (parts.project.read,
--      la logística del vehículo, china.unit.read): quien no lo tiene recibe 42501 o ninguna fila, nunca un número;
--   3. devuelven números y nombres de personas, jamás descripciones, precios ni proveedores de repuestos (columnas de la firma);
--   4. cerrar y reabrir no mueve la fase ni escribe en el historial de fases (que es el reloj de la fase);
--   5. las funciones internas y los tres triggers no se ejecutan por la API, y anon no ejecuta nada.
create function pg_temp.f41_try(p_actor uuid, p_sql text) returns text
language plpgsql as $f$
begin
  if p_actor is not null then
    perform set_config('request.jwt.claims', format('{"sub":"%s","role":"authenticated"}', p_actor), true);
    execute 'set local role authenticated';
  end if;
  begin
    execute p_sql;
    execute 'reset role';
    return 'ok';
  exception when others then
    execute 'reset role';
    return sqlstate || '|' || sqlerrm;
  end;
end $f$;

-- Cuántas filas devuelve un select para ese actor (-1 si falla: el SQLSTATE queda en f41_try).
create function pg_temp.f41_count(p_actor uuid, p_sql text) returns bigint
language plpgsql as $f$
declare
  v_n bigint;
begin
  perform set_config('request.jwt.claims', format('{"sub":"%s","role":"authenticated"}', p_actor), true);
  execute 'set local role authenticated';
  begin
    execute format('select count(*) from (%s) t', p_sql) into v_n;
  exception when others then
    v_n := -1;
  end;
  execute 'reset role';
  return v_n;
end $f$;

create function pg_temp.f41_reject(p_label text, p_actor uuid, p_sql text, p_sqlstate text, p_needles text[]) returns void
language plpgsql as $f$
declare
  v_res text := pg_temp.f41_try(p_actor, p_sql);
  v_miss text;
begin
  select string_agg(n, ' / ') into v_miss from unnest(p_needles) n where position(n in coalesce(v_res, '')) = 0;
  if left(v_res, length(p_sqlstate) + 1) = p_sqlstate || '|' and v_miss is null then
    raise notice 'LEAK|PASS|F41|%', p_label;
  else
    raise notice 'LEAK|FAIL|F41|% — esperaba %, respuesta: % (faltó: %)', p_label, p_sqlstate, v_res, coalesce(v_miss, '—');
  end if;
end $f$;

create function pg_temp.f41_ok(p_label text, p_actor uuid, p_sql text) returns void
language plpgsql as $f$
declare
  v_res text := pg_temp.f41_try(p_actor, p_sql);
begin
  if v_res = 'ok' then
    raise notice 'LEAK|PASS|F41|%', p_label;
  else
    raise notice 'LEAK|FAIL|F41|% — respuesta: %', p_label, v_res;
  end if;
end $f$;

create function pg_temp.f41_assert(p_label text, p_cond boolean, p_detail text) returns void
language plpgsql as $f$
begin
  if coalesce(p_cond, false) then
    raise notice 'LEAK|PASS|F41|%', p_label;
  else
    raise notice 'LEAK|FAIL|F41|% — %', p_label, p_detail;
  end if;
end $f$;

do $$
declare
  v_owner  constant uuid := '00000000-0000-0000-0000-000000000001';
  v_admin  constant uuid := '00000000-0000-0000-0000-000000000002';
  v_adv    constant uuid := '00000000-0000-0000-0000-000000000003';
  v_adv2   constant uuid := '00000000-0000-0000-0000-000000000004';
  v_pa uuid; v_pq uuid; v_pw uuid;
  v_va uuid; v_vq uuid; v_ca uuid; v_cq uuid;
  v_veh uuid; v_veh_adv uuid; v_unit uuid;
  v_pj uuid; v_pj_adv uuid; v_pjc uuid;
  v_i1 uuid; v_i2 uuid; v_j1 uuid; v_c1 uuid;
  v_hist_before bigint;
  v_state_before uuid;
  v_n bigint;
  v_cols text[];
begin
  reset role;

  -- ───────── Fixtures (como postgres) ─────────
  insert into public.part_states (name, sort_order, created_by, is_initial)
  values ('LEAK-PROBE F41 P antes', 9980, v_owner, true) returning id into v_pa;
  insert into public.part_states (name, sort_order, created_by)
  values ('LEAK-PROBE F41 Instalado', 9981, v_owner) returning id into v_pq;
  insert into public.vehicle_states (name, sort_order, created_by, allowed_roles, is_initial)
  values ('LEAK-PROBE F41 V antes', 9980, v_owner, '{owner,admin,advisor}', true) returning id into v_va;
  insert into public.vehicle_states (name, sort_order, created_by, allowed_roles)
  values ('LEAK-PROBE F41 Chapería', 9981, v_owner, '{owner,admin,advisor}') returning id into v_vq;
  insert into public.china_unit_states (name, sort_order, created_by, is_initial)
  values ('LEAK-PROBE F41 C antes', 9980, v_owner, true) returning id into v_ca;
  insert into public.china_unit_states (name, sort_order, created_by)
  values ('LEAK-PROBE F41 Nacionalización', 9981, v_owner) returning id into v_cq;
  insert into public.vehicle_state_requirements (state_id, kind, wait_part_state_id, is_blocking, created_by)
  values (v_vq, 'wait', v_pq, true, v_owner);
  insert into public.china_unit_state_requirements (state_id, kind, wait_part_state_id, is_blocking, created_by)
  values (v_cq, 'wait', v_pq, true, v_owner);

  insert into public.vehicles (lot, name, created_by, current_state_id) values ('LEAK-F41-A', 'LEAK-PROBE F41 vehículo A', v_owner, v_va) returning id into v_veh;
  insert into public.vehicles (lot, name, created_by, current_state_id) values ('LEAK-F41-B', 'LEAK-PROBE F41 vehículo B', v_adv, v_va) returning id into v_veh_adv;
  insert into public.part_projects (vehicle_label, client_name, vehicle_id, created_by) values ('LEAK-PROBE F41 A', 'Cliente F41', v_veh, v_owner) returning id into v_pj;
  insert into public.part_projects (vehicle_label, client_name, vehicle_id, created_by) values ('LEAK-PROBE F41 B', 'Cliente F41', v_veh_adv, v_owner) returning id into v_pj_adv;
  insert into public.part_items (project_id, description, current_state_id, created_by) values (v_pj, 'LEAK-PROBE F41 repuesto secreto 1', v_pa, v_owner) returning id into v_i1;
  insert into public.part_items (project_id, description, current_state_id, created_by) values (v_pj, 'LEAK-PROBE F41 repuesto secreto 2', v_pa, v_owner) returning id into v_i2;
  insert into public.part_items (project_id, description, current_state_id, created_by) values (v_pj_adv, 'LEAK-PROBE F41 repuesto B', v_pa, v_owner) returning id into v_j1;
  insert into public.china_units (model_label, client_name, current_state_id, created_by) values ('LEAK-PROBE F41 unidad', 'Cliente F41', v_ca, v_owner) returning id into v_unit;
  insert into public.part_projects (vehicle_label, client_name, china_unit_id, created_by) values ('LEAK-PROBE F41 C', 'Cliente F41', v_unit, v_owner) returning id into v_pjc;
  insert into public.part_items (project_id, description, current_state_id, created_by) values (v_pjc, 'LEAK-PROBE F41 repuesto C', v_pa, v_owner) returning id into v_c1;

  -- ───────── 1. La vista previa de Repuestos: sólo con parts.project.read ─────────
  perform pg_temp.f41_reject('vista previa: un asesor sin parts.project.read recibe 42501 (no sabe si el proyecto existe ni a quién destraba)', v_adv,
    format('select * from public.part_wait_lift_preview(%L::uuid)', v_pj), '42501', array['No tenés permiso']);
  perform pg_temp.f41_assert('vista previa: el admin (parts.project.read) ve la espera del vehículo, con sus números',
    pg_temp.f41_count(v_admin, format('select * from public.part_wait_lift_preview(%L::uuid) where entity_kind = ''vehicle'' and state_name = %L and pending = 2 and total = 2 and arrived = 0', v_pj, 'LEAK-PROBE F41 Chapería')) = 1,
    'no vio la espera');
  perform pg_temp.f41_assert('vista previa: … y la de la unidad China',
    pg_temp.f41_count(v_admin, format('select * from public.part_wait_lift_preview(%L::uuid) where entity_kind = ''china_unit'' and state_name = %L', v_pjc, 'LEAK-PROBE F41 Nacionalización')) = 1,
    'no vio la espera de la unidad');
  perform pg_temp.f41_reject('vista previa: pedir un repuesto de OTRO proyecto da 23514 (no es un lector de repuestos ajenos)', v_admin,
    format('select * from public.part_wait_lift_preview(%L::uuid, %L::uuid)', v_pj, v_j1), '23514', array['no es de ese proyecto']);
  perform pg_temp.f41_assert('vista previa: pasar a stock UNO de DOS pendientes no destraba a nadie',
    pg_temp.f41_count(v_admin, format('select * from public.part_wait_lift_preview(%L::uuid, %L::uuid)', v_pj, v_i1)) = 0,
    'avisó de más');

  -- ───────── 2. La bitácora: la escribe sólo la base ─────────
  v_state_before := (select current_state_id from public.vehicles where id = v_veh);
  insert into public.vehicle_state_history (vehicle_id, from_state_id, to_state_id, changed_by, changed_at)
  values (v_veh, null, v_va, v_owner, '2026-01-02 03:04:05+00');
  select count(*) into v_hist_before from public.vehicle_state_history where vehicle_id = v_veh;

  perform pg_temp.f41_reject('bitácora: nadie la fabrica por la API (INSERT directo en audit_logs, como un asesor)', v_adv,
    format('insert into public.audit_logs (action, actor_id, target_table, target_id, new_data) values (''flow_wait_lifted'', %L, ''vehicles'', %L, ''{"cause":"project_closed"}'')', v_adv, v_veh),
    '42501', array['row-level security']);
  perform pg_temp.f41_reject('bitácora: … ni el dueño', v_owner,
    format('insert into public.audit_logs (action, actor_id, target_table, target_id, new_data) values (''flow_wait_lifted'', %L, ''vehicles'', %L, ''{"cause":"project_closed"}'')', v_owner, v_veh),
    '42501', array['row-level security']);

  -- El asesor no puede cerrar el proyecto (no tiene parts.project.write): el PATCH no toca ninguna fila y no escribe nada.
  perform pg_temp.f41_ok('cerrar: el PATCH de un asesor sin parts.project.write no falla ni toca nada (la RLS no le deja la fila)', v_adv,
    format('update public.part_projects set closed_at = now() where id = %L', v_pj));
  select count(*) into v_n from public.part_projects where id = v_pj and closed_at is null;
  perform pg_temp.f41_assert('cerrar: … y el proyecto sigue abierto', v_n = 1, 'se cerró');
  select count(*) into v_n from public.audit_logs where action = 'flow_wait_lifted' and target_id = v_veh;
  perform pg_temp.f41_assert('cerrar: … sin ninguna fila en la bitácora', v_n = 0, 'escribió ' || v_n);

  -- El admin sí puede (parts.project.write): destraba y queda la fila, con él como actor.
  perform pg_temp.f41_ok('cerrar: el admin cierra el proyecto (diseño: no hace falta ninguna clave de logística)', v_admin,
    format('update public.part_projects set closed_at = now() where id = %L', v_pj));
  select count(*) into v_n from public.audit_logs
   where action = 'flow_wait_lifted' and target_table = 'vehicles' and target_id = v_veh and actor_id = v_admin
     and new_data ->> 'cause' = 'project_closed'
     and exists (select 1 from jsonb_array_elements(new_data -> 'waits') w
                  where w ->> 'state' = 'LEAK-PROBE F41 Chapería' and w ->> 'waits_for' = 'LEAK-PROBE F41 Instalado'
                    and (w ->> 'pending')::int = 2 and (w ->> 'total')::int = 2 and (w ->> 'arrived')::int = 0);
  perform pg_temp.f41_assert('cerrar: queda UNA fila en la bitácora del vehículo, con el admin, la causa y los números de antes (0 de 2)', v_n = 1, 'filas=' || v_n);
  perform pg_temp.f41_assert('cerrar: la fase del vehículo no cambió y el historial de fases quedó igual (es el reloj de la fase)',
    (select current_state_id from public.vehicles where id = v_veh) = v_state_before
    and (select count(*) from public.vehicle_state_history where vehicle_id = v_veh) = v_hist_before
    and (select max(changed_at) from public.vehicle_state_history where vehicle_id = v_veh) = '2026-01-02 03:04:05+00'::timestamptz,
    'cambió la fase o el historial');
  perform pg_temp.f41_assert('bitácora: sólo owner y admin la leen (el asesor creador del vehículo no ve la fila)',
    pg_temp.f41_count(v_adv, 'select * from public.audit_logs where action = ''flow_wait_lifted''') = 0
    and pg_temp.f41_count(v_admin, 'select * from public.audit_logs where action = ''flow_wait_lifted''') >= 1,
    'la lee quien no debe o no la lee quien debe');

  -- Reabrir no escribe y la espera vuelve a aplicar.
  perform pg_temp.f41_ok('reabrir: el admin reabre el proyecto', v_admin,
    format('update public.part_projects set closed_at = null where id = %L', v_pj));
  select count(*) into v_n from public.audit_logs where action = 'flow_wait_lifted' and target_id = v_veh;
  perform pg_temp.f41_assert('reabrir: no escribió otra fila', v_n = 1, 'filas=' || v_n);

  -- ───────── 3. Pasar a stock: sólo el último pendiente destraba ─────────
  perform pg_temp.f41_ok('stock: el admin pasa a stock el primero de dos pendientes', v_admin,
    format('select public.mark_part_item_surplus(%L::uuid, %L)', v_i1, 'sobra uno'));
  select count(*) into v_n from public.audit_logs where action = 'flow_wait_lifted' and target_id = v_veh and new_data ->> 'cause' = 'parts_to_stock';
  perform pg_temp.f41_assert('stock: … y no escribe (el segundo repuesto sigue frenando)', v_n = 0, 'filas=' || v_n);
  perform pg_temp.f41_ok('stock: pasa a stock el último', v_admin,
    format('select public.mark_part_item_surplus(%L::uuid, %L)', v_i2, 'sobra el último'));
  select count(*) into v_n from public.audit_logs where action = 'flow_wait_lifted' and target_id = v_veh and new_data ->> 'cause' = 'parts_to_stock'
     and new_data ->> 'item_id' = v_i2::text and new_data ->> 'note' = 'sobra el último' and actor_id = v_admin;
  perform pg_temp.f41_assert('stock: … y ahora sí, una fila con el repuesto, la nota y el admin', v_n = 1, 'filas=' || v_n);

  -- China: lo mismo, una fila con target china_units.
  perform pg_temp.f41_ok('China: el admin cierra el proyecto de la unidad', v_admin,
    format('update public.part_projects set closed_at = now() where id = %L', v_pjc));
  select count(*) into v_n from public.audit_logs where action = 'flow_wait_lifted' and target_table = 'china_units' and target_id = v_unit and actor_id = v_admin;
  perform pg_temp.f41_assert('China: queda una fila en la bitácora de la unidad', v_n = 1, 'filas=' || v_n);

  -- ───────── 4. El panel de las fichas: su gate, y sólo números y nombres de personas ─────────
  perform pg_temp.f41_assert('panel USA: el admin (logistics.read.all) ve las filas del vehículo, con el motivo de por qué no aplica (todo a stock) y quién',
    pg_temp.f41_count(v_admin, format('select * from public.vehicle_wait_status(array[%L::uuid]) where state_name = %L and reason = ''all_stock'' and stock_count = 2 and event_by_name is not null', v_veh, 'LEAK-PROBE F41 Chapería')) = 1,
    'no vio la fila');
  perform pg_temp.f41_assert('panel USA: un asesor que no creó el vehículo ni tiene un lead suyo no ve ninguna fila (ni cuántos repuestos)',
    pg_temp.f41_count(v_adv2, format('select * from public.vehicle_wait_status(array[%L::uuid])', v_veh)) = 0,
    'vio filas');
  perform pg_temp.f41_assert('panel USA: el asesor que SÍ registró el vehículo ve el suyo (lo mismo que ve de su logística)',
    pg_temp.f41_count(v_adv, format('select * from public.vehicle_wait_status(array[%L::uuid]) where state_name = %L and applies and pending = 1', v_veh_adv, 'LEAK-PROBE F41 Chapería')) = 1,
    'no vio el suyo');
  perform pg_temp.f41_assert('panel USA: … y no ve el de otro aunque lo pida por id junto con el suyo',
    pg_temp.f41_count(v_adv, format('select * from public.vehicle_wait_status(array[%L::uuid, %L::uuid]) where vehicle_id = %L', v_veh_adv, v_veh, v_veh)) = 0,
    'vio el ajeno');
  perform pg_temp.f41_assert('panel China: el admin (china.unit.read) ve la fila, cerrada y por quién',
    pg_temp.f41_count(v_admin, format('select * from public.china_unit_wait_status(array[%L::uuid]) where state_name = %L and reason = ''closed'' and closed_by_name is not null', v_unit, 'LEAK-PROBE F41 Nacionalización')) = 1,
    'no vio la fila');
  perform pg_temp.f41_assert('panel China: un asesor sin china.unit.read no ve ninguna fila',
    pg_temp.f41_count(v_adv, format('select * from public.china_unit_wait_status(array[%L::uuid])', v_unit)) = 0,
    'vio filas');

  -- Ningún lector devuelve descripciones, precios ni proveedores: sólo fases, números y el nombre de quien actuó.
  select array_agg(a) into v_cols from (
    select unnest(p.proargnames) a from pg_proc p
     where p.pronamespace = 'public'::regnamespace
       and p.proname in ('part_wait_lift_preview', 'vehicle_wait_status', 'china_unit_wait_status', 'vehicle_trash_wait_preview')
  ) c where a ~* '(descr|price|precio|supplier|proveedor|cost|note|nota|client|phone)';
  perform pg_temp.f41_assert('firma: ninguna columna de los cuatro lectores es una descripción, un precio, un proveedor, una nota ni un cliente',
    v_cols is null, 'columnas: ' || coalesce(array_to_string(v_cols, ', '), ''));
  perform pg_temp.f41_assert('el panel no filtra la descripción del repuesto en ninguna celda',
    not exists (select 1 from public.vehicle_wait_status(array[v_veh, v_veh_adv]) s where s::text like '%repuesto secreto%')
    and not exists (select 1 from public.china_unit_wait_status(array[v_unit]) s where s::text like '%repuesto C%'),
    'aparece la descripción');

  -- ───────── 5. La papelera (el atajo en el otro sentido) ─────────
  insert into public.part_states (name, sort_order, created_by)
  values ('LEAK-PROBE F41 Listo', 9982, v_owner) returning id into v_pw;
  insert into public.part_state_requirements (state_id, kind, wait_vehicle_state_id, is_blocking, created_by)
  values (v_pw, 'wait', v_vq, true, v_owner);
  perform pg_temp.f41_assert('papelera: la vista previa dice cuántos repuestos dejan de esperar al vehículo al admin',
    pg_temp.f41_count(v_admin, format('select * from public.vehicle_trash_wait_preview(array[%L::uuid]) where state_name = %L and items = 1', v_veh_adv, 'LEAK-PROBE F41 Listo')) = 1,
    'no lo dijo');
  perform pg_temp.f41_assert('papelera: … y a quien no lee repuestos no le devuelve ninguna fila',
    pg_temp.f41_count(v_adv, format('select * from public.vehicle_trash_wait_preview(array[%L::uuid])', v_veh_adv)) = 0,
    'devolvió filas');

  -- ───────── 6. Nadie ejecuta lo interno por la API, y anon no ejecuta nada ─────────
  perform pg_temp.f41_assert('internas y triggers: authenticated no ejecuta ninguna',
    not has_function_privilege('authenticated', 'public._parts_wait_lift_rows(uuid, uuid)', 'execute')
    and not has_function_privilege('authenticated', 'public._log_parts_wait_lift(uuid, text, uuid, jsonb)', 'execute')
    and not has_function_privilege('authenticated', 'public._vehicle_trash_wait_lift_rows(uuid)', 'execute')
    and not has_function_privilege('authenticated', 'public.trg_part_projects_wait_lift()', 'execute')
    and not has_function_privilege('authenticated', 'public.trg_part_items_wait_lift()', 'execute')
    and not has_function_privilege('authenticated', 'public.trg_vehicles_trash_wait_lift()', 'execute'),
    'authenticated ejecuta alguna');
  perform pg_temp.f41_assert('anon no ejecuta ninguna de las diez funciones nuevas',
    not has_function_privilege('anon', 'public.part_wait_lift_preview(uuid, uuid)', 'execute')
    and not has_function_privilege('anon', 'public.vehicle_wait_status(uuid[])', 'execute')
    and not has_function_privilege('anon', 'public.china_unit_wait_status(uuid[])', 'execute')
    and not has_function_privilege('anon', 'public.vehicle_trash_wait_preview(uuid[])', 'execute')
    and not has_function_privilege('anon', 'public._parts_wait_lift_rows(uuid, uuid)', 'execute')
    and not has_function_privilege('anon', 'public._log_parts_wait_lift(uuid, text, uuid, jsonb)', 'execute')
    and not has_function_privilege('anon', 'public._vehicle_trash_wait_lift_rows(uuid)', 'execute')
    and not has_function_privilege('anon', 'public.trg_part_projects_wait_lift()', 'execute')
    and not has_function_privilege('anon', 'public.trg_part_items_wait_lift()', 'execute')
    and not has_function_privilege('anon', 'public.trg_vehicles_trash_wait_lift()', 'execute'),
    'anon ejecuta alguna');
end;
$$;

reset role;
drop function pg_temp.f41_try(uuid, text);
drop function pg_temp.f41_count(uuid, text);
drop function pg_temp.f41_reject(text, uuid, text, text, text[]);
drop function pg_temp.f41_ok(text, uuid, text);
drop function pg_temp.f41_assert(text, boolean, text);

-- ═══ F42 · Se revoca la política de visibilidad del 2026-09-23: embarques y declaraciones vuelven a verse ═══
-- 20261005190000 (docs/DECISIONES.md, 2026-10-05; docs/auditoria-coherencia.md §3, H12). Lo que vuelve a la interfaz no
-- puede abrir una puerta nueva. Riesgos que se miden por la API, con los actores reales del seed:
--   1. `shipment_reference` (columna nueva de logistics_vehicles y logistics_vehicles_scoped) NO le muestra a un asesor la
--      referencia de embarque de un vehículo que no ve: manda la RLS de vehicle_transport, como el resto de la vista;
--   2. el filtro por referencia de La cadena (p_shipment_id) no es un oráculo: un asesor que pide la referencia de un vehículo
--      ajeno cuenta cero, el dueño sí la encuentra (control positivo), no distingue mayúsculas ni espacios, y un uuid viejo
--      de embarque no rompe nada (ya no se castea);
--   3. el aviso de plazo de tributos llega a quien tiene la clave de declaraciones y la de la sección y ve la DUI (desde
--      20261005200000, H11: en el seed, dueño y admin), nunca a un asesor sin claves, y no avisa por una DUI ya pagada;
--      nadie lo ejecuta por la API (ni anon ni authenticated);
--   4. lo retirado no queda: notify_shipment_eta_due no existe, ningún job de pg_cron la llama, y la Bandeja ya no devuelve las
--      ocho columnas de aduana y embarque (ni las ve anon);
--   5. la papelera dice «en un embarque» con la referencia y el vehículo en curso (la ACL de _trash_preview no cambia: la fija
--      trash-parts.sql-parity.test.ts).
create function pg_temp.f42_try(p_actor uuid, p_sql text) returns text
language plpgsql as $f$
begin
  if p_actor is not null then
    perform set_config('request.jwt.claims', format('{"sub":"%s","role":"authenticated"}', p_actor), true);
    execute 'set local role authenticated';
  end if;
  begin
    execute p_sql;
    execute 'reset role';
    return 'ok';
  exception when others then
    execute 'reset role';
    return sqlstate || '|' || sqlerrm;
  end;
end $f$;

-- Cuántas filas devuelve un select para ese actor (-1 si falla).
create function pg_temp.f42_count(p_actor uuid, p_sql text) returns bigint
language plpgsql as $f$
declare
  v_n bigint;
begin
  perform set_config('request.jwt.claims', format('{"sub":"%s","role":"authenticated"}', p_actor), true);
  execute 'set local role authenticated';
  begin
    execute format('select count(*) from (%s) t', p_sql) into v_n;
  exception when others then
    v_n := -1;
  end;
  execute 'reset role';
  return v_n;
end $f$;

create function pg_temp.f42_assert(p_label text, p_cond boolean, p_detail text) returns void
language plpgsql as $f$
begin
  if coalesce(p_cond, false) then
    raise notice 'LEAK|PASS|F42|%', p_label;
  else
    raise notice 'LEAK|FAIL|F42|% — %', p_label, p_detail;
  end if;
end $f$;

do $$
declare
  v_owner  constant uuid := '00000000-0000-0000-0000-000000000001';
  v_admin  constant uuid := '00000000-0000-0000-0000-000000000002';
  v_adv    constant uuid := '00000000-0000-0000-0000-000000000003';
  v_adv2   constant uuid := '00000000-0000-0000-0000-000000000004';
  v_phase  uuid;
  v_final  uuid;
  v_veh_a  uuid;  -- del asesor 1, con referencia
  v_veh_b  uuid;  -- del asesor 2, con referencia
  v_veh_f  uuid;  -- del asesor 1, referencia, en una fase final
  v_decl   uuid;
  v_decl_paid uuid;
  v_veh_p  uuid;
  v_cat    uuid;
  v_n      bigint;
  v_cols   text[];
begin
  reset role;

  -- ───────── Fixtures (como postgres) ─────────
  select id into v_phase from public.vehicle_states where is_logistics_phase and is_active and not is_final order by sort_order limit 1;
  select id into v_final from public.vehicle_states where is_final and is_active order by sort_order limit 1;
  select id into v_cat from public.expense_categories where purpose_key = 'customs_taxes';
  perform pg_temp.f42_assert('fixture: la seed trae una fase de la cadena, una final y la categoría marcada de tributos',
    v_phase is not null and v_final is not null and v_cat is not null, 'falta alguna');

  insert into public.vehicles (lot, name, created_by, current_state_id) values ('LEAK-F42-A', 'LEAK-PROBE F42 A', v_adv, v_phase) returning id into v_veh_a;
  insert into public.vehicles (lot, name, created_by, current_state_id) values ('LEAK-F42-B', 'LEAK-PROBE F42 B', v_adv2, v_phase) returning id into v_veh_b;
  insert into public.vehicles (lot, name, created_by, current_state_id) values ('LEAK-F42-F', 'LEAK-PROBE F42 F', v_adv, v_final) returning id into v_veh_f;
  insert into public.vehicles (lot, name, created_by, current_state_id) values ('LEAK-F42-P', 'LEAK-PROBE F42 P', v_adv, v_phase) returning id into v_veh_p;
  insert into public.vehicle_transport (vehicle_id, booking_reference) values (v_veh_a, 'LEAK-PROBE F42 REF-A');
  insert into public.vehicle_transport (vehicle_id, booking_reference) values (v_veh_b, 'LEAK-PROBE F42 REF-B');
  insert into public.vehicle_transport (vehicle_id, booking_reference) values (v_veh_f, 'LEAK-PROBE F42 REF-F');

  -- Dos DUI que vencen hoy: una sin pagar (amparando al vehículo A) y otra pagada (amparando a P).
  insert into public.customs_declarations (dui_number, tax_due_date) values ('LEAK-F42-DUI', current_date) returning id into v_decl;
  insert into public.customs_declaration_vehicles (declaration_id, vehicle_id) values (v_decl, v_veh_a);
  insert into public.customs_declarations (dui_number, tax_due_date) values ('LEAK-F42-PAGADA', current_date) returning id into v_decl_paid;
  insert into public.customs_declaration_vehicles (declaration_id, vehicle_id) values (v_decl_paid, v_veh_p);
  insert into public.vehicle_expenses (vehicle_id, expense_category_id, kind, currency, amount) values (v_veh_p, v_cat, 'internal', 'usd', 1);

  -- ───────── 1. shipment_reference: manda la RLS ─────────
  perform pg_temp.f42_assert('control positivo: el dueño ve la referencia de los dos vehículos en logistics_vehicles',
    pg_temp.f42_count(v_owner, 'select 1 from public.logistics_vehicles where shipment_reference in (''LEAK-PROBE F42 REF-A'', ''LEAK-PROBE F42 REF-B'')') = 2,
    'no vio las dos');
  perform pg_temp.f42_assert('el asesor 1 ve la referencia del vehículo que registró (vista con ámbito)',
    pg_temp.f42_count(v_adv, 'select 1 from public.logistics_vehicles_scoped where shipment_reference = ''LEAK-PROBE F42 REF-A''') = 1,
    'no vio la suya');
  perform pg_temp.f42_assert('el asesor 1 NO ve la referencia del vehículo del asesor 2, ni por la vista con ámbito ni por la completa',
    pg_temp.f42_count(v_adv, 'select 1 from public.logistics_vehicles_scoped where shipment_reference = ''LEAK-PROBE F42 REF-B''') = 0
    and pg_temp.f42_count(v_adv, 'select 1 from public.logistics_vehicles where shipment_reference = ''LEAK-PROBE F42 REF-B''') = 0,
    'vio la ajena');
  perform pg_temp.f42_assert('las dos vistas siguen proyectando las mismas columnas (17: active_shipment_id se borró en H19)',
    (select count(*) from information_schema.columns where table_schema = 'public' and table_name = 'logistics_vehicles') = 17
    and (select count(*) from information_schema.columns where table_schema = 'public' and table_name = 'logistics_vehicles_scoped') = 17,
    'no son 17');
  perform pg_temp.f42_assert('anon no lee ninguna de las dos vistas',
    not has_table_privilege('anon', 'public.logistics_vehicles', 'select')
    and not has_table_privilege('anon', 'public.logistics_vehicles_scoped', 'select'),
    'anon lee alguna');

  -- ───────── 2. p_shipment_id recibe una referencia: no es un oráculo ─────────
  perform pg_temp.f42_assert('control positivo: el dueño encuentra el vehículo por la referencia, sin distinguir mayúsculas ni espacios',
    pg_temp.f42_count(v_owner, 'select * from public.logistics_chain_summary(p_scoped => false, p_shipment_id => ''  leak-probe f42 ref-b '') where state_id is not null and vehicle_count > 0') >= 1,
    'no lo encontró');
  perform pg_temp.f42_assert('el asesor 1, pidiendo la referencia de un vehículo ajeno, cuenta cero (no es un oráculo)',
    coalesce((select sum(s.vehicle_count) from (select * from public.logistics_chain_summary(p_scoped => true, p_shipment_id => 'LEAK-PROBE F42 REF-B')) s), 0) = 0
    or pg_temp.f42_count(v_adv, 'select * from public.logistics_chain_summary(p_scoped => true, p_shipment_id => ''LEAK-PROBE F42 REF-B'') where vehicle_count > 0') = 0,
    'contó el ajeno');
  perform pg_temp.f42_assert('un uuid de embarque viejo no rompe el filtro: ya no se castea, es una referencia que nadie tiene',
    pg_temp.f42_count(v_owner, 'select * from public.logistics_chain_summary(p_scoped => false, p_shipment_id => ''11111111-1111-1111-1111-111111111111'') where vehicle_count > 0') = 0,
    'falló o devolvió filas');
  perform pg_temp.f42_assert('«none» = sin referencia sigue andando',
    pg_temp.f42_count(v_owner, 'select * from public.logistics_chain_summary(p_scoped => false, p_shipment_id => ''none'') where vehicle_count > 0') >= 1,
    'no devolvió nada');

  -- ───────── 3. El aviso de plazo de tributos ─────────
  perform set_config('request.jwt.claims', '', true);
  perform public.notify_customs_tax_due();
  perform pg_temp.f42_assert('el aviso de tributos llega a dueño y admin por la DUI sin pagar (tienen las claves de declaraciones, de la sección y «todos»)',
    (select count(*) from public.notifications n where n.type = 'customs_tax_due' and n.ref_id = v_decl and n.recipient_id in (v_owner, v_admin)) = 2,
    'no llegó a los dos');
  perform pg_temp.f42_assert('… y a ningún asesor sin claves de logística: ni los que registraron los vehículos de la DUI',
    not exists (select 1 from public.notifications n where n.type = 'customs_tax_due' and n.ref_id in (v_decl, v_decl_paid) and n.recipient_id in (v_adv, v_adv2)),
    'le llegó a un asesor');
  perform pg_temp.f42_assert('no avisa por una DUI ya pagada (la definición es la de logistics_customs_tax_status)',
    not exists (select 1 from public.notifications n where n.type = 'customs_tax_due' and n.ref_id = v_decl_paid),
    'avisó por la pagada');
  perform pg_temp.f42_assert('un asesor no lee el aviso de otro: su campanita no trae ninguno de estos',
    pg_temp.f42_count(v_adv, format('select 1 from public.notifications where ref_id = %L', v_decl)) = 0,
    'lo vio');
  perform pg_temp.f42_assert('nadie ejecuta notify_customs_tax_due por la API: ni anon ni authenticated',
    not has_function_privilege('anon', 'public.notify_customs_tax_due()', 'execute')
    and not has_function_privilege('authenticated', 'public.notify_customs_tax_due()', 'execute')
    and left(pg_temp.f42_try(v_adv, 'select public.notify_customs_tax_due()'), 6) = '42501|',
    'se pudo ejecutar');

  -- ───────── 4. Lo retirado ─────────
  perform pg_temp.f42_assert('notify_shipment_eta_due ya no existe',
    to_regprocedure('public.notify_shipment_eta_due()') is null, 'existe');
  perform pg_temp.f42_assert('ningún job de pg_cron llama a notify_shipment_eta_due, y el de tributos está programado',
    not exists (select 1 from cron.job where command ilike '%notify_shipment_eta_due%')
    and exists (select 1 from cron.job where jobname = 'logistics-customs-tax-due'),
    'job de más o de menos');
  select array_agg(a) into v_cols from (
    select unnest(p.proargnames) a from pg_proc p
     where p.pronamespace = 'public'::regnamespace
       and p.proname in ('logistics_inbox_facts', 'logistics_inbox_summary', 'logistics_inbox_rows')
  ) c where a ~ '^(customs_|shipment_)';
  perform pg_temp.f42_assert('la Bandeja ya no devuelve las columnas de aduana y embarque',
    v_cols is null, 'columnas: ' || coalesce(array_to_string(v_cols, ', '), ''));
  perform pg_temp.f42_assert('anon no ejecuta ninguna de las funciones que se redefinieron o recrearon',
    not has_function_privilege('anon', 'public.logistics_inbox_facts(boolean, date, integer)', 'execute')
    and not has_function_privilege('anon', 'public.logistics_inbox_summary(boolean, date, integer)', 'execute')
    and not has_function_privilege('anon', 'public.logistics_inbox_rows(boolean, date, integer, integer)', 'execute')
    and not has_function_privilege('anon', 'public.logistics_chain_scope(boolean, text, integer, text, text, text[], boolean, uuid[])', 'execute')
    and not has_function_privilege('anon', 'public.trash_bulk_candidates(text)', 'execute')
    and not has_function_privilege('anon', 'public._trash_preview(jsonb)', 'execute'),
    'anon ejecuta alguna');

  -- ───────── 5. La papelera: «en un embarque» = referencia + en curso ─────────
  perform pg_temp.f42_assert('la vista previa del dueño avisa «embarque activo» del vehículo con referencia en curso',
    exists (select 1 from jsonb_array_elements(
              (select (r -> 'warnings') from (
                 select (public._trash_preview(jsonb_build_array(jsonb_build_object('origin', 'usa', 'id', v_veh_a))) -> 'roots' -> 0) r) t)) w
             where w ->> 'code' = 'embarque_activo'),
    'no avisó');
  perform pg_temp.f42_assert('… y no avisa del que tiene la referencia pero está en una fase final',
    not exists (select 1 from jsonb_array_elements(
              (select (r -> 'warnings') from (
                 select (public._trash_preview(jsonb_build_array(jsonb_build_object('origin', 'usa', 'id', v_veh_f))) -> 'roots' -> 0) r) t)) w
             where w ->> 'code' = 'embarque_activo'),
    'avisó de uno que no está en curso');
end;
$$;

reset role;
drop function pg_temp.f42_try(uuid, text);
drop function pg_temp.f42_count(uuid, text);
drop function pg_temp.f42_assert(text, boolean, text);

-- ═══ F43 · La sección Logística se abre por clave: un rol adicional con cada combinación de claves contra cada lector ═══
-- 20261005200000 (docs/DECISIONES.md, 2026-10-05, «La sección Logística se abre por clave»; docs/auditoria-coherencia.md, H11).
-- Hasta acá a `(logistica)` entraban sólo dueño y admin (por rol), y varios lectores y DEFINER confiaban en eso. Ahora entra
-- un rol adicional sobre un asesor, con las claves que le dé el dueño. Se le da al asesor 1 un rol de la sonda y se recorren
-- las 2⁸ = 256 combinaciones de las ocho claves de la sección (section.read, read.all, transport.write, customs.write,
-- document.write, expense.write, margin.read, state.transition.any) contra cada lector y cada escritura, como ese asesor, y
-- se compara con lo que la clave y el ALCANCE permiten: lo propio (vehículos que creó), o todo con read.all. Riesgos:
--   1. un lector que muestra lo ajeno sin read.all: las cinco tablas de la logística, La cadena / la Bandeja / las tareas de
--      documentos / la cobertura (por logistics_chain_scope, aunque el cliente mande p_scoped = false), los grupos de
--      embarque, la lista de declaraciones y el nombre de un contacto (logistics_contact_names);
--   2. una escritura que pasa sobre lo ajeno con la clave sola: INSERT/UPDATE en transporte, gastos, documentos y la tabla
--      puente de la DUI; editar una DUI que se ve sólo en parte; get_vehicle_margin, delete_vehicle_document y
--      delete_vehicle_expense (los tres DEFINER que confiaban en «sólo dueño y admin tienen la clave»);
--   3. una clave que no abre lo que dice: lo propio tiene que pasar con la clave (control positivo en cada combinación);
--   4. el aviso de tributos: llega con customs.write + section.read a la DUI que ve, y no sin alguna de las dos;
--   5. las dos funciones internas del aviso (_user_has_permission, _user_can_access_vehicle_logistics) espejan a las de
--      verdad bajo la identidad de cada usuario, y nadie las ejecuta por la API;
--   6. «propios» de la vista de La cadena (logistics_vehicles_scoped) es el mismo conjunto que can_access_vehicle_logistics
--      para cada asesor: si no, La cadena enlazaría a una ficha que da 404.
-- NO se mide (anotado como H20, sin arreglar): change_vehicle_state con logistics.state.transition.any no mira el alcance.
create function pg_temp.f43_count(p_actor uuid, p_sql text) returns bigint
language plpgsql as $f$
declare
  v_n bigint;
begin
  perform set_config('request.jwt.claims', format('{"sub":"%s","role":"authenticated"}', p_actor), true);
  execute 'set local role authenticated';
  begin
    execute format('select count(*) from (%s) t', p_sql) into v_n;
  exception when others then
    v_n := -1;
  end;
  execute 'reset role';
  return v_n;
end $f$;

-- Un valor escalar (bigint) como el actor; -1 si falla.
create function pg_temp.f43_scalar(p_actor uuid, p_sql text) returns bigint
language plpgsql as $f$
declare
  v_n bigint;
begin
  perform set_config('request.jwt.claims', format('{"sub":"%s","role":"authenticated"}', p_actor), true);
  execute 'set local role authenticated';
  begin
    execute p_sql into v_n;
  exception when others then
    v_n := -1;
  end;
  execute 'reset role';
  return coalesce(v_n, 0);
end $f$;

-- Los ids que devuelve un select de una columna uuid, como el actor (ordenados; null si falla).
create function pg_temp.f43_ids(p_actor uuid, p_sql text) returns uuid[]
language plpgsql as $f$
declare
  v_ids uuid[];
begin
  perform set_config('request.jwt.claims', format('{"sub":"%s","role":"authenticated"}', p_actor), true);
  execute 'set local role authenticated';
  begin
    execute format('select coalesce(array_agg(id order by id), ''{}''::uuid[]) from (%s) t', p_sql) into v_ids;
  exception when others then
    v_ids := null;
  end;
  execute 'reset role';
  return v_ids;
end $f$;

-- Ejecuta una escritura como el actor y la DESHACE (sub-transacción): 'ok:<filas>' o el SQLSTATE.
create function pg_temp.f43_probe(p_actor uuid, p_sql text) returns text
language plpgsql as $f$
declare
  v_rows bigint;
  v_out  text;
begin
  perform set_config('request.jwt.claims', format('{"sub":"%s","role":"authenticated"}', p_actor), true);
  execute 'set local role authenticated';
  begin
    execute p_sql;
    get diagnostics v_rows = row_count;
    v_out := 'ok:' || v_rows;
    raise exception 'f43 rollback' using errcode = 'F4300';
  exception
    when sqlstate 'F4300' then null;
    when others then v_out := sqlstate;
  end;
  execute 'reset role';
  return v_out;
end $f$;

create function pg_temp.f43_assert(p_label text, p_cond boolean, p_detail text) returns void
language plpgsql as $f$
begin
  if coalesce(p_cond, false) then
    raise notice 'LEAK|PASS|F43|%', p_label;
  else
    raise notice 'LEAK|FAIL|F43|% — %', p_label, p_detail;
  end if;
end $f$;

do $$
declare
  v_owner  constant uuid := '00000000-0000-0000-0000-000000000001';
  v_admin  constant uuid := '00000000-0000-0000-0000-000000000002';
  v_adv    constant uuid := '00000000-0000-0000-0000-000000000003';
  v_adv2   constant uuid := '00000000-0000-0000-0000-000000000004';
  c_keys   constant text[] := array[
    'logistics.section.read', 'logistics.read.all', 'logistics.transport.write', 'logistics.customs.write',
    'logistics.document.write', 'logistics.expense.write', 'logistics.margin.read', 'logistics.state.transition.any'];
  v_phase  uuid;
  v_cat    uuid;
  v_dtype  uuid;
  v_role   uuid;
  v_a uuid; v_b uuid; v_c uuid; v_d uuid; v_e uuid; v_f uuid;  -- a, b, e del asesor 1; c, d, f del asesor 2
  v_doc_a uuid; v_doc_c uuid; v_exp_a uuid; v_exp_c uuid;
  v_decl_own uuid; v_decl_mix uuid; v_decl_oth uuid;
  v_co_own uuid; v_co_oth uuid;
  v_owner_all_chain bigint; v_owner_own_chain bigint;
  v_owner_all_inbox bigint; v_owner_own_inbox bigint;
  v_owner_all_tasks bigint; v_owner_own_tasks bigint;
  v_owner_all_cov bigint;   v_owner_own_cov bigint;
  v_mask   int;
  v_has    boolean[];
  sec boolean; ra boolean; tw boolean; cw boolean; dw boolean; ew boolean; mr boolean;
  v_fail   jsonb := '{}'::jsonb;  -- lector → primera combinación que falló
  v_got    text;
  v_n      bigint;
  v_u      record;
  v_mism   bigint;
  v_reader text;
  v_readers text[] := array[
    'tabla vehicle_transport', 'tabla vehicle_documents', 'tabla vehicle_expenses', 'tabla customs_declarations',
    'tabla customs_declaration_vehicles', 'La cadena (logistics_chain_summary, p_scoped = false)',
    'la Bandeja (logistics_inbox_facts, p_scoped = false)', 'Archivos (logistics_document_task_facts, p_scoped = false)',
    'Medición (logistics_document_coverage, p_scoped = false)', 'Embarques (vehicle_shipment_groups)',
    'Declaraciones (customs_declaration_list)', 'logistics_contact_names',
    'get_vehicle_margin', 'delete_vehicle_document', 'delete_vehicle_expense',
    'INSERT vehicle_expenses', 'INSERT vehicle_documents', 'UPDATE vehicle_transport', 'INSERT vehicle_transport',
    'INSERT customs_declaration_vehicles', 'UPDATE customs_declarations', 'logistics_contact_options',
    'aviso de tributos', '_user_has_permission = has_permission', '_user_can_access_vehicle_logistics = can_access_vehicle_logistics'];
begin
  reset role;

  -- ───────── Fixtures (como postgres) ─────────
  select id into v_phase from public.vehicle_states
   where is_logistics_phase and is_active and not is_final and allows_container_assignment and allows_customs_declaration
     and not exists (select 1 from public.vehicle_state_requirements r where r.state_id = vehicle_states.id and r.is_blocking)
   order by sort_order limit 1;
  select id into v_cat from public.expense_categories where is_active order by sort_order limit 1;
  select id into v_dtype from public.document_types where is_active order by sort_order limit 1;
  perform pg_temp.f43_assert('fixture: una fase de la cadena con contenedor y declaración y sin requisitos bloqueantes, una categoría de gasto y un tipo de documento',
    v_phase is not null and v_cat is not null and v_dtype is not null, 'falta alguna');

  insert into public.vehicles (lot, name, created_by, current_state_id) values ('LEAK-F43-A', 'LEAK-F43 OWN A', v_adv,  v_phase) returning id into v_a;
  insert into public.vehicles (lot, name, created_by, current_state_id) values ('LEAK-F43-B', 'LEAK-F43 OWN B', v_adv,  v_phase) returning id into v_b;
  insert into public.vehicles (lot, name, created_by, current_state_id) values ('LEAK-F43-E', 'LEAK-F43 OWN E', v_adv,  v_phase) returning id into v_e;
  insert into public.vehicles (lot, name, created_by, current_state_id) values ('LEAK-F43-C', 'LEAK-F43 OTHER C', v_adv2, v_phase) returning id into v_c;
  insert into public.vehicles (lot, name, created_by, current_state_id) values ('LEAK-F43-D', 'LEAK-F43 OTHER D', v_adv2, v_phase) returning id into v_d;
  insert into public.vehicles (lot, name, created_by, current_state_id) values ('LEAK-F43-F', 'LEAK-F43 OTHER F', v_adv2, v_phase) returning id into v_f;
  insert into public.vehicle_transport (vehicle_id, booking_reference) values (v_a, 'LEAK-F43-REF-OWN'), (v_c, 'LEAK-F43-REF-OTHER');
  insert into public.vehicle_documents (vehicle_id, document_type_id, filename) values (v_a, v_dtype, 'leak-f43-a.pdf') returning id into v_doc_a;
  insert into public.vehicle_documents (vehicle_id, document_type_id, filename) values (v_c, v_dtype, 'leak-f43-c.pdf') returning id into v_doc_c;
  insert into public.vehicle_expenses (vehicle_id, expense_category_id, kind, currency, amount) values (v_a, v_cat, 'internal', 'usd', 1) returning id into v_exp_a;
  insert into public.vehicle_expenses (vehicle_id, expense_category_id, kind, currency, amount) values (v_c, v_cat, 'internal', 'usd', 1) returning id into v_exp_c;
  insert into public.contact_companies (name, owner_id, visibility) values ('LEAK-F43 Despachante propio', v_owner, 'shared') returning id into v_co_own;
  insert into public.contact_companies (name, owner_id, visibility) values ('LEAK-F43 Despachante ajeno', v_owner, 'shared') returning id into v_co_oth;
  -- Tres DUI sin pagar que vencen hoy: la del vehículo propio (A), la que ampara uno propio y uno ajeno (B, D) y la ajena (C).
  insert into public.customs_declarations (dui_number, tax_due_date, broker_company_id) values ('LEAK-F43-DUI-OWN', current_date, v_co_own) returning id into v_decl_own;
  insert into public.customs_declarations (dui_number, tax_due_date) values ('LEAK-F43-DUI-MIX', current_date) returning id into v_decl_mix;
  insert into public.customs_declarations (dui_number, tax_due_date, broker_company_id) values ('LEAK-F43-DUI-OTHER', current_date, v_co_oth) returning id into v_decl_oth;
  insert into public.customs_declaration_vehicles (declaration_id, vehicle_id)
  values (v_decl_own, v_a), (v_decl_mix, v_b), (v_decl_mix, v_d), (v_decl_oth, v_c);

  -- El rol adicional de la sonda, sobre el asesor 1 (como lo crearía el dueño en /configuracion/roles).
  insert into public.roles (key, name) values ('leak_f43_logistica', 'LEAK-F43 Encargado de logística') returning id into v_role;
  insert into public.user_roles (user_id, role_id) values (v_adv, v_role);

  -- Lo que ve el dueño (todo) y lo que ve el dueño de los vehículos del asesor 1: el oráculo de los agregados.
  v_owner_all_chain := pg_temp.f43_scalar(v_owner, 'select coalesce(sum(vehicle_count), 0) from public.logistics_chain_summary(p_scoped => false, p_q => ''LEAK-F43'')');
  v_owner_own_chain := pg_temp.f43_scalar(v_owner, 'select coalesce(sum(vehicle_count), 0) from public.logistics_chain_summary(p_scoped => false, p_q => ''LEAK-F43 OWN'')');
  v_owner_all_inbox := pg_temp.f43_count(v_owner, 'select 1 from public.logistics_inbox_facts(false) where name like ''LEAK-F43 %''');
  v_owner_own_inbox := pg_temp.f43_count(v_owner, 'select 1 from public.logistics_inbox_facts(false) where name like ''LEAK-F43 OWN%''');
  v_owner_all_tasks := pg_temp.f43_count(v_owner, 'select 1 from public.logistics_document_task_facts(false) where vehicle_name like ''LEAK-F43 %''');
  v_owner_own_tasks := pg_temp.f43_count(v_owner, 'select 1 from public.logistics_document_task_facts(false) where vehicle_name like ''LEAK-F43 OWN%''');
  v_owner_all_cov := pg_temp.f43_scalar(v_owner, 'select coalesce(sum(vehicles), 0) from public.logistics_document_coverage(p_scoped => false, p_q => ''LEAK-F43'')');
  v_owner_own_cov := pg_temp.f43_scalar(v_owner, 'select coalesce(sum(vehicles), 0) from public.logistics_document_coverage(p_scoped => false, p_q => ''LEAK-F43 OWN'')');
  perform pg_temp.f43_assert('control positivo: el dueño ve los seis vehículos de la sonda en La cadena y tres son del asesor 1',
    v_owner_all_chain = 6 and v_owner_own_chain = 3 and v_owner_all_inbox = 6 and v_owner_own_inbox = 3,
    format('cadena %s/%s, bandeja %s/%s', v_owner_all_chain, v_owner_own_chain, v_owner_all_inbox, v_owner_own_inbox));

  -- ───────── Las 256 combinaciones ─────────
  for v_mask in 0..255 loop
    delete from public.role_permissions where role_id = v_role;
    v_has := array[]::boolean[];
    for i in 1..8 loop
      v_has := v_has || ((v_mask >> (i - 1)) & 1 = 1);
      if v_has[i] then
        insert into public.role_permissions (role_id, permission_key) values (v_role, c_keys[i]);
      end if;
    end loop;
    sec := v_has[1]; ra := v_has[2]; tw := v_has[3]; cw := v_has[4]; dw := v_has[5]; ew := v_has[6]; mr := v_has[7];

    -- 1. Lectores
    v_reader := v_readers[1];
    v_n := pg_temp.f43_count(v_adv, format('select 1 from public.vehicle_transport where vehicle_id in (%L, %L)', v_a, v_c));
    if v_n <> (case when ra then 2 else 1 end) and not v_fail ? v_reader then v_fail := v_fail || jsonb_build_object(v_reader, format('máscara %s: %s', v_mask, v_n)); end if;
    v_reader := v_readers[2];
    v_n := pg_temp.f43_count(v_adv, format('select 1 from public.vehicle_documents where id in (%L, %L)', v_doc_a, v_doc_c));
    if v_n <> (case when ra then 2 else 1 end) and not v_fail ? v_reader then v_fail := v_fail || jsonb_build_object(v_reader, format('máscara %s: %s', v_mask, v_n)); end if;
    v_reader := v_readers[3];
    v_n := pg_temp.f43_count(v_adv, format('select 1 from public.vehicle_expenses where id in (%L, %L)', v_exp_a, v_exp_c));
    if v_n <> (case when ra then 2 else 1 end) and not v_fail ? v_reader then v_fail := v_fail || jsonb_build_object(v_reader, format('máscara %s: %s', v_mask, v_n)); end if;
    v_reader := v_readers[4];
    v_n := pg_temp.f43_count(v_adv, format('select 1 from public.customs_declarations where id in (%L, %L, %L)', v_decl_own, v_decl_mix, v_decl_oth));
    if v_n <> (case when ra then 3 else 2 end) and not v_fail ? v_reader then v_fail := v_fail || jsonb_build_object(v_reader, format('máscara %s: %s', v_mask, v_n)); end if;
    v_reader := v_readers[5];
    v_n := pg_temp.f43_count(v_adv, format('select 1 from public.customs_declaration_vehicles where declaration_id in (%L, %L, %L)', v_decl_own, v_decl_mix, v_decl_oth));
    if v_n <> (case when ra then 4 else 2 end) and not v_fail ? v_reader then v_fail := v_fail || jsonb_build_object(v_reader, format('máscara %s: %s', v_mask, v_n)); end if;
    v_reader := v_readers[6];
    v_n := pg_temp.f43_scalar(v_adv, 'select coalesce(sum(vehicle_count), 0) from public.logistics_chain_summary(p_scoped => false, p_q => ''LEAK-F43'')');
    if v_n <> (case when ra then v_owner_all_chain else v_owner_own_chain end) and not v_fail ? v_reader then v_fail := v_fail || jsonb_build_object(v_reader, format('máscara %s: %s', v_mask, v_n)); end if;
    v_reader := v_readers[7];
    v_n := pg_temp.f43_count(v_adv, 'select 1 from public.logistics_inbox_facts(false) where name like ''LEAK-F43 %''');
    if v_n <> (case when ra then v_owner_all_inbox else v_owner_own_inbox end) and not v_fail ? v_reader then v_fail := v_fail || jsonb_build_object(v_reader, format('máscara %s: %s', v_mask, v_n)); end if;
    v_reader := v_readers[8];
    v_n := pg_temp.f43_count(v_adv, 'select 1 from public.logistics_document_task_facts(false) where vehicle_name like ''LEAK-F43 %''');
    if v_n <> (case when ra then v_owner_all_tasks else v_owner_own_tasks end) and not v_fail ? v_reader then v_fail := v_fail || jsonb_build_object(v_reader, format('máscara %s: %s', v_mask, v_n)); end if;
    v_reader := v_readers[9];
    v_n := pg_temp.f43_scalar(v_adv, 'select coalesce(sum(vehicles), 0) from public.logistics_document_coverage(p_scoped => false, p_q => ''LEAK-F43'')');
    if v_n <> (case when ra then v_owner_all_cov else v_owner_own_cov end) and not v_fail ? v_reader then v_fail := v_fail || jsonb_build_object(v_reader, format('máscara %s: %s', v_mask, v_n)); end if;
    v_reader := v_readers[10];
    v_n := pg_temp.f43_count(v_adv, format('select 1 from public.vehicle_shipment_groups(array[%L]::uuid[], ''LEAK-F43-REF-%%'', 100, 0)', v_phase));
    if v_n <> (case when ra then 2 else 1 end) and not v_fail ? v_reader then v_fail := v_fail || jsonb_build_object(v_reader, format('máscara %s: %s', v_mask, v_n)); end if;
    v_reader := v_readers[11];
    v_n := pg_temp.f43_count(v_adv, 'select 1 from public.customs_declaration_list(p_q => ''LEAK-F43-DUI-%'', p_include_finished => true, p_limit => 50)');
    if v_n <> (case when ra then 3 else 2 end) and not v_fail ? v_reader then v_fail := v_fail || jsonb_build_object(v_reader, format('máscara %s: %s', v_mask, v_n)); end if;
    v_reader := v_readers[12];
    v_n := pg_temp.f43_count(v_adv, format('select 1 from public.logistics_contact_names(array[%L, %L]::uuid[])', v_co_own, v_co_oth));
    if v_n <> (case when ra then 2 else 1 end) and not v_fail ? v_reader then v_fail := v_fail || jsonb_build_object(v_reader, format('máscara %s: %s', v_mask, v_n)); end if;

    -- 2. Los tres DEFINER que confiaban en «sólo dueño y admin»
    v_reader := v_readers[13];
    v_got := pg_temp.f43_probe(v_adv, format('select public.get_vehicle_margin(%L)', v_a)) || '/' || pg_temp.f43_probe(v_adv, format('select public.get_vehicle_margin(%L)', v_c));
    if v_got <> ((case when mr then 'ok:1' else 'P0001' end) || '/' || (case when mr and ra then 'ok:1' else 'P0001' end)) and not v_fail ? v_reader then v_fail := v_fail || jsonb_build_object(v_reader, format('máscara %s: %s', v_mask, v_got)); end if;
    v_reader := v_readers[14];
    v_got := pg_temp.f43_probe(v_adv, format('select public.delete_vehicle_document(%L)', v_doc_a)) || '/' || pg_temp.f43_probe(v_adv, format('select public.delete_vehicle_document(%L)', v_doc_c));
    if v_got <> ((case when dw then 'ok:1' else 'P0001' end) || '/' || (case when dw and ra then 'ok:1' else 'P0001' end)) and not v_fail ? v_reader then v_fail := v_fail || jsonb_build_object(v_reader, format('máscara %s: %s', v_mask, v_got)); end if;
    v_reader := v_readers[15];
    v_got := pg_temp.f43_probe(v_adv, format('select public.delete_vehicle_expense(%L, %L)', v_a, v_exp_a)) || '/' || pg_temp.f43_probe(v_adv, format('select public.delete_vehicle_expense(%L, %L)', v_c, v_exp_c));
    if v_got <> ((case when ew then 'ok:1' else 'P0001' end) || '/' || (case when ew and ra then 'ok:1' else 'P0001' end)) and not v_fail ? v_reader then v_fail := v_fail || jsonb_build_object(v_reader, format('máscara %s: %s', v_mask, v_got)); end if;

    -- 3. Las escrituras por la API: la clave Y el vehículo al alcance
    v_reader := v_readers[16];
    v_got := pg_temp.f43_probe(v_adv, format('insert into public.vehicle_expenses (vehicle_id, expense_category_id, kind, currency, amount) values (%L, %L, ''internal'', ''usd'', 2)', v_a, v_cat))
          || '/' || pg_temp.f43_probe(v_adv, format('insert into public.vehicle_expenses (vehicle_id, expense_category_id, kind, currency, amount) values (%L, %L, ''internal'', ''usd'', 2)', v_c, v_cat));
    if v_got <> ((case when ew then 'ok:1' else '42501' end) || '/' || (case when ew and ra then 'ok:1' else '42501' end)) and not v_fail ? v_reader then v_fail := v_fail || jsonb_build_object(v_reader, format('máscara %s: %s', v_mask, v_got)); end if;
    v_reader := v_readers[17];
    v_got := pg_temp.f43_probe(v_adv, format('insert into public.vehicle_documents (vehicle_id, document_type_id, filename) values (%L, %L, ''f43.pdf'')', v_a, v_dtype))
          || '/' || pg_temp.f43_probe(v_adv, format('insert into public.vehicle_documents (vehicle_id, document_type_id, filename) values (%L, %L, ''f43.pdf'')', v_c, v_dtype));
    if v_got <> ((case when dw then 'ok:1' else '42501' end) || '/' || (case when dw and ra then 'ok:1' else '42501' end)) and not v_fail ? v_reader then v_fail := v_fail || jsonb_build_object(v_reader, format('máscara %s: %s', v_mask, v_got)); end if;
    v_reader := v_readers[18];
    v_got := pg_temp.f43_probe(v_adv, format('update public.vehicle_transport set notes = ''f43'' where vehicle_id = %L', v_a))
          || '/' || pg_temp.f43_probe(v_adv, format('update public.vehicle_transport set notes = ''f43'' where vehicle_id = %L', v_c));
    if v_got <> ((case when tw then 'ok:1' else 'ok:0' end) || '/' || (case when tw and ra then 'ok:1' else 'ok:0' end)) and not v_fail ? v_reader then v_fail := v_fail || jsonb_build_object(v_reader, format('máscara %s: %s', v_mask, v_got)); end if;
    v_reader := v_readers[19];
    v_got := pg_temp.f43_probe(v_adv, format('insert into public.vehicle_transport (vehicle_id, notes) values (%L, ''f43'')', v_e))
          || '/' || pg_temp.f43_probe(v_adv, format('insert into public.vehicle_transport (vehicle_id, notes) values (%L, ''f43'')', v_f));
    if v_got <> ((case when tw then 'ok:1' else '42501' end) || '/' || (case when tw and ra then 'ok:1' else '42501' end)) and not v_fail ? v_reader then v_fail := v_fail || jsonb_build_object(v_reader, format('máscara %s: %s', v_mask, v_got)); end if;
    v_reader := v_readers[20];
    v_got := pg_temp.f43_probe(v_adv, format('insert into public.customs_declaration_vehicles (declaration_id, vehicle_id) values (%L, %L)', v_decl_own, v_e))
          || '/' || pg_temp.f43_probe(v_adv, format('insert into public.customs_declaration_vehicles (declaration_id, vehicle_id) values (%L, %L)', v_decl_own, v_f));
    if v_got <> ((case when cw then 'ok:1' else '42501' end) || '/' || (case when cw and ra then 'ok:1' else '42501' end)) and not v_fail ? v_reader then v_fail := v_fail || jsonb_build_object(v_reader, format('máscara %s: %s', v_mask, v_got)); end if;
    v_reader := v_readers[21];
    v_got := pg_temp.f43_probe(v_adv, format('update public.customs_declarations set notes = ''f43'' where id = %L', v_decl_own))
          || '/' || pg_temp.f43_probe(v_adv, format('update public.customs_declarations set notes = ''f43'' where id = %L', v_decl_mix))
          || '/' || pg_temp.f43_probe(v_adv, format('update public.customs_declarations set notes = ''f43'' where id = %L', v_decl_oth));
    if v_got <> ((case when cw then 'ok:1' else 'ok:0' end) || '/' || (case when cw and ra then 'ok:1' else 'ok:0' end) || '/' || (case when cw and ra then 'ok:1' else 'ok:0' end))
       and not v_fail ? v_reader then v_fail := v_fail || jsonb_build_object(v_reader, format('máscara %s: %s', v_mask, v_got)); end if;
    v_reader := v_readers[22];
    v_got := pg_temp.f43_probe(v_adv, 'select * from public.logistics_contact_options()');
    if ((v_got like 'ok:%') <> (cw or ew) or (not (cw or ew) and v_got <> '42501')) and not v_fail ? v_reader then v_fail := v_fail || jsonb_build_object(v_reader, format('máscara %s: %s', v_mask, v_got)); end if;

    -- 4. El aviso de tributos (como pg_cron: postgres, sin identidad)
    v_reader := v_readers[23];
    delete from public.notifications where recipient_id = v_adv and type = 'customs_tax_due';
    perform set_config('request.jwt.claims', '', true);
    perform public.notify_customs_tax_due();
    v_got := (select count(*) from public.notifications where recipient_id = v_adv and type = 'customs_tax_due' and ref_id = v_decl_own)::text
          || '/' || (select count(*) from public.notifications where recipient_id = v_adv and type = 'customs_tax_due' and ref_id = v_decl_mix)::text
          || '/' || (select count(*) from public.notifications where recipient_id = v_adv and type = 'customs_tax_due' and ref_id = v_decl_oth)::text;
    if v_got <> ((case when cw and sec then '1' else '0' end) || '/' || (case when cw and sec then '1' else '0' end) || '/' || (case when cw and sec and ra then '1' else '0' end))
       and not v_fail ? v_reader then v_fail := v_fail || jsonb_build_object(v_reader, format('máscara %s: %s', v_mask, v_got)); end if;

    -- 5. Las dos internas del aviso, contra las de verdad, con la identidad del asesor
    v_reader := v_readers[24];
    for i in 1..8 loop
      if public._user_has_permission(v_adv, c_keys[i])
         <> (pg_temp.f43_scalar(v_adv, format('select public.has_permission(%L)::int', c_keys[i])) = 1)
         and not v_fail ? v_reader then
        v_fail := v_fail || jsonb_build_object(v_reader, format('máscara %s: %s', v_mask, c_keys[i]));
      end if;
    end loop;
    v_reader := v_readers[25];
    if pg_temp.f43_ids(v_adv, 'select v.id from public.vehicles v where v.deleted_at is null and public.can_access_vehicle_logistics(v.id)')
       is distinct from (select coalesce(array_agg(v.id order by v.id), '{}'::uuid[]) from public.vehicles v
                          where v.deleted_at is null and public._user_can_access_vehicle_logistics(v_adv, v.id))
       and not v_fail ? v_reader then
      v_fail := v_fail || jsonb_build_object(v_reader, format('máscara %s: los conjuntos difieren', v_mask));
    end if;
  end loop;

  foreach v_reader in array v_readers loop
    perform pg_temp.f43_assert(format('%s: las 256 combinaciones dan lo que la clave y el alcance permiten', v_reader),
      not v_fail ? v_reader, coalesce(v_fail ->> v_reader, ''));
  end loop;

  -- ───────── 6. Para cada usuario del seed ─────────
  delete from public.role_permissions where role_id = v_role;
  for v_u in select p.id, p.email from public.profiles p where not p.is_blocked order by p.email loop
    -- _user_can_access_vehicle_logistics corre como postgres (nadie más la ejecuta); can_access_vehicle_logistics, como el usuario.
    perform pg_temp.f43_assert(format('%s: _user_can_access_vehicle_logistics = can_access_vehicle_logistics en cada vehículo', v_u.email),
      pg_temp.f43_ids(v_u.id, 'select v.id from public.vehicles v where v.deleted_at is null and public.can_access_vehicle_logistics(v.id)')
      is not distinct from (select coalesce(array_agg(v.id order by v.id), '{}'::uuid[]) from public.vehicles v
                             where v.deleted_at is null and public._user_can_access_vehicle_logistics(v_u.id, v.id)),
      'los conjuntos difieren');
    perform pg_temp.f43_assert(format('%s: _user_has_permission = has_permission en cada clave del catálogo', v_u.email),
      not exists (select 1 from public.permissions k
                   where public._user_has_permission(v_u.id, k.key)
                         <> (pg_temp.f43_scalar(v_u.id, format('select public.has_permission(%L)::int', k.key)) = 1)),
      'alguna clave difiere');
    -- «propios» de La cadena = can_access_vehicle_logistics, en los dos sentidos (sólo tiene sentido sin read.all).
    if not public._user_has_permission(v_u.id, 'logistics.read.all') then
      v_mism := pg_temp.f43_scalar(v_u.id,
        'select count(*) from public.vehicles v where v.deleted_at is null and (exists (select 1 from public.logistics_vehicles_scoped s where s.id = v.id)) <> public.can_access_vehicle_logistics(v.id)');
      perform pg_temp.f43_assert(format('%s: los «propios» de La cadena son exactamente los vehículos a su alcance (una fila de La cadena nunca enlaza a una ficha que da 404)', v_u.email),
        v_mism = 0, format('%s distintos', v_mism));
    end if;
  end loop;

  -- ───────── 7. ACL ─────────
  perform pg_temp.f43_assert('nadie de la aplicación ejecuta las dos funciones internas del aviso (serían una sonda de permisos y de alcance)',
    not has_function_privilege('anon', 'public._user_has_permission(uuid, text)', 'execute')
    and not has_function_privilege('authenticated', 'public._user_has_permission(uuid, text)', 'execute')
    and not has_function_privilege('anon', 'public._user_can_access_vehicle_logistics(uuid, uuid)', 'execute')
    and not has_function_privilege('authenticated', 'public._user_can_access_vehicle_logistics(uuid, uuid)', 'execute'),
    'alguna se ejecuta');
  perform pg_temp.f43_assert('anon no ejecuta ninguna de las funciones nuevas o redefinidas del paso',
    not has_function_privilege('anon', 'public.logistics_contact_options()', 'execute')
    and not has_function_privilege('anon', 'public.logistics_contact_names(uuid[])', 'execute')
    and not has_function_privilege('anon', 'public.customs_declaration_in_full_scope(uuid)', 'execute')
    and not has_function_privilege('anon', 'public.get_vehicle_margin(uuid)', 'execute')
    and not has_function_privilege('anon', 'public.delete_vehicle_document(uuid)', 'execute')
    and not has_function_privilege('anon', 'public.delete_vehicle_expense(uuid, uuid)', 'execute'),
    'anon ejecuta alguna');
  perform pg_temp.f43_assert('logistics.shipment.write ya no está en el catálogo ni concedida a nadie; logistics.section.read la tienen dueño y admin, no el asesor',
    not exists (select 1 from public.permissions where key = 'logistics.shipment.write')
    and not exists (select 1 from public.role_permissions where permission_key = 'logistics.shipment.write')
    and exists (select 1 from public.role_permissions rp join public.roles r on r.id = rp.role_id where r.key = 'owner' and rp.permission_key = 'logistics.section.read')
    and exists (select 1 from public.role_permissions rp join public.roles r on r.id = rp.role_id where r.key = 'admin' and rp.permission_key = 'logistics.section.read')
    and not exists (select 1 from public.role_permissions rp join public.roles r on r.id = rp.role_id where r.key = 'advisor' and rp.permission_key like 'logistics.%'),
    'el catálogo no es el esperado');
  perform pg_temp.f43_assert('sin identidad (el servidor, un cron) logistics_chain_scope sigue sin recortar con p_scoped = false',
    (select count(*) from public.logistics_chain_scope(false, 'LEAK-F43')) = 6, 'recortó');
end;
$$;

reset role;
drop function pg_temp.f43_count(uuid, text);
drop function pg_temp.f43_scalar(uuid, text);
drop function pg_temp.f43_ids(uuid, text);
drop function pg_temp.f43_probe(uuid, text);
drop function pg_temp.f43_assert(text, boolean, text);

-- ═══ F44 · Chapería (paso 2): los montos sólo a quien lee los pagos, la tabla sin puerta lateral, anon nada ═══
-- 20261008120000 (docs/DECISIONES.md, 2026-10-08). vehicle_bodywork_status es DEFINER: lee contact_companies (que un
-- asesor no lee) y los pagos del cliente (que sólo leen admin, dueño y quien ve el lead de cada pago). Riesgos medidos
-- con los actores reales del seed:
--   1. los montos (pagado, %, conversiones) llegan al dueño, al admin y al asesor que ve el lead; al asesor que REGISTRÓ
--      el vehículo pero no ve su lead le llega el estado SIN cifras; a uno sin acceso, ninguna fila; un pago de un lead
--      que el asesor no ve le quita las cifras aunque vea el lead actual;
--   2. la tabla no tiene puerta de escritura fuera de set_vehicle_bodywork (sin GRANT de INSERT/UPDATE/DELETE), y la
--      RPC no la abre a un asesor sin la clave ni a un vehículo en la papelera;
--   3. el selector de talleres (contact_companies) no se abre sin la clave;
--   4. anon no tiene ningún privilegio sobre la tabla ni EXECUTE sobre las funciones, y authenticated no ejecuta las
--      internas (_vehicle_bodywork_truth, _app_bob_per_usd).
create function pg_temp.f44_try(p_actor uuid, p_sql text) returns text
language plpgsql as $f$
begin
  if p_actor is not null then
    perform set_config('request.jwt.claims', format('{"sub":"%s","role":"authenticated"}', p_actor), true);
    execute 'set local role authenticated';
  else
    perform set_config('request.jwt.claims', '{"role":"anon"}', true);
    execute 'set local role anon';
  end if;
  begin
    execute p_sql;
    execute 'reset role';
    return 'ok';
  exception when others then
    execute 'reset role';
    return sqlstate;
  end;
end $f$;

-- Una fila de vehicle_bodywork_status para ese actor, como jsonb (NULL = no le llega).
create function pg_temp.f44_status(p_actor uuid, p_vehicle uuid) returns jsonb
language plpgsql as $f$
declare
  v_row jsonb;
begin
  perform set_config('request.jwt.claims', format('{"sub":"%s","role":"authenticated"}', p_actor), true);
  execute 'set local role authenticated';
  select to_jsonb(s) into v_row from public.vehicle_bodywork_status(array[p_vehicle]) s;
  execute 'reset role';
  return v_row;
end $f$;

create function pg_temp.f44_count(p_actor uuid, p_sql text) returns bigint
language plpgsql as $f$
declare
  v_n bigint;
begin
  perform set_config('request.jwt.claims', format('{"sub":"%s","role":"authenticated"}', p_actor), true);
  execute 'set local role authenticated';
  begin
    execute format('select count(*) from (%s) t', p_sql) into v_n;
  exception when others then
    v_n := -1;
  end;
  execute 'reset role';
  return v_n;
end $f$;

create function pg_temp.f44_assert(p_label text, p_cond boolean, p_detail text) returns void
language plpgsql as $f$
begin
  if coalesce(p_cond, false) then
    raise notice 'LEAK|PASS|F44|%', p_label;
  else
    raise notice 'LEAK|FAIL|F44|% — %', p_label, p_detail;
  end if;
end $f$;

do $$
declare
  v_owner  constant uuid := '00000000-0000-0000-0000-000000000001';
  v_admin  constant uuid := '00000000-0000-0000-0000-000000000002';
  v_adv    constant uuid := '00000000-0000-0000-0000-000000000003';  -- ve el lead
  v_adv2   constant uuid := '00000000-0000-0000-0000-000000000004';  -- registró el vehículo, no ve su lead
  v_adv3   constant uuid := '00000000-0000-0000-0000-000000000005';  -- sin acceso
  v_lead   uuid;
  v_lead2  uuid;
  v_veh    uuid;
  v_mixed  uuid;
  v_trash  uuid;
  v_batch  uuid;
  v_s      jsonb;
  v_bad    text[];
  v_fns    constant text[] := array[
    'public.set_vehicle_bodywork(uuid,numeric,text,uuid,text,timestamp with time zone)',
    'public.vehicle_bodywork_status(uuid[])',
    'public.vehicle_bodywork_shop_options()',
    'public._vehicle_bodywork_truth(uuid)',
    'public._app_bob_per_usd()'];
begin
  reset role;

  -- ───────── Fixtures (como postgres) ─────────
  insert into public.leads (full_name, primary_phone, type, created_by)
  values ('LEAK-PROBE F44 lead', '+591 64400001', 'lead', v_adv) returning id into v_lead;
  insert into public.leads (full_name, primary_phone, type, created_by)
  values ('LEAK-PROBE F44 lead ajeno', '+591 64400002', 'lead', v_adv3) returning id into v_lead2;
  -- Lo registró el asesor 2, pero su lead es del asesor 1: el 2 ve la logística (created_by) y no los pagos.
  insert into public.vehicles (lot, name, created_by, current_lead_id) values ('LEAK-F44-A', 'LEAK-PROBE F44 A', v_adv2, v_lead) returning id into v_veh;
  insert into public.vehicles (lot, name, created_by, current_lead_id) values ('LEAK-F44-M', 'LEAK-PROBE F44 M', v_owner, v_lead) returning id into v_mixed;
  insert into public.vehicles (lot, name, created_by, current_lead_id) values ('LEAK-F44-T', 'LEAK-PROBE F44 T', v_owner, v_lead) returning id into v_trash;
  insert into public.vehicle_bodywork (vehicle_id, budget_amount, budget_currency) values (v_veh, 1000, 'USD'), (v_mixed, 1000, 'USD'), (v_trash, 1000, 'USD');
  insert into public.vehicle_payments (vehicle_id, lead_id, concept, amount_usd, is_confirmed, created_by, purpose)
  values (v_veh, v_lead, 'LEAK-PROBE F44', 300, true, v_owner, 'bodywork'),
         (v_mixed, v_lead, 'LEAK-PROBE F44', 100, true, v_owner, 'bodywork'),
         (v_mixed, v_lead2, 'LEAK-PROBE F44 otro lead', 100, true, v_owner, 'bodywork');
  insert into public.trash_batches (kind, note, created_by, purge_after)
  values ('single', 'LEAK-PROBE F44', v_owner, now() + interval '30 days') returning id into v_batch;
  update public.vehicles set deleted_at = now(), deleted_by = v_owner, trash_batch_id = v_batch where id = v_trash;

  -- ───────── 1. Los montos, por actor ─────────
  v_s := pg_temp.f44_status(v_owner, v_veh);
  perform pg_temp.f44_assert('control positivo: el dueño ve pagado 300 y 30 %',
    (v_s->>'can_read_amounts')::boolean and (v_s->>'paid_amount')::numeric = 300 and (v_s->>'paid_pct')::numeric = 30,
    coalesce(v_s::text, 'sin fila'));
  v_s := pg_temp.f44_status(v_admin, v_veh);
  perform pg_temp.f44_assert('el admin ve los montos',
    (v_s->>'can_read_amounts')::boolean and (v_s->>'paid_amount')::numeric = 300, coalesce(v_s::text, 'sin fila'));
  v_s := pg_temp.f44_status(v_adv, v_veh);
  perform pg_temp.f44_assert('el asesor que ve el lead ve los montos',
    (v_s->>'can_read_amounts')::boolean and (v_s->>'paid_amount')::numeric = 300, coalesce(v_s::text, 'sin fila'));
  v_s := pg_temp.f44_status(v_adv2, v_veh);
  perform pg_temp.f44_assert('el asesor que registró el vehículo sin ver su lead: el presupuesto sí, ninguna cifra de pagos',
    v_s is not null and (v_s->>'budget_amount')::numeric = 1000 and not (v_s->>'can_read_amounts')::boolean
    and v_s->'paid_amount' = 'null'::jsonb and v_s->'paid_pct' = 'null'::jsonb
    and v_s->'converted_count' = 'null'::jsonb and v_s->'unconverted_count' = 'null'::jsonb
    and v_s->'converted_source_amount' = 'null'::jsonb and v_s->'unconverted_source_amount' = 'null'::jsonb,
    coalesce(v_s::text, 'sin fila'));
  perform pg_temp.f44_assert('un asesor sin acceso al vehículo no recibe la fila',
    pg_temp.f44_status(v_adv3, v_veh) is null, 'recibió la fila');
  v_s := pg_temp.f44_status(v_adv, v_mixed);
  perform pg_temp.f44_assert('un pago de un lead que el asesor no ve le quita las cifras aunque vea el lead actual',
    v_s is not null and not (v_s->>'can_read_amounts')::boolean and v_s->'paid_amount' = 'null'::jsonb,
    coalesce(v_s::text, 'sin fila'));
  perform pg_temp.f44_assert('la papelera: ni el dueño recibe la fila de un vehículo borrado, ni la lee directo',
    pg_temp.f44_status(v_owner, v_trash) is null
    and pg_temp.f44_count(v_owner, format('select 1 from public.vehicle_bodywork where vehicle_id = %L', v_trash)) = 0,
    'la vio');
  perform pg_temp.f44_assert('la tabla directo: el asesor sin acceso lee 0 filas; el que registró el vehículo, 1',
    pg_temp.f44_count(v_adv3, format('select 1 from public.vehicle_bodywork where vehicle_id = %L', v_veh)) = 0
    and pg_temp.f44_count(v_adv2, format('select 1 from public.vehicle_bodywork where vehicle_id = %L', v_veh)) = 1,
    'no coincide');

  -- ───────── 2. Sin puerta lateral de escritura ─────────
  perform pg_temp.f44_assert('authenticated no tiene INSERT, UPDATE ni DELETE sobre vehicle_bodywork (sólo SELECT)',
    not has_table_privilege('authenticated', 'public.vehicle_bodywork', 'insert')
    and not has_table_privilege('authenticated', 'public.vehicle_bodywork', 'update')
    and not has_table_privilege('authenticated', 'public.vehicle_bodywork', 'delete')
    and has_table_privilege('authenticated', 'public.vehicle_bodywork', 'select'),
    'tiene escritura o perdió la lectura');
  perform pg_temp.f44_assert('ni el dueño escribe directo (42501): la única puerta es la RPC',
    pg_temp.f44_try(v_owner, format('update public.vehicle_bodywork set budget_amount = 1 where vehicle_id = %L', v_veh)) = '42501'
    and pg_temp.f44_try(v_owner, format('insert into public.vehicle_bodywork (vehicle_id) values (%L)', v_mixed)) = '42501',
    'pudo escribir');
  perform pg_temp.f44_assert('un asesor sin la clave no escribe por la RPC, ni sobre el vehículo que registró (42501)',
    pg_temp.f44_try(v_adv2, format('select public.set_vehicle_bodywork(%L, 1, %L, null, null, %L)', v_veh, 'USD',
      (select updated_at from public.vehicle_bodywork where vehicle_id = v_veh))) = '42501',
    'pudo escribir');
  perform pg_temp.f44_assert('el dueño no escribe la chapería de un vehículo en la papelera (42501)',
    pg_temp.f44_try(v_owner, format('select public.set_vehicle_bodywork(%L, 1, %L, null, null, %L)', v_trash, 'USD',
      (select updated_at from public.vehicle_bodywork where vehicle_id = v_trash))) = '42501',
    'pudo escribir');
  -- Sólo los roles de SISTEMA: este script corre entero en una transacción y otras secciones (F22) crean roles de
  -- prueba con logistics.transport.write que la siembra de la migración, claro, no vio.
  perform pg_temp.f44_assert('la clave la tienen dueño y admin entre los roles de sistema; el asesor no',
    (select array_agg(r.key order by r.key) from public.role_permissions rp join public.roles r on r.id = rp.role_id
      where rp.permission_key = 'logistics.bodywork.write' and r.is_system) = array['admin', 'owner'],
    coalesce((select array_agg(r.key order by r.key)::text from public.role_permissions rp join public.roles r on r.id = rp.role_id
      where rp.permission_key = 'logistics.bodywork.write' and r.is_system), 'ninguno'));

  -- ───────── 3. El selector de talleres ─────────
  perform pg_temp.f44_assert('el selector de talleres (contact_companies) no se abre sin la clave (42501); el dueño sí',
    pg_temp.f44_try(v_adv, 'select * from public.vehicle_bodywork_shop_options()') = '42501'
    and pg_temp.f44_try(v_owner, 'select * from public.vehicle_bodywork_shop_options()') = 'ok',
    'no coincide');

  -- ───────── 4. anon y las internas ─────────
  select array_agg(f) into v_bad from unnest(v_fns) f where has_function_privilege('anon', f, 'execute');
  perform pg_temp.f44_assert('anon no ejecuta ninguna función de la chapería', v_bad is null, array_to_string(v_bad, ', '));
  perform pg_temp.f44_assert('anon no tiene ningún privilegio sobre vehicle_bodywork',
    not has_table_privilege('anon', 'public.vehicle_bodywork', 'select,insert,update,delete,truncate,references,trigger'),
    'tiene alguno');
  perform pg_temp.f44_assert('un SELECT como anon sobre vehicle_bodywork y la RPC de estado fallan con 42501',
    pg_temp.f44_try(null, 'select * from public.vehicle_bodywork') = '42501'
    and pg_temp.f44_try(null, format('select * from public.vehicle_bodywork_status(array[%L]::uuid[])', v_veh)) = '42501',
    'no fallaron');
  perform pg_temp.f44_assert('authenticated no ejecuta las internas (la definición de «pagado» y la tasa)',
    not has_function_privilege('authenticated', 'public._vehicle_bodywork_truth(uuid)', 'execute')
    and not has_function_privilege('authenticated', 'public._app_bob_per_usd()', 'execute'),
    'las ejecuta');
end $$;

drop function pg_temp.f44_try(uuid, text);
drop function pg_temp.f44_status(uuid, uuid);
drop function pg_temp.f44_count(uuid, text);
drop function pg_temp.f44_assert(text, boolean, text);

-- ═══ F45 · Chapería como requisito (paso 3b): el hecho sin oráculo, por actor ═══
-- 20261008140000 (docs/DECISIONES.md, 2026-10-08). Tres claves de dato nuevas que se cumplen leyendo la chapería
-- (_vehicle_bodywork_fact, DEFINER). El riesgo es el de H17: que el mensaje de rechazo, el evaluador o un lector le
-- digan a quien NO ve la logística del vehículo si tiene presupuesto, chapista o cuánto pagó; y, para quien ve la
-- logística pero no los pagos, que pedir el bit con un umbral cualquiera (1 %, 2 %, …) le diga el % pagado. Medido
-- con los actores reales del seed:
--   1. sin acceso (asesor 3): el hecho, el evaluador y el lector de TS dan false / ninguna fila aunque el dato esté,
--      y el mensaje de change_vehicle_state es el mismo con el dato cargado y sin él (control: el dueño pasa);
--   2. ve la logística, no los pagos (asesor 2, registró el vehículo): el bit de los umbrales CONFIGURADOS sí; un
--      umbral que ninguna fase pide, false (el dueño sí lo recibe); la tarjeta le da el bit sin el % de la fase;
--   3. cambiar el % de un requisito sin logistics.state_config.write: 42501;
--   4. anon no ejecuta ninguna función nueva, y authenticated no ejecuta la interna de quién lee los montos.
create function pg_temp.f45_assert(p_label text, p_cond boolean, p_detail text) returns void
language plpgsql as $f$
begin
  if coalesce(p_cond, false) then
    raise notice 'LEAK|PASS|F45|%', p_label;
  else
    raise notice 'LEAK|FAIL|F45|% — %', p_label, p_detail;
  end if;
end $f$;

-- Un valor (jsonb) de una consulta, como ese actor.
create function pg_temp.f45_json(p_actor uuid, p_sql text) returns jsonb
language plpgsql as $f$
declare
  v_res jsonb;
begin
  perform set_config('request.jwt.claims', format('{"sub":"%s","role":"authenticated"}', p_actor), true);
  execute 'set local role authenticated';
  begin
    execute p_sql into v_res;
  exception when others then
    v_res := jsonb_build_object('sqlstate', sqlstate);
  end;
  execute 'reset role';
  return v_res;
end $f$;

-- El SQLSTATE y el mensaje de una sentencia como ese actor, deshecha siempre.
create function pg_temp.f45_try(p_actor uuid, p_sql text) returns jsonb
language plpgsql as $f$
declare
  v_res jsonb := jsonb_build_object('sqlstate', null, 'message', null);
begin
  perform set_config('request.jwt.claims', format('{"sub":"%s","role":"authenticated"}', p_actor), true);
  execute 'set local role authenticated';
  begin
    execute p_sql;
    raise exception 'f45 rollback' using errcode = 'RB000';
  exception
    when sqlstate 'RB000' then null;
    when others then v_res := jsonb_build_object('sqlstate', sqlstate, 'message', sqlerrm);
  end;
  execute 'reset role';
  return v_res;
end $f$;

do $$
declare
  v_owner  constant uuid := '00000000-0000-0000-0000-000000000001';
  v_adv    constant uuid := '00000000-0000-0000-0000-000000000003';  -- ve el lead del vehículo
  v_adv2   constant uuid := '00000000-0000-0000-0000-000000000004';  -- registró el vehículo, no ve su lead
  v_adv3   constant uuid := '00000000-0000-0000-0000-000000000005';  -- sin acceso
  v_lead   uuid;
  v_shop   uuid;
  v_r0     uuid;
  v_p50    uuid;
  v_pbs    uuid;
  v_full   uuid;
  v_empty  uuid;
  v_req    uuid;
  v_a      jsonb;
  v_b      jsonb;
  v_bad    text[];
  v_fns    constant text[] := array[
    'public._vehicle_bodywork_fact(uuid,text,numeric)',
    'public._vehicle_bodywork_amounts_visible(uuid)',
    'public.vehicle_bodywork_facts(uuid[])',
    'public.set_state_requirement_threshold(uuid,numeric,numeric)'];
begin
  reset role;

  -- ───────── Fixtures (como postgres) ─────────
  insert into public.leads (full_name, primary_phone, type, created_by)
  values ('LEAK-PROBE F45 lead', '+591 64500001', 'lead', v_adv) returning id into v_lead;
  insert into public.contact_companies (name, visibility, owner_id) values ('LEAK-PROBE F45 taller', 'shared', v_owner) returning id into v_shop;
  insert into public.vehicle_states (name, allowed_roles, created_by, sort_order, is_logistics_phase)
  values ('LEAK-PROBE F45 R0', '{owner,admin,advisor}', v_owner, 9970, true) returning id into v_r0;
  insert into public.vehicle_states (name, allowed_roles, created_by, sort_order, is_logistics_phase)
  values ('LEAK-PROBE F45 P50', '{owner,admin,advisor}', v_owner, 9971, true) returning id into v_p50;
  insert into public.vehicle_states (name, allowed_roles, created_by, sort_order, is_logistics_phase)
  values ('LEAK-PROBE F45 PBS', '{owner,admin,advisor}', v_owner, 9972, true) returning id into v_pbs;
  insert into public.vehicle_state_transitions (from_state_id, to_state_id, created_by)
  values (v_r0, v_p50, v_owner), (v_r0, v_pbs, v_owner);
  insert into public.vehicle_state_requirements (state_id, kind, field_key, is_blocking, threshold_pct, created_by)
  values (v_p50, 'field', 'bodywork.threshold_paid', true, 50, v_owner) returning id into v_req;
  insert into public.vehicle_state_requirements (state_id, kind, field_key, is_blocking, created_by)
  values (v_pbs, 'field', 'bodywork.budget', true, v_owner), (v_pbs, 'field', 'bodywork.shop', true, v_owner);
  -- Los dos los registró el asesor 2 (ve su logística), con el lead del asesor 1 (el 2 no lee sus pagos).
  insert into public.vehicles (lot, name, created_by, current_lead_id, current_state_id)
  values ('LEAK-F45-F', 'LEAK-PROBE F45 completo', v_adv2, v_lead, v_r0) returning id into v_full;
  insert into public.vehicles (lot, name, created_by, current_lead_id, current_state_id)
  values ('LEAK-F45-E', 'LEAK-PROBE F45 vacío', v_adv2, v_lead, v_r0) returning id into v_empty;
  insert into public.vehicle_bodywork (vehicle_id, budget_amount, budget_currency, shop_company_id)
  values (v_full, 1000, 'USD', v_shop);
  insert into public.vehicle_payments (vehicle_id, lead_id, concept, amount_usd, is_confirmed, created_by, purpose)
  values (v_full, v_lead, 'LEAK-PROBE F45', 600, true, v_owner, 'bodywork');

  -- ───────── 1. Sin acceso: nada ─────────
  v_a := pg_temp.f45_json(v_adv3, format(
    'select jsonb_build_object(''b'', public._vehicle_bodywork_fact(%1$L, ''bodywork.budget''),
                              ''s'', public._vehicle_bodywork_fact(%1$L, ''bodywork.shop''),
                              ''p'', public._vehicle_bodywork_fact(%1$L, ''bodywork.threshold_paid'', 50),
                              ''eb'', public._vehicle_field_is_set(%1$L, ''bodywork.budget''),
                              ''ep'', public._vehicle_field_is_set(%1$L, ''bodywork.threshold_paid'', 50))', v_full));
  v_b := pg_temp.f45_json(v_owner, format(
    'select jsonb_build_object(''b'', public._vehicle_bodywork_fact(%1$L, ''bodywork.budget''),
                              ''s'', public._vehicle_bodywork_fact(%1$L, ''bodywork.shop''),
                              ''p'', public._vehicle_bodywork_fact(%1$L, ''bodywork.threshold_paid'', 50))', v_full));
  perform pg_temp.f45_assert('control positivo: para el dueño el vehículo tiene presupuesto, chapista y el 60 % pagado',
    v_b = '{"b": true, "s": true, "p": true}'::jsonb, v_b::text);
  perform pg_temp.f45_assert('sin acceso a la logística: el hecho y el evaluador dan false en las tres claves',
    v_a = '{"b": false, "s": false, "p": false, "eb": false, "ep": false}'::jsonb, v_a::text);
  v_a := pg_temp.f45_try(v_adv3, format('select public.change_vehicle_state(%L, %L, null)', v_full, v_pbs));
  v_b := pg_temp.f45_try(v_adv3, format('select public.change_vehicle_state(%L, %L, null)', v_empty, v_pbs));
  perform pg_temp.f45_assert('sin acceso: el rechazo dice lo mismo con el presupuesto y el chapista cargados que sin ellos',
    v_a = v_b and v_a->>'sqlstate' = 'P0001', v_a::text || ' / ' || v_b::text);
  perform pg_temp.f45_assert('control: el dueño mueve el vehículo completo a la fase que pide presupuesto y chapista',
    (pg_temp.f45_try(v_owner, format('select public.change_vehicle_state(%L, %L, null)', v_full, v_pbs)))->>'sqlstate' is null,
    'lo rechazó');
  v_a := pg_temp.f45_try(v_adv3, format('select public.change_vehicle_state(%L, %L, null)', v_full, v_p50));
  v_b := pg_temp.f45_try(v_adv3, format('select public.change_vehicle_state(%L, %L, null)', v_empty, v_p50));
  perform pg_temp.f45_assert('sin acceso: el rechazo por el umbral es el mismo pague o no, y no trae cifras',
    v_a = v_b and v_a->>'message' not like '%\%%' and v_a->>'message' like '%Chapería pagada (umbral)%',
    v_a::text || ' / ' || v_b::text);
  perform pg_temp.f45_assert('sin acceso: el lector de TS y la tarjeta no le devuelven ninguna fila',
    (pg_temp.f45_json(v_adv3, format('select to_jsonb(count(*)) from public.vehicle_bodywork_facts(array[%L]::uuid[])', v_full)))::text = '0'
    and (pg_temp.f45_json(v_adv3, format('select to_jsonb(count(*)) from public.vehicle_bodywork_status(array[%L]::uuid[])', v_full)))::text = '0',
    'le llegó alguna');

  -- ───────── 2. Ve la logística, no los pagos: sólo el bit de lo configurado ─────────
  v_a := pg_temp.f45_json(v_adv2, format(
    'select jsonb_build_object(''c50'', public._vehicle_bodywork_fact(%1$L, ''bodywork.threshold_paid'', 50),
                              ''u37'', public._vehicle_bodywork_fact(%1$L, ''bodywork.threshold_paid'', 37),
                              ''u59'', public._vehicle_bodywork_fact(%1$L, ''bodywork.threshold_paid'', 59),
                              ''e37'', public._vehicle_field_is_set(%1$L, ''bodywork.threshold_paid'', 37))', v_full));
  perform pg_temp.f45_assert('ve la logística sin los pagos: el bit del umbral configurado (50 %) sí; uno que ninguna fase pide, false',
    v_a = '{"c50": true, "u37": false, "u59": false, "e37": false}'::jsonb, v_a::text);
  v_b := pg_temp.f45_json(v_owner, format(
    'select jsonb_build_object(''u37'', public._vehicle_bodywork_fact(%1$L, ''bodywork.threshold_paid'', 37),
                              ''u61'', public._vehicle_bodywork_fact(%1$L, ''bodywork.threshold_paid'', 61))', v_full));
  perform pg_temp.f45_assert('control: el dueño (lee los pagos) sí recibe el bit de un umbral no configurado',
    v_b = '{"u37": true, "u61": false}'::jsonb, v_b::text);
  perform pg_temp.f45_assert('el «cuántos quedarían» con un % arbitrario no le cuenta a quien ve la logística sin los pagos (cuenta false)',
    (pg_temp.f45_json(v_adv2, format(
      'select to_jsonb(r.unmet) from public.vehicle_requirement_impact(%L::uuid, ''field'', ''bodywork.threshold_paid'', p_threshold_pct => 37) r', v_r0)))::text = '2',
    'contó distinto');
  v_a := pg_temp.f45_json(v_adv2, format(
    'select jsonb_agg(jsonb_build_object(''pct'', e->''threshold_pct'', ''meets'', e->''meets'', ''amounts'', s.can_read_amounts, ''paid'', s.paid_pct))
       from public.vehicle_bodywork_status(array[%L]::uuid[]) s, jsonb_array_elements(s.thresholds) e', v_full));
  perform pg_temp.f45_assert('la tarjeta: el bit de la fase que sigue, sin el % que pide ni el pagado',
    v_a = '[{"pct": null, "meets": true, "amounts": false, "paid": null}]'::jsonb, coalesce(v_a::text, 'sin filas'));

  -- ───────── 3. Cambiar el % sin la clave ─────────
  perform pg_temp.f45_assert('un asesor no cambia el % de un requisito (42501)',
    (pg_temp.f45_try(v_adv, format('select public.set_state_requirement_threshold(%L, 10, 50)', v_req)))->>'sqlstate' = '42501',
    'pudo');

  -- ───────── 4. anon y la interna ─────────
  select array_agg(f) into v_bad from unnest(v_fns) f where has_function_privilege('anon', f, 'execute');
  perform pg_temp.f45_assert('anon no ejecuta ninguna función de la chapería como requisito', v_bad is null, array_to_string(v_bad, ', '));
  perform pg_temp.f45_assert('authenticated no ejecuta la interna de quién lee los montos',
    not has_function_privilege('authenticated', 'public._vehicle_bodywork_amounts_visible(uuid)', 'execute'),
    'la ejecuta');
end $$;

drop function pg_temp.f45_assert(text, boolean, text);
drop function pg_temp.f45_json(uuid, text);
drop function pg_temp.f45_try(uuid, text);

-- ═══ F46 · Vencimientos (paso 5): quién recibe el aviso, la renovación no abre alcance, anon nada ═══
-- 20261008161000 (docs/DECISIONES.md, 2026-10-08). notify_document_expiry corre por cron como postgres y
-- request_vehicle_document_renewal / vehicle_document_renewal_recipients son DEFINER: ninguna pasa por la
-- RLS de vehicles. Riesgos medidos con los actores reales del seed:
--   1. el aviso le llega a quien tiene logistics.document.write + logistics.section.read Y ve la logística
--      del vehículo (por el lead, acá), y en un tipo 'request' a quien lo registró; NO a quien tiene las dos
--      claves pero no ve el vehículo; y cada uno lee sólo sus notificaciones;
--   2. pedir la renovación no deja elegir a quien no ve el vehículo (22023), ni pedir sobre un vehículo
--      fuera del alcance de quien pide (42501), ni la lista de destinatarios nombra a quien no lo ve;
--   3. la nota del bloc que deja el pedido la lee quien ve el vehículo y nadie más;
--   4. anon no ejecuta ninguna de las funciones nuevas, y authenticated no ejecuta las internas.
create function pg_temp.f46_try(p_actor uuid, p_sql text) returns jsonb
language plpgsql as $f$
declare
  v_res text;
begin
  if p_actor is not null then
    perform set_config('request.jwt.claims', format('{"sub":"%s","role":"authenticated"}', p_actor), true);
    execute 'set local role authenticated';
  else
    perform set_config('request.jwt.claims', '{"role":"anon"}', true);
    execute 'set local role anon';
  end if;
  begin
    execute p_sql into v_res;
    execute 'reset role';
    return jsonb_build_object('sqlstate', null, 'result', v_res);
  exception when others then
    execute 'reset role';
    return jsonb_build_object('sqlstate', sqlstate, 'result', null);
  end;
end $f$;

create function pg_temp.f46_assert(p_label text, p_cond boolean, p_detail text) returns void
language plpgsql as $f$
begin
  if coalesce(p_cond, false) then
    raise notice 'LEAK|PASS|F46|%', p_label;
  else
    raise notice 'LEAK|FAIL|F46|% — %', p_label, p_detail;
  end if;
end $f$;

do $$
declare
  v_owner  constant uuid := '00000000-0000-0000-0000-000000000001';
  v_admin  constant uuid := '00000000-0000-0000-0000-000000000002';
  v_adv    constant uuid := '00000000-0000-0000-0000-000000000003';  -- las dos claves, ve el lead del vehículo
  v_adv2   constant uuid := '00000000-0000-0000-0000-000000000004';  -- sin claves, registró el vehículo
  v_adv3   constant uuid := '00000000-0000-0000-0000-000000000005';  -- las dos claves, no ve el vehículo
  v_today  constant date := (now() at time zone 'America/La_Paz')::date;
  v_role   uuid;
  v_type   uuid;
  v_lead   uuid;
  v_veh    uuid;
  v_r      jsonb;
  v_note   uuid;
  v_bad    text[];
  v_fns    constant text[] := array[
    'public.set_document_type_expiry(uuid,text,integer,integer,timestamp with time zone)',
    'public.notify_document_expiry()',
    'public._document_renewal_recipient_ok(uuid,uuid)',
    'public.vehicle_document_renewal_recipients(uuid)',
    'public.request_vehicle_document_renewal(uuid,uuid,uuid,text)'];
begin
  reset role;

  -- ───────── Fixtures (como postgres) ─────────
  insert into public.roles (key, name) values ('leak_f46_docs', 'LEAK-PROBE F46 documentos') returning id into v_role;
  insert into public.role_permissions (role_id, permission_key)
  values (v_role, 'logistics.document.write'), (v_role, 'logistics.section.read');
  insert into public.user_roles (user_id, role_id) values (v_adv, v_role), (v_adv3, v_role);
  insert into public.document_types (name, expiry_mode, default_validity_days, expiry_warn_days)
  values ('LEAK-PROBE F46 Póliza', 'request', 365, 30) returning id into v_type;
  insert into public.leads (full_name, primary_phone, type, created_by)
  values ('LEAK-PROBE F46 lead', '+591 64600001', 'lead', v_adv) returning id into v_lead;
  insert into public.vehicles (lot, name, created_by, current_lead_id, current_state_id)
  values ('LEAK-F46-A', 'LEAK-PROBE F46 A', v_adv2, v_lead,
          (select id from public.vehicle_states where not is_final and is_active order by sort_order limit 1))
  returning id into v_veh;
  insert into public.vehicle_documents (vehicle_id, document_type_id, status, expires_on)
  values (v_veh, v_type, 'approved', v_today + 5);

  -- ───────── 1. El aviso, como desde pg_cron ─────────
  perform set_config('request.jwt.claims', '', true);
  perform public.notify_document_expiry();
  perform pg_temp.f46_assert('el aviso le llega al asesor con las dos claves que ve el vehículo por su lead',
    (select count(*) from public.notifications where ref_id = v_veh and type = 'document_expiring' and recipient_id = v_adv) = 1,
    'no le llegó');
  perform pg_temp.f46_assert('el aviso NO le llega al asesor con las dos claves que no ve el vehículo',
    (select count(*) from public.notifications where ref_id = v_veh and type = 'document_expiring' and recipient_id = v_adv3) = 0,
    'le llegó');
  perform pg_temp.f46_assert('en un tipo de pedir, le llega a quien registró el vehículo aunque no tenga claves',
    (select count(*) from public.notifications where ref_id = v_veh and type = 'document_expiring' and recipient_id = v_adv2) = 1,
    'no le llegó');
  perform pg_temp.f46_assert('control: dueño y admin lo reciben (read.all)',
    (select count(*) from public.notifications where ref_id = v_veh and type = 'document_expiring' and recipient_id in (v_owner, v_admin)) = 2,
    'no les llegó');
  v_r := pg_temp.f46_try(v_adv3, format('select count(*) from public.notifications where ref_id = %L', v_veh));
  perform pg_temp.f46_assert('cada uno lee sólo sus notificaciones: el asesor sin alcance no ve las de los demás',
    v_r->>'result' = '0', v_r::text);
  v_r := pg_temp.f46_try(v_adv, format('select count(*) from public.notifications where ref_id = %L', v_veh));
  perform pg_temp.f46_assert('control: el asesor con alcance lee la suya y sólo la suya', v_r->>'result' = '1', v_r::text);

  -- ───────── 2. Pedir la renovación no abre alcance ─────────
  v_r := pg_temp.f46_try(v_owner, format(
    'select public.request_vehicle_document_renewal(%L, %L, %L, null)::text', v_veh, v_type, v_adv3));
  perform pg_temp.f46_assert('no se le puede pedir a quien no ve el vehículo (22023)', v_r->>'sqlstate' = '22023', v_r::text);
  v_r := pg_temp.f46_try(v_adv3, format(
    'select public.request_vehicle_document_renewal(%L, %L, %L, null)::text', v_veh, v_type, v_adv2));
  perform pg_temp.f46_assert('con la clave pero sin alcance no se pide sobre el vehículo (42501)', v_r->>'sqlstate' = '42501', v_r::text);
  v_r := pg_temp.f46_try(v_adv3, format(
    'select count(*) from public.vehicle_document_renewal_recipients(%L)', v_veh));
  perform pg_temp.f46_assert('con la clave pero sin alcance no se lee la lista de destinatarios (42501)', v_r->>'sqlstate' = '42501', v_r::text);
  v_r := pg_temp.f46_try(v_owner, format(
    'select count(*) from public.vehicle_document_renewal_recipients(%L) where id = %L', v_veh, v_adv3));
  perform pg_temp.f46_assert('la lista de destinatarios no nombra a quien no ve el vehículo', v_r->>'result' = '0', v_r::text);
  v_r := pg_temp.f46_try(v_adv2, format(
    'select public.request_vehicle_document_renewal(%L, %L, %L, null)::text', v_veh, v_type, v_owner));
  perform pg_temp.f46_assert('sin logistics.document.write no se pide (42501)', v_r->>'sqlstate' = '42501', v_r::text);

  -- ───────── 3. La nota del bloc ─────────
  v_r := pg_temp.f46_try(v_adv, format(
    'select public.request_vehicle_document_renewal(%L, %L, %L, %L)::text', v_veh, v_type, v_adv2, 'LEAK-PROBE F46'));
  v_note := ((v_r->>'result')::jsonb->>'note_id')::uuid;
  perform pg_temp.f46_assert('control: el asesor con alcance le pide la renovación a quien registró el vehículo',
    v_r->>'sqlstate' is null and v_note is not null, v_r::text);
  perform pg_temp.f46_assert('la nota queda con autor quien pidió',
    (select created_by from public.vehicle_notes where id = v_note) = v_adv, 'otro autor');
  v_r := pg_temp.f46_try(v_adv2, format('select count(*) from public.vehicle_notes where id = %L', v_note));
  perform pg_temp.f46_assert('la nota la lee quien ve el vehículo (el destinatario)', v_r->>'result' = '1', v_r::text);
  v_r := pg_temp.f46_try(v_adv3, format('select count(*) from public.vehicle_notes where id = %L', v_note));
  perform pg_temp.f46_assert('la nota NO la lee quien no ve el vehículo', v_r->>'result' = '0', v_r::text);

  -- ───────── 4. anon y las internas ─────────
  select array_agg(f) into v_bad from unnest(v_fns) f where has_function_privilege('anon', f, 'execute');
  perform pg_temp.f46_assert('anon no ejecuta ninguna función de vencimientos', v_bad is null, array_to_string(v_bad, ', '));
  perform pg_temp.f46_assert('authenticated no ejecuta el aviso ni la definición interna de a quién se le puede pedir',
    not has_function_privilege('authenticated', 'public.notify_document_expiry()', 'execute')
    and not has_function_privilege('authenticated', 'public._document_renewal_recipient_ok(uuid,uuid)', 'execute'),
    'ejecuta alguna');
end $$;

drop function pg_temp.f46_assert(text, boolean, text);
drop function pg_temp.f46_try(uuid, text);

-- ═══ F47 · El aviso de vencidos (20261008170000): sin acceso al vehículo, no ve nada ═══
-- vehicle_out_of_rule_expired_docs es DEFINER (corre las internas de H2/H3 como postgres, sin RLS) y
-- devuelve nombres de documentos y fechas de vencimiento de UN vehículo por id. Riesgos medidos con los
-- actores reales del seed:
--   1. quien tiene las claves de logística pero no ve el vehículo no lee nada (ni sabe si existe:
--      vacío, igual que vehicle_out_of_rule), y quien no tiene nada que ver tampoco;
--   2. el bloqueado no la ejecuta (42501), anon no la ejecuta, y un vehículo en la papelera da vacío
--      incluso al dueño;
--   3. control: el dueño y el asesor que ve el vehículo por su lead sí lo leen.
create function pg_temp.f47_try(p_actor uuid, p_sql text) returns jsonb
language plpgsql as $f$
declare
  v_res text;
begin
  if p_actor is not null then
    perform set_config('request.jwt.claims', format('{"sub":"%s","role":"authenticated"}', p_actor), true);
    execute 'set local role authenticated';
  else
    perform set_config('request.jwt.claims', '{"role":"anon"}', true);
    execute 'set local role anon';
  end if;
  begin
    execute p_sql into v_res;
    execute 'reset role';
    return jsonb_build_object('sqlstate', null, 'result', v_res);
  exception when others then
    execute 'reset role';
    return jsonb_build_object('sqlstate', sqlstate, 'result', null);
  end;
end $f$;

create function pg_temp.f47_assert(p_label text, p_cond boolean, p_detail text) returns void
language plpgsql as $f$
begin
  if coalesce(p_cond, false) then
    raise notice 'LEAK|PASS|F47|%', p_label;
  else
    raise notice 'LEAK|FAIL|F47|% — %', p_label, p_detail;
  end if;
end $f$;

do $$
declare
  v_owner   constant uuid := '00000000-0000-0000-0000-000000000001';
  v_adv     constant uuid := '00000000-0000-0000-0000-000000000003';  -- ve el vehículo por su lead
  v_adv2    constant uuid := '00000000-0000-0000-0000-000000000004';  -- nada que ver
  v_adv3    constant uuid := '00000000-0000-0000-0000-000000000005';  -- las claves, no ve el vehículo
  v_blocked constant uuid := '00000000-0000-0000-0000-000000000006';
  v_today   constant date := (now() at time zone 'America/La_Paz')::date;
  v_role    uuid;
  v_type    uuid;
  v_state   uuid;
  v_lead    uuid;
  v_veh     uuid;
  v_batch   uuid;
  v_sql     text;
  v_r       jsonb;
begin
  reset role;

  -- ───────── Fixtures (como postgres) ─────────
  insert into public.roles (key, name) values ('leak_f47_docs', 'LEAK-PROBE F47 documentos') returning id into v_role;
  insert into public.role_permissions (role_id, permission_key)
  values (v_role, 'logistics.document.write'), (v_role, 'logistics.section.read');
  insert into public.user_roles (user_id, role_id) values (v_adv, v_role), (v_adv3, v_role);
  insert into public.document_types (name, expiry_mode) values ('LEAK-PROBE F47 Póliza', 'renew') returning id into v_type;
  insert into public.vehicle_states (name, allowed_roles, created_by, sort_order, is_logistics_phase)
  values ('LEAK-PROBE F47 fase', '{owner,admin}', v_owner, 9970, true) returning id into v_state;
  insert into public.vehicle_state_requirements (state_id, kind, document_type_id, is_blocking, min_files, created_by)
  values (v_state, 'document', v_type, true, 1, v_owner);
  insert into public.leads (full_name, primary_phone, type, created_by)
  values ('LEAK-PROBE F47 lead', '+591 64700001', 'lead', v_adv) returning id into v_lead;
  insert into public.vehicles (lot, name, created_by, current_lead_id, current_state_id)
  values ('LEAK-F47-A', 'LEAK-PROBE F47 A', v_owner, v_lead, v_state)
  returning id into v_veh;
  insert into public.vehicle_documents (vehicle_id, document_type_id, status, expires_on)
  values (v_veh, v_type, 'approved', v_today - 1);
  v_sql := format('select count(*) from public.vehicle_out_of_rule_expired_docs(%L)', v_veh);

  -- ───────── 3. Controles ─────────
  v_r := pg_temp.f47_try(v_owner, v_sql);
  perform pg_temp.f47_assert('control: el dueño lee el vencido', v_r->>'result' = '1', v_r::text);
  v_r := pg_temp.f47_try(v_adv, v_sql);
  perform pg_temp.f47_assert('control: el asesor que ve el vehículo por su lead lee el vencido', v_r->>'result' = '1', v_r::text);

  -- ───────── 1. Sin acceso, vacío ─────────
  v_r := pg_temp.f47_try(v_adv3, v_sql);
  perform pg_temp.f47_assert('con las claves de logística pero sin el vehículo a su alcance: vacío', v_r->>'result' = '0', v_r::text);
  v_r := pg_temp.f47_try(v_adv3, format('select count(*) from public.vehicle_out_of_rule(null, array[%L::uuid])', v_veh));
  perform pg_temp.f47_assert('… igual que vehicle_out_of_rule (el mismo gate)', v_r->>'result' = '0', v_r::text);
  v_r := pg_temp.f47_try(v_adv2, v_sql);
  perform pg_temp.f47_assert('sin nada que ver con el vehículo: vacío', v_r->>'result' = '0', v_r::text);

  -- ───────── 2. Bloqueado, anon y papelera ─────────
  v_r := pg_temp.f47_try(v_blocked, v_sql);
  perform pg_temp.f47_assert('el bloqueado no la ejecuta (42501)', v_r->>'sqlstate' = '42501', v_r::text);
  v_r := pg_temp.f47_try(null, v_sql);
  perform pg_temp.f47_assert('anon no la ejecuta (42501)', v_r->>'sqlstate' = '42501', v_r::text);
  perform pg_temp.f47_assert('anon no tiene EXECUTE',
    not has_function_privilege('anon', 'public.vehicle_out_of_rule_expired_docs(uuid)', 'execute'), 'lo tiene');

  insert into public.trash_batches (kind, note, created_by, purge_after)
  values ('single', 'LEAK-PROBE F47', v_owner, now() + interval '30 days') returning id into v_batch;
  update public.vehicles set deleted_at = now(), deleted_by = v_owner, trash_batch_id = v_batch where id = v_veh;
  v_r := pg_temp.f47_try(v_owner, v_sql);
  perform pg_temp.f47_assert('un vehículo en la papelera da vacío, aun al dueño', v_r->>'result' = '0', v_r::text);
end $$;

drop function pg_temp.f47_assert(text, boolean, text);
drop function pg_temp.f47_try(uuid, text);

-- ═══ F48 · La purga directa de la papelera está cerrada (20261008220000) ═══
-- _trash_purge_one es SECURITY DEFINER y no comprueba quién llama (`p_actor` es un parámetro): con EXECUTE para
-- `authenticated`, cualquier usuario purgaba un lote al instante por /rest/v1/rpc, sin esperar los 30 días y sin ser
-- el dueño. Los dos ayudantes internos (_trash_preview, _trash_traveling_quote_ids) tampoco comprueban nada: por
-- el id de un vehículo devolvían ventas, pagos, cotizaciones ajenas. Riesgos medidos con los actores reales del seed:
--   1. dueño, admin, asesor, bloqueado y anon llaman a las tres DIRECTO y reciben 42501; el lote no se purga;
--   2. el ACL de catálogo
--      dice que authenticated y anon no las ejecutan y service_role sí;
--   3. nada se rompió: trash_preview (el envoltorio) sigue devolviendo la raíz a cada rol; trash_purge_batch
--      sigue siendo sólo del dueño (el admin y el asesor, negados con su mensaje) y el dueño purga antes de tiempo;
--      trash_purge_due —el job de pg_cron, como postgres— sigue purgando lo vencido;
--   4. las dos `_` DEFINER que llaman funciones INVOKER (_vehicle_parts_wait, _vehicle_customs_fact) siguen
--      ejecutables por authenticated: cerrarlas rompería La cadena y la Bandeja (42501). Su gate está en F26 y F40.
create function pg_temp.f48_try(p_actor uuid, p_sql text) returns jsonb
language plpgsql as $f$
declare
  v_res text;
begin
  if p_actor is not null then
    perform set_config('request.jwt.claims', format('{"sub":"%s","role":"authenticated"}', p_actor), true);
    execute 'set local role authenticated';
  else
    perform set_config('request.jwt.claims', '{"role":"anon"}', true);
    execute 'set local role anon';
  end if;
  begin
    execute p_sql into v_res;
    execute 'reset role';
    return jsonb_build_object('sqlstate', null, 'message', null, 'result', v_res);
  exception when others then
    execute 'reset role';
    return jsonb_build_object('sqlstate', sqlstate, 'message', sqlerrm, 'result', null);
  end;
end $f$;

create function pg_temp.f48_assert(p_label text, p_cond boolean, p_detail text) returns void
language plpgsql as $f$
begin
  if coalesce(p_cond, false) then
    raise notice 'LEAK|PASS|F48|%', p_label;
  else
    raise notice 'LEAK|FAIL|F48|% — %', p_label, p_detail;
  end if;
end $f$;

do $$
declare
  v_owner   constant uuid := '00000000-0000-0000-0000-000000000001';
  v_admin   constant uuid := '00000000-0000-0000-0000-000000000002';
  v_adv     constant uuid := '00000000-0000-0000-0000-000000000003';
  v_blocked constant uuid := '00000000-0000-0000-0000-000000000006';
  v_actors  constant uuid[] := array['00000000-0000-0000-0000-000000000001', '00000000-0000-0000-0000-000000000002',
                                     '00000000-0000-0000-0000-000000000003', '00000000-0000-0000-0000-000000000006'];
  v_labels  constant text[] := array['el dueño', 'el admin', 'el asesor', 'el bloqueado'];
  v_actor   uuid;
  v_off     uuid;
  v_batch   uuid;
  v_roots   text;
  v_r       jsonb;
  v_status  text;
  v_sig     text;
  i         int;
begin
  reset role;
  perform set_config('request.jwt.claims', '', true);

  -- ───────── 1. La llamada directa: 42501 a los cinco, y el lote sigue ahí ─────────
  for i in 1 .. 5 loop
    v_actor := case when i <= 4 then v_actors[i] else null end;
    insert into public.office_vehicles (brand, title, model, created_by, status)
    values ('LEAK-PROBE F48', 'LEAK-PROBE F48 ' || i, 'X', v_owner, 'available') returning id into v_off;
    v_roots := format('jsonb_build_array(jsonb_build_object(%L, %L, %L, %L))', 'origin', 'oficina', 'id', v_off);
    v_r := pg_temp.f48_try(v_admin, format(
      'select public.trash_vehicles(%s, %L, %L, true, null)->>%L', v_roots, 'single', 'LEAK-PROBE F48', 'batch_id'));
    v_batch := (v_r->>'result')::uuid;
    perform pg_temp.f48_assert('fixture: el lote ' || i || ' se mandó a la papelera', v_batch is not null, v_r::text);

    v_r := pg_temp.f48_try(v_actor, format('select public._trash_purge_one(%L::uuid, %L::uuid)::text', v_batch, v_owner));
    perform pg_temp.f48_assert(coalesce(v_labels[i], 'anon') || ' no purga por _trash_purge_one (42501)',
      v_r->>'sqlstate' = '42501', v_r::text);
    select status into v_status from public.trash_batches where id = v_batch;
    perform pg_temp.f48_assert('… y el lote sigue en la papelera (' || coalesce(v_labels[i], 'anon') || ')',
      v_status = 'trashed', coalesce(v_status, 'sin fila'));

    v_r := pg_temp.f48_try(v_actor, format('select public._trash_preview(%s)::text', v_roots));
    perform pg_temp.f48_assert(coalesce(v_labels[i], 'anon') || ' no lee _trash_preview directo (42501)',
      v_r->>'sqlstate' = '42501', v_r::text);
    v_r := pg_temp.f48_try(v_actor, format('select count(*)::text from public._trash_traveling_quote_ids(%s)', v_roots));
    perform pg_temp.f48_assert(coalesce(v_labels[i], 'anon') || ' no lee _trash_traveling_quote_ids directo (42501)',
      v_r->>'sqlstate' = '42501', v_r::text);
  end loop;

  -- ───────── 2. El ACL del catálogo ─────────
  foreach v_sig in array array['public._trash_purge_one(uuid, uuid)', 'public._trash_preview(jsonb)',
                               'public._trash_traveling_quote_ids(jsonb)'] loop
    perform pg_temp.f48_assert(v_sig || ': ni authenticated ni anon la ejecutan, service_role sí',
      not has_function_privilege('authenticated', v_sig, 'execute')
      and not has_function_privilege('anon', v_sig, 'execute')
      and has_function_privilege('service_role', v_sig, 'execute'),
      'ACL distinto');
  end loop;

  -- ───────── 3. Lo que tiene que seguir andando ─────────
  insert into public.office_vehicles (brand, title, model, created_by, status)
  values ('LEAK-PROBE F48', 'LEAK-PROBE F48 legítimo', 'X', v_owner, 'available') returning id into v_off;
  v_roots := format('jsonb_build_array(jsonb_build_object(%L, %L, %L, %L))', 'origin', 'oficina', 'id', v_off);
  for i in 1 .. 3 loop
    v_r := pg_temp.f48_try(v_actors[i], format('select jsonb_array_length(public.trash_preview(%s) -> %L)::text', v_roots, 'roots'));
    perform pg_temp.f48_assert('control: trash_preview le devuelve la raíz a ' || v_labels[i] || ' (los ayudantes siguen llegando por el envoltorio)',
      v_r->>'result' = '1', v_r::text);
  end loop;

  v_r := pg_temp.f48_try(v_admin, format(
    'select public.trash_vehicles(%s, %L, %L, true, null)->>%L', v_roots, 'single', 'LEAK-PROBE F48', 'batch_id'));
  v_batch := (v_r->>'result')::uuid;
  perform pg_temp.f48_assert('control: trash_vehicles del admin sigue marcando el lote', v_batch is not null, v_r::text);

  v_r := pg_temp.f48_try(v_admin, format('select public.trash_purge_batch(%L::uuid)::text', v_batch));
  perform pg_temp.f48_assert('trash_purge_batch: el admin sigue negado con su mensaje',
    v_r->>'message' = 'Vaciar la papelera antes de tiempo es sólo del dueño.', v_r::text);
  v_r := pg_temp.f48_try(v_adv, format('select public.trash_purge_batch(%L::uuid)::text', v_batch));
  perform pg_temp.f48_assert('… y el asesor también',
    v_r->>'message' = 'Vaciar la papelera antes de tiempo es sólo del dueño.', v_r::text);
  select status into v_status from public.trash_batches where id = v_batch;
  perform pg_temp.f48_assert('… y el lote sigue en la papelera', v_status = 'trashed', coalesce(v_status, 'sin fila'));
  v_r := pg_temp.f48_try(v_owner, format('select public.trash_purge_batch(%L::uuid)::text', v_batch));
  perform pg_temp.f48_assert('control: el dueño sí purga antes de tiempo (por trash_purge_batch)',
    (v_r->>'result')::jsonb->>'purged' = 'true', v_r::text);

  insert into public.office_vehicles (brand, title, model, created_by, status)
  values ('LEAK-PROBE F48', 'LEAK-PROBE F48 vencido', 'X', v_owner, 'available') returning id into v_off;
  v_roots := format('jsonb_build_array(jsonb_build_object(%L, %L, %L, %L))', 'origin', 'oficina', 'id', v_off);
  v_r := pg_temp.f48_try(v_admin, format(
    'select public.trash_vehicles(%s, %L, %L, true, null)->>%L', v_roots, 'single', 'LEAK-PROBE F48', 'batch_id'));
  v_batch := (v_r->>'result')::uuid;
  update public.trash_batches set purge_after = now() - interval '1 day' where id = v_batch;
  perform public.trash_purge_due(50);
  select status into v_status from public.trash_batches where id = v_batch;
  perform pg_temp.f48_assert('control: trash_purge_due (el job, como postgres) sigue purgando el lote vencido',
    v_status = 'purged', coalesce(v_status, 'sin fila'));

  -- ───────── 4. Las que NO se cerraron, porque las llaman funciones INVOKER ─────────
  perform pg_temp.f48_assert('_vehicle_parts_wait y _vehicle_customs_fact siguen ejecutables por authenticated (y no por anon)',
    has_function_privilege('authenticated', 'public._vehicle_parts_wait(uuid, uuid)', 'execute')
    and has_function_privilege('authenticated', 'public._vehicle_customs_fact(uuid, text)', 'execute')
    and not has_function_privilege('anon', 'public._vehicle_parts_wait(uuid, uuid)', 'execute')
    and not has_function_privilege('anon', 'public._vehicle_customs_fact(uuid, text)', 'execute'),
    'ACL distinto');
end $$;

drop function pg_temp.f48_assert(text, boolean, text);
drop function pg_temp.f48_try(uuid, text);
