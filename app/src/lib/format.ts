import { FX_PEN_USD, TOKEN_DECIMALS, USD_PER_SOL } from "./config";

const solFmt = new Intl.NumberFormat("es-PE", {
  minimumFractionDigits: 2,
  maximumFractionDigits: 4,
});

const usdFmt = new Intl.NumberFormat("es-PE", { style: "currency", currency: "USD" });

const penFmt = new Intl.NumberFormat("es-PE", {
  style: "currency",
  currency: "PEN",
});

/** Lamports -> SOL. */
export function fromUnits(units: number | bigint | string): number {
  return Number(units) / 10 ** TOKEN_DECIMALS;
}

export function toUnits(sol: number): bigint {
  return BigInt(Math.round(sol * 10 ** TOKEN_DECIMALS));
}

/** "1,2345 SOL" a partir de lamports. */
export function sol(units: number | bigint | string): string {
  return `${solFmt.format(fromUnits(units))} SOL`;
}

/** Equivalencia SIMBOLICA de un monto en SOL: "≈ US$ 500,00 · S/ 1 875,00". */
export function symbolic(solAmount: number): string {
  const usd = solAmount * USD_PER_SOL;
  return `≈ ${usdFmt.format(usd)} · ${penFmt.format(usd * FX_PEN_USD)}`;
}

export function pen(amount: number): string {
  return penFmt.format(amount);
}

export function shortKey(key: string, chars = 4): string {
  return `${key.slice(0, chars)}…${key.slice(-chars)}`;
}

export function timeAgo(iso: string): string {
  const s = Math.max(0, Math.round((Date.now() - new Date(iso).getTime()) / 1000));
  if (s < 60) return `hace ${s} s`;
  const m = Math.round(s / 60);
  if (m < 60) return `hace ${m} min`;
  const h = Math.round(m / 60);
  if (h < 24) return `hace ${h} h`;
  return `hace ${Math.round(h / 24)} d`;
}
