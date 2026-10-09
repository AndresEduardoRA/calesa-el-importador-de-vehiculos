-- =============================================================================
-- 08_web_publica.sql — Puesta en marcha de la superficie pública (esquema `web`)
--
-- Qué siembra: lo que el paso 0 de ../elimportador-web/docs/PENDIENTES-CRM.md
-- pide hacer a mano una vez por base. Acá vive como seed para que sobreviva a
-- cada `supabase db reset`; en producción NO corre ningún seed y hay que
-- hacerlo a mano con los datos reales.
--
-- Depende de: 01_base.sql (profiles, web_settings, vehicle_states),
--             03_inventario.sql (vehicles), 04_crm.sql (leads).
-- No trunca nada. Todo es UPDATE/INSERT sobre filas que ya existen.
--
-- Qué NO está acá y por qué:
--   · vehicle_states.is_public_listing — ya lo pone 01_base.sql (En subasta,
--     En patio). Ponerlo dos veces sería una segunda fuente de verdad.
--   · web_advisor_queue — la fila de cada asesor la crea el trigger
--     trg_profiles_web_queue al insertarse el perfil. Ya están las 9.
--   · catalog_vehicles.is_public / public_price_usd — los pone 03_inventario.sql.
-- =============================================================================

BEGIN;

-- -----------------------------------------------------------------------------
-- 1. ASESORES PUBLICADOS
--
-- web.asesores exige is_public_profile AND is_active AND NOT is_blocked AND
-- handle IS NOT NULL AND role = 'advisor'. De los 9 perfiles solo 4 califican
-- (Pedro está bloqueado, Valeria inactiva, y owner/admin no son asesores).
-- Se publican los 4: tres con WhatsApp (sofia-ramos, ricardo-suarez,
-- diego-vargas) y Miguel Torrez SIN WhatsApp (public_whatsapp NULL). Es el
-- fixture «asesor publicado sin WhatsApp» que pide
-- ../elimportador-web/docs/PENDIENTES-CRM.md.
--
-- El caso «existe en el CRM pero no sale en la web» lo siguen cubriendo
-- pedro-bloqueo (bloqueado), valeria-ortiz (inactiva), owner y admin (no son
-- asesores): ninguno de ellos tiene is_public_profile que cambie eso.
--
-- public_whatsapp NO es decorativo: web.solicitar_asesor lo exige
-- (`and p.public_whatsapp is not null`) para meter a alguien en la rueda. Un
-- asesor publicado sin número aparece en /asesores y nunca recibe un turno
-- (por eso miguel-torrez queda fuera de la rueda a propósito).
--
-- Formato del número: el CHECK profiles_public_whatsapp_chk es
-- '^\+?[0-9]{8,15}$' — sin espacios ni guiones. Distinto de profiles.phone,
-- que en el seed va como '+591 70012345' y NO pasaría este CHECK.
-- -----------------------------------------------------------------------------
UPDATE public.profiles p
   SET is_public_profile = true,
       public_title      = v.cargo,
       public_whatsapp   = v.whatsapp,
       public_specialties = v.especialidades,
       public_started_at  = v.desde,
       public_sort_order  = v.orden
  FROM (VALUES
    ('sofia-ramos',    'Asesora de importación',  '+59170034567',
     ARRAY['Subastas EE. UU.', 'Camionetas 4x4'],          DATE '2021-03-01', 10),
    ('ricardo-suarez', 'Asesor de importación',   '+59170045678',
     ARRAY['Vehículos chinos', 'Eléctricos e híbridos'],   DATE '2022-07-15', 20),
    ('diego-vargas',   'Asesor comercial',        '+59170056789',
     ARRAY['Venta en plaza', 'Financiamiento'],            DATE '2023-01-10', 30),
    ('miguel-torrez',  'Asesor especialista en SUVs', NULL,
     ARRAY['SUVs', 'Pickups'],                             DATE '2020-09-01', 40)
  ) AS v(handle, cargo, whatsapp, especialidades, desde, orden)
 WHERE p.handle = v.handle;

-- -----------------------------------------------------------------------------
-- 2. WEB_SETTINGS — lo que falta para las páginas legales
--
-- La fila id = 1 ya la siembra 01_base.sql (whatsapp_fallback, dirección,
-- ciudad, horario). Acá van solo las dos columnas que agrega la migración
-- 20260902030000 más el lema.
--
-- legal_business_name y tax_id son datos DE PRUEBA. El aviso legal, los
-- términos y la política de privacidad de la web los imprimen tal cual: en
-- producción hay que reemplazarlos por la razón social y el NIT reales antes
-- de publicar esas páginas.
-- -----------------------------------------------------------------------------
UPDATE public.web_settings
   SET site_tagline         = 'Importamos el auto que buscás, desde EE. UU. y China',
       legal_business_name  = 'Importadora de Vehículos S.R.L. (DATO DE PRUEBA)',
       tax_id               = '1234567890',
       updated_at           = now()
 WHERE id = 1;

-- -----------------------------------------------------------------------------
-- 3. PRECIOS DE VITRINA — origen USA
--
-- 03_inventario.sql no toca public_price_usd, así que las 70 filas quedan en
-- NULL y las 8 que salen en web.vehiculos_usa se publican sin precio: el
-- catálogo público muestra ocho autos con «Cotizar» y nada más. Eso hace
-- imposible probar del otro lado el ordenamiento y el filtro por precio.
--
-- Los 8 ids son exactamente los que hoy cumplen el WHERE de web.vehiculos_usa
-- (is_public AND deleted_at IS NULL AND estado con is_public_listing):
-- 27-30 en «En subasta» y 61-63 + 70 en «En patio». Si cambia el reparto de
-- estados en 03_inventario.sql, esta lista queda corta y no pasa nada malo —
-- el UPDATE simplemente no encuentra la fila.
--
-- Los montos son números de vitrina, no salen de ninguna fórmula.
-- public_price_note acompaña a los que están en subasta: ahí el precio es una
-- referencia, no un valor cerrado, y la web tiene que poder mostrar esa
-- distinción.
-- -----------------------------------------------------------------------------
UPDATE public.vehicles v
   SET public_price_usd  = d.precio,
       public_price_note = d.nota,
       public_highlight  = d.destacado
  FROM (VALUES
    -- En patio (nacionalizados, precio cerrado)
    ('d0000000-0000-0000-0000-000000000061'::uuid, 28900.00, NULL,                                    true ), -- Chevrolet Silverado
    ('d0000000-0000-0000-0000-000000000062'::uuid, 14500.00, NULL,                                    false), -- Nissan Sentra
    ('d0000000-0000-0000-0000-000000000063'::uuid, 19900.00, NULL,                                    false), -- Toyota Prius
    ('d0000000-0000-0000-0000-000000000070'::uuid, 31500.00, NULL,                                    true ), -- Toyota Hilux
    -- En subasta (referencia: todavía se está importando)
    ('d0000000-0000-0000-0000-000000000027'::uuid, 17800.00, 'Precio estimado, puesto en Santa Cruz', false), -- Kia Sportage
    ('d0000000-0000-0000-0000-000000000028'::uuid, 30200.00, 'Precio estimado, puesto en Santa Cruz', false), -- Toyota Hilux
    ('d0000000-0000-0000-0000-000000000029'::uuid, 24600.00, 'Precio estimado, puesto en Santa Cruz', true ), -- Toyota RAV4
    ('d0000000-0000-0000-0000-000000000030'::uuid, 16400.00, 'Precio estimado, puesto en Santa Cruz', false)  -- Toyota Corolla
  ) AS d(id, precio, nota, destacado)
 WHERE v.id = d.id;

-- -----------------------------------------------------------------------------
-- 4. ACCESOS AL PORTAL DEL CLIENTE (public.lead_portal_access)
--
-- Por qué vive en el seed y no en una migración: esto es dato de PRUEBA (una
-- clave en texto plano), no catálogo. 01_base.sql hace TRUNCATE ...
-- public.leads CASCADE en cada `supabase db reset`, y
-- lead_portal_access.lead_id referencia a leads ON DELETE CASCADE, así que
-- estas siete filas se borran junto con los leads en cada reset — antes se
-- recreaban a mano, lo que hacía imposible dejar corriendo los Playwright de
-- ../elimportador-web/.claude/rules/portal.md sin un paso manual previo. En
-- producción no corre ningún seed: los accesos los otorga el dueño (o un
-- admin, o el asesor del lead) desde el botón de la ficha del lead
-- (`LeadPortalAccessPanel` → `grantLeadPortalAccess` →
-- `grant_lead_portal_access()`), nunca por SQL a mano.
--
-- El hash NO es un literal pegado: se calcula acá mismo con pgcrypto, con el
-- mismo algoritmo que usa grant_lead_portal_access() para generarlo y que
-- web.portal_login() usa para compararlo —
-- extensions.crypt(clave, extensions.gen_salt('bf'))—, no uno parecido.
--
-- Siete filas, una por caso de los tests obligatorios de portal.md (las
-- primeras cuatro) más el quinto y el sexto de la fase 4d, y el séptimo
-- dedicado en exclusiva al test 3 (ver más abajo):
--   · IPV-PRUEB (lead 1, Ford F-150 + Silverado, ver 05_logistica_ops.sql) —
--     expediente CON contenido, must_change_password = false → login directo
--     al expediente lleno.
--   · IPV-2V3MQ (lead 47, sin vehículos vinculados) — expediente VACÍO,
--     must_change_password = false → login directo, portal sin nada que
--     mostrar.
--   · IPV-CAMB2 (lead 10) — must_change_password = true → tras entrar, la
--     única pantalla disponible es la de cambio obligatorio de clave.
--   · IPV-REVK2 (lead 20) — is_enabled = false, revoked_at/revoked_by
--     cargados → mismo resultado (cero filas) que código inexistente o
--     clave incorrecta.
--   · IPV-HDN29 (lead 29, Ximena Terceros — Jeep Grand Cherokee en
--     "Reservado") — habilitado, must_change_password = false, login
--     normal. El caso que prueba no es el login: es que la fase ACTUAL del
--     vehículo (`Reservado`) tiene is_client_visible = false, así que
--     web.portal_snapshot devuelve `fase: null` mientras `linea_tiempo`
--     sigue trayendo los hitos previos que sí fueron visibles (Vehículo
--     confirmado, En viaje, Llegó a puerto, ...). Sin este caso, las cuatro
--     filas de arriba no distinguen "sin fase todavía" (IPV-2V3MQ, cero
--     vehículos) de "con historial pero la fase de hoy no se decidió
--     mostrar" — el quinto escenario que la fase 4d del portal necesita
--     cubierto.
--   · IPV-BLQD2 (lead 15, sin ningún otro rol en el seed) — is_enabled =
--     true, failed_attempts = 5, locked_until muy en el futuro (no +15
--     minutos: tiene que seguir bloqueado aunque pasen días entre resets).
--     web.portal_login() solo mira `is_enabled AND locked_until > now()`
--     para lanzar el 42501 — no vuelve a chequear failed_attempts en esa
--     rama —, y grant_lead_portal_access() no puede dejar una fila así (
--     siempre resetea ambas columnas a 0/NULL). Sin esta fila, el test
--     obligatorio 2 de portal.md (mismo mensaje y mismo tiempo para
--     inexistente, revocado, clave incorrecta Y bloqueado) no puede probar
--     la cuarta rama sin gastar cinco intentos reales contra uno de los
--     otros cinco códigos, lo que los bloquearía a ELLOS por 15 minutos.
--   · IPV-TRABA (lead 34, sin ningún otro rol en el seed) — habilitado,
--     must_change_password = false, failed_attempts = 0, locked_until = NULL.
--     Existe para un solo propósito: el test 3 de
--     ../elimportador-web/.claude/rules/portal.md lo bloquea con cinco
--     intentos fallidos reales y después lo devuelve a su estado. Por eso
--     tiene que estar habilitado y limpio al sembrarse —is_enabled en true,
--     failed_attempts en cero, locked_until en null— y por eso nada más
--     puede usarlo: si otro test entra con él, el bloqueo lo rompe.
--
-- Los siete códigos cumplen lead_portal_access_code_format_chk (alfabeto de
-- 32 símbolos sin I, O, 0 ni 1).
--
-- Idempotente (ON CONFLICT (lead_id) DO UPDATE) y sin asumir que los leads
-- existen: si alguno de los siete no está (o quedó borrado), RAISE NOTICE y
-- sigue con los demás en vez de abortar la transacción del seed.
-- -----------------------------------------------------------------------------
DO $$
DECLARE
  v_row record;
  v_lead_exists boolean;
BEGIN
  FOR v_row IN
    SELECT * FROM (VALUES
      ('c0000000-0000-0000-0000-000000000001'::uuid, 'IPV-PRUEB', 'clave-de-prueba-1234', false, false, 0, NULL::timestamptz),
      ('c0000000-0000-0000-0000-000000000047'::uuid, 'IPV-2V3MQ', 'pppppppp',              false, false, 0, NULL::timestamptz),
      ('c0000000-0000-0000-0000-000000000010'::uuid, 'IPV-CAMB2', 'cambiame1',             true,  false, 0, NULL::timestamptz),
      ('c0000000-0000-0000-0000-000000000020'::uuid, 'IPV-REVK2', 'revocado1',             false, true,  0, NULL::timestamptz),
      ('c0000000-0000-0000-0000-000000000029'::uuid, 'IPV-HDN29', 'faseoculta1',           false, false, 0, NULL::timestamptz),
      -- Bloqueado desde el seed (no por 5 intentos reales): ver la nota de
      -- arriba sobre por qué grant_lead_portal_access() no puede producir
      -- este estado y por qué locked_until va cien años al futuro, no 15
      -- minutos.
      ('c0000000-0000-0000-0000-000000000015'::uuid, 'IPV-BLQD2', 'bloqueada1',            false, false, 5, now() + interval '100 years'),
      ('c0000000-0000-0000-0000-000000000034'::uuid, 'IPV-TRABA', 'trabame1',              false, false, 0, NULL::timestamptz)
    ) AS t(lead_id, access_code, password, must_change_password, revoked, failed_attempts, locked_until)
  LOOP
    SELECT EXISTS (
      SELECT 1 FROM public.leads WHERE id = v_row.lead_id AND deleted_at IS NULL
    ) INTO v_lead_exists;

    IF NOT v_lead_exists THEN
      RAISE NOTICE 'lead_portal_access: lead % no existe (o está borrado) — se omite %',
        v_row.lead_id, v_row.access_code;
      CONTINUE;
    END IF;

    INSERT INTO public.lead_portal_access
      (lead_id, access_code, password_hash, must_change_password,
       is_enabled, granted_by, granted_at, revoked_by, revoked_at,
       failed_attempts, locked_until)
    VALUES (
      v_row.lead_id,
      v_row.access_code,
      extensions.crypt(v_row.password, extensions.gen_salt('bf')),
      v_row.must_change_password,
      NOT v_row.revoked,
      '00000000-0000-0000-0000-000000000001',                          -- owner: quien otorga en producción
      now() - interval '3 days',
      CASE WHEN v_row.revoked THEN '00000000-0000-0000-0000-000000000002'::uuid END, -- admin: quien revoca
      CASE WHEN v_row.revoked THEN now() - interval '1 day' END,
      v_row.failed_attempts,
      v_row.locked_until
    )
    ON CONFLICT (lead_id) DO UPDATE SET
      access_code           = EXCLUDED.access_code,
      password_hash         = EXCLUDED.password_hash,
      must_change_password  = EXCLUDED.must_change_password,
      is_enabled             = EXCLUDED.is_enabled,
      granted_by              = EXCLUDED.granted_by,
      granted_at               = EXCLUDED.granted_at,
      revoked_by               = EXCLUDED.revoked_by,
      revoked_at                = EXCLUDED.revoked_at,
      failed_attempts           = EXCLUDED.failed_attempts,
      locked_until              = EXCLUDED.locked_until,
      updated_at                = now();
  END LOOP;
END $$;

COMMIT;
