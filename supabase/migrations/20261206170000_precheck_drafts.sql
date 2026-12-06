-- AI pre-check runs as soon as a file is picked, before the asset exists.
--
-- The form uploads the file to the submitter's own drafts folder
-- (drafts/<user id>/...), the server checks it there, and the pre-check is
-- stored without an asset. On submit, the version must reference a pre-check
-- made by the same person for a file with the same sha256.
-- Also: the change summary is optional.

-- Storage: the existing policies cast the first folder to a uuid, which would
-- fail on "drafts". Only treat uuid-named folders as assets.
drop policy "asset files: view" on storage.objects;
drop policy "asset files: upload" on storage.objects;

create policy "asset files: view" on storage.objects for select to authenticated
  using (bucket_id = 'asset-files' and case
    when (storage.foldername(name))[1] ~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
      then public.can('asset.view', ((storage.foldername(name))[1])::uuid)
    else false end);

create policy "asset files: upload" on storage.objects for insert to authenticated
  with check (bucket_id = 'asset-files' and case
    when (storage.foldername(name))[1] ~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
      then public.can('asset.submit', ((storage.foldername(name))[1])::uuid)
    else false end);

-- Each user's drafts folder: theirs alone.
create policy "asset files: own drafts (view)" on storage.objects for select to authenticated
  using (bucket_id = 'asset-files' and (storage.foldername(name))[1] = 'drafts' and (storage.foldername(name))[2] = auth.uid()::text);
create policy "asset files: own drafts (upload)" on storage.objects for insert to authenticated
  with check (bucket_id = 'asset-files' and (storage.foldername(name))[1] = 'drafts' and (storage.foldername(name))[2] = auth.uid()::text);
create policy "asset files: own drafts (delete)" on storage.objects for delete to authenticated
  using (bucket_id = 'asset-files' and (storage.foldername(name))[1] = 'drafts' and (storage.foldername(name))[2] = auth.uid()::text);

-- Pre-checks can exist before their asset; their author can read them.
alter table public.ai_prechecks alter column asset_id drop not null;
drop policy "view" on public.ai_prechecks;
create policy "view" on public.ai_prechecks for select to authenticated
  using (created_by = auth.uid() or (asset_id is not null and public.can('asset.view', asset_id)));

alter table public.asset_versions alter column change_summary drop not null;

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
