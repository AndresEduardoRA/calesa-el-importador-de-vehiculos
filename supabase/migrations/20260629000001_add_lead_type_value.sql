-- =====================================================================
-- Migration 1/2  —  Add 'lead' to lead_type enum (MUST run alone)
-- ---------------------------------------------------------------------
-- Postgres does not allow a freshly added enum value to be used in the
-- same transaction where it is added. This file ONLY adds the value so
-- it is committed before migration 2 (which uses it as a default).
-- =====================================================================

alter type public.lead_type add value if not exists 'lead' before 'prospect';
