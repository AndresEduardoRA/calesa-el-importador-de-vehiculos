-- Plantillas guardadas del editor de artes (src/features/share/editor).
-- Mismo vocabulario que contact_companies (visibility private/shared,
-- owner_id, RLS por dueño) PERO sin su gate de rol admin/owner: cualquier
-- usuario autenticado puede guardar y compartir una plantilla, no solo
-- admin/owner. Sin UI todavía -- esta migración es solo la capa de datos.

CREATE TABLE public.share_templates (
  id uuid PRIMARY KEY DEFAULT extensions.uuid_generate_v4(),
  name text NOT NULL,
  doc jsonb NOT NULL,
  thumbnail text,
  visibility text NOT NULL DEFAULT 'private',
  owner_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT share_templates_name_not_empty CHECK (btrim(name) <> ''),
  CONSTRAINT share_templates_visibility_chk CHECK (visibility IN ('private', 'shared'))
);

ALTER TABLE public.share_templates OWNER TO postgres;

COMMENT ON TABLE public.share_templates IS
  'Plantillas guardadas del editor de artes (share/editor). doc = un EditorDoc
  completo (editor/types.ts), tal cual lo produce serializeDoc/parseDoc -- sin
  reescribir esa validacion aca. thumbnail = data URL chico en la misma fila,
  no Storage (no es un upload de usuario, no aplican las 4 capas contra
  huerfanos de CLAUDE.md). visibility: private = solo owner_id; shared =
  cualquier usuario autenticado puede leerla, sin gate de rol -- a diferencia
  de contact_companies, cualquiera puede compartir una plantilla, no solo
  admin/owner. Editar/eliminar exigen owner_id = auth.uid() sin importar la
  visibilidad, y esa misma condicion en el WITH CHECK del UPDATE bloquea de
  paso reasignar owner_id (transferir una plantilla no es una funcion que
  exista hoy).';

CREATE INDEX idx_share_templates_owner ON public.share_templates USING btree (owner_id);
CREATE INDEX idx_share_templates_visibility ON public.share_templates USING btree (visibility);

ALTER TABLE public.share_templates ENABLE ROW LEVEL SECURITY;

CREATE OR REPLACE TRIGGER trg_share_templates_upd
  BEFORE UPDATE ON public.share_templates
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

CREATE POLICY "share_templates: leer" ON public.share_templates
  FOR SELECT TO authenticated
  USING (visibility = 'shared' OR owner_id = auth.uid());

-- Sin gate de rol (a proposito, a diferencia de contact_companies) -- pero SI
-- el mismo chequeo de is_blocked que llevan todas las politicas de INSERT de
-- este schema que fijan owner_id (contact_companies/quote_attachments/
-- quote_reports/vehicles): is_blocked es una bandera de la app, no de auth,
-- asi que esta politica es el unico punto donde se hace cumplir.
CREATE POLICY "share_templates: insertar" ON public.share_templates
  FOR INSERT TO authenticated
  WITH CHECK (
    owner_id = auth.uid()
    AND NOT COALESCE(
      (SELECT p.is_blocked FROM public.profiles p WHERE p.id = auth.uid()),
      false
    )
  );

CREATE POLICY "share_templates: editar" ON public.share_templates
  FOR UPDATE TO authenticated
  USING (owner_id = auth.uid())
  WITH CHECK (owner_id = auth.uid());

CREATE POLICY "share_templates: eliminar" ON public.share_templates
  FOR DELETE TO authenticated
  USING (owner_id = auth.uid());
