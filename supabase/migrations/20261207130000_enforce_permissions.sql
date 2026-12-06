-- Close the gaps in permission enforcement.
--
-- 1. Nobody reviews their own work. The asset's owner and the version's submitter can't move it
--    through review (start, approve, request changes, escalate, resolve, sign off), triage it
--    (assignee, risk, due date), give brand approval or complete its checklist. They can still
--    withdraw, publish and pull it where their permissions allow, and comment on it.
-- 2. Review records can't be forged. The "act" policy lets anyone who can see an asset update its
--    review, and reviews_guard checks stage moves, triage fields and brand approval. Everything
--    else is now tied to the move that sets it: sign-off, publish and pull records, the
--    request-changes note, the escalation reason, and nudges (owner only, once a day).
-- 3. Only people who can submit can upload draft files (used for new submissions and the AI check).

-- ---- 1 + 2: reviews --------------------------------------------------------------------------
-- Runs after reviews_guard (triggers fire in name order), so it sees the values the guard set.
create or replace function public.reviews_integrity()
returns trigger language plpgsql security definer set search_path = ''
as $$
declare
  uid       uuid := auth.uid();
  owner     uuid;
  submitter uuid;
  moved     boolean := new.stage is distinct from old.stage;
begin
  -- System work (triggers, cron, the service key) isn't a person acting.
  if uid is null then return new; end if;

  select a.owner_id into owner from public.assets a where a.id = new.asset_id;
  select v.submitted_by into submitter from public.asset_versions v where v.id = new.version_id;

  -- Your own asset: only withdraw, publish and pull (a new version supersedes the old review).
  if uid in (owner, submitter) then
    if moved and new.stage not in ('withdrawn', 'published', 'expired', 'superseded') then
      raise exception 'Separation of duties: you can''t review your own submission'
        using errcode = 'insufficient_privilege';
    end if;
    if (new.risk_tier, new.assignee_id, new.due_date) is distinct from (old.risk_tier, old.assignee_id, old.due_date) then
      raise exception 'Separation of duties: you can''t assign or triage your own submission'
        using errcode = 'insufficient_privilege';
    end if;
    if new.brand_approved_by is distinct from old.brand_approved_by then
      raise exception 'Separation of duties: you can''t approve your own submission'
        using errcode = 'insufficient_privilege';
    end if;
  end if;

  -- Records written by the workflow, only together with the move that writes them.
  if (new.created_at, new.stage_entered_at, new.visited_stages)
     is distinct from (old.created_at, old.stage_entered_at, old.visited_stages) and not moved then
    raise exception 'Review history can''t be edited' using errcode = 'insufficient_privilege';
  end if;
  if (new.final_signoff_by, new.final_signoff_at) is distinct from (old.final_signoff_by, old.final_signoff_at)
     and not (moved and new.stage = 'locked') then
    raise exception 'Final sign-off is recorded only by signing off' using errcode = 'insufficient_privilege';
  end if;
  if (new.published_by, new.published_at) is distinct from (old.published_by, old.published_at)
     and not (moved and new.stage = 'published') then
    raise exception 'Publishing is recorded only by publishing' using errcode = 'insufficient_privilege';
  end if;
  if (new.pulled_by, new.pulled_at) is distinct from (old.pulled_by, old.pulled_at)
     and not (moved and new.stage = 'expired') then
    raise exception 'Pulling is recorded only by pulling' using errcode = 'insufficient_privilege';
  end if;
  if (new.revision_note, new.revision_requested_by) is distinct from (old.revision_note, old.revision_requested_by)
     and not (moved and new.stage = 'revisions') then
    raise exception 'The change request is set only when requesting changes' using errcode = 'insufficient_privilege';
  end if;
  if new.escalation_reason is distinct from old.escalation_reason
     and not (moved and new.stage = 'escalation') then
    raise exception 'The escalation reason is set only when escalating' using errcode = 'insufficient_privilege';
  end if;
  if new.brand_approved_at is distinct from old.brand_approved_at
     and new.brand_approved_by is not distinct from old.brand_approved_by then
    raise exception 'Brand approval is recorded only by approving' using errcode = 'insufficient_privilege';
  end if;

  -- Nudges: the owner, at most once a day (nudge_review), or cleared when the stage moves.
  if (new.nudged_at, new.nudged_by) is distinct from (old.nudged_at, old.nudged_by) then
    if not (
      (moved and new.nudged_by is null)
      or (uid = owner and new.nudged_by = uid and new.nudged_at >= now() - interval '1 minute'
          and (old.nudged_at is null or old.nudged_at <= now() - interval '24 hours'))
    ) then
      raise exception 'Nudges go through Nudge, once a day' using errcode = 'insufficient_privilege';
    end if;
  end if;

  return new;
end;
$$;

create trigger reviews_integrity
  before update on public.reviews
  for each row execute function public.reviews_integrity();

-- ---- 1: checklist: the asset's owner can't complete it either (the version's submitter already can't)
create or replace function public.checklist_owner_guard()
returns trigger language plpgsql security definer set search_path = ''
as $$
begin
  if auth.uid() is not null and exists (
    select 1 from public.reviews r join public.assets a on a.id = r.asset_id
    where r.id = new.review_id and a.owner_id = auth.uid()
  ) then
    raise exception 'Separation of duties: cannot review your own submission' using errcode = 'insufficient_privilege';
  end if;
  return new;
end;
$$;

create trigger checklist_owner_guard
  before update on public.review_checklist_items
  for each row execute function public.checklist_owner_guard();

-- ---- 3: draft uploads need permission to submit -----------------------------------------------
drop policy "asset files: own drafts (upload)" on storage.objects;
create policy "asset files: own drafts (upload)" on storage.objects for insert to authenticated
  with check (
    bucket_id = 'asset-files'
    and (storage.foldername(name))[1] = 'drafts'
    and (storage.foldername(name))[2] = (auth.uid())::text
    and public.my_scope('asset.submit') <> 'none'
  );
