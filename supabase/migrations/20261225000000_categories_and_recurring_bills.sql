-- Categories with subcategories, and bills that come round again.
--
-- A recurring bill is a reminder and a head start, never a payment: nothing counts as
-- paid until somebody records it as an expense.

-- Categories -----------------------------------------------------------------

create table public.categories (
  id uuid primary key default gen_random_uuid(),
  household_id uuid not null references public.households (id) on delete cascade,
  parent_id uuid references public.categories (id) on delete cascade,
  name text not null check (char_length(btrim(name)) between 1 and 40),
  icon text, -- a name the app knows; a subcategory without one uses its parent's
  itemized boolean not null default false, -- new expenses start with a list of items
  position integer not null default 1000
);
create unique index categories_name_idx
  on public.categories (household_id, coalesce(parent_id, household_id), lower(btrim(name)));
create index categories_parent_idx on public.categories (parent_id);

create function private.add_default_categories(target_household uuid) returns void
language sql security definer set search_path = '' as $$
  with groups as (
    insert into public.categories (household_id, name, icon, itemized, position)
    values
      (target_household, 'Home bills', 'home', false, 1),
      (target_household, 'Groceries', 'groceries', true, 2),
      (target_household, 'Eating out', 'restaurant', true, 3),
      (target_household, 'Transport', 'transport', false, 4),
      (target_household, 'Home and repairs', 'repairs', false, 5),
      (target_household, 'Fun', 'fun', false, 6),
      (target_household, 'Other', 'other', false, 7)
    returning id, name, itemized
  )
  insert into public.categories (household_id, parent_id, name, icon, itemized, position)
  select target_household, groups.id, sub.name, sub.icon, groups.itemized, sub.position
  from (values
    ('Home bills', 'Rent', 'rent', 1),
    ('Home bills', 'Electricity', 'electricity', 2),
    ('Home bills', 'Wi-Fi', 'wifi', 3),
    ('Home bills', 'Water', 'water', 4),
    ('Home bills', 'Gas and heating', 'gas', 5),
    ('Home bills', 'Phone', 'phone', 6),
    ('Home bills', 'Insurance', 'insurance', 7),
    ('Home bills', 'Subscriptions', 'subscriptions', 8),
    ('Eating out', 'Restaurant', null, 1),
    ('Eating out', 'Takeaway', 'takeaway', 2),
    ('Eating out', 'Coffee', 'coffee', 3),
    ('Transport', 'Fuel', 'fuel', 1),
    ('Transport', 'Public transport', null, 2),
    ('Transport', 'Parking', 'parking', 3),
    ('Home and repairs', 'Furniture', 'furniture', 1),
    ('Home and repairs', 'Repairs', null, 2),
    ('Home and repairs', 'Cleaning', 'cleaning', 3)
  ) sub (parent, name, icon, position)
  join groups on groups.name = sub.parent;
$$;

create function private.start_categories() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  perform private.add_default_categories(new.id);
  return null;
end;
$$;
create trigger start_categories after insert on public.households
for each row execute function private.start_categories();

-- Households that already exist get them too.
select private.add_default_categories(id) from public.households;

-- Anybody in the household can add one; only admins rename or remove.
create function public.add_category(target_household uuid, name text, parent uuid default null) returns uuid
language plpgsql security definer set search_path = '' as $$
declare
  above public.categories;
  new_id uuid;
begin
  if not private.is_member(target_household) then
    raise exception 'not_allowed' using errcode = '42501';
  end if;
  if parent is not null then
    select * into above from public.categories c
    where c.id = parent and c.household_id = target_household and c.parent_id is null for share;
    if not found then
      raise exception 'unknown_category' using errcode = 'P0001';
    end if;
  end if;
  insert into public.categories (household_id, parent_id, name, itemized)
  values (target_household, parent, btrim(add_category.name), coalesce(above.itemized, false))
  returning id into new_id;
  return new_id;
exception when unique_violation then
  raise exception 'category_exists' using errcode = 'P0001';
end;
$$;

create function public.rename_category(target_category uuid, name text) returns void
language plpgsql security definer set search_path = '' as $$
begin
  perform private.require_admin((select c.household_id from public.categories c where c.id = target_category));
  update public.categories c set name = btrim(rename_category.name) where c.id = target_category;
exception when unique_violation then
  raise exception 'category_exists' using errcode = 'P0001';
end;
$$;

-- Bills ----------------------------------------------------------------------

create table public.recurring_bills (
  id uuid primary key, -- chosen by the app, so a retried save cannot create a copy
  household_id uuid not null references public.households (id) on delete cascade,
  title text not null check (char_length(btrim(title)) between 1 and 120),
  category_id uuid references public.categories (id) on delete set null,
  amount private.amount check (amount > 0), -- null when it is different every time
  payer_id uuid references public.household_people (id) on delete set null,
  account_id uuid references public.payment_accounts (id) on delete set null,
  people uuid[] not null default '{}', -- who shares it; empty means everybody living here at the time
  every integer not null check (every between 1 and 24),
  unit text not null check (unit in ('week', 'month', 'year')),
  first_due date not null check (first_due between '1970-01-01' and '2200-01-01'),
  done integer not null default 0 check (done >= 0), -- how many times it has been recorded or skipped
  created_by uuid references public.profiles (id) on delete set null,
  created_at timestamptz not null default now()
);
create index recurring_bills_household_idx on public.recurring_bills (household_id);
create index recurring_bills_category_idx on public.recurring_bills (category_id);
create index recurring_bills_payer_idx on public.recurring_bills (payer_id);
create index recurring_bills_account_idx on public.recurring_bills (account_id);
create index recurring_bills_created_by_idx on public.recurring_bills (created_by);

-- Always counted from the first date, so a bill due on the 31st goes 31 Jan, 28 Feb, 31 Mar.
create function private.due_date(bill public.recurring_bills, times integer) returns date
language sql immutable set search_path = '' as $$
  select case bill.unit
    when 'week' then bill.first_due + 7 * bill.every * times
    when 'month' then (bill.first_due + make_interval(months => bill.every * times))::date
    else (bill.first_due + make_interval(years => bill.every * times))::date
  end;
$$;

alter table public.expenses
  add column category_id uuid references public.categories (id) on delete set null,
  add column recurring_id uuid references public.recurring_bills (id) on delete set null,
  add column recurring_due date;
create index expenses_category_idx on public.expenses (category_id);
create index expenses_recurring_idx on public.expenses (recurring_id);

create function private.can_edit_bill(target_bill uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.recurring_bills b
    where b.id = target_bill
      and private.is_member(b.household_id)
      and (b.created_by = (select auth.uid()) or private.is_admin(b.household_id))
  );
$$;

create function private.check_category(target_category uuid, target_household uuid) returns void
language plpgsql security definer set search_path = '' as $$
begin
  if target_category is not null and not exists (
    select 1 from public.categories where id = target_category and household_id = target_household
  ) then
    raise exception 'unknown_category' using errcode = 'P0001';
  end if;
end;
$$;

create function public.save_recurring_bill(target_household uuid, bill_id uuid, bill jsonb) returns void
language plpgsql security definer set search_path = '' as $$
declare
  old public.recurring_bills;
  next_due date := (bill ->> 'next_due')::date;
  new_payer uuid := (bill ->> 'payer')::uuid;
  new_account uuid := (bill ->> 'account')::uuid;
  sharing uuid[];
  same_schedule boolean := false;
begin
  if not private.is_member(target_household) then
    raise exception 'not_allowed' using errcode = '42501';
  end if;
  perform 1 from public.households where id = target_household for share; -- holds the currency still
  perform pg_advisory_xact_lock(hashtextextended(bill_id::text, 0));

  select * into old from public.recurring_bills b where b.id = bill_id for update;
  if found then
    if old.household_id <> target_household or not private.can_edit_bill(old.id) then
      raise exception 'not_your_bill' using errcode = '42501';
    end if;
    same_schedule := old.every = (bill ->> 'every')::integer and old.unit = bill ->> 'unit'
      and private.due_date(old, old.done) = next_due;
  end if;

  perform private.check_category((bill ->> 'category')::uuid, target_household);
  select coalesce(array_agg(distinct value::uuid), '{}') into sharing
  from jsonb_array_elements_text(coalesce(bill -> 'people', '[]'));
  if exists (
    select 1 from unnest(sharing || new_payer) wanted (person)
    where wanted.person is not null and not exists (
      select 1 from public.household_people hp where hp.id = wanted.person and hp.household_id = target_household
    )
  ) then
    raise exception 'unknown_person' using errcode = 'P0001';
  end if;
  -- Someone else editing may keep an account they cannot pick themselves.
  if new_account is not null
    and (new_account, new_payer) is distinct from (old.account_id, old.payer_id)
    and private.account_name_for(new_account, new_payer) is null
  then
    raise exception 'wrong_account' using errcode = 'P0001';
  end if;

  insert into public.recurring_bills as b
    (id, household_id, title, category_id, amount, payer_id, account_id, people, every, unit, first_due, created_by)
  values (
    bill_id, target_household, btrim(bill ->> 'title'), (bill ->> 'category')::uuid, (bill ->> 'amount')::numeric,
    new_payer, new_account, sharing, (bill ->> 'every')::integer, bill ->> 'unit', next_due, auth.uid()
  )
  on conflict (id) do update set
    title = excluded.title, category_id = excluded.category_id, amount = excluded.amount,
    payer_id = excluded.payer_id, account_id = excluded.account_id, people = excluded.people,
    every = excluded.every, unit = excluded.unit,
    -- Changing only the name or amount must not move a "31st of the month" bill to the 28th.
    first_due = case when same_schedule then b.first_due else excluded.first_due end,
    done = case when same_schedule then b.done else 0 end;
end;
$$;

-- `due` is the date the person saw, so two taps cannot skip two bills.
create function public.skip_recurring_bill(target_bill uuid, due date) returns void
language plpgsql security definer set search_path = '' as $$
begin
  if not private.can_edit_bill(target_bill) then
    raise exception 'not_your_bill' using errcode = '42501';
  end if;
  update public.recurring_bills b set done = b.done + 1
  where b.id = target_bill and private.due_date(b, b.done) = due;
  if not found then
    raise exception 'bill_already_recorded' using errcode = 'P0001';
  end if;
end;
$$;

create function public.delete_recurring_bill(target_bill uuid) returns void
language plpgsql security definer set search_path = '' as $$
begin
  if not private.can_edit_bill(target_bill) then
    raise exception 'not_your_bill' using errcode = '42501';
  end if;
  delete from public.recurring_bills where id = target_bill; -- expenses already recorded stay
end;
$$;

-- What was in a removed subcategory moves up to its parent.
create function public.remove_category(target_category uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare
  old public.categories;
begin
  select * into old from public.categories where id = target_category for update;
  perform private.require_admin(old.household_id);
  if old.parent_id is not null then
    update public.expenses set category_id = old.parent_id where category_id = old.id;
    update public.recurring_bills set category_id = old.parent_id where category_id = old.id;
  end if;
  delete from public.categories where id = old.id;
end;
$$;

-- Expenses learn about categories and bills ----------------------------------

-- The checks on amounts, people and shares stay exactly as they were, one level down.
alter function public.save_expense(uuid, uuid, jsonb, integer) set schema private;

create function public.save_expense(
  target_household uuid, expense_id uuid, expense jsonb, expected_version integer default null
) returns integer
language plpgsql security definer set search_path = '' as $$
declare
  bill public.recurring_bills;
  new_version integer := private.save_expense(target_household, expense_id, expense, expected_version);
begin
  if expense ? 'category' then
    perform private.check_category((expense ->> 'category')::uuid, target_household);
    update public.expenses e set category_id = (expense ->> 'category')::uuid where e.id = save_expense.expense_id;
  end if;

  -- Version 1 means it was created just now, so a retried save cannot move the bill on twice.
  if new_version = 1 and expense ->> 'recurring' is not null then
    select * into bill from public.recurring_bills b
    where b.id = (expense ->> 'recurring')::uuid and b.household_id = target_household for update;
    if not found then
      raise exception 'bill_gone' using errcode = 'P0002';
    end if;
    if private.due_date(bill, bill.done) is distinct from (expense ->> 'due')::date then
      raise exception 'bill_already_recorded' using errcode = 'P0001';
    end if;
    update public.recurring_bills b set done = b.done + 1 where b.id = bill.id;
    update public.expenses e set recurring_id = bill.id, recurring_due = private.due_date(bill, bill.done)
    where e.id = save_expense.expense_id;
  end if;
  return new_version;
end;
$$;

-- Deleting the latest payment of a bill makes that bill due again.
create function private.reopen_bill() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  update public.recurring_bills b set done = b.done - 1
  where b.id = old.recurring_id and b.done > 0 and private.due_date(b, b.done - 1) = old.recurring_due;
  return null;
end;
$$;
create trigger reopen_bill after delete on public.expenses
for each row when (old.recurring_id is not null) execute function private.reopen_bill();

-- A bill with a set amount fixes the currency too.
create function private.has_amounts(target_household uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.expenses where household_id = target_household)
    or exists (select 1 from public.settlements where household_id = target_household)
    or exists (select 1 from public.recurring_bills where household_id = target_household and amount is not null);
$$;
create or replace function private.lock_currency() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if new.currency <> old.currency and private.has_amounts(old.id) then
    raise exception 'currency_locked' using errcode = 'P0001';
  end if;
  return new;
end;
$$;

-- People keep the order they joined in, so each keeps one colour in the app for good.
alter table public.household_people add column seat integer;
update public.household_people p set seat = numbered.seat
from (
  select hp.id, row_number() over (partition by hp.household_id order by m.joined_at nulls last, hp.id) as seat
  from public.household_people hp
  left join public.household_members m on m.household_id = hp.household_id and m.user_id = hp.user_id
) numbered
where numbered.id = p.id;
create function private.take_seat() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  select coalesce(max(seat), 0) + 1 into new.seat from public.household_people where household_id = new.household_id;
  return new;
end;
$$;
create trigger take_seat before insert on public.household_people
for each row execute function private.take_seat();

-- Reading --------------------------------------------------------------------

alter function public.household_money(uuid) set schema private;
create function public.household_money(target_household uuid) returns jsonb
language sql stable security invoker set search_path = '' as $$
  select private.household_money(target_household)
    || jsonb_build_object(
      'currencyLocked', private.has_amounts(target_household),
      'seats', (
        select coalesce(jsonb_agg(p.id order by p.seat, p.id), '[]')
        from public.household_people p where p.household_id = target_household
      )
    );
$$;

create function public.household_categories(target_household uuid) returns jsonb
language sql stable security invoker set search_path = '' as $$
  select coalesce(jsonb_agg(jsonb_build_object(
    'id', c.id, 'parent', c.parent_id, 'name', c.name, 'icon', c.icon, 'itemized', c.itemized
  ) order by c.position, lower(c.name)), '[]')
  from public.categories c where c.household_id = target_household;
$$;

create function public.household_bills(target_household uuid) returns jsonb
language sql stable security invoker set search_path = '' as $$
  select coalesce(jsonb_agg(jsonb_build_object(
    'id', b.id, 'title', b.title, 'category', b.category_id, 'amount', b.amount::text, 'payer', b.payer_id,
    'account', b.account_id, 'people', to_jsonb(b.people), 'every', b.every, 'unit', b.unit,
    'next_due', private.due_date(b, b.done), 'createdBy', b.created_by,
    'last', (
      select jsonb_build_object('expense', e.id, 'total', e.total::text, 'spent_on', e.spent_on)
      from public.expenses e where e.recurring_id = b.id order by e.recurring_due desc, e.created_at desc limit 1
    )
  ) order by private.due_date(b, b.done), lower(b.title), b.id), '[]')
  from public.recurring_bills b where b.household_id = target_household;
$$;

drop function public.household_expenses(uuid, integer);
create function public.household_expenses(
  target_household uuid, skip integer default 0, in_category uuid default null
) returns jsonb
language sql stable security invoker set search_path = '' as $$
  select coalesce(jsonb_agg(to_jsonb(page) - 'created_at' order by page.spent_on desc, page.created_at desc, page.id), '[]')
  from (
    select e.id, e.title, e.spent_on, e.created_at, e.total::text as total, e.category_id as category,
      (select jsonb_agg(p.person_id) from public.expense_payers p where p.expense_id = e.id) as payers,
      (select jsonb_object_agg(s.person_id, s.amount::text) from public.expense_shares s where s.expense_id = e.id) as shares,
      (select count(*) from public.expense_attachments a where a.expense_id = e.id) as files
    from public.expenses e
    where e.household_id = target_household
      and (in_category is null or e.category_id in (
        select c.id from public.categories c where in_category in (c.id, c.parent_id)
      ))
    order by e.spent_on desc, e.created_at desc, e.id
    limit 50 offset greatest(skip, 0)
  ) page;
$$;

create or replace function public.expense_detail(target_expense uuid) returns jsonb
language sql stable security invoker set search_path = '' as $$
  select jsonb_build_object(
    'id', e.id, 'title', e.title, 'spent_on', e.spent_on, 'note', e.note, 'version', e.version,
    'bill_discount', e.bill_discount::text, 'tax', e.tax::text, 'tip', e.tip::text, 'total', e.total::text,
    'createdBy', e.created_by, 'category', e.category_id,
    'items', (
      select jsonb_agg(jsonb_build_object(
        'name', i.name, 'price', i.price::text, 'discount', i.discount::text,
        'people', (select jsonb_agg(ip.person_id) from public.expense_item_people ip where ip.item_id = i.id)
      ) order by i.position)
      from public.expense_items i where i.expense_id = e.id
    ),
    'payers', (
      select jsonb_agg(jsonb_build_object(
        'person', p.person_id, 'amount', p.amount::text, 'account', p.account_id, 'account_name', p.account_name
      ) order by p.amount desc, p.person_id)
      from public.expense_payers p where p.expense_id = e.id
    ),
    'shares', (
      select jsonb_agg(jsonb_build_object('person', s.person_id, 'amount', s.amount::text) order by s.amount desc, s.person_id)
      from public.expense_shares s where s.expense_id = e.id
    ),
    'files', coalesce((
      select jsonb_agg(a.path order by a.created_at) from public.expense_attachments a where a.expense_id = e.id
    ), '[]')
  )
  from public.expenses e where e.id = target_expense;
$$;

-- Access ---------------------------------------------------------------------

alter table public.categories enable row level security;
alter table public.recurring_bills enable row level security;
create policy "members read" on public.categories
  for select to authenticated using (private.is_member(household_id));
create policy "members read" on public.recurring_bills
  for select to authenticated using (private.is_member(household_id));

revoke all on public.categories, public.recurring_bills from public, anon, authenticated;
grant select on public.categories, public.recurring_bills to authenticated;

revoke execute on all functions in schema private from public, anon, authenticated;
grant execute on function
  private.is_member(uuid), private.is_admin(uuid), private.shares_household_with(uuid),
  private.bill_household(text), private.can_add_bill(text), private.due_date(public.recurring_bills, integer),
  private.household_money(uuid), private.has_amounts(uuid)
  to authenticated;

revoke execute on function
  public.save_expense(uuid, uuid, jsonb, integer), public.household_money(uuid),
  public.household_expenses(uuid, integer, uuid), public.household_categories(uuid), public.household_bills(uuid),
  public.add_category(uuid, text, uuid), public.rename_category(uuid, text), public.remove_category(uuid),
  public.save_recurring_bill(uuid, uuid, jsonb), public.skip_recurring_bill(uuid, date),
  public.delete_recurring_bill(uuid)
  from public, anon, authenticated;
grant execute on function
  public.save_expense(uuid, uuid, jsonb, integer), public.household_money(uuid),
  public.household_expenses(uuid, integer, uuid), public.household_categories(uuid), public.household_bills(uuid),
  public.add_category(uuid, text, uuid), public.rename_category(uuid, text), public.remove_category(uuid),
  public.save_recurring_bill(uuid, uuid, jsonb), public.skip_recurring_bill(uuid, date),
  public.delete_recurring_bill(uuid)
  to authenticated;
