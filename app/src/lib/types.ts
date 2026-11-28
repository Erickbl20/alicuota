/** Montos en unidades base del token del fondo (lamports de SOL), como en la cadena. */
export type PoolData = {
  address: string;
  totalDeposited: number;
  totalDeployed: number;
  totalCollected: number;
  activeAdvances: number;
  vaultBalance: number;
  /** Valor del fondo: boveda + capital prestado aun no recuperado. */
  nav: number;
  /** Participaciones emitidas (0 si el token de participacion aun no existe). */
  shareSupply: number;
};

export function sharePrice(p: PoolData) {
  return p.shareSupply > 0 ? p.nav / p.shareSupply : 1;
}

export type AdvanceStatus = "approved" | "active" | "repaid";

export type AdvanceData = {
  address: string;
  merchant: string;
  creditLimit: number;
  maxCreditLimit: number;
  creditGrowthBps: number;
  principal: number;
  fee: number;
  totalDue: number;
  repaid: number;
  feeBps: number;
  retentionBps: number;
  riskScore: number;
  salesCount: number;
  status: AdvanceStatus;
};

export type PaymentStatus =
  | "pending"
  | "verified"
  | "refund"
  | "chargeback"
  | "duplicate"
  | "invalid_signature"
  | "failed";

export type Payment = {
  id: string;
  mp_payment_id: string;
  store_id: string;
  amount_pen: number;
  /** Retenido en este pago, en SOL (no lamports). Columna heredada del MVP en USDC. */
  retained_usdc: number;
  tx_signature: string | null;
  status: PaymentStatus;
  created_at: string;
};

export function outstanding(a: AdvanceData) {
  return Math.max(0, a.totalDue - a.repaid);
}

export function available(a: AdvanceData) {
  return Math.max(0, a.creditLimit - outstanding(a));
}
