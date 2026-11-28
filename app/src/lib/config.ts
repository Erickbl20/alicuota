import { PublicKey } from "@solana/web3.js";

/** Todas las paginas usan datos simulados (src/lib/mock.ts) en vez de la cadena. */
export const DEMO_MODE = process.env.NEXT_PUBLIC_DEMO_MODE !== "false";

export const RPC_URL =
  process.env.NEXT_PUBLIC_RPC_URL || "https://api.devnet.solana.com";

export const PROGRAM_ID = new PublicKey(
  "3XRyZxWq4KxXbYySyESyv54PW833rWzfNex33aiLWKou",
);

function optionalKey(value: string | undefined): PublicKey | null {
  if (!value) return null;
  try {
    return new PublicKey(value);
  } catch {
    return null;
  }
}

/** Mint del USDC de prueba en devnet (lo creamos al desplegar). */
export const USDC_MINT = optionalKey(process.env.NEXT_PUBLIC_USDC_MINT);

/** Llave del admin del fondo: el Pool es el PDA ["pool", admin]. */
export const POOL_ADMIN = optionalKey(process.env.NEXT_PUBLIC_POOL_ADMIN);

/** Tienda de demo: su linea se muestra (solo lectura) cuando no hay wallet conectada. */
export const DEMO_MERCHANT = optionalKey(process.env.NEXT_PUBLIC_DEMO_MERCHANT);

export const SUPABASE_URL = process.env.NEXT_PUBLIC_SUPABASE_URL || "";
export const SUPABASE_ANON_KEY = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY || "";

export const USDC_DECIMALS = 6;
export const FX_PEN_USD = 3.75;

export function explorerTx(signature: string) {
  return `https://explorer.solana.com/tx/${signature}?cluster=devnet`;
}

export function explorerAddress(address: string) {
  return `https://explorer.solana.com/address/${address}?cluster=devnet`;
}
