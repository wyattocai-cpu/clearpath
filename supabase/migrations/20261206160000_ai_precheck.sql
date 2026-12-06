-- AI pre-check of new submissions.
--
-- Before a v1 is submitted, the server asks Claude to check the uploaded file
-- against the checklist that applies. Results are written here by the server
-- (service role) only, so a submitter can't fabricate them; they're tied to
-- the file's sha256. The submitter fixes each flag (by uploading a new file,
-- which needs a new pre-check) or overrides it with a reason. The version
-- carries the pre-check id and the overrides; on insert they're copied onto the
-- review's checklist as hints for reviewers, who still decide every item.

create type public.ai_verdict as enum ('ok', 'flagged', 'unsure');

create table public.ai_prechecks (
  id              uuid primary key default gen_random_uuid(),
  asset_id        uuid not null references public.assets (id) on delete cascade,
  storage_path    text not null,
  content_hash    text not null,
  -- done: results are in; skipped: not checkable (e.g. video); error: the check failed.
  status          text not null check (status in ('done', 'skipped', 'error')),
  status_reason   text,
  model           text,
  prompt_version  text,
  -- [{ "code": "TILA-1", "verdict": "flagged", "finding": "…" }]
  results         jsonb not null default '[]'::jsonb,
  created_by      uuid not null references public.profiles (id),
  created_at      timestamptz not null default now()
);
create index ai_prechecks_asset_idx on public.ai_prechecks (asset_id);

alter table public.ai_prechecks enable row level security;
-- Readable by whoever can see the asset; no insert/update policies, so only the server writes.
create policy "view" on public.ai_prechecks for select to authenticated
  using (public.can('asset.view', asset_id));

alter table public.asset_versions
  add column precheck_id uuid references public.ai_prechecks (id),
  add column precheck_overrides jsonb;

alter table public.review_checklist_items
  add column ai_verdict  public.ai_verdict,
  add column ai_finding  text,
  add column ai_override text;

create or replace function public.asset_versions_after_insert()
returns trigger language plpgsql security definer set search_path = ''
as $$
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

  -- AI pre-check: must be for this exact file, and every flag fixed or overridden.
  if new.precheck_id is not null then
    select * into pc from public.ai_prechecks where id = new.precheck_id;
    if not found or pc.asset_id <> new.asset_id or pc.content_hash <> new.content_hash then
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
  end if;

  -- Generate the checklist from product category, channel and affiliate status,
  -- carrying the AI pre-check's verdicts and the submitter's overrides as hints.
  insert into public.review_checklist_items
    (review_id, template_item_id, regulation, code, title, guidance, is_blocker, automation, sort_order,
     ai_verdict, ai_finding, ai_override)
  select rid, ti.id, t.regulation, ti.code, ti.title, ti.guidance, ti.is_blocker, ti.automation,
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
$$;


-- The AI pre-check columns are part of the checklist snapshot: read-only after creation.
create or replace function public.checklist_guard()
returns trigger language plpgsql security definer set search_path = ''
as $$
declare
  r public.reviews;
  submitter uuid;
begin
  -- Only the result and note may change; the snapshot is fixed.
  if (new.review_id, new.template_item_id, new.code, new.title, new.guidance, new.is_blocker,
      new.ai_verdict, new.ai_finding, new.ai_override)
     is distinct from (old.review_id, old.template_item_id, old.code, old.title, old.guidance, old.is_blocker,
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
$$;
