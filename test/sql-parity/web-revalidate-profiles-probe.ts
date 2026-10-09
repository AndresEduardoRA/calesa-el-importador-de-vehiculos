/**
 * Sonda de COMPORTAMIENTO de 20261009120000: `trg_profiles_revalidate` avisa al sitio público
 * (`notify_web_content_revalidate()`, caso `profiles` → ["asesores","guias"]) sólo cuando cambia una columna
 * que leen `web.asesores` o `web.guias`. Corre dentro de un `BEGIN … ROLLBACK` desde `pnpm gen:sql-snapshot`,
 * con el mismo mecanismo que las demás sondas, y al snapshot sólo llegan nombres de columna, conteos y
 * booleanos.
 *
 * CÓMO SE OBSERVA. La función hace `net.http_post`, que sólo encola una fila en `net.http_request_queue`
 * (la manda un worker aparte, y la transacción se deshace): se cargan en el vault dos secretos de prueba
 * (la URL no se llama nunca) y se cuentan las filas de la cola antes y después de cada UPDATE.
 *
 * QUÉ MIDE:
 *
 *   columns   Para CADA columna de `public.profiles`, un `UPDATE … SET col = col` sobre un perfil: cuántas
 *             filas encoló en la cola (0 o 1). `UPDATE OF` salta por estar la columna en el SET, aunque el
 *             valor no cambie. Una columna nueva de `profiles` entra sola a esta lista y obliga a decidir.
 *   body      El cuerpo que se encoló para una de las columnas de la lista (public_title).
 *   noSecrets Con los secretos borrados, el mismo UPDATE no encola nada ni aborta.
 */

export interface WebRevalidateProfilesProbeSnapshot {
  /** columna de `profiles` → filas encoladas por `UPDATE profiles SET col = col`. */
  columns: Record<string, number>
  /** `body` encolado por un UPDATE de `public_title`. */
  body: unknown
  /** Sin los secretos del vault: el UPDATE funciona y no encola nada. */
  noSecrets: { updated: number; queued: number }
}

export function webRevalidateProfilesProbeSql(): string {
  return `
begin;

create temp table _sonda_wrp (payload jsonb) on commit drop;

do $sonda$
declare
  v_id      uuid;
  v_col     text;
  v_before  int;
  v_after   int;
  v_cols    jsonb := '{}'::jsonb;
  v_body    jsonb;
  v_updated int;
  v_queued  int;
begin
  select id into v_id from public.profiles order by created_at limit 1;
  if v_id is null then
    raise exception 'La sonda de revalidación de profiles necesita un perfil en la base local (supabase/seed).';
  end if;

  -- El sitio de prueba: nunca se llama (la fila de la cola se deshace con el ROLLBACK).
  perform vault.create_secret('http://127.0.0.1:9/api/revalidar', 'web_revalidate_url');
  perform vault.create_secret('secreto-de-sonda', 'web_revalidate_secret');

  for v_col in
    select column_name from information_schema.columns
     where table_schema = 'public' and table_name = 'profiles' and is_updatable = 'YES'
     order by ordinal_position
  loop
    select count(*) into v_before from net.http_request_queue;
    execute format('update public.profiles set %1$I = %1$I where id = %2$L', v_col, v_id);
    select count(*) into v_after from net.http_request_queue;
    v_cols := v_cols || jsonb_build_object(v_col, v_after - v_before);
  end loop;

  delete from net.http_request_queue;
  update public.profiles set public_title = public_title where id = v_id;
  select convert_from(body, 'utf8')::jsonb into v_body from net.http_request_queue order by id desc limit 1;

  delete from vault.secrets where name in ('web_revalidate_url', 'web_revalidate_secret');
  delete from net.http_request_queue;
  update public.profiles set public_title = public_title where id = v_id;
  get diagnostics v_updated = row_count;
  select count(*) into v_queued from net.http_request_queue;

  insert into _sonda_wrp (payload)
  select jsonb_build_object(
    'columns', v_cols,
    'body', v_body,
    'noSecrets', jsonb_build_object('updated', v_updated, 'queued', v_queued));
end
$sonda$;

select payload::text from _sonda_wrp;

rollback;
`
}

export function parseWebRevalidateProfilesProbe(
  raw: string,
): WebRevalidateProfilesProbeSnapshot {
  const line = raw
    .split('\n')
    .map((l) => l.trim())
    .filter((l) => l.startsWith('{'))
    .at(-1)
  if (!line) {
    throw new Error(
      `La sonda de la revalidación de profiles (20261009120000) no devolvió JSON. Salida cruda:\n${raw}`,
    )
  }
  return JSON.parse(line) as WebRevalidateProfilesProbeSnapshot
}
