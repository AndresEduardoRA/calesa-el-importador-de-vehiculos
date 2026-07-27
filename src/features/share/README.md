# Share

## Propósito

Todo lo necesario para "compartir" una cotización o un vehículo: texto para
WhatsApp/redes (con reescritura por IA), imagen exportable de la cotización,
arte social generado (collage/simple, varios formatos), y copiar/descargar
fotos del vehículo. No tiene página propia — es una feature de soporte
consumida por `cotizaciones` y `vehiculos`.

## Estructura de carpetas

```
share/
├── types.ts                        # ArtType, ArtFormat, SocialArtCardProps, Dims, VProps
├── constants.ts                     # ART_FORMATS, paleta de colores del arte social
├── social.ts                        # Network, CopyMode, BRAND (iconos/colores por red), AI_CHIPS
├── share.ts                         # SHARE_ZONES, buildVehicleText, formatForNetwork, buildShareUrl
├── quote-share.ts                   # ShareableQuote (tipo de entrada que consume ShareModal)
├── quote-export.ts                  # QuoteExportData/QuoteGroup/QuoteLineItem (tipo de export a imagen)
├── lib/
│   └── quote-appraisal.ts           # QuoteAppraisalData y tipos afines (ver Dependencias)
├── hooks/
│   └── useCopyVehicle.ts            # copiar imagen/fotos al portapapeles (html-to-image)
└── components/
    ├── ShareModal.tsx                # ShareModal: punto de entrada, dueño de TODO el estado
    ├── share-modal/                  # tabs/modos de ShareModal, solo presentación
    │   ├── text-tab.tsx              # tab "texto": raw/IA por red, editor, asistente
    │   ├── image-mode-switcher.tsx   # selector cotización/social/fotos
    │   ├── image-quote-tab.tsx       # modo "cotización": exportTemplate + copiar/descargar
    │   ├── image-social-tab.tsx      # modo "social": SocialArtCard + controles + lightbox
    │   └── image-photos-tab.tsx      # modo "fotos": grid + copiar todas
    ├── social-art-card/               # el "lienzo" del arte social (layouts claro/collage/simple)
    ├── social-art-lightbox.tsx        # preview a pantalla completa del arte social
    ├── quote-appraisal-card.tsx       # tarjeta de tasación/desglose (detalle de cotización)
    ├── quote-appraisal-modal.tsx      # QuoteAppraisalButton: botón que abre la tarjeta en modal
    ├── quote-download-button.tsx      # descarga directa de la imagen de cotización (sin modal)
    └── brand-glyph.tsx                # ícono SVG de red social (usado por text-tab)
```

## Flujo de datos

Sin `actions/`/`queries/` propios de servidor: todo corre client-side dentro
de `ShareModal` (`'use client'`) más 3 rutas API delgadas que solo
proxean a un LLM:

- `src/app/api/share/generate/route.ts` — genera el texto por red social a
  partir del texto base (`generateFor` en `ShareModal`).
- `src/app/api/share/rewrite/route.ts` — reescribe el texto actual con una
  instrucción libre (`runAi`).
- `src/app/api/share/image/route.ts` — proxy de imagen (evita problemas de
  CORS al copiar/descargar fotos), usado por `hooks/useCopyVehicle.ts`.

`ShareModal` recibe `quote` (`ShareableQuote`), `exportData`
(`QuoteExportData`) y `exportTemplate` (el componente de tarjeta concreto,
inyectado por quien lo abre — `cotizaciones`/`vehiculos` — porque el diseño
de la tarjeta vive en el dominio que la usa, no aquí). Todo el estado (tab
activo, modo de imagen, texto por red con cache en `cacheRef`, formato de
arte social, fecha de subasta override, etc.) vive en `ShareModal`; los 5
archivos de `components/share-modal/` son de solo presentación — reciben los
valores y los setters/handlers ya resueltos por props, sin estado propio
(mismo patrón usado en `oportunidades/pipeline-config`).

## Componentes/hooks principales

- **`ShareModal.tsx`** — punto de entrada único; dueño de todo el estado y
  los handlers (`generateFor`/`runAi` contra las rutas API, `handleCopySocial`/
  `handleDownloadSocial`/`handleDownloadImage` vía `html-to-image`). El split
  en `share-modal/*` es puramente de presentación — antes de tocar este
  archivo, releerlo completo (1100+ líneas, mucho estado interdependiente).
- **`hooks/useCopyVehicle.ts`** — encapsula la lógica de copiar/descargar
  la imagen de cotización y las fotos sueltas del vehículo al portapapeles.
- **`social-art-card/`** — el componente de render del arte social en sí
  (layouts light/collage/simple); `ShareModal` lo monta 3 veces (preview
  chico, nodo off-screen full-res, lightbox) con las mismas `socialCardProps`.
- **`quote-appraisal-card.tsx`** / **`quote-appraisal-modal.tsx`** — tarjeta
  de desglose/tasación, independiente del flujo de `ShareModal` (se usa en el
  detalle de cotización).

## Dependencias

- Consumida por **`cotizaciones`** (9 archivos: `quote-attachments-section`,
  `quote-quick-drawer`, `client-quote-result-image` de USA y China,
  `build-quote-*-export-data`, `lib/quote-appraisal.ts`) y por
  **`vehiculos`** (`vehicle-list/vehicles-list-client.tsx`) — ambas relaciones
  de solo lectura, no se tocaron.
- **`share/lib/quote-appraisal.ts`** define el tipo `QuoteAppraisalData` (y
  afines) que **`cotizaciones/lib/quote-appraisal.ts`** implementa: productor
  en `cotizaciones` (`buildAppraisalData`/`buildChinaAppraisalData`),
  definidor de tipo/consumidor de render aquí. Dos archivos con nombre
  parecido en dos features distintas a propósito, no duplicación.
- **`@/components/ui/modal`**, **`@/components/ui/date-time-picker`**.
- `html-to-image`, `date-fns-tz` — únicas dependencias externas propias de
  esta feature.

## Puntos de extensión

- **Nuevo modo de imagen** (además de cotización/social/fotos): agregar el
  valor al union de `imageMode` en `ShareModal.tsx`, un archivo nuevo en
  `components/share-modal/`, y una entrada en `ImageModeSwitcher`.
- **Nueva red social para compartir texto**: `social.ts` (`BRAND`,
  `NETWORK_ORDER`), `share.ts` (`buildShareUrl`), se propaga solo a
  `text-tab.tsx` (itera `NETWORK_ORDER`).
- **Nuevo formato de arte social**: `constants.ts` (`ART_FORMATS`) — se
  propaga solo (`image-social-tab.tsx` ya itera la lista).
- **Cambiar qué genera la IA**: rutas API en `src/app/api/share/generate` y
  `.../rewrite` (fuera de `src/features/`, no se tocaron en este refactor).
