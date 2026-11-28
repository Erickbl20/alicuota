// Auditoria del fondo: cuadra al lamport el estado en Solana con todo el historial de eventos del programa
// y con lo registrado en Supabase.
// Uso (desde alicuota/app):
//   SUPABASE_URL=https://<ref>.supabase.co SUPABASE_ANON_KEY=... node scripts/audit.mjs
import anchor from "@anchor-lang/core";
import { Connection, PublicKey } from "@solana/web3.js";
import { TOKEN_PROGRAM_ID, getAccount, getMint } from "@solana/spl-token";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const { AnchorProvider, BorshCoder, EventParser, Program, Wallet, web3 } = anchor;
const here = path.dirname(fileURLToPath(import.meta.url));
const st = JSON.parse(fs.readFileSync(path.join(here, "devnet.json"), "utf8"));
const idl = JSON.parse(fs.readFileSync(path.join(here, "..", "src", "idl", "alicuota.json"), "utf8"));
const { SUPABASE_URL, SUPABASE_ANON_KEY } = process.env;
const c = new Connection(process.env.RPC_URL || "https://api.devnet.solana.com", "confirmed");
const programId = new PublicKey(idl.address);
const program = new Program(idl, new AnchorProvider(c, new Wallet(web3.Keypair.generate()), {}));
const parser = new EventParser(programId, new BorshCoder(idl));
const pool = new PublicKey(st.pool), vault = new PublicKey(st.vault), shareMint = new PublicKey(st.shareMint);

const L = 1e9;
const n = (x) => Number(x.toString());
const fmt = (l) => `${(l / L).toFixed(9)} SOL`;
const ceilDiv = (a, b) => (a + b - 1n) / b;
let fails = 0;
function check(label, ok, detail = "") {
  if (!ok) fails++;
  console.log(`${ok ? "✅" : "❌"} ${label}${detail ? ` — ${detail}` : ""}`);
}
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

// ---------- 1. Estado actual en la cadena ----------
const P = await program.account.pool.fetch(pool);
const V = Number((await getAccount(c, vault)).amount);
const supply = Number((await getMint(c, shareMint)).supply);
const advances = await program.account.advance.all([{ memcmp: { offset: 8, bytes: pool.toBase58() } }]);
const holders = await c.getParsedProgramAccounts(TOKEN_PROGRAM_ID, {
  filters: [{ dataSize: 165 }, { memcmp: { offset: 0, bytes: shareMint.toBase58() } }],
});
const sum = (f) => advances.reduce((s, a) => s + n(a.account[f]), 0);
const SP = sum("principal"), SF = sum("fee"), SD = sum("totalDue"), SR = sum("repaid");
const outstanding = SD - SR;
const nav = V + Math.max(0, n(P.totalDeployed) - n(P.totalCollected));

console.log("\n=== Estado en Solana (fondo", pool.toBase58(), ") ===");
console.log(`Boveda: ${fmt(V)} · colocado ${fmt(n(P.totalDeployed))} · cobrado ${fmt(n(P.totalCollected))} · depositado neto ${fmt(n(P.totalDeposited))}`);
console.log(`Lineas: ${advances.length} · capital retirado ${fmt(SP)} · comisiones ${fmt(SF)} · adeudado ${fmt(SD)} · pagado ${fmt(SR)}`);
console.log(`Valor del fondo (NAV): ${fmt(nav)} · participaciones: ${supply / 1e6} · valor por participacion: ${(nav / supply * 1e6 / L).toFixed(9)} SOL`);

// ---------- 2. Historial completo de eventos (todas las transacciones que tocaron la boveda) ----------
let sigs = [];
const vaultAtStart = V;
let before;
for (;;) {
  const page = await c.getSignaturesForAddress(vault, { before, limit: 1000 });
  sigs.push(...page.filter((s) => !s.err));
  if (page.length < 1000) break;
  before = page[page.length - 1].signature;
}
sigs = sigs.reverse(); // cronologico
const events = [];
for (const s of sigs) {
  let tx;
  for (let i = 0; i < 10 && !tx; i++) {
    try {
      tx = await c.getTransaction(s.signature, { commitment: "confirmed", maxSupportedTransactionVersion: 0 });
    } catch {
      await sleep(1000 * (i + 1));
    }
  }
  if (!tx?.meta?.logMessages) throw new Error(`No se pudo leer ${s.signature}: el historial quedaria incompleto`);
  for (const ev of parser.parseLogs(tx.meta.logMessages)) events.push({ ...ev, sig: s.signature, slot: tx.slot });
  await sleep(400);
}
const by = (name) => events.filter((e) => e.name === name);
const dep = by("InvestorDeposited").filter((e) => e.data.pool.equals(pool));
const wd = by("InvestorWithdrew").filter((e) => e.data.pool.equals(pool));
const advKeys = new Set(advances.map((a) => a.publicKey.toBase58()));
const draws = by("AdvanceDrawn").filter((e) => advKeys.has(e.data.advance.toBase58()));
const sales = by("SaleRecorded").filter((e) => advKeys.has(e.data.advance.toBase58()));
console.log(`\n=== Historial reconstruido: ${sigs.length} transacciones · ${dep.length} depositos · ${wd.length} retiros de inversion · ${draws.length} retiros de tienda · ${sales.length} ventas ===`);

const Sdep = dep.reduce((s, e) => s + n(e.data.amount), 0);
const Swd = wd.reduce((s, e) => s + n(e.data.amount), 0);
const Sdraw = draws.reduce((s, e) => s + n(e.data.amount), 0);
const Sfee = draws.reduce((s, e) => s + n(e.data.fee), 0);
const Sret = sales.reduce((s, e) => s + n(e.data.retained), 0);
const Sshares = dep.reduce((s, e) => s + n(e.data.shares), 0) - wd.reduce((s, e) => s + n(e.data.shares), 0);

console.log("\n=== Cuadre de flujos ===");
check("Boveda = depositos − retiros de inversion − retiros de tiendas + alicuotas cobradas",
  V === Sdep - Swd - Sdraw + Sret, `${fmt(Sdep)} − ${fmt(Swd)} − ${fmt(Sdraw)} + ${fmt(Sret)} = ${fmt(Sdep - Swd - Sdraw + Sret)} vs boveda ${fmt(V)}`);
check("Colocado en el fondo = capital retirado + comisiones (eventos)", n(P.totalDeployed) === Sdraw + Sfee, `${fmt(Sdraw + Sfee)} vs ${fmt(n(P.totalDeployed))}`);
check("Colocado en el fondo = suma de lo adeudado por cada linea", n(P.totalDeployed) === SD, `${fmt(SD)}`);
check("Cobrado por el fondo = alicuotas de las ventas (eventos)", n(P.totalCollected) === Sret, `${fmt(Sret)} vs ${fmt(n(P.totalCollected))}`);
check("Cobrado por el fondo = suma de lo pagado por cada linea", n(P.totalCollected) === SR, `${fmt(SR)}`);
check("Comisiones de las lineas = comisiones de los eventos de retiro", SF === Sfee, `${fmt(SF)} vs ${fmt(Sfee)}`);
check("Capital de las lineas = retiros de tiendas (eventos)", SP === Sdraw, `${fmt(SP)} vs ${fmt(Sdraw)}`);
check("Participaciones emitidas = depositos − retiros (eventos)", supply === Sshares, `${Sshares / 1e6} vs ${supply / 1e6}`);
check("Valor del fondo = boveda + lo que deben las tiendas", nav === V + outstanding, `${fmt(V)} + ${fmt(outstanding)}`);

// ---------- 3. Cada operacion, recalculada con las reglas del programa ----------
console.log("\n=== Reglas por operacion ===");
let okShares = 0, okWd = 0, okFee = 0, okRet = 0;
let supplyRun = 0n;
const ordered = events.filter((e) => ["InvestorDeposited", "InvestorWithdrew"].includes(e.name) && e.data.pool.equals(pool));
for (const e of ordered) {
  const navB = BigInt(e.data.nav_before.toString());
  if (e.name === "InvestorDeposited") {
    const amt = BigInt(e.data.amount.toString());
    const exp = supplyRun === 0n || navB === 0n ? amt : (amt * supplyRun) / navB; // floor
    if (exp === BigInt(e.data.shares.toString())) okShares++;
    else console.log("   ❌ deposito", e.sig, "esperado", exp, "real", e.data.shares.toString());
    supplyRun += BigInt(e.data.shares.toString());
  } else {
    const sh = BigInt(e.data.shares.toString());
    const exp = (sh * navB) / supplyRun; // floor
    if (exp === BigInt(e.data.amount.toString())) okWd++;
    else console.log("   ❌ retiro", e.sig, "esperado", exp, "real", e.data.amount.toString());
    supplyRun -= sh;
  }
}
check(`Participaciones al depositar = monto × participaciones / valor del fondo (redondeo a favor del fondo)`, okShares === dep.length, `${okShares}/${dep.length}`);
check(`Retiro de inversion = participaciones × valor del fondo / participaciones (redondeo a favor del fondo)`, okWd === wd.length, `${okWd}/${wd.length}`);
const feeBps = new Map(advances.map((a) => [a.publicKey.toBase58(), BigInt(a.account.feeBps)]));
const retBps = new Map(advances.map((a) => [a.publicKey.toBase58(), BigInt(a.account.retentionBps)]));
for (const e of draws) {
  const exp = ceilDiv(BigInt(e.data.amount.toString()) * feeBps.get(e.data.advance.toBase58()), 10_000n);
  if (exp === BigInt(e.data.fee.toString())) okFee++;
  else console.log("   ❌ comision", e.sig, "esperada", exp, "real", e.data.fee.toString());
}
check("Comision de cada retiro de tienda = 5 % redondeado hacia arriba", okFee === draws.length, `${okFee}/${draws.length}`);
for (const e of sales) {
  const before = BigInt(e.data.outstanding.toString()) + BigInt(e.data.retained.toString());
  const exp0 = ceilDiv(BigInt(e.data.sale_amount.toString()) * retBps.get(e.data.advance.toBase58()), 10_000n);
  const exp = exp0 < before ? exp0 : before;
  if (exp === BigInt(e.data.retained.toString())) okRet++;
  else console.log("   ❌ alicuota", e.sig, "esperada", exp, "real", e.data.retained.toString());
}
check("Alicuota de cada venta = % de la venta (hacia arriba), sin pasar de la deuda", okRet === sales.length, `${okRet}/${sales.length}`);

// ---------- 4. Participaciones por titular ----------
console.log("\n=== Participaciones por titular ===");
let holderSum = 0;
for (const h of holders) {
  const info = h.account.data.parsed.info;
  const amt = Number(info.tokenAmount.amount);
  if (!amt) continue;
  holderSum += amt;
  const value = Math.floor((amt * nav) / supply);
  const d = dep.filter((e) => e.data.investor.toBase58() === info.owner).reduce((s, e) => s + n(e.data.amount), 0);
  const w = wd.filter((e) => e.data.investor.toBase58() === info.owner).reduce((s, e) => s + n(e.data.amount), 0);
  console.log(`   ${info.owner}: ${(amt / 1e6).toFixed(6)} participaciones = ${fmt(value)} · invirtio ${fmt(d)} · retiro ${fmt(w)} · resultado ${fmt(value + w - d)}`);
}
check("Suma de participaciones de todos los titulares = participaciones emitidas", holderSum === supply, `${holderSum / 1e6} vs ${supply / 1e6}`);

// ---------- 5. Cada linea ----------
console.log("\n=== Lineas de tiendas ===");
for (const a of advances) {
  const x = a.account;
  const drawsA = draws.filter((e) => e.data.advance.equals(a.publicKey));
  const salesA = sales.filter((e) => e.data.advance.equals(a.publicKey));
  const okA = n(x.principal) === drawsA.reduce((s, e) => s + n(e.data.amount), 0)
    && n(x.repaid) === salesA.reduce((s, e) => s + n(e.data.retained), 0)
    && n(x.totalDue) === n(x.principal) + n(x.fee)
    && n(x.salesCount) === salesA.length;
  check(`Tienda ${x.merchant.toBase58().slice(0, 6)}… capital ${fmt(n(x.principal))} + comision ${fmt(n(x.fee))} = adeudado ${fmt(n(x.totalDue))} · pagado ${fmt(n(x.repaid))} · debe ${fmt(n(x.totalDue) - n(x.repaid))} · ${n(x.salesCount)} ventas`, okA);
}

// ---------- 6. Supabase vs cadena ----------
if (SUPABASE_URL && SUPABASE_ANON_KEY) {
  console.log("\n=== Supabase vs Solana ===");
  const get = (q) => fetch(`${SUPABASE_URL}/rest/v1/${q}`, { headers: { apikey: SUPABASE_ANON_KEY } }).then((r) => r.json());
  const act = await get(`activity?select=kind,amount_lamports,tx_signature&pool=eq.${pool.toBase58()}`);
  const actSigs = new Set(act.map((r) => r.tx_signature));
  const chainMoves = [...dep, ...wd, ...draws];
  const missing = chainMoves.filter((e) => !actSigs.has(e.sig));
  check("Cada deposito/retiro/retiro de tienda en la cadena esta en 'Mi actividad'", missing.length === 0,
    missing.length ? `faltan ${missing.length} (se sincronizan al abrir la pagina de esa wallet)` : `${chainMoves.length} movimientos`);
  const actBad = act.filter((r) => {
    const e = chainMoves.find((x) => x.sig === r.tx_signature);
    return !e || n(e.data.amount) !== Number(r.amount_lamports);
  });
  check("Montos de 'Mi actividad' = montos de los eventos en la cadena", actBad.length === 0, `${act.length - actBad.length}/${act.length}`);
  const pays = await get("payments?select=mp_payment_id,retained_usdc,tx_signature&status=eq.verified");
  const saleSigs = new Map(sales.map((e) => [e.sig, e]));
  const paysThisPool = pays.filter((p) => saleSigs.has(p.tx_signature));
  const payBad = paysThisPool.filter((p) => Math.round(Number(p.retained_usdc) * L) !== n(saleSigs.get(p.tx_signature).data.retained));
  check("Alicuota guardada en cada pago = alicuota del recibo en la cadena", payBad.length === 0, `${paysThisPool.length - payBad.length}/${paysThisPool.length}`);
  check("Cada venta en la cadena tiene su pago verificado en Supabase", paysThisPool.length === sales.length, `${paysThisPool.length}/${sales.length}`);
}

const vaultAtEnd = Number((await getAccount(c, vault)).amount);
if (vaultAtEnd !== vaultAtStart) {
  console.log("\n⚠️  Hubo operaciones durante la auditoria (la boveda cambio). Vuelve a correrla para una foto estable.");
}
console.log(`\n${fails === 0 ? "✅ TODO CUADRA" : `❌ ${fails} verificaciones fallaron`}`);
process.exit(fails ? 1 : 0);
