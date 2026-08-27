# Próximos pasos

Extraído de lo que el propio código y los README de features ya documentan
como incompleto o diferido — no son propuestas nuevas, son gaps que alguien
ya dejó anotados y nadie cerró todavía. Cada punto tiene su archivo/línea.
Ver [ESTADO.md](ESTADO.md) para la foto completa por feature.

## `logistica` — 4 "pendientes conocidos" de la propia README (líneas 1069–1104)

El rediseño (`docs/logistica-redesign.md`) cerró F0–F13; estos son los
límites que ese cierre aceptó a propósito, no deuda oculta:

- **Índice de `document_type_id` (F11)**: `/logistica/archivos/tipo/[id]` es
  un scan filtrado sobre `vehicle_documents` (no hay índice standalone por
  tipo). Candidato a índice si esa hoja se pone lenta.
- **8 de 12 fases logísticas sin documento esperado (F3/F4)**: solo se
  definió requisito documental para las 4 fases de tipos huérfanos. El resto
  da `0/0` en `computeDocumentProgress` porque nadie definió qué se espera
  ahí, no porque esté al día. Pregunta de negocio abierta desde
  `docs/logistica-redesign.md`, nunca resuelta.
- **Borrado seguro de documento común de embarque/DUI**
  (`src/features/logistica/README.md:1130`): pendiente de **decisión**, no de
  implementación — las tres opciones ya están descritas en la sección
  "Documento común".
- **Bug menor de contraste**: `customs-card.tsx`'s `AFORO_STYLE` pinta texto
  con el hue base del tema en vez del token `-ink` correspondiente — viola la
  regla de `CLAUDE.md` sobre color de texto. `shipment-card.tsx` no tiene este
  problema.

Además, fuera de esa lista: **el reporte consolidado de márgenes entre
vehículos** es "la única fase que queda sin construir" del alcance de
`logistica` (`src/features/logistica/README.md:18`).

## RBAC — Fases 4–7 diferidas (`docs/rbac/README.md`, `src/features/auth/README.md:165-170`)

Fases 0–3 + RPC de otorgamiento están hechas. Diferidas hasta que aparezca
caso de negocio: llevar las claves de permiso de **configuración, vehículos,
cotizaciones y leads** a `getEffectivePermissions()`. Mientras tanto ~20
páginas siguen comparando `role` de la perspectiva directamente, y
`getPerspective()` conserva su clampeo por eso mismo.

## `dashboard` — intentos de duplicado de lead (`src/features/dashboard/README.md:384-402`)

Sección propia "Pendiente" en el README: el inicio de admin no muestra
intentos de registrar un lead duplicado. Falta en la base, no en la UI —
tres piezas concretas, cualquiera destraba el resto:

- Un `notification_type` dedicado (`notify_duplicate_lead_attempt()` hoy usa
  `type = 'general'`, discriminado solo por título literal).
- Una política SELECT para admin/owner sobre `notifications` (hoy solo
  `recipient_id = auth.uid()`).
- Histórico de intentos (`check_lead_phone()` no persiste nada hoy).

## `share` — guardar plantillas en BD (`src/features/share/README.md:204-205`)

El documento del editor ya es JSON serializable. Falta la tabla, una
`action`, y sustituir el flujo actual de Copiar/Pegar JSON del panel Diseño.

## `agenda` — `updateEventRecipients` sin punto de UI (`src/features/agenda/README.md:91-92`)

La action ya existe y funciona; falta el punto de UI que la invoque (p. ej.
editar destinatarios desde `EventCard`).

## `cotizaciones` (office) — copy provisional (`src/features/cotizaciones/office/lib/build-quote-office-export-data.ts:24`)

Bloque `COPY` marcado explícitamente `// ── COPY PROVISIONAL — pendiente de
texto definitivo`: los cinco textos fijos que ve el cliente en la
exportación de una venta de Oficina están centralizados a propósito para que
reemplazarlos sea tocar solo ese bloque.

## Mantenimiento pendiente ya señalado en `CLAUDE.md`

`vehicle_documents` se borra **suave** y a propósito no toca Storage (un
objeto de archivo puede estar referenciado por N filas). Limpiar los
objetos huérfanos que deja ese borrado suave sigue siendo, según el propio
`CLAUDE.md` (sección "Imágenes subidas por el usuario"), una tarea de
mantenimiento pendiente — no tiene todavía el equivalente a
`avatar-gc` que sí existe para avatares.

## `configuracion` — `quote_exchange_mode = 'unified'` pasa la validación y muere en el CHECK

Encontrado auditando `docs/formulas-versionadas.md`, fuera del alcance de ese
trabajo. `EXCHANGE_MODE_VALUES`
(`src/features/configuracion/lib/quote-settings.ts:54-59`) y el chequeo
interno de `update_quote_constants`
(`supabase/migrations/20260824040742_remote_schema.sql:4729-4732`) aceptan
los cuatro valores `official | blue | unified | both`, pero la tabla tiene
`app_settings_exchange_mode_chk CHECK (quote_exchange_mode IN ('official',
'blue', 'both'))` (línea 4841 del mismo archivo) — **sin `unified`**. Guardar
`quote_exchange_mode = 'unified'` pasa la validación de TypeScript y la del
RPC, y muere en el CHECK con un error de Postgres crudo en vez de un mensaje
legible. No se toca acá: o se agrega `unified` al CHECK, o se saca de
`EXCHANGE_MODE_VALUES` y del chequeo del RPC — cualquiera de las dos es una
migración de una línea, pero es una decisión de producto (¿el modo unified
existe de verdad o es vestigial?) antes que una de código.

## Fuera de esta lista

Se buscó `TODO`/`FIXME`/`XXX`/`HACK` como comentario real en todo
`src/features` (`grep -rnE "//\s*(TODO|FIXME|XXX|HACK)"`) y no hay ninguno.
Las apariciones de "pendiente"/"falta" fuera de las citadas arriba son en su
mayoría valores de dominio (estado `'pendiente'` de un enum) o comentarios
explicativos sin relación con trabajo inconcluso — se descartaron por
lectura directa, no se listan acá para no inflar este documento con ruido.
