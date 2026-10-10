-- Un solo WhatsApp por persona: `public_whatsapp` es la fuente de verdad y `social_wa` queda igual.
--
-- El problema. `profiles` tenía dos números que nadie mantenía en sintonía: `social_wa` (lo carga la persona
-- en /perfil, «Redes y contacto») y `public_whatsapp` (lo carga un admin en /configuracion/equipo, y es el que
-- exige el sitio y el requisito «Falta el WhatsApp público» para prender «Perfil público»). Un asesor que ya
-- había cargado su WhatsApp en /perfil seguía figurando sin WhatsApp público.
--
-- Qué hace la app desde este cambio (no esta migración): `updateSocial` y `updatePublicProfile` escriben el
-- mismo valor normalizado en las dos columnas. Qué hace esta migración: llevar a `public_whatsapp` lo que ya
-- está cargado en `social_wa`, una vez.
--
-- Qué toca, y qué no.
--   * Sólo filas con `public_whatsapp IS NULL` y un `social_wa` que, ya normalizado, pasa
--     `profiles_public_whatsapp_chk` (`^\+?[0-9]{8,15}$`). Es idempotente: una segunda corrida no encuentra nada.
--   * No toca `social_wa`: si traía espacios o guiones queda como estaba hasta el próximo guardado desde
--     /perfil (que ya muestra `public_whatsapp` primero).
--   * No toca las filas donde los dos números tienen valor y son distintos: no hay forma de saber cuál es el
--     vigente. Se resuelven a mano, con la lista de abajo.
--   * No toca las filas cuyo `social_wa` no es un número (una URL, un texto, menos de 8 dígitos).
--
-- La normalización es la de `normalizePublicWhatsapp` (src/features/configuracion/lib/public-profile.ts):
-- espacios (incluidos el no separable y los unicode), guiones de cualquier tipo (U+2010–U+2015) y paréntesis.
-- Lo demás no se «arregla».
--
-- Antes de correrla en producción conviene mirar (sólo lectura):
--
--   -- las que se van a copiar
--   SELECT id, email, role, is_public_profile, social_wa FROM public.profiles
--    WHERE public_whatsapp IS NULL AND social_wa IS NOT NULL
--      AND regexp_replace(social_wa, '[\s   -     　﻿‐-―()-]', '', 'g') ~ '^\+?[0-9]{8,15}$';
--
--   -- los dos números cargados y distintos (la migración NO los toca)
--   SELECT id, email, public_whatsapp, social_wa FROM public.profiles
--    WHERE public_whatsapp IS NOT NULL AND social_wa IS NOT NULL
--      AND regexp_replace(social_wa, '[\s   -     　﻿‐-―()-]', '', 'g') <> public_whatsapp;
--
-- Ojo con un caso: un asesor con `is_public_profile = true` y sin `public_whatsapp` ya aparece en
-- `web.asesores` pero no entra a la rueda de turnos del sitio (que exige el número). Si tenía `social_wa`, con
-- esta migración pasa a tener `public_whatsapp` y el sitio empieza a contactarlo por ese número. La primera
-- consulta de arriba lo muestra con `is_public_profile`.
--
-- Efectos de la escritura: `set_updated_at` actualiza `updated_at`, y `trg_profiles_revalidate` (sentencia,
-- 20261009120000) avisa al sitio para que refresque /asesores; sin los secretos del vault no hace nada.

BEGIN;

UPDATE public.profiles
   SET public_whatsapp = regexp_replace(
         social_wa,
         '[\s   -     　﻿‐-―()-]',
         '',
         'g'
       )
 WHERE public_whatsapp IS NULL
   AND social_wa IS NOT NULL
   AND regexp_replace(
         social_wa,
         '[\s   -     　﻿‐-―()-]',
         '',
         'g'
       ) ~ '^\+?[0-9]{8,15}$';

COMMIT;
