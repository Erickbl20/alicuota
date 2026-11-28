-- Faucet de USDC de prueba para inversores (devnet).
create table if not exists public.faucet_claims (
  id bigint generated always as identity primary key,
  wallet text not null,
  amount_usdc numeric(18, 6) not null,
  sol_sent numeric(18, 9) not null default 0,
  tx_signature text,
  created_at timestamptz not null default now()
);

create index if not exists faucet_claims_wallet_idx on public.faucet_claims (wallet, created_at desc);

-- Sin politicas: solo la Edge Function (service_role) lee y escribe.
alter table public.faucet_claims enable row level security;
