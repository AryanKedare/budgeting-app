-- Shared expenses, exact splits, payment accounts, bill files and settling up.
--
-- Money rules
--   * Amounts are exact decimals, stored as typed and never rounded.
--   * The app works out the split; save_expense() refuses anything where the items,
--     payers and shares do not add up to exactly the same total.
--   * Amounts are returned to the app as text, because JSON numbers are not exact.

-- NaN sorts above every number, so the upper bound also rejects NaN and infinity.
create domain private.amount as numeric check (value >= 0 and value < 1e13);

-- People in the books --------------------------------------------------------
-- Expenses point here rather than at members, so past bills and debts survive when
-- somebody leaves the household or deletes their account.

create table public.household_people (
  id uuid primary key default gen_random_uuid(),
  household_id uuid not null references public.households (id) on delete cascade,
  user_id uuid references public.profiles (id) on delete set null,
  name text not null,
  unique (household_id, user_id)
);
create index household_people_user_idx on public.household_people (user_id);

create function private.add_person() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  insert into public.household_people (household_id, user_id, name)
  select new.household_id, new.user_id, display_name from public.profiles where id = new.user_id
  on conflict (household_id, user_id) do nothing;
  return null;
end;
$$;
create trigger add_person after insert on public.household_members
for each row execute function private.add_person();

create function private.rename_person() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  update public.household_people set name = new.display_name where user_id = new.id;
  return null;
end;
$$;
create trigger rename_person after update of display_name on public.profiles
for each row execute function private.rename_person();

insert into public.household_people (household_id, user_id, name)
select m.household_id, m.user_id, p.display_name
from public.household_members m join public.profiles p on p.id = m.user_id;

-- Tables ---------------------------------------------------------------------

-- Nicknames such as "HDFC card". Anything that looks like an account number is refused.
create table public.payment_accounts (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null default auth.uid() references public.profiles (id) on delete cascade,
  name text not null
    constraint account_name_length check (char_length(btrim(name)) between 1 and 40)
    constraint account_name_not_a_number check (name !~ '(\d[ -]?){8,}'),
  -- Whether housemates may pick it when they record something the owner paid for.
  shared boolean not null default true,
  created_at timestamptz not null default now()
);
create index payment_accounts_owner_idx on public.payment_accounts (owner_id);

create table public.expenses (
  id uuid primary key, -- chosen by the app, so a retried save cannot create a copy
  household_id uuid not null references public.households (id) on delete cascade,
  title text not null check (char_length(btrim(title)) between 1 and 120),
  spent_on date not null,
  note text not null default '' check (char_length(note) <= 1000),
  bill_discount private.amount not null,
  tax private.amount not null,
  tip private.amount not null,
  total private.amount not null,
  created_by uuid references public.profiles (id) on delete set null,
  created_at timestamptz not null default now(),
  version integer not null default 1
);
create index expenses_list_idx on public.expenses (household_id, spent_on desc, created_at desc);
create index expenses_created_by_idx on public.expenses (created_by);

create table public.expense_items (
  id uuid primary key default gen_random_uuid(),
  expense_id uuid not null references public.expenses (id) on delete cascade,
  position integer not null,
  name text not null check (char_length(btrim(name)) between 1 and 120),
  price private.amount not null,
  discount private.amount not null,
  unique (expense_id, position),
  constraint discount_too_big check (discount <= price)
);

create table public.expense_item_people (
  item_id uuid not null references public.expense_items (id) on delete cascade,
  person_id uuid not null references public.household_people (id) on delete cascade,
  primary key (item_id, person_id)
);
create index expense_item_people_person_idx on public.expense_item_people (person_id);

create table public.expense_payers (
  expense_id uuid not null references public.expenses (id) on delete cascade,
  person_id uuid not null references public.household_people (id) on delete cascade,
  amount private.amount not null,
  account_id uuid references public.payment_accounts (id) on delete set null,
  account_name text, -- kept if the account is later removed
  primary key (expense_id, person_id)
);
create index expense_payers_person_idx on public.expense_payers (person_id);
create index expense_payers_account_idx on public.expense_payers (account_id);

create table public.expense_shares (
  expense_id uuid not null references public.expenses (id) on delete cascade,
  person_id uuid not null references public.household_people (id) on delete cascade,
  amount private.amount not null,
  primary key (expense_id, person_id)
);
create index expense_shares_person_idx on public.expense_shares (person_id);

create table public.expense_attachments (
  id uuid primary key default gen_random_uuid(),
  expense_id uuid not null references public.expenses (id) on delete cascade,
  path text not null unique,
  created_by uuid references public.profiles (id) on delete set null,
  created_at timestamptz not null default now()
);
create index expense_attachments_expense_idx on public.expense_attachments (expense_id);
create index expense_attachments_created_by_idx on public.expense_attachments (created_by);

create table public.settlements (
  id uuid primary key,
  household_id uuid not null references public.households (id) on delete cascade,
  from_person uuid not null references public.household_people (id) on delete cascade,
  to_person uuid not null references public.household_people (id) on delete cascade,
  amount private.amount not null check (amount > 0),
  account_id uuid references public.payment_accounts (id) on delete set null,
  account_name text,
  paid_on date not null,
  created_by uuid references public.profiles (id) on delete set null,
  created_at timestamptz not null default now(),
  check (from_person <> to_person)
);
create index settlements_list_idx on public.settlements (household_id, paid_on desc, created_at desc);
create index settlements_from_idx on public.settlements (from_person);
create index settlements_to_idx on public.settlements (to_person);
create index settlements_account_idx on public.settlements (account_id);
create index settlements_created_by_idx on public.settlements (created_by);

-- Currency lock --------------------------------------------------------------

create function private.lock_currency() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if new.currency <> old.currency and (
    exists (select 1 from public.expenses where household_id = old.id)
    or exists (select 1 from public.settlements where household_id = old.id)
  ) then
    raise exception 'currency_locked' using errcode = 'P0001';
  end if;
  return new;
end;
$$;
create trigger lock_currency before update of currency on public.households
for each row execute function private.lock_currency();

-- Access helpers -------------------------------------------------------------

create function private.can_edit_expense(target_expense uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.expenses e
    where e.id = target_expense
      and private.is_member(e.household_id)
      and (e.created_by = (select auth.uid()) or private.is_admin(e.household_id))
  );
$$;

-- Bill files live at <household>/<expense>/<file>.jpg or .pdf
create function private.bill_household(path text) returns uuid
language sql immutable set search_path = '' as $$
  select case when path ~ '^[0-9a-f-]{36}/[0-9a-f-]{36}/[0-9a-f-]{36}\.(jpg|pdf)$'
    then split_part(path, '/', 1)::uuid end;
$$;
create function private.bill_expense(path text) returns uuid
language sql immutable set search_path = '' as $$
  select case when path ~ '^[0-9a-f-]{36}/[0-9a-f-]{36}/[0-9a-f-]{36}\.(jpg|pdf)$'
    then split_part(path, '/', 2)::uuid end;
$$;
create function private.can_add_bill(path text) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.expenses
    where id = private.bill_expense(path) and household_id = private.bill_household(path)
  ) and private.can_edit_expense(private.bill_expense(path));
$$;

-- The account's name, if this person really paid from it and the caller may use it.
create function private.account_name_for(target_account uuid, payer uuid) returns text
language sql stable security definer set search_path = '' as $$
  select a.name
  from public.payment_accounts a
  join public.household_people p on p.user_id = a.owner_id
  where a.id = target_account and p.id = payer
    and (a.shared or a.owner_id = (select auth.uid()));
$$;

-- Saving ---------------------------------------------------------------------

create function public.save_expense(
  target_household uuid, expense_id uuid, expense jsonb, expected_version integer default null
) returns integer
language plpgsql security definer set search_path = '' as $$
declare
  old public.expenses;
  old_payers jsonb := '[]';
  known uuid[] := '{}';  -- people already on this expense, who may since have left
  item jsonb;
  payer jsonb;
  old_payer jsonb;
  new_item uuid;
  place integer := 0;
  subtotal numeric := 0;
  new_total numeric;
  paid_with text;
  new_version integer := 1;
begin
  if not private.is_member(target_household) then
    raise exception 'not_allowed' using errcode = '42501';
  end if;
  -- Holds the currency still, and makes a double tap wait for the first save.
  perform 1 from public.households where id = target_household for share;
  perform pg_advisory_xact_lock(hashtextextended(save_expense.expense_id::text, 0));

  select * into old from public.expenses e where e.id = save_expense.expense_id for update;
  if found then
    if old.household_id <> target_household or not private.can_edit_expense(old.id) then
      raise exception 'not_your_expense' using errcode = '42501';
    end if;
    -- No expected version means a retried first save, which is fine only if nobody has edited it.
    if old.version <> coalesce(expected_version, 1)
      or (expected_version is null and old.created_by is distinct from auth.uid())
    then
      raise exception 'changed_elsewhere' using errcode = 'P0001';
    end if;
    select coalesce(jsonb_agg(to_jsonb(p)), '[]') into old_payers
    from public.expense_payers p where p.expense_id = old.id;
    select coalesce(array_agg(person_id), '{}') into known from (
      select s.person_id from public.expense_shares s where s.expense_id = old.id
      union select p.person_id from public.expense_payers p where p.expense_id = old.id
    ) everyone;
    new_version := old.version + 1;
    delete from public.expense_items i where i.expense_id = old.id;
    delete from public.expense_payers p where p.expense_id = old.id;
    delete from public.expense_shares s where s.expense_id = old.id;
  elsif expected_version is not null then
    raise exception 'expense_gone' using errcode = 'P0002';
  end if;

  if jsonb_array_length(expense -> 'items') not between 1 and 200 then
    raise exception 'no_items' using errcode = 'P0001';
  end if;
  select sum((i ->> 'price')::private.amount - (i ->> 'discount')::private.amount) into subtotal
  from jsonb_array_elements(expense -> 'items') i;
  if (expense ->> 'bill_discount')::private.amount > subtotal then
    raise exception 'discount_too_big' using errcode = 'P0001';
  end if;
  new_total := subtotal - (expense ->> 'bill_discount')::numeric
    + (expense ->> 'tax')::private.amount + (expense ->> 'tip')::private.amount;

  insert into public.expenses as e
    (id, household_id, title, spent_on, note, bill_discount, tax, tip, total, created_by)
  values (
    save_expense.expense_id, target_household, btrim(expense ->> 'title'), (expense ->> 'spent_on')::date,
    btrim(coalesce(expense ->> 'note', '')), (expense ->> 'bill_discount')::numeric,
    (expense ->> 'tax')::numeric, (expense ->> 'tip')::numeric, new_total, auth.uid()
  )
  on conflict (id) do update set
    title = excluded.title, spent_on = excluded.spent_on, note = excluded.note,
    bill_discount = excluded.bill_discount, tax = excluded.tax, tip = excluded.tip,
    total = excluded.total, version = new_version;

  for item in select value from jsonb_array_elements(expense -> 'items') loop
    place := place + 1;
    insert into public.expense_items (expense_id, position, name, price, discount)
    values (save_expense.expense_id, place, btrim(item ->> 'name'), (item ->> 'price')::numeric, (item ->> 'discount')::numeric)
    returning id into new_item;
    insert into public.expense_item_people (item_id, person_id)
    select new_item, value::uuid from jsonb_array_elements_text(item -> 'people');
    if not found then
      raise exception 'item_needs_people' using errcode = 'P0001';
    end if;
  end loop;

  for payer in select value from jsonb_array_elements(expense -> 'payers') loop
    select value into old_payer from jsonb_array_elements(old_payers)
    where value ->> 'person_id' = payer ->> 'person';
    paid_with := null;
    if payer ->> 'account' is not null then
      paid_with := private.account_name_for((payer ->> 'account')::uuid, (payer ->> 'person')::uuid);
      -- Someone else editing must not lose an account they cannot pick themselves.
      if paid_with is null and old_payer ->> 'account_id' = payer ->> 'account' then
        paid_with := old_payer ->> 'account_name';
      end if;
      if paid_with is null then
        raise exception 'wrong_account' using errcode = 'P0001';
      end if;
    elsif old_payer ->> 'account_id' is null and old_payer ->> 'account_name' = payer ->> 'account_name' then
      paid_with := old_payer ->> 'account_name'; -- the account itself has been removed
    end if;
    insert into public.expense_payers (expense_id, person_id, amount, account_id, account_name)
    values (save_expense.expense_id, (payer ->> 'person')::uuid, (payer ->> 'amount')::numeric, (payer ->> 'account')::uuid, paid_with);
  end loop;

  insert into public.expense_shares (expense_id, person_id, amount)
  select save_expense.expense_id, (s ->> 'person')::uuid, (s ->> 'amount')::numeric
  from jsonb_array_elements(expense -> 'shares') s;

  -- Everybody involved must live here now, or already be on this expense.
  if exists (
    select 1 from (
      select s.person_id from public.expense_shares s where s.expense_id = save_expense.expense_id
      union select p.person_id from public.expense_payers p where p.expense_id = save_expense.expense_id
    ) involved
    where not involved.person_id = any (known) and not exists (
      select 1 from public.household_people hp
      join public.household_members m on m.household_id = hp.household_id and m.user_id = hp.user_id
      where hp.id = involved.person_id and hp.household_id = target_household
    )
  ) then
    raise exception 'unknown_person' using errcode = 'P0001';
  end if;

  if (select sum(p.amount) from public.expense_payers p where p.expense_id = save_expense.expense_id)
    is distinct from new_total then
    raise exception 'payers_do_not_match' using errcode = 'P0001';
  end if;

  -- Shares must total exactly, cover exactly the people on the items, and each be
  -- within one unit of that person's true part.
  if (select sum(s.amount) from public.expense_shares s where s.expense_id = save_expense.expense_id)
      is distinct from new_total
    or exists (
      select 1
      from (
        select ip.person_id,
          sum((i.price - i.discount) / (
            select count(*) from public.expense_item_people n where n.item_id = i.id
          )) as had
        from public.expense_items i join public.expense_item_people ip on ip.item_id = i.id
        where i.expense_id = save_expense.expense_id
        group by ip.person_id
      ) fair
      full join (
        select s.person_id, s.amount from public.expense_shares s where s.expense_id = save_expense.expense_id
      ) given using (person_id)
      where given.amount is null or fair.had is null
        or (subtotal > 0 and abs(given.amount - fair.had * new_total / subtotal) > 1)
    )
  then
    raise exception 'shares_do_not_match' using errcode = 'P0001';
  end if;

  return new_version;
end;
$$;

-- Returns the bill files to remove from storage.
create function public.delete_expense(target_expense uuid) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  paths jsonb;
begin
  if not private.can_edit_expense(target_expense) then
    raise exception 'not_your_expense' using errcode = '42501';
  end if;
  select coalesce(jsonb_agg(path), '[]') into paths
  from public.expense_attachments where expense_id = target_expense;
  delete from public.expenses where id = target_expense;
  return paths;
end;
$$;

create function public.add_attachment(target_expense uuid, file_path text) returns void
language plpgsql security definer set search_path = '' as $$
begin
  if private.bill_expense(file_path) is distinct from target_expense or not private.can_add_bill(file_path) then
    raise exception 'not_your_expense' using errcode = '42501';
  end if;
  insert into public.expense_attachments (expense_id, path, created_by)
  values (target_expense, file_path, auth.uid());
end;
$$;

create function public.remove_attachment(file_path text) returns void
language plpgsql security definer set search_path = '' as $$
begin
  if not private.can_add_bill(file_path) then
    raise exception 'not_your_expense' using errcode = '42501';
  end if;
  delete from public.expense_attachments where path = file_path;
end;
$$;

-- Records a repayment that already happened. The app never moves money.
create function public.save_settlement(
  target_household uuid, settlement_id uuid, payer uuid, receiver uuid,
  amount text, paid_on date, account uuid default null
) returns void
language plpgsql security definer set search_path = '' as $$
declare
  paid_with text;
begin
  if not private.is_member(target_household) or not (
    private.is_admin(target_household)
    or exists (
      select 1 from public.household_people
      where id in (payer, receiver) and household_id = target_household and user_id = auth.uid()
    )
  ) then
    raise exception 'not_your_payment' using errcode = '42501';
  end if;
  if (select count(*) from public.household_people
      where id in (payer, receiver) and household_id = target_household) <> 2 then
    raise exception 'unknown_person' using errcode = 'P0001';
  end if;
  if account is not null then
    paid_with := private.account_name_for(account, payer);
    if paid_with is null then
      raise exception 'wrong_account' using errcode = 'P0001';
    end if;
  end if;
  perform 1 from public.households where id = target_household for share;
  insert into public.settlements
    (id, household_id, from_person, to_person, amount, account_id, account_name, paid_on, created_by)
  values (settlement_id, target_household, payer, receiver, save_settlement.amount::numeric, account, paid_with,
    save_settlement.paid_on, auth.uid())
  on conflict (id) do nothing; -- a retried save
end;
$$;

create function public.delete_settlement(target_settlement uuid) returns void
language plpgsql security definer set search_path = '' as $$
begin
  delete from public.settlements
  where id = target_settlement and private.is_member(household_id)
    and (created_by = auth.uid() or private.is_admin(household_id));
  if not found then
    raise exception 'not_your_payment' using errcode = '42501';
  end if;
end;
$$;

-- Reading --------------------------------------------------------------------
-- These run with the caller's own access, so row-level security still applies.

create function public.household_money(target_household uuid) returns jsonb
language sql stable security invoker set search_path = '' as $$
  select jsonb_build_object(
    'people', coalesce((
      select jsonb_agg(jsonb_build_object(
        'id', p.id, 'userId', p.user_id, 'name', p.name,
        'active', exists (
          select 1 from public.household_members m
          where m.household_id = p.household_id and m.user_id = p.user_id
        ),
        'balance', (
          coalesce((select sum(amount) from public.expense_payers where person_id = p.id), 0)
          - coalesce((select sum(amount) from public.expense_shares where person_id = p.id), 0)
          + coalesce((select sum(amount) from public.settlements where from_person = p.id), 0)
          - coalesce((select sum(amount) from public.settlements where to_person = p.id), 0)
        )::text
      ) order by p.name, p.id)
      from public.household_people p where p.household_id = target_household
    ), '[]'),
    'accounts', coalesce((
      select jsonb_agg(jsonb_build_object('id', a.id, 'ownerId', a.owner_id, 'name', a.name) order by a.name)
      from public.payment_accounts a
      where a.owner_id in (
        select p.user_id from public.household_people p where p.household_id = target_household
      )
    ), '[]'),
    'currencyLocked',
      exists (select 1 from public.expenses where household_id = target_household)
      or exists (select 1 from public.settlements where household_id = target_household)
  );
$$;

create function public.household_expenses(target_household uuid, skip integer default 0) returns jsonb
language sql stable security invoker set search_path = '' as $$
  select coalesce(jsonb_agg(to_jsonb(page) - 'created_at' order by page.spent_on desc, page.created_at desc, page.id), '[]')
  from (
    select e.id, e.title, e.spent_on, e.created_at, e.total::text as total,
      (select jsonb_agg(p.person_id) from public.expense_payers p where p.expense_id = e.id) as payers,
      (select jsonb_object_agg(s.person_id, s.amount::text) from public.expense_shares s where s.expense_id = e.id) as shares,
      (select count(*) from public.expense_attachments a where a.expense_id = e.id) as files
    from public.expenses e
    where e.household_id = target_household
    order by e.spent_on desc, e.created_at desc, e.id
    limit 50 offset greatest(skip, 0)
  ) page;
$$;

create function public.expense_detail(target_expense uuid) returns jsonb
language sql stable security invoker set search_path = '' as $$
  select jsonb_build_object(
    'id', e.id, 'title', e.title, 'spent_on', e.spent_on, 'note', e.note, 'version', e.version,
    'bill_discount', e.bill_discount::text, 'tax', e.tax::text, 'tip', e.tip::text, 'total', e.total::text,
    'createdBy', e.created_by,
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

create function public.household_settlements(target_household uuid) returns jsonb
language sql stable security invoker set search_path = '' as $$
  select coalesce(jsonb_agg(to_jsonb(page) - 'created_at' order by page.paid_on desc, page.created_at desc), '[]')
  from (
    select id, from_person as "from", to_person as "to", amount::text as amount, account_name, paid_on,
      created_by as "createdBy", created_at
    from public.settlements where household_id = target_household
    order by paid_on desc, created_at desc
    limit 100
  ) page;
$$;

-- Row-level security ---------------------------------------------------------

alter table public.household_people enable row level security;
alter table public.payment_accounts enable row level security;
alter table public.expenses enable row level security;
alter table public.expense_items enable row level security;
alter table public.expense_item_people enable row level security;
alter table public.expense_payers enable row level security;
alter table public.expense_shares enable row level security;
alter table public.expense_attachments enable row level security;
alter table public.settlements enable row level security;

create policy "members read" on public.household_people
  for select to authenticated using (private.is_member(household_id));
create policy "members read" on public.expenses
  for select to authenticated using (private.is_member(household_id));
create policy "members read" on public.settlements
  for select to authenticated using (private.is_member(household_id));

-- Parts of an expense are visible to whoever can see the expense.
create policy "members read" on public.expense_items for select to authenticated
  using (exists (select 1 from public.expenses e where e.id = expense_id));
create policy "members read" on public.expense_item_people for select to authenticated
  using (exists (select 1 from public.expense_items i where i.id = item_id));
create policy "members read" on public.expense_payers for select to authenticated
  using (exists (select 1 from public.expenses e where e.id = expense_id));
create policy "members read" on public.expense_shares for select to authenticated
  using (exists (select 1 from public.expenses e where e.id = expense_id));
create policy "members read" on public.expense_attachments for select to authenticated
  using (exists (select 1 from public.expenses e where e.id = expense_id));

create policy "read own and shared" on public.payment_accounts for select to authenticated
  using (owner_id = (select auth.uid()) or (shared and private.shares_household_with(owner_id)));
create policy "add own" on public.payment_accounts for insert to authenticated
  with check (owner_id = (select auth.uid()));
create policy "edit own" on public.payment_accounts for update to authenticated
  using (owner_id = (select auth.uid())) with check (owner_id = (select auth.uid()));
create policy "remove own" on public.payment_accounts for delete to authenticated
  using (owner_id = (select auth.uid()));

-- Bill files -----------------------------------------------------------------

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('bills', 'bills', false, 10485760, array['image/jpeg', 'application/pdf']);

create policy "members read bills" on storage.objects for select to authenticated
  using (bucket_id = 'bills' and private.is_member(private.bill_household(name)));
create policy "editors add bills" on storage.objects for insert to authenticated
  with check (bucket_id = 'bills' and private.can_add_bill(name));
-- The expense may already be gone, so uploaders and admins can always clean up.
create policy "editors remove bills" on storage.objects for delete to authenticated
  using (
    bucket_id = 'bills' and private.is_member(private.bill_household(name)) and (
      owner_id = (select auth.uid())::text
      or private.is_admin(private.bill_household(name))
      or private.can_add_bill(name)
    )
  );

-- Privileges -----------------------------------------------------------------

revoke all on public.household_people, public.payment_accounts, public.expenses, public.expense_items,
  public.expense_item_people, public.expense_payers, public.expense_shares, public.expense_attachments,
  public.settlements
  from public, anon, authenticated;
grant select on public.household_people, public.payment_accounts, public.expenses, public.expense_items,
  public.expense_item_people, public.expense_payers, public.expense_shares, public.expense_attachments,
  public.settlements
  to authenticated;
grant insert (name, shared), update (name, shared), delete on public.payment_accounts to authenticated;

revoke execute on all functions in schema private from public, anon, authenticated;
grant execute on function
  private.is_member(uuid), private.is_admin(uuid), private.shares_household_with(uuid),
  private.bill_household(text), private.can_add_bill(text)
  to authenticated;

revoke execute on function
  public.save_expense(uuid, uuid, jsonb, integer), public.delete_expense(uuid),
  public.add_attachment(uuid, text), public.remove_attachment(text),
  public.save_settlement(uuid, uuid, uuid, uuid, text, date, uuid), public.delete_settlement(uuid),
  public.household_money(uuid), public.household_expenses(uuid, integer),
  public.expense_detail(uuid), public.household_settlements(uuid)
  from public, anon, authenticated;
grant execute on function
  public.save_expense(uuid, uuid, jsonb, integer), public.delete_expense(uuid),
  public.add_attachment(uuid, text), public.remove_attachment(text),
  public.save_settlement(uuid, uuid, uuid, uuid, text, date, uuid), public.delete_settlement(uuid),
  public.household_money(uuid), public.household_expenses(uuid, integer),
  public.expense_detail(uuid), public.household_settlements(uuid)
  to authenticated;
