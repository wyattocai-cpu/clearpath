-- Workflow notifications and escalation hand-back.
--
-- * Requesting changes notifies the asset owner; escalating notifies Legal.
-- * Legal (review.resolve_escalation) may reassign the review while moving it
--   out of escalation, so it can go back to the reviewer who raised it.

create or replace function public.reviews_guard()
returns trigger language plpgsql security definer set search_path = ''
as $$
declare
  uid uuid := auth.uid();
  submitter uuid;
  open_blockers int;
  failing int;
  needed text;
begin
  select submitted_by into submitter from public.asset_versions where id = new.version_id;

  -- Identity columns never change.
  if new.asset_id <> old.asset_id or new.version_id <> old.version_id then
    raise exception 'A review cannot be moved to another asset or version';
  end if;

  -- Locked and published reviews are read-only apart from publish / pull.
  if old.stage in ('locked', 'published', 'expired', 'withdrawn', 'superseded') then
    if not (
      (old.stage = 'locked'    and new.stage in ('published', 'expired')) or
      (old.stage = 'published' and new.stage = 'expired')
    ) then
      raise exception 'Review is % and read-only', old.stage using errcode = 'check_violation';
    end if;
  end if;

  -- Triage fields: risk tier, assignee, due date.
  if (new.risk_tier, new.assignee_id, new.due_date) is distinct from (old.risk_tier, old.assignee_id, old.due_date) then
    -- Legal resolving an escalation may hand the review back (reassign) as part of the same update.
    if uid is not null and not public.can('review.triage', new.asset_id)
       and not (old.stage = 'escalation' and new.stage is distinct from old.stage
                and public.can('review.resolve_escalation', new.asset_id)) then
      raise exception 'Not allowed to triage this asset' using errcode = 'insufficient_privilege';
    end if;
    if new.assignee_id is not null and new.assignee_id = submitter then
      raise exception 'Separation of duties: the submitter cannot be assigned their own review';
    end if;
  end if;

  if new.stage is distinct from old.stage then
    select count(*) filter (where is_blocker and result <> 'pass'),
           count(*) filter (where result = 'fail')
      into open_blockers, failing
      from public.review_checklist_items where review_id = new.id;

    needed := case
      when new.stage in ('triage', 'checklist_review') and old.stage = 'escalation' then 'review.resolve_escalation'
      when new.stage in ('triage', 'checklist_review') then 'review.triage'
      when new.stage = 'revisions'         then 'review.request_changes'
      when new.stage = 'escalation'        then 'review.escalate'
      when new.stage = 'principal_signoff' and old.stage = 'escalation' then 'review.resolve_escalation'
      when new.stage = 'principal_signoff' then 'checklist.complete'
      when new.stage = 'locked'            then 'review.approve_final'
      when new.stage = 'published'         then 'asset.publish'
      when new.stage = 'expired'           then 'asset.pull'
      when new.stage = 'withdrawn'         then 'asset.withdraw'
      when new.stage = 'superseded'        then null   -- set by the new-version trigger
      else 'admin.permissions'
    end;

    if uid is not null and needed is not null and not public.can(needed, new.asset_id) then
      raise exception 'Not allowed: % requires %', new.stage, needed using errcode = 'insufficient_privilege';
    end if;

    if new.stage in ('principal_signoff', 'locked') and (open_blockers > 0 or failing > 0) then
      raise exception 'Cannot approve: % blocker(s) open, % item(s) failing', open_blockers, failing
        using errcode = 'check_violation';
    end if;

    if new.stage = 'locked' then
      if old.stage <> 'principal_signoff' then
        raise exception 'Final sign-off happens at the principal sign-off stage';
      end if;
      if uid is not null and uid = submitter then
        raise exception 'Separation of duties: cannot sign off your own submission';
      end if;
      new.final_signoff_by := coalesce(uid, new.final_signoff_by);
      new.final_signoff_at := now();
    end if;

    if new.stage = 'published' then
      if old.stage <> 'locked' or new.final_signoff_at is null then
        raise exception 'Only a locked asset with final sign-off can be published' using errcode = 'check_violation';
      end if;
      new.published_by := uid;
      new.published_at := now();
    end if;

    if new.stage = 'expired' then
      new.pulled_by := uid;
      new.pulled_at := now();
    end if;

    if new.stage = 'escalation' and coalesce(new.escalation_reason, '') = '' then
      raise exception 'Escalation needs a reason';
    end if;

    new.stage_entered_at := now();
    if not new.stage = any (new.visited_stages) then
      new.visited_stages := new.visited_stages || new.stage;
    end if;
  end if;

  -- Brand approval is its own permission.
  if new.brand_approved_by is distinct from old.brand_approved_by then
    if uid is not null and not public.can('review.approve_brand', new.asset_id) then
      raise exception 'Not allowed to give brand approval' using errcode = 'insufficient_privilege';
    end if;
    new.brand_approved_at := case when new.brand_approved_by is null then null else now() end;
  end if;

  return new;
end;
$$;

create or replace function public.reviews_audit()
returns trigger language plpgsql security definer set search_path = ''
as $$
begin
  if new.stage is distinct from old.stage then
    perform public.write_audit('review.stage', new.asset_id, new.version_id, new.stage::text,
      jsonb_build_object('stage', old.stage), jsonb_build_object('stage', new.stage, 'reason', new.escalation_reason));
  end if;
  -- Tell the people who need to act.
  if new.stage is distinct from old.stage and new.stage = 'revisions' then
    insert into public.notifications (user_id, kind, asset_id, body)
    select a.owner_id, 'changes_requested', a.id, 'Changes requested on ' || a.title
    from public.assets a where a.id = new.asset_id;
  end if;
  if new.stage is distinct from old.stage and new.stage = 'escalation' then
    insert into public.notifications (user_id, kind, asset_id, body)
    select ur.user_id, 'escalation', new.asset_id, a.title || ' was escalated to Legal'
    from public.user_roles ur
    join public.profiles p on p.id = ur.user_id and p.active
    cross join public.assets a
    where ur.role = 'legal' and a.id = new.asset_id;
  end if;
  if new.risk_tier is distinct from old.risk_tier then
    perform public.write_audit('review.triage', new.asset_id, new.version_id, 'risk_tier',
      jsonb_build_object('risk_tier', old.risk_tier), jsonb_build_object('risk_tier', new.risk_tier));
  end if;
  if new.assignee_id is distinct from old.assignee_id then
    perform public.write_audit('review.assign', new.asset_id, new.version_id, null,
      jsonb_build_object('assignee_id', old.assignee_id), jsonb_build_object('assignee_id', new.assignee_id));
    if new.assignee_id is not null then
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
