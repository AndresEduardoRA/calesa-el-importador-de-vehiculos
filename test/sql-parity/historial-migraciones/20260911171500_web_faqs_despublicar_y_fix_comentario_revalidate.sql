-- =============================================================================
-- 20260911171500 — Ninguna FAQ queda publicada hasta que el dueño la revise
-- + corrección de un COMMENT desactualizado en notify_web_content_revalidate
-- -----------------------------------------------------------------------------
-- BLOQUE 1 — `web_faqs` despublicada por default y de una
--
-- Las diez filas de `public.web_faqs` las sembró una migración
-- (`20260907130000_restore_seed_data_lost_in_squash.sql`; antes,
-- `20260901030000`), y como `is_published` tenía `DEFAULT true`, quedaron
-- publicadas sin que nadie las revisara. Varias afirman cosas que
-- `elimportador-web/docs/LEGALES-BRIEF.md` todavía tiene como huecos
-- abiertos (`[bloqueante]`) o que el propio sitio ya no promete:
--
--   · Portal del cliente (filas 1, 7 y 8) — "En el portal del cliente usted
--     ve en qué fase está el suyo" / "Su asesor le entrega un acceso al
--     portal del cliente" / "Cada pago... queda registrado y visible en su
--     portal". El portal es fase 4, sin construir (§3.4 y P-15 de
--     LEGALES-BRIEF.md: ni la ruta ni el RPC existen), y la home ya retiró
--     esa promesa de su copy — ver
--     `elimportador-web/src/secciones/home/como-funciona.tsx:24` en
--     LEGALES-BRIEF.md §3.3, marcado "todavía no existe (fase 4)".
--   · Garantía de fábrica en vehículos de China (fila 6) — P-11 de
--     LEGALES-BRIEF.md sigue sin decidir si la empresa ofrece garantía
--     alguna; el dueño la dejó abierta a propósito, y mientras tanto
--     "no se escribe la palabra garantía en ninguna de las cinco páginas".
--     La FAQ sí la escribe.
--   · "La garantía de participación no se pierde" (fila 9) — P-04 (si no se
--     gana la subasta, ¿se devuelve el 100 % de lo entregado?) sigue sin
--     responder; la FAQ ya asume una política de devolución que nadie
--     confirmó.
--   · "Entre 8 y 12 semanas" (fila 1) — P-01 (bloqueante) pregunta desde
--     qué hito exacto se cuenta el plazo y hasta cuál; hoy el plazo
--     publicado en la home es otro ("45 a 70 días", LEGALES-BRIEF.md §3.3),
--     así que la FAQ ni siquiera coincide con el resto del sitio.
--   · "Cotización cerrada con todo incluido" (fila 2) — P-08/P-09
--     (bloqueantes: qué incluye exactamente "Puesto en Bolivia" y qué queda
--     afuera) y P-10 (si el rango puede subir después) siguen sin lista
--     cerrada. "Cerrada" es precisamente la palabra que el brief todavía no
--     puede respaldar.
--
-- Ver `docs/DECISIONES.md` (2026-09-11, "web_faqs despublicada hasta
-- revisión") para el detalle completo, con cita de cada fila.
--
-- QUÉ HACE ESTA MIGRACIÓN Y QUÉ NO: despublica sin editar ni borrar ningún
-- texto — nadie decidió todavía qué corregir en cada respuesta, y eso sigue
-- siendo tarea aparte, sin pantalla en el CRM hoy (se carga por SQL). Toda
-- fila EXISTENTE pasa a `false`, no solo las diez del seed: no se sabe si
-- producción tiene otras, y despublicar es reversible — publicar de más no
-- lo es tanto. El `DEFAULT` también pasa a `false`, igual que ya tiene
-- `web_articles`: una fila nueva no debería salir a internet antes de que
-- alguien la revise, mismo criterio que `is_client_visible` en el portal y
-- `is_public_listing` en vehículos.
-- -----------------------------------------------------------------------------

SET search_path = '';

ALTER TABLE "public"."web_faqs" ALTER COLUMN "is_published" SET DEFAULT false;

UPDATE "public"."web_faqs" SET "is_published" = false WHERE "is_published";

-- -----------------------------------------------------------------------------
-- BLOQUE 2 — El `COMMENT` de `notify_web_content_revalidate` decía que la
-- función arma la URL concatenando `<vault.web_revalidate_url>/api/revalidar`,
-- pero el código (`20260911163000_web_revalidate_webhook.sql`) usa
-- `v_url` tal cual sale de `vault`, sin agregarle ningún sufijo — y
-- `docs/web-publica.md` (paso 6) ya le pide a quien cargue el secreto que
-- lo guarde con el path completo. El comentario quedaba describiendo un
-- comportamiento que el código nunca tuvo.
-- -----------------------------------------------------------------------------

COMMENT ON FUNCTION "public"."notify_web_content_revalidate"() IS 'Trigger por sentencia (AFTER INSERT/UPDATE/DELETE) en web_settings, web_faqs y web_articles: hace POST a la URL guardada tal cual en vault (secreto web_revalidate_url — debe incluir ya el path completo, ej. https://sitio/api/revalidar; la función no le agrega ningún sufijo), con header x-secreto = vault.web_revalidate_secret y las etiquetas de esa tabla, para que elimportadordevehiculos.com invalide su caché. Sin los dos secretos en vault, no hace nada. Nunca aborta la escritura que lo disparó (EXCEPTION WHEN OTHERS). Ver docs/web-publica.md.';
