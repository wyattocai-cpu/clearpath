-- =============================================================================
-- Clearpath demo data: 15 users across all 7 roles and 30 assets across every
-- workflow stage. Matches the wireframe mock data (src/lib/mock-data.ts).
--
-- Every review is walked through the workflow *as the real people* (by setting
-- the JWT subject), so the permission checks, triggers and audit trail run
-- exactly as they will in the app. Re-running is a no-op once AST-2041 exists.
--
-- Demo users have no password, so nobody can sign in as them until passwords
-- or SSO are set up deliberately.
-- =============================================================================

-- ---------------------------------------------------------------------------
-- Users (auth.users → profiles via the on_auth_user_created trigger)
-- ---------------------------------------------------------------------------

insert into auth.users (
  instance_id, id, aud, role, email, encrypted_password, email_confirmed_at,
  raw_app_meta_data, raw_user_meta_data, created_at, updated_at,
  confirmation_token, recovery_token, email_change_token_new, email_change
)
select '00000000-0000-0000-0000-000000000000', gen_random_uuid(), 'authenticated', 'authenticated',
       u.email, '', now(), '{"provider":"email","providers":["email"]}'::jsonb,
       jsonb_build_object('full_name', u.full_name), now(), now(), '', '', '', ''
from (values
  ('marcus.lee@clearpath.example',     'Marcus Lee'),
  ('priya.nair@clearpath.example',     'Priya Nair'),
  ('elena.ruiz@clearpath.example',     'Elena Ruiz'),
  ('r.okafor@clearpath.example',       'R. Okafor'),
  ('a.brennan@clearpath.example',      'A. Brennan'),
  ('sam.chen@clearpath.example',       'Sam Chen'),
  ('jules.ortiz@clearpath.example',    'Jules Ortiz'),
  ('dana.whitfield@clearpath.example', 'Dana Whitfield'),
  ('tom.reyes@clearpath.example',      'Tom Reyes'),
  ('hannah.lowe@clearpath.example',    'Hannah Lowe'),
  ('nina.patel@clearpath.example',     'Nina Patel'),
  ('omar.haddad@clearpath.example',    'Omar Haddad'),
  ('kate@lendcompare.example',         'Kate Lin'),
  ('ivy@lendcompare.example',          'Ivy Moss'),
  ('ben@cardscout.example',            'Ben Ford')
) as u (email, full_name)
where not exists (select 1 from auth.users x where x.email = u.email);

insert into public.user_roles (user_id, role)
select p.id, r.role::public.app_role
from (values
  ('marcus.lee@clearpath.example', 'reviewer'), ('priya.nair@clearpath.example', 'reviewer'),
  ('elena.ruiz@clearpath.example', 'reviewer'), ('r.okafor@clearpath.example', 'legal'),
  ('a.brennan@clearpath.example', 'principal'), ('sam.chen@clearpath.example', 'brand'),
  ('jules.ortiz@clearpath.example', 'admin'),   ('dana.whitfield@clearpath.example', 'submitter'),
  ('tom.reyes@clearpath.example', 'submitter'), ('hannah.lowe@clearpath.example', 'submitter'),
  ('nina.patel@clearpath.example', 'submitter'), ('omar.haddad@clearpath.example', 'submitter'),
  ('kate@lendcompare.example', 'affiliate'),    ('ivy@lendcompare.example', 'affiliate'),
  ('ben@cardscout.example', 'affiliate')
) as r (email, role)
join public.profiles p on p.email = r.email
on conflict do nothing;

update public.profiles set affiliate_id = (select id from public.affiliates where name = 'LendCompare')
where email in ('kate@lendcompare.example', 'ivy@lendcompare.example');
update public.profiles set affiliate_id = (select id from public.affiliates where name = 'CardScout')
where email = 'ben@cardscout.example';
update public.profiles set active = false where email = 'omar.haddad@clearpath.example';

-- ---------------------------------------------------------------------------
-- Assets
-- ---------------------------------------------------------------------------

create temporary table demo_assets (
  code text, title text, product text, channel public.channel, affiliate text,
  owner text, reviewer text, target public.workflow_stage, risk public.risk_tier,
  versions int, promo_start_off int, promo_end_off int, due_off int, age_hours int,
  escalation_reason text
);

-- owner / reviewer are first names; offsets are days from today.
insert into demo_assets values
  ('AST-2041', 'Spring Balance Transfer email',        'clearpath-rewards', 'email',          null,          'dana',   'marcus', 'checklist_review',  'high',     3,   27,  131,  6,   48, null),
  ('AST-2038', '0% Intro APR display banner',          'clearpath-rewards', 'display',        null,          'tom',    'priya',  'triage',            'high',     1,   27,  131,  7,   24, null),
  ('AST-2033', 'Debt consolidation landing page',      'clearpath-flex',    'web',            null,          'dana',   'elena',  'revisions',         'standard', 4, null, null,  4,  144, null),
  ('AST-2029', 'Prequalify in 2 minutes — SMS',        'clearpath-home-ca', 'sms',            null,          'hannah', 'marcus', 'escalation',        'high',     2, null, null,  5,   96, '"Prequalify in 2 minutes" may read as a commitment to lend. Needs Legal''s view on CA wording.'),
  ('AST-2026', 'Affiliate comparison table copy',      'clearpath-flex',    'affiliate_page', 'LendCompare', 'kate',   'marcus', 'checklist_review',  'high',     1, null, null,  6,   72, null),
  ('AST-2022', 'Holiday cash-back social post',        'clearpath-rewards', 'social',         null,          'nina',   'priya',  'principal_signoff', 'low',      2,   -4,   26, 10,   24, null),
  ('AST-2019', 'Rate-drop retargeting email',          'clearpath-home-ca', 'email',          null,          'tom',    'elena',  'submitted',         'standard', 5, null, null, 11,    5, null),
  ('AST-2014', 'Direct mail: pre-approved offer',      'clearpath-flex',    'direct_mail',    null,          'hannah', 'priya',  'checklist_review',  'standard', 2, null, null,  8,   48, null),
  ('AST-2011', 'No annual fee search ad set',          'clearpath-rewards', 'display',        null,          'nina',   'marcus', 'triage',            'standard', 1, null, null, 10,   20, null),
  ('AST-2008', 'Home equity explainer video',          'clearpath-home-ca', 'video',          null,          'dana',   'marcus', 'checklist_review',  'high',     2, null, null,  3,  120, null),
  ('AST-2005', 'CardScout best-cards listing',         'clearpath-rewards', 'affiliate_page', 'CardScout',   'ben',    'elena',  'revisions',         'high',     3, null, null,  7,   80, null),
  ('AST-2003', 'Loan payoff calculator page',          'clearpath-flex',    'web',            null,          'tom',    'priya',  'principal_signoff', 'standard', 2, null, null,  5,   30, null),
  ('AST-1998', 'Fall rewards email',                   'clearpath-rewards', 'email',          null,          'dana',   'marcus', 'published',         'standard', 5,  -65,   12, null, 600, null),
  ('AST-1994', 'Holiday balance transfer email',       'clearpath-rewards', 'email',          null,          'nina',   'elena',  'locked',            'high',     2, null, null, null, 200, null),
  ('AST-1987', 'First-time buyer prequal page',        'clearpath-home-ca', 'web',            null,          'hannah', 'priya',  'published',         'high',     3, null, null, null, 900, null),
  ('AST-1979', 'LendCompare rate widget',              'clearpath-flex',    'affiliate_page', 'LendCompare', 'ivy',    'marcus', 'published',         'standard', 2,  -65,   13, null, 1200, null),
  ('AST-1966', 'Summer 0% purchase APR banner',        'clearpath-rewards', 'display',        null,          'tom',    'priya',  'expired',           'high',     4, -187,  -96, null, 3000, null),
  ('AST-1958', 'Refinance reminder SMS',               'clearpath-home-ca', 'sms',            null,          'hannah', 'elena',  'locked',            'standard', 1, null, null, null, 150, null),
  ('AST-2044', 'Balance transfer retargeting display', 'clearpath-rewards', 'display',        null,          'dana',   'marcus', 'submitted',         'high',     1, null, null,  9,    3, null),
  ('AST-2043', 'Flex loan short-form video ad',        'clearpath-flex',    'social',         null,          'nina',   'priya',  'triage',            'standard', 1, null, null,  8,   10, null),
  ('AST-2040', 'CardScout cash-back roundup',          'clearpath-rewards', 'affiliate_page', 'CardScout',   'ben',    'marcus', 'escalation',        'high',     2, null, null,  4,  110, 'Ranking puts Clearpath Rewards first without a disclosed methodology. Is this a paid placement claim?'),
  ('AST-2036', 'Mortgage rate alert email',            'clearpath-home-ca', 'email',          null,          'hannah', 'elena',  'checklist_review',  'high',     1, null, null,  5,   30, null),
  ('AST-2031', 'Personal loan search ads',             'clearpath-flex',    'display',        null,          'tom',    'elena',  'principal_signoff', 'standard', 1, null, null,  6,   40, null),
  ('AST-2024', 'Welcome series email #2',              'clearpath-rewards', 'email',          null,          'dana',   'priya',  'revisions',         'standard', 2, null, null,  3,   90, null),
  ('AST-1990', 'Spring home buying guide',             'clearpath-home-ca', 'web',            null,          'hannah', 'marcus', 'published',         'high',     2, null, null, null, 700, null),
  ('AST-1983', 'Rewards referral SMS',                 'clearpath-rewards', 'sms',            null,          'nina',   'priya',  'published',         'standard', 1,  -34,   10, null, 1000, null),
  ('AST-1975', 'LendCompare featured placement',       'clearpath-flex',    'affiliate_page', 'LendCompare', 'kate',   'elena',  'locked',            'high',     2, null, null, null, 160, null),
  ('AST-1970', 'Back-to-school 0% APR email',          'clearpath-rewards', 'email',          null,          'tom',    'marcus', 'expired',           'high',     3, -126,  -66, null, 2400, null),
  ('AST-1962', 'Debt payoff explainer video',          'clearpath-flex',    'video',          null,          'dana',   'priya',  'published',         'standard', 1, null, null, null, 1500, null),
  ('AST-1955', 'Home equity direct mail',              'clearpath-home-ca', 'direct_mail',    null,          'hannah', 'elena',  'published',         'high',     2, null, null, null, 1800, null);

-- Look up a demo user by first name.
create function pg_temp.uid_of(first_name text) returns uuid
language sql stable as $$
  select id from public.profiles where lower(split_part(full_name, ' ', 1)) = lower(first_name)
     or (first_name = 'okafor' and full_name = 'R. Okafor')
     or (first_name = 'brennan' and full_name = 'A. Brennan')
  limit 1
$$;

-- Act as a user: auth.uid() returns them, so triggers check their permissions.
create function pg_temp.act(u uuid) returns void
language sql as $$ select set_config('request.jwt.claim.sub', coalesce(u::text, ''), false) $$;

do $seed$
declare
  d demo_assets;
  aid uuid;
  vid uuid;
  rid uuid;
  owner_id uuid;
  reviewer_id uuid;
  triager uuid := pg_temp.uid_of('priya');
  legal uuid := pg_temp.uid_of('okafor');
  principal uuid := pg_temp.uid_of('brennan');
  admin uuid := pg_temp.uid_of('jules');
  v int;
  mime text;
  ext text;
  is_latest boolean;
  stage_rank int;
begin
  if exists (select 1 from public.assets where code = 'AST-2041') then
    raise notice 'Demo data already present; skipping.';
    return;
  end if;

  for d in select * from demo_assets loop
    owner_id := pg_temp.uid_of(d.owner);
    reviewer_id := pg_temp.uid_of(d.reviewer);
    -- If the reviewer would be the triager, use a different triager (separation isn't needed, but variety is).
    mime := case d.channel
      when 'display' then 'image/png' when 'social' then 'image/png'
      when 'direct_mail' then 'application/pdf' when 'video' then 'application/pdf'
      else 'text/html' end;
    ext := case mime when 'image/png' then 'png' when 'application/pdf' then 'pdf' else 'html' end;
    stage_rank := array_position(enum_range(null::public.workflow_stage), d.target);

    perform pg_temp.act(owner_id);
    insert into public.assets (code, title, product_id, channel, affiliate_id, owner_id, promo_start, promo_end)
    values (
      d.code, d.title,
      (select id from public.products where slug = d.product),
      d.channel,
      (select id from public.affiliates where name = d.affiliate),
      owner_id,
      current_date + d.promo_start_off,
      current_date + d.promo_end_off
    )
    returning id into aid;

    for v in 1 .. d.versions loop
      is_latest := v = d.versions;
      perform pg_temp.act(owner_id);
      insert into public.asset_versions
        (asset_id, version, storage_path, file_name, mime_type, file_size, content_hash,
         change_type, change_summary, submitted_by, created_at)
      values (
        aid, v,
        aid || '/v' || v || '/' || lower(replace(d.code, 'AST-', 'ast')) || '.' || ext,
        lower(regexp_replace(d.title, '[^a-zA-Z0-9]+', '-', 'g')) || '-v' || v || '.' || ext,
        mime, 180000 + v * 23117,
        encode(sha256(convert_to(d.code || ':v' || v, 'UTF8')), 'hex'),
        case when v = 1 then 'new' else 'material' end::public.change_type,
        case when v = 1 then 'Initial submission.' else 'Addressed reviewer comments from v' || (v - 1) || '.' end,
        owner_id,
        now() - make_interval(hours => d.age_hours + (d.versions - v) * 52)
      )
      returning id into vid;
      select id into rid from public.reviews where version_id = vid;

      -- Earlier versions: triaged, reviewed, changes requested.
      -- Latest version: walked to its target stage.
      if not is_latest or d.target <> 'submitted' then
        perform pg_temp.act(triager);
        update public.reviews set stage = 'triage', risk_tier = d.risk,
               due_date = current_date + coalesce(d.due_off, -10)
         where id = rid;
        if is_latest and d.target = 'triage' then
          update public.reviews set assignee_id = reviewer_id where id = rid;
          continue;
        end if;
        update public.reviews set stage = 'checklist_review', assignee_id = reviewer_id where id = rid;

        perform pg_temp.act(reviewer_id);
        -- Automated checks pass on their own.
        update public.review_checklist_items set result = 'pass'
         where review_id = rid and automation = 'auto';

        if not is_latest or d.target = 'revisions' then
          update public.review_checklist_items
             set result = 'fail', note = 'Fails: ' || lower(title) || '. Please correct and resubmit.'
           where id = (select id from public.review_checklist_items
                        where review_id = rid and is_blocker and automation <> 'auto'
                        order by sort_order limit 1);
          update public.reviews
             set stage = 'revisions',
                 revision_note = (select 'The ' || lower(title) || ' check fails. Fix it and upload a new version; the checklist has details.'
                                    from public.review_checklist_items where review_id = rid and result = 'fail' order by sort_order limit 1)
           where id = rid;
          continue;
        end if;

        if d.target = 'checklist_review' then
          if d.code = 'AST-2041' then
            update public.review_checklist_items set result = 'pass'
             where review_id = rid and code in ('TILA-3', 'UDAAP-1', 'UDAAP-2');
            update public.review_checklist_items set result = 'na' where review_id = rid and code = 'UDAAP-3';
            update public.review_checklist_items set result = 'fail',
                   note = 'Headline uses "0% intro APR" but the go-to APR only appears in the footer. Needs to sit next to the offer.'
             where review_id = rid and code = 'TILA-2';
            update public.review_checklist_items set result = 'fail',
                   note = 'Unsubscribe link points to a staging URL. Swap for the production preference center.'
             where review_id = rid and code = 'CANSPAM-1';
          else
            update public.review_checklist_items set result = 'pass'
             where review_id = rid and code like '%-1';
          end if;
          continue;
        end if;

        if d.target = 'escalation' then
          update public.reviews set stage = 'escalation', escalation_reason = d.escalation_reason where id = rid;
          perform pg_temp.act(triager);
          update public.reviews set assignee_id = legal where id = rid;
          continue;
        end if;

        -- principal_signoff and beyond: everything passes, hand to the principal.
        perform pg_temp.act(reviewer_id);
        update public.review_checklist_items set result = 'pass' where review_id = rid and result <> 'pass';
        update public.reviews set stage = 'principal_signoff', assignee_id = principal where id = rid;
        if d.target = 'principal_signoff' then continue; end if;

        perform pg_temp.act(principal);
        update public.reviews set stage = 'locked' where id = rid;
        if d.target = 'locked' then continue; end if;

        perform pg_temp.act(admin);
        update public.reviews set stage = 'published' where id = rid;
        if d.target = 'published' then continue; end if;

        update public.reviews set stage = 'expired' where id = rid;
      end if;
    end loop;
  end loop;

  perform pg_temp.act(null);
end
$seed$;

-- ---------------------------------------------------------------------------
-- Backdate how long each review has sat in its stage (drives Age / "stuck").
-- reviews_guard blocks edits to locked reviews, so lift it for this one fix-up.
-- ---------------------------------------------------------------------------

alter table public.reviews disable trigger reviews_guard;
update public.reviews r
   set stage_entered_at = now() - make_interval(hours => d.age_hours)
  from public.assets a
  join demo_assets d on d.code = a.code
 where r.version_id = a.current_version_id;
alter table public.reviews enable trigger reviews_guard;

-- ---------------------------------------------------------------------------
-- Comments on the Spring Balance Transfer email (pins + linked checklist items)
-- ---------------------------------------------------------------------------

do $comments$
declare
  aid uuid;
  vid uuid;
  rid uuid;
  marcus uuid := pg_temp.uid_of('marcus');
  dana uuid := pg_temp.uid_of('dana');
  sam uuid := pg_temp.uid_of('sam');
  c2 uuid;
begin
  select a.id, a.current_version_id into aid, vid from public.assets a where a.code = 'AST-2041';
  if aid is null or exists (select 1 from public.comments where asset_id = aid) then return; end if;
  select id into rid from public.reviews where version_id = vid;

  perform pg_temp.act(marcus);
  insert into public.comments (asset_id, version_id, author_id, body, checklist_item_id, anchor)
  values (aid, vid, marcus,
          'Headline uses "0% intro APR" but the go-to APR (21.24%–28.24% variable) only appears in the footer. Needs to sit next to the offer.',
          (select id from public.review_checklist_items where review_id = rid and code = 'TILA-2'),
          '{"x":0.70,"y":0.16,"w":0.25,"h":0.12}');
  insert into public.comments (asset_id, version_id, author_id, body, checklist_item_id, anchor, mentions)
  values (aid, vid, marcus,
          'Unsubscribe link points to a staging URL. Please swap for the production preference center. @Dana Whitfield',
          (select id from public.review_checklist_items where review_id = rid and code = 'CANSPAM-1'),
          '{"x":0.58,"y":0.94,"w":0.3,"h":0.04}', array[dana])
  returning id into c2;

  perform pg_temp.act(dana);
  insert into public.comments (asset_id, version_id, parent_id, author_id, body)
  values (aid, vid, c2, dana, 'Good catch, fixing in v4.');

  perform pg_temp.act(sam);
  insert into public.comments (asset_id, version_id, author_id, body)
  values (aid, vid, sam, 'Brand: CTA button colour is fine, but use sentence case: "See if you''re pre-qualified".');

  perform pg_temp.act(null);
end
$comments$;

-- Promo-expiry alerts for published assets ending within 14 days.
select public.enqueue_promo_expiry_alerts();

-- Next generated code continues after the demo range.
select setval('public.asset_code_seq', 2100);

drop table demo_assets;
