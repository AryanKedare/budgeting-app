-- The page for whoever runs the app: how much it is used, who has an account, and who may get one.
--
-- An app admin is not the admin of a household. They are marked in Supabase's own account data, which
-- cannot be changed from the app, only here in the SQL editor:
--   update auth.users set raw_app_meta_data = coalesce(raw_app_meta_data, '{}') || '{"app_admin": true}'
--   where email = 'name@example.com';
--
-- Every function below checks that mark itself. They tell names, email addresses, dates and counts, and
-- never what anybody spends.

create function private.is_app_admin() returns boolean
language sql stable security definer set search_path = '' as $$
  select coalesce(
    (select raw_app_meta_data -> 'app_admin' = 'true'::jsonb from auth.users where id = (select auth.uid())), false
  );
$$;

create function private.require_app_admin() returns void
language plpgsql security definer set search_path = '' as $$
begin
  if not private.is_app_admin() then
    raise exception 'not_app_admin' using errcode = '42501';
  end if;
end;
$$;

-- Codes that let somebody have an account without joining a household ------------

create table private.app_codes (
  code text primary key,
  uses_left int not null check (uses_left between 0 and 50),
  created_at timestamptz not null default now(),
  expires_at timestamptz not null default now() + interval '7 days'
);
alter table private.app_codes enable row level security;
revoke all on private.app_codes from public, anon, authenticated;

create or replace function private.require_invite() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  invite_code text := new.raw_user_meta_data ->> 'invite_code';
begin
  -- An invited address is good for one account, and is not kept after that.
  delete from private.invited_emails where lower(btrim(email)) = lower(btrim(new.email));
  if found or private.household_of_code(invite_code) is not null then
    return new;
  end if;
  update private.app_codes set uses_left = uses_left - 1
  where code = upper(regexp_replace(invite_code, '[\s-]', '', 'g')) and uses_left > 0 and expires_at > now();
  if not found then
    raise exception 'invalid_invite' using errcode = 'P0001';
  end if;
  return new;
end;
$$;

-- What goes with an account, for any person rather than only yourself ------------

create function private.households_only_of(person uuid) returns setof uuid
language sql stable security definer set search_path = '' as $$
  select m.household_id from public.household_members m
  where m.user_id = person and not exists (
    select 1 from public.household_members other
    where other.household_id = m.household_id and other.user_id <> m.user_id
  );
$$;

create function private.files_only_of(person uuid) returns table (bucket text, path text)
language sql stable security definer set search_path = '' as $$
  select o.bucket_id, o.name from storage.objects o
  where (o.bucket_id = 'personal-bills' and split_part(o.name, '/', 1) = person::text)
    or (o.bucket_id = 'bills' and split_part(o.name, '/', 1) in (select id::text from private.households_only_of(person) id));
$$;

create or replace function private.households_only_mine() returns setof uuid
language sql stable security definer set search_path = '' as $$
  select private.households_only_of((select auth.uid()));
$$;

create or replace function private.files_only_mine() returns table (bucket text, path text)
language sql stable security definer set search_path = '' as $$
  select * from private.files_only_of((select auth.uid()));
$$;

-- Accounts being deleted. For ten minutes the app admin can remove their files, and no others. Files can only
-- be removed through the storage service, which asks these rules.
create table private.leaving (
  user_id uuid primary key references auth.users (id) on delete cascade,
  since timestamptz not null default now()
);
alter table private.leaving enable row level security;
revoke all on private.leaving from public, anon, authenticated;

create function private.is_leaving_file(bucket text, path text) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from private.leaving l
    where l.since > now() - interval '10 minutes' and case bucket
      when 'personal-bills' then split_part(path, '/', 1) = l.user_id::text
      when 'bills' then split_part(path, '/', 1) in (select id::text from private.households_only_of(l.user_id) id)
      else false
    end
  );
$$;

create policy "app admin finds files of accounts being deleted" on storage.objects for select to authenticated
  using ((select private.is_app_admin()) and private.is_leaving_file(bucket_id, name));
create policy "app admin removes files of accounts being deleted" on storage.objects for delete to authenticated
  using ((select private.is_app_admin()) and private.is_leaving_file(bucket_id, name));

-- What the page shows -----------------------------------------------------------

create view private.people as
select
  u.id,
  p.display_name as name,
  u.email::text as email,
  u.created_at as joined,
  u.email_confirmed_at is not null as confirmed,
  -- Somebody can stay signed in for months, so the last sign-in alone would say too little.
  greatest(u.last_sign_in_at, (select max(s.updated_at) from auth.sessions s where s.user_id = u.id)) as last_used,
  (select count(*)::int from public.household_members m where m.user_id = u.id) as households,
  coalesce(u.raw_app_meta_data -> 'app_admin' = 'true'::jsonb, false) as app_admin
from auth.users u join public.profiles p on p.id = u.id;
revoke all on private.people from public, anon, authenticated;

create function public.app_overview() returns jsonb
language plpgsql security definer set search_path = '' as $$
begin
  perform private.require_app_admin();
  return (
    select jsonb_build_object(
      'people', count(*),
      'unconfirmed', count(*) filter (where not confirmed),
      'new', count(*) filter (where joined > now() - interval '30 days'),
      'active', count(*) filter (where last_used > now() - interval '30 days')
    ) from private.people
  ) || (
    select jsonb_build_object(
      'households', count(*) filter (where kind = 'home'),
      'trips', count(*) filter (where kind = 'trip')
    ) from public.households
  ) || (
    select jsonb_build_object('files', count(*), 'file_bytes', coalesce(sum((metadata ->> 'size')::bigint), 0))
    from storage.objects
  ) || jsonb_build_object('database_bytes', pg_database_size(current_database()));
end;
$$;

-- Newest first. The search looks in names and email addresses.
create function public.app_people(search text default '') returns jsonb
language plpgsql security definer set search_path = '' as $$
begin
  perform private.require_app_admin();
  return (
    select coalesce(jsonb_agg(to_jsonb(match) order by match.joined desc), '[]')
    from (
      select * from private.people
      where position(lower(btrim(search)) in lower(name || ' ' || coalesce(email, ''))) > 0
      order by joined desc limit 100
    ) match
  );
end;
$$;

-- One person, with what deleting their account would do to others.
create function public.app_person(person uuid) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  result jsonb;
begin
  perform private.require_app_admin();
  select to_jsonb(p) || jsonb_build_object(
    'alone_in', (select count(*) from private.households_only_of(person)),
    'hands_over', (
      select count(*) from public.household_members mine
      where mine.user_id = person and mine.role = 'admin'
        and exists (
          select 1 from public.household_members m where m.household_id = mine.household_id and m.user_id <> person
        )
        and not exists (
          select 1 from public.household_members m
          where m.household_id = mine.household_id and m.user_id <> person and m.role = 'admin'
        )
    )
  ) into result from private.people p where p.id = person;
  if result is null then
    raise exception 'person_gone' using errcode = 'P0002';
  end if;
  return result;
end;
$$;

-- Deletes the account and returns an empty list, or returns the files that have to be removed first: at most
-- 1000 at a time, which is what storage accepts in one go. The app removes those and asks again.
create function public.app_delete_person(person uuid) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  files jsonb;
begin
  perform private.require_app_admin();
  if not exists (select 1 from auth.users where id = person) then
    raise exception 'person_gone' using errcode = 'P0002';
  end if;
  -- Including yourself. Your own account goes the usual way, which asks what should happen to your data.
  if (select p.app_admin from private.people p where p.id = person) then
    raise exception 'app_admin_stays' using errcode = 'P0001';
  end if;
  select coalesce(jsonb_agg(jsonb_build_object('bucket', f.bucket, 'path', f.path)), '[]') into files
  from (select * from private.files_only_of(person) order by bucket, path limit 1000) f;
  if files = '[]' then
    delete from auth.users where id = person;
  else
    insert into private.leaving (user_id) values (person) on conflict (user_id) do update set since = now();
  end if;
  return files;
end;
$$;

-- Everything that lets somebody in at the moment. A household's code is not told, because it would let the app
-- admin into that household. They can see that there is one, and cancel it.
create function public.app_invitations() returns jsonb
language plpgsql security definer set search_path = '' as $$
begin
  perform private.require_app_admin();
  return jsonb_build_object(
    'emails', (
      select coalesce(jsonb_agg(jsonb_build_object('email', email, 'invited_at', invited_at) order by invited_at desc), '[]')
      from private.invited_emails
    ),
    'codes', (
      select coalesce(jsonb_agg(
        jsonb_build_object('code', code, 'uses_left', uses_left, 'expires_at', expires_at) order by created_at desc
      ), '[]')
      from private.app_codes where uses_left > 0 and expires_at > now()
    ),
    'households', (
      select coalesce(jsonb_agg(
        jsonb_build_object('id', h.id, 'name', h.name, 'expires_at', i.expires_at) order by h.name, h.id
      ), '[]')
      from public.household_invites i join public.households h on h.id = i.household_id
      where i.expires_at > now() and not private.is_over(h.id)
    )
  );
end;
$$;

create function public.app_invite_email(address text) returns void
language plpgsql security definer set search_path = '' as $$
declare
  clean text := lower(btrim(address));
begin
  perform private.require_app_admin();
  if clean is null or clean !~ '^[^@\s]+@[^@\s]+\.[^@\s]+$' or char_length(clean) > 254 then
    raise exception 'bad_email' using errcode = '22023';
  end if;
  if exists (select 1 from auth.users where lower(email) = clean) then
    raise exception 'has_account' using errcode = 'P0001';
  end if;
  insert into private.invited_emails (email) values (clean) on conflict do nothing;
end;
$$;

create function public.app_uninvite_email(address text) returns void
language plpgsql security definer set search_path = '' as $$
begin
  perform private.require_app_admin();
  delete from private.invited_emails where email = address;
end;
$$;

create function public.app_create_code(people int) returns text
language plpgsql security definer set search_path = '' as $$
declare
  -- As for households: the first 12 hex digits of a v4 UUID are all random (48 bits).
  new_code text := upper(left(replace(gen_random_uuid()::text, '-', ''), 12));
begin
  perform private.require_app_admin();
  delete from private.app_codes where uses_left = 0 or expires_at <= now();
  insert into private.app_codes (code, uses_left) values (new_code, greatest(people, 1));
  return new_code;
end;
$$;

create function public.app_cancel_code(old_code text) returns void
language plpgsql security definer set search_path = '' as $$
begin
  perform private.require_app_admin();
  delete from private.app_codes where code = old_code;
end;
$$;

create function public.app_cancel_household_code(target_household uuid) returns void
language plpgsql security definer set search_path = '' as $$
begin
  perform private.require_app_admin();
  delete from public.household_invites where household_id = target_household;
end;
$$;

-- Privileges --------------------------------------------------------------------

revoke execute on function
  private.is_app_admin(), private.require_app_admin(), private.households_only_of(uuid), private.files_only_of(uuid),
  private.is_leaving_file(text, text)
  from public, anon, authenticated;
-- The rules on files run as the person asking.
grant execute on function private.is_app_admin(), private.is_leaving_file(text, text) to authenticated;

revoke execute on function
  public.app_overview(), public.app_people(text), public.app_person(uuid), public.app_delete_person(uuid),
  public.app_invitations(), public.app_invite_email(text), public.app_uninvite_email(text), public.app_create_code(int),
  public.app_cancel_code(text), public.app_cancel_household_code(uuid)
  from public, anon, authenticated;
grant execute on function
  public.app_overview(), public.app_people(text), public.app_person(uuid), public.app_delete_person(uuid),
  public.app_invitations(), public.app_invite_email(text), public.app_uninvite_email(text), public.app_create_code(int),
  public.app_cancel_code(text), public.app_cancel_household_code(uuid)
  to authenticated;
