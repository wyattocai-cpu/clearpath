-- =============================================================================
-- Clearpath: MCP server support (see docs/mcp-design.md)
--
--   * MCP sessions are read-only, enforced here rather than only by the MCP
--     server offering no write tools: an MCP access token is a full Supabase
--     session, so whoever holds it could otherwise call the REST API directly.
--   * Every MCP tool call / resource read is logged to an append-only table,
--     written only through log_mcp_access().
--
-- How an MCP session is recognised: tokens issued by Supabase Auth's OAuth 2.1
-- server to a client carry a client_id claim; the web app's own sessions don't.
-- VERIFY once the OAuth server is enabled: decode an MCP token and confirm the
-- claim's name. If it differs, change is_mcp_session() only.
-- =============================================================================

create or replace function public.is_mcp_session()
returns boolean
language sql stable set search_path = ''
as $$
  select coalesce(auth.jwt() ->> 'client_id', '') <> '';
$$;

-- ---------------------------------------------------------------------------
-- Read-only: refuse every write made in an MCP session
-- ---------------------------------------------------------------------------
-- Statement-level triggers rather than RLS policies, because triggers also fire
-- for writes made inside security-definer functions (e.g. nudge_review()),
-- which bypass RLS.

create or replace function public.forbid_mcp_writes()
returns trigger language plpgsql set search_path = ''
as $$
begin
  if public.is_mcp_session() then
    raise exception 'Clearpath''s AI connection is read-only. Make changes in the Clearpath app.'
      using errcode = 'insufficient_privilege';
  end if;
  return null;
end;
$$;

do $$
declare
  t text;
begin
  for t in
    select c.relname
    from pg_class c
    join pg_namespace n on n.oid = c.relnamespace
    where n.nspname = 'public' and c.relkind in ('r', 'p')
  loop
    execute format(
      'create trigger mcp_read_only before insert or update or delete on public.%I
         for each statement execute function public.forbid_mcp_writes()', t);
  end loop;
end;
$$;
-- New tables need the same trigger: add it in their migration. The read-only
-- test in docs/mcp-design.md catches a table that was missed.

-- Storage: no uploads, overwrites or deletes from an MCP session. Restrictive
-- policies are ANDed with the existing ones, so the web app is unaffected.
create policy "mcp read-only: insert" on storage.objects as restrictive for insert to authenticated
  with check (not public.is_mcp_session());
create policy "mcp read-only: update" on storage.objects as restrictive for update to authenticated
  using (not public.is_mcp_session());
create policy "mcp read-only: delete" on storage.objects as restrictive for delete to authenticated
  using (not public.is_mcp_session());

-- ---------------------------------------------------------------------------
-- MCP access log
-- ---------------------------------------------------------------------------

create table public.mcp_access_log (
  id           bigint generated always as identity primary key,
  user_id      uuid not null references public.profiles (id),
  user_roles   public.app_role[] not null,           -- roles at the time, like audit_events
  client_id    text,                                 -- OAuth client (e.g. Claude)
  tool         text not null,                        -- 'get_asset', 'list_queue', 'resource:asset_file', ...
  arguments    jsonb not null default '{}',          -- the tool's inputs
  asset_ids    uuid[] not null default '{}',         -- every asset whose data was returned
  result_count int,
  outcome      text not null check (outcome in ('ok', 'forbidden', 'invalid', 'not_found', 'error')),
  created_at   timestamptz not null default now()
);
create index mcp_access_log_user_idx on public.mcp_access_log (user_id, created_at desc);
create index mcp_access_log_assets_idx on public.mcp_access_log using gin (asset_ids);

create trigger mcp_access_log_append_only
  before update or delete on public.mcp_access_log
  for each row execute function public.forbid_change();

alter table public.mcp_access_log enable row level security;

-- Readable by the people who can read the audit trail. No insert/update/delete
-- grants: rows are written only by log_mcp_access().
revoke all on public.mcp_access_log from anon, authenticated;
grant select on public.mcp_access_log to authenticated;
create policy "mcp access log: read" on public.mcp_access_log for select to authenticated
  using (public.can('audit.export'));

-- Called by the MCP route after each tool call, as the user. Identity comes
-- from the token, so nobody can write an entry for someone else.
create or replace function public.log_mcp_access(
  p_tool text,
  p_arguments jsonb,
  p_asset_ids uuid[],
  p_result_count int,
  p_outcome text
) returns void
language plpgsql security definer set search_path = ''
as $$
begin
  if auth.uid() is null then
    raise exception 'Sign in first' using errcode = 'insufficient_privilege';
  end if;
  insert into public.mcp_access_log (user_id, user_roles, client_id, tool, arguments, asset_ids, result_count, outcome)
  values (auth.uid(), public.my_roles(), auth.jwt() ->> 'client_id', p_tool,
          coalesce(p_arguments, '{}'), coalesce(p_asset_ids, '{}'), p_result_count, p_outcome);
end;
$$;

revoke execute on function public.log_mcp_access(text, jsonb, uuid[], int, text) from public, anon;
grant execute on function public.log_mcp_access(text, jsonb, uuid[], int, text) to authenticated;
