import { ClearVisited } from '@/features/perfil/components/clear-visited'

/**
 * Fila compacta del hub — mismo componente que `/perfil` usa para "Historial
 * de vistos" (`ClearVisited`, misma action y mismo helper de localStorage),
 * solo con la variante visual `compact`. `configuracion` depende de `perfil`
 * (submódulo concreto, no su barrel raíz) porque la lógica vive ahí — ver
 * "Dirección de dependencia entre features" en el CLAUDE.md raíz.
 */
export function ClearVisitedCard() {
  return <ClearVisited variant="compact" />
}
