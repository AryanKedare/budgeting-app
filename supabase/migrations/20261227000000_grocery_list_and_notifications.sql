-- The shared grocery list, and notifications about it and about bills that are due.
--
-- A job runs every minute, works out who is due to hear about what, and hands the messages
-- to Expo's push service, which passes them on to Google or Apple. Nothing needs a secret key.

create extension if not exists pg_cron with schema pg_catalog;
create extension if not exists pg_net with schema extensions;
grant usage on schema cron to postgres;
grant all privileges on all tables in schema cron to postgres;

-- When to tell people --------------------------------------------------------
-- 'off', 'now', '+90' (minutes later) or '09:00' (the next time the household's clock says so).

create domain private.list_alert as text
  check (value ~ '^(off|now|\+[1-9][0-9]{0,3}|([01][0-9]|2[0-3]):[0-5][0-9])$');
create domain private.bill_alert as text
  check (value ~ '^(off|([01][0-9]|2[0-3]):[0-5][0-9])$');

alter table public.households
  add column list_alert private.list_alert not null default 'now',
  add column bill_alert private.bill_alert not null default '09:00';
alter table public.household_members -- each person's own choice; null follows the household
  add column list_alert private.list_alert,
  add column bill_alert private.bill_alert;

-- The list -------------------------------------------------------------------

create table public.list_items (
  id uuid primary key, -- chosen by the app, so a retried save cannot create a copy
  household_id uuid not null references public.households (id) on delete cascade,
  name text not null check (char_length(btrim(name)) between 1 and 60),
  amount text not null default '' check (char_length(amount) <= 60), -- in people's own words: "2 packets"
  added_by uuid references public.household_people (id) on delete set null,
  added_at timestamptz not null default now(),
  got_by uuid references public.household_people (id) on delete set null,
  got_at timestamptz -- null while it still needs buying
);
create unique index list_items_open_idx on public.list_items (household_id, lower(btrim(name))) where got_at is null;
create index list_items_got_idx on public.list_items (household_id, got_at);
create index list_items_added_by_idx on public.list_items (added_by);
create index list_items_got_by_idx on public.list_items (got_by);

-- Who has not been told about which item yet. A row goes when their next message does.
create table private.list_alerts (
  item_id uuid not null references public.list_items (id) on delete cascade,
  household_id uuid not null,
  user_id uuid not null,
  primary key (item_id, user_id),
  foreign key (household_id, user_id) references public.household_members (household_id, user_id) on delete cascade
);
create index list_alerts_member_idx on private.list_alerts (household_id, user_id);

-- Everybody in the household may change everything on the list.

create function private.my_person(target_household uuid) returns uuid
language sql stable security definer set search_path = '' as $$
  select id from public.household_people where household_id = target_household and user_id = (select auth.uid());
$$;

create function public.add_to_list(target_household uuid, item_id uuid, name text, amount text default '') returns void
language plpgsql security definer set search_path = '' as $$
begin
  perform private.require_member(target_household);
  insert into public.list_items (id, household_id, name, amount, added_by)
  values (add_to_list.item_id, target_household, btrim(add_to_list.name), btrim(add_to_list.amount),
    private.my_person(target_household))
  on conflict (id) do nothing; -- a retried save
  if found then
    insert into private.list_alerts (item_id, household_id, user_id)
    select add_to_list.item_id, m.household_id, m.user_id
    from public.household_members m where m.household_id = target_household;
  end if;
exception when unique_violation then
  raise exception 'on_the_list' using errcode = 'P0001';
end;
$$;

create function public.edit_list_item(target_item uuid, name text, amount text) returns void
language plpgsql security definer set search_path = '' as $$
begin
  update public.list_items i set name = btrim(edit_list_item.name), amount = btrim(edit_list_item.amount)
  where i.id = target_item and private.is_member(i.household_id);
  if not found then
    raise exception 'list_item_gone' using errcode = 'P0001';
  end if;
exception when unique_violation then
  raise exception 'on_the_list' using errcode = 'P0001';
end;
$$;

-- Ticking something off, or putting it back.
create function public.set_got(target_item uuid, got boolean) returns void
language plpgsql security definer set search_path = '' as $$
begin
  update public.list_items i set
    -- If two people tick it, the first one got it.
    got_by = case when got then case when i.got_at is null then private.my_person(i.household_id) else i.got_by end end,
    got_at = case when got then coalesce(i.got_at, now()) end
  where i.id = target_item and private.is_member(i.household_id);
  if not found then
    raise exception 'list_item_gone' using errcode = 'P0001';
  end if;
exception when unique_violation then
  raise exception 'on_the_list' using errcode = 'P0001';
end;
$$;

create function public.remove_from_list(target_item uuid) returns void
language sql security definer set search_path = '' as $$
  delete from public.list_items i where i.id = target_item and private.is_member(i.household_id);
$$;

create function public.household_list(target_household uuid) returns jsonb
language sql stable security invoker set search_path = '' as $$
  select jsonb_build_object(
    'open', coalesce((
      select jsonb_agg(jsonb_build_object('id', i.id, 'name', i.name, 'amount', i.amount, 'by', i.added_by, 'at', i.added_at)
        order by i.added_at, lower(i.name))
      from public.list_items i where i.household_id = target_household and i.got_at is null
    ), '[]'),
    'got', coalesce((
      select jsonb_agg(jsonb_build_object('id', g.id, 'name', g.name, 'amount', g.amount, 'by', g.got_by, 'at', g.got_at)
        order by g.got_at desc)
      from (
        select * from public.list_items i
        where i.household_id = target_household and i.got_at > now() - interval '7 days'
        order by i.got_at desc limit 20
      ) g
    ), '[]')
  );
$$;

-- People's choices and phones ------------------------------------------------

create function public.set_my_alerts(target_household uuid, list_alert text, bill_alert text) returns void
language plpgsql security definer set search_path = '' as $$
begin
  perform private.require_member(target_household);
  update public.household_members m
  set list_alert = set_my_alerts.list_alert, bill_alert = set_my_alerts.bill_alert
  where m.household_id = target_household and m.user_id = auth.uid();
end;
$$;

-- An address that messages for one phone go to. Nobody can read these, not even their owner.
create table private.push_devices (
  token text primary key check (token ~ '^Expo(nent)?PushToken\[[^][]{1,200}\]$'),
  user_id uuid not null references public.profiles (id) on delete cascade,
  seen_at timestamptz not null default now()
);
create index push_devices_user_idx on private.push_devices (user_id);

-- A phone belongs to whoever signed in on it last.
create function public.register_device(token text) returns void
language plpgsql security definer set search_path = '' as $$
begin
  if auth.uid() is null then
    raise exception 'not_signed_in' using errcode = '42501';
  end if;
  insert into private.push_devices as d (token, user_id) values (register_device.token, auth.uid())
  on conflict on constraint push_devices_pkey do update set user_id = excluded.user_id, seen_at = clock_timestamp();
  delete from private.push_devices d where d.user_id = auth.uid() and d.token not in (
    select k.token from private.push_devices k where k.user_id = auth.uid()
    order by k.token = register_device.token desc, k.seen_at desc limit 10
  );
end;
$$;

create function public.forget_device(token text) returns void
language sql security definer set search_path = '' as $$
  delete from private.push_devices d where d.token = forget_device.token and d.user_id = (select auth.uid());
$$;

-- Talking to Expo ------------------------------------------------------------
-- Requests go out after the transaction ends, and the replies turn up in net._http_response.

create table private.push_requests (
  id bigint primary key, -- pg_net's number for it
  body jsonb not null,
  receipts boolean not null, -- asking what became of earlier messages, rather than sending
  attempts integer not null,
  sent_at timestamptz not null,
  retry_at timestamptz
);
-- Accepted by Expo, but not yet known to have reached Google or Apple.
create table private.push_tickets (
  id text primary key,
  token text not null,
  sent_at timestamptz not null,
  asked boolean not null default false
);

create function private.push_post(body jsonb, receipts boolean, attempts integer, moment timestamptz) returns void
language sql security definer set search_path = '' as $$
  insert into private.push_requests as r (id, body, receipts, attempts, sent_at)
  values (
    net.http_post(
      url := 'https://exp.host/--/api/v2/push/' || case when receipts then 'getReceipts' else 'send' end,
      body := body,
      headers := '{"Content-Type": "application/json", "Accept": "application/json"}'::jsonb,
      timeout_milliseconds := 15000
    ),
    body, receipts, attempts, moment
  )
  -- pg_net may count from 1 again after a crash; whatever had that number is long lost.
  on conflict (id) do update set body = excluded.body, receipts = excluded.receipts,
    attempts = excluded.attempts, sent_at = excluded.sent_at, retry_at = null;
$$;

-- Expo takes at most 100 messages at a time.
create function private.push(messages jsonb, moment timestamptz) returns void
language sql security definer set search_path = '' as $$
  select private.push_post(batch.body, false, 1, moment)
  from (
    select jsonb_agg(m.value order by m.place) as body
    from jsonb_array_elements(messages) with ordinality m (value, place)
    group by (m.place - 1) / 100
  ) batch;
$$;

-- One answer about one message. A phone that no longer has the app is forgotten; anything else
-- (such as missing Google credentials) needs a person, so it goes to the database log.
create function private.push_result(token text, result jsonb) returns void
language plpgsql security definer set search_path = '' as $$
begin
  if result ->> 'status' is distinct from 'error' then
    return;
  end if;
  if result -> 'details' ->> 'error' = 'DeviceNotRegistered' then
    delete from private.push_devices d where d.token = push_result.token;
  else
    raise warning 'Notification not delivered: %', coalesce(result -> 'details' ->> 'error', result ->> 'message');
  end if;
end;
$$;

create function private.read_push_replies(moment timestamptz) returns void
language plpgsql security definer set search_path = '' as $$
declare
  request record;
  answer jsonb;
begin
  for request in
    select r.*, reply.status_code, reply.content
    from private.push_requests r left join net._http_response reply on reply.id = r.id
    where r.retry_at is null and (reply.id is not null or r.sent_at < moment - interval '10 minutes')
  loop
    if request.status_code is null or request.status_code = 429 or request.status_code >= 500 then
      -- Unreachable or busy: wait 1, 2, 4, 8 minutes, then give up.
      if request.attempts < 5 then
        update private.push_requests r set retry_at = moment + make_interval(mins => (2 ^ (request.attempts - 1))::integer)
        where r.id = request.id;
      else
        raise warning 'Gave up on a push request after % attempts', request.attempts;
        delete from private.push_requests r where r.id = request.id;
      end if;
      continue;
    end if;

    delete from private.push_requests r where r.id = request.id;
    begin
      answer := request.content::jsonb -> 'data';
      if request.status_code <> 200 or answer is null then
        raise warning 'Push request refused (%): %', request.status_code, left(request.content, 500);
      elsif request.receipts then
        perform private.push_result(t.token, answer -> t.id)
        from private.push_tickets t where request.body -> 'ids' ? t.id;
      else
        -- Tickets come back in the order the messages went out.
        perform private.push_result(request.body -> (t.place - 1)::integer ->> 'to', t.value)
        from jsonb_array_elements(answer) with ordinality t (value, place);
        insert into private.push_tickets (id, token, sent_at)
        select t.value ->> 'id', request.body -> (t.place - 1)::integer ->> 'to', moment
        from jsonb_array_elements(answer) with ordinality t (value, place)
        where t.value ->> 'status' = 'ok' and t.value ->> 'id' is not null
        on conflict do nothing;
      end if;
    exception when others then -- one garbled reply must not hold up everybody's notifications
      raise warning 'Unreadable push reply: %', sqlerrm;
    end;
    if request.receipts then
      delete from private.push_tickets t where request.body -> 'ids' ? t.id;
    end if;
  end loop;

  for request in delete from private.push_requests r where r.retry_at <= moment returning r.* loop
    perform private.push_post(request.body, request.receipts, request.attempts + 1, moment);
  end loop;

  -- Expo knows what became of a message after about 15 minutes.
  with asking as (
    update private.push_tickets t set asked = true
    where t.id in (
      select w.id from private.push_tickets w
      where not w.asked and w.sent_at <= moment - interval '15 minutes' order by w.sent_at limit 1000
    )
    returning t.id
  )
  select jsonb_build_object('ids', jsonb_agg(id)) into answer from asking having count(*) > 0;
  if answer is not null then
    perform private.push_post(answer, true, 1, moment);
  end if;
  delete from private.push_tickets t where t.sent_at < moment - interval '1 day';
end;
$$;

-- Working out who is due -----------------------------------------------------

-- When somebody should hear about items added between `first_added` and `last_added`.
create function private.list_alert_due(
  choice text, first_added timestamptz, last_added timestamptz, zone text
) returns timestamptz
language sql stable set search_path = '' as $$
  select case
    -- A minute's pause, so that adding five things sends one message. Never longer than five.
    when choice = 'now' then least(last_added + interval '1 minute', first_added + interval '5 minutes')
    when choice like '+%' then first_added + make_interval(mins => substr(choice, 2)::integer)
    when choice <> 'off' then (
      select (added.wall::date + choice::time
        + case when added.wall::time >= choice::time then interval '1 day' else interval '0' end) at time zone zone
      from (select first_added at time zone zone) as added (wall)
    )
  end;
$$;

create function private.send_list_alerts(moment timestamptz) returns void
language plpgsql security definer set search_path = '' as $$
declare
  messages jsonb;
begin
  -- Muted, or straight away about something they just added themselves.
  delete from private.list_alerts a
  using public.household_members m, public.households h, public.list_items i
  left join public.household_people p on p.id = i.added_by
  where m.household_id = a.household_id and m.user_id = a.user_id and h.id = a.household_id and i.id = a.item_id
    and (
      coalesce(m.list_alert, h.list_alert) = 'off'
      or (coalesce(m.list_alert, h.list_alert) = 'now' and p.user_id = a.user_id)
    );

  with due as (
    select a.household_id, a.user_id
    from private.list_alerts a
    join public.list_items i on i.id = a.item_id
    join public.households h on h.id = a.household_id
    join public.household_members m on m.household_id = a.household_id and m.user_id = a.user_id
    group by a.household_id, a.user_id, h.list_alert, m.list_alert, h.timezone
    having private.list_alert_due(coalesce(m.list_alert, h.list_alert), min(i.added_at), max(i.added_at), h.timezone) <= moment
  ), told as (
    delete from private.list_alerts a using due
    where a.household_id = due.household_id and a.user_id = due.user_id
    returning a.household_id, a.user_id, a.item_id
  ), notes as (
    select told.household_id, told.user_id,
      count(*) as items,
      (array_agg(i.name || case when i.amount = '' then '' else ' (' || i.amount || ')' end
        order by i.added_at, lower(i.name)))[1:10] as names,
      -- Named only when it is all from one other person.
      case when count(distinct p.id) = 1 and bool_and(p.user_id is distinct from told.user_id) then min(p.name) end as adder
    from told
    join public.list_items i on i.id = told.item_id and i.got_at is null -- what somebody has got needs no message
    left join public.household_people p on p.id = i.added_by
    group by told.household_id, told.user_id
  )
  select jsonb_agg(jsonb_build_object(
    'to', d.token,
    'title', 'Grocery list · ' || h.name,
    'body', coalesce(n.adder || ' added ', '') || array_to_string(n.names, ', ')
      || case when n.items > 10 then format(' and %s more', n.items - 10) else '' end,
    'data', jsonb_build_object('url', format('/household/%s/groceries', h.id)),
    'channelId', 'groceries', 'sound', 'default', 'priority', 'high', 'ttl', 86400
  )) into messages
  from notes n
  join public.households h on h.id = n.household_id
  join private.push_devices d on d.user_id = n.user_id;
  if messages is not null then
    perform private.push(messages, moment);
  end if;
end;
$$;

-- The due date each person was last told about, so nobody hears about the same one twice.
create table private.bill_alerts (
  bill_id uuid not null references public.recurring_bills (id) on delete cascade,
  user_id uuid not null references public.profiles (id) on delete cascade,
  due date not null,
  primary key (bill_id, user_id)
);
create index bill_alerts_user_idx on private.bill_alerts (user_id);

create function private.send_bill_alerts(moment timestamptz) returns void
language plpgsql security definer set search_path = '' as $$
declare
  messages jsonb;
begin
  with waiting as (
    select b.id, b.title, b.household_id, m.user_id, private.due_date(b, b.done) as due
    from public.recurring_bills b
    join public.households h on h.id = b.household_id
    join public.household_members m on m.household_id = b.household_id
    join public.household_people p on p.household_id = b.household_id and p.user_id = m.user_id
    where (b.people = '{}' or p.id = any (b.people) or p.id = b.payer_id)
      -- Without a phone there is nobody to tell yet, so it is not counted as told.
      and exists (select 1 from private.push_devices d where d.user_id = m.user_id)
      and (private.due_date(b, b.done) + nullif(coalesce(m.bill_alert, h.bill_alert), 'off')::time)
        at time zone h.timezone <= moment
  ), told as (
    insert into private.bill_alerts as s (bill_id, user_id, due)
    select w.id, w.user_id, w.due from waiting w
    on conflict (bill_id, user_id) do update set due = excluded.due where s.due <> excluded.due
    returning s.bill_id, s.user_id
  ), notes as (
    select w.household_id, w.user_id, count(*) as bills,
      (array_agg(w.title order by w.due, lower(w.title)))[1:10] as titles
    from waiting w join told on told.bill_id = w.id and told.user_id = w.user_id
    group by w.household_id, w.user_id
  )
  select jsonb_agg(jsonb_build_object(
    'to', d.token,
    'title', case when n.bills = 1 then 'Bill due · ' else 'Bills due · ' end || h.name,
    'body', array_to_string(n.titles, ', ')
      || case when n.bills > 10 then format(' and %s more', n.bills - 10) else '' end,
    'data', jsonb_build_object('url', format('/household/%s/bills', h.id)),
    'channelId', 'bills', 'sound', 'default', 'priority', 'high', 'ttl', 86400
  )) into messages
  from notes n
  join public.households h on h.id = n.household_id
  join private.push_devices d on d.user_id = n.user_id;
  if messages is not null then
    perform private.push(messages, moment);
  end if;
end;
$$;

-- Everything above, once a minute. `moment` is only given in tests.
create function private.send_alerts(moment timestamptz default now()) returns void
language plpgsql security definer set search_path = '' as $$
begin
  if not pg_try_advisory_xact_lock(hashtextextended('send_alerts', 0)) then
    return; -- the last run is still busy
  end if;
  perform private.read_push_replies(moment);
  perform private.send_list_alerts(moment);
  perform private.send_bill_alerts(moment);
  delete from public.list_items i where i.got_at < moment - interval '30 days';
end;
$$;

select cron.schedule('household-alerts', '* * * * *', 'select private.send_alerts()');
-- pg_cron keeps a note of every run for ever unless told otherwise.
select cron.schedule('household-alerts-history', '0 3 * * *',
  $$delete from cron.job_run_details where end_time < now() - interval '7 days'$$);

-- Access ---------------------------------------------------------------------

alter table public.list_items enable row level security;
create policy "members read" on public.list_items
  for select to authenticated using (private.is_member(household_id));
revoke all on public.list_items from public, anon, authenticated;
grant select on public.list_items to authenticated;
revoke all on private.list_alerts, private.push_devices, private.push_requests, private.push_tickets, private.bill_alerts
  from public, anon, authenticated;
grant update (list_alert, bill_alert) on public.households to authenticated; -- admins only, by its policy

revoke execute on all functions in schema private from public, anon, authenticated;
grant execute on function
  private.is_member(uuid), private.is_admin(uuid), private.shares_household_with(uuid),
  private.bill_household(text), private.can_add_bill(text), private.due_date(public.recurring_bills, integer),
  private.household_money(uuid), private.has_amounts(uuid), private.known_prices(uuid)
  to authenticated;

revoke execute on function
  public.add_to_list(uuid, uuid, text, text), public.edit_list_item(uuid, text, text), public.set_got(uuid, boolean),
  public.remove_from_list(uuid), public.household_list(uuid), public.set_my_alerts(uuid, text, text),
  public.register_device(text), public.forget_device(text)
  from public, anon, authenticated;
grant execute on function
  public.add_to_list(uuid, uuid, text, text), public.edit_list_item(uuid, text, text), public.set_got(uuid, boolean),
  public.remove_from_list(uuid), public.household_list(uuid), public.set_my_alerts(uuid, text, text),
  public.register_device(text), public.forget_device(text)
  to authenticated;
