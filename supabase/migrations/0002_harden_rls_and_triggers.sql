-- Harden SECURITY DEFINER trigger functions and optimize RLS policies (InitPlan)
-- Addresses Supabase Database Linter findings:
--   - 0028 / 0029: Revoke direct EXECUTE on SECURITY DEFINER trigger functions from public/anon/authenticated
--   - 0003: Wrap auth.uid() in (select auth.uid()) so Postgres evaluates it once per statement

-- 1. Revoke direct execution of trigger functions from public API roles --------

revoke execute on function public.enforce_presets_limit() from public, anon, authenticated;
revoke execute on function public.trim_history_to_50() from public, anon, authenticated;
revoke execute on function public.enforce_saved_files_quota() from public, anon, authenticated;

-- 2. Optimize RLS policies with (select auth.uid()) ----------------------------

drop policy if exists "own presets" on public.presets;
create policy "own presets" on public.presets
  for all to authenticated
  using ((select auth.uid()) = user_id)
  with check ((select auth.uid()) = user_id);

drop policy if exists "own history" on public.history;
create policy "own history" on public.history
  for all to authenticated
  using ((select auth.uid()) = user_id)
  with check ((select auth.uid()) = user_id);

drop policy if exists "own saved files" on public.saved_files;
create policy "own saved files" on public.saved_files
  for all to authenticated
  using ((select auth.uid()) = user_id)
  with check ((select auth.uid()) = user_id);

drop policy if exists "own folder" on storage.objects;
create policy "own folder" on storage.objects
  for all to authenticated
  using (
    bucket_id = 'results'
    and (storage.foldername(name))[1] = (select auth.uid())::text
  )
  with check (
    bucket_id = 'results'
    and (storage.foldername(name))[1] = (select auth.uid())::text
  );
