-- Historial "Mi actividad" por wallet: solo movimientos verificados en la cadena por record-activity.
create table if not exists public.activity (
  id bigint generated always as identity primary key,
  wallet text not null,
  kind text not null check (kind in ('deposit', 'withdraw', 'draw')),
  amount_lamports bigint not null,          -- SOL movido (lamports)
  shares bigint,                            -- participaciones (deposit / withdraw)
  fee_lamports bigint,                      -- comision devengada (draw)
  pool text not null,
  tx_signature text not null unique,        -- una fila por transaccion
  occurred_at timestamptz not null,         -- hora del bloque
  created_at timestamptz not null default now()
);

create index if not exists activity_wallet_time_idx on public.activity (wallet, occurred_at desc);

-- Lectura publica: son datos que ya son publicos en la cadena. Solo la Edge Function escribe.
alter table public.activity enable row level security;
drop policy if exists "activity_public_read" on public.activity;
create policy "activity_public_read" on public.activity for select to anon, authenticated using (true);

do $$
begin
  alter publication supabase_realtime add table public.activity;
exception when duplicate_object then null;
end $$;
