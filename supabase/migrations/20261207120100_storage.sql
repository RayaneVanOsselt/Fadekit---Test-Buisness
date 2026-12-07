-- Private Storage bucket for premium downloads (PDF). Never public: files are served only through
-- short-lived signed URLs created by the API after an entitlement check.
-- Skipped automatically outside Supabase (e.g. the PGlite test database has no storage schema).
do $$
begin
  if exists (select 1 from pg_namespace where nspname = 'storage') then
    execute $q$
      insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
      values ('premium', 'premium', false, 20971520, array['application/pdf', 'application/zip', 'image/png', 'text/csv'])
      on conflict (id) do update set public = false
    $q$;
  end if;
end $$;
