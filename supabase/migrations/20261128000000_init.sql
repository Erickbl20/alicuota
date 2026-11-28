-- Alicuota: tiendas y pagos de Mercado Pago verificados por el oraculo.

-- Tiendas: relaciona la cuenta de Mercado Pago con la wallet de la linea en Solana.
create table if not exists public.stores (
  id text primary key,                 -- se usa como external_reference en Mercado Pago
  name text not null,
  merchant_pubkey text not null,       -- wallet de la tienda (semilla de su linea en el programa)
  mp_user_id text unique,              -- collector_id del vendedor en Mercado Pago (OAuth)
  risk_score numeric(4, 1),
  created_at timestamptz not null default now()
);

-- Pagos. mp_payment_id UNIQUE = primera barrera anti-duplicados
-- (la segunda es el recibo por payment_id en el programa de Solana).
create table if not exists public.payments (
  id uuid primary key default gen_random_uuid(),
  mp_payment_id text not null unique,
  store_id text not null,
  amount_pen numeric(12, 2) not null default 0 check (amount_pen >= 0),
  retained_usdc numeric(18, 6) not null default 0,
  tx_signature text,
  status text not null default 'pending'
    check (status in ('pending', 'verified', 'duplicate', 'invalid_signature', 'failed')),
  error text,
  created_at timestamptz not null default now()
);

create index if not exists payments_created_at_idx on public.payments (created_at desc);

-- RLS: lectura publica; sin escritura desde el navegador.
-- La Edge Function escribe con la service_role key, que ignora RLS.
alter table public.stores enable row level security;
alter table public.payments enable row level security;

drop policy if exists "stores_public_read" on public.stores;
create policy "stores_public_read" on public.stores for select to anon, authenticated using (true);

drop policy if exists "payments_public_read" on public.payments;
create policy "payments_public_read" on public.payments for select to anon, authenticated using (true);

-- Realtime para el feed de /pagos (INSERT y UPDATE).
do $$
begin
  alter publication supabase_realtime add table public.payments;
exception when duplicate_object then null;
end $$;

-- Tienda de demo en devnet.
insert into public.stores (id, name, merchant_pubkey, risk_score)
values ('tienda-demo', 'Tienda demo', 'DqZjJV8kLT8hL2YtpAdMSiHMhhXUfzAY1zsBfkRDtsoC', 61.1)
on conflict (id) do nothing;
