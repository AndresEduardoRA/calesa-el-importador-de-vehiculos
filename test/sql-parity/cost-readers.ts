/**
 * Los puntos de lectura de los COSTOS de repuestos (B7 de
 * docs/repuestos-y-flujos.md §6.5, §6.7): toda función de `public`/`web` cuyo
 * cuerpo nombra `part_purchases` o `part_project_payments`, clasificada a mano.
 *
 * POR QUÉ UNA DECISIÓN HUMANA. La regla es «sin parts.cost.read ninguna llamada a
 * la API devuelve un costo». Las tablas se protegen solas por RLS, pero una
 * función `SECURITY DEFINER` corre como `postgres` y no pasa por ella: si una
 * función nueva lee estas tablas, tiene que haber alguien que decidió cómo se
 * cierra. Una sonda no puede ejercitar cada RPC con sus parámetros, así que la
 * red es de proceso (el mismo criterio que `trash-readers.ts`); lo que sí se
 * ejercita por comportamiento —el margen, `parts_contact_names`, el evaluador— lo
 * mide `part-cost-probe.ts`.
 *
 * `part-costs.sql-parity.test.ts` falla si:
 *   - una función del snapshot no está acá (clasificala);
 *   - una de acá ya no existe o ya no nombra ninguna tabla de costos (sacala);
 *   - la clasificación ya no es verdad: una `gated-rpc` sin `parts.cost.read` en
 *     el cuerpo o ejecutable por anon, una `gated-branch` que dejó de ser
 *     `SECURITY DEFINER` o de preguntar por la clave, una `boolean-only` que
 *     devuelve otra cosa o que alguien puede llamar por la API;
 *   - existe CUALQUIER vista o política de otra tabla que las nombre (no hay
 *     categoría para eso: hoy son cero y tienen que seguir siéndolo).
 *
 * LAS CATEGORÍAS
 *   gated-rpc     — una RPC que devuelve costos y se NIEGA (42501) sin la clave:
 *                   el gate está escrito en el cuerpo. Es `INVOKER`, así que la
 *                   RLS de las tablas manda además.
 *   gated-branch  — una función `DEFINER` que devuelve datos de otras cosas y
 *                   sólo suma lo que viene de un costo si el cuerpo pregunta por
 *                   la clave (el nombre del proveedor de una compra).
 *   boolean-only  — sólo devuelve un booleano («¿hay un pago?») y ninguna
 *                   persona la puede llamar por la API (sin EXECUTE para
 *                   authenticated ni anon): la llama otra función `DEFINER`.
 *   trigger       — una función de trigger (no se llama por la API).
 *   count-only    — (B8) una función `DEFINER` que se llama por la API y sólo
 *                   devuelve una CUENTA entera («¿cuántas compras tiene este
 *                   proveedor?»), nunca un monto, un proveedor ni una fecha. Su
 *                   gate no es de costos sino el de su objeto (la empresa que quien
 *                   llama puede gestionar).
 */
export type CostReaderDecision =
  | { kind: 'gated-rpc'; why: string }
  | { kind: 'gated-branch'; why: string }
  | { kind: 'boolean-only'; why: string }
  | { kind: 'trigger'; why: string }
  | { kind: 'count-only'; why: string }

export const COST_READERS: Record<string, CostReaderDecision> = {
  'public.part_projects_margin': {
    kind: 'gated-rpc',
    why: 'El margen por proyecto y moneda: cruza precios con compras y pagos. Levanta 42501 sin parts.cost.read y parts.project.read (un margen de «precios menos cero» es peor que ninguno).',
  },
  'public.parts_contact_names': {
    kind: 'gated-branch',
    why: 'Nombra empresas por id. La rama de «proveedor de una compra» pregunta por parts.cost.read: sin ella una empresa referenciada sólo por una compra no se nombra.',
  },
  'public._part_item_field_is_set': {
    kind: 'boolean-only',
    why: 'El evaluador de project.client_paid: devuelve true/false («¿hay un pago?»), nunca un monto. Sin EXECUTE para authenticated: sólo la llama change_part_item_state (DEFINER), que por eso puede leer los pagos sin que quien mueve el repuesto tenga parts.cost.read.',
  },
  'public.move_part_item_to_project': {
    kind: 'gated-branch',
    why: 'B8: mueve las compras ligadas a un repuesto junto con él (UPDATE de part_purchases.project_id, como DEFINER: quien lo mueve puede no tener parts.cost.*) y sólo CUENTA cuántas movió en su respuesta si el cuerpo pregunta por parts.cost.read; sin la clave devuelve NULL. No devuelve nunca un monto.',
  },
  'public.part_company_purchase_count': {
    kind: 'count-only',
    why: 'B8: el número del mensaje de impacto al borrar una empresa: cuántas compras la tienen de proveedor. DEFINER porque quien borra empresas (admin/owner) puede no tener parts.cost.read; devuelve sólo un entero y se niega (42501) a quien no puede gestionar esa empresa.',
  },
  'public.enforce_contact_company_no_part_purchases': {
    kind: 'trigger',
    why: 'B8: BEFORE DELETE de contact_companies. Cuenta las compras que tienen a la empresa de proveedor y frena el borrado con un mensaje legible (23503); sólo la cuenta, ningún monto.',
  },
}
