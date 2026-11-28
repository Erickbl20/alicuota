import { AnchorProvider, BN, Program, type Idl } from "@anchor-lang/core";
import type { AnchorWallet } from "@solana/wallet-adapter-react";
import { Connection, PublicKey } from "@solana/web3.js";
import {
  TOKEN_PROGRAM_ID,
  createAssociatedTokenAccountIdempotentInstruction,
  getAccount,
  getAssociatedTokenAddressSync,
  getMint,
} from "@solana/spl-token";
import idlJson from "@/idl/alicuota.json";
import { POOL_ADMIN, PROGRAM_ID, USDC_MINT } from "./config";
import type { AdvanceData, AdvanceStatus, PoolData } from "./types";

const idl = idlJson as Idl;

/** Billetera de solo lectura para consultar cuentas sin wallet conectada. */
const readOnlyWallet: AnchorWallet = {
  publicKey: PublicKey.default,
  signTransaction: async () => {
    throw new Error("Conecta tu wallet para firmar");
  },
  signAllTransactions: async () => {
    throw new Error("Conecta tu wallet para firmar");
  },
};

export function getProgram(connection: Connection, wallet?: AnchorWallet | null) {
  const provider = new AnchorProvider(connection, wallet ?? readOnlyWallet, {
    commitment: "confirmed",
  });
  return new Program(idl, provider);
}

export function poolPda(admin: PublicKey) {
  return PublicKey.findProgramAddressSync([Buffer.from("pool"), admin.toBuffer()], PROGRAM_ID)[0];
}

export function vaultPda(pool: PublicKey) {
  return PublicKey.findProgramAddressSync([Buffer.from("vault"), pool.toBuffer()], PROGRAM_ID)[0];
}

export function advancePda(pool: PublicKey, merchant: PublicKey) {
  return PublicKey.findProgramAddressSync(
    [Buffer.from("advance"), pool.toBuffer(), merchant.toBuffer()],
    PROGRAM_ID,
  )[0];
}

export function requireChainConfig() {
  if (!POOL_ADMIN || !USDC_MINT) {
    throw new Error(
      "Faltan NEXT_PUBLIC_POOL_ADMIN o NEXT_PUBLIC_USDC_MINT. Usa NEXT_PUBLIC_DEMO_MODE=true o configura .env.local.",
    );
  }
  return { admin: POOL_ADMIN, mint: USDC_MINT, pool: poolPda(POOL_ADMIN) };
}

const n = (v: BN | number) => (typeof v === "number" ? v : Number(v.toString()));

/* eslint-disable @typescript-eslint/no-explicit-any */
function statusOf(raw: any): AdvanceStatus {
  if (raw?.active) return "active";
  if (raw?.repaid) return "repaid";
  return "approved";
}

export async function fetchPool(connection: Connection): Promise<PoolData> {
  const { pool } = requireChainConfig();
  const program = getProgram(connection);
  const acc: any = await (program.account as any).pool.fetch(pool);
  let vaultBalance = 0;
  try {
    vaultBalance = Number((await getAccount(connection, acc.vault)).amount);
  } catch {
    /* boveda aun sin crear */
  }
  let shareSupply = 0;
  try {
    shareSupply = Number((await getMint(connection, sharesMintPda(pool))).supply);
  } catch {
    /* token de participacion aun no creado */
  }
  const deployed = n(acc.totalDeployed);
  const collected = n(acc.totalCollected);
  return {
    address: pool.toBase58(),
    totalDeposited: n(acc.totalDeposited),
    totalDeployed: deployed,
    totalCollected: collected,
    activeAdvances: n(acc.activeAdvances),
    vaultBalance,
    nav: vaultBalance + Math.max(0, deployed - collected),
    shareSupply,
  };
}

export function sharesMintPda(pool: PublicKey) {
  return PublicKey.findProgramAddressSync([Buffer.from("shares"), pool.toBuffer()], PROGRAM_ID)[0];
}

/** Participaciones del inversor (unidades base, 6 decimales). */
export async function sharesBalance(connection: Connection, owner: PublicKey): Promise<number> {
  const { pool } = requireChainConfig();
  try {
    const a = getAssociatedTokenAddressSync(sharesMintPda(pool), owner);
    return Number((await getAccount(connection, a)).amount);
  } catch {
    return 0;
  }
}

function investorAccounts(wallet: AnchorWallet) {
  const { pool, mint } = requireChainConfig();
  const shareMint = sharesMintPda(pool);
  const investorShares = getAssociatedTokenAddressSync(shareMint, wallet.publicKey);
  return {
    accounts: {
      investor: wallet.publicKey,
      pool,
      usdcMint: mint,
      vault: vaultPda(pool),
      shareMint,
      investorUsdc: getAssociatedTokenAddressSync(mint, wallet.publicKey),
      investorShares,
      tokenProgram: TOKEN_PROGRAM_ID,
    },
    // Crea la cuenta de participaciones del inversor si aun no existe.
    pre: [createAssociatedTokenAccountIdempotentInstruction(wallet.publicKey, investorShares, wallet.publicKey, shareMint)],
  };
}

/** Deposita USDC y recibe participaciones del fondo. */
export async function depositShares(connection: Connection, wallet: AnchorWallet, units: bigint) {
  const program = getProgram(connection, wallet);
  const { accounts, pre } = investorAccounts(wallet);
  return (program.methods as any)
    .deposit(new BN(units.toString()))
    .accountsPartial(accounts)
    .preInstructions(pre)
    .rpc() as Promise<string>;
}

/** Quema participaciones y recibe su valor en USDC. */
export async function withdrawShares(connection: Connection, wallet: AnchorWallet, shares: bigint) {
  const program = getProgram(connection, wallet);
  const { accounts } = investorAccounts(wallet);
  return (program.methods as any)
    .withdraw(new BN(shares.toString()))
    .accountsPartial(accounts)
    .rpc() as Promise<string>;
}

export async function fetchAdvance(
  connection: Connection,
  merchant: PublicKey,
): Promise<AdvanceData | null> {
  const { pool } = requireChainConfig();
  const program = getProgram(connection);
  const address = advancePda(pool, merchant);
  const acc: any = await (program.account as any).advance.fetchNullable(address);
  if (!acc) return null;
  return {
    address: address.toBase58(),
    merchant: acc.merchant.toBase58(),
    creditLimit: n(acc.creditLimit),
    maxCreditLimit: n(acc.maxCreditLimit),
    creditGrowthBps: n(acc.creditGrowthBps),
    principal: n(acc.principal),
    fee: n(acc.fee),
    totalDue: n(acc.totalDue),
    repaid: n(acc.repaid),
    feeBps: n(acc.feeBps),
    retentionBps: n(acc.retentionBps),
    riskScore: n(acc.riskScore),
    salesCount: n(acc.salesCount),
    status: statusOf(acc.status),
  };
}

export async function usdcBalance(connection: Connection, owner: PublicKey): Promise<number> {
  const { mint } = requireChainConfig();
  try {
    const ata = getAssociatedTokenAddressSync(mint, owner);
    return Number((await getAccount(connection, ata)).amount);
  } catch {
    return 0;
  }
}

export async function fundPool(connection: Connection, wallet: AnchorWallet, units: bigint) {
  const { pool, mint } = requireChainConfig();
  const program = getProgram(connection, wallet);
  return (program.methods as any)
    .fundPool(new BN(units.toString()))
    .accountsPartial({
      funder: wallet.publicKey,
      pool,
      usdcMint: mint,
      vault: vaultPda(pool),
      funderTokenAccount: getAssociatedTokenAddressSync(mint, wallet.publicKey),
      tokenProgram: TOKEN_PROGRAM_ID,
    })
    .rpc() as Promise<string>;
}

export async function drawAdvance(connection: Connection, wallet: AnchorWallet, units: bigint) {
  const { pool, mint } = requireChainConfig();
  const program = getProgram(connection, wallet);
  const ata = getAssociatedTokenAddressSync(mint, wallet.publicKey);
  return (program.methods as any)
    .drawAdvance(new BN(units.toString()))
    .accountsPartial({
      merchant: wallet.publicKey,
      pool,
      advance: advancePda(pool, wallet.publicKey),
      usdcMint: mint,
      vault: vaultPda(pool),
      merchantTokenAccount: ata,
      tokenProgram: TOKEN_PROGRAM_ID,
    })
    // Crea la cuenta USDC de la tienda si aun no existe (idempotente).
    .preInstructions([
      createAssociatedTokenAccountIdempotentInstruction(wallet.publicKey, ata, wallet.publicKey, mint),
    ])
    .rpc() as Promise<string>;
}
/* eslint-enable @typescript-eslint/no-explicit-any */
