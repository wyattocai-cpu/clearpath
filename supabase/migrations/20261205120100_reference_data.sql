-- =============================================================================
-- Clearpath: reference data needed in every environment
-- (permission matrix, products, affiliates, checklist templates, disclosures).
-- Matches the permission matrix in docs/part-2-design.md.
-- =============================================================================

-- Seeding the matrix shouldn't flood the audit trail with "permission.granted".
alter table public.role_permissions disable trigger role_permissions_audit;

-- ---------------------------------------------------------------------------
-- Permissions
-- ---------------------------------------------------------------------------

insert into public.permissions (key, name, grp, sort_order) values
  ('asset.view',                'View queue & assets',              'assets',      1),
  ('asset.submit',              'Create submission / new version',  'assets',      2),
  ('asset.withdraw',            'Withdraw submission',              'assets',      3),
  ('asset.publish',             'Publish approved asset',           'assets',      4),
  ('asset.pull',                'Pull / expire published asset',    'assets',      5),
  ('review.triage',             'Triage (set risk tier, assign)',   'review',      6),
  ('checklist.complete',        'Complete checklist items',         'review',      7),
  ('comment.create',            'Comment',                          'review',      8),
  ('review.request_changes',    'Request changes',                  'review',      9),
  ('review.escalate',           'Escalate to legal',                'review',     10),
  ('review.resolve_escalation', 'Resolve escalation',               'review',     11),
  ('review.approve_brand',      'Brand approval',                   'review',     12),
  ('review.approve_final',      'Final sign-off (locks asset)',     'review',     13),
  ('audit.export',              'View & export audit trail',        'audit_admin', 14),
  ('template.edit',             'Edit checklist templates',         'audit_admin', 15),
  ('admin.permissions',         'Manage users & permissions',       'audit_admin', 16);

-- Matrix rows in role order: submitter, affiliate, reviewer, legal, principal, brand, admin.
-- A = allowed, O = own / assigned only, - = not allowed.
with matrix (permission_key, cells) as (values
  ('asset.view',                'OOAAAAA'),
  ('asset.submit',              'AO-----'),
  ('asset.withdraw',            'OO----A'),
  ('asset.publish',             'O-----A'),
  ('asset.pull',                'O--AA-A'),
  ('review.triage',             '--A-A-A'),
  ('checklist.complete',        '--OOO--'),
  ('comment.create',            'OOAAAA-'),
  ('review.request_changes',    '--OOOO-'),
  ('review.escalate',           '--O-O--'),
  ('review.resolve_escalation', '---O---'),
  ('review.approve_brand',      '-----O-'),
  ('review.approve_final',      '----O--'),
  ('audit.export',              '--AAA-A'),
  ('template.edit',             '---AA-A'),
  ('admin.permissions',         '------A')
),
roles (role, pos) as (values
  ('submitter'::public.app_role, 1), ('affiliate', 2), ('reviewer', 3), ('legal', 4),
  ('principal', 5), ('brand', 6), ('admin', 7)
)
insert into public.role_permissions (role, permission_key, scope)
select r.role, m.permission_key,
       case substr(m.cells, r.pos, 1) when 'A' then 'allowed' when 'O' then 'own' else 'none' end::public.perm_scope
from matrix m cross join roles r;

alter table public.role_permissions enable trigger role_permissions_audit;

-- Cells the fixed rules forbid granting.
insert into public.fixed_permission_rules (role, permission_key, reason) values
  ('admin',     'review.approve_final', 'Separation of duties: admins can''t give final sign-off'),
  ('submitter', 'review.approve_final', 'Separation of duties: submitters can''t approve their own work'),
  ('affiliate', 'review.approve_final', 'Separation of duties: affiliates can''t approve their own work'),
  ('reviewer',  'asset.submit',         'Separation of duties: reviewers can''t submit assets they review'),
  ('submitter', 'checklist.complete',   'Separation of duties: submitters can''t complete their own checklist');

-- ---------------------------------------------------------------------------
-- Products and affiliates
-- ---------------------------------------------------------------------------

insert into public.products (slug, name, category, state) values
  ('clearpath-rewards', 'Clearpath Rewards', 'credit_card',      null),
  ('clearpath-flex',    'Clearpath Flex',    'personal_loan',    null),
  ('clearpath-home-ca', 'Clearpath Home',    'mortgage_prequal', 'CA');

insert into public.affiliates (name) values ('LendCompare'), ('CardScout');

-- ---------------------------------------------------------------------------
-- Checklist templates (generated per asset from product, channel, affiliate)
-- ---------------------------------------------------------------------------

insert into public.checklist_templates (code, regulation, name, applies_products, applies_channels, affiliate_only, sort_order) values
  ('TILA',     'TILA',        'Truth in Lending',              array['credit_card', 'personal_loan']::public.product_category[], null, false, 1),
  ('CA-MTG',   'CA mortgage', 'California mortgage',           array['mortgage_prequal']::public.product_category[],            null, false, 1),
  ('UDAAP',    'UDAAP',       'Unfair, deceptive or abusive',  null, null, false, 2),
  ('CAN-SPAM', 'CAN-SPAM',    'Commercial email',              null, array['email']::public.channel[], false, 3),
  ('TCPA',     'TCPA',        'Texts and calls',               null, array['sms']::public.channel[],   false, 3),
  ('AFF',      'Affiliate',   'Affiliate marketing',           null, null, true,  4);

insert into public.checklist_template_items (template_id, code, title, guidance, is_blocker, automation, sort_order)
select t.id, i.code, i.title, i.guidance, i.is_blocker, i.automation::public.check_automation, i.sort_order
from (values
  ('TILA', 'TILA-1', 'APR stated wherever a rate is advertised', 'Any rate shown must be an APR, with equal or greater prominence than other rates.', true, 'auto', 1),
  ('TILA', 'TILA-2', 'Triggering terms carry full disclosure', '"0% intro APR" is a triggering term: the go-to APR and intro length must appear nearby.', true, 'manual', 2),
  ('TILA', 'TILA-3', 'Promo period and go-to rate disclosed', 'State the intro period length and the APR that applies after it ends.', false, 'manual', 3),
  ('TILA', 'TILA-4', 'Schumer box linked or included', 'Card solicitations must include or link the standard table of rates and fees.', false, 'auto', 4),
  ('TILA', 'TILA-5', 'Fees disclosed (balance transfer, annual)', 'Balance transfer fee must be stated as $ or % alongside the offer.', false, 'manual', 5),

  ('UDAAP', 'UDAAP-1', 'No misleading claims of approval', 'Avoid "guaranteed" or "pre-approved" unless a firm offer of credit applies.', true, 'manual', 1),
  ('UDAAP', 'UDAAP-2', 'Fine print not contradicting headline', 'Disclosures must clarify, not reverse, the main claim.', false, 'manual', 2),
  ('UDAAP', 'UDAAP-3', 'Comparisons are fair and current', 'Comparative claims need a dated, substantiated source.', false, 'manual', 3),
  ('UDAAP', 'UDAAP-4', 'Urgency claims are truthful', '"Limited time" requires a real end date.', false, 'manual', 4),
  ('UDAAP', 'UDAAP-5', 'Imagery does not imply terms', 'Visuals cannot suggest benefits the product doesn''t offer.', false, 'assisted', 5),

  ('CAN-SPAM', 'CANSPAM-1', 'Working unsubscribe link', 'One-click opt-out, honored within 10 business days.', true, 'auto', 1),
  ('CAN-SPAM', 'CANSPAM-2', 'Physical postal address included', 'Clearpath''s mailing address in the footer.', false, 'auto', 2),
  ('CAN-SPAM', 'CANSPAM-3', 'Subject line is not deceptive', 'Subject must reflect the content of the message.', false, 'manual', 3),
  ('CAN-SPAM', 'CANSPAM-4', 'Sender identified accurately', 'From name and reply-to must identify Clearpath.', false, 'manual', 4),

  ('TCPA', 'TCPA-1', 'Prior express written consent on file', 'Marketing texts require documented, specific consent.', true, 'manual', 1),
  ('TCPA', 'TCPA-2', 'STOP opt-out instructions present', 'Each message must say how to opt out.', false, 'auto', 2),
  ('TCPA', 'TCPA-3', 'Sent within permitted hours', '8am–9pm in the recipient''s local time.', false, 'auto', 3),

  ('CA-MTG', 'CAMTG-1', 'NMLS ID displayed', 'Company NMLS number must appear on all mortgage advertising.', true, 'auto', 1),
  ('CA-MTG', 'CAMTG-2', 'DFPI license statement', '"Licensed by the Department of Financial Protection and Innovation…"', false, 'manual', 2),
  ('CA-MTG', 'CAMTG-3', 'Equal Housing Opportunity logo', 'EHO logo or statement included.', false, 'auto', 3),
  ('CA-MTG', 'CAMTG-4', 'Prequalification not presented as approval', 'Make clear prequal is not a commitment to lend.', true, 'manual', 4),

  ('AFF', 'AFF-1', 'Paid relationship disclosed', 'Clear and conspicuous disclosure that the affiliate is compensated.', true, 'manual', 1),
  ('AFF', 'AFF-2', 'Ranking methodology explained', 'Comparison tools must explain how products are ordered.', false, 'manual', 2),
  ('AFF', 'AFF-3', 'Rates match Clearpath''s current offer', 'Affiliate copy must not quote stale or better-than-actual rates.', false, 'auto', 3)
) as i (template_code, code, title, guidance, is_blocker, automation, sort_order)
join public.checklist_templates t on t.code = i.template_code;

-- ---------------------------------------------------------------------------
-- Disclosure kinds (which disclosures a submission must include)
-- ---------------------------------------------------------------------------

insert into public.disclosure_kinds (code, name, default_text, applies_products, applies_channels, affiliate_only, sort_order) values
  ('apr',               'APR disclosure',          'After the intro period, a variable APR of [x]%–[y]% applies.', array['credit_card']::public.product_category[], null, false, 1),
  ('promo_terms',       'Promo terms',             'Intro APR applies for [n] months from account opening. [fee]% transfer fee.', array['credit_card']::public.product_category[], null, false, 2),
  ('apr_range',         'APR range',               'APRs range from [x]% to [y]%. Rate depends on credit.', array['personal_loan']::public.product_category[], null, false, 1),
  ('rep_example',       'Representative example',  'A $[amount] loan over [n] months at [x]% APR has monthly payments of $[p].', array['personal_loan']::public.product_category[], null, false, 2),
  ('nmls',              'NMLS ID',                 'Clearpath Home Lending, NMLS #[id].', array['mortgage_prequal']::public.product_category[], null, false, 1),
  ('equal_housing',     'Equal housing',           'Equal Housing Opportunity.', array['mortgage_prequal']::public.product_category[], null, false, 2),
  ('not_commitment',    'Not a commitment to lend','Prequalification is not a commitment to lend.', array['mortgage_prequal']::public.product_category[], null, false, 3),
  ('paid_relationship', 'Paid relationship',       'Clearpath compensates [affiliate] for referrals.', null, null, true, 5),
  ('unsubscribe',       'Unsubscribe',             'Unsubscribe or manage preferences.', null, array['email']::public.channel[], false, 9),
  ('stop_optout',       'STOP opt-out',            'Reply STOP to opt out.', null, array['sms']::public.channel[], false, 9);
