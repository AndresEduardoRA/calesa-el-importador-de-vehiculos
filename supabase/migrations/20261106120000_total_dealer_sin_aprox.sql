-- El total en dólares de la Compra dealer USA dice «TOTAL DÓLARES:», sin «(APROX.)». Sólo texto que ve una persona; ningún
-- identificador ni cálculo cambia. Vale para la tarjeta (esta migración) y para el texto de Compartir (código:
-- dealer/lib/build-quote-dealer-export-data.ts).
--
-- Qué toca, y nada más: quote_card_template_versions de origen `dealer`, en cualquier estado. El reemplazo es de texto sobre la
-- definición, acotado a la frase exacta «TOTAL DÓLARES (APROX.):»; no toca «Tarifas del dealer USA, aprox.» ni «4 meses (aprox.)».
-- Se corrige en la versión publicada, en las archivadas y en el borrador (mismo criterio que 20261104140000_contenedor_en_pies:
-- una cotización guardada resuelve a la versión con la que nació, y una versión vieja se puede clonar y publicar de nuevo).
-- No es una versión nueva: es una corrección de rótulo, no un cambio de diseño, y una v3 dejaría las cotizaciones ya guardadas
-- (que apuntan a la v1 o a la v2) con el «aprox.» que se quiere quitar.
--
-- Una plantilla que un admin ya haya personalizado y que aún lleve esa frase exacta recibe el mismo reemplazo (sólo esa
-- frase); una que ya cambió el rótulo a otra cosa no se toca. Sin efecto en una segunda pasada.
--
-- Sin función, tabla, política ni clave nueva: no hay nada que revocar a anon.
-- Despliegue: sin orden. Código viejo contra la base nueva (o al revés): el total dice «aprox.» en la tarjeta o en el texto hasta
-- que se despliegan los dos.

BEGIN;

UPDATE public.quote_card_template_versions
   SET definition = replace(definition::text, 'TOTAL DÓLARES (APROX.):', 'TOTAL DÓLARES:')::jsonb
 WHERE import_source = 'dealer'
   AND definition::text LIKE '%TOTAL DÓLARES (APROX.):%';

COMMIT;
