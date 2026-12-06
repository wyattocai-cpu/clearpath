-- Triage merges into Submitted.
--
-- Everything triage did (assign, set risk and due date, comment, read the checklist) now happens
-- while a review is Submitted; the next move is straight to checklist review. The 'triage' enum
-- value stays (dropping an enum value means rewriting every function that names it) but nothing
-- can enter it any more. Reviews sitting in triage go back to Submitted, keeping their
-- time-in-stage and assignee.

alter table public.reviews disable trigger reviews_guard;
update public.reviews set stage = 'submitted' where stage = 'triage';
alter table public.reviews enable trigger reviews_guard;

create or replace function public.reviews_no_triage()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if new.stage = 'triage' and old.stage is distinct from 'triage' then
    raise exception 'Triage is part of the Submitted stage now: assign a reviewer, then send it to checklist review'
      using errcode = 'check_violation';
  end if;
  return new;
end;
$$;

drop trigger if exists reviews_no_triage on public.reviews;
create trigger reviews_no_triage
  before update on public.reviews
  for each row execute function public.reviews_no_triage();

-- The permission keeps its key; its name says what it now covers.
update public.permissions
   set name = 'Assign reviewers, set risk and due date'
 where key = 'review.triage';
