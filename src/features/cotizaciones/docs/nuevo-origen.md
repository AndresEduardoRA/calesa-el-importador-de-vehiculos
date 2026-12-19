# Agregar un origen de cotización

Lista de lo que hay que tocar ([README](../README.md#puntos-de-extensión)). Empezar por el paso 2: el compilador marca casi todo lo que
está en TypeScript, pero no el SQL, los SELECT ni las fotos. El modelo a copiar es `dealer`.

1. **Base**: ampliar `quotes_import_source_check` y `qfv_import_source_chk` (`DROP` + `ADD`) y decidir la rama de
   `quotes_final_requires_vehicle` (sin rama, nunca es final). Cada `CREATE OR REPLACE` con su `REVOKE … FROM PUBLIC, anon` de firma
   completa, en un solo `BEGIN … COMMIT`. Sumar la migración a los tests que fijan cuáles siguen a cada una (`logistica/lib`,
   `test/sql-parity`) y, si toca `quotes`, a `DELIBERATE_QUOTE_ALTERS` de `china/lib/china-units-bodies.test.ts`.
2. **Tipo**: el valor en `ImportSource` (`@/types/database`) y en `IMPORT_SOURCES` (`src/lib/import-source.ts`), de donde salen
   filtro, pestañas de fórmula y modos.
3. **Lecturas**: columnas en `QUOTE_BASE_COLUMNS` y en `QuoteWithLinks`. El compilador no avisa: llegan `undefined`.
4. **Motor**: subdominio con `default*Inputs` → `compute*` → `*QuoteRow` → actions `save*`/`update*`, que recalculan en el servidor,
   llaman a `checkFormulaVersion` y actualizan con `.select('id').maybeSingle()` (ver `china/actions.ts`).
5. **Fórmula**: claves en `configuracion/lib/quote-formula.ts` (incluido `isVersionedQuoteSetting`), en
   `validate_quote_formula_params` y `quote_formula_save_draft` (SQL), y v1 publicada por migración con su espejo en
   `supabase/seed/01_base.sql` (modelo: `dealer-formula-seed.test.ts`). Una clave versionada **no** lleva columna en `app_settings`.
   En `getPublishedFormulaVersions` conviene que sea opcional: si falta, no tumba a los demás.
6. **Presentación**: sus seis columnas de `app_settings` (modo, mostrar Bs, cuatro visibles) con sus CHECK,
   `update_quote_constants`, `QUOTE_SETTING_TYPES`/`PRESENTATION_KEYS` y
   `quote-exchange-mode-by-source.sql-parity.test.ts`.
7. **Grilla**: bandas en `configuracion/lib/quote-formula-rows.ts`, rama en `formula-grid.tsx`, `publish-confirm-modal.tsx` y
   `lib/formula-preview.ts`, e historial en `configuracion/queries/cotizacion-config.ts`.
8. **Venta**: rama en `assertFinalVehicleLink`, el mismo motivo en `convertToSaleDisabledReason` y en `convert_quote_to_sale` (SQL).
9. **Export**: builder en `lib/export-data.ts` (sin rama cae en USA) y tarjeta: v1 en `quote_card_template_versions` por migración
   (`qctv_import_source_chk`, `validate_quote_card_definition` con su allowlist, `quote_card_template_save_draft`), mismo JSON en el
   seed TS y en `01_base.sql`, catálogo en `lib/card-variables/` y contexto en `lib/card-context/`. Fixtures al golden
   (`pnpm gen:card-template-golden`: sólo puede agregar) y a `layout.test.ts`. Sin tarjeta, fuera de `CardTemplateSource`.
10. **Tasación**: `build*AppraisalData` y su caso en `appraisalForQuote` y `buildAppraisalAmounts`.
11. **Fotos y Compartir**: rama en `lib/build-editor-quote.ts` y embed en `QUOTE_SHARE_SELECT`; para card y drawer,
    `resolveLinkedVehicle`, el embed en `QUOTE_DETAIL_SELECT` y su ruta en `COVER_EMBEDS`, y
    `fetchShareLinkedVehicle`/`toShareLinkedVehicle`. Sin vehículo, el texto sale del `summary`. `/compartir/[id]` no ramifica: un
    origen sin tarjeta necesita guardia ahí.
12. **Prefills**: `build*PrefillParams` y su caso en `prefillParamsForQuote`, `lib/quote-edit-prefill.ts`, y los «Cotizar de nuevo» de
    card, drawer y lead. Llevan montos y constantes **guardados**; probarlo con un test de ida y vuelta
    (`dealer-share-prefill.test.ts`). Si reusa columnas con otro nombre, `quote-field-labels.ts`.
13. **UI y vocabulario**: `SOURCE_OPTIONS` (`quote-config-header.tsx`), `case` en `new-quote-switcher.tsx`, prefill en `/nuevo` y
    `/editar`, y `IMPORT_SOURCE_LABEL`/`IMPORT_SOURCE_BADGE` (`src/lib/import-source.ts`).
