create table if not exists public.whatsapp_request_idempotency (
  request_id uuid primary key,
  request_fingerprint text not null,
  response jsonb,
  created_at timestamptz not null default now(),
  completed_at timestamptz
);

alter table public.whatsapp_request_idempotency enable row level security;

revoke all on table public.whatsapp_request_idempotency from anon, authenticated;
grant all on table public.whatsapp_request_idempotency to service_role;
