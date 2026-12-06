-- Resubmissions keep the reviewer's checklist.
--
-- When a new version replaces one that was still in review (changes requested, or replaced
-- mid-review), each checklist item starts with the result and note it had on the version it
-- replaced, instead of starting blank. The reviewer then only re-checks what changed: failed
-- items stay failed, with their note, until the reviewer passes them on the new version.
--
-- Versions made after approval (locked / published) and resubmissions of withdrawn assets get a
-- fresh checklist, as before: those are new reviews, not the same review continuing.
--
-- `carried_from` holds the version a result came from, so the Workspace can say so; it clears as
-- soon as a reviewer sets that item themselves.

alter table public.review_checklist_items
  add column carried_from int;

comment on column public.review_checklist_items.carried_from is
  'Version number this result was carried over from on resubmission; null once a reviewer sets it.';

create or replace function public.checklist_carry_forward()
returns trigger language plpgsql security definer set search_path = ''
as $$
declare
  r        public.reviews;
  this_ver int;
  prev_id  uuid;
  prev_ver int;
  prev     public.review_checklist_items;
begin
  if new.result <> 'pending' then return new; end if;

  select * into r from public.reviews where id = new.review_id;
  select version into this_ver from public.asset_versions where id = r.version_id;

  -- The review this version replaced: the latest earlier version's, if it was superseded
  -- (it was still in progress when this version arrived).
  select pr.id, pv.version into prev_id, prev_ver
  from public.reviews pr
  join public.asset_versions pv on pv.id = pr.version_id
  where pr.asset_id = r.asset_id and pv.version < this_ver
  order by pv.version desc
  limit 1;
  if prev_id is null or not exists (select 1 from public.reviews where id = prev_id and stage = 'superseded') then
    return new;
  end if;

  select * into prev from public.review_checklist_items
  where review_id = prev_id and template_item_id = new.template_item_id;
  if not found or prev.result = 'pending' then return new; end if;

  new.result       := prev.result;
  new.note         := prev.note;
  new.completed_by := prev.completed_by;
  new.completed_at := prev.completed_at;
  new.carried_from := prev_ver;

  -- Recorded as a system event: the submitter's upload triggered it, but they didn't set it.
  insert into public.audit_events (asset_id, version_id, actor_id, actor_roles, action, target, before, after)
  values (r.asset_id, r.version_id, null, '{}', 'checklist.carried_forward', new.code, null,
          jsonb_build_object('result', new.result, 'from_version', prev_ver, 'set_by', prev.completed_by));
  return new;
end;
$$;

create trigger checklist_carry_forward
  before insert on public.review_checklist_items
  for each row execute function public.checklist_carry_forward();

-- A reviewer setting the item themselves makes it theirs.
create or replace function public.checklist_clear_carried()
returns trigger language plpgsql set search_path = ''
as $$
begin
  if new.result is distinct from old.result or new.note is distinct from old.note then
    new.carried_from := null;
  end if;
  return new;
end;
$$;

create trigger checklist_clear_carried
  before update on public.review_checklist_items
  for each row execute function public.checklist_clear_carried();
