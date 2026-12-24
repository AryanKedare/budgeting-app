-- Accounts are by invitation. The check is on the table of accounts itself, so it holds however somebody
-- tries to sign up: in the app, on the website, or by calling Supabase directly.

-- Who may sign up without a code, to start a household of their own. Only the owner of the project adds to it:
--   insert into private.invited_emails values ('name@example.com');
create table private.invited_emails (
  email text primary key,
  invited_at timestamptz not null default now()
);
alter table private.invited_emails enable row level security;
revoke all on private.invited_emails from public, anon, authenticated;

create function private.household_of_code(invite_code text) returns uuid
language sql stable security definer set search_path = '' as $$
  select household_id from public.household_invites
  where code = upper(regexp_replace(invite_code, '[\s-]', '', 'g')) and expires_at > now()
    and not private.is_over(household_id);
$$;

create function private.require_invite() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  -- An invited address is good for one account, and is not kept after that.
  delete from private.invited_emails where lower(btrim(email)) = lower(btrim(new.email));
  if not found and private.household_of_code(new.raw_user_meta_data ->> 'invite_code') is null then
    raise exception 'invalid_invite' using errcode = 'P0001';
  end if;
  return new;
end;
$$;

create trigger require_invite before insert on auth.users
for each row execute function private.require_invite();

-- Whoever signed up with a code joins its household, but only once the address turns out to be theirs. If the code
-- has expired by then they still have their account, and can join with a new one.
create function private.join_after_confirming() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  insert into public.household_members (household_id, user_id)
  select h.id, new.id
  from private.household_of_code(new.raw_user_meta_data ->> 'invite_code') as h (id)
  where h.id is not null
  on conflict do nothing;
  return new;
end;
$$;

create trigger join_after_confirming after update on auth.users
for each row when (old.email_confirmed_at is null and new.email_confirmed_at is not null)
execute function private.join_after_confirming();

-- As before, now sharing the rule for which codes work.
create or replace function public.join_household(invite_code text) returns uuid
language plpgsql security definer set search_path = '' as $$
declare
  target uuid := private.household_of_code(invite_code);
begin
  if auth.uid() is null then
    raise exception 'not_signed_in' using errcode = '42501';
  end if;
  if target is null then
    raise exception 'invalid_invite' using errcode = 'P0001';
  end if;
  insert into public.household_members (household_id, user_id)
  values (target, auth.uid())
  on conflict do nothing;
  return target;
end;
$$;

revoke execute on function
  private.household_of_code(text), private.require_invite(), private.join_after_confirming()
  from public, anon, authenticated;
