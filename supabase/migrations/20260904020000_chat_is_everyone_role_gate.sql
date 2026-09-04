-- ═══════════════════════════════════════════════════════════════════════════
-- Cierra un agujero de 20260904010000_chat_interno.sql: is_everyone quedó sin
-- dueño. "chat_conversations: insertar"/"editar" solo exigen created_by =
-- auth.uid() y no bloqueado -- no miran is_everyone -- y el GRANT UPDATE
-- (name, is_everyone) mete la bandera en el mismo balde que name. Como
-- idx_chat_conversations_everyone admite una sola fila true, cualquier
-- authenticated podia insertar hoy un grupo propio con is_everyone = true (o
-- darla vuelta en un grupo que ya creo) y quedarse con el slot para siempre --
-- bloqueando la siembra legitima de "Equipo completo", y en cuanto exista la
-- regla que ya documenta la columna (visibility = is_everyone && todos
-- marcados ? public : selected) volviendo publicos los eventos de un grupo
-- que se creia privado.
--
-- CUATRO OPCIONES CONSIDERADAS, y por que se descartaron las otras tres:
--
--   1. Sembrar la fila en esta migracion (o en la anterior). Descartada:
--      supabase/config.toml [db.seed] + supabase/seed/01_base.sql confirman
--      que `supabase db reset` aplica TODAS las migraciones antes de correr
--      los seed/*.sql, y 01_base.sql arranca con
--      `TRUNCATE ... public.profiles CASCADE`. profiles esta VACIA en el
--      instante en que esta migracion corre, en todo ambiente de
--      desarrollo/CI de este repo -- un created_by NOT NULL REFERENCES
--      profiles(id) no tiene a que apuntar. Elegir "el primer admin/owner que
--      exista" en produccion seria ademas una dependencia implicita: ningun
--      otro archivo del repo elige una fila arbitraria como valor de un FK
--      dentro de una migracion.
--   2. Sacar is_everyone del GRANT UPDATE. Descartada: cierra la escritura
--      por completo, incluso para un admin/owner legitimo que necesite
--      corregirla despues de crear el grupo. RLS SI puede expresar "esta
--      columna, solo si sos admin" -- no hace falta renunciar a la columna.
--   3. Mover la columna fuera del alcance de authenticated (solo RPC/seed).
--      Descartada: mismo problema de fondo (nada que sembrar hoy) y ademas
--      es mas pesado que el caso pide -- una RPC nueva para escribir un solo
--      booleano cuando RLS ya alcanza.
--
-- ELEGIDA: gate de rol vía public.get_my_role() en el WITH CHECK de INSERT y
-- UPDATE. Es el idioma que el repo ya usa (contact_companies: insertar/leer,
-- catalog_categories: admin/owner gestionar, web_settings: admin/owner
-- gestionar), pero ahi el gate es de TODA la fila/tabla; acá hace falta
-- gatear UNA SOLA COLUMNA de una fila que un no-admin sigue pudiendo editar
-- en sus otras columnas (name). Por eso no es
-- `get_my_role() = ANY(...) AND <resto>` sino
-- `(NOT is_everyone OR get_my_role() = ANY(...)) AND <resto>`: el disyunto
-- solo entra en juego cuando la fila RESULTANTE tiene is_everyone = true. Un
-- asesor comun sigue creando/editando sus grupos normales sin tocar ese
-- camino.
--
-- Se penso tambien un trigger BEFORE INSERT OR UPDATE al estilo
-- enforce_final_quote_edit() (el unico precedente del repo de un rol
-- chequeado adentro de un trigger, comparando OLD vs NEW) -- de más: no hace
-- falta diferenciar "cambio" de "no cambio", el invariante "la fila
-- resultante con is_everyone = true la puso un admin/owner" ya vale en
-- cualquier UPDATE. OJO, esto NO significa que editar name sin tocar
-- is_everyone se salve del gate: WITH CHECK evalua la fila RESULTANTE
-- completa, no un diff contra OLD. Si is_everyone ya es true, la fila
-- resultante de CUALQUIER UPDATE -- toque o no is_everyone -- sigue
-- teniendo is_everyone = true, asi que el gate exige admin/owner igual.
-- Consecuencia real, y es la correcta: una vez que "Equipo completo" existe,
-- nadie no-admin puede tocar esa fila ni para renombrarla. Menos mecanismo
-- nuevo que un trigger, mismo resultado.
--
-- CONSECUENCIA A DOCUMENTAR: "chat_conversations: editar" tiene
-- USING (created_by = auth.uid()), sin rama admin -- decision ya tomada en
-- 20260904010000 para TODAS las conversaciones, no solo is_everyone
-- ("seria codigo muerto... se resuelve sembrando a admin/owner como
-- miembros"). Combinado con el gate de arriba: si quien creo "Equipo
-- completo" se desactiva o baja a asesor, esa fila queda SIN NADIE que
-- pueda tocarla -- ni siquiera otro admin/owner actual, porque USING exige
-- ser ESE created_by especifico, no "tener rol admin/owner hoy".
-- Se acepta como trade-off documentado, no se amplia el USING: no es un
-- problema nuevo, ya era cierto para CUALQUIER grupo antes de este archivo
-- (solo el creador edita, sin excepcion admin) -- perder acceso de edicion
-- cuando el creador se va ya era una limitacion aceptada. Ampliar USING con
-- una rama get_my_role() = ANY(...) reabriria la decision que la migracion
-- anterior cerro con el argumento de "codigo muerto", solo que ahora si
-- tendria efecto -- alcance mayor al de este archivo, que es cerrar quien
-- puede marcar/editar is_everyone, no rediseñar quien administra un grupo.
-- El modo de fallo es operativo, no de seguridad ("no se puede renombrar",
-- nunca "se puede leer/escribir de mas"): si llega a importar en la
-- practica, lo resuelve un prompt futuro con una accion explicita (ej.
-- transferir created_by), no este gate.
--
-- TAMPOCO se siembra la conversacion acá. Con el gate en RLS el slot unico
-- queda protegido igual: cuando exista la accion de "crear grupo Equipo
-- completo" (capa de actions/, fuera de alcance de este archivo), solo un
-- admin/owner podra ejecutarla con exito. Quien y cuando crea esa fila: una
-- accion futura, admin/owner-only -- no esta migracion ni la anterior.
--
-- Trade-off aceptado: sigue sin existir una rama admin/owner para tocar el
-- grupo de OTRO creador (consistente con la decision ya tomada en
-- 20260904010000 de que chat_conversations UPDATE/DELETE no lleva rama
-- admin -- se resuelve sembrando a admin/owner como creador, no como
-- excepcion de policy). Si dos admins compiten por el slot unico, gana el
-- primero: no es un agujero de seguridad, es una carrera de configuracion
-- inicial de un solo uso.
--
-- ALTER POLICY, no DROP + CREATE: es DDL estandar de Postgres para redefinir
-- una clausula sin dejar, ni por un instante dentro de la transaccion de la
-- migracion, la policy sin WITH CHECK -- mismo espiritu que el
-- CREATE OR REPLACE VIEW / CREATE OR REPLACE TRIGGER que ya usan
-- 20260902030000_web_settings_legal.sql y 20260904010000_chat_interno.sql,
-- aplicado a policies en vez de vistas/triggers.
-- ═══════════════════════════════════════════════════════════════════════════

ALTER POLICY "chat_conversations: insertar" ON public.chat_conversations
  WITH CHECK (
    created_by = auth.uid()
    AND (
      NOT is_everyone
      OR public.get_my_role() = ANY (ARRAY['admin', 'owner']::public.user_role[])
    )
    AND NOT COALESCE(
      (SELECT p.is_blocked FROM public.profiles p WHERE p.id = auth.uid()),
      false
    )
  );

ALTER POLICY "chat_conversations: editar" ON public.chat_conversations
  WITH CHECK (
    created_by = auth.uid()
    AND (
      NOT is_everyone
      OR public.get_my_role() = ANY (ARRAY['admin', 'owner']::public.user_role[])
    )
    AND NOT COALESCE(
      (SELECT p.is_blocked FROM public.profiles p WHERE p.id = auth.uid()),
      false
    )
  );

COMMENT ON COLUMN public.chat_conversations.is_everyone IS
  'La conversacion cuya audiencia ES toda la empresa ("Equipo completo"). El
  prototipo la resuelve hardcodeando c.id === "equipo" en visib (linea 616), y
  eso NO es un atajo arbitrario: en esa misma linea, logistica con TODOS sus
  miembros marcados da selected, no public. Lo que la distingue no es el
  nombre sino que su audiencia es todo el mundo, y eso no se puede recomputar
  desde las filas de membresia -- un grupo que hoy contiene a todos no es lo
  mismo que un grupo que SIGNIFICA todos (manana entra alguien nuevo). Sin
  esta columna la app tendria que hardcodear un uuid o buscar por name. La
  regla que habilita, del lado de la app: visibility = is_everyone && todos
  marcados ? public : selected. A lo sumo una fila la lleva (indice unico
  parcial), y solo puede ser un grupo.
  SOLO admin/owner puede dejarla en true, en INSERT o en UPDATE
  (20260904020000_chat_is_everyone_role_gate.sql) -- si no, el GRANT UPDATE
  (name, is_everyone) que la vuelve escribible por cualquier authenticated
  hubiera dejado a cualquier asesor quedarse con el unico slot para siempre.
  NINGUNA migracion siembra esta fila: la crea una accion futura
  admin/owner-only (capa de actions/, todavia sin construir), y el gate de
  rol de esta migracion es lo que protege ese slot mientras tanto.';
