-- MVP: alta de tiendas con historial simulado, puntaje de riesgo y ventas dummy.

-- Tiendas: perfil, decision y puntaje (fuera de la cadena).
alter table public.stores
  add column if not exists profile text check (profile in ('buena', 'normal', 'mala')),
  add column if not exists decision text not null default 'approved'
    check (decision in ('approved', 'rejected', 'review', 'archived')),
  add column if not exists credit_limit_usdc numeric(18, 6),
  add column if not exists retention_bps int,
  add column if not exists metrics jsonb,
  add column if not exists factors jsonb,
  add column if not exists is_mock boolean not null default false,
  add column if not exists updated_at timestamptz not null default now();

-- Pagos: los reembolsos y contracargos simulados tambien pasan por el webhook verificado.
alter table public.payments drop constraint if exists payments_status_check;
alter table public.payments add constraint payments_status_check
  check (status in ('pending', 'verified', 'refund', 'chargeback', 'duplicate', 'invalid_signature', 'failed'));

-- Una wallet = una tienda (evita altas repetidas que vacien el SOL del servidor).
create unique index if not exists stores_merchant_pubkey_key on public.stores (merchant_pubkey)
  where decision <> 'archived';

-- La tienda del primer fondo queda archivada: su linea vive en el fondo anterior.
update public.stores set decision = 'archived' where id = 'tienda-demo';

-- Historial de ventas (simulado al dar de alta + ventas dummy en vivo).
create table if not exists public.sales_history (
  id bigint generated always as identity primary key,
  store_id text not null references public.stores (id) on delete cascade,
  occurred_at timestamptz not null default now(),
  amount_pen numeric(12, 2) not null check (amount_pen > 0),
  kind text not null check (kind in ('approved', 'refund', 'chargeback')),
  source text not null default 'live' check (source in ('history', 'live')),
  mp_payment_id text,
  tx_signature text
);

create index if not exists sales_history_store_time_idx on public.sales_history (store_id, occurred_at desc);

alter table public.sales_history enable row level security;
drop policy if exists "sales_history_public_read" on public.sales_history;
create policy "sales_history_public_read" on public.sales_history for select to anon, authenticated using (true);

-- Metricas agregadas para el puntaje (evita traer miles de filas a la Edge Function).
create or replace function public.store_metrics(p_store text)
returns jsonb
language sql
stable
set search_path = public
as $$
  with s as (
    select * from public.sales_history where store_id = p_store and occurred_at > now() - interval '90 days'
  ),
  weeks as (
    select w, (
      select count(*) from s
      where kind = 'approved'
        and occurred_at >  now() - make_interval(days => 7 * (w + 1))
        and occurred_at <= now() - make_interval(days => 7 * w)
    ) as n
    from generate_series(0, 3) as w
  )
  select jsonb_build_object(
    'volume_30d_pen', coalesce((select sum(amount_pen) from s where kind = 'approved' and occurred_at > now() - interval '30 days'), 0),
    'orders_30d',     (select count(*) from s where kind = 'approved' and occurred_at > now() - interval '30 days'),
    'approved_90d',   (select count(*) from s where kind = 'approved'),
    'refunds_90d',    (select count(*) from s where kind = 'refund'),
    'chargebacks_90d',(select count(*) from s where kind = 'chargeback'),
    'weekly_orders',  (select jsonb_agg(n order by w desc) from weeks)
  );
$$;

-- Realtime: la tienda ve su historial y su puntaje cambiar en vivo.
do $$
begin
  alter publication supabase_realtime add table public.sales_history;
exception when duplicate_object then null;
end $$;
do $$
begin
  alter publication supabase_realtime add table public.stores;
exception when duplicate_object then null;
end $$;
