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

/** Token del fondo: wrapped SOL en el MVP (NEXT_PUBLIC_POOL_MINT). */
export const POOL_MINT = optionalKey(
  process.env.NEXT_PUBLIC_POOL_MINT || process.env.NEXT_PUBLIC_USDC_MINT,
);

/** Llave del admin del fondo: el Pool es el PDA ["pool", admin]. */
export const POOL_ADMIN = optionalKey(process.env.NEXT_PUBLIC_POOL_ADMIN);

export const SUPABASE_URL = process.env.NEXT_PUBLIC_SUPABASE_URL || "";
export const SUPABASE_ANON_KEY = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY || "";

/** El fondo opera en SOL (9 decimales: lamports). */
export const TOKEN_DECIMALS = 9;
/** Tasas SIMBOLICAS del MVP: el SOL de devnet no tiene valor real. */
export const USD_PER_SOL = 500;
export const FX_PEN_USD = 3.75;
export const FAUCET_URL = "https://faucet.solana.com";

export function explorerTx(signature: string) {
  return `https://explorer.solana.com/tx/${signature}?cluster=devnet`;
}

export function explorerAddress(address: string) {
  return `https://explorer.solana.com/address/${address}?cluster=devnet`;
}
