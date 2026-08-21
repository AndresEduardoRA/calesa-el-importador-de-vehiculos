-- Editor de texto enriquecido para el detalle de seguimientos de leads.
--
-- `follow_ups.detail` pasa a poder contener HTML saneado (allowlist en
-- `src/lib/rich-text.ts`, aplicado en las server actions antes de guardar).
-- `detail_format` discrimina el contenido legacy del nuevo: las filas
-- existentes se quedan en 'text' por el DEFAULT, así que no se transforma
-- ni se pierde nada. Los writers que aún escriben texto plano
-- (p. ej. `addOpportunityFollowUp`) siguen siendo correctos sin tocarlos.

create type "public"."follow_up_detail_format" as enum ('text', 'html');

alter table "public"."follow_ups"
  add column "detail_format" "public"."follow_up_detail_format"
  not null default 'text';

comment on column "public"."follow_ups"."detail_format" is
  'Formato de `detail`: text = texto plano (legacy), html = HTML saneado del editor rico';
