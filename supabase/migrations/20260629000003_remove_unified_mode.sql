-- Migrate existing 'unified' rows to 'both', then remove 'unified' from the CHECK constraint.

update public.app_settings
   set quote_exchange_mode = 'both'
 where quote_exchange_mode = 'unified';

alter table public.app_settings
  drop constraint if exists "app_settings_exchange_mode_chk";

alter table public.app_settings
  add constraint "app_settings_exchange_mode_chk"
  check ("quote_exchange_mode" in ('official', 'blue', 'both'));

comment on column public.app_settings."quote_exchange_mode" is
  'Modo de tipo de cambio de referencia para el frontend: official | blue | both.';
