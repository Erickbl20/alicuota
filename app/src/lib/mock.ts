import { FX_PEN_USD } from "./config";
import type { AdvanceData, Payment, PaymentStatus, PoolData } from "./types";

const U = 1_000_000_000;

export const mockPool: PoolData = {
  address: "DemoPoo1111111111111111111111111111111111111",
  totalDeposited: 2_000 * U,
  totalDeployed: 400 * U,
  totalCollected: 52.8 * U,
  activeAdvances: 1,
  vaultBalance: 1_652.8 * U,
  nav: 2_005.6 * U,
  shareSupply: 2_000 * U,
};

/** Tienda de ejemplo: cobra con Mercado Pago, puntaje 61.1. */
export const mockAdvance: AdvanceData = {
  address: "DemoAdv11111111111111111111111111111111111111",
  merchant: "DemoTienda1111111111111111111111111111111111",
  creditLimit: 452.8 * U,
  maxCreditLimit: 2_000 * U,
  creditGrowthBps: 1_000,
  principal: 400 * U,
  fee: 20 * U,
  totalDue: 420 * U,
  repaid: 52.8 * U,
  feeBps: 500,
  retentionBps: 1_000,
  riskScore: 611,
  salesCount: 20,
  status: "active",
};

/** Precios del catalogo de demo, en soles. */
const PRICES_PEN = [49, 69, 79, 99, 119];

let seq = 0;

/** Pago simulado de Mercado Pago. Casi siempre verificado; a veces un duplicado o una firma falsa. */
export function randomPayment(retentionBps = 1_000, date = new Date()): Payment {
  seq += 1;
  const amount = PRICES_PEN[Math.floor(Math.random() * PRICES_PEN.length)];
  const r = Math.random();
  const status: PaymentStatus = r < 0.85 ? "verified" : r < 0.93 ? "duplicate" : "invalid_signature";
  const retained =
    status === "verified"
      ? Math.ceil((amount / FX_PEN_USD) * (retentionBps / 10_000) * 100) / 100
      : 0;
  return {
    id: `demo-${date.getTime()}-${seq}`,
    mp_payment_id: String(1_324_000_000 + Math.floor(Math.random() * 999_999)),
    store_id: "tienda-demo",
    amount_pen: amount,
    retained_usdc: retained,
    tx_signature: null,
    status,
    created_at: date.toISOString(),
  };
}

export function initialPayments(n = 8): Payment[] {
  const now = Date.now();
  return Array.from({ length: n }, (_, i) =>
    randomPayment(1_000, new Date(now - (i + 1) * 47_000)),
  );
}

/** Aplica un pago verificado a la linea, igual que record_sale en el programa. */
export function applyPayment(a: AdvanceData, amountPen: number): { next: AdvanceData; retained: number; growth: number } {
  const sale = Math.ceil((amountPen / FX_PEN_USD) * U);
  const owed = Math.max(0, a.totalDue - a.repaid);
  const retained = Math.min(Math.ceil((sale * a.retentionBps) / 10_000), owed);
  const growth = Math.floor((sale * a.creditGrowthBps) / 10_000);
  const repaid = a.repaid + retained;
  const next: AdvanceData = {
    ...a,
    repaid,
    creditLimit: Math.min(a.creditLimit + growth, a.maxCreditLimit),
    salesCount: a.salesCount + 1,
    status: owed > 0 && repaid >= a.totalDue ? "repaid" : a.status,
  };
  return { next, retained, growth: next.creditLimit - a.creditLimit };
}

/** Aplica un retiro a la linea, igual que draw_advance. */
export function applyDraw(a: AdvanceData, amount: number): AdvanceData {
  const fee = Math.ceil((amount * a.feeBps) / 10_000);
  return {
    ...a,
    principal: a.principal + amount,
    fee: a.fee + fee,
    totalDue: a.totalDue + amount + fee,
    status: "active",
  };
}
