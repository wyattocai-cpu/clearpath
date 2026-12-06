-- Submitter nudges.
--
-- A submitter whose asset is waiting on reviewers can "nudge" it once a day.
-- The nudge is shown to reviewers as "!", lifts the asset to the top of its
-- board column, notifies whoever holds it, and clears when the stage moves.

alter type public.notification_kind add value if not exists 'nudge';

alter table public.reviews
  add column nudged_at timestamptz,
  add column nudged_by uuid references public.profiles (id);

-- Clear the nudge once the review moves on.
create or replace function public.reviews_clear_nudge()
returns trigger language plpgsql set search_path = ''
as $$
begin
  if new.stage is distinct from old.stage then
    new.nudged_at := null;
    new.nudged_by := null;
  end if;
  return new;
end;
$$;

create trigger reviews_clear_nudge
  before update on public.reviews
  for each row execute function public.reviews_clear_nudge();

-- Only the asset's owner may nudge, only while reviewers hold it, at most once per 24 hours.
create or replace function public.nudge_review(p_review_id uuid)
returns timestamptz language plpgsql security definer set search_path = ''
as $$
declare
  uid uuid := auth.uid();
  r public.reviews;
  a public.assets;
  who text;
begin
  select * into r from public.reviews where id = p_review_id for update;
  if not found then
    raise exception 'Review not found';
  end if;
  select * into a from public.assets where id = r.asset_id;
  if uid is null or a.owner_id <> uid then
    raise exception 'Only the submitter can nudge this asset' using errcode = 'insufficient_privilege';
  end if;
  if r.version_id <> a.current_version_id
     or r.stage not in ('submitted', 'triage', 'checklist_review', 'escalation', 'principal_signoff') then
    raise exception 'You can only nudge an asset that is waiting on reviewers' using errcode = 'check_violation';
  end if;
  if r.nudged_at is not null and r.nudged_at > now() - interval '24 hours' then
    raise exception 'Already nudged in the last 24 hours' using errcode = 'check_violation';
  end if;

  update public.reviews set nudged_at = now(), nudged_by = uid where id = r.id;
  select full_name into who from public.profiles where id = uid;

  -- Tell whoever holds it; if nobody does yet, everyone who can triage.
  if r.assignee_id is not null then
    insert into public.notifications (user_id, kind, asset_id, body)
    values (r.assignee_id, 'nudge', a.id, who || ' nudged ' || a.title);
  else
    insert into public.notifications (user_id, kind, asset_id, body)
    select distinct ur.user_id, 'nudge'::public.notification_kind, a.id, who || ' nudged ' || a.title
    from public.user_roles ur
    join public.profiles p on p.id = ur.user_id and p.active
    join public.role_permissions rp on rp.role = ur.role and rp.permission_key = 'review.triage' and rp.scope = 'allowed';
  end if;

  perform public.write_audit('review.nudged', a.id, r.version_id, r.stage::text, null, null);
  return now();
end;
$$;

revoke execute on function public.nudge_review(uuid) from public, anon;
grant execute on function public.nudge_review(uuid) to authenticated;

create or replace view public.asset_queue
with (security_invoker = true)
as
select
  a.id,
  a.code,
  a.title,
  a.channel,
  a.affiliate_id,
  a.owner_id,
  a.promo_start,
  a.promo_end,
  a.updated_at,
  p.id         as product_id,
  p.name       as product_name,
  p.category   as product_category,
  v.id         as version_id,
  v.version,
  v.change_type,
  r.id         as review_id,
  r.stage,
  r.stage_entered_at,
  r.risk_tier,
  r.assignee_id,
  r.due_date,
  r.visited_stages,
  (r.stage in ('submitted', 'triage', 'checklist_review', 'revisions', 'escalation', 'principal_signoff')
     and r.stage_entered_at < now() - interval '3 days')                      as is_stuck,
  (a.promo_end is not null and a.promo_end between current_date and current_date + 14
     and r.stage in ('locked', 'published'))                                   as promo_expiring,
  v.created_at   as version_created_at,
  v.submitted_by as version_submitted_by,
  r.final_signoff_by,
  r.brand_approved_by,
  r.nudged_at,
  r.nudged_by
from public.assets a
join public.products p        on p.id = a.product_id
join public.asset_versions v  on v.id = a.current_version_id
join public.reviews r         on r.version_id = v.id;
