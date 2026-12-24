create table if not exists public.waitlist (
  id uuid primary key default gen_random_uuid(),
  email text not null unique,
  source text,
  created_at timestamptz not null default now()
);

alter table public.waitlist enable row level security;

-- The public landing page inserts with the anon key and no auth session.
-- Anonymous callers may add an email but never read the list back, so the
-- signup form can't be used to scrape who's on the waitlist.
create policy "Anyone can join the waitlist"
  on public.waitlist for insert
  to anon
  with check (true);
