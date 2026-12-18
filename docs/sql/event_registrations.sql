-- Event registrations for Strynder events (first use: skills-into-income, 23 Oct 2026).
-- Run once in the Supabase SQL editor. Safe to re-run.

create table if not exists public.event_registrations (
  id                uuid primary key default gen_random_uuid(),
  event_slug        text not null,
  full_name         text not null check (char_length(full_name) between 2 and 120),
  email             text not null check (char_length(email) <= 254),
  email_normalized  text generated always as (lower(btrim(email))) stored,
  phone             text not null check (char_length(phone) <= 32),
  organization      text check (organization is null or char_length(organization) <= 160),
  email_status      text not null default 'pending'
                    check (email_status in ('pending', 'sent', 'failed')),
  email_sent_at     timestamptz,
  reminder_sent_at  timestamptz,
  created_at        timestamptz not null default now(),
  constraint event_registrations_unique_email unique (event_slug, email_normalized)
);

create index if not exists event_registrations_event_slug_idx
  on public.event_registrations (event_slug);

-- Lock it down: RLS on with NO public policies.
-- Only the server (service role) can read or write.
alter table public.event_registrations enable row level security;
revoke all on public.event_registrations from anon, authenticated;
