-- Agrega columna para controlar si se muestra la garantía de participación en el export.
alter table public.quotes
  add column if not exists "show_participation_guarantee" boolean not null default true;

comment on column public.quotes."show_participation_guarantee" is
  'Controla si se muestra la garantía de participación en el export/impresión de la cotización.';
