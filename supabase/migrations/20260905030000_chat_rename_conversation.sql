-- ═══════════════════════════════════════════════════════════════════════════
-- Cierra el último hueco para poder exponer "renombrar grupo" (capa de
-- actions/, fuera de este archivo): la fila is_everyone = true ("Equipo
-- completo") todavía es renombrable por su creador.
--
-- POR QUÉ NO HACE FALTA TOCAR EL GRANT. `20260904010000` (sección 10) ya deja
-- `GRANT UPDATE (name, is_everyone) ON TABLE public.chat_conversations TO
-- authenticated` -- y el COMMENT de is_everyone (`20260904020000`) confirma
-- que `name` no aparece en ninguna policy, así que estar en el GRANT no
-- otorga nada por sí solo (mismo criterio que cerró `20260904090000`, aplicado
-- a la inversa: acá la columna YA pasa ese chequeo, no hace falta repetir el
-- idioma REVOKE-primero). Lo que falta no es una columna abierta de más, es
-- una regla de fila que no existe todavía.
--
-- EL HUECO. "chat_conversations: editar" (`20260904010000`, USING
-- created_by = auth.uid()) no distingue is_everyone -- y el gate de rol de
-- `20260904020000` solo exige que quien DEJA la fila en is_everyone = true
-- sea admin/owner, algo que el creador de "Equipo completo" ya es por
-- construcción ("chat_conversations: insertar" exige lo mismo para poner
-- is_everyone en true). O sea: hoy, mientras ese admin/owner siga siéndolo,
-- SÍ puede renombrar "Equipo completo" -- el gate de rol protegía el slot
-- único contra un asesor cualquiera, no protegía el NOMBRE contra su propio
-- creador legítimo. "Es del sistema" (regla de negocio, no de rol) todavía no
-- tenía dónde vivir.
--
-- EL CIERRE. Agregar `AND NOT is_everyone` al WITH CHECK de "editar": la fila
-- resultante de CUALQUIER UPDATE con is_everyone = true queda rechazada, sin
-- importar quién la pida. No es "no renombrable" nada más -- es "no editable"
-- a secas, y es la lectura correcta de "es del sistema": hoy nadie tiene una
-- acción que edite otra columna de esa fila, así que no hay caso legítimo que
-- se pierda. Si alguna vez lo hay, lo resuelve una RPC SECURITY DEFINER
-- específica (mismo patrón que reassign_task), no reabrir este UPDATE.
--
-- QUÉ NO TOCA:
--   · USING -- sigue siendo created_by = auth.uid(), sin rama admin/owner.
--     "Admin y dueño no renombran grupos ajenos" ya se cumple con esto solo;
--     agregar una rama de rol acá reabriría la decisión que 20260904010000
--     ya cerró ("sería código muerto... se resuelve sembrando a admin/owner
--     como miembros"), con un alcance mayor al de este archivo.
--   · "chat_conversations: eliminar" -- fuera de alcance: no existe ninguna
--     acción que borre una conversación todavía (ver README de chat,
--     "Puntos de extensión"), así que no hay superficie que cerrar hoy.
--   · El CHECK de nombre para directos (`chat_conversations_name_chk`, exige
--     name IS NULL para kind = 'direct') ya impide renombrar un directo sin
--     tocar nada acá -- un intento revienta con 23514, la UI simplemente no
--     ofrece la opción.
--
-- ALTER POLICY, no DROP + CREATE -- mismo motivo que ya documentó
-- `20260904020000`: no deja, ni por un instante dentro de la transacción, la
-- policy sin WITH CHECK.
-- ═══════════════════════════════════════════════════════════════════════════

ALTER POLICY "chat_conversations: editar" ON public.chat_conversations
  WITH CHECK (
    created_by = auth.uid()
    AND NOT is_everyone
    AND NOT COALESCE(
      (SELECT p.is_blocked FROM public.profiles p WHERE p.id = auth.uid()),
      false
    )
  );
