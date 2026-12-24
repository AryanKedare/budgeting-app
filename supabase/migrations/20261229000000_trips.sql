-- Trips: a household for a while. A trip has everything a household has (people, admins, invites,
-- expenses, splits, a grocery list) and a last day.
--
--   * From the day after it ends, nothing can be added or changed except payments between people,
--     so everybody can still settle up. Bill files can still be attached.
--   * An admin can move the last day to open it again.
--   * Nothing is deleted by itself, because balances and monthly reports are made of it.
--   * "Today" is the date in the trip's own time zone.

create type public.household_kind as enum ('home', 'trip');

alter table public.households
  add column kind public.household_kind not null default 'home', -- never changes: there is no grant to update it
  add column starts_on date,
  add column ends_on date,
  add constraint trip_dates check (
    case kind
      when 'trip' then starts_on is not null and ends_on is not null and ends_on >= starts_on
      else starts_on is null and ends_on is null
    end
  );
grant update (starts_on, ends_on) on public.households to authenticated; -- admins only, by its policy

create function private.is_over(target_household uuid, moment timestamptz default now()) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.households h
    where h.id = target_household and (moment at time zone h.timezone)::date > h.ends_on
  );
$$;

-- Starting one ----------------------------------------------------------------

create function public.create_trip(name text, currency text, timezone text, starts_on date, ends_on date) returns uuid
language plpgsql security definer set search_path = '' as $$
declare
  new_id uuid;
begin
  if auth.uid() is null then
    raise exception 'not_signed_in' using errcode = '42501';
  end if;
  -- Nothing could be added to it.
  if (now() at time zone create_trip.timezone)::date > create_trip.ends_on then
    raise exception 'trip_already_over' using errcode = 'P0001';
  end if;
  insert into public.households (name, currency, timezone, created_by, kind, starts_on, ends_on)
  values (btrim(create_trip.name), create_trip.currency, create_trip.timezone, auth.uid(), 'trip',
    create_trip.starts_on, create_trip.ends_on)
  returning id into new_id;
  insert into public.household_members (household_id, user_id, role)
  values (new_id, auth.uid(), 'admin');
  return new_id;
end;
$$;

create function private.add_trip_categories(target_household uuid) returns void
language sql security definer set search_path = '' as $$
  with groups as (
    insert into public.categories (household_id, name, icon, itemized, position)
    values
      (target_household, 'Travel', 'travel', false, 1),
      (target_household, 'Stay', 'home', false, 2),
      (target_household, 'Eating out', 'restaurant', true, 3),
      (target_household, 'Groceries', 'groceries', true, 4),
      (target_household, 'Transport', 'transport', false, 5),
      (target_household, 'Fun', 'fun', false, 6),
      (target_household, 'Shopping', 'shopping', false, 7),
      (target_household, 'Other', 'other', false, 8)
    returning id, name, itemized
  )
  insert into public.categories (household_id, parent_id, name, icon, itemized, position)
  select target_household, groups.id, sub.name, sub.icon, groups.itemized, sub.position
  from (values
    ('Travel', 'Flights', null, 1),
    ('Travel', 'Trains and buses', null, 2),
    ('Travel', 'Insurance', 'insurance', 3),
    ('Eating out', 'Restaurant', null, 1),
    ('Eating out', 'Takeaway', 'takeaway', 2),
    ('Eating out', 'Coffee', 'coffee', 3),
    ('Transport', 'Taxi', null, 1),
    ('Transport', 'Car hire', null, 2),
    ('Transport', 'Fuel', 'fuel', 3),
    ('Transport', 'Parking', 'parking', 4)
  ) sub (parent, name, icon, position)
  join groups on groups.name = sub.parent;
$$;

create or replace function private.start_categories() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if new.kind = 'trip' then
    perform private.add_trip_categories(new.id);
  else
    perform private.add_default_categories(new.id);
  end if;
  return null;
end;
$$;

-- When it is over -------------------------------------------------------------
-- Kept by the tables themselves, so no way of saving can forget to ask.

create function private.refuse_when_over() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  -- Deeper than 1, the change follows from another one: a whole trip or an account is being deleted.
  if pg_trigger_depth() = 1
    and private.is_over(case when tg_op = 'DELETE' then old.household_id else new.household_id end)
  then
    raise exception 'trip_over' using errcode = 'P0001';
  end if;
  return case when tg_op = 'DELETE' then old else new end;
end;
$$;

create trigger refuse_when_over before insert or update or delete on public.expenses
for each row execute function private.refuse_when_over();
create trigger refuse_when_over before insert or update or delete on public.categories
for each row execute function private.refuse_when_over();
create trigger refuse_when_over before insert or update or delete on public.recurring_bills
for each row execute function private.refuse_when_over();
create trigger refuse_when_over before insert or update or delete on public.stores
for each row execute function private.refuse_when_over();
create trigger refuse_when_over before insert or update or delete on public.products
for each row execute function private.refuse_when_over();
create trigger refuse_when_over before insert or update or delete on public.store_prices
for each row execute function private.refuse_when_over();
-- Not on delete: things that were bought are cleared out after 30 days, for everybody in one go.
create trigger refuse_when_over before insert or update on public.list_items
for each row execute function private.refuse_when_over();

create or replace function public.create_invite(target_household uuid) returns text
language plpgsql security definer set search_path = '' as $$
declare
  -- The first 12 hex digits of a v4 UUID are all random (48 bits).
  new_code text := upper(left(replace(gen_random_uuid()::text, '-', ''), 12));
begin
  perform private.require_admin(target_household);
  if private.is_over(target_household) then
    raise exception 'trip_over' using errcode = 'P0001';
  end if;
  insert into public.household_invites (household_id, code, expires_at)
  values (target_household, new_code, now() + interval '7 days')
  on conflict (household_id) do update
    set code = excluded.code, expires_at = excluded.expires_at;
  return new_code;
end;
$$;

create or replace function public.join_household(invite_code text) returns uuid
language plpgsql security definer set search_path = '' as $$
declare
  target uuid;
begin
  if auth.uid() is null then
    raise exception 'not_signed_in' using errcode = '42501';
  end if;
  select household_id into target from public.household_invites
  where code = upper(regexp_replace(invite_code, '[\s-]', '', 'g')) and expires_at > now()
    and not private.is_over(household_id);
  if target is null then
    raise exception 'invalid_invite' using errcode = 'P0001';
  end if;
  insert into public.household_members (household_id, user_id)
  values (target, auth.uid())
  on conflict do nothing;
  return target;
end;
$$;

-- Nobody needs to hear about shopping for a trip that is over.
create or replace function private.send_alerts(moment timestamptz default now()) returns void
language plpgsql security definer set search_path = '' as $$
begin
  if not pg_try_advisory_xact_lock(hashtextextended('send_alerts', 0)) then
    return; -- the last run is still busy
  end if;
  perform private.read_push_replies(moment);
  delete from private.list_alerts a
  using public.households h
  where h.id = a.household_id and h.kind = 'trip' and private.is_over(h.id, moment);
  perform private.send_list_alerts(moment);
  perform private.send_bill_alerts(moment);
  delete from public.list_items i where i.got_at < moment - interval '30 days';
end;
$$;

-- Privacy ---------------------------------------------------------------------
-- People from a trip see each other's shared account names only while it lasts. Names already on its
-- expenses stay, as everywhere.

create function private.shares_accounts_with(other_user uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (
    select 1
    from public.household_members mine
    join public.household_members theirs using (household_id)
    where mine.user_id = (select auth.uid()) and theirs.user_id = other_user
      and not private.is_over(household_id)
  );
$$;

drop policy "read own and shared" on public.payment_accounts;
create policy "read own and shared" on public.payment_accounts for select to authenticated
  using (owner_id = (select auth.uid()) or (shared and private.shares_accounts_with(owner_id)));

-- Privileges ------------------------------------------------------------------

revoke execute on function
  private.is_over(uuid, timestamptz), private.add_trip_categories(uuid), private.refuse_when_over(),
  private.shares_accounts_with(uuid)
  from public, anon, authenticated;
grant execute on function private.shares_accounts_with(uuid) to authenticated;

revoke execute on function public.create_trip(text, text, text, date, date) from public, anon, authenticated;
grant execute on function public.create_trip(text, text, text, date, date) to authenticated;
