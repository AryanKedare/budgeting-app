-- Each person's own expenses, budgets and monthly report.
--
-- Everything here belongs to one person. Nobody else can read it, household admins included.
-- The report adds that person's share of household bills. Amounts in different currencies are
-- never added together.

-- Categories -----------------------------------------------------------------
-- One level only. A household category with the same name as one of these counts as the same
-- thing, so "Groceries" covers what somebody buys alone and their share of the household's.

create table public.personal_categories (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null default auth.uid() references public.profiles (id) on delete cascade,
  name text not null check (char_length(btrim(name)) between 1 and 40),
  icon text, -- a name the app knows
  position integer not null default 1000
);
create unique index personal_categories_name_idx on public.personal_categories (owner_id, lower(btrim(name)));

create function private.add_personal_categories(person uuid) returns void
language sql security definer set search_path = '' as $$
  insert into public.personal_categories (owner_id, name, icon, position)
  values
    (person, 'Groceries', 'groceries', 1),
    (person, 'Eating out', 'restaurant', 2),
    (person, 'Transport', 'transport', 3),
    (person, 'Shopping', 'shopping', 4),
    (person, 'Health', 'health', 5),
    (person, 'Fun', 'fun', 6),
    (person, 'Travel', 'travel', 7),
    (person, 'Home bills', 'home', 8),
    (person, 'Home and repairs', 'repairs', 9),
    (person, 'Other', 'other', 10);
$$;

create function private.start_personal_categories() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  perform private.add_personal_categories(new.id);
  return null;
end;
$$;
create trigger start_personal_categories after insert on public.profiles
for each row execute function private.start_personal_categories();

-- People who already have an account get them too.
select private.add_personal_categories(id) from public.profiles;

-- Expenses -------------------------------------------------------------------

create table public.personal_expenses (
  id uuid primary key, -- chosen by the app, so a retried save cannot create a copy
  owner_id uuid not null references public.profiles (id) on delete cascade,
  title text not null check (char_length(btrim(title)) between 1 and 120),
  category_id uuid references public.personal_categories (id) on delete set null,
  amount private.amount not null check (amount > 0),
  -- Kept with the expense: changing your currency later must not relabel old amounts.
  currency text not null check (currency ~ '^[A-Z]{3}$'),
  spent_on date not null check (spent_on between '1970-01-01' and '2200-01-01'),
  note text not null default '' check (char_length(note) <= 1000),
  account_id uuid references public.payment_accounts (id) on delete set null,
  account_name text, -- kept if the account is later removed
  created_at timestamptz not null default now()
);
create index personal_expenses_month_idx on public.personal_expenses (owner_id, spent_on);
create index personal_expenses_category_idx on public.personal_expenses (category_id);
create index personal_expenses_account_idx on public.personal_expenses (account_id);

create table public.personal_attachments (
  id uuid primary key default gen_random_uuid(),
  expense_id uuid not null references public.personal_expenses (id) on delete cascade,
  path text not null unique,
  created_at timestamptz not null default now()
);
create index personal_attachments_expense_idx on public.personal_attachments (expense_id);

create function public.save_personal_expense(expense_id uuid, expense jsonb, is_new boolean) returns void
language plpgsql security definer set search_path = '' as $$
declare
  old public.personal_expenses;
  new_account uuid := (expense ->> 'account')::uuid;
  paid_with text;
begin
  if auth.uid() is null then
    raise exception 'not_signed_in' using errcode = '42501';
  end if;
  -- Makes a double tap wait for the first save.
  perform pg_advisory_xact_lock(hashtextextended(save_personal_expense.expense_id::text, 0));
  select * into old from public.personal_expenses e where e.id = save_personal_expense.expense_id for update;
  -- Somebody else's looks exactly like one that does not exist.
  if (old.id is null and not is_new) or old.owner_id <> auth.uid() then
    raise exception 'expense_gone' using errcode = 'P0002';
  end if;

  if expense ->> 'category' is not null and not exists (
    select 1 from public.personal_categories c
    where c.id = (expense ->> 'category')::uuid and c.owner_id = auth.uid()
  ) then
    raise exception 'unknown_category' using errcode = 'P0001';
  end if;
  if new_account is not null then
    select a.name into paid_with from public.payment_accounts a where a.id = new_account and a.owner_id = auth.uid();
    if not found then
      raise exception 'wrong_account' using errcode = 'P0001';
    end if;
  elsif old.account_id is null and old.account_name = expense ->> 'account_name' then
    paid_with := old.account_name; -- the account itself has been removed
  end if;

  insert into public.personal_expenses as e
    (id, owner_id, title, category_id, amount, currency, spent_on, note, account_id, account_name)
  values (
    save_personal_expense.expense_id, auth.uid(), btrim(expense ->> 'title'), (expense ->> 'category')::uuid,
    (expense ->> 'amount')::numeric, expense ->> 'currency', (expense ->> 'spent_on')::date,
    btrim(coalesce(expense ->> 'note', '')), new_account, paid_with
  )
  on conflict (id) do update set
    title = excluded.title, category_id = excluded.category_id, amount = excluded.amount, currency = excluded.currency,
    spent_on = excluded.spent_on, note = excluded.note, account_id = excluded.account_id,
    account_name = excluded.account_name;
end;
$$;

-- Returns the bill files to remove from storage.
create function public.delete_personal_expense(target_expense uuid) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  paths jsonb;
begin
  select coalesce(jsonb_agg(a.path), '[]') into paths
  from public.personal_attachments a join public.personal_expenses e on e.id = a.expense_id
  where e.id = target_expense and e.owner_id = auth.uid();
  delete from public.personal_expenses where id = target_expense and owner_id = auth.uid();
  return paths;
end;
$$;

-- Bills ----------------------------------------------------------------------
-- In a bucket of their own, at <person>/<expense>/<file>.jpg or .pdf, so no rule about
-- household bills can ever reach them.

create function private.can_add_personal_bill(path text) returns boolean
language sql stable security definer set search_path = '' as $$
  select path ~ '^[0-9a-f-]{36}/[0-9a-f-]{36}/[0-9a-f-]{36}\.(jpg|pdf)$' and exists (
    select 1 from public.personal_expenses e
    where e.owner_id = (select auth.uid())
      and e.owner_id::text = split_part(path, '/', 1) and e.id::text = split_part(path, '/', 2)
  );
$$;

create function public.add_personal_attachment(target_expense uuid, file_path text) returns void
language plpgsql security definer set search_path = '' as $$
begin
  if not private.can_add_personal_bill(file_path) or split_part(file_path, '/', 2) <> target_expense::text then
    raise exception 'expense_gone' using errcode = 'P0002';
  end if;
  insert into public.personal_attachments (expense_id, path) values (target_expense, file_path);
end;
$$;

create function public.remove_personal_attachment(file_path text) returns void
language sql security definer set search_path = '' as $$
  delete from public.personal_attachments a using public.personal_expenses e
  where a.path = file_path and e.id = a.expense_id and e.owner_id = (select auth.uid());
$$;

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('personal-bills', 'personal-bills', false, 10485760, array['image/jpeg', 'application/pdf']);

create policy "owners read personal bills" on storage.objects for select to authenticated
  using (bucket_id = 'personal-bills' and split_part(name, '/', 1) = (select auth.uid())::text);
create policy "owners add personal bills" on storage.objects for insert to authenticated
  with check (bucket_id = 'personal-bills' and private.can_add_personal_bill(name));
create policy "owners remove personal bills" on storage.objects for delete to authenticated
  using (bucket_id = 'personal-bills' and split_part(name, '/', 1) = (select auth.uid())::text);

-- Budgets --------------------------------------------------------------------
-- A budget holds from its month until a later one replaces it, so changing it now does not
-- rewrite how earlier months went.

create table public.personal_budgets (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null references public.profiles (id) on delete cascade,
  category_id uuid references public.personal_categories (id) on delete cascade, -- null is everything together
  currency text not null check (currency ~ '^[A-Z]{3}$'),
  starts date not null check (extract(day from starts) = 1),
  amount private.amount check (amount > 0) -- null means no budget from then on
);
create unique index personal_budgets_idx
  on public.personal_budgets (owner_id, currency, coalesce(category_id, owner_id), starts);
create index personal_budgets_category_idx on public.personal_budgets (category_id);

-- `budgets` holds only what changed: [{"category": id or null, "amount": "300" or null}]
create function public.save_budgets(any_day date, budget_currency text, budgets jsonb) returns void
language plpgsql security definer set search_path = '' as $$
begin
  if auth.uid() is null then
    raise exception 'not_signed_in' using errcode = '42501';
  end if;
  if exists (
    select 1 from jsonb_array_elements(budgets) b
    where b ->> 'category' is not null and not exists (
      select 1 from public.personal_categories c where c.id = (b ->> 'category')::uuid and c.owner_id = auth.uid()
    )
  ) then
    raise exception 'unknown_category' using errcode = 'P0001';
  end if;
  insert into public.personal_budgets (owner_id, category_id, currency, starts, amount)
  select auth.uid(), (b ->> 'category')::uuid, budget_currency, date_trunc('month', any_day::timestamp)::date,
    (b ->> 'amount')::numeric
  from jsonb_array_elements(budgets) b
  on conflict (owner_id, currency, coalesce(category_id, owner_id), starts) do update set amount = excluded.amount;
end;
$$;

-- Reading --------------------------------------------------------------------

create function public.my_categories() returns jsonb
language sql stable security invoker set search_path = '' as $$
  select coalesce(jsonb_agg(jsonb_build_object('id', c.id, 'name', c.name, 'icon', c.icon)
    order by c.position, lower(c.name)), '[]')
  from public.personal_categories c where c.owner_id = (select auth.uid());
$$;

create function public.personal_expense(target_expense uuid) returns jsonb
language sql stable security invoker set search_path = '' as $$
  select jsonb_build_object(
    'id', e.id, 'title', e.title, 'category', e.category_id, 'amount', e.amount::text, 'currency', e.currency,
    'spent_on', e.spent_on, 'note', e.note, 'account', e.account_id, 'account_name', e.account_name,
    'files', coalesce((
      select jsonb_agg(a.path order by a.created_at) from public.personal_attachments a where a.expense_id = e.id
    ), '[]')
  )
  from public.personal_expenses e where e.id = target_expense and e.owner_id = (select auth.uid());
$$;

-- Everything behind one month's report. Runs with full access because somebody who has moved out
-- still spent that money, so every part of it must stay limited to the caller's own rows.
create function public.my_month(any_day date) returns jsonb
language sql stable security definer set search_path = '' as $$
  with span as (
    select date_trunc('month', any_day::timestamp)::date as first,
      (date_trunc('month', any_day::timestamp) + interval '1 month')::date as next,
      (date_trunc('month', any_day::timestamp) - interval '11 months')::date as year_ago
  ),
  own as (
    select e.*, c.name as category_name, c.icon,
      (select count(*) from public.personal_attachments a where a.expense_id = e.id) as files
    from span, public.personal_expenses e
    left join public.personal_categories c on c.id = e.category_id
    where e.owner_id = (select auth.uid()) and e.spent_on >= span.year_ago and e.spent_on < span.next
  ),
  shared as (
    select e.id, e.household_id, h.name as household_name, h.currency, e.title, e.spent_on, e.created_at,
      e.category_id, coalesce(s.amount, 0) as share, coalesce(p.amount, 0) as paid, p.account_name,
      (select count(*) from public.expense_attachments a where a.expense_id = e.id) as files
    from span, public.household_people hp
    join public.households h on h.id = hp.household_id
    join public.expenses e on e.household_id = hp.household_id
    left join public.expense_shares s on s.expense_id = e.id and s.person_id = hp.id
    left join public.expense_payers p on p.expense_id = e.id and p.person_id = hp.id
    where hp.user_id = (select auth.uid()) and (s.expense_id is not null or p.expense_id is not null)
      and e.spent_on >= span.year_ago and e.spent_on < span.next
  ),
  entries as (
    select o.id, null::uuid as household, null as household_name, o.title, o.spent_on, o.created_at, o.currency,
      o.category_id as category, o.category_name, o.icon, o.amount::text as share, o.amount::text as paid,
      o.account_name, o.files
    from own o, span where o.spent_on >= span.first
    union all
    select s.id, s.household_id, s.household_name, s.title, s.spent_on, s.created_at, s.currency,
      mine.id, coalesce(mine.name, top.name), coalesce(mine.icon, top.icon), s.share::text, s.paid::text,
      s.account_name, s.files
    from span, shared s
    left join public.categories c on c.id = s.category_id
    left join public.categories top on top.id = coalesce(c.parent_id, c.id)
    left join public.personal_categories mine
      on mine.owner_id = (select auth.uid()) and lower(btrim(mine.name)) = lower(btrim(top.name))
    where s.spent_on >= span.first
  )
  select jsonb_build_object(
    'currency', (select p.currency from public.profiles p where p.id = (select auth.uid())),
    'entries', coalesce((
      select jsonb_agg(to_jsonb(e) - 'created_at' order by e.spent_on desc, e.created_at desc, e.id) from entries e
    ), '[]'),
    'repayments', coalesce((
      select jsonb_agg(jsonb_build_object(
        'id', s.id, 'currency', h.currency, 'amount', s.amount::text, 'made', s.from_person = hp.id,
        'account_name', case when s.from_person = hp.id then s.account_name end
      ) order by s.paid_on, s.created_at, s.id)
      from span, public.household_people hp
      join public.households h on h.id = hp.household_id
      join public.settlements s on hp.id in (s.from_person, s.to_person)
      where hp.user_id = (select auth.uid()) and s.paid_on >= span.first and s.paid_on < span.next
    ), '[]'),
    'months', coalesce((
      select jsonb_agg(jsonb_build_object(
        'month', t.month, 'currency', t.currency, 'personal', t.personal::text, 'household', t.household::text
      ) order by t.month, t.currency)
      from (
        select date_trunc('month', x.spent_on::timestamp)::date as month, x.currency,
          sum(x.personal) as personal, sum(x.household) as household
        from (
          select o.spent_on, o.currency, o.amount as personal, 0 as household from own o
          union all select s.spent_on, s.currency, 0, s.share from shared s where s.share > 0
        ) x
        group by 1, 2
      ) t
    ), '[]'),
    'budgets', coalesce((
      select jsonb_agg(jsonb_build_object(
        'category', b.category_id, 'name', c.name, 'icon', c.icon, 'currency', b.currency, 'amount', b.amount::text
      ) order by b.category_id is not null, c.position, lower(c.name))
      from (
        select distinct on (pb.currency, pb.category_id) pb.* from public.personal_budgets pb, span
        where pb.owner_id = (select auth.uid()) and pb.starts <= span.first
        order by pb.currency, pb.category_id, pb.starts desc
      ) b
      left join public.personal_categories c on c.id = b.category_id
      where b.amount is not null
    ), '[]')
  );
$$;

-- Access ---------------------------------------------------------------------

alter table public.personal_categories enable row level security;
alter table public.personal_expenses enable row level security;
alter table public.personal_attachments enable row level security;
alter table public.personal_budgets enable row level security;

create policy "owner reads" on public.personal_categories
  for select to authenticated using (owner_id = (select auth.uid()));
create policy "owner adds" on public.personal_categories
  for insert to authenticated with check (owner_id = (select auth.uid()));
create policy "owner renames" on public.personal_categories
  for update to authenticated using (owner_id = (select auth.uid())) with check (owner_id = (select auth.uid()));
create policy "owner removes" on public.personal_categories
  for delete to authenticated using (owner_id = (select auth.uid()));
create policy "owner reads" on public.personal_expenses
  for select to authenticated using (owner_id = (select auth.uid()));
create policy "owner reads" on public.personal_attachments
  for select to authenticated using (exists (select 1 from public.personal_expenses e where e.id = expense_id));
create policy "owner reads" on public.personal_budgets
  for select to authenticated using (owner_id = (select auth.uid()));

revoke all on public.personal_categories, public.personal_expenses, public.personal_attachments,
  public.personal_budgets
  from public, anon, authenticated;
grant select on public.personal_categories, public.personal_expenses, public.personal_attachments,
  public.personal_budgets
  to authenticated;
grant insert (name), update (name), delete on public.personal_categories to authenticated;

revoke execute on all functions in schema private from public, anon, authenticated;
grant execute on function
  private.is_member(uuid), private.is_admin(uuid), private.shares_household_with(uuid),
  private.bill_household(text), private.can_add_bill(text), private.due_date(public.recurring_bills, integer),
  private.household_money(uuid), private.has_amounts(uuid), private.known_prices(uuid),
  private.can_add_personal_bill(text)
  to authenticated;

revoke execute on function
  public.save_personal_expense(uuid, jsonb, boolean), public.delete_personal_expense(uuid),
  public.add_personal_attachment(uuid, text), public.remove_personal_attachment(text),
  public.save_budgets(date, text, jsonb), public.my_categories(), public.personal_expense(uuid),
  public.my_month(date)
  from public, anon, authenticated;
grant execute on function
  public.save_personal_expense(uuid, jsonb, boolean), public.delete_personal_expense(uuid),
  public.add_personal_attachment(uuid, text), public.remove_personal_attachment(text),
  public.save_budgets(date, text, jsonb), public.my_categories(), public.personal_expense(uuid),
  public.my_month(date)
  to authenticated;
