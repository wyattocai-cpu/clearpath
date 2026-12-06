-- =============================================================================
-- Drop "blocker" and "auto-checked" from checklist items.
--
-- Blockers only meant "must be marked pass" (every failure already blocked
-- approval), N/A on a blocker wrongly blocked it, and nothing set them in the
-- app. Automation was a label: nothing checks items automatically.
--
-- New approval rule (moving to principal sign-off or locking): every checklist
-- item answered, pass or n/a, and none failing.
-- =============================================================================

CREATE OR REPLACE FUNCTION public.reviews_guard()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  uid uuid := auth.uid();
  submitter uuid;
  unchecked int;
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
    select count(*) filter (where result = 'pending'),
           count(*) filter (where result = 'fail')
      into unchecked, failing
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

    -- Every item answered (pass or n/a), none failing.
    if new.stage in ('principal_signoff', 'locked') and (unchecked > 0 or failing > 0) then
      raise exception 'Cannot approve: % item(s) not checked, % item(s) failing', unchecked, failing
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
$function$;

CREATE OR REPLACE FUNCTION public.asset_versions_after_insert()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  a public.assets;
  prev public.reviews;
  had_prev boolean;
  reviewer uuid;
  rid uuid;
  pc public.ai_prechecks;
  unresolved text;
  cat public.product_category;
  computed public.risk_tier;
begin
  select * into a from public.assets where id = new.asset_id;
  select category into cat from public.products where id = a.product_id;

  select r.* into prev from public.reviews r where r.version_id = a.current_version_id;
  had_prev := found;

  -- An earlier version still in review is superseded by this one.
  if had_prev and prev.stage not in ('locked', 'published', 'expired', 'withdrawn', 'superseded') then
    update public.reviews set stage = 'superseded', stage_entered_at = now() where id = prev.id;
  end if;

  update public.assets set current_version_id = new.id where id = new.asset_id;

  -- Minor edits and renewals start at lower risk; triage can change it.
  computed := case
    when new.change_type in ('minor', 'renewal') then
      case when a.affiliate_id is null then 'low' else 'standard' end
    when cat = 'mortgage_prequal' or a.affiliate_id is not null or new.change_type = 'new' then 'high'
    else 'standard'
  end::public.risk_tier;

  -- Resubmission of a triaged asset: hand it back to its reviewer.
  if had_prev and new.version > 1 and prev.stage <> 'submitted' then
    reviewer := coalesce(prev.revision_requested_by, prev.assignee_id);
    if reviewer is not null and (
         reviewer = new.submitted_by
         or not exists (select 1 from public.profiles p where p.id = reviewer and p.active)
       ) then
      reviewer := null;
    end if;
  end if;

  if reviewer is not null then
    insert into public.reviews (asset_id, version_id, stage, risk_tier, assignee_id, due_date, visited_stages)
    values (new.asset_id, new.id, 'checklist_review', prev.risk_tier, reviewer, coalesce(new.due_date, prev.due_date),
            array['submitted', 'checklist_review']::public.workflow_stage[])
    returning id into rid;
  else
    insert into public.reviews (asset_id, version_id, risk_tier, due_date)
    values (new.asset_id, new.id, computed, coalesce(new.due_date, case when had_prev then prev.due_date end))
    returning id into rid;
  end if;

  -- AI pre-check: must be the submitter's own, for this exact file, with every flag fixed or overridden.
  if new.precheck_id is not null then
    select * into pc from public.ai_prechecks where id = new.precheck_id;
    if not found or pc.created_by <> new.submitted_by or pc.content_hash <> new.content_hash
       or (pc.asset_id is not null and pc.asset_id <> new.asset_id) then
      raise exception 'The AI pre-check doesn''t match this file. Run it again.';
    end if;
    if pc.status = 'done' then
      select string_agg(r->>'code', ', ') into unresolved
      from jsonb_array_elements(pc.results) r
      where r->>'verdict' = 'flagged'
        and coalesce(btrim(new.precheck_overrides->>(r->>'code')), '') = '';
      if unresolved is not null then
        raise exception 'Fix or override every AI flag first (%).', unresolved;
      end if;
    end if;
    -- A draft pre-check now belongs to this asset (and becomes visible to its reviewers).
    if pc.asset_id is null then
      update public.ai_prechecks set asset_id = new.asset_id where id = pc.id;
      pc.asset_id := new.asset_id;
    end if;
  end if;

  -- Generate the checklist from product category, channel and affiliate status,
  -- carrying the AI pre-check's verdicts and the submitter's overrides as hints.
  insert into public.review_checklist_items
    (review_id, template_item_id, regulation, code, title, guidance, sort_order,
     ai_verdict, ai_finding, ai_override)
  select rid, ti.id, t.regulation, ti.code, ti.title, ti.guidance,
         t.sort_order * 100 + ti.sort_order,
         (x.r->>'verdict')::public.ai_verdict,
         nullif(x.r->>'finding', ''),
         case when x.r->>'verdict' = 'flagged' then btrim(new.precheck_overrides->>ti.code) end
  from public.checklist_templates t
  join public.checklist_template_items ti on ti.template_id = t.id and ti.active
  left join lateral (
    select r from jsonb_array_elements(case when pc.status = 'done' then pc.results else '[]'::jsonb end) r
    where r->>'code' = ti.code limit 1
  ) x on true
  where t.active
    and (t.applies_products is null or cat = any (t.applies_products))
    and (t.applies_channels is null or a.channel = any (t.applies_channels))
    and (not t.affiliate_only or a.affiliate_id is not null or a.channel = 'affiliate_page');

  perform public.write_audit(
    case when new.version = 1 then 'asset.submit' else 'asset.version_created' end,
    new.asset_id, new.id, null, null,
    jsonb_build_object('version', new.version, 'change_type', new.change_type, 'content_hash', new.content_hash)
  );

  if pc.id is not null then
    perform public.write_audit('asset.ai_precheck', new.asset_id, new.id, null, null,
      jsonb_build_object(
        'precheck_id', pc.id, 'status', pc.status, 'model', pc.model, 'prompt_version', pc.prompt_version,
        'flagged', (select count(*) from jsonb_array_elements(pc.results) r where r->>'verdict' = 'flagged'),
        'overridden', (select count(*) from jsonb_object_keys(coalesce(new.precheck_overrides, '{}'::jsonb)))
      ));
  end if;

  if reviewer is not null then
    perform public.write_audit('review.triage_skipped', new.asset_id, new.id, 'checklist_review', null,
      jsonb_build_object('assignee_id', reviewer, 'reason', 'resubmission'));
    insert into public.notifications (user_id, kind, asset_id, body)
    values (reviewer, 'assignment', new.asset_id, 'v' || new.version || ' of ' || a.title || ' is back for your review');
  end if;
  return new;
end;
$function$;

CREATE OR REPLACE FUNCTION public.checklist_guard()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  r public.reviews;
  submitter uuid;
begin
  -- Only the result and note may change; the snapshot is fixed.
  if (new.review_id, new.template_item_id, new.code, new.title, new.guidance,
      new.ai_verdict, new.ai_finding, new.ai_override)
     is distinct from (old.review_id, old.template_item_id, old.code, old.title, old.guidance,
      old.ai_verdict, old.ai_finding, old.ai_override) then
    raise exception 'Checklist snapshot fields are read-only';
  end if;

  select * into r from public.reviews where id = new.review_id;
  if r.stage in ('locked', 'published', 'expired', 'withdrawn', 'superseded') then
    raise exception 'Review is % and read-only', r.stage using errcode = 'check_violation';
  end if;

  if auth.uid() is not null then
    if not public.can('checklist.complete', r.asset_id) then
      raise exception 'Not allowed to complete checklist items' using errcode = 'insufficient_privilege';
    end if;
    select submitted_by into submitter from public.asset_versions where id = r.version_id;
    if auth.uid() = submitter then
      raise exception 'Separation of duties: cannot review your own submission';
    end if;
  end if;

  if new.result = 'fail' and coalesce(btrim(new.note), '') = '' then
    raise exception 'A failed checklist item needs a note' using errcode = 'check_violation';
  end if;

  if new.result is distinct from old.result then
    new.completed_by := case when new.result = 'pending' then null else auth.uid() end;
    new.completed_at := case when new.result = 'pending' then null else now() end;
  end if;
  return new;
end;
$function$;

alter table public.review_checklist_items drop column is_blocker, drop column automation;
alter table public.checklist_template_items drop column is_blocker, drop column automation;
drop type public.check_automation;
