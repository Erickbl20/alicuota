// Prepara la demo de Alicuota en devnet. Idempotente: se puede correr varias veces.
// Uso (desde alicuota/app):  node scripts/seed-devnet.mjs
//
// Llaves (fuera del repo, en ~/.config/solana/):
//   id.json                       admin del fondo + upgrade authority
//   alicuota-oracle.json          operador/oraculo (lo usara el backend)
//   alicuota-merchant-demo.json   tienda de demo
// Escribe solo direcciones publicas en scripts/devnet.json.

import anchor from "@anchor-lang/core";
import {
  Connection, Keypair, LAMPORTS_PER_SOL, PublicKey, SystemProgram, Transaction, sendAndConfirmTransaction,
} from "@solana/web3.js";
import {
  TOKEN_PROGRAM_ID, createMint, getOrCreateAssociatedTokenAccount, mintTo, getAccount,
} from "@solana/spl-token";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";

const { AnchorProvider, BN, Program, Wallet } = anchor;
const here = path.dirname(fileURLToPath(import.meta.url));
const keysDir = path.join(os.homedir(), ".config", "solana");
const outFile = path.join(here, "devnet.json");
const U = 1_000_000;

function loadOrCreateKey(name) {
  const p = path.join(keysDir, name);
  if (!fs.existsSync(p)) {
    const kp = Keypair.generate();
    fs.writeFileSync(p, JSON.stringify(Array.from(kp.secretKey)), { mode: 0o600 });
    console.log(`Nueva llave ${name}: ${kp.publicKey.toBase58()}`);
    return kp;
  }
  return Keypair.fromSecretKey(Uint8Array.from(JSON.parse(fs.readFileSync(p, "utf8"))));
}

const connection = new Connection(process.env.RPC_URL || "https://api.devnet.solana.com", "confirmed");
const admin = loadOrCreateKey("id.json");
const oracle = loadOrCreateKey("alicuota-oracle.json");
const merchant = loadOrCreateKey("alicuota-merchant-demo.json");
const state = fs.existsSync(outFile) ? JSON.parse(fs.readFileSync(outFile, "utf8")) : {};

const idl = JSON.parse(fs.readFileSync(path.join(here, "..", "src", "idl", "alicuota.json"), "utf8"));
const program = (kp) => new Program(idl, new AnchorProvider(connection, new Wallet(kp), { commitment: "confirmed" }));
const programId = new PublicKey(idl.address);
const pda = (...seeds) => PublicKey.findProgramAddressSync(seeds, programId)[0];

async function topUp(to, sol) {
  const bal = await connection.getBalance(to);
  if (bal >= sol * LAMPORTS_PER_SOL * 0.5) return;
  const tx = new Transaction().add(SystemProgram.transfer({ fromPubkey: admin.publicKey, toPubkey: to, lamports: sol * LAMPORTS_PER_SOL }));
  await sendAndConfirmTransaction(connection, tx, [admin]);
}

async function main() {
  console.log("Admin:", admin.publicKey.toBase58());
  await topUp(oracle.publicKey, 0.2);
  await topUp(merchant.publicKey, 0.05);

  // 1. USDC de prueba (6 decimales), autoridad = admin.
  let mint = state.usdcMint ? new PublicKey(state.usdcMint) : null;
  if (!mint) {
    mint = await createMint(connection, admin, admin.publicKey, null, 6);
    console.log("USDC de prueba:", mint.toBase58());
  }
  const adminAta = (await getOrCreateAssociatedTokenAccount(connection, admin, mint, admin.publicKey)).address;
  const oracleAta = (await getOrCreateAssociatedTokenAccount(connection, admin, mint, oracle.publicKey)).address;
  const merchantAta = (await getOrCreateAssociatedTokenAccount(connection, admin, mint, merchant.publicKey)).address;
  if ((await getAccount(connection, adminAta)).amount < 5_000n * 1_000_000n) await mintTo(connection, admin, mint, adminAta, admin, 10_000 * U);
  if ((await getAccount(connection, oracleAta)).amount < 500n * 1_000_000n) await mintTo(connection, admin, mint, oracleAta, admin, 2_000 * U);

  const pool = pda(Buffer.from("pool"), admin.publicKey.toBuffer());
  const vault = pda(Buffer.from("vault"), pool.toBuffer());
  const advance = pda(Buffer.from("advance"), pool.toBuffer(), merchant.publicKey.toBuffer());
  const pAdmin = program(admin);

  // 2. Fondo.
  if (!(await connection.getAccountInfo(pool))) {
    const sig = await pAdmin.methods.initializePool(oracle.publicKey)
      .accountsPartial({ admin: admin.publicKey, pool, usdcMint: mint, vault, tokenProgram: TOKEN_PROGRAM_ID })
      .rpc();
    console.log("Fondo creado:", sig);
    const sig2 = await pAdmin.methods.fundPool(new BN(2_000 * U))
      .accountsPartial({ funder: admin.publicKey, pool, usdcMint: mint, vault, funderTokenAccount: adminAta, tokenProgram: TOKEN_PROGRAM_ID })
      .rpc();
    console.log("Deposito de 2 000 USDC:", sig2);
  }

  // 3. Linea de la tienda demo: 400 USDC (max 2 000), +10 % por pago, comision 5 %, alicuota 10 %, puntaje 61.1.
  if (!(await connection.getAccountInfo(advance))) {
    const sig = await pAdmin.methods.approveAdvance(new BN(400 * U), new BN(2_000 * U), 1_000, 500, 1_000, 611)
      .accountsPartial({ admin: admin.publicKey, pool, merchant: merchant.publicKey, advance })
      .rpc();
    console.log("Linea aprobada:", sig);
    const sig2 = await program(merchant).methods.drawAdvance(new BN(300 * U))
      .accountsPartial({ merchant: merchant.publicKey, pool, advance, usdcMint: mint, vault, merchantTokenAccount: merchantAta, tokenProgram: TOKEN_PROGRAM_ID })
      .rpc();
    console.log("Retiro de 300 USDC:", sig2);
  }

  // 4. Algunos pagos verificados de Mercado Pago (S/ -> USDC a 3.75).
  const payments = [[1324000101, 119], [1324000102, 99], [1324000103, 69], [1324000104, 79], [1324000105, 49]];
  const pOracle = program(oracle);
  const signatures = state.payments || {};
  for (const [id, pen] of payments) {
    const receipt = pda(Buffer.from("sale"), advance.toBuffer(), new BN(id).toArrayLike(Buffer, "le", 8));
    if (await connection.getAccountInfo(receipt)) continue;
    const units = Math.ceil((pen / 3.75) * U);
    const sig = await pOracle.methods.recordSale(new BN(id), new BN(units))
      .accountsPartial({ oracle: oracle.publicKey, pool, advance, saleReceipt: receipt, usdcMint: mint, vault, operatorTokenAccount: oracleAta, tokenProgram: TOKEN_PROGRAM_ID })
      .rpc();
    signatures[id] = sig;
    console.log(`Pago ${id} (S/ ${pen}) registrado:`, sig);
  }

  // Prueba anti-fraude en vivo: repetir un pago debe fallar.
  try {
    const id = payments[0][0];
    const receipt = pda(Buffer.from("sale"), advance.toBuffer(), new BN(id).toArrayLike(Buffer, "le", 8));
    await pOracle.methods.recordSale(new BN(id), new BN(1 * U))
      .accountsPartial({ oracle: oracle.publicKey, pool, advance, saleReceipt: receipt, usdcMint: mint, vault, operatorTokenAccount: oracleAta, tokenProgram: TOKEN_PROGRAM_ID })
      .rpc();
    console.log("ERROR: el pago duplicado NO fue rechazado");
  } catch {
    console.log("OK: pago duplicado rechazado por el programa");
  }

  const out = {
    cluster: "devnet",
    programId: programId.toBase58(),
    admin: admin.publicKey.toBase58(),
    oracle: oracle.publicKey.toBase58(),
    demoMerchant: merchant.publicKey.toBase58(),
    usdcMint: mint.toBase58(),
    pool: pool.toBase58(),
    vault: vault.toBase58(),
    demoAdvance: advance.toBase58(),
    payments: signatures,
  };
  fs.writeFileSync(outFile, JSON.stringify(out, null, 2) + "\n");

  const p = await pAdmin.account.pool.fetch(pool);
  const a = await pAdmin.account.advance.fetch(advance);
  console.log("\nFondo:", { depositado: +p.totalDeposited / U, prestado: +p.totalDeployed / U, cobrado: +p.totalCollected / U, activas: p.activeAdvances });
  console.log("Linea demo:", { cupo: +a.creditLimit / U, deuda: (+a.totalDue - +a.repaid) / U, pagos: a.salesCount });
  console.log("\nGuardado en", outFile);
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
