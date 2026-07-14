import type { computeQuote } from "@/features/cotizaciones/usa/lib/quote";
import type { makeDefaults } from "../usa/utils";
import type { WizardState } from "../usa/types";

/** Valores por defecto derivados de `AppSettings` (ver `makeDefaults`). */
export type WizardDefaults = ReturnType<typeof makeDefaults>;

/** Resultado de `computeQuote` para los inputs actuales del wizard. */
export type QuoteComputed = ReturnType<typeof computeQuote>;

/** Actualizador parcial del estado, compartido por todas las secciones. */
export type WizardUpdate = (updates: Partial<WizardState>) => void;

/** Props comunes a las secciones presentacionales del formulario. */
export interface WizardSectionProps {
  state: WizardState;
  update: WizardUpdate;
  defaults: WizardDefaults;
  computed: QuoteComputed;
}
