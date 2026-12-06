-- =============================================================================
-- Common pitfalls: mistakes reviewers keep catching, tied to a checklist item.
--
-- * Reviewers (pitfall.propose) propose one from a failed checklist item; it
--   starts pending.
-- * A principal or admin (pitfall.approve) approves, rejects, rewords or
--   retires it. Nobody approves a pitfall they proposed.
-- * Active pitfalls are readable by everyone signed in: submitters see them as
--   tips, and the AI pre-check is told to look for them.
-- * "Seen again" on a later failure adds a sighting; the count orders them.
-- * Every change is audited.
-- =============================================================================

create type public.pitfall_status as enum ('pending', 'active', 'rejected', 'retired');

create table public.pitfalls (
  id                uuid primary key default gen_random_uuid(),
  template_item_id  uuid not null references public.checklist_template_items (id) on delete cascade,
  title             text not null check (char_length(btrim(title)) between 3 and 120),
  -- What to look for, written as an instruction ("Put the go-to APR next to the intro offer").
  guidance          text not null check (char_length(btrim(guidance)) between 10 and 600),
  -- Optional wording from a real failing asset.
  example           text check (example is null or char_length(example) <= 400),
  status            public.pitfall_status not null default 'pending',
  -- The failed checklist item it was proposed from.
  source_item_id    uuid references public.review_checklist_items (id) on delete set null,
  proposed_by       uuid not null default auth.uid() references public.profiles (id),
  proposed_at       timestamptz not null default now(),
  decided_by        uuid references public.profiles (id),
  decided_at        timestamptz,
  decision_note     text,
  updated_at        timestamptz not null default now()
);
create index pitfalls_item_idx on public.pitfalls (template_item_id) where status = 'active';
create index pitfalls_pending_idx on public.pitfalls (proposed_at) where status = 'pending';

create table public.pitfall_sightings (
  pitfall_id         uuid not null references public.pitfalls (id) on delete cascade,
  checklist_item_id  uuid not null references public.review_checklist_items (id) on delete cascade,
  seen_by            uuid not null default auth.uid() references public.profiles (id),
  seen_at            timestamptz not null default now(),
  primary key (pitfall_id, checklist_item_id)
);

-- What each pre-check was told to look for.
alter table public.ai_prechecks add column pitfall_ids uuid[] not null default '{}';

-- ---------------------------------------------------------------------------
-- Permissions: reviewers, legal and principals propose; principals and admins approve.
-- ---------------------------------------------------------------------------
update public.permissions set sort_order = sort_order + 2 where grp = 'audit_admin';
insert into public.permissions (key, name, grp, sort_order) values
  ('pitfall.propose', 'Propose common pitfalls', 'review', 14),
  ('pitfall.approve', 'Approve common pitfalls', 'review', 15);

alter table public.role_permissions disable trigger role_permissions_audit;
insert into public.role_permissions (role, permission_key, scope)
select r, p, case
    when p = 'pitfall.propose' and r in ('reviewer', 'legal', 'principal') then 'allowed'
    when p = 'pitfall.approve' and r in ('principal', 'admin') then 'allowed'
    else 'none' end::public.perm_scope
from unnest(enum_range(null::public.app_role)) r
cross join unnest(array['pitfall.propose', 'pitfall.approve']) p;
alter table public.role_permissions enable trigger role_permissions_audit;

-- ---------------------------------------------------------------------------
-- Rules
-- ---------------------------------------------------------------------------
create or replace function public.pitfalls_guard()
returns trigger
language plpgsql security definer set search_path = ''
as $$
declare
  src record;
begin
  if tg_op = 'INSERT' then
    -- Proposals start pending, by the person signed in, with no decision.
    new.status := 'pending';
    new.proposed_by := auth.uid();
    new.proposed_at := now();
    new.decided_by := null;
    new.decided_at := null;
    new.decision_note := null;
    new.title := btrim(new.title);
    new.guidance := btrim(new.guidance);
    new.example := nullif(btrim(coalesce(new.example, '')), '');
    if new.source_item_id is not null then
      select template_item_id, result into src from public.review_checklist_items where id = new.source_item_id;
      if src is null or src.result <> 'fail' then
        raise exception 'A pitfall comes from a failed checklist item.';
      end if;
      if src.template_item_id <> new.template_item_id then
        raise exception 'The pitfall must be for the same checklist item.';
      end if;
    end if;
    return new;
  end if;

  -- UPDATE (approvers only, by policy)
  if new.proposed_by <> old.proposed_by or new.proposed_at <> old.proposed_at
     or new.source_item_id is distinct from old.source_item_id or new.template_item_id <> old.template_item_id then
    raise exception 'Who proposed a pitfall, and from where, can''t be changed.';
  end if;
  if new.status <> old.status then
    if new.status = 'pending' then
      raise exception 'A decided pitfall can''t go back to pending.';
    end if;
    if old.status = 'pending' and old.proposed_by = auth.uid() then
      raise exception 'Separation of duties: you can''t decide on a pitfall you proposed.';
    end if;
    new.decided_by := auth.uid();
    new.decided_at := now();
  else
    new.decided_by := old.decided_by;
    new.decided_at := old.decided_at;
  end if;
  new.title := btrim(new.title);
  new.guidance := btrim(new.guidance);
  new.example := nullif(btrim(coalesce(new.example, '')), '');
  new.updated_at := now();
  return new;
end;
$$;

create trigger pitfalls_guard before insert or update on public.pitfalls
  for each row execute function public.pitfalls_guard();

create or replace function public.pitfalls_audit()
returns trigger
language plpgsql security definer set search_path = ''
as $$
declare
  item_code text;
  act text;
  src_asset uuid;
  src_version uuid;
begin
  if tg_op = 'DELETE' then
    select code into item_code from public.checklist_template_items where id = old.template_item_id;
    perform public.write_audit('pitfall.withdrawn', null, null, item_code || ': ' || old.title,
      jsonb_build_object('id', old.id, 'title', old.title, 'guidance', old.guidance), null);
    return old;
  end if;
  select code into item_code from public.checklist_template_items where id = new.template_item_id;
  if tg_op = 'INSERT' then
    act := 'pitfall.proposed';
    select r.asset_id, r.version_id into src_asset, src_version
      from public.review_checklist_items i join public.reviews r on r.id = i.review_id
      where i.id = new.source_item_id;
  elsif new.status <> old.status then
    act := case new.status when 'active' then 'pitfall.approved' when 'rejected' then 'pitfall.rejected' else 'pitfall.retired' end;
  else
    act := 'pitfall.edited';
  end if;
  perform public.write_audit(
    act, src_asset, src_version, item_code || ': ' || new.title,
    case when tg_op = 'UPDATE' then jsonb_build_object('status', old.status, 'title', old.title, 'guidance', old.guidance, 'example', old.example) end,
    jsonb_build_object('id', new.id, 'status', new.status, 'title', new.title, 'guidance', new.guidance, 'example', new.example, 'note', new.decision_note)
  );
  return new;
end;
$$;

create trigger pitfalls_audit after insert or update or delete on public.pitfalls
  for each row execute function public.pitfalls_audit();

create or replace function public.pitfall_sightings_guard()
returns trigger
language plpgsql security definer set search_path = ''
as $$
declare
  it record;
  pf record;
begin
  new.seen_by := auth.uid();
  new.seen_at := now();
  select template_item_id, result into it from public.review_checklist_items where id = new.checklist_item_id;
  select template_item_id, status into pf from public.pitfalls where id = new.pitfall_id;
  if it is null or it.result <> 'fail' then raise exception 'Only a failed checklist item can be a sighting.'; end if;
  if pf is null or pf.status not in ('pending', 'active') then raise exception 'That pitfall isn''t open.'; end if;
  if pf.template_item_id <> it.template_item_id then raise exception 'That pitfall is for a different checklist item.'; end if;
  return new;
end;
$$;

create trigger pitfall_sightings_guard before insert on public.pitfall_sightings
  for each row execute function public.pitfall_sightings_guard();

-- The proposal itself counts as the first sighting.
create or replace function public.pitfalls_first_sighting()
returns trigger
language plpgsql security definer set search_path = ''
as $$
begin
  if new.source_item_id is not null then
    insert into public.pitfall_sightings (pitfall_id, checklist_item_id, seen_by)
    values (new.id, new.source_item_id, new.proposed_by)
    on conflict do nothing;
  end if;
  return new;
end;
$$;

create trigger pitfalls_first_sighting after insert on public.pitfalls
  for each row execute function public.pitfalls_first_sighting();

-- ---------------------------------------------------------------------------
-- Access
-- ---------------------------------------------------------------------------
alter table public.pitfalls enable row level security;
alter table public.pitfall_sightings enable row level security;

create policy "read active" on public.pitfalls for select to authenticated
  using (status = 'active' or public.can('pitfall.propose') or public.can('pitfall.approve'));
create policy "propose" on public.pitfalls for insert to authenticated
  with check (public.can('pitfall.propose'));
create policy "decide" on public.pitfalls for update to authenticated
  using (public.can('pitfall.approve')) with check (public.can('pitfall.approve'));
-- A proposer can withdraw their own pending proposal.
create policy "withdraw" on public.pitfalls for delete to authenticated
  using (status = 'pending' and proposed_by = auth.uid());

create policy "read" on public.pitfall_sightings for select to authenticated
  using (public.can('pitfall.propose') or public.can('pitfall.approve'));
create policy "add" on public.pitfall_sightings for insert to authenticated
  with check (public.can('pitfall.propose'));

-- How often each pitfall has been seen (readable wherever the pitfall is).
create view public.pitfall_stats with (security_invoker = true) as
  select p.id, count(s.checklist_item_id)::int as seen
  from public.pitfalls p left join public.pitfall_sightings s on s.pitfall_id = p.id
  group by p.id;
