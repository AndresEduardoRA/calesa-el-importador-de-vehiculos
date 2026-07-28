/** Formato de lienzo del editor de imagen (ver `ART_FORMATS`). */
export type ArtFormat = {
  key: 'story' | 'square' | 'portrait' | 'landscape' | 'wide'
  label: string
  width: number
  height: number
}
