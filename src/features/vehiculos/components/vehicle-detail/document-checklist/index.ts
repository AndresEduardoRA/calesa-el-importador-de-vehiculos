export { DocumentChecklistPanel } from './document-checklist-panel'
// El botón de subida ya tipada lo comparte la tarjeta `Ahora` de la página de
// logística (`logistica/components/vehicle-page/phase-now-card.tsx`): es el
// único gesto de subir-un-tipo del repo y no se duplica.
export { TypedUploadButton } from './typed-upload-button'
// La fila de varios archivos también la monta el paso guiado
// (`logistica/components/vehicle-page/advance-panel.tsx`), con `embedded`.
export { MultiDocumentChecklistRow } from './document-checklist-row-multi'
