/**
 * Metadato de una variable de presentación, para el selector del editor
 * (docs/plantillas-cotizacion.md §4.2). El editor de plantillas (etapa 6) no
 * ofrece un campo de texto libre para el nombre de una variable: es un
 * combobox poblado con este catálogo.
 */
export interface CardVariableMeta {
  /** Lo que ve el admin en el selector del editor. */
  label: string
  kind: 'money' | 'rate' | 'percent' | 'text' | 'flag'
  /** Una línea en llano: de dónde sale ese número. */
  description: string
}
