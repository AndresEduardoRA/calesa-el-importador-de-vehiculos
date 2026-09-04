-- ═══════════════════════════════════════════════════════════════════════════
-- Chat interno: conversaciones, membresía, mensajes y tareas.
-- Traducción de docs/rediseno-v2/Chat Interno.dc.html. SOLO la capa de datos
-- -- sin queries/, sin actions/, sin UI, y sin sembrar ninguna conversación.
--
-- Lo que NO crea, a propósito: `events` / `event_recipients` / el enum
-- `event_visibility` ya existen con el modelo exacto que el prototipo dibuja
-- (líneas 611-620), así que un evento creado desde el chat es un INSERT normal
-- ahí. Un mensaje de tipo evento solo lo apunta.
--
-- `tasks.status` reusa el enum `follow_up_status` (pending/completed/cancelled)
-- en vez de estrenar uno: es YA el tipo de `events.status`, el prototipo solo
-- usa Pendiente/Completado y su CTA "Reabrir" confirma que completado es
-- reversible. Un `task_status` con los mismos tres literales obligaría a dos
-- alias idénticos en database.ts y a una unión de dos enums iguales en
-- cualquier badge compartido entre una tarea y un evento.
--
-- Valores de `kind` en INGLÉS (text/event/task, no evento/tarea): todo valor de
-- dato de este schema lo es (event_visibility = private/public/selected,
-- follow_up_status = pending/completed/cancelled, follow_up_type =
-- meeting/call/whatsapp). El español acá vive en los nombres de policy y en los
-- COMMENT, no en los datos.
--
-- ORDEN DEL ARCHIVO, y no es cosmético: tablas → funciones → RLS → policies →
-- índices → triggers → grants → publicación. `check_function_bodies` está en
-- `on` y un cuerpo LANGUAGE sql se analiza entero al CREATE (a diferencia de
-- plpgsql), así que un helper escrito antes de sus tablas falla con
-- "relation does not exist"; y CREATE POLICY resuelve la función al vuelo.
-- ═══════════════════════════════════════════════════════════════════════════


-- ───────────────────────────────────────────────────────────────────────────
-- 1. tasks -- primera porque chat_messages la referencia.
-- ───────────────────────────────────────────────────────────────────────────
CREATE TABLE public.tasks (
  id uuid PRIMARY KEY DEFAULT extensions.uuid_generate_v4(),
  title text NOT NULL,
  description text,
  due_at timestamptz,
  assignee_id uuid NOT NULL REFERENCES public.profiles(id),
  status public.follow_up_status NOT NULL DEFAULT 'pending',
  created_by uuid NOT NULL REFERENCES public.profiles(id),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  deleted_at timestamptz,
  CONSTRAINT tasks_title_not_empty CHECK (btrim(title) <> '')
);

ALTER TABLE public.tasks OWNER TO postgres;

COMMENT ON TABLE public.tasks IS
  'Tareas con responsable y vencimiento. Hoy nacen desde el chat (un
  chat_messages con kind = task las apunta), pero la tabla no lo exige: una
  tarea sin mensaje de origen es válida y la ve su asignado y su creador.
  status reusa follow_up_status, el mismo tipo que events.status -- no hay
  enum nuevo. El link con el chat vive SOLO en chat_messages.task_id: no hay
  source_message_id acá, porque dos FK mutuas obligarían a que ninguna de las
  dos sea NOT NULL (hay que insertar una fila primero) y porque el CHECK que
  exige que un mensaje kind = task tenga tarea solo es expresable del lado que
  apunta -- un CHECK no ve mas que su propia fila. La pregunta inversa (de que
  mensaje salio esta tarea) es un lookup por el indice unico parcial de
  chat_messages.task_id.';

COMMENT ON COLUMN public.tasks.assignee_id IS
  'NOT NULL a proposito: el caso "Solo yo" del prototipo apunta al creador, no
  a NULL. Cuando el modal se abre trae a todos los miembros ya marcados (linea
  521), asi que asignados.length === 0 es un estado al que el usuario llega
  desmarcando a todos, y ahi la app contesta literalmente "Solo yo" (linea
  775), no vacio -- la UI ya colapso la distincion entre "asignado a mi" y
  "sin asignar". El events.visibility = private que ese mismo caso produce no
  dice nada del asignado: decide quien VE el evento, no quien HACE la tarea.
  El modal es multi-select y alimenta los dos caminos; para eventos eso es
  event_recipients (N), para tareas es un solo responsable, asi que "3
  personas" en una tarea no tiene donde ir. Si el producto lo pide: tabla
  task_assignees, con esta columna como responsable principal.';


-- ───────────────────────────────────────────────────────────────────────────
-- 2. chat_conversations
-- ───────────────────────────────────────────────────────────────────────────
CREATE TABLE public.chat_conversations (
  id uuid PRIMARY KEY DEFAULT extensions.uuid_generate_v4(),
  kind text NOT NULL,
  name text,
  is_everyone boolean NOT NULL DEFAULT false,
  created_by uuid NOT NULL REFERENCES public.profiles(id),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT chat_conversations_kind_chk CHECK (kind IN ('group', 'direct')),
  CONSTRAINT chat_conversations_name_chk CHECK (
    (kind = 'group' AND name IS NOT NULL AND btrim(name) <> '')
    OR (kind = 'direct' AND name IS NULL)
  ),
  CONSTRAINT chat_conversations_everyone_is_group_chk CHECK (NOT is_everyone OR kind = 'group')
);

ALTER TABLE public.chat_conversations OWNER TO postgres;

COMMENT ON TABLE public.chat_conversations IS
  'Conversaciones del chat interno. kind = group (con nombre) o direct (sin
  nombre: se rotula con la otra persona). El invariante "direct implica
  exactamente 2 miembros" NO es expresable como CHECK -- vive en la capa de
  aplicacion, junto con la dedup de directos. Esta migracion no siembra
  ninguna conversacion.';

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
  parcial), y solo puede ser un grupo.';


-- ───────────────────────────────────────────────────────────────────────────
-- 3. chat_conversation_members
-- ───────────────────────────────────────────────────────────────────────────
CREATE TABLE public.chat_conversation_members (
  id uuid PRIMARY KEY DEFAULT extensions.uuid_generate_v4(),
  conversation_id uuid NOT NULL REFERENCES public.chat_conversations(id) ON DELETE CASCADE,
  member_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  last_read_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT chat_conversation_members_unq UNIQUE (conversation_id, member_id)
);

ALTER TABLE public.chat_conversation_members OWNER TO postgres;

COMMENT ON TABLE public.chat_conversation_members IS
  'Membresia: es el eje de TODA la RLS del chat. Sin updated_at ni trigger a
  proposito -- su unica columna mutable ya es un timestamp, igual que
  event_recipients. Los no-leidos se calculan contra last_read_at (mensajes
  con created_at > last_read_at y sender_id <> member_id); last_read_at NULL
  significa que nunca abrio la conversacion.
  ATENCION: authenticated tiene UPDATE solo sobre last_read_at, por GRANT de
  columna mas abajo -- no es decorativo, ver el comentario de ese bloque.';


-- ───────────────────────────────────────────────────────────────────────────
-- 4. chat_messages
-- ───────────────────────────────────────────────────────────────────────────
CREATE TABLE public.chat_messages (
  id uuid PRIMARY KEY DEFAULT extensions.uuid_generate_v4(),
  conversation_id uuid NOT NULL REFERENCES public.chat_conversations(id) ON DELETE CASCADE,
  sender_id uuid NOT NULL REFERENCES public.profiles(id),
  kind text NOT NULL DEFAULT 'text',
  body text,
  event_id uuid REFERENCES public.events(id) ON DELETE RESTRICT,
  task_id uuid REFERENCES public.tasks(id) ON DELETE RESTRICT,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  deleted_at timestamptz,
  CONSTRAINT chat_messages_kind_chk CHECK (kind IN ('text', 'event', 'task')),
  CONSTRAINT chat_messages_payload_chk CHECK (
       (kind = 'text'  AND body IS NOT NULL AND btrim(body) <> '' AND event_id IS NULL     AND task_id IS NULL)
    OR (kind = 'event' AND body IS NULL                           AND event_id IS NOT NULL AND task_id IS NULL)
    OR (kind = 'task'  AND body IS NULL                           AND event_id IS NULL     AND task_id IS NOT NULL)
  )
);

ALTER TABLE public.chat_messages OWNER TO postgres;

COMMENT ON TABLE public.chat_messages IS
  'Mensajes. kind = text (body con el texto) o event/task (body NULL y la FK
  correspondiente poblada). chat_messages_payload_chk hace estructural que el
  tipo se corresponda con cual de las dos FK esta poblada.
  POR QUE body ES NULL EN UNA FICHA, y no una copia del titulo: el titulo vive
  en events.title / tasks.title y puede DIFERIR del mensaje que lo origino. En
  el array ya sembrado del prototipo fichaTitulo y texto salen del mismo m[2]
  (lineas 581 y 594) y parecen iguales; divergen en el camino de creacion --
  abrirModal(tipo, texto) precarga modalTexto, la linea 357 lo bindea a un
  input editable, y crear() escribe modalTexto.trim() (linea 771) sin releer
  m[2]. Duplicarlo en body serian dos fuentes de verdad para el mismo string.
  Un comentario junto a la ficha, si alguna vez se quiere, es un segundo
  mensaje kind = text: el timeline ya los renderiza.
  kind ES NOT NULL Y ESO ES DIRIMENTE, no higiene: si fuera nullable, una fila
  (kind NULL, body NULL, event_id poblado) haria que el segundo disyunto valga
  NULL y los otros dos FALSE, y NULL OR FALSE OR FALSE = NULL -- un CHECK que
  evalua a NULL PASA. Con NOT NULL, exactamente un atomo kind = ... es TRUE y
  los otros dos FALSE, y FALSE AND <cualquier cosa> es FALSE en logica
  trivaluada, asi que la expresion siempre es TRUE o FALSE.
  Las dos FK van RESTRICT y no SET NULL: SET NULL emite un UPDATE ... SET
  task_id = NULL, los CHECK SI se disparan ahi, y una fila kind = task
  violaria su propio payload_chk -- el DELETE FROM tasks abortaria con un
  23514 confuso, sobre OTRA tabla. CASCADE reescribiria la conversacion en
  silencio (un mensaje que desaparece). Las dos tablas apuntadas son de
  borrado suave, asi que un hard delete es una anomalia y debe fallar fuerte.
  authenticated tiene UPDATE solo sobre body (GRANT de columna mas abajo); el
  borrado suave pasa por delete_chat_message().';


-- ───────────────────────────────────────────────────────────────────────────
-- 5. Helpers de RLS -- tres, uno por eje, y los tres con el idioma de la casa:
--    SQL STABLE SECURITY DEFINER SET search_path TO 'public'.
--
--    POR QUE ESOS DOS ATRIBUTOS ROMPEN LA RECURSION DE POLICY (42P17), que es
--    el modo de fallo especifico de este esquema y no se ve leyendo el SQL:
--    un LANGUAGE sql STABLE escalar es justo la forma que el planner INLINEA;
--    si lo hiciera, el chat_conversation_members del cuerpo se fusionaria en
--    el arbol de la query llamante y sus policies se expandirian en el mismo
--    paso de reescritura -> 42P17 real. Dos atributos INDEPENDIENTES bloquean
--    el inlining: prosecdef (SECURITY DEFINER) y un proconfig no nulo (que lo
--    crea el SET search_path). Quitar CUALQUIERA de los dos re-arma la
--    recursion en silencio -- por eso el idioma del repo los lleva siempre
--    juntos. Encima el cuerpo corre como postgres, dueño de la tabla y por lo
--    tanto exento de RLS, y por eso ademas la lectura es COMPLETA (ve las
--    filas de los demas miembros, no solo la propia).
--
--    COROLARIO: NUNCA poner FORCE ROW LEVEL SECURITY en estas cuatro tablas.
--    Quita la exencion del dueño y la recursion vuelve, pero no como un 42P17
--    limpio sino como 54001 stack depth limit exceeded.
-- ───────────────────────────────────────────────────────────────────────────
CREATE OR REPLACE FUNCTION public.is_chat_member(p_conversation_id uuid) RETURNS boolean
    LANGUAGE sql STABLE SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
  select exists (
    select 1 from public.chat_conversation_members
    where conversation_id = p_conversation_id and member_id = auth.uid()
  );
$$;

ALTER FUNCTION public.is_chat_member(uuid) OWNER TO postgres;

COMMENT ON FUNCTION public.is_chat_member(uuid) IS
  '¿El usuario actual es miembro de esta conversacion? Es el eje de toda la
  RLS del chat. DEFINER porque se lo llama desde la policy de SELECT de
  chat_conversation_members, o sea de la propia tabla que lee: escrito como un
  EXISTS inline ahi seria 42P17 (recursion infinita de policy), exactamente el
  mismo motivo por el que is_lead_owner existe y "lead_advisors: leer" no
  consulta lead_advisors a mano. Ver la cabecera de la seccion 5.';

CREATE OR REPLACE FUNCTION public.is_chat_conversation_creator(p_conversation_id uuid) RETURNS boolean
    LANGUAGE sql STABLE SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
  select exists (
    select 1 from public.chat_conversations
    where id = p_conversation_id and created_by = auth.uid()
  );
$$;

ALTER FUNCTION public.is_chat_conversation_creator(uuid) OWNER TO postgres;

COMMENT ON FUNCTION public.is_chat_conversation_creator(uuid) IS
  'Calco de is_event_creator, y NO es cosmetico: sin el, sembrar la PRIMERA
  fila de membresia es imposible. is_chat_member es falso en ese instante
  (todavia no hay filas), y el fallback escrito como EXISTS inline contra
  chat_conversations TAMPOCO funciona, porque la RLS SI se aplica a las
  subconsultas que viven dentro de la expresion de una policy: ese EXISTS
  pasaria por "chat_conversations: leer", que llama a is_chat_member, tambien
  falso. Deadlock. Es la misma razon por la que "event_recipients: insertar"
  llama a is_event_creator en vez de consultar events a mano.';

CREATE OR REPLACE FUNCTION public.can_access_task(p_task_id uuid) RETURNS boolean
    LANGUAGE sql STABLE SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
  select exists (
    select 1
    from public.chat_messages m
    join public.chat_conversation_members cm
      on cm.conversation_id = m.conversation_id
     and cm.member_id = auth.uid()
    where m.task_id = p_task_id
      and m.deleted_at is null
  );
$$;

ALTER FUNCTION public.can_access_task(uuid) OWNER TO postgres;

COMMENT ON FUNCTION public.can_access_task(uuid) IS
  '¿El usuario actual alcanza esta tarea por el chat? tasks no tiene
  conversation_id propio -- su alcance es "puedo ver el mensaje que la lleva",
  y eso cruza dos tablas con RLS propia, asi que va DEFINER (mismo criterio y
  mismo nombre que can_access_lead / can_access_vehicle_logistics). Lo usan la
  policy de SELECT y la de UPDATE de tasks, con el MISMO alcance en las dos: si
  la de UPDATE fuera mas angosta, cualquier miembro del grupo veria el boton
  "Marcar hecho" de la ficha y se comeria un error crudo de Postgres al
  tocarlo. Ampliar el UPDATE es seguro porque los GRANT de columna dejan
  created_by y deleted_at fuera de lo escribible.';


-- ───────────────────────────────────────────────────────────────────────────
-- 6. RLS
-- ───────────────────────────────────────────────────────────────────────────
ALTER TABLE public.tasks ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.chat_conversations ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.chat_conversation_members ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.chat_messages ENABLE ROW LEVEL SECURITY;


-- ── chat_conversations ─────────────────────────────────────────────────────
-- created_by en el SELECT no es un extra, es OBLIGATORIO: Postgres aplica las
-- policies de SELECT como WITH CHECK cuando el INSERT lleva RETURNING, que es
-- exactamente lo que emite .insert(...).select().single() -- la unica forma de
-- conocer el id nuevo. Con solo is_chat_member(id), crear una conversacion
-- falla con 42501 SIEMPRE (en ese instante no hay ni una fila de membresia).
-- Y de paso: una conversacion sin miembros seria invisible para todos, para
-- siempre, incluido su creador.
CREATE POLICY "chat_conversations: leer" ON public.chat_conversations
  FOR SELECT TO authenticated
  USING (created_by = auth.uid() OR public.is_chat_member(id));

CREATE POLICY "chat_conversations: insertar" ON public.chat_conversations
  FOR INSERT TO authenticated
  WITH CHECK (
    created_by = auth.uid()
    AND NOT COALESCE(
      (SELECT p.is_blocked FROM public.profiles p WHERE p.id = auth.uid()),
      false
    )
  );

-- Sin rama admin/owner en UPDATE/DELETE, y no es un olvido: seria codigo
-- muerto. Postgres combina con AND la policy de SELECT en un UPDATE/DELETE, y
-- la de SELECT es por membresia -- un admin que no es miembro nunca llegaria a
-- dispararla. La regla del prototipo ("el grupo del equipo lo administra dueño
-- o admin") se cumple sembrando a admin/owner COMO MIEMBROS de ese grupo.
CREATE POLICY "chat_conversations: editar" ON public.chat_conversations
  FOR UPDATE TO authenticated
  USING (created_by = auth.uid())
  WITH CHECK (
    created_by = auth.uid()
    AND NOT COALESCE(
      (SELECT p.is_blocked FROM public.profiles p WHERE p.id = auth.uid()),
      false
    )
  );

CREATE POLICY "chat_conversations: eliminar" ON public.chat_conversations
  FOR DELETE TO authenticated
  USING (
    created_by = auth.uid()
    AND NOT COALESCE(
      (SELECT p.is_blocked FROM public.profiles p WHERE p.id = auth.uid()),
      false
    )
  );


-- ── chat_conversation_members ──────────────────────────────────────────────
-- La fila propia se resuelve DIRECTO con member_id = auth.uid() y el resto via
-- el helper -- nunca con un EXISTS contra si misma, que seria 42P17. Es el
-- idioma de "lead_advisors: leer" al pie de la letra.
-- is_chat_conversation_creator esta acá por el mismo motivo que created_by en
-- chat_conversations: insertando en lote [yo, otro1, otro2] con RETURNING,
-- is_chat_member no ve las filas de la propia sentencia (snapshot), asi que
-- otro1 y otro2 fallarian.
CREATE POLICY "chat_conversation_members: leer" ON public.chat_conversation_members
  FOR SELECT TO authenticated
  USING (
    member_id = auth.uid()
    OR public.is_chat_member(conversation_id)
    OR public.is_chat_conversation_creator(conversation_id)
  );

-- Solo el creador de la conversacion siembra membresia. NO alcanza con
-- is_chat_member(conversation_id): las lecturas de mensajes son retroactivas,
-- asi que un miembro cualquiera de un directo de 2 podria insertar un tercero
-- y regalarle todo el historial. Limitacion conocida de esta v1: agregar
-- miembros a un grupo que no creaste no se puede -- el punto de extension es
-- una RPC create_chat_conversation(kind, name, member_ids[]).
CREATE POLICY "chat_conversation_members: insertar" ON public.chat_conversation_members
  FOR INSERT TO authenticated
  WITH CHECK (
    public.is_chat_conversation_creator(conversation_id)
    AND NOT COALESCE(
      (SELECT p.is_blocked FROM public.profiles p WHERE p.id = auth.uid()),
      false
    )
  );

CREATE POLICY "chat_conversation_members: editar" ON public.chat_conversation_members
  FOR UPDATE TO authenticated
  USING (member_id = auth.uid())
  WITH CHECK (
    member_id = auth.uid()
    AND NOT COALESCE(
      (SELECT p.is_blocked FROM public.profiles p WHERE p.id = auth.uid()),
      false
    )
  );

CREATE POLICY "chat_conversation_members: eliminar" ON public.chat_conversation_members
  FOR DELETE TO authenticated
  USING (
    (member_id = auth.uid() OR public.is_chat_conversation_creator(conversation_id))
    AND NOT COALESCE(
      (SELECT p.is_blocked FROM public.profiles p WHERE p.id = auth.uid()),
      false
    )
  );


-- ── chat_messages ──────────────────────────────────────────────────────────
-- Sin rama admin/owner en el SELECT, a proposito: un directo es privado, y un
-- admin que no es miembro no lo lee. De esa decision se desprende la de tasks.
CREATE POLICY "chat_messages: leer" ON public.chat_messages
  FOR SELECT TO authenticated
  USING (deleted_at IS NULL AND public.is_chat_member(conversation_id));

CREATE POLICY "chat_messages: insertar" ON public.chat_messages
  FOR INSERT TO authenticated
  WITH CHECK (
    sender_id = auth.uid()
    AND public.is_chat_member(conversation_id)
    AND NOT COALESCE(
      (SELECT p.is_blocked FROM public.profiles p WHERE p.id = auth.uid()),
      false
    )
  );

CREATE POLICY "chat_messages: editar" ON public.chat_messages
  FOR UPDATE TO authenticated
  USING (deleted_at IS NULL AND sender_id = auth.uid())
  WITH CHECK (
    sender_id = auth.uid()
    AND NOT COALESCE(
      (SELECT p.is_blocked FROM public.profiles p WHERE p.id = auth.uid()),
      false
    )
  );

CREATE POLICY "chat_messages: eliminar" ON public.chat_messages
  FOR DELETE TO authenticated
  USING (
    sender_id = auth.uid()
    AND NOT COALESCE(
      (SELECT p.is_blocked FROM public.profiles p WHERE p.id = auth.uid()),
      false
    )
  );


-- ── tasks ──────────────────────────────────────────────────────────────────
-- SIN rama admin/owner, y es una decision, no un olvido. "chat_messages: leer"
-- tampoco la tiene (los directos son privados), y el prototipo precarga el
-- titulo de la tarea con el TEXTO del mensaje (aTarea, linea 605): una rama
-- admin acá filtraria el cuerpo de un mensaje directo a todo admin con un
-- select title from tasks. Dos policies defendibles por separado que componen
-- una fuga. La tarea queda tan privada como el chat del que salio.
CREATE POLICY "tasks: leer" ON public.tasks
  FOR SELECT TO authenticated
  USING (
    deleted_at IS NULL
    AND (
      assignee_id = auth.uid()
      OR created_by = auth.uid()
      OR public.can_access_task(id)
    )
  );

CREATE POLICY "tasks: insertar" ON public.tasks
  FOR INSERT TO authenticated
  WITH CHECK (
    created_by = auth.uid()
    AND NOT COALESCE(
      (SELECT p.is_blocked FROM public.profiles p WHERE p.id = auth.uid()),
      false
    )
  );

-- Mismo alcance que el SELECT: si no, cualquier miembro del grupo ve el CTA
-- "Marcar hecho" de la ficha y recibe un 42501 al tocarlo.
CREATE POLICY "tasks: editar" ON public.tasks
  FOR UPDATE TO authenticated
  USING (
    deleted_at IS NULL
    AND (
      assignee_id = auth.uid()
      OR created_by = auth.uid()
      OR public.can_access_task(id)
    )
  )
  WITH CHECK (
    (
      assignee_id = auth.uid()
      OR created_by = auth.uid()
      OR public.can_access_task(id)
    )
    AND NOT COALESCE(
      (SELECT p.is_blocked FROM public.profiles p WHERE p.id = auth.uid()),
      false
    )
  );

CREATE POLICY "tasks: eliminar" ON public.tasks
  FOR DELETE TO authenticated
  USING (
    created_by = auth.uid()
    AND NOT COALESCE(
      (SELECT p.is_blocked FROM public.profiles p WHERE p.id = auth.uid()),
      false
    )
  );


-- ───────────────────────────────────────────────────────────────────────────
-- 7. Indices -- ninguno surge implicitamente.
-- ───────────────────────────────────────────────────────────────────────────
CREATE INDEX idx_chat_conversations_created_by ON public.chat_conversations USING btree (created_by);
CREATE UNIQUE INDEX idx_chat_conversations_everyone ON public.chat_conversations USING btree (is_everyone) WHERE is_everyone;

-- El UNIQUE (conversation_id, member_id) ya sirve a is_chat_member; para el
-- sidebar ("mis conversaciones") tiene la columna lider equivocada.
CREATE INDEX idx_chat_conversation_members_member ON public.chat_conversation_members USING btree (member_id);

-- La consulta que el chat corre constantemente, y de paso el filtro de la RLS.
CREATE INDEX idx_chat_messages_conversation ON public.chat_messages USING btree (conversation_id, created_at DESC) WHERE deleted_at IS NULL;

-- Una tarea tiene A LO SUMO una ficha de origen. Los NULL quedan permitidos por
-- partida doble: el predicado los excluye del indice, y encima un indice unico
-- es NULLS DISTINCT por defecto. El deleted_at en el predicado evita quemar el
-- task_id para siempre al borrar (suave) la ficha.
-- event_id NO lleva unico: events preexiste al chat y postear un evento ya
-- existente en un segundo chat es plausible; no cuesta nada dejarlo abierto.
CREATE UNIQUE INDEX idx_chat_messages_task ON public.chat_messages USING btree (task_id) WHERE task_id IS NOT NULL AND deleted_at IS NULL;
CREATE INDEX idx_chat_messages_event ON public.chat_messages USING btree (event_id) WHERE event_id IS NOT NULL;

CREATE INDEX idx_tasks_assignee ON public.tasks USING btree (assignee_id) WHERE deleted_at IS NULL;
CREATE INDEX idx_tasks_created_by ON public.tasks USING btree (created_by) WHERE deleted_at IS NULL;
CREATE INDEX idx_tasks_due ON public.tasks USING btree (due_at) WHERE deleted_at IS NULL;


-- ───────────────────────────────────────────────────────────────────────────
-- 8. Triggers de updated_at -- las tres tablas que lo tienen.
-- ───────────────────────────────────────────────────────────────────────────
CREATE OR REPLACE TRIGGER trg_tasks_upd
  BEFORE UPDATE ON public.tasks
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

CREATE OR REPLACE TRIGGER trg_chat_conversations_upd
  BEFORE UPDATE ON public.chat_conversations
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

CREATE OR REPLACE TRIGGER trg_chat_messages_upd
  BEFORE UPDATE ON public.chat_messages
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();


-- ───────────────────────────────────────────────────────────────────────────
-- 9. Borrado suave via RPC -- NO es scope creep, es la trampa que este repo ya
--    documento tres veces (docs/PLAN.md, y las migraciones 20260828070000 y
--    20260902040000).
--
--    Postgres combina con AND la policy de SELECT contra la fila NUEVA de un
--    UPDATE, incluso si la de UPDATE trae su propio WITH CHECK. Con
--    deleted_at IS NULL en el SELECT, un .update({ deleted_at }) desde
--    authenticated falla SIEMPRE con 42501. Ya rompio "Eliminar" en
--    vehicle_documents, vehicle_expenses y events. Enviar la columna con su
--    unico camino de escritura roto seria repetir el error a sabiendas.
--
--    Alternativa descartada: sacar deleted_at IS NULL del SELECT. Evita las
--    RPC, pero deja que un cliente crudo lea lo borrado y diverge de
--    events/follow_ups/vehicles.
-- ───────────────────────────────────────────────────────────────────────────
CREATE OR REPLACE FUNCTION public.delete_chat_message(p_message_id uuid) RETURNS void
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
begin
  perform public.assert_authenticated();
  perform public.assert_not_blocked();

  if not exists (
    select 1 from public.chat_messages m
     where m.id = p_message_id
       and m.deleted_at is null
       and (m.sender_id = auth.uid() or public.get_my_role() = any (array['admin','owner']::public.user_role[]))
  ) then
    raise exception 'Mensaje no encontrado o sin permiso para eliminarlo';
  end if;

  update public.chat_messages
     set deleted_at = now()
   where id = p_message_id and deleted_at is null;
end;
$$;

ALTER FUNCTION public.delete_chat_message(uuid) OWNER TO postgres;

COMMENT ON FUNCTION public.delete_chat_message(uuid) IS
  'Borrado suave de un mensaje. DEFINER porque "chat_messages: leer" exige
  deleted_at IS NULL y Postgres la aplica tambien a la fila nueva de un UPDATE
  authenticated: setear deleted_at siempre viola RLS. Mismo patron que
  delete_event / delete_vehicle_document. Repite el chequeo de
  "chat_messages: editar" (autor) y le suma admin/owner para moderacion -- que
  en la policy seria codigo muerto, porque el SELECT es por membresia.';

CREATE OR REPLACE FUNCTION public.delete_task(p_task_id uuid) RETURNS void
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
begin
  perform public.assert_authenticated();
  perform public.assert_not_blocked();

  if not exists (
    select 1 from public.tasks t
     where t.id = p_task_id
       and t.deleted_at is null
       and (t.created_by = auth.uid() or public.get_my_role() = any (array['admin','owner']::public.user_role[]))
  ) then
    raise exception 'Tarea no encontrada o sin permiso para eliminarla';
  end if;

  -- La ficha se va con la tarea: es el mismo invariante que ya expresa el
  -- indice unico parcial de chat_messages.task_id (una ficha, una tarea, la
  -- misma vida). Si no, quedaria una tarjeta en la conversacion apuntando a
  -- una tarea que ninguna lectura devuelve.
  update public.chat_messages
     set deleted_at = now()
   where task_id = p_task_id and deleted_at is null;

  update public.tasks
     set deleted_at = now()
   where id = p_task_id and deleted_at is null;
end;
$$;

ALTER FUNCTION public.delete_task(uuid) OWNER TO postgres;

COMMENT ON FUNCTION public.delete_task(uuid) IS
  'Borrado suave de una tarea Y de su ficha en el chat, en una transaccion.
  DEFINER por la misma trampa que delete_chat_message: "tasks: leer" exige
  deleted_at IS NULL. Repite el chequeo de "tasks: eliminar" (creador) mas
  admin/owner. No hace hard delete, asi que el RESTRICT de
  chat_messages.task_id nunca se dispara por este camino.';

GRANT ALL ON FUNCTION public.delete_chat_message(uuid) TO authenticated;
GRANT ALL ON FUNCTION public.delete_chat_message(uuid) TO service_role;
GRANT ALL ON FUNCTION public.delete_task(uuid) TO authenticated;
GRANT ALL ON FUNCTION public.delete_task(uuid) TO service_role;


-- ───────────────────────────────────────────────────────────────────────────
-- 10. GRANT por columna -- cierra una escalada de privilegios REAL, no teorica.
--
--     La RLS no puede restringir columnas, y el ALTER DEFAULT PRIVILEGES del
--     schema (GRANT ALL ON TABLES TO authenticated) reparte UPDATE sobre todas
--     las columnas apenas la tabla existe. La policy de UPDATE de members fija
--     member_id pero NO conversation_id, asi que sin esto:
--
--       update chat_conversation_members
--          set conversation_id = '<cualquier conversacion>'
--        where member_id = auth.uid();
--
--     pasa el USING (es su fila), pasa el WITH CHECK (member_id no cambio), y
--     la rama member_id = auth.uid() del SELECT tampoco lo frena -> el usuario
--     se auto-inscribe en cualquier conversacion, con lectura retroactiva
--     completa del historial y permiso para postear. Mismo tipo de agujero,
--     menor alcance, en las otras dos.
--
--     El REVOKE va primero y es obligatorio: el default privilege ya concedio.
--     updated_at no necesita GRANT -- lo escribe el trigger, y los privilegios
--     de columna se chequean contra las columnas NOMBRADAS en el UPDATE.
-- ───────────────────────────────────────────────────────────────────────────
REVOKE UPDATE ON TABLE public.chat_conversation_members FROM authenticated;
GRANT  UPDATE (last_read_at) ON TABLE public.chat_conversation_members TO authenticated;

REVOKE UPDATE ON TABLE public.chat_messages FROM authenticated;
GRANT  UPDATE (body) ON TABLE public.chat_messages TO authenticated;

REVOKE UPDATE ON TABLE public.tasks FROM authenticated;
GRANT  UPDATE (title, description, due_at, assignee_id, status) ON TABLE public.tasks TO authenticated;

REVOKE UPDATE ON TABLE public.chat_conversations FROM authenticated;
GRANT  UPDATE (name, is_everyone) ON TABLE public.chat_conversations TO authenticated;


-- ───────────────────────────────────────────────────────────────────────────
-- 11. Realtime. La publicacion tenia hasta hoy dos tablas (notifications y
--     quote_comments). Realtime evalua la policy de SELECT por suscriptor y
--     por cambio, asi que is_chat_member corre una vez por mensaje por
--     suscriptor -- el UNIQUE (conversation_id, member_id) es lo que lo hace
--     barato. El borrado suave llega como UPDATE con la fila nueva completa,
--     asi que la RLS se evalua bien; un hard delete no podria (REPLICA
--     IDENTITY default solo manda la PK y Supabase lo descarta).
-- ───────────────────────────────────────────────────────────────────────────
ALTER PUBLICATION supabase_realtime ADD TABLE ONLY public.chat_messages;
ALTER PUBLICATION supabase_realtime ADD TABLE ONLY public.chat_conversation_members;
