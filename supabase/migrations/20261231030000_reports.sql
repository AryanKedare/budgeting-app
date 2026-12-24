-- One month in numbers, for the overview that is made into a PDF and emailed. Everything is added up here, so
-- amounts stay exact, and the text model only gets to describe what is already worked out.

-- Making one costs money at Groq and Resend, so there is a limit for each person and day.
create table private.reports (
  user_id uuid not null references auth.users (id) on delete cascade,
  asked_at timestamptz not null default now()
);
create index on private.reports (user_id, asked_at);
alter table private.reports enable row level security;
revoke all on private.reports from public, anon, authenticated;

-- Whether this person may have it, and where it goes: always to the address of their own account. `about` is
-- 'own', 'household' or 'app'.
create function public.start_report(about text, target_household uuid default null) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  me uuid := auth.uid();
begin
  if me is null then
    raise exception 'not_signed_in' using errcode = '42501';
  end if;
  if about = 'app' then
    perform private.require_app_admin();
  elsif about = 'household' then
    if not coalesce(private.is_member(target_household), false) then
      raise exception 'not_allowed' using errcode = '42501';
    end if;
  elsif about is distinct from 'own' then
    raise exception 'not_allowed' using errcode = '42501';
  end if;
  -- One at a time per person, so requests sent together cannot slip past the limit.
  perform pg_advisory_xact_lock(hashtextextended('report:' || me::text, 0));
  delete from private.reports where user_id = me and asked_at < now() - interval '1 day';
  if (select count(*) from private.reports where user_id = me) >= 10 then
    raise exception 'report_limit' using errcode = 'P0001';
  end if;
  insert into private.reports (user_id) values (me);
  return (
    select jsonb_build_object('email', u.email, 'name', p.display_name)
    from auth.users u join public.profiles p on p.id = u.id where u.id = me
  );
end;
$$;

-- Your own money: what you spent alone and your part of shared bills, as on the page "Your money".
create function public.my_report(any_day date) returns jsonb
language sql stable security invoker set search_path = '' as $$
  with span as (select date_trunc('month', any_day::timestamp)::date as first),
  this as (select public.my_month(first) as m from span),
  spent as (
    select e ->> 'currency' as currency, coalesce(e ->> 'category_name', 'No category') as category,
      e ->> 'category' as category_id, (e ->> 'share')::numeric as amount, x.ago
    from (
      select m, 0 as ago from this
      union all select public.my_month((first - interval '1 month')::date), 1 from span
    ) x, jsonb_array_elements(x.m -> 'entries') e
    where (e ->> 'share')::numeric > 0
  ),
  months as (
    select x ->> 'currency' as currency, (x ->> 'month')::date as month,
      (x ->> 'personal')::numeric + (x ->> 'household')::numeric as amount
    from this, span, jsonb_array_elements(m -> 'months') x
    where (x ->> 'month')::date > span.first - interval '6 months'
  ),
  moves as (
    select x ->> 'currency' as currency, x ->> 'part' is null as received, (x ->> 'amount')::numeric as amount
    from this, jsonb_array_elements(m -> 'moves') x
  ),
  budgets as (
    select b ->> 'currency' as currency, coalesce(b ->> 'name', 'All spending') as name, (b ->> 'amount')::numeric as amount,
      coalesce((
        select sum(s.amount) from spent s
        where s.ago = 0 and s.currency = b ->> 'currency' and (b ->> 'category' is null or s.category_id = b ->> 'category')
      ), 0) as spent, n
    from this, jsonb_array_elements(m -> 'budgets') with ordinality as x (b, n)
  ),
  used as (
    select currency from spent where ago = 0 union select currency from moves
  )
  select jsonb_build_object('currencies', coalesce(jsonb_agg(jsonb_build_object(
    'currency', u.currency,
    'total', (select coalesce(sum(amount), 0)::text from spent s where s.ago = 0 and s.currency = u.currency),
    'before', (select coalesce(sum(amount), 0)::text from spent s where s.ago = 1 and s.currency = u.currency),
    'count', (select count(*) from spent s where s.ago = 0 and s.currency = u.currency),
    'received', (select sum(amount)::text from moves o where o.received and o.currency = u.currency),
    'aside', (select sum(amount)::text from moves o where not o.received and o.currency = u.currency),
    'categories', (
      select coalesce(jsonb_agg(jsonb_build_object('name', c.category, 'amount', c.amount::text, 'before', c.before::text)
        order by c.amount desc, c.category), '[]')
      from (
        select category, coalesce(sum(amount) filter (where ago = 0), 0) as amount,
          coalesce(sum(amount) filter (where ago = 1), 0) as before
        from spent s where s.currency = u.currency group by category
      ) c
    ),
    'budgets', (
      select coalesce(jsonb_agg(jsonb_build_object('name', b.name, 'amount', b.amount::text, 'spent', b.spent::text) order by b.n), '[]')
      from budgets b where b.currency = u.currency
    ),
    'months', (
      select coalesce(jsonb_agg(jsonb_build_object('month', t.month, 'amount', t.amount::text) order by t.month), '[]')
      from months t where t.currency = u.currency
    ),
    'people', '[]'::jsonb
  ) order by u.currency is distinct from (select m ->> 'currency' from this), u.currency), '[]'))
  from used u;
$$;

-- A household or trip. Runs as the person asking, so somebody outside it gets nothing.
create function public.household_report(target_household uuid, any_day date) returns jsonb
language sql stable security invoker set search_path = '' as $$
  with span as (select date_trunc('month', any_day::timestamp)::date as first),
  spent as (
    select e.id, coalesce(top.name, 'No category') as category, e.total as amount,
      date_trunc('month', e.spent_on::timestamp)::date as month,
      e.spent_on >= span.first as now, e.spent_on >= span.first - interval '1 month' and e.spent_on < span.first as before
    from span, public.expenses e
    left join public.categories c on c.id = e.category_id
    left join public.categories top on top.id = coalesce(c.parent_id, c.id)
    where e.household_id = target_household
      and e.spent_on >= span.first - interval '5 months' and e.spent_on < span.first + interval '1 month'
  )
  select jsonb_build_object('name', h.name, 'currencies', case when not exists (select 1 from spent where now) then '[]'
    else jsonb_build_array(jsonb_build_object(
      'currency', h.currency,
      'total', (select coalesce(sum(amount), 0)::text from spent where now),
      'before', (select coalesce(sum(amount), 0)::text from spent where before),
      'count', (select count(*) from spent where now),
      'received', null,
      'aside', null,
      'categories', (
        select coalesce(jsonb_agg(jsonb_build_object('name', c.category, 'amount', c.amount::text, 'before', c.before::text)
          order by c.amount desc, c.category), '[]')
        from (
          select category, coalesce(sum(amount) filter (where now), 0) as amount,
            coalesce(sum(amount) filter (where before), 0) as before
          from spent where now or before group by category
        ) c
      ),
      'budgets', '[]'::jsonb,
      'months', (
        select coalesce(jsonb_agg(jsonb_build_object('month', t.month, 'amount', t.amount::text) order by t.month), '[]')
        from (select month, sum(amount) as amount from spent group by month) t
      ),
      'people', (
        select coalesce(jsonb_agg(jsonb_build_object('name', x.name, 'paid', x.paid::text, 'share', x.share::text)
          order by x.paid desc, x.name), '[]')
        from (
          select p.name,
            coalesce((select sum(y.amount) from public.expense_payers y join spent s on s.id = y.expense_id and s.now where y.person_id = p.id), 0) as paid,
            coalesce((select sum(y.amount) from public.expense_shares y join spent s on s.id = y.expense_id and s.now where y.person_id = p.id), 0) as share
          from public.household_people p where p.household_id = target_household
        ) x where x.paid > 0 or x.share > 0
      )
    )) end)
  from public.households h where h.id = target_household;
$$;

-- How the app did in a month: how much it was used, never what anybody spent.
create function public.app_report(any_day date) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare
  first_day date := date_trunc('month', any_day::timestamp)::date;
begin
  perform private.require_app_admin();
  return public.app_overview() || jsonb_build_object('months', (
    select jsonb_agg(jsonb_build_object(
      'month', m.starts,
      'joined', (select count(*) from auth.users u where u.created_at >= m.starts and u.created_at < m.ends),
      'groups', (select count(*) from public.households h where h.created_at >= m.starts and h.created_at < m.ends),
      'shared', (select count(*) from public.expenses e where e.created_at >= m.starts and e.created_at < m.ends),
      'own', (select count(*) from public.personal_expenses e where e.created_at >= m.starts and e.created_at < m.ends)
    ) order by m.starts)
    from (
      select d::date as starts, (d + interval '1 month')::date as ends
      from generate_series(first_day - interval '5 months', first_day::timestamp, interval '1 month') d
    ) m
  ));
end;
$$;

revoke execute on function
  public.start_report(text, uuid), public.my_report(date), public.household_report(uuid, date), public.app_report(date)
  from public, anon, authenticated;
grant execute on function
  public.start_report(text, uuid), public.my_report(date), public.household_report(uuid, date), public.app_report(date)
  to authenticated;
