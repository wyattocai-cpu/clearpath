-- Requesting changes requires a note to the submitter.
--
-- The note (and who wrote it) is kept on the review and shown to the
-- submitter as "what to change". Enforced here so no client can skip it.

alter table public.reviews
  add column revision_note text,
  add column revision_requested_by uuid references public.profiles (id);

create or replace function public.reviews_require_revision_note()
returns trigger language plpgsql set search_path = ''
as $$
begin
  if new.stage = 'revisions' and new.stage is distinct from old.stage then
    if coalesce(btrim(new.revision_note), '') = '' then
      raise exception 'Tell the submitter what to change' using errcode = 'check_violation';
    end if;
    new.revision_note := btrim(new.revision_note);
    new.revision_requested_by := coalesce(auth.uid(), new.revision_requested_by);
  end if;
  return new;
end;
$$;

create trigger reviews_require_revision_note
  before update on public.reviews
  for each row execute function public.reviews_require_revision_note();

-- Existing reviews already in revisions (demo data): use the reviewer's latest
-- comment on that version as the note, or a plain fallback.
update public.reviews r
set revision_note = coalesce(
      (select c.body from public.comments c
       join public.assets a on a.id = r.asset_id
       where c.version_id = r.version_id and c.parent_id is null and c.author_id <> a.owner_id
       order by c.created_at desc limit 1),
      'Please address the failing checklist items before resubmitting.'),
    revision_requested_by = coalesce(r.assignee_id,
      (select c.author_id from public.comments c
       join public.assets a on a.id = r.asset_id
       where c.version_id = r.version_id and c.author_id <> a.owner_id
       order by c.created_at desc limit 1))
where r.stage = 'revisions' and r.revision_note is null;
