-- People, households, roles and invites.
--
-- Access model
--   * Row-level security decides what each person can read.
--   * Admins hold every power within their household. Later tables holding shared
--     household data should allow admins to edit any row with private.is_admin().
--     Personal expenses are not household data and must stay owner-only.
--   * Membership changes only happen through the functions below, so nobody can
--     add themselves to a household or change their own role.

create schema if not exists private;
grant usage on schema private to authenticated;

create type public.household_role as enum ('admin', 'member');

-- Tables ---------------------------------------------------------------------

create table public.profiles (
  id uuid primary key references auth.users (id) on delete cascade,
  display_name text not null check (char_length(btrim(display_name)) between 1 and 60),
  -- The person's own currency: used for personal budgets and as the default for
  -- households they create.
  currency text not null default 'EUR' check (currency ~ '^[A-Z]{3}$'),
  created_at timestamptz not null default now()
);

create table public.households (
  id uuid primary key default gen_random_uuid(),
  name text not null check (char_length(btrim(name)) between 1 and 60),
  -- Shared bills need one currency everybody splits in.
  currency text not null check (currency ~ '^[A-Z]{3}$'),
  timezone text not null,
  created_by uuid references public.profiles (id) on delete set null,
  created_at timestamptz not null default now()
);

create table public.household_members (
  household_id uuid not null references public.households (id) on delete cascade,
  user_id uuid not null references public.profiles (id) on delete cascade,
  role public.household_role not null default 'member',
  joined_at timestamptz not null default now(),
  primary key (household_id, user_id)
);
create index household_members_user_idx on public.household_members (user_id);
create index households_created_by_idx on public.households (created_by);

-- One active code per household; creating a new one replaces the old one.
create table public.household_invites (
  household_id uuid primary key references public.households (id) on delete cascade,
  code text not null unique,
  expires_at timestamptz not null
);

-- Access helpers -------------------------------------------------------------
-- Security definer, so policies on household_members do not recurse.

create function private.is_member(target_household uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.household_members
    where household_id = target_household and user_id = (select auth.uid())
  );
$$;

create function private.is_admin(target_household uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.household_members
    where household_id = target_household and user_id = (select auth.uid()) and role = 'admin'
  );
$$;

create function private.shares_household_with(other_user uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (
    select 1
    from public.household_members mine
    join public.household_members theirs using (household_id)
    where mine.user_id = (select auth.uid()) and theirs.user_id = other_user
  );
$$;

create function private.require_admin(target_household uuid) returns void
language plpgsql stable security definer set search_path = '' as $$
begin
  if not private.is_admin(target_household) then
    raise exception 'not_admin' using errcode = '42501';
  end if;
end;
$$;

-- Triggers -------------------------------------------------------------------

create function private.create_profile() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  insert into public.profiles (id, display_name, currency)
  values (
    new.id,
    coalesce(
      nullif(left(btrim(new.raw_user_meta_data ->> 'display_name'), 60), ''),
      nullif(left(split_part(new.email, '@', 1), 60), ''),
      'Member'
    ),
    -- Sign-up data comes from the client, so fall back rather than fail.
    coalesce(substring(new.raw_user_meta_data ->> 'currency' from '^[A-Z]{3}$'), 'EUR')
  );
  return new;
end;
$$;

create trigger create_profile after insert on auth.users
for each row execute function private.create_profile();

create function private.check_timezone() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if not exists (select 1 from pg_catalog.pg_timezone_names where name = new.timezone) then
    raise exception 'invalid_timezone' using errcode = '22023';
  end if;
  return new;
end;
$$;

create trigger check_timezone before insert or update of timezone on public.households
for each row execute function private.check_timezone();

-- Refuse any change that would leave a household without an admin. Locking the
-- household row stops two admins leaving at the same moment.
create function private.keep_an_admin() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if old.role = 'admin' and (tg_op = 'DELETE' or new.role <> 'admin') then
    perform 1 from public.households where id = old.household_id for update;
    -- Household gone: it is being deleted. Profile gone: the account is being
    -- deleted, and repair_household() below picks a new admin.
    if found
      and exists (select 1 from public.profiles where id = old.user_id)
      and not exists (
        select 1 from public.household_members
        where household_id = old.household_id and role = 'admin' and user_id <> old.user_id
      )
    then
      raise exception 'last_admin' using errcode = 'P0001';
    end if;
  end if;
  return case when tg_op = 'DELETE' then old else new end;
end;
$$;

create trigger keep_an_admin before update of role or delete on public.household_members
for each row execute function private.keep_an_admin();

-- After an account is deleted: promote the longest-standing member, or remove
-- the household if nobody is left.
create function private.repair_household() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if not exists (select 1 from public.households where id = old.household_id)
    or exists (
      select 1 from public.household_members
      where household_id = old.household_id and role = 'admin'
    )
  then
    return null;
  end if;

  update public.household_members set role = 'admin'
  where household_id = old.household_id
    and user_id = (
      select user_id from public.household_members
      where household_id = old.household_id
      order by joined_at, user_id
      limit 1
    );
  if not found then
    delete from public.households where id = old.household_id;
  end if;
  return null;
end;
$$;

create trigger repair_household after delete on public.household_members
for each row execute function private.repair_household();

-- Functions the app calls ----------------------------------------------------

create function public.create_household(name text, currency text, timezone text) returns uuid
language plpgsql security definer set search_path = '' as $$
declare
  new_id uuid;
begin
  if auth.uid() is null then
    raise exception 'not_signed_in' using errcode = '42501';
  end if;
  insert into public.households (name, currency, timezone, created_by)
  values (btrim(create_household.name), create_household.currency, create_household.timezone, auth.uid())
  returning id into new_id;
  insert into public.household_members (household_id, user_id, role)
  values (new_id, auth.uid(), 'admin');
  return new_id;
end;
$$;

create function public.create_invite(target_household uuid) returns text
language plpgsql security definer set search_path = '' as $$
declare
  -- The first 12 hex digits of a v4 UUID are all random (48 bits).
  new_code text := upper(left(replace(gen_random_uuid()::text, '-', ''), 12));
begin
  perform private.require_admin(target_household);
  insert into public.household_invites (household_id, code, expires_at)
  values (target_household, new_code, now() + interval '7 days')
  on conflict (household_id) do update
    set code = excluded.code, expires_at = excluded.expires_at;
  return new_code;
end;
$$;

create function public.join_household(invite_code text) returns uuid
language plpgsql security definer set search_path = '' as $$
declare
  target uuid;
begin
  if auth.uid() is null then
    raise exception 'not_signed_in' using errcode = '42501';
  end if;
  select household_id into target from public.household_invites
  where code = upper(regexp_replace(invite_code, '[\s-]', '', 'g')) and expires_at > now();
  if target is null then
    raise exception 'invalid_invite' using errcode = 'P0001';
  end if;
  insert into public.household_members (household_id, user_id)
  values (target, auth.uid())
  on conflict do nothing;
  return target;
end;
$$;

create function public.set_member_role(target_household uuid, target_user uuid, new_role public.household_role)
returns void
language plpgsql security definer set search_path = '' as $$
begin
  perform private.require_admin(target_household);
  update public.household_members set role = new_role
  where household_id = target_household and user_id = target_user;
  if not found then
    raise exception 'not_a_member' using errcode = 'P0002';
  end if;
end;
$$;

create function public.remove_member(target_household uuid, target_user uuid) returns void
language plpgsql security definer set search_path = '' as $$
begin
  perform private.require_admin(target_household);
  delete from public.household_members
  where household_id = target_household and user_id = target_user;
  if not found then
    raise exception 'not_a_member' using errcode = 'P0002';
  end if;
  -- They may still know the current code.
  delete from public.household_invites where household_id = target_household;
end;
$$;

create function public.leave_household(target_household uuid) returns void
language plpgsql security definer set search_path = '' as $$
begin
  delete from public.household_members
  where household_id = target_household and user_id = auth.uid();
  if not found then
    raise exception 'not_a_member' using errcode = 'P0002';
  end if;
end;
$$;

-- Row-level security ---------------------------------------------------------

alter table public.profiles enable row level security;
alter table public.households enable row level security;
alter table public.household_members enable row level security;
alter table public.household_invites enable row level security;

create policy "read yourself and people you live with" on public.profiles
  for select to authenticated
  using (id = (select auth.uid()) or private.shares_household_with(id));
create policy "edit yourself" on public.profiles
  for update to authenticated
  using (id = (select auth.uid())) with check (id = (select auth.uid()));

create policy "members read" on public.households
  for select to authenticated using (private.is_member(id));
create policy "admins update" on public.households
  for update to authenticated using (private.is_admin(id)) with check (private.is_admin(id));
create policy "admins delete" on public.households
  for delete to authenticated using (private.is_admin(id));

create policy "members read" on public.household_members
  for select to authenticated using (private.is_member(household_id));

create policy "admins read" on public.household_invites
  for select to authenticated using (private.is_admin(household_id));

-- Privileges -----------------------------------------------------------------
-- Supabase may grant broad access to new objects, so start from nothing.

revoke all on public.profiles, public.households, public.household_members, public.household_invites
  from public, anon, authenticated;
grant select on public.profiles, public.households, public.household_members, public.household_invites
  to authenticated;
grant update (display_name, currency) on public.profiles to authenticated;
-- Changing currency re-labels amounts rather than converting them, so the expenses
-- migration (phase 2) must refuse the change once a household has expenses.
grant update (name, currency, timezone) on public.households to authenticated;
grant delete on public.households to authenticated;

revoke execute on all functions in schema private from public, anon, authenticated;
grant execute on function
  private.is_member(uuid), private.is_admin(uuid), private.shares_household_with(uuid)
  to authenticated;

revoke execute on function
  public.create_household(text, text, text),
  public.create_invite(uuid),
  public.join_household(text),
  public.set_member_role(uuid, uuid, public.household_role),
  public.remove_member(uuid, uuid),
  public.leave_household(uuid)
  from public, anon, authenticated;
grant execute on function
  public.create_household(text, text, text),
  public.create_invite(uuid),
  public.join_household(text),
  public.set_member_role(uuid, uuid, public.household_role),
  public.remove_member(uuid, uuid),
  public.leave_household(uuid)
  to authenticated;
