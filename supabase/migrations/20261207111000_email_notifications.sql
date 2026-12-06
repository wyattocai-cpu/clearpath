-- Email notifications.
--
-- Every notification row is also an email outbox entry. The app claims pending rows with
-- claim_notification_emails() (atomic, skip-locked, so concurrent drains never double-send),
-- sends them, and records the outcome. Failed sends retry up to 3 times; a send that died
-- mid-way is reclaimed after 5 minutes. Only the last 2 days are ever sent, so a backlog can't
-- flood inboxes. People can mute kinds (user_preferences.email_muted).
--
-- New notifications for pending actions:
--   submitted        submitter   their submission was received (or went back to their reviewer)
--   new_submission   reviewers   a new submission is waiting to be picked up
--   approval_needed  principal   a review is ready for final sign-off
--   approved         submitter   their asset was signed off
-- plus: assignment no longer doubles up with approval_needed, and resolving an escalation tells
-- the reviewer it's back with them.

-- ---- outbox columns --------------------------------------------------------
alter table public.notifications
  add column email_status text,
  add column email_attempts int not null default 0,
  add column email_claimed_at timestamptz,
  add column emailed_at timestamptz,
  add column email_error text;

-- Nothing that already exists gets emailed.
update public.notifications set email_status = 'skipped', email_error = 'Created before email notifications';

alter table public.notifications
  alter column email_status set default 'pending',
  alter column email_status set not null,
  add constraint notifications_email_status_check
    check (email_status in ('pending', 'sending', 'sent', 'failed', 'skipped'));

create index notifications_email_outbox_idx on public.notifications (created_at)
  where email_status in ('pending', 'sending', 'failed');

create or replace function public.claim_notification_emails(max_rows int default 25)
returns setof public.notifications
language sql
security definer
set search_path = ''
as $$
  update public.notifications n
     set email_status = 'sending',
         email_claimed_at = now(),
         email_attempts = n.email_attempts + 1
   where n.id in (
     select id from public.notifications
      where created_at > now() - interval '2 days'
        and (email_status = 'pending'
          or (email_status = 'sending' and email_claimed_at < now() - interval '5 minutes')
          or (email_status = 'failed' and email_attempts < 3 and email_claimed_at < now() - interval '2 minutes'))
      order by created_at
      limit max_rows
      for update skip locked)
  returning n.*;
$$;

revoke execute on function public.claim_notification_emails(int) from public, anon, authenticated;
grant execute on function public.claim_notification_emails(int) to service_role;

-- ---- preferences -------------------------------------------------------------
alter table public.user_preferences
  add column email_muted public.notification_kind[] not null default '{}';

-- ---- submission received / waiting to be picked up ---------------------------
create or replace function public.reviews_after_insert()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  a public.assets;
  v public.asset_versions;
  submitter uuid;
begin
  select * into a from public.assets where id = new.asset_id;
  select * into v from public.asset_versions where id = new.version_id;
  submitter := coalesce(v.submitted_by, a.owner_id);

  if submitter is not null then
    insert into public.notifications (user_id, kind, asset_id, body)
    values (submitter, 'submitted', a.id,
      case when new.stage = 'submitted'
        then 'We received ' || a.title || ' (v' || v.version || ')'
        else a.title || ' v' || v.version || ' is back with your reviewer'
      end);
  end if;

  -- Brand-new reviews wait for a reviewer to pick them up. (Resubmissions go straight back to
  -- their reviewer, who asset_versions_after_insert already notifies.)
  if new.stage = 'submitted' then
    insert into public.notifications (user_id, kind, asset_id, body)
    select distinct ur.user_id, 'new_submission'::public.notification_kind, a.id, a.title || ' is waiting to be picked up'
      from public.user_roles ur
      join public.profiles p on p.id = ur.user_id and p.active
     where ur.role = 'reviewer'
       and ur.user_id is distinct from submitter;
  end if;
  return new;
end;
$$;

drop trigger if exists reviews_after_insert on public.reviews;
create trigger reviews_after_insert
  after insert on public.reviews
  for each row execute function public.reviews_after_insert();

-- ---- stage changes: tell whoever has to act next ------------------------------
create or replace function public.reviews_audit()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  moved boolean := new.stage is distinct from old.stage;
begin
  if moved then
    perform public.write_audit('review.stage', new.asset_id, new.version_id, new.stage::text,
      jsonb_build_object('stage', old.stage), jsonb_build_object('stage', new.stage, 'reason', new.escalation_reason));
  end if;
  -- Tell the people who need to act.
  if moved and new.stage = 'revisions' then
    insert into public.notifications (user_id, kind, asset_id, body)
    select a.owner_id, 'changes_requested', a.id, 'Changes requested on ' || a.title
    from public.assets a where a.id = new.asset_id;
  end if;
  if moved and new.stage = 'escalation' then
    insert into public.notifications (user_id, kind, asset_id, body)
    select ur.user_id, 'escalation', new.asset_id, a.title || ' was escalated to Legal'
    from public.user_roles ur
    join public.profiles p on p.id = ur.user_id and p.active
    cross join public.assets a
    where ur.role = 'legal' and a.id = new.asset_id;
  end if;
  if moved and new.stage = 'principal_signoff' then
    -- The principal it was handed to; if nobody, every active principal.
    insert into public.notifications (user_id, kind, asset_id, body)
    select distinct u, 'approval_needed'::public.notification_kind, a.id, a.title || ' is ready for your final sign-off'
    from public.assets a
    cross join lateral (
      select new.assignee_id as u where new.assignee_id is not null
      union
      select ur.user_id from public.user_roles ur join public.profiles p on p.id = ur.user_id and p.active
       where new.assignee_id is null and ur.role = 'principal'
    ) who
    where a.id = new.asset_id;
  end if;
  if moved and new.stage = 'locked' then
    insert into public.notifications (user_id, kind, asset_id, body)
    select a.owner_id, 'approved', a.id, a.title || ' was approved'
    from public.assets a where a.id = new.asset_id;
  end if;
  if moved and old.stage = 'escalation' and new.stage = 'checklist_review'
     and new.assignee_id is not null and new.assignee_id is not distinct from old.assignee_id then
    insert into public.notifications (user_id, kind, asset_id, body)
    select new.assignee_id, 'assignment', a.id, 'Legal resolved the escalation on ' || a.title || '. It''s back with you'
    from public.assets a where a.id = new.asset_id;
  end if;
  if new.risk_tier is distinct from old.risk_tier then
    perform public.write_audit('review.triage', new.asset_id, new.version_id, 'risk_tier',
      jsonb_build_object('risk_tier', old.risk_tier), jsonb_build_object('risk_tier', new.risk_tier));
  end if;
  if new.assignee_id is distinct from old.assignee_id then
    perform public.write_audit('review.assign', new.asset_id, new.version_id, null,
      jsonb_build_object('assignee_id', old.assignee_id), jsonb_build_object('assignee_id', new.assignee_id));
    -- Handing to a principal for sign-off is covered by approval_needed above.
    -- Nobody is told about assigning themselves.
    if new.assignee_id is not null and not (moved and new.stage = 'principal_signoff')
       and new.assignee_id is distinct from auth.uid() then
      insert into public.notifications (user_id, kind, asset_id, body)
      select new.assignee_id, 'assignment', new.asset_id, a.title || ' was assigned to you'
      from public.assets a where a.id = new.asset_id;
    end if;
  end if;
  if new.brand_approved_by is distinct from old.brand_approved_by then
    perform public.write_audit('review.approve_brand', new.asset_id, new.version_id);
  end if;
  return new;
end;
$$;
