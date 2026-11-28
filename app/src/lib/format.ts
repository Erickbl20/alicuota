import { USDC_DECIMALS } from "./config";

const usdcFmt = new Intl.NumberFormat("es-PE", {
  minimumFractionDigits: 2,
  maximumFractionDigits: 2,
});

const penFmt = new Intl.NumberFormat("es-PE", {
  style: "currency",
  currency: "PEN",
});

/** Unidades base (6 decimales) -> numero en USDC. */
export function fromUnits(units: number | bigint | string): number {
  return Number(units) / 10 ** USDC_DECIMALS;
}

export function toUnits(usdc: number): bigint {
  return BigInt(Math.round(usdc * 10 ** USDC_DECIMALS));
}

export function usdc(units: number | bigint | string): string {
  return `${usdcFmt.format(fromUnits(units))} USDC`;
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
