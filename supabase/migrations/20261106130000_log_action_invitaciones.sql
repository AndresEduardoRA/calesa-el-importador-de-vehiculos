-- (4a) Alta sólo por invitación (docs/DECISIONES.md, 2026-11-06), primera de dos: LOS CUATRO VALORES DE AUDITORÍA NUEVOS.
--
--   · team_invitation_created   — un dueño o admin invita a una persona con un rol base.
--   · team_invitation_resent    — se reenvió el correo de una invitación pendiente.
--   · team_invitation_revoked   — se retiró una invitación pendiente.
--   · team_invitation_accepted  — la persona abrió el enlace (o entró con Google) y nació su perfil.
--
-- Va SOLA y sólo con ADD VALUE IF NOT EXISTS (test/sql-parity/migration-atomicity.test.ts): un valor nuevo de un enum no se
-- puede usar en la misma transacción que lo agrega. La que los usa es 20261106131000_alta_por_invitacion.sql, que va DESPUÉS.
--
-- No depende de nada más. Verificación de sólo lectura, antes (0) y después (4):
--
--   SELECT count(*) AS valores_nuevos
--     FROM pg_enum e JOIN pg_type t ON t.oid = e.enumtypid
--    WHERE t.typname = 'log_action'
--      AND e.enumlabel IN ('team_invitation_created', 'team_invitation_resent',
--                          'team_invitation_revoked', 'team_invitation_accepted');

ALTER TYPE public.log_action ADD VALUE IF NOT EXISTS 'team_invitation_created';
ALTER TYPE public.log_action ADD VALUE IF NOT EXISTS 'team_invitation_resent';
ALTER TYPE public.log_action ADD VALUE IF NOT EXISTS 'team_invitation_revoked';
ALTER TYPE public.log_action ADD VALUE IF NOT EXISTS 'team_invitation_accepted';
