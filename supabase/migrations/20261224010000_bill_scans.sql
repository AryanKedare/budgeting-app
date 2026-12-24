-- Reading a bill costs money at Groq, so only household members can do it, a limited number of times a day.

create table public.bill_scans (
  user_id uuid not null references public.profiles (id) on delete cascade,
  scanned_at timestamptz not null default now()
);
create index on public.bill_scans (user_id, scanned_at);
alter table public.bill_scans enable row level security;

create function public.start_bill_scan(target_household uuid) returns void
language plpgsql security definer set search_path = '' as $$
begin
  if not private.is_member(target_household) then
    raise exception 'not_allowed' using errcode = '42501';
  end if;
  -- One at a time per person, so scans sent together cannot slip past the limit.
  perform pg_advisory_xact_lock(hashtextextended('bill_scan:' || auth.uid()::text, 0));
  delete from public.bill_scans where user_id = auth.uid() and scanned_at < now() - interval '1 day';
  if (select count(*) from public.bill_scans where user_id = auth.uid()) >= 40 then
    raise exception 'scan_limit' using errcode = 'P0001';
  end if;
  insert into public.bill_scans (user_id) values (auth.uid());
end;
$$;

-- Nobody reads or writes the table directly.
revoke all on public.bill_scans from public, anon, authenticated;
revoke execute on function public.start_bill_scan(uuid) from public, anon, authenticated;
grant execute on function public.start_bill_scan(uuid) to authenticated;
