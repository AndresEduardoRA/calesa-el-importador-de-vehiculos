// ─────────────────────────────────────────────────────────────────────────
// Lo que ve el asesor cuando no hay tarjeta que mostrar (docs/
// plantillas-cotizacion.md §9.4, caso no feliz de la etapa 6): tabla
// `quote_card_template_versions` inalcanzable, fila ausente, o una definición
// que no valida. Antes de la etapa 6 esto caía al componente legado y no se
// veía nunca; sin fallback, tiene que ser un mensaje entendible, no una
// pantalla en blanco ni un stack crudo.
//
// Mismos estilos literales que `QuoteCard` (blanco/negro, sin variables del
// tema — §8.1): este componente se monta en el MISMO nodo que
// `QuoteCardRasterizer` captura a PNG, así que si un asesor igual descarga o
// copia la imagen, lo que se comparte también dice honestamente que algo
// falló, en vez de una tarjeta rota o vacía.
// ─────────────────────────────────────────────────────────────────────────

export function CardTemplateUnavailable() {
  return (
    <div
      style={{
        width: 960,
        boxSizing: 'border-box',
        background: '#ffffff',
        color: '#1a1a1a',
        fontFamily: 'Arial, Helvetica, sans-serif',
        border: '2px solid #C00000',
        padding: 32,
        textAlign: 'center',
      }}
    >
      <div style={{ fontSize: 18, fontWeight: 700, marginBottom: 8 }}>
        No se pudo cargar la tarjeta de esta cotización
      </div>
      <div style={{ fontSize: 14, lineHeight: 1.4 }}>
        Avisá a un administrador — puede ser un problema temporal o una
        plantilla con datos inválidos. No compartas esta imagen tal cual.
      </div>
    </div>
  )
}
