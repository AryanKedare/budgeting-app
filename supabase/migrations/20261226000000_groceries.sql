-- Groceries: stores, items kept at home, who bought what, and prices per store.
--
-- Prices are never copied. They are read from the bills themselves, plus the ones people
-- add by hand, so correcting or deleting a bill corrects the comparison too.

create domain private.quantity as numeric check (value >= 0 and value < 1e9); -- NaN is above every number

-- Tables ---------------------------------------------------------------------

create table public.stores (
  id uuid primary key default gen_random_uuid(),
  household_id uuid not null references public.households (id) on delete cascade,
  name text not null check (char_length(btrim(name)) between 1 and 60),
  created_by uuid references public.profiles (id) on delete set null
);
create unique index stores_name_idx on public.stores (household_id, lower(btrim(name)));
create index stores_created_by_idx on public.stores (created_by);

-- Something the household buys again and again, such as rice.
create table public.products (
  id uuid primary key default gen_random_uuid(),
  household_id uuid not null references public.households (id) on delete cascade,
  name text not null check (char_length(btrim(name)) between 1 and 60),
  unit text not null check (unit in ('kg', 'l', 'piece')), -- what stock and prices are counted in
  stock private.quantity not null default 0,
  created_by uuid references public.profiles (id) on delete set null
);
create unique index products_name_idx on public.products (household_id, lower(btrim(name)));
create index products_created_by_idx on public.products (created_by);

-- Prices seen in a store without buying. `price` is for the whole `quantity`, as on the shelf.
create table public.store_prices (
  id uuid primary key, -- chosen by the app, so a retried save cannot create a copy
  household_id uuid not null references public.households (id) on delete cascade,
  product_id uuid not null references public.products (id) on delete cascade,
  store_id uuid not null references public.stores (id) on delete cascade,
  price private.amount not null check (price > 0),
  quantity private.quantity not null check (quantity > 0),
  seen_on date not null,
  created_by uuid references public.profiles (id) on delete set null,
  created_at timestamptz not null default now()
);
create index store_prices_household_idx on public.store_prices (household_id);
create index store_prices_product_idx on public.store_prices (product_id);
create index store_prices_store_idx on public.store_prices (store_id);
create index store_prices_created_by_idx on public.store_prices (created_by);

alter table public.expenses
  add column store_id uuid references public.stores (id) on delete set null,
  add column stocked boolean not null default false; -- whether its items were added to the stock at home
create index expenses_store_idx on public.expenses (store_id);

alter table public.expense_items
  add column product_id uuid references public.products (id) on delete set null,
  add column quantity private.quantity check (quantity > 0), -- in the product's unit
  add column bought_by uuid references public.household_people (id) on delete set null;
create index expense_items_product_idx on public.expense_items (product_id);
create index expense_items_bought_by_idx on public.expense_items (bought_by);

-- Stores and items -----------------------------------------------------------
-- Anybody in the household adds them; whoever added one, or an admin, renames or removes it.

create function private.require_member(target_household uuid) returns void
language plpgsql security definer set search_path = '' as $$
begin
  if not private.is_member(target_household) then
    raise exception 'not_allowed' using errcode = '42501';
  end if;
end;
$$;

create function private.require_owner(target_household uuid, owner uuid) returns void
language plpgsql security definer set search_path = '' as $$
begin
  if target_household is null or not private.is_member(target_household)
    or not (owner is not distinct from auth.uid() or private.is_admin(target_household))
  then
    raise exception 'not_yours' using errcode = '42501';
  end if;
end;
$$;

create function public.add_store(target_household uuid, name text) returns uuid
language plpgsql security definer set search_path = '' as $$
declare
  new_id uuid;
begin
  perform private.require_member(target_household);
  insert into public.stores (household_id, name, created_by)
  values (target_household, btrim(add_store.name), auth.uid()) returning id into new_id;
  return new_id;
exception when unique_violation then
  raise exception 'store_exists' using errcode = 'P0001';
end;
$$;

create function public.rename_store(target_store uuid, name text) returns void
language plpgsql security definer set search_path = '' as $$
declare
  old public.stores;
begin
  select * into old from public.stores s where s.id = target_store;
  perform private.require_owner(old.household_id, old.created_by);
  update public.stores s set name = btrim(rename_store.name) where s.id = old.id;
exception when unique_violation then
  raise exception 'store_exists' using errcode = 'P0001';
end;
$$;

create function public.remove_store(target_store uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare
  old public.stores;
begin
  select * into old from public.stores s where s.id = target_store;
  perform private.require_owner(old.household_id, old.created_by);
  delete from public.stores s where s.id = old.id;
end;
$$;

create function public.add_product(target_household uuid, name text, unit text, stock text default '0') returns uuid
language plpgsql security definer set search_path = '' as $$
declare
  new_id uuid;
begin
  perform private.require_member(target_household);
  insert into public.products (household_id, name, unit, stock, created_by)
  values (target_household, btrim(add_product.name), add_product.unit, add_product.stock::numeric, auth.uid())
  returning id into new_id;
  return new_id;
exception when unique_violation then
  raise exception 'item_exists' using errcode = 'P0001';
end;
$$;

create function public.edit_product(target_product uuid, name text, unit text) returns void
language plpgsql security definer set search_path = '' as $$
declare
  old public.products;
begin
  select * into old from public.products p where p.id = target_product for update;
  perform private.require_owner(old.household_id, old.created_by);
  -- "2" recorded as kilos must not turn into 2 pieces.
  if old.unit <> edit_product.unit and (
    old.stock > 0
    or exists (select 1 from public.expense_items i where i.product_id = old.id and i.quantity is not null)
    or exists (select 1 from public.store_prices sp where sp.product_id = old.id)
  ) then
    raise exception 'unit_locked' using errcode = 'P0001';
  end if;
  update public.products p set name = btrim(edit_product.name), unit = edit_product.unit where p.id = old.id;
exception when unique_violation then
  raise exception 'item_exists' using errcode = 'P0001';
end;
$$;

create function public.remove_product(target_product uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare
  old public.products;
begin
  select * into old from public.products p where p.id = target_product;
  perform private.require_owner(old.household_id, old.created_by);
  delete from public.products p where p.id = old.id; -- the bills it was on stay as they are
end;
$$;

-- Stock ----------------------------------------------------------------------

-- What somebody counted.
create function public.set_stock(target_product uuid, amount text) returns void
language plpgsql security definer set search_path = '' as $$
begin
  update public.products p set stock = set_stock.amount::numeric
  where p.id = target_product and private.is_member(p.household_id);
  if not found then
    raise exception 'unknown_item' using errcode = 'P0001';
  end if;
end;
$$;

-- What somebody took. A difference, so two people using something at once both count.
create function public.use_stock(target_product uuid, amount text) returns void
language plpgsql security definer set search_path = '' as $$
begin
  update public.products p set stock = greatest(0, p.stock - use_stock.amount::private.quantity)
  where p.id = target_product and private.is_member(p.household_id);
  if not found then
    raise exception 'unknown_item' using errcode = 'P0001';
  end if;
end;
$$;

-- What an expense added to the stock, per product.
create function private.stocked_by(target_expense uuid) returns jsonb
language sql stable security definer set search_path = '' as $$
  select coalesce(jsonb_object_agg(product_id, quantity), '{}') from (
    select i.product_id, sum(i.quantity)::text as quantity
    from public.expense_items i join public.expenses e on e.id = i.expense_id
    where e.id = target_expense and e.stocked and i.product_id is not null and i.quantity is not null
    group by i.product_id
  ) totals;
$$;

-- Applies only the difference, so editing a note on an old bill does not refill the cupboard.
create function private.move_stock(old_stock jsonb, new_stock jsonb) returns void
language plpgsql security definer set search_path = '' as $$
begin
  -- Always in the same order, so two bills saved at once cannot block each other.
  perform 1 from public.products p
  where p.id::text in (select jsonb_object_keys(old_stock || new_stock)) order by p.id for update;
  update public.products p set stock = greatest(0, p.stock + change.amount)
  from (
    select key, sum(amount) as amount from (
      select key, -value::numeric as amount from jsonb_each_text(old_stock)
      union all select key, value::numeric from jsonb_each_text(new_stock)
    ) moves group by key
  ) change
  where p.id = change.key::uuid and change.amount <> 0;
end;
$$;

-- Prices by hand -------------------------------------------------------------

create function public.add_price(
  target_product uuid, price_id uuid, store uuid, price text, quantity text, seen_on date
) returns void
language plpgsql security definer set search_path = '' as $$
declare
  home uuid := (select p.household_id from public.products p where p.id = target_product);
begin
  perform private.require_member(home);
  perform 1 from public.households h where h.id = home for share; -- holds the currency still
  if not exists (select 1 from public.stores s where s.id = store and s.household_id = home) then
    raise exception 'unknown_store' using errcode = 'P0001';
  end if;
  insert into public.store_prices (id, household_id, product_id, store_id, price, quantity, seen_on, created_by)
  values (price_id, home, target_product, store, add_price.price::numeric, add_price.quantity::numeric,
    add_price.seen_on, auth.uid())
  on conflict (id) do nothing; -- a retried save
end;
$$;

create function public.remove_price(target_price uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare
  old public.store_prices;
begin
  select * into old from public.store_prices sp where sp.id = target_price;
  perform private.require_owner(old.household_id, old.created_by);
  delete from public.store_prices sp where sp.id = old.id;
end;
$$;

-- A price fixes the currency too.
create or replace function private.has_amounts(target_household uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.expenses where household_id = target_household)
    or exists (select 1 from public.settlements where household_id = target_household)
    or exists (select 1 from public.recurring_bills where household_id = target_household and amount is not null)
    or exists (select 1 from public.store_prices where household_id = target_household);
$$;

-- Expenses learn about shopping ----------------------------------------------

-- Everything about where an expense's items came from, and what they are at home.
create function private.save_shopping(target_household uuid, target_expense uuid, expense jsonb) returns void
language plpgsql security definer set search_path = '' as $$
declare
  item jsonb;
  place integer := 0;
  product public.products;
  buyer uuid;
begin
  if expense ->> 'store' is not null and not exists (
    select 1 from public.stores s where s.id = (expense ->> 'store')::uuid and s.household_id = target_household
  ) then
    raise exception 'unknown_store' using errcode = 'P0001';
  end if;
  update public.expenses e
  set store_id = (expense ->> 'store')::uuid, stocked = coalesce((expense ->> 'stocked')::boolean, false)
  where e.id = target_expense;

  for item in select value from jsonb_array_elements(expense -> 'items') loop
    place := place + 1;
    product := null;
    if item ->> 'product' is not null then
      select * into product from public.products p
      where p.id = (item ->> 'product')::uuid and p.household_id = target_household;
      if not found then
        raise exception 'unknown_item' using errcode = 'P0001';
      end if;
    elsif jsonb_typeof(item -> 'new_product') = 'object' then
      insert into public.products (household_id, name, unit, created_by)
      values (target_household, btrim(item -> 'new_product' ->> 'name'), item -> 'new_product' ->> 'unit', auth.uid())
      on conflict (household_id, lower(btrim(name))) do nothing;
      select * into product from public.products p
      where p.household_id = target_household and lower(btrim(p.name)) = lower(btrim(item -> 'new_product' ->> 'name'));
      -- Somebody may have added it meanwhile, counted differently.
      if product.unit <> item -> 'new_product' ->> 'unit' then
        raise exception 'unit_mismatch' using errcode = 'P0001';
      end if;
    end if;
    buyer := (item ->> 'bought_by')::uuid;
    if buyer is not null and not exists (
      select 1 from public.household_people hp where hp.id = buyer and hp.household_id = target_household
    ) then
      raise exception 'unknown_person' using errcode = 'P0001';
    end if;
    update public.expense_items i
    set product_id = product.id, bought_by = buyer,
      quantity = case when product.id is not null then (item ->> 'quantity')::numeric end
    where i.expense_id = target_expense and i.position = place;
  end loop;
end;
$$;

-- As before, with shopping added. private.save_expense still checks amounts, people and shares.
create or replace function public.save_expense(
  target_household uuid, expense_id uuid, expense jsonb, expected_version integer default null
) returns integer
language plpgsql security definer set search_path = '' as $$
declare
  bill public.recurring_bills;
  old_stock jsonb;
  new_version integer;
begin
  perform private.require_member(target_household);
  -- Two saves of the same expense take turns, so its stock is counted once.
  perform pg_advisory_xact_lock(hashtextextended(save_expense.expense_id::text, 0));
  old_stock := private.stocked_by(save_expense.expense_id);
  new_version := private.save_expense(target_household, save_expense.expense_id, expense, expected_version);

  if expense ? 'category' then
    perform private.check_category((expense ->> 'category')::uuid, target_household);
    update public.expenses e set category_id = (expense ->> 'category')::uuid where e.id = save_expense.expense_id;
  end if;
  perform private.save_shopping(target_household, save_expense.expense_id, expense);
  perform private.move_stock(old_stock, private.stocked_by(save_expense.expense_id));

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

-- Takes what it added back out of the stock.
create or replace function public.delete_expense(target_expense uuid) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  paths jsonb;
  old_stock jsonb;
begin
  if not private.can_edit_expense(target_expense) then
    raise exception 'not_your_expense' using errcode = '42501';
  end if;
  perform pg_advisory_xact_lock(hashtextextended(target_expense::text, 0));
  old_stock := private.stocked_by(target_expense);
  select coalesce(jsonb_agg(path), '[]') into paths
  from public.expense_attachments where expense_id = target_expense;
  delete from public.expenses where id = target_expense;
  perform private.move_stock(old_stock, '{}');
  return paths;
end;
$$;

-- Reading --------------------------------------------------------------------

-- Every price the household knows, from bills and by hand. Bought items keep their price
-- before any discount, because an offer says little about the next visit.
create function private.known_prices(target_household uuid) returns table (
  product_id uuid, store_id uuid, price numeric, discount numeric, quantity numeric, seen_on date,
  created_at timestamptz, expense_id uuid, bought_by uuid, price_id uuid, created_by uuid
)
language sql stable security invoker set search_path = '' as $$
  select i.product_id, e.store_id, i.price, i.discount, i.quantity, e.spent_on,
    e.created_at, e.id, i.bought_by, null::uuid, e.created_by
  from public.expense_items i join public.expenses e on e.id = i.expense_id
  where e.household_id = target_household and i.product_id is not null and i.quantity is not null
  union all
  select sp.product_id, sp.store_id, sp.price, 0, sp.quantity, sp.seen_on,
    sp.created_at, null, null, sp.id, sp.created_by
  from public.store_prices sp where sp.household_id = target_household;
$$;

create function public.household_groceries(target_household uuid) returns jsonb
language sql stable security invoker set search_path = '' as $$
  select jsonb_build_object(
    'stores', coalesce((
      select jsonb_agg(jsonb_build_object('id', s.id, 'name', s.name, 'createdBy', s.created_by) order by lower(s.name))
      from public.stores s where s.household_id = target_household
    ), '[]'),
    'products', coalesce((
      select jsonb_agg(jsonb_build_object(
        'id', p.id, 'name', p.name, 'unit', p.unit, 'stock', p.stock::text, 'createdBy', p.created_by,
        'prices', coalesce(latest.prices, '[]')
      ) order by lower(p.name))
      from public.products p
      left join (
        select l.product_id, jsonb_agg(jsonb_build_object(
          'store', l.store_id, 'price', l.price::text, 'quantity', l.quantity::text, 'on', l.seen_on
        )) as prices
        from (
          select distinct on (k.product_id, k.store_id) k.*
          from private.known_prices(target_household) k
          where k.store_id is not null and k.price > 0
          order by k.product_id, k.store_id, k.seen_on desc, k.created_at desc, k.price, k.quantity desc
        ) l
        group by l.product_id
      ) latest on latest.product_id = p.id
      where p.household_id = target_household
    ), '[]'),
    -- How items were written on past bills, so that a receipt's own wording is recognised next time.
    'known', coalesce((
      select jsonb_agg(jsonb_build_object('name', n.name, 'product', n.product_id, 'quantity', n.quantity::text))
      from (
        select distinct on (lower(i.name)) lower(i.name) as name, i.product_id, i.quantity
        from public.expense_items i join public.expenses e on e.id = i.expense_id
        where e.household_id = target_household and i.product_id is not null
        order by lower(i.name), e.spent_on desc, e.created_at desc
        limit 2000
      ) n
    ), '[]')
  );
$$;

create function public.product_history(target_product uuid) returns jsonb
language sql stable security invoker set search_path = '' as $$
  select coalesce(jsonb_agg(jsonb_build_object(
    'store', h.store_id, 'price', h.price::text, 'discount', h.discount::text, 'quantity', h.quantity::text,
    'on', h.seen_on, 'expense', h.expense_id, 'boughtBy', h.bought_by, 'id', h.price_id, 'createdBy', h.created_by
  ) order by h.seen_on desc, h.created_at desc), '[]')
  from (
    select k.* from public.products p, private.known_prices(p.household_id) k
    where p.id = target_product and k.product_id = p.id
    order by k.seen_on desc, k.created_at desc limit 100
  ) h;
$$;

create or replace function public.expense_detail(target_expense uuid) returns jsonb
language sql stable security invoker set search_path = '' as $$
  select jsonb_build_object(
    'id', e.id, 'title', e.title, 'spent_on', e.spent_on, 'note', e.note, 'version', e.version,
    'bill_discount', e.bill_discount::text, 'tax', e.tax::text, 'tip', e.tip::text, 'total', e.total::text,
    'createdBy', e.created_by, 'category', e.category_id, 'store', e.store_id, 'stocked', e.stocked,
    'items', (
      select jsonb_agg(jsonb_build_object(
        'name', i.name, 'price', i.price::text, 'discount', i.discount::text,
        'product', i.product_id, 'quantity', i.quantity::text, 'bought_by', i.bought_by,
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

alter table public.stores enable row level security;
alter table public.products enable row level security;
alter table public.store_prices enable row level security;
create policy "members read" on public.stores
  for select to authenticated using (private.is_member(household_id));
create policy "members read" on public.products
  for select to authenticated using (private.is_member(household_id));
create policy "members read" on public.store_prices
  for select to authenticated using (private.is_member(household_id));

revoke all on public.stores, public.products, public.store_prices from public, anon, authenticated;
grant select on public.stores, public.products, public.store_prices to authenticated;

revoke execute on all functions in schema private from public, anon, authenticated;
grant execute on function
  private.is_member(uuid), private.is_admin(uuid), private.shares_household_with(uuid),
  private.bill_household(text), private.can_add_bill(text), private.due_date(public.recurring_bills, integer),
  private.household_money(uuid), private.has_amounts(uuid), private.known_prices(uuid)
  to authenticated;

revoke execute on function
  public.save_expense(uuid, uuid, jsonb, integer), public.delete_expense(uuid),
  public.add_store(uuid, text), public.rename_store(uuid, text), public.remove_store(uuid),
  public.add_product(uuid, text, text, text), public.edit_product(uuid, text, text), public.remove_product(uuid),
  public.set_stock(uuid, text), public.use_stock(uuid, text),
  public.add_price(uuid, uuid, uuid, text, text, date), public.remove_price(uuid),
  public.household_groceries(uuid), public.product_history(uuid)
  from public, anon, authenticated;
grant execute on function
  public.save_expense(uuid, uuid, jsonb, integer), public.delete_expense(uuid),
  public.add_store(uuid, text), public.rename_store(uuid, text), public.remove_store(uuid),
  public.add_product(uuid, text, text, text), public.edit_product(uuid, text, text), public.remove_product(uuid),
  public.set_stock(uuid, text), public.use_stock(uuid, text),
  public.add_price(uuid, uuid, uuid, text, text, date), public.remove_price(uuid),
  public.household_groceries(uuid), public.product_history(uuid)
  to authenticated;
