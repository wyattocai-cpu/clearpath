-- New notification kinds for pending actions (own migration: a new enum value can't be used in
-- the transaction that adds it).
alter type public.notification_kind add value if not exists 'submitted';        -- submitter: we received it
alter type public.notification_kind add value if not exists 'new_submission';   -- reviewers: waiting to be picked up
alter type public.notification_kind add value if not exists 'approval_needed';  -- principal: ready for final sign-off
alter type public.notification_kind add value if not exists 'approved';         -- submitter: signed off
