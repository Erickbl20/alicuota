import { intlLocale, type Lang } from "@/i18n/shared";
import { FX_PEN_USD, TOKEN_DECIMALS, USD_PER_SOL } from "./config";

/** Formateadores por idioma (es-PE / en-US), creados una sola vez. */
const FMT = Object.fromEntries(
  (["es", "en"] as const).map((l) => {
    const loc = intlLocale(l);
    return [
      l,
      {
        sol: new Intl.NumberFormat(loc, { minimumFractionDigits: 2, maximumFractionDigits: 4 }),
        usd: new Intl.NumberFormat(loc, { style: "currency", currency: "USD" }),
        pen: new Intl.NumberFormat(loc, { style: "currency", currency: "PEN" }),
      },
    ];
  }),
) as Record<Lang, { sol: Intl.NumberFormat; usd: Intl.NumberFormat; pen: Intl.NumberFormat }>;

/** Lamports -> SOL. */
export function fromUnits(units: number | bigint | string): number {
  return Number(units) / 10 ** TOKEN_DECIMALS;
}

export function toUnits(sol: number): bigint {
  return BigInt(Math.round(sol * 10 ** TOKEN_DECIMALS));
}

/** "1,2345 SOL" a partir de lamports. */
export function sol(units: number | bigint | string, lang: Lang = "es"): string {
  return `${FMT[lang].sol.format(fromUnits(units))} SOL`;
}

/** Equivalencia SIMBOLICA de un monto en SOL: "≈ US$ 500,00 · S/ 1 875,00". */
export function symbolic(solAmount: number, lang: Lang = "es"): string {
  const usd = solAmount * USD_PER_SOL;
  return `≈ ${FMT[lang].usd.format(usd)} · ${FMT[lang].pen.format(usd * FX_PEN_USD)}`;
}

export function pen(amount: number, lang: Lang = "es"): string {
  return FMT[lang].pen.format(amount);
}

export function shortKey(key: string, chars = 4): string {
  return `${key.slice(0, chars)}…${key.slice(-chars)}`;
}

export function timeAgo(iso: string, lang: Lang = "es"): string {
  const ago = (v: string) => (lang === "en" ? `${v} ago` : `hace ${v}`);
  const s = Math.max(0, Math.round((Date.now() - new Date(iso).getTime()) / 1000));
  if (s < 60) return ago(`${s} s`);
  const m = Math.round(s / 60);
  if (m < 60) return ago(`${m} min`);
  const h = Math.round(m / 60);
  if (h < 24) return ago(`${h} h`);
  return ago(`${Math.round(h / 24)} d`);
}
