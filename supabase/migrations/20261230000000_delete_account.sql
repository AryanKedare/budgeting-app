-- Deleting your own account. Everything private goes with it, through the foreign keys. Households
-- you are alone in go too; in others the books stay, with your name on what you shared, and
-- repair_household() picks a new admin if you were the only one.

create function private.households_only_mine() returns setof uuid
language sql stable security definer set search_path = '' as $$
  select m.household_id from public.household_members m
  where m.user_id = (select auth.uid()) and not exists (
    select 1 from public.household_members other
    where other.household_id = m.household_id and other.user_id <> m.user_id
  );
$$;

-- Files nobody could open or remove once the account is gone. Read from storage itself, so that
-- files whose expense is already deleted are included.
create function private.files_only_mine() returns table (bucket text, path text)
language sql stable security definer set search_path = '' as $$
  select o.bucket_id, o.name from storage.objects o
  where (o.bucket_id = 'personal-bills' and split_part(o.name, '/', 1) = (select auth.uid())::text)
    or (o.bucket_id = 'bills' and split_part(o.name, '/', 1) in (select id::text from private.households_only_mine() id));
$$;

-- What deleting the account would do, to show beforehand, and the files the app has to remove
-- first: at most 1000 at a time, which is what storage accepts in one go.
create function public.account_ending() returns jsonb
language sql stable security definer set search_path = '' as $$
  select jsonb_build_object(
    'deleted', (
      select coalesce(jsonb_agg(h.name order by h.name), '[]')
      from public.households h where h.id in (select private.households_only_mine())
    ),
    'handed_over', (
      select coalesce(jsonb_agg(jsonb_build_object('name', h.name, 'to', heir.display_name) order by h.name), '[]')
      from public.household_members mine
      join public.households h on h.id = mine.household_id
      -- The same choice as repair_household().
      cross join lateral (
        select p.display_name from public.household_members m join public.profiles p on p.id = m.user_id
        where m.household_id = h.id and m.user_id <> mine.user_id
        order by m.joined_at, m.user_id limit 1
      ) heir
      where mine.user_id = (select auth.uid()) and mine.role = 'admin' and not exists (
        select 1 from public.household_members m
        where m.household_id = h.id and m.role = 'admin' and m.user_id <> mine.user_id
      )
    ),
    'files', (
      select coalesce(jsonb_agg(jsonb_build_object('bucket', f.bucket, 'path', f.path)), '[]')
      from (select * from private.files_only_mine() order by bucket, path limit 1000) f
    )
  );
$$;

-- Files can only be removed through the storage service, so the app does that first. Refusing here
-- means none can be left behind where nobody can reach them.
create function public.delete_account() returns void
language plpgsql security definer set search_path = '' as $$
begin
  if auth.uid() is null then
    raise exception 'not_signed_in' using errcode = '42501';
  end if;
  if exists (select 1 from private.files_only_mine()) then
    raise exception 'files_left' using errcode = 'P0001';
  end if;
  delete from auth.users where id = auth.uid();
end;
$$;

revoke execute on function private.households_only_mine(), private.files_only_mine()
  from public, anon, authenticated;
revoke execute on function public.account_ending(), public.delete_account() from public, anon, authenticated;
grant execute on function public.account_ending(), public.delete_account() to authenticated;
