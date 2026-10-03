-- =============================================================================
-- 20261003110000 — Papelera: la vista previa del asesor trae el bloqueo de su rol
-- -----------------------------------------------------------------------------
-- docs/papelera-vehiculos.md §7, §10. Hasta acá la vista previa era la misma para
-- todos los roles: el asesor veía una ADVERTENCIA («Este vehículo tiene 2 repuesto(s)
-- en curso…»), tildaba «Entiendo lo que se va a esconder» y apretaba «Mandar a la
-- papelera»… para que `trash_vehicles` lo rechazara con un toast. El modal ofrecía una
-- acción que la base nunca iba a aceptar. La regla (a un asesor, cualquier advertencia
-- lo frena) vive en `trash_vehicles`; esta migración hace que la vista previa también
-- la diga, para que el modal muestre un bloqueo y no ofrezca confirmar.
--
-- QUÉ CAMBIA
--   `trash_preview(p_roots)`, el envoltorio público (el que llama la UI), aplica al
--   ASESOR la parte de las reglas de `trash_vehicles` que se puede decidir mirando la
--   propia vista previa, sin leer ninguna tabla:
--     · una raíz que no es de USA            → bloqueo «Un asesor solo puede mandar a
--                                              la papelera vehículos de USA»;
--     · una raíz permitida con advertencias  → bloqueo con el MISMO mensaje con que
--                                              `trash_vehicles` rechaza: el de los
--                                              repuestos en curso (nombra los
--                                              repuestos) o el genérico «… solo
--                                              admin/owner puede mandarlo a la
--                                              papelera».
--   El bloqueo es una fila más de `blockers` (code `solo_admin` o `solo_usa`) y la raíz
--   pasa a `allowed = false`; las advertencias se conservan (siguen informando). Owner y
--   admin reciben la vista previa tal cual, byte a byte.
--
-- QUÉ NO CAMBIA
--   · `_trash_preview` (el cálculo) ni `trash_vehicles` (el escritor): el escritor
--     sigue recalculando y rechazando por su cuenta, que es la fuente de verdad. La
--     huella (`fingerprint`) sale de `_trash_preview` y no se toca, así que el control
--     optimista funciona igual.
--   · Lo que el envoltorio NO puede decidir sin leer tablas —que el vehículo sea del
--     asesor (`created_by`) y que no tenga cotizaciones de otro asesor— sigue
--     rechazándolo `trash_vehicles` al confirmar, con su mensaje. Esto es una
--     limitación conocida, no un hueco: el envoltorio no lee vehículos ni cotizaciones
--     (no entra en la red `trash-readers`) y el escritor no se debilita.
--
-- Los mensajes están duplicados con los de `trash_vehicles` a propósito (cada función
-- los escribe donde los necesita); `test/sql-parity/trash-parts.sql-parity.test.ts`
-- compara el de la vista previa con el que levanta el escritor, para que no se
-- separen.
--
-- DATOS: ninguno.
-- ACL (CLAUDE.md, «anon siempre cerrado»): CREATE OR REPLACE conserva las ACL y repite
-- el REVOKE estático, con firma completa.
-- REVERSIÓN: volver a aplicar el cuerpo de `trash_preview` de 20260918140000.
-- =============================================================================

BEGIN;

CREATE OR REPLACE FUNCTION "public"."trash_preview"("p_roots" "jsonb") RETURNS "jsonb"
    LANGUAGE "plpgsql" STABLE SECURITY DEFINER
    SET "search_path" TO 'public'
    AS $$
declare
  v_preview jsonb;
  v_roots jsonb;
begin
  perform public.assert_authenticated();
  perform public.assert_not_blocked();

  v_preview := public._trash_preview(p_roots);

  -- Owner y admin: la vista previa tal cual (son quienes confirman las advertencias).
  if public.get_my_role() is distinct from 'advisor'::public.user_role then
    return v_preview;
  end if;

  -- Asesor: lo que trash_vehicles le rechazaría y se puede ver acá, como bloqueo.
  select coalesce(jsonb_agg(
           case
             when not (r->>'allowed')::boolean then r
             when r->>'origin' <> 'usa' then
               r || jsonb_build_object(
                      'allowed', false,
                      'blockers', (r->'blockers') || jsonb_build_array(jsonb_build_object(
                        'code', 'solo_usa',
                        'message', 'Un asesor solo puede mandar a la papelera vehículos de USA')))
             when jsonb_array_length(r->'warnings') > 0 then
               r || jsonb_build_object(
                      'allowed', false,
                      'blockers', (r->'blockers') || jsonb_build_array(jsonb_build_object(
                        'code', 'solo_admin',
                        'message', coalesce(
                          (select format(
                                    'Este vehículo tiene %s repuesto(s) en curso: %s. Un asesor no puede mandarlo a la papelera: pedile a un administrador o al dueño que lo haga.',
                                    w->>'count', w->>'summary')
                             from jsonb_array_elements(r->'warnings') w
                            where w->>'code' = 'repuestos_en_curso'
                            limit 1),
                          'Este vehículo tiene pagos, una cotización final, una reserva confirmada, un cliente vinculado, actividad logística o cotizaciones de otro asesor: solo admin/owner puede mandarlo a la papelera.'))))
             else r
           end
           order by t.ord), '[]'::jsonb)
    into v_roots
    from jsonb_array_elements(v_preview->'roots') with ordinality as t(r, ord);

  return jsonb_set(v_preview, '{roots}', v_roots);
end;
$$;

ALTER FUNCTION "public"."trash_preview"("p_roots" "jsonb") OWNER TO "postgres";

COMMENT ON FUNCTION "public"."trash_preview"("p_roots" "jsonb") IS 'Vista previa pública de mandar `p_roots` (jsonb `[{"origin":"usa"|"china"|"oficina","id":"…"}]`) a la papelera: `{ roots: [{origin,id,exists,allowed,blockers,warnings,quotes,links}], fingerprint }` (docs/papelera-vehiculos.md §7). Solo lectura; no marca nada. trash_vehicles recalcula esto mismo adentro antes de escribir. Para un ASESOR suma el bloqueo de su rol cuando se decide mirando la propia vista previa (raíz que no es de USA; cualquier advertencia, incluida «repuestos en curso»): `blockers` gana `solo_usa` o `solo_admin` con el mismo mensaje que trash_vehicles y la raíz pasa a allowed=false. Owner y admin reciben la vista previa sin tocar. No lee tablas: que el vehículo sea del asesor y que no tenga cotizaciones de otro asesor lo sigue rechazando trash_vehicles al confirmar.';

REVOKE ALL ON FUNCTION "public"."trash_preview"("jsonb") FROM PUBLIC;
REVOKE ALL ON FUNCTION "public"."trash_preview"("jsonb") FROM "anon";
GRANT ALL ON FUNCTION "public"."trash_preview"("jsonb") TO "authenticated";
GRANT ALL ON FUNCTION "public"."trash_preview"("jsonb") TO "service_role";

COMMIT;
