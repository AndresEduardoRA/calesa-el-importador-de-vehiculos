-- Después de la serie «chapería, llegadas y vencimientos» (docs/DECISIONES.md, 2026-10-08): EL ADMIN
-- REGISTRA Y EDITA PAGOS DE VEHÍCULO, COMO EL DUEÑO. ELIMINAR SIGUE SIENDO SÓLO DEL DUEÑO.
--
-- Decisión del dueño (2026-10-08). Hasta acá las políticas de public.vehicle_payments sólo dejaban
-- insertar, editar y eliminar al owner, mientras la ficha USA (acordeón «Pagos», payments-panel.tsx) le
-- muestra al admin «Registrar pago» y «Marcar como chapería»: un botón que la base rechazaba. Y el % de
-- la chapería sale de estos pagos (_vehicle_bodywork_truth).
--
-- Qué cambia: las políticas de INSERT y UPDATE, que se reemplazan (DROP + CREATE, mismo comando, otro
-- nombre porque «solo owner» dejó de ser cierto). Nada más:
--   · «eliminar solo owner» (DELETE) queda como está.
--   · «leer» y la RESTRICTIVE de la papelera quedan como están: el admin ya leía todos los pagos vivos,
--     no ve ni uno más.
--   · set_payment_refund ya admitía admin+owner; no se toca.
--   · El flujo de «Registrar pago» del panel (addVehiclePayment) escribe SÓLO vehicle_payments: no sube
--     documento ni crea gasto (eso es registerCustomsTaxPayment, los tributos de una DUI, otro flujo con
--     sus propias claves logistics.*). Sus triggers no frenan a nadie: log_payment_changes es DEFINER
--     (escribe audit_logs; el autor es created_by en el alta y auth.uid() en la edición) y set_updated_at
--     sólo toca NEW. No hay otra compuerta «sólo owner» en el camino.
--
-- La rama del owner es, carácter por carácter, la de antes. La del admin agrega dos condiciones que el
-- owner no tiene, y por eso no se escribió `get_my_role() in ('admin','owner')` a secas:
--   1. NO BLOQUEADO. get_my_role() no mira profiles.is_blocked. Con un `in (...)` a secas, un admin
--      bloqueado (hoy negado por no ser owner) pasaría a escribir pagos. Se usa la misma forma que las
--      políticas del chat. Al owner no se le agrega: «owner sin cambios».
--   2. EDITAR NO ES ELIMINAR. El borrado de un pago es suave (deleted_at; «leer» esconde la fila). Si
--      el admin pudiera hacer UPDATE … SET deleted_at = now(), eliminar dejaría de ser sólo del dueño
--      por la puerta de editar. El WITH CHECK de su rama exige deleted_at IS NULL en la fila nueva.
-- El alta conserva created_by = auth.uid() para los dos: nadie registra un pago a nombre de otro.
--
-- Sin tabla, función ni GRANT nuevos. rbac-smoke --check cambia en la línea del admin sobre
-- vehicle_payments (insert: de rls_deny a permitido) y en el texto de estas dos políticas.
--
-- DEPENDE de 20261008170000 (fuera de regla vencidos), aplicada ANTES que ésta: es la última del orden
-- de aplicación manual. Sin ella, el DO de abajo aborta.
--
-- VERIFICACIÓN DE SOLO LECTURA — correr en producción ANTES de aplicar a mano: las cinco políticas de
-- siempre (editar/eliminar/insertar «solo owner», leer y la RESTRICTIVE de la papelera), y que la de
-- 20261008170000 esté (paso_previo = true).
--
--   SELECT policyname, cmd, permissive, roles, qual, with_check
--     FROM pg_policies
--    WHERE schemaname = 'public' AND tablename = 'vehicle_payments'
--    ORDER BY policyname;
--   SELECT to_regprocedure('public.vehicle_out_of_rule_expired_docs(uuid)') IS NOT NULL AS paso_previo;
--
-- Y DESPUÉS, la misma consulta: cinco políticas; «editar admin y owner» (UPDATE) e «insertar admin y
-- owner» (INSERT) en lugar de las dos «solo owner»; «eliminar solo owner», «leer» y la RESTRICTIVE
-- idénticas a antes.

BEGIN;

DO $$
BEGIN
  IF to_regprocedure('public.vehicle_out_of_rule_expired_docs(uuid)') IS NULL THEN
    RAISE EXCEPTION 'Falta 20261008170000_fuera_de_regla_vencidos.sql: va antes que ésta.';
  END IF;
END
$$;

DROP POLICY "vehicle_payments: insertar solo owner" ON public.vehicle_payments;
DROP POLICY "vehicle_payments: editar solo owner" ON public.vehicle_payments;

CREATE POLICY "vehicle_payments: insertar admin y owner" ON public.vehicle_payments FOR INSERT TO authenticated
  WITH CHECK (
    (created_by = auth.uid())
    AND (
      (public.get_my_role() = 'owner'::public.user_role)
      OR (
        (public.get_my_role() = 'admin'::public.user_role)
        AND (NOT COALESCE((SELECT p.is_blocked FROM public.profiles p WHERE p.id = auth.uid()), false))
      )
    )
  );

CREATE POLICY "vehicle_payments: editar admin y owner" ON public.vehicle_payments FOR UPDATE TO authenticated
  USING (
    (deleted_at IS NULL)
    AND (
      (public.get_my_role() = 'owner'::public.user_role)
      OR (
        (public.get_my_role() = 'admin'::public.user_role)
        AND (NOT COALESCE((SELECT p.is_blocked FROM public.profiles p WHERE p.id = auth.uid()), false))
      )
    )
  )
  WITH CHECK (
    (public.get_my_role() = 'owner'::public.user_role)
    OR (
      (public.get_my_role() = 'admin'::public.user_role)
      AND (NOT COALESCE((SELECT p.is_blocked FROM public.profiles p WHERE p.id = auth.uid()), false))
      AND (deleted_at IS NULL)
    )
  );

COMMENT ON POLICY "vehicle_payments: insertar admin y owner" ON public.vehicle_payments IS 'Decisión del dueño, 2026-10-08 (20261008180000): registran pagos el owner y el admin no bloqueado, siempre a su nombre (created_by = auth.uid()). La rama del owner es la de la vieja «insertar solo owner».';
COMMENT ON POLICY "vehicle_payments: editar admin y owner" ON public.vehicle_payments IS 'Decisión del dueño, 2026-10-08 (20261008180000): editan pagos vivos el owner y el admin no bloqueado. El admin no puede dejar deleted_at puesto: el borrado (suave o no) sigue siendo sólo del owner. La rama del owner es la de la vieja «editar solo owner».';

COMMIT;
