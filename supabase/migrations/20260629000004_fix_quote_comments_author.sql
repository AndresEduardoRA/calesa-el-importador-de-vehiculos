-- Add a BEFORE INSERT trigger that auto-fills author_id from auth.uid() when not provided.
-- This guards against client code that omits author_id while still respecting the RLS policy.

create or replace function public.set_comment_author()
  returns trigger
  language plpgsql
  security definer
as $$
begin
  new.author_id := coalesce(new.author_id, auth.uid());
  return new;
end;
$$;

alter function public.set_comment_author() owner to postgres;

drop trigger if exists "trg_qcom_set_author" on public.quote_comments;
create trigger "trg_qcom_set_author"
  before insert on public.quote_comments
  for each row execute function public.set_comment_author();
