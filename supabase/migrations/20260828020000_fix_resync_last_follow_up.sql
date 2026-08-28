-- Bug: la versión de 20260827050000 solo recalculaba si new.deleted_at is
-- null, así que borrar (soft-delete) el seguimiento MÁS RECIENTE de un lead
-- no hacía nada — la card seguía mostrando el resumen/tipo de una nota
-- borrada a propósito.
--
-- Fix: recalcular SIEMPRE contra el seguimiento no borrado más reciente que
-- exista en ese momento (o NULL si no queda ninguno), sin condicional. Cubre
-- editar el resumen del más reciente (sigue siendo el más reciente, toma el
-- texto nuevo), borrar el más reciente (cae al que sigue, o a NULL), y es un
-- no-op inofensivo si se edita uno que no es el más reciente.
--
-- No toca last_follow_up_at: su staleness ya fue aceptada como tolerable y
-- queda fuera de alcance acá.
CREATE OR REPLACE FUNCTION "public"."resync_last_follow_up"() RETURNS "trigger"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO 'public'
    AS $$
declare
  v_latest record;
begin
  select "summary", "type"
    into v_latest
    from public.follow_ups
   where lead_id = new.lead_id
     and deleted_at is null
   order by happened_at desc, created_at desc
   limit 1;

  -- v_latest queda en NULL/NULL si no hubo ninguna fila — es justo lo que
  -- "sin seguimientos" debe mostrar.
  update public.leads
     set last_follow_up_summary = v_latest.summary,
         last_follow_up_type = v_latest.type
   where id = new.lead_id;

  return new;
end;
$$;
