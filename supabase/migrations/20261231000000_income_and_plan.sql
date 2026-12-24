-- Your own money, continued: income, the parts it goes to (savings, mortgage, investments and your
-- own), a plan for each month, and payments that add themselves when they are due.
--
-- Like everything personal, all of it belongs to one person and nobody else can read it.
-- Money put in a part is not spending: a month's income is spent, put in parts, or left over.

-- Parts ----------------------------------------------------------------------

create table public.personal_parts (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null references public.profiles (id) on delete cascade,
  name text not null check (char_length(btrim(name)) between 1 and 40),
  icon text, -- a name the app knows
  position integer not null, -- also decides its colour, so it never changes
  -- Removed ones stay behind the months they were used in.
  removed boolean not null default false
);
create unique index personal_parts_name_idx on public.personal_parts (owner_id, lower(btrim(name)));

create function private.add_personal_parts(person uuid) returns void
language sql security definer set search_path = '' as $$
  insert into public.personal_parts (owner_id, name, icon, position)
  values (person, 'Savings', 'savings', 1), (person, 'Mortgage', 'mortgage', 2), (person, 'Investments', 'investments', 3);
$$;
create function private.start_personal_parts() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  perform private.add_personal_parts(new.id);
  return null;
end;
$$;
create trigger start_personal_parts after insert on public.profiles
for each row execute function private.start_personal_parts();

-- People who already have an account get them too.
select private.add_personal_parts(id) from public.profiles;

-- Recurring payments ---------------------------------------------------------

create table public.personal_recurring (
  id uuid primary key, -- chosen by the app, so a retried save cannot create a copy
  owner_id uuid not null references public.profiles (id) on delete cascade,
  kind text not null check (kind in ('expense', 'income', 'part')),
  title text not null check (char_length(btrim(title)) between 1 and 120),
  category_id uuid references public.personal_categories (id) on delete set null,
  part_id uuid references public.personal_parts (id) on delete cascade,
  amount private.amount not null check (amount > 0),
  currency text not null check (currency ~ '^[A-Z]{3}$'),
  account_id uuid references public.payment_accounts (id) on delete set null,
  every integer not null check (every between 1 and 24),
  unit text not null check (unit in ('week', 'month', 'year')),
  first_due date not null check (first_due between '1970-01-01' and '2200-01-01'),
  done integer not null default 0 check (done >= 0), -- how many times it has been added
  timezone text not null, -- of its owner, so that it is added when the day starts for them
  created_at timestamptz not null default now(),
  check ((kind = 'part') = (part_id is not null)),
  check (kind = 'expense' or category_id is null)
);
create index personal_recurring_owner_idx on public.personal_recurring (owner_id);
create index personal_recurring_category_idx on public.personal_recurring (category_id);
create index personal_recurring_part_idx on public.personal_recurring (part_id);
create index personal_recurring_account_idx on public.personal_recurring (account_id);
create trigger check_timezone before insert or update of timezone on public.personal_recurring
for each row execute function private.check_timezone();

-- Counted from the first date, like household bills: 31 Jan, 28 Feb, 31 Mar.
create function private.due_date(item public.personal_recurring, times integer) returns date
language sql immutable set search_path = '' as $$
  select case item.unit
    when 'week' then item.first_due + 7 * item.every * times
    when 'month' then (item.first_due + make_interval(months => item.every * times))::date
    else (item.first_due + make_interval(years => item.every * times))::date
  end;
$$;

alter table public.personal_expenses
  add column recurring_id uuid references public.personal_recurring (id) on delete set null,
  add column recurring_due date;
-- One expense for each date, however often the job runs.
create unique index personal_expenses_recurring_idx on public.personal_expenses (recurring_id, recurring_due);

-- Money in, and money put in a part ------------------------------------------

create table public.personal_moves (
  id uuid primary key, -- chosen by the app
  owner_id uuid not null references public.profiles (id) on delete cascade,
  part_id uuid references public.personal_parts (id) on delete cascade, -- null is income
  title text not null check (char_length(btrim(title)) between 1 and 120),
  amount private.amount not null check (amount > 0),
  currency text not null check (currency ~ '^[A-Z]{3}$'),
  moved_on date not null check (moved_on between '1970-01-01' and '2200-01-01'),
  note text not null default '' check (char_length(note) <= 1000),
  account_id uuid references public.payment_accounts (id) on delete set null,
  account_name text, -- kept if the account is later removed
  recurring_id uuid references public.personal_recurring (id) on delete set null,
  recurring_due date,
  created_at timestamptz not null default now()
);
create index personal_moves_month_idx on public.personal_moves (owner_id, moved_on);
create index personal_moves_part_idx on public.personal_moves (part_id);
create index personal_moves_account_idx on public.personal_moves (account_id);
create unique index personal_moves_recurring_idx on public.personal_moves (recurring_id, recurring_due);

-- The plan -------------------------------------------------------------------
-- What you expect to receive, and how much of it goes to each part. It holds from its month until a
-- later one replaces it, like budgets. Spending is planned with the budget for everything together.

create table public.personal_plan (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null references public.profiles (id) on delete cascade,
  part_id uuid references public.personal_parts (id) on delete cascade, -- null is income
  currency text not null check (currency ~ '^[A-Z]{3}$'),
  starts date not null check (extract(day from starts) = 1),
  amount private.amount check (amount > 0) -- null means nothing planned from then on
);
create unique index personal_plan_idx
  on public.personal_plan (owner_id, currency, coalesce(part_id, owner_id), starts);
create index personal_plan_part_idx on public.personal_plan (part_id);

-- Adding what is due ---------------------------------------------------------

-- Every date that has come is added once. After a break, such as a paused database, it catches up.
-- An entry that somebody deletes stays deleted, because its date is counted in `done`.
create function private.add_due_money(moment timestamptz default now(), only_one uuid default null) returns void
language plpgsql security definer set search_path = '' as $$
declare
  item public.personal_recurring;
  due date;
  paid_with text;
begin
  for item in
    select * from public.personal_recurring r
    where (only_one is null or r.id = only_one)
      and private.due_date(r, r.done) <= (moment at time zone r.timezone)::date
    for update skip locked
  loop
    select a.name into paid_with from public.payment_accounts a where a.id = item.account_id;
    loop
      due := private.due_date(item, item.done);
      exit when due > (moment at time zone item.timezone)::date;
      if item.kind = 'expense' then
        insert into public.personal_expenses
          (id, owner_id, title, category_id, amount, currency, spent_on, account_id, account_name, recurring_id, recurring_due)
        values (gen_random_uuid(), item.owner_id, item.title, item.category_id, item.amount, item.currency, due,
          item.account_id, paid_with, item.id, due)
        on conflict (recurring_id, recurring_due) do nothing;
      else
        insert into public.personal_moves
          (id, owner_id, title, part_id, amount, currency, moved_on, account_id, account_name, recurring_id, recurring_due)
        values (gen_random_uuid(), item.owner_id, item.title, item.part_id, item.amount, item.currency, due,
          item.account_id, paid_with, item.id, due)
        on conflict (recurring_id, recurring_due) do nothing;
      end if;
      item.done := item.done + 1;
    end loop;
    update public.personal_recurring set done = item.done where id = item.id;
  end loop;
end;
$$;

-- Every quarter of an hour, because that is how far apart time zones can be.
select cron.schedule('personal-recurring', '*/15 * * * *', 'select private.add_due_money()');

-- Saving ---------------------------------------------------------------------

-- Refuses what belongs to somebody else, and returns the name of the account.
create function private.check_own(category uuid, part uuid, account uuid) returns text
language plpgsql stable security definer set search_path = '' as $$
declare
  account_name text;
begin
  if category is not null and not exists (
    select 1 from public.personal_categories c where c.id = category and c.owner_id = auth.uid()
  ) then
    raise exception 'unknown_category' using errcode = 'P0001';
  end if;
  if part is not null and not exists (
    select 1 from public.personal_parts p where p.id = part and p.owner_id = auth.uid()
  ) then
    raise exception 'unknown_part' using errcode = 'P0001';
  end if;
  if account is not null then
    select a.name into account_name from public.payment_accounts a where a.id = account and a.owner_id = auth.uid();
    if not found then
      raise exception 'wrong_account' using errcode = 'P0001';
    end if;
  end if;
  return account_name;
end;
$$;

-- What is already due is added straight away. What was added before stays as it is.
create function public.save_personal_recurring(item_id uuid, item jsonb) returns void
language plpgsql security definer set search_path = '' as $$
declare
  old public.personal_recurring;
  next_due date := (item ->> 'next_due')::date;
  same_schedule boolean := false;
begin
  if auth.uid() is null then
    raise exception 'not_signed_in' using errcode = '42501';
  end if;
  perform pg_advisory_xact_lock(hashtextextended(item_id::text, 0));
  select * into old from public.personal_recurring r where r.id = item_id for update;
  if found then
    if old.owner_id <> auth.uid() then
      raise exception 'entry_gone' using errcode = 'P0002';
    end if;
    same_schedule := old.every = (item ->> 'every')::integer and old.unit = item ->> 'unit'
      and private.due_date(old, old.done) = next_due;
  end if;
  perform private.check_own((item ->> 'category')::uuid, (item ->> 'part')::uuid, (item ->> 'account')::uuid);

  insert into public.personal_recurring as r
    (id, owner_id, kind, title, category_id, part_id, amount, currency, account_id, every, unit, first_due, timezone)
  values (
    item_id, auth.uid(), item ->> 'kind', btrim(item ->> 'title'), (item ->> 'category')::uuid, (item ->> 'part')::uuid,
    (item ->> 'amount')::numeric, item ->> 'currency', (item ->> 'account')::uuid,
    (item ->> 'every')::integer, item ->> 'unit', next_due, item ->> 'timezone'
  )
  on conflict (id) do update set
    kind = excluded.kind, title = excluded.title, category_id = excluded.category_id, part_id = excluded.part_id,
    amount = excluded.amount, currency = excluded.currency, account_id = excluded.account_id,
    every = excluded.every, unit = excluded.unit, timezone = excluded.timezone,
    -- Changing only the name or amount must not move a "31st of the month" payment to the 28th.
    first_due = case when same_schedule then r.first_due else excluded.first_due end,
    done = case when same_schedule then r.done else 0 end;

  -- A slip in the year must not fill years with payments.
  if not same_schedule and next_due < (now() at time zone (item ->> 'timezone'))::date - 366 then
    raise exception 'starts_too_early' using errcode = 'P0001';
  end if;
  perform private.add_due_money(now(), item_id);
end;
$$;

create function public.delete_personal_recurring(item_id uuid) returns void
language sql security definer set search_path = '' as $$
  delete from public.personal_recurring r where r.id = item_id and r.owner_id = (select auth.uid());
$$;

create function public.save_personal_move(move_id uuid, move jsonb, is_new boolean) returns void
language plpgsql security definer set search_path = '' as $$
declare
  old public.personal_moves;
  new_account uuid := (move ->> 'account')::uuid;
  paid_with text;
begin
  if auth.uid() is null then
    raise exception 'not_signed_in' using errcode = '42501';
  end if;
  perform pg_advisory_xact_lock(hashtextextended(move_id::text, 0));
  select * into old from public.personal_moves m where m.id = move_id for update;
  -- Somebody else's looks exactly like one that does not exist.
  if (old.id is null and not is_new) or old.owner_id <> auth.uid() then
    raise exception 'entry_gone' using errcode = 'P0002';
  end if;
  paid_with := private.check_own(null, (move ->> 'part')::uuid, new_account);
  if new_account is null and old.account_id is null and old.account_name = move ->> 'account_name' then
    paid_with := old.account_name; -- the account itself has been removed
  end if;

  insert into public.personal_moves
    (id, owner_id, part_id, title, amount, currency, moved_on, note, account_id, account_name)
  values (
    move_id, auth.uid(), (move ->> 'part')::uuid, btrim(move ->> 'title'), (move ->> 'amount')::numeric,
    move ->> 'currency', (move ->> 'moved_on')::date, btrim(coalesce(move ->> 'note', '')), new_account, paid_with
  )
  on conflict (id) do update set
    part_id = excluded.part_id, title = excluded.title, amount = excluded.amount, currency = excluded.currency,
    moved_on = excluded.moved_on, note = excluded.note, account_id = excluded.account_id,
    account_name = excluded.account_name;
end;
$$;

create function public.delete_personal_move(move_id uuid) returns void
language sql security definer set search_path = '' as $$
  delete from public.personal_moves m where m.id = move_id and m.owner_id = (select auth.uid());
$$;

-- `plan` holds only what changed: [{"part": id or null for income, "amount": "300" or null}]
create function public.save_plan(any_day date, plan_currency text, plan jsonb) returns void
language plpgsql security definer set search_path = '' as $$
begin
  if auth.uid() is null then
    raise exception 'not_signed_in' using errcode = '42501';
  end if;
  perform private.check_own(null, (p ->> 'part')::uuid, null) from jsonb_array_elements(plan) p;
  insert into public.personal_plan (owner_id, part_id, currency, starts, amount)
  select auth.uid(), (p ->> 'part')::uuid, plan_currency, date_trunc('month', any_day::timestamp)::date,
    (p ->> 'amount')::numeric
  from jsonb_array_elements(plan) p
  on conflict (owner_id, currency, coalesce(part_id, owner_id), starts) do update set amount = excluded.amount;
end;
$$;

-- Adding one that was removed before brings it back, with its history.
create function public.add_part(part_name text) returns uuid
language plpgsql security definer set search_path = '' as $$
declare
  added uuid;
begin
  if auth.uid() is null then
    raise exception 'not_signed_in' using errcode = '42501';
  end if;
  insert into public.personal_parts as p (owner_id, name, position)
  values (auth.uid(), btrim(part_name),
    (select coalesce(max(x.position), 0) + 1 from public.personal_parts x where x.owner_id = auth.uid()))
  on conflict (owner_id, lower(btrim(name))) do update set removed = false where p.removed
  returning p.id into added;
  if added is null then
    raise exception 'part_exists' using errcode = 'P0001';
  end if;
  return added;
end;
$$;

-- Its recurring payments and its plan stop too. What already went to it stays in the months it did.
create function public.remove_part(target_part uuid) returns void
language plpgsql security definer set search_path = '' as $$
begin
  update public.personal_parts p set removed = true where p.id = target_part and p.owner_id = auth.uid();
  delete from public.personal_recurring r where r.part_id = target_part and r.owner_id = auth.uid();
  delete from public.personal_plan p where p.part_id = target_part and p.owner_id = auth.uid();
end;
$$;

-- Reading --------------------------------------------------------------------

create or replace function public.personal_expense(target_expense uuid) returns jsonb
language sql stable security invoker set search_path = '' as $$
  select jsonb_build_object(
    'id', e.id, 'title', e.title, 'category', e.category_id, 'amount', e.amount::text, 'currency', e.currency,
    'spent_on', e.spent_on, 'note', e.note, 'account', e.account_id, 'account_name', e.account_name,
    'recurring', e.recurring_id,
    'files', coalesce((
      select jsonb_agg(a.path order by a.created_at) from public.personal_attachments a where a.expense_id = e.id
    ), '[]')
  )
  from public.personal_expenses e where e.id = target_expense and e.owner_id = (select auth.uid());
$$;

create function public.personal_move(target_move uuid) returns jsonb
language sql stable security invoker set search_path = '' as $$
  select jsonb_build_object(
    'id', m.id, 'title', m.title, 'part', m.part_id, 'amount', m.amount::text, 'currency', m.currency,
    'moved_on', m.moved_on, 'note', m.note, 'account', m.account_id, 'account_name', m.account_name,
    'recurring', m.recurring_id
  )
  from public.personal_moves m where m.id = target_move and m.owner_id = (select auth.uid());
$$;

create function public.my_recurring() returns jsonb
language sql stable security invoker set search_path = '' as $$
  select coalesce(jsonb_agg(jsonb_build_object(
    'id', r.id, 'kind', r.kind, 'title', r.title, 'category', r.category_id, 'part', r.part_id,
    'amount', r.amount::text, 'currency', r.currency, 'account', r.account_id, 'every', r.every, 'unit', r.unit,
    'next_due', private.due_date(r, r.done)
  ) order by private.due_date(r, r.done), lower(r.title), r.id), '[]')
  from public.personal_recurring r where r.owner_id = (select auth.uid());
$$;

-- The report stays as it was, one level down, with the new parts beside it.
alter function public.my_month(date) set schema private;
create function public.my_month(any_day date) returns jsonb
language sql stable security invoker set search_path = '' as $$
  with span as (
    select date_trunc('month', any_day::timestamp)::date as first,
      (date_trunc('month', any_day::timestamp) + interval '1 month')::date as next
  )
  select private.my_month(any_day) || jsonb_build_object(
    'moves', coalesce((
      select jsonb_agg(jsonb_build_object(
        'id', m.id, 'part', m.part_id, 'title', m.title, 'moved_on', m.moved_on, 'currency', m.currency,
        'amount', m.amount::text, 'account_name', m.account_name, 'automatic', m.recurring_due is not null
      ) order by m.moved_on desc, m.created_at desc, m.id)
      from span, public.personal_moves m
      where m.owner_id = (select auth.uid()) and m.moved_on >= span.first and m.moved_on < span.next
    ), '[]'),
    'parts', (
      select coalesce(jsonb_agg(jsonb_build_object('id', p.id, 'name', p.name, 'icon', p.icon, 'removed', p.removed)
        order by p.position, p.id), '[]')
      from public.personal_parts p where p.owner_id = (select auth.uid())
    ),
    'plan', coalesce((
      select jsonb_agg(jsonb_build_object('part', p.part_id, 'currency', p.currency, 'amount', p.amount::text))
      from (
        select distinct on (pp.currency, pp.part_id) pp.* from public.personal_plan pp, span
        where pp.owner_id = (select auth.uid()) and pp.starts <= span.first
        order by pp.currency, pp.part_id, pp.starts desc
      ) p
      where p.amount is not null
    ), '[]'),
    -- The month's expenses that added themselves.
    'automatic', coalesce((
      select jsonb_agg(e.id) from span, public.personal_expenses e
      where e.owner_id = (select auth.uid()) and e.recurring_due is not null
        and e.spent_on >= span.first and e.spent_on < span.next
    ), '[]')
  );
$$;

-- Access ---------------------------------------------------------------------

alter table public.personal_parts enable row level security;
alter table public.personal_recurring enable row level security;
alter table public.personal_moves enable row level security;
alter table public.personal_plan enable row level security;

create policy "owner reads" on public.personal_parts
  for select to authenticated using (owner_id = (select auth.uid()));
create policy "owner renames" on public.personal_parts
  for update to authenticated using (owner_id = (select auth.uid())) with check (owner_id = (select auth.uid()));
create policy "owner reads" on public.personal_recurring
  for select to authenticated using (owner_id = (select auth.uid()));
create policy "owner reads" on public.personal_moves
  for select to authenticated using (owner_id = (select auth.uid()));
create policy "owner reads" on public.personal_plan
  for select to authenticated using (owner_id = (select auth.uid()));

revoke all on public.personal_parts, public.personal_recurring, public.personal_moves, public.personal_plan
  from public, anon, authenticated;
grant select on public.personal_parts, public.personal_recurring, public.personal_moves, public.personal_plan
  to authenticated;
grant update (name) on public.personal_parts to authenticated;

revoke execute on function
  private.add_personal_parts(uuid), private.start_personal_parts(), private.add_due_money(timestamptz, uuid),
  private.check_own(uuid, uuid, uuid), private.due_date(public.personal_recurring, integer)
  from public, anon, authenticated;
-- Reading runs as the person who asks.
grant execute on function private.due_date(public.personal_recurring, integer) to authenticated;

revoke execute on function
  public.save_personal_recurring(uuid, jsonb), public.delete_personal_recurring(uuid),
  public.save_personal_move(uuid, jsonb, boolean), public.delete_personal_move(uuid),
  public.save_plan(date, text, jsonb), public.add_part(text), public.remove_part(uuid),
  public.personal_move(uuid), public.my_recurring(), public.my_month(date)
  from public, anon, authenticated;
grant execute on function
  public.save_personal_recurring(uuid, jsonb), public.delete_personal_recurring(uuid),
  public.save_personal_move(uuid, jsonb, boolean), public.delete_personal_move(uuid),
  public.save_plan(date, text, jsonb), public.add_part(text), public.remove_part(uuid),
  public.personal_move(uuid), public.my_recurring(), public.my_month(date)
  to authenticated;
