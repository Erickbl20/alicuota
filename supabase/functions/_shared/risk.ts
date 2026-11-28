// Puntaje de riesgo de Alicuota (fuera de la cadena), adaptado de generar.py a datos de pagos:
// volumen, frecuencia, estabilidad semanal, reembolsos y contracargos. Formula fija y transparente, 0-100.

export type Metrics = {
  volume_30d_pen: number;
  orders_30d: number;
  approved_90d: number;
  refunds_90d: number;
  chargebacks_90d: number;
  weekly_orders: number[];
};

export const FX_PEN_USD = 3.75;
/** Tasa SIMBOLICA del MVP: 1 SOL = 500 USD (SOL de devnet no tiene valor real). */
export const USD_PER_SOL = 500;
export const LAMPORTS = 1_000_000_000;

/** Soles -> lamports con la tasa simbolica (redondeo hacia arriba). */
export function penToLamports(pen: number) {
  return BigInt(Math.ceil((pen / FX_PEN_USD / USD_PER_SOL) * LAMPORTS));
}

/** Escala x a 0..1 entre `peor` (0) y `mejor` (1). */
function lineal(x: number, peor: number, mejor: number) {
  const v = (x - peor) / (mejor - peor);
  return Math.max(0, Math.min(1, v));
}

export const PESOS = { volumen: 25, frecuencia: 15, estabilidad: 15, reembolsos: 20, contracargos: 25 } as const;

export function score(m: Metrics) {
  const weekly = m.weekly_orders?.length ? m.weekly_orders.map(Number) : [0];
  const mean = weekly.reduce((s, x) => s + x, 0) / weekly.length;
  const sd = Math.sqrt(weekly.reduce((s, x) => s + (x - mean) ** 2, 0) / weekly.length);
  const cv = mean > 0 ? sd / mean : 1;
  const base = Math.max(1, Number(m.approved_90d));
  const refundRate = Number(m.refunds_90d) / base;
  const chargebackRate = Number(m.chargebacks_90d) / base;

  const factors = {
    volumen: lineal(Number(m.volume_30d_pen), 2_000, 30_000),
    frecuencia: lineal(Number(m.orders_30d) / 30, 1, 12),
    estabilidad: lineal(cv, 0.5, 0),
    reembolsos: lineal(refundRate, 0.15, 0.02),
    contracargos: lineal(chargebackRate, 0.03, 0),
  };
  const total = (Object.keys(PESOS) as (keyof typeof PESOS)[])
    .reduce((s, k) => s + PESOS[k] * factors[k], 0);

  return {
    score: Math.round(total * 10) / 10,
    factors: Object.fromEntries(Object.entries(factors).map(([k, v]) => [k, Math.round(v * 1000) / 1000])),
    rates: {
      refund_rate: Math.round(refundRate * 10000) / 10000,
      chargeback_rate: Math.round(chargebackRate * 10000) / 10000,
      weekly_cv: Math.round(cv * 1000) / 1000,
    },
  };
}

/** Decision y condiciones de la linea segun el puntaje. Montos en SOL. */
export function decide(points: number, volume30dPen: number) {
  if (points >= 80) return line("approved", 3, 800, volume30dPen);
  if (points >= 50) return line("approved", 1, 1_000, volume30dPen);
  return { decision: "rejected" as const, creditLimit: 0, maxCreditLimit: 0, retentionBps: 0 };
}

function line(decision: "approved", tierLimitSol: number, retentionBps: number, volume30dPen: number) {
  // Cupo inicial: el menor entre el del nivel y ~30 % de las ventas mensuales en SOL (tasa simbolica).
  const byVolume = (volume30dPen / FX_PEN_USD / USD_PER_SOL) * 0.3;
  const creditLimit = Math.round(Math.max(0.1, Math.min(tierLimitSol, byVolume)) * 1000) / 1000;
  return { decision, creditLimit, maxCreditLimit: tierLimitSol * 3, retentionBps };
}

// ---------- Historial simulado ----------

export type Profile = "buena" | "normal" | "mala";

const PROFILES: Record<Profile, { ordersPerDay: number; volatility: number; refund: number; chargeback: number; trend: number }> = {
  buena: { ordersPerDay: 14, volatility: 0.12, refund: 0.03, chargeback: 0.002, trend: 0.002 },
  normal: { ordersPerDay: 7, volatility: 0.3, refund: 0.06, chargeback: 0.008, trend: 0 },
  mala: { ordersPerDay: 2.2, volatility: 0.9, refund: 0.18, chargeback: 0.04, trend: -0.01 },
};

const PRICES_PEN = [49, 69, 79, 99, 119, 149];

/** Poisson simple (Knuth) para el numero de ventas del dia. */
function poisson(lambda: number) {
  const L = Math.exp(-lambda);
  let k = 0;
  let p = 1;
  do {
    k++;
    p *= Math.random();
  } while (p > L);
  return k - 1;
}

export type HistoryRow = {
  store_id: string;
  occurred_at: string;
  amount_pen: number;
  kind: "approved" | "refund" | "chargeback";
  source: "history";
};

/** ~90 dias de ventas aleatorias segun el perfil. */
export function generateHistory(storeId: string, profile: Profile, days = 90): HistoryRow[] {
  const p = PROFILES[profile];
  const rows: HistoryRow[] = [];
  const now = Date.now();
  for (let d = days; d >= 1; d--) {
    const shock = 1 + (Math.random() * 2 - 1) * p.volatility;
    const lambda = Math.max(0.2, p.ordersPerDay * shock * (1 + p.trend * (days - d)));
    const n = poisson(lambda);
    for (let i = 0; i < n; i++) {
      const t = new Date(now - d * 86_400_000 + Math.random() * 86_400_000).toISOString();
      const amount = PRICES_PEN[Math.floor(Math.random() * PRICES_PEN.length)];
      rows.push({ store_id: storeId, occurred_at: t, amount_pen: amount, kind: "approved", source: "history" });
      const r = Math.random();
      if (r < p.chargeback) {
        rows.push({ store_id: storeId, occurred_at: t, amount_pen: amount, kind: "chargeback", source: "history" });
      } else if (r < p.chargeback + p.refund) {
        rows.push({ store_id: storeId, occurred_at: t, amount_pen: amount, kind: "refund", source: "history" });
      }
    }
  }
  return rows;
}
