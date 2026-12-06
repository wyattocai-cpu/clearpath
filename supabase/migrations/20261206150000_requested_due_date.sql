-- Submitters can ask for a due date ("needed by", e.g. for a launch).
--
-- It's recorded on the version (immutable, like the rest of the submission)
-- and becomes the review's due date; a resubmission without one keeps the
-- previous review's due date. Triage can still change the review's due date.

alter table public.asset_versions add column due_date date;

create or replace function public.asset_versions_after_insert()
returns trigger language plpgsql security definer set search_path = ''
as $$
declare
  a public.assets;
  prev public.reviews;
  had_prev boolean;
  reviewer uuid;
  rid uuid;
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

  -- Generate the checklist from product category, channel and affiliate status.
  insert into public.review_checklist_items
    (review_id, template_item_id, regulation, code, title, guidance, is_blocker, automation, sort_order)
  select rid, ti.id, t.regulation, ti.code, ti.title, ti.guidance, ti.is_blocker, ti.automation,
         t.sort_order * 100 + ti.sort_order
  from public.checklist_templates t
  join public.checklist_template_items ti on ti.template_id = t.id and ti.active
  where t.active
    and (t.applies_products is null or cat = any (t.applies_products))
    and (t.applies_channels is null or a.channel = any (t.applies_channels))
    and (not t.affiliate_only or a.affiliate_id is not null or a.channel = 'affiliate_page');

  perform public.write_audit(
    case when new.version = 1 then 'asset.submit' else 'asset.version_created' end,
    new.asset_id, new.id, null, null,
    jsonb_build_object('version', new.version, 'change_type', new.change_type, 'content_hash', new.content_hash)
  );

  if reviewer is not null then
    perform public.write_audit('review.triage_skipped', new.asset_id, new.id, 'checklist_review', null,
      jsonb_build_object('assignee_id', reviewer, 'reason', 'resubmission'));
    insert into public.notifications (user_id, kind, asset_id, body)
    values (reviewer, 'assignment', new.asset_id, 'v' || new.version || ' of ' || a.title || ' is back for your review');
  end if;
  return new;
end;
$$;
