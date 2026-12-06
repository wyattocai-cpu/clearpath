-- Expose when the current version was submitted (drives "Updated" in the
-- Library and Queue) and who submitted it. Appends columns, so existing
-- readers are unaffected.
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
  v.submitted_by as version_submitted_by
from public.assets a
join public.products p        on p.id = a.product_id
join public.asset_versions v  on v.id = a.current_version_id
join public.reviews r         on r.version_id = v.id;
