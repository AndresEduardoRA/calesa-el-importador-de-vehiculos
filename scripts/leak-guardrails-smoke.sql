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

-- ═══ BG · buscador global: los cuatro RPC no devuelven de mas ═══
--
-- No es una fuga cerrada como F1-F5: es la superficie que este arnes existe
-- para vigilar. El criterio es el del diseño (docs/buscador-global.md): un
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

  -- ── 8. Un archivado no aparece en ninguno de los dos catalogos ──
  reset role;
  update public.catalog_vehicles set is_active = false, description = 'ARCHIVADO leak-guardrails-smoke zzqq'
   where id = (select id from public.catalog_vehicles limit 1);
  update public.office_vehicles set is_active = false, title = 'ARCHIVADO leak-guardrails-smoke zzqq'
   where id = (select id from public.office_vehicles limit 1);
  execute 'set local role authenticated';
  perform set_config('request.jwt.claims', format('{"sub":"%s","role":"authenticated"}', v_laura), true);
  select (select count(*) from public.search_catalog_vehicles('zzqq', 20))
       + (select count(*) from public.search_office_vehicles('zzqq', 20)) into v_count;
  if v_count = 0 then
    raise notice 'LEAK|PASS|BG|un catalogo archivado (is_active=false) no aparece en el buscador, ni para admin';
  else
    raise notice 'LEAK|FAIL|BG|un archivado aparecio % veces en el buscador', v_count;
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

  -- ── 11a. La ACL de los 4 RPC no le da EXECUTE a anon ──
  -- Hoy anon tampoco obtendria filas (las policies de lectura son TO
  -- authenticated), pero eso depende de una policy que en este repo YA fue TO
  -- public una vez: el COMMENT de "vehicles: leer todos autenticado" documenta
  -- que antes dejaba a anon leer lote, VIN y precios sin autenticarse. El
  -- REVOKE es la segunda capa; esto lee la ACL, que es lo unico que falsea de
  -- verdad un GRANT de vuelta.
  select array_agg(p.proname order by p.proname) into v_bad
    from pg_proc p join pg_namespace n on n.oid = p.pronamespace
   where n.nspname = 'public'
     and p.proname in ('search_leads_scoped','search_vehicles_global',
                       'search_catalog_vehicles','search_office_vehicles')
     and has_function_privilege('anon', p.oid, 'EXECUTE');
  if array_length(v_bad, 1) is null then
    raise notice 'LEAK|PASS|BG|anon no tiene EXECUTE sobre ninguno de los 4 RPC';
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
  -- (docs/buscador-global.md §6.3) — confirmado contra el seed local, cada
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

reset role;
