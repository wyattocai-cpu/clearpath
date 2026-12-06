-- =============================================================================
-- Clearpath: core schema
--
-- Marketing assets are submitted as immutable versions, each version gets one
-- review that moves through the workflow stages, reviewers complete a checklist
-- generated from the product / channel / affiliate status, and every change is
-- written to an append-only audit trail by the database itself.
--
-- Hard rules enforced here (not in the app):
--   * asset versions are immutable; changes create a new version
--   * locked / published reviews are read-only
--   * publishing requires a locked review with final sign-off
--   * separation of duties: nobody reviews or signs off their own submission
--   * the audit trail is append-only and only the system writes to it
--   * permission changes are themselves audited; fixed-rule cells can't be granted
-- =============================================================================

-- ---------------------------------------------------------------------------
-- Enums
-- ---------------------------------------------------------------------------

create type public.app_role as enum (
  'submitter',   -- marketing
  'affiliate',   -- affiliate partner
  'reviewer',
  'legal',       -- legal counsel
  'principal',   -- principal reviewer (final sign-off)
  'brand',       -- brand / design rep
  'admin'        -- compliance ops
);

-- Three-state permission cell: allowed, own / assigned only, not allowed.
create type public.perm_scope as enum ('none', 'own', 'allowed');

create type public.product_category as enum ('credit_card', 'personal_loan', 'mortgage_prequal');

create type public.channel as enum (
  'email', 'display', 'social', 'web', 'sms', 'affiliate_page', 'direct_mail', 'video'
);

create type public.workflow_stage as enum (
  'submitted',
  'triage',
  'checklist_review',
  'revisions',
  'escalation',
  'principal_signoff',
  'locked',
  'published',
  'expired',     -- pulled from market (promo ended or manual pull)
  'withdrawn',   -- submitter withdrew before approval
  'superseded'   -- a newer version replaced this one before approval
);

create type public.risk_tier as enum ('high', 'standard', 'low');

create type public.change_type as enum ('new', 'material', 'minor', 'renewal');

create type public.check_result as enum ('pending', 'pass', 'fail', 'na');

create type public.check_automation as enum ('manual', 'auto', 'assisted');

create type public.notification_kind as enum ('promo_expiring', 'mention', 'assignment', 'escalation', 'changes_requested');

-- ---------------------------------------------------------------------------
-- People
-- ---------------------------------------------------------------------------

create table public.affiliates (
  id          uuid primary key default gen_random_uuid(),
  name        text not null unique,
  active      boolean not null default true,
  created_at  timestamptz not null default now()
);

-- One row per auth user. Deactivate rather than delete.
create table public.profiles (
  id              uuid primary key references auth.users (id) on delete cascade,
  full_name       text not null,
  email           text not null unique,
  affiliate_id    uuid references public.affiliates (id),   -- set for affiliate partners
  active          boolean not null default true,
  last_active_at  timestamptz,
  created_at      timestamptz not null default now()
);

create table public.user_roles (
  user_id     uuid not null references public.profiles (id) on delete cascade,
  role        public.app_role not null,
  granted_at  timestamptz not null default now(),
  granted_by  uuid references public.profiles (id),
  primary key (user_id, role)
);

-- ---------------------------------------------------------------------------
-- Permissions (the editable roles × permissions matrix)
-- ---------------------------------------------------------------------------

create table public.permissions (
  key         text primary key,           -- e.g. 'asset.view'
  name        text not null,              -- plain-language label
  grp         text not null check (grp in ('assets', 'review', 'audit_admin')),
  sort_order  int  not null
);

create table public.role_permissions (
  role            public.app_role not null,
  permission_key  text not null references public.permissions (key) on delete cascade,
  scope           public.perm_scope not null default 'none',
  updated_at      timestamptz not null default now(),
  updated_by      uuid references public.profiles (id),
  primary key (role, permission_key)
);

-- Cells the fixed rules forbid granting (e.g. admin × final sign-off).
create table public.fixed_permission_rules (
  role            public.app_role not null,
  permission_key  text not null references public.permissions (key) on delete cascade,
  reason          text not null,
  primary key (role, permission_key)
);

-- ---------------------------------------------------------------------------
-- Catalogue
-- ---------------------------------------------------------------------------

create table public.products (
  id          uuid primary key default gen_random_uuid(),
  slug        text not null unique,
  name        text not null,                 -- "Clearpath Rewards"
  category    public.product_category not null,
  state       text,                          -- 'CA' for mortgage prequal
  active      boolean not null default true
);

-- ---------------------------------------------------------------------------
-- Assets, versions, reviews
-- ---------------------------------------------------------------------------

create sequence public.asset_code_seq start 1000;

create table public.assets (
  id                  uuid primary key default gen_random_uuid(),
  code                text not null unique default ('AST-' || nextval('public.asset_code_seq')),
  title               text not null,
  product_id          uuid not null references public.products (id),
  channel             public.channel not null,
  affiliate_id        uuid references public.affiliates (id),
  owner_id            uuid not null references public.profiles (id),
  current_version_id  uuid,               -- FK added below (circular with asset_versions)
  promo_start         date,
  promo_end           date,
  created_at          timestamptz not null default now(),
  updated_at          timestamptz not null default now(),
  constraint promo_dates_ordered check (promo_end is null or promo_start is null or promo_end >= promo_start)
);

-- Immutable: one row per uploaded revision.
create table public.asset_versions (
  id              uuid primary key default gen_random_uuid(),
  asset_id        uuid not null references public.assets (id) on delete restrict,
  version         int  not null check (version >= 1),
  storage_path    text not null,          -- object in the 'asset-files' bucket
  file_name       text not null,
  mime_type       text not null check (mime_type in ('application/pdf', 'image/png', 'image/jpeg', 'text/html')),
  file_size       bigint not null check (file_size > 0 and file_size <= 52428800),  -- 50 MB
  content_hash    text not null,          -- sha256 of the file
  change_type     public.change_type not null,
  change_summary  text not null,
  reviewer_notes  text,
  submitted_by    uuid not null references public.profiles (id),
  created_at      timestamptz not null default now(),
  unique (asset_id, version)
);

alter table public.assets
  add constraint assets_current_version_fk
  foreign key (current_version_id) references public.asset_versions (id);

-- One review per version: carries the workflow stage, triage and sign-offs.
create table public.reviews (
  id                  uuid primary key default gen_random_uuid(),
  asset_id            uuid not null references public.assets (id) on delete restrict,
  version_id          uuid not null unique references public.asset_versions (id) on delete restrict,
  stage               public.workflow_stage not null default 'submitted',
  stage_entered_at    timestamptz not null default now(),
  risk_tier           public.risk_tier not null default 'standard',
  assignee_id         uuid references public.profiles (id),
  due_date            date,
  -- Stages the review passed through (lets the stage bar show "skipped").
  visited_stages      public.workflow_stage[] not null default array['submitted']::public.workflow_stage[],
  escalation_reason   text,
  brand_approved_by   uuid references public.profiles (id),
  brand_approved_at   timestamptz,
  final_signoff_by    uuid references public.profiles (id),
  final_signoff_at    timestamptz,
  published_by        uuid references public.profiles (id),
  published_at        timestamptz,
  pulled_by           uuid references public.profiles (id),
  pulled_at           timestamptz,
  created_at          timestamptz not null default now()
);

create index reviews_asset_idx    on public.reviews (asset_id);
create index reviews_stage_idx    on public.reviews (stage);
create index reviews_assignee_idx on public.reviews (assignee_id);

-- ---------------------------------------------------------------------------
-- Checklist templates and per-review checklist
-- ---------------------------------------------------------------------------

-- A regulation's set of checks, and which assets it applies to.
-- NULL arrays mean "any".
create table public.checklist_templates (
  id                uuid primary key default gen_random_uuid(),
  code              text not null unique,            -- 'TILA', 'UDAAP', 'CAN-SPAM', 'TCPA', 'CA-MTG', 'AFF'
  regulation        text not null,                   -- display name of the group
  name              text not null,
  applies_products  public.product_category[],
  applies_channels  public.channel[],
  affiliate_only    boolean not null default false,
  active            boolean not null default true,
  sort_order        int not null default 0,
  updated_at        timestamptz not null default now(),
  updated_by        uuid references public.profiles (id)
);

create table public.checklist_template_items (
  id           uuid primary key default gen_random_uuid(),
  template_id  uuid not null references public.checklist_templates (id) on delete cascade,
  code         text not null unique,                 -- 'TILA-2'
  title        text not null,
  guidance     text not null,
  is_blocker   boolean not null default false,
  automation   public.check_automation not null default 'manual',
  sort_order   int not null default 0,
  active       boolean not null default true
);

-- Snapshot of the generated checklist for one review. Title / guidance are
-- copied so later template edits don't rewrite history.
create table public.review_checklist_items (
  id                uuid primary key default gen_random_uuid(),
  review_id         uuid not null references public.reviews (id) on delete cascade,
  template_item_id  uuid not null references public.checklist_template_items (id),
  regulation        text not null,
  code              text not null,
  title             text not null,
  guidance          text not null,
  is_blocker        boolean not null,
  automation        public.check_automation not null,
  sort_order        int not null,
  result            public.check_result not null default 'pending',
  note              text,                     -- required when result = 'fail' (enforced in trigger)
  completed_by      uuid references public.profiles (id),
  completed_at      timestamptz,
  unique (review_id, template_item_id)
);

create index review_checklist_review_idx on public.review_checklist_items (review_id);

-- ---------------------------------------------------------------------------
-- Disclosures
-- ---------------------------------------------------------------------------

-- Kinds of disclosure that may be required, and when.
create table public.disclosure_kinds (
  id                uuid primary key default gen_random_uuid(),
  code              text not null unique,       -- 'apr', 'promo_terms', 'unsubscribe', ...
  name              text not null,
  default_text      text,
  applies_products  public.product_category[],
  applies_channels  public.channel[],
  affiliate_only    boolean not null default false,
  sort_order        int not null default 0
);

-- Disclosures as they appear in a given version (part of the immutable submission).
create table public.version_disclosures (
  id          uuid primary key default gen_random_uuid(),
  version_id  uuid not null references public.asset_versions (id) on delete cascade,
  kind_id     uuid not null references public.disclosure_kinds (id),
  text        text not null,
  placement   text not null check (placement in ('below_headline', 'near_cta', 'footer', 'top_of_page')),
  unique (version_id, kind_id)
);

-- ---------------------------------------------------------------------------
-- Comments
-- ---------------------------------------------------------------------------

create table public.comments (
  id                 uuid primary key default gen_random_uuid(),
  asset_id           uuid not null references public.assets (id) on delete cascade,
  version_id         uuid not null references public.asset_versions (id) on delete cascade,
  parent_id          uuid references public.comments (id) on delete cascade,
  author_id          uuid not null references public.profiles (id),
  body               text not null check (length(body) > 0),
  checklist_item_id  uuid references public.review_checklist_items (id) on delete set null,
  -- Region of the asset the comment is pinned to, as fractions of width / height:
  -- {"x":0.70,"y":0.16,"w":0.2,"h":0.1}
  anchor             jsonb,
  mentions           uuid[] not null default '{}',
  resolved_at        timestamptz,
  resolved_by        uuid references public.profiles (id),
  created_at         timestamptz not null default now()
);

create index comments_asset_idx on public.comments (asset_id);

-- ---------------------------------------------------------------------------
-- Audit trail (append-only, system-written)
-- ---------------------------------------------------------------------------

create table public.audit_events (
  id          bigint generated always as identity primary key,
  asset_id    uuid references public.assets (id) on delete restrict,
  version_id  uuid references public.asset_versions (id) on delete restrict,
  actor_id    uuid references public.profiles (id),     -- null = system
  actor_roles public.app_role[] not null default '{}',
  action      text not null,                            -- 'checklist.fail', 'review.stage', 'permission.granted', ...
  target      text,                                     -- e.g. checklist code 'TILA-2' or permission cell
  before      jsonb,
  after       jsonb,
  created_at  timestamptz not null default now()
);

create index audit_events_asset_idx on public.audit_events (asset_id, created_at desc);

-- ---------------------------------------------------------------------------
-- Notifications and per-user preferences
-- ---------------------------------------------------------------------------

create table public.notifications (
  id          uuid primary key default gen_random_uuid(),
  user_id     uuid not null references public.profiles (id) on delete cascade,
  kind        public.notification_kind not null,
  asset_id    uuid references public.assets (id) on delete cascade,
  body        text not null,
  read_at     timestamptz,
  created_at  timestamptz not null default now()
);

create index notifications_user_idx on public.notifications (user_id, created_at desc);

create table public.user_preferences (
  user_id            uuid primary key references public.profiles (id) on delete cascade,
  queue_view         text not null default 'table' check (queue_view in ('table', 'board')),
  library_layout     text not null default 'grid'  check (library_layout in ('grid', 'list')),
  sidebar_collapsed  jsonb not null default '{}'::jsonb,   -- {"default": false, "workspace": true}
  text_size          text not null default 'compact' check (text_size in ('compact', 'comfortable')),
  updated_at         timestamptz not null default now()
);

create table public.saved_views (
  id          uuid primary key default gen_random_uuid(),
  user_id     uuid not null references public.profiles (id) on delete cascade,
  name        text not null,
  filters     jsonb not null default '{}'::jsonb,
  created_at  timestamptz not null default now(),
  unique (user_id, name)
);

-- =============================================================================
-- Permission helpers
-- =============================================================================

-- Roles of the signed-in user (active users only).
create or replace function public.my_roles()
returns public.app_role[]
language sql stable security definer set search_path = ''
as $$
  select coalesce(array_agg(ur.role), '{}')
  from public.user_roles ur
  join public.profiles p on p.id = ur.user_id
  where ur.user_id = auth.uid() and p.active;
$$;

-- Best scope the signed-in user holds for a permission across all their roles.
create or replace function public.my_scope(perm text)
returns public.perm_scope
language sql stable security definer set search_path = ''
as $$
  select coalesce(max(rp.scope), 'none'::public.perm_scope)
  from public.role_permissions rp
  where rp.permission_key = perm
    and rp.role = any (public.my_roles());
$$;

-- Is the signed-in user the owner, the assignee, or (for affiliates) the
-- affiliate behind this asset?
create or replace function public.is_mine(p_asset_id uuid)
returns boolean
language sql stable security definer set search_path = ''
as $$
  select exists (
    select 1
    from public.assets a
    left join public.reviews r on r.version_id = a.current_version_id
    left join public.profiles me on me.id = auth.uid()
    where a.id = p_asset_id
      and (
        a.owner_id = auth.uid()
        or r.assignee_id = auth.uid()
        or (a.affiliate_id is not null and a.affiliate_id = me.affiliate_id)
      )
  );
$$;

-- Can the signed-in user do `perm` on this asset? (allowed, or own + it's theirs)
create or replace function public.can(perm text, p_asset_id uuid default null)
returns boolean
language plpgsql stable security definer set search_path = ''
as $$
declare
  s public.perm_scope := public.my_scope(perm);
begin
  if s = 'allowed' then return true; end if;
  if s = 'own' and p_asset_id is not null then return public.is_mine(p_asset_id); end if;
  return false;
end;
$$;

-- Internal: write an audit event. Only callable from definer functions/triggers.
create or replace function public.write_audit(
  p_action text, p_asset_id uuid, p_version_id uuid,
  p_target text default null, p_before jsonb default null, p_after jsonb default null
) returns void
language plpgsql security definer set search_path = ''
as $$
begin
  insert into public.audit_events (asset_id, version_id, actor_id, actor_roles, action, target, before, after)
  values (p_asset_id, p_version_id, auth.uid(), public.my_roles(), p_action, p_target, p_before, p_after);
end;
$$;

revoke execute on function public.write_audit(text, uuid, uuid, text, jsonb, jsonb) from public, anon, authenticated;

-- =============================================================================
-- Hard-rule triggers
-- =============================================================================

-- updated_at bookkeeping
create or replace function public.touch_updated_at()
returns trigger language plpgsql set search_path = ''
as $$
begin
  new.updated_at := now();
  return new;
end;
$$;

create trigger assets_touch before update on public.assets
  for each row execute function public.touch_updated_at();

-- ---- Append-only / immutable tables ----------------------------------------

create or replace function public.forbid_change()
returns trigger language plpgsql set search_path = ''
as $$
begin
  raise exception '% rows are immutable (%)', tg_table_name, tg_op
    using errcode = 'check_violation';
end;
$$;

create trigger audit_events_append_only
  before update or delete on public.audit_events
  for each row execute function public.forbid_change();

create trigger asset_versions_immutable
  before update or delete on public.asset_versions
  for each row execute function public.forbid_change();

create trigger version_disclosures_immutable
  before update or delete on public.version_disclosures
  for each row execute function public.forbid_change();

-- ---- New version: number it, point the asset at it, open a review -----------

create or replace function public.asset_versions_before_insert()
returns trigger language plpgsql security definer set search_path = ''
as $$
begin
  select coalesce(max(version), 0) + 1 into new.version
  from public.asset_versions where asset_id = new.asset_id;
  if new.submitted_by is null then new.submitted_by := auth.uid(); end if;
  return new;
end;
$$;

create trigger asset_versions_number
  before insert on public.asset_versions
  for each row execute function public.asset_versions_before_insert();

create or replace function public.asset_versions_after_insert()
returns trigger language plpgsql security definer set search_path = ''
as $$
declare
  a public.assets;
  prev public.reviews;
  rid uuid;
  cat public.product_category;
begin
  select * into a from public.assets where id = new.asset_id;
  select category into cat from public.products where id = a.product_id;

  -- An earlier version still in review is superseded by this one.
  select r.* into prev from public.reviews r where r.version_id = a.current_version_id;
  if found and prev.stage not in ('locked', 'published', 'expired', 'withdrawn', 'superseded') then
    update public.reviews set stage = 'superseded', stage_entered_at = now() where id = prev.id;
  end if;

  update public.assets set current_version_id = new.id where id = new.asset_id;

  -- Minor edits and renewals start at lower risk; triage can change it.
  insert into public.reviews (asset_id, version_id, risk_tier)
  values (
    new.asset_id, new.id,
    case
      when new.change_type in ('minor', 'renewal') then
        case when a.affiliate_id is null then 'low' else 'standard' end
      when cat = 'mortgage_prequal' or a.affiliate_id is not null or new.change_type = 'new' then 'high'
      else 'standard'
    end::public.risk_tier
  )
  returning id into rid;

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
  return new;
end;
$$;

create trigger asset_versions_open_review
  after insert on public.asset_versions
  for each row execute function public.asset_versions_after_insert();

-- ---- Reviews: stage transitions, triage, sign-off rules ----------------------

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
    if uid is not null and not public.can('review.triage', new.asset_id) then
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

create trigger reviews_guard
  before update on public.reviews
  for each row execute function public.reviews_guard();

create or replace function public.reviews_audit()
returns trigger language plpgsql security definer set search_path = ''
as $$
begin
  if new.stage is distinct from old.stage then
    perform public.write_audit('review.stage', new.asset_id, new.version_id, new.stage::text,
      jsonb_build_object('stage', old.stage), jsonb_build_object('stage', new.stage, 'reason', new.escalation_reason));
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

create trigger reviews_audit
  after update on public.reviews
  for each row execute function public.reviews_audit();

-- ---- Checklist items --------------------------------------------------------

create or replace function public.checklist_guard()
returns trigger language plpgsql security definer set search_path = ''
as $$
declare
  r public.reviews;
  submitter uuid;
begin
  -- Only the result and note may change; the snapshot is fixed.
  if (new.review_id, new.template_item_id, new.code, new.title, new.guidance, new.is_blocker)
     is distinct from (old.review_id, old.template_item_id, old.code, old.title, old.guidance, old.is_blocker) then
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

create trigger checklist_guard
  before update on public.review_checklist_items
  for each row execute function public.checklist_guard();

create or replace function public.checklist_audit()
returns trigger language plpgsql security definer set search_path = ''
as $$
declare
  r public.reviews;
begin
  if new.result is distinct from old.result then
    select * into r from public.reviews where id = new.review_id;
    perform public.write_audit('checklist.' || new.result::text, r.asset_id, r.version_id, new.code,
      jsonb_build_object('result', old.result), jsonb_build_object('result', new.result, 'note', new.note));
  end if;
  return new;
end;
$$;

create trigger checklist_audit
  after update on public.review_checklist_items
  for each row execute function public.checklist_audit();

-- ---- Comments: audit + mention notifications -------------------------------

create or replace function public.comments_after_insert()
returns trigger language plpgsql security definer set search_path = ''
as $$
declare
  t text;
begin
  select title into t from public.assets where id = new.asset_id;
  perform public.write_audit('comment.create', new.asset_id, new.version_id, new.id::text);
  insert into public.notifications (user_id, kind, asset_id, body)
  select m, 'mention', new.asset_id, 'You were mentioned on ' || t
  from unnest(new.mentions) as m
  where m <> new.author_id;
  return new;
end;
$$;

create trigger comments_after_insert
  after insert on public.comments
  for each row execute function public.comments_after_insert();

-- Only resolution fields may change after posting.
create or replace function public.comments_guard()
returns trigger language plpgsql set search_path = ''
as $$
begin
  if (new.body, new.author_id, new.asset_id, new.version_id, new.parent_id, new.checklist_item_id, new.anchor)
     is distinct from (old.body, old.author_id, old.asset_id, old.version_id, old.parent_id, old.checklist_item_id, old.anchor) then
    raise exception 'Comments cannot be edited after posting; reply instead';
  end if;
  if new.resolved_at is distinct from old.resolved_at then
    new.resolved_by := case when new.resolved_at is null then null else auth.uid() end;
  else
    new.resolved_by := old.resolved_by;
  end if;
  return new;
end;
$$;

create trigger comments_guard
  before update on public.comments
  for each row execute function public.comments_guard();

-- ---- Permission matrix: fixed rules + audit ---------------------------------

create or replace function public.role_permissions_guard()
returns trigger language plpgsql security definer set search_path = ''
as $$
declare
  rule text;
begin
  select reason into rule from public.fixed_permission_rules
  where role = new.role and permission_key = new.permission_key;
  if rule is not null and new.scope <> 'none' then
    raise exception 'Fixed rule: %', rule using errcode = 'check_violation';
  end if;
  new.updated_at := now();
  new.updated_by := coalesce(auth.uid(), new.updated_by);
  return new;
end;
$$;

create trigger role_permissions_guard
  before insert or update on public.role_permissions
  for each row execute function public.role_permissions_guard();

create or replace function public.role_permissions_audit()
returns trigger language plpgsql security definer set search_path = ''
as $$
begin
  if tg_op = 'UPDATE' and new.scope is not distinct from old.scope then return new; end if;
  perform public.write_audit(
    case when tg_op = 'INSERT' or new.scope > old.scope then 'permission.granted' else 'permission.revoked' end,
    null, null, new.role::text || ':' || new.permission_key,
    case when tg_op = 'UPDATE' then jsonb_build_object('scope', old.scope) end,
    jsonb_build_object('scope', new.scope)
  );
  return new;
end;
$$;

create trigger role_permissions_audit
  after insert or update on public.role_permissions
  for each row execute function public.role_permissions_audit();

create or replace function public.user_roles_audit()
returns trigger language plpgsql security definer set search_path = ''
as $$
begin
  if tg_op = 'INSERT' then
    perform public.write_audit('user.role_granted', null, null, new.user_id::text || ':' || new.role, null, null);
    return new;
  end if;
  perform public.write_audit('user.role_revoked', null, null, old.user_id::text || ':' || old.role, null, null);
  return old;
end;
$$;

create trigger user_roles_audit
  after insert or delete on public.user_roles
  for each row execute function public.user_roles_audit();

-- ---- New auth user → profile ----------------------------------------------

create or replace function public.handle_new_user()
returns trigger language plpgsql security definer set search_path = ''
as $$
begin
  insert into public.profiles (id, full_name, email)
  values (new.id, coalesce(new.raw_user_meta_data ->> 'full_name', split_part(new.email, '@', 1)), new.email)
  on conflict (id) do nothing;
  insert into public.user_preferences (user_id) values (new.id) on conflict do nothing;
  return new;
end;
$$;

create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function public.handle_new_user();

-- =============================================================================
-- Promo expiry alerts (call daily; schedule with pg_cron or a Vercel cron)
-- =============================================================================

create or replace function public.enqueue_promo_expiry_alerts(days_ahead int default 14)
returns int
language plpgsql security definer set search_path = ''
as $$
declare
  n int;
begin
  insert into public.notifications (user_id, kind, asset_id, body)
  select a.owner_id, 'promo_expiring', a.id,
         a.title || ': promo ends ' || to_char(a.promo_end, 'DD Mon YYYY') || ' — pull or renew'
  from public.assets a
  join public.reviews r on r.version_id = a.current_version_id
  where r.stage in ('locked', 'published')
    and a.promo_end between current_date and current_date + days_ahead
    and not exists (
      select 1 from public.notifications n
      where n.asset_id = a.id and n.kind = 'promo_expiring' and n.created_at > now() - interval '7 days'
    );
  get diagnostics n = row_count;
  return n;
end;
$$;

revoke execute on function public.enqueue_promo_expiry_alerts(int) from public, anon, authenticated;

-- =============================================================================
-- Queue view: one row per asset with its current review
-- =============================================================================

create view public.asset_queue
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
     and r.stage in ('locked', 'published'))                                   as promo_expiring
from public.assets a
join public.products p        on p.id = a.product_id
join public.asset_versions v  on v.id = a.current_version_id
join public.reviews r         on r.version_id = v.id;

-- =============================================================================
-- Row-level security
-- =============================================================================

alter table public.affiliates              enable row level security;
alter table public.profiles                enable row level security;
alter table public.user_roles              enable row level security;
alter table public.permissions             enable row level security;
alter table public.role_permissions        enable row level security;
alter table public.fixed_permission_rules  enable row level security;
alter table public.products                enable row level security;
alter table public.assets                  enable row level security;
alter table public.asset_versions          enable row level security;
alter table public.reviews                 enable row level security;
alter table public.checklist_templates     enable row level security;
alter table public.checklist_template_items enable row level security;
alter table public.review_checklist_items  enable row level security;
alter table public.disclosure_kinds        enable row level security;
alter table public.version_disclosures     enable row level security;
alter table public.comments                enable row level security;
alter table public.audit_events            enable row level security;
alter table public.notifications           enable row level security;
alter table public.user_preferences        enable row level security;
alter table public.saved_views             enable row level security;

-- Reference data: any signed-in user can read.
create policy "read" on public.affiliates             for select to authenticated using (true);
create policy "read" on public.permissions            for select to authenticated using (true);
create policy "read" on public.role_permissions       for select to authenticated using (true);
create policy "read" on public.fixed_permission_rules for select to authenticated using (true);
create policy "read" on public.products               for select to authenticated using (true);
create policy "read" on public.checklist_templates    for select to authenticated using (true);
create policy "read" on public.checklist_template_items for select to authenticated using (true);
create policy "read" on public.disclosure_kinds       for select to authenticated using (true);
create policy "read" on public.profiles               for select to authenticated using (true);
create policy "read" on public.user_roles             for select to authenticated using (true);

-- Admins manage users, roles and the permission matrix.
-- Profiles are admin-managed: a user editing their own affiliate_id would gain
-- "own" access to that affiliate's assets.
create policy "admin write" on public.profiles for update to authenticated
  using (public.can('admin.permissions')) with check (public.can('admin.permissions'));
create policy "admin insert" on public.user_roles for insert to authenticated with check (public.can('admin.permissions'));
create policy "admin delete" on public.user_roles for delete to authenticated using (public.can('admin.permissions'));
create policy "admin write" on public.role_permissions for update to authenticated
  using (public.can('admin.permissions')) with check (public.can('admin.permissions'));
create policy "admin write" on public.affiliates for all to authenticated
  using (public.can('admin.permissions')) with check (public.can('admin.permissions'));

-- Template editors manage checklist templates and disclosure kinds.
create policy "editor write" on public.checklist_templates for all to authenticated
  using (public.can('template.edit')) with check (public.can('template.edit'));
create policy "editor write" on public.checklist_template_items for all to authenticated
  using (public.can('template.edit')) with check (public.can('template.edit'));
create policy "editor write" on public.disclosure_kinds for all to authenticated
  using (public.can('template.edit')) with check (public.can('template.edit'));

-- Assets: visible per asset.view (own = owner / assignee / your affiliate).
create policy "view" on public.assets for select to authenticated
  using (public.can('asset.view', id) or owner_id = auth.uid());
create policy "submit" on public.assets for insert to authenticated
  with check (owner_id = auth.uid() and public.my_scope('asset.submit') <> 'none');
create policy "owner edit" on public.assets for update to authenticated
  using (owner_id = auth.uid() or public.can('review.triage', id))
  with check (owner_id = auth.uid() or public.can('review.triage', id));

create policy "view" on public.asset_versions for select to authenticated
  using (public.can('asset.view', asset_id));
create policy "submit" on public.asset_versions for insert to authenticated
  with check (public.can('asset.submit', asset_id) and submitted_by = auth.uid());

create policy "view" on public.version_disclosures for select to authenticated
  using (exists (select 1 from public.asset_versions v where v.id = version_id and public.can('asset.view', v.asset_id)));
create policy "submit" on public.version_disclosures for insert to authenticated
  with check (exists (
    select 1 from public.asset_versions v
    where v.id = version_id and v.submitted_by = auth.uid()
      and v.created_at > now() - interval '1 hour'   -- disclosures are added with the version
  ));

-- Reviews: readable with the asset; updates go through reviews_guard, which
-- checks the specific permission for each transition.
create policy "view" on public.reviews for select to authenticated
  using (public.can('asset.view', asset_id));
create policy "act" on public.reviews for update to authenticated
  using (public.can('asset.view', asset_id)) with check (public.can('asset.view', asset_id));

create policy "view" on public.review_checklist_items for select to authenticated
  using (exists (select 1 from public.reviews r where r.id = review_id and public.can('asset.view', r.asset_id)));
create policy "complete" on public.review_checklist_items for update to authenticated
  using (exists (select 1 from public.reviews r where r.id = review_id and public.can('checklist.complete', r.asset_id)))
  with check (exists (select 1 from public.reviews r where r.id = review_id and public.can('checklist.complete', r.asset_id)));

create policy "view" on public.comments for select to authenticated
  using (public.can('asset.view', asset_id));
create policy "post" on public.comments for insert to authenticated
  with check (author_id = auth.uid() and public.can('comment.create', asset_id));
create policy "resolve" on public.comments for update to authenticated
  using (public.can('comment.create', asset_id)) with check (public.can('comment.create', asset_id));

-- Audit trail: read-only, for audit.export holders (and the asset's own people).
-- No insert/update/delete policies: only definer triggers write here.
create policy "read" on public.audit_events for select to authenticated
  using (
    public.can('audit.export')
    or (asset_id is not null and public.can('asset.view', asset_id) and public.my_scope('audit.export') <> 'none')
  );

-- Personal data.
create policy "own read" on public.notifications for select to authenticated using (user_id = auth.uid());
create policy "own update" on public.notifications for update to authenticated using (user_id = auth.uid()) with check (user_id = auth.uid());
create policy "own" on public.user_preferences for all to authenticated using (user_id = auth.uid()) with check (user_id = auth.uid());
create policy "own" on public.saved_views for all to authenticated using (user_id = auth.uid()) with check (user_id = auth.uid());

-- Nobody but definer functions writes the audit trail.
revoke insert, update, delete on public.audit_events from anon, authenticated;

-- =============================================================================
-- Storage: private bucket for asset files, path = <asset_id>/v<version>/<file>
-- =============================================================================

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('asset-files', 'asset-files', false, 52428800,
        array['application/pdf', 'image/png', 'image/jpeg', 'text/html'])
on conflict (id) do nothing;

create policy "asset files: view" on storage.objects for select to authenticated
  using (bucket_id = 'asset-files' and public.can('asset.view', ((storage.foldername(name))[1])::uuid));

create policy "asset files: upload" on storage.objects for insert to authenticated
  with check (bucket_id = 'asset-files' and public.can('asset.submit', ((storage.foldername(name))[1])::uuid));
