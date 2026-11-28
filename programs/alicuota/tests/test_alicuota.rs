//! Pruebas end-to-end de Alicuota en LiteSVM.
//! Escenario: una tienda que cobra con Mercado Pago (puntaje 61.1) recibe una linea de
//! 400 USDC (maximo 2 000), que crece 10 % de cada pago verificado, con 5 % de comision
//! y 10 % de alicuota por venta.

use {
    alicuota::{
        constants::{ADVANCE_SEED, POOL_SEED, SALE_SEED, SHARES_SEED, VAULT_SEED},
        state::{Advance, AdvanceStatus, Pool, SaleReceipt},
    },
    anchor_lang::{
        prelude::Pubkey, solana_program::instruction::Instruction, system_program,
        AccountDeserialize, InstructionData, ToAccountMetas,
    },
    litesvm::{types::FailedTransactionMetadata, LiteSVM},
    litesvm_token::{
        get_spl_account, spl_token::state::Account as SplAccount, CreateAssociatedTokenAccount,
        CreateMint, MintTo, TOKEN_ID,
    },
    solana_keypair::Keypair,
    solana_message::{Message, VersionedMessage},
    solana_signer::Signer,
    solana_transaction::versioned::VersionedTransaction,
};

const USDC: u64 = 1_000_000; // 6 decimales
const FX_PEN_USD: f64 = 3.75;

// Parametros de la linea de prueba.
const LIMIT: u64 = 400 * USDC;
const MAX_LIMIT: u64 = 2_000 * USDC;
const GROWTH_BPS: u16 = 1_000;
const FEE_BPS: u16 = 500;
const RETENTION_BPS: u16 = 1_000;
const RISK: u16 = 611;

/// Lo que hace el oraculo off-chain: PEN -> unidades base de USDC (redondeo hacia arriba).
fn pen_to_usdc_units(pen: f64) -> u64 {
    (pen / FX_PEN_USD * USDC as f64).ceil() as u64
}

struct Env {
    svm: LiteSVM,
    program_id: Pubkey,
    admin: Keypair,
    oracle: Keypair,
    merchant: Keypair,
    investor: Keypair,
    mint: Pubkey,
    pool: Pubkey,
    vault: Pubkey,
    advance: Pubkey,
    merchant_ata: Pubkey,
    investor_ata: Pubkey,
    operator_ata: Pubkey,
}

fn send(
    svm: &mut LiteSVM,
    ixs: &[Instruction],
    payer: &Keypair,
    signers: &[&Keypair],
) -> Result<(), FailedTransactionMetadata> {
    svm.expire_blockhash();
    let bh = svm.latest_blockhash();
    let msg = Message::new_with_blockhash(ixs, Some(&payer.pubkey()), &bh);
    let tx = VersionedTransaction::try_new(VersionedMessage::Legacy(msg), signers).unwrap();
    svm.send_transaction(tx).map(|_| ())
}

fn assert_fails_with(res: Result<(), FailedTransactionMetadata>, needle: &str) {
    let err = res.expect_err("se esperaba que la transaccion fallara");
    let logs = err.meta.logs.join("\n");
    assert!(
        logs.contains(needle),
        "se esperaba '{needle}' en los logs:\n{logs}"
    );
}

fn read<T: AccountDeserialize>(svm: &LiteSVM, key: &Pubkey) -> T {
    let acc = svm.get_account(key).expect("cuenta inexistente");
    T::try_deserialize(&mut acc.data.as_slice()).unwrap()
}

fn balance(svm: &LiteSVM, ata: &Pubkey) -> u64 {
    get_spl_account::<SplAccount>(svm, ata).unwrap().amount
}

fn setup() -> Env {
    let program_id = alicuota::id();
    let mut svm = LiteSVM::new();
    let bytes = include_bytes!(concat!(
        env!("CARGO_TARGET_TMPDIR"),
        "/../deploy/alicuota.so"
    ));
    svm.add_program(program_id, bytes).unwrap();

    let admin = Keypair::new();
    let oracle = Keypair::new();
    let merchant = Keypair::new();
    let investor = Keypair::new();
    for k in [&admin, &oracle, &merchant, &investor] {
        svm.airdrop(&k.pubkey(), 10_000_000_000).unwrap();
    }

    // USDC de prueba (6 decimales).
    let mint = CreateMint::new(&mut svm, &admin).decimals(6).send().unwrap();
    let investor_ata = CreateAssociatedTokenAccount::new(&mut svm, &investor, &mint)
        .send()
        .unwrap();
    let merchant_ata = CreateAssociatedTokenAccount::new(&mut svm, &merchant, &mint)
        .send()
        .unwrap();
    let operator_ata = CreateAssociatedTokenAccount::new(&mut svm, &oracle, &mint)
        .send()
        .unwrap();
    MintTo::new(&mut svm, &admin, &mint, &investor_ata, 10_000 * USDC)
        .send()
        .unwrap();
    // El operador tiene USDC para depositar lo cobrado via marketplace_fee.
    MintTo::new(&mut svm, &admin, &mint, &operator_ata, 10_000 * USDC)
        .send()
        .unwrap();

    let pool = Pubkey::find_program_address(&[POOL_SEED, admin.pubkey().as_ref()], &program_id).0;
    let vault = Pubkey::find_program_address(&[VAULT_SEED, pool.as_ref()], &program_id).0;
    let advance = Pubkey::find_program_address(
        &[ADVANCE_SEED, pool.as_ref(), merchant.pubkey().as_ref()],
        &program_id,
    )
    .0;

    Env {
        svm,
        program_id,
        admin,
        oracle,
        merchant,
        investor,
        mint,
        pool,
        vault,
        advance,
        merchant_ata,
        investor_ata,
        operator_ata,
    }
}

impl Env {
    fn initialize_pool(&mut self) -> Result<(), FailedTransactionMetadata> {
        let ix = Instruction::new_with_bytes(
            self.program_id,
            &alicuota::instruction::InitializePool {
                oracle: self.oracle.pubkey(),
            }
            .data(),
            alicuota::accounts::InitializePool {
                admin: self.admin.pubkey(),
                pool: self.pool,
                usdc_mint: self.mint,
                vault: self.vault,
                token_program: TOKEN_ID,
                system_program: system_program::ID,
            }
            .to_account_metas(None),
        );
        send(&mut self.svm, &[ix], &self.admin, &[&self.admin])
    }

    fn fund(&mut self, amount: u64) -> Result<(), FailedTransactionMetadata> {
        let ix = Instruction::new_with_bytes(
            self.program_id,
            &alicuota::instruction::FundPool { amount }.data(),
            alicuota::accounts::FundPool {
                funder: self.investor.pubkey(),
                pool: self.pool,
                usdc_mint: self.mint,
                vault: self.vault,
                funder_token_account: self.investor_ata,
                token_program: TOKEN_ID,
            }
            .to_account_metas(None),
        );
        send(&mut self.svm, &[ix], &self.investor, &[&self.investor])
    }

    fn approve_with(
        &mut self,
        credit_limit: u64,
        max_credit_limit: u64,
        credit_growth_bps: u16,
        fee_bps: u16,
        retention_bps: u16,
        risk_score: u16,
    ) -> Result<(), FailedTransactionMetadata> {
        let ix = Instruction::new_with_bytes(
            self.program_id,
            &alicuota::instruction::ApproveAdvance {
                credit_limit,
                max_credit_limit,
                credit_growth_bps,
                fee_bps,
                retention_bps,
                risk_score,
            }
            .data(),
            alicuota::accounts::ApproveAdvance {
                admin: self.admin.pubkey(),
                pool: self.pool,
                merchant: self.merchant.pubkey(),
                advance: self.advance,
                system_program: system_program::ID,
            }
            .to_account_metas(None),
        );
        send(&mut self.svm, &[ix], &self.admin, &[&self.admin])
    }

    fn approve(&mut self) -> Result<(), FailedTransactionMetadata> {
        self.approve_with(LIMIT, MAX_LIMIT, GROWTH_BPS, FEE_BPS, RETENTION_BPS, RISK)
    }

    fn draw_as(&mut self, signer: &Keypair, amount: u64) -> Result<(), FailedTransactionMetadata> {
        let ix = Instruction::new_with_bytes(
            self.program_id,
            &alicuota::instruction::DrawAdvance { amount }.data(),
            alicuota::accounts::DrawAdvance {
                merchant: signer.pubkey(),
                pool: self.pool,
                advance: self.advance,
                usdc_mint: self.mint,
                vault: self.vault,
                merchant_token_account: self.merchant_ata,
                token_program: TOKEN_ID,
            }
            .to_account_metas(None),
        );
        send(&mut self.svm, &[ix], signer, &[signer])
    }

    fn draw(&mut self, amount: u64) -> Result<(), FailedTransactionMetadata> {
        let merchant = self.merchant.insecure_clone();
        self.draw_as(&merchant, amount)
    }

    fn receipt_pda(&self, payment_id: u64) -> Pubkey {
        Pubkey::find_program_address(
            &[SALE_SEED, self.advance.as_ref(), &payment_id.to_le_bytes()],
            &self.program_id,
        )
        .0
    }

    fn record_sale_as(
        &mut self,
        signer: &Keypair,
        signer_ata: Pubkey,
        payment_id: u64,
        sale_amount: u64,
    ) -> Result<(), FailedTransactionMetadata> {
        let ix = Instruction::new_with_bytes(
            self.program_id,
            &alicuota::instruction::RecordSale {
                payment_id,
                sale_amount,
            }
            .data(),
            alicuota::accounts::RecordSale {
                oracle: signer.pubkey(),
                pool: self.pool,
                advance: self.advance,
                sale_receipt: self.receipt_pda(payment_id),
                usdc_mint: self.mint,
                vault: self.vault,
                operator_token_account: signer_ata,
                token_program: TOKEN_ID,
                system_program: system_program::ID,
            }
            .to_account_metas(None),
        );
        send(&mut self.svm, &[ix], signer, &[signer])
    }

    fn record_sale(&mut self, payment_id: u64, sale_amount: u64) -> Result<(), FailedTransactionMetadata> {
        let oracle = self.oracle.insecure_clone();
        let ata = self.operator_ata;
        self.record_sale_as(&oracle, ata, payment_id, sale_amount)
    }

    fn close_advance(&mut self) -> Result<(), FailedTransactionMetadata> {
        let ix = Instruction::new_with_bytes(
            self.program_id,
            &alicuota::instruction::CloseAdvance {}.data(),
            alicuota::accounts::CloseAdvance {
                admin: self.admin.pubkey(),
                pool: self.pool,
                advance: self.advance,
            }
            .to_account_metas(None),
        );
        send(&mut self.svm, &[ix], &self.admin, &[&self.admin])
    }

    fn advance(&self) -> Advance {
        read(&self.svm, &self.advance)
    }

    fn share_mint(&self) -> Pubkey {
        Pubkey::find_program_address(&[SHARES_SEED, self.pool.as_ref()], &self.program_id).0
    }

    fn ata_of(owner: &Pubkey, mint: &Pubkey) -> Pubkey {
        Pubkey::find_program_address(
            &[owner.as_ref(), TOKEN_ID.as_ref(), mint.as_ref()],
            &anchor_spl::associated_token::ID,
        )
        .0
    }

    fn init_share_mint(&mut self) -> Result<(), FailedTransactionMetadata> {
        let share_mint = self.share_mint();
        let ix = Instruction::new_with_bytes(
            self.program_id,
            &alicuota::instruction::InitShareMint {}.data(),
            alicuota::accounts::InitShareMint {
                admin: self.admin.pubkey(),
                pool: self.pool,
                vault: self.vault,
                share_mint,
                admin_shares: Self::ata_of(&self.admin.pubkey(), &share_mint),
                token_program: TOKEN_ID,
                associated_token_program: anchor_spl::associated_token::ID,
                system_program: system_program::ID,
            }
            .to_account_metas(None),
        );
        send(&mut self.svm, &[ix], &self.admin, &[&self.admin])
    }

    /// Crea la cuenta de participaciones del inversor (lo hace el cliente antes de depositar).
    fn investor_shares(&mut self) -> Pubkey {
        let investor = self.investor.insecure_clone();
        let mint = self.share_mint();
        litesvm_token::CreateAssociatedTokenAccountIdempotent::new(&mut self.svm, &investor, &mint)
            .send()
            .unwrap()
    }

    fn investor_action(&mut self, withdraw: bool, value: u64) -> Result<(), FailedTransactionMetadata> {
        let share_mint = self.share_mint();
        let data = if withdraw {
            alicuota::instruction::Withdraw { shares: value }.data()
        } else {
            alicuota::instruction::Deposit { amount: value }.data()
        };
        let ix = Instruction::new_with_bytes(
            self.program_id,
            &data,
            alicuota::accounts::InvestorAction {
                investor: self.investor.pubkey(),
                pool: self.pool,
                usdc_mint: self.mint,
                vault: self.vault,
                share_mint,
                investor_usdc: self.investor_ata,
                investor_shares: Self::ata_of(&self.investor.pubkey(), &share_mint),
                token_program: TOKEN_ID,
            }
            .to_account_metas(None),
        );
        send(&mut self.svm, &[ix], &self.investor, &[&self.investor])
    }

    fn share_supply(&self) -> u64 {
        get_spl_account::<litesvm_token::spl_token::state::Mint>(&self.svm, &self.share_mint())
            .unwrap()
            .supply
    }

    /// Fondo con 2 000 USDC y linea abierta (sin retiros).
    fn with_open_line() -> Self {
        let mut env = setup();
        env.initialize_pool().unwrap();
        env.fund(2_000 * USDC).unwrap();
        env.approve().unwrap();
        env
    }
}

#[test]
fn flujo_completo_linea_de_credito() {
    let mut env = Env::with_open_line();
    let adv = env.advance();
    assert_eq!(adv.status, AdvanceStatus::Approved);
    assert_eq!(adv.credit_limit, LIMIT);
    assert_eq!(adv.available(), LIMIT);

    // Retiro parcial: 100 USDC (+5 USDC de comision).
    env.draw(100 * USDC).unwrap();
    assert_eq!(balance(&env.svm, &env.merchant_ata), 100 * USDC);
    assert_eq!(balance(&env.svm, &env.vault), 1_900 * USDC);
    let adv = env.advance();
    assert_eq!(adv.status, AdvanceStatus::Active);
    assert_eq!(adv.outstanding(), 105 * USDC);
    assert_eq!(adv.available(), 295 * USDC);

    // Pago de Mercado Pago: S/ 119 verificado.
    let sale = pen_to_usdc_units(119.0);
    let operator_before = balance(&env.svm, &env.operator_ata);
    env.record_sale(1_324_567_890, sale).unwrap();

    let retained = (sale * RETENTION_BPS as u64).div_ceil(10_000);
    let growth = sale * GROWTH_BPS as u64 / 10_000;
    let receipt: SaleReceipt = read(&env.svm, &env.receipt_pda(1_324_567_890));
    assert_eq!(receipt.payment_id, 1_324_567_890);
    assert_eq!(receipt.retained, retained);
    assert_eq!(receipt.credit_limit_after, LIMIT + growth);

    // El USDC sale del operador, no de la tienda.
    assert_eq!(balance(&env.svm, &env.operator_ata), operator_before - retained);
    assert_eq!(balance(&env.svm, &env.merchant_ata), 100 * USDC);
    assert_eq!(balance(&env.svm, &env.vault), 1_900 * USDC + retained);

    let adv = env.advance();
    assert_eq!(adv.credit_limit, LIMIT + growth, "el cupo sube con el pago");
    assert_eq!(adv.repaid, retained);
    assert_eq!(adv.sales_count, 1);

    let pool: Pool = read(&env.svm, &env.pool);
    assert_eq!(pool.total_deployed, 105 * USDC); // capital + 5 % de comision devengada
    assert_eq!(pool.total_collected, retained);
    assert_eq!(pool.active_advances, 1);
}

#[test]
fn retiros_parciales_hasta_el_cupo() {
    let mut env = Env::with_open_line();
    env.draw(150 * USDC).unwrap();
    env.draw(100 * USDC).unwrap();
    let adv = env.advance();
    assert_eq!(adv.principal, 250 * USDC);
    assert_eq!(adv.outstanding(), 262_500_000); // 250 + 5 %
    // Disponible: 400 - 262.5 = 137.5
    assert_fails_with(env.draw(138 * USDC), "ExceedsCreditLimit");
    env.draw(137 * USDC).unwrap();
    let pool: Pool = read(&env.svm, &env.pool);
    assert_eq!(pool.active_advances, 1, "una linea cuenta una sola vez");
}

#[test]
fn el_cupo_crece_hasta_el_maximo() {
    let mut env = Env::with_open_line();
    // Pagos grandes sin deuda: no se retiene nada, pero el cupo sube.
    let mut id = 1u64;
    while env.advance().credit_limit < MAX_LIMIT {
        env.record_sale(id, 5_000 * USDC).unwrap();
        id += 1;
        assert!(id < 100);
    }
    let adv = env.advance();
    assert_eq!(adv.credit_limit, MAX_LIMIT, "nunca supera el maximo");
    assert_eq!(adv.repaid, 0, "sin deuda no se cobra nada");
}

#[test]
fn pago_duplicado_se_rechaza() {
    let mut env = Env::with_open_line();
    env.draw(100 * USDC).unwrap();
    let sale = pen_to_usdc_units(99.0);
    env.record_sale(77_001, sale).unwrap();
    // El mismo webhook llega otra vez (reintento de Mercado Pago o ataque de repeticion).
    assert_fails_with(env.record_sale(77_001, sale), "already in use");
    assert_eq!(env.advance().sales_count, 1, "el pago no debe contarse dos veces");
}

#[test]
fn solo_el_oraculo_registra_pagos() {
    let mut env = Env::with_open_line();
    let impostor = Keypair::new();
    env.svm.airdrop(&impostor.pubkey(), 1_000_000_000).unwrap();
    let mint = env.mint;
    let impostor_ata = CreateAssociatedTokenAccount::new(&mut env.svm, &impostor, &mint)
        .send()
        .unwrap();
    assert_fails_with(
        env.record_sale_as(&impostor, impostor_ata, 1, 50 * USDC),
        "ConstraintHasOne",
    );
    // La propia tienda tampoco puede inflar su cupo con pagos inventados.
    let merchant = env.merchant.insecure_clone();
    let merchant_ata = env.merchant_ata;
    assert_fails_with(
        env.record_sale_as(&merchant, merchant_ata, 2, 50 * USDC),
        "ConstraintHasOne",
    );
    assert_eq!(env.advance().credit_limit, LIMIT);
}

#[test]
fn solo_la_tienda_retira() {
    let mut env = Env::with_open_line();
    let thief = Keypair::new();
    env.svm.airdrop(&thief.pubkey(), 1_000_000_000).unwrap();
    assert!(env.draw_as(&thief, 10 * USDC).is_err());
    assert_eq!(balance(&env.svm, &env.vault), 2_000 * USDC);
}

#[test]
fn sin_liquidez_no_se_retira() {
    let mut env = setup();
    env.initialize_pool().unwrap();
    env.fund(100 * USDC).unwrap();
    env.approve().unwrap();
    assert_fails_with(env.draw(200 * USDC), "InsufficientLiquidity");
}

#[test]
fn parametros_invalidos() {
    let mut env = setup();
    env.initialize_pool().unwrap();
    assert_fails_with(env.approve_with(0, MAX_LIMIT, 1_000, 500, 1_000, 611), "InvalidCreditLimit");
    assert_fails_with(env.approve_with(3_000 * USDC, MAX_LIMIT, 1_000, 500, 1_000, 611), "InvalidCreditLimit");
    assert_fails_with(env.approve_with(LIMIT, MAX_LIMIT, 6_000, 500, 1_000, 611), "InvalidGrowth");
    assert_fails_with(env.approve_with(LIMIT, MAX_LIMIT, 1_000, 500, 0, 611), "InvalidRetention");
    assert_fails_with(env.approve_with(LIMIT, MAX_LIMIT, 1_000, 3_500, 1_000, 611), "InvalidFee");
    assert_fails_with(env.approve_with(LIMIT, MAX_LIMIT, 1_000, 500, 1_000, 1_001), "InvalidRiskScore");
    env.approve().unwrap();
    assert_fails_with(env.draw(0), "ZeroAmount");
}

#[test]
fn se_paga_sola_y_vuelve_a_usarse() {
    let mut env = Env::with_open_line();
    env.draw(LIMIT).unwrap(); // 400 + 20 de comision = 420

    // Pagos de S/ 99 (~26.4 USDC): alicuota ~2.64 USDC cada uno.
    let sale = pen_to_usdc_units(99.0);
    let mut id = 9_000_000_000u64;
    loop {
        env.record_sale(id, sale).unwrap();
        id += 1;
        let adv = env.advance();
        if adv.status == AdvanceStatus::Repaid {
            assert_eq!(adv.repaid, adv.total_due, "nunca se cobra de mas");
            break;
        }
        assert!(adv.sales_count < 1_000, "no termino de pagar");
    }
    let adv = env.advance();
    let pool: Pool = read(&env.svm, &env.pool);
    assert_eq!(pool.total_collected, 420 * USDC);
    assert_eq!(pool.active_advances, 0);
    assert_eq!(balance(&env.svm, &env.vault), 2_020 * USDC); // 2000 + 20 de comision
    println!(
        "Linea pagada con {} pagos verificados; cupo final {} USDC",
        adv.sales_count,
        adv.credit_limit as f64 / USDC as f64
    );
    assert!(adv.credit_limit > LIMIT, "el historial de pagos subio el cupo");

    // La linea es revolvente: puede volver a retirar con el cupo mayor.
    env.draw(500 * USDC).unwrap();
    assert_eq!(env.advance().status, AdvanceStatus::Active);
    assert_fails_with(env.close_advance(), "OutstandingDebt");
}

#[test]
fn se_cierra_sin_deuda() {
    let mut env = Env::with_open_line();
    env.close_advance().unwrap();
    assert!(env.svm.get_account(&env.advance).map_or(true, |a| a.lamports == 0));
}

#[test]
fn si_el_operador_no_tiene_usdc_el_registro_falla_completo() {
    let mut env = Env::with_open_line();
    env.draw(100 * USDC).unwrap();
    // Vaciamos la cuenta del operador (no deposito el equivalente del marketplace_fee).
    let oracle = env.oracle.insecure_clone();
    let (mint, op, inv) = (env.mint, env.operator_ata, env.investor_ata);
    litesvm_token::Transfer::new(&mut env.svm, &oracle, &mint, &inv, 10_000 * USDC)
        .source(&op)
        .send()
        .unwrap();
    assert!(env.record_sale(5, 50 * USDC).is_err());
    assert!(env.svm.get_account(&env.receipt_pda(5)).is_none(), "no queda recibo");
    assert_eq!(env.advance().credit_limit, LIMIT, "el cupo no sube");
}

#[test]
fn inversor_gana_con_las_comisiones_y_retira() {
    let mut env = Env::with_open_line();
    // El capital previo (2 000 USDC) queda como participaciones del admin.
    env.init_share_mint().unwrap();
    assert_eq!(env.share_supply(), 2_000 * USDC);

    // Un inversor deposita 1 000 USDC al valor 1:1.
    let shares_ata = env.investor_shares();
    let usdc_before = balance(&env.svm, &env.investor_ata);
    env.investor_action(false, 1_000 * USDC).unwrap();
    assert_eq!(balance(&env.svm, &shares_ata), 1_000 * USDC);
    assert_eq!(env.share_supply(), 3_000 * USDC);

    // La tienda retira 400 (+20 de comision devengada): el valor del fondo sube a 3 020 al instante.
    env.draw(LIMIT).unwrap();
    let pool: Pool = read(&env.svm, &env.pool);
    assert_eq!(pool.nav(balance(&env.svm, &env.vault)), 3_020 * USDC);
    let sale = pen_to_usdc_units(99.0);
    let mut id = 1u64;
    while env.advance().status != AdvanceStatus::Repaid {
        env.record_sale(id, sale).unwrap();
        id += 1;
    }

    // Valor del fondo: 3 000 + 20 de comision. El inversor retira todo con ganancia.
    env.investor_action(true, 1_000 * USDC).unwrap();
    let received = balance(&env.svm, &env.investor_ata) - (usdc_before - 1_000 * USDC);
    let expected = (1_000 * USDC as u128 * 3_020 / 3_000) as u64; // 1 006.666666
    assert_eq!(received, expected);
    assert!(received > 1_000 * USDC, "gano su parte de las comisiones");
    assert_eq!(balance(&env.svm, &shares_ata), 0);
    println!("Inversor deposito 1000 y retiro {} USDC", received as f64 / USDC as f64);
}

#[test]
fn retiro_limitado_por_liquidez() {
    let mut env = Env::with_open_line();
    env.init_share_mint().unwrap();
    env.investor_shares();
    env.investor_action(false, 100 * USDC).unwrap();
    // Casi todo el fondo prestado: queda poca liquidez en la boveda.
    env.draw(LIMIT).unwrap(); // boveda 2 100 - 400 = 1 700
    // El admin intenta sacar sus 2 000 participaciones (~2 000 USDC): no hay 2 000 en la boveda.
    let admin = env.admin.insecure_clone();
    let share_mint = env.share_mint();
    let ix = Instruction::new_with_bytes(
        env.program_id,
        &alicuota::instruction::Withdraw { shares: 2_000 * USDC }.data(),
        alicuota::accounts::InvestorAction {
            investor: admin.pubkey(),
            pool: env.pool,
            usdc_mint: env.mint,
            vault: env.vault,
            share_mint,
            investor_usdc: Env::ata_of(&admin.pubkey(), &env.mint),
            investor_shares: Env::ata_of(&admin.pubkey(), &share_mint),
            token_program: TOKEN_ID,
        }
        .to_account_metas(None),
    );
    let mint = env.mint;
    CreateAssociatedTokenAccount::new(&mut env.svm, &admin, &mint).send().unwrap();
    assert_fails_with(send(&mut env.svm, &[ix], &admin, &[&admin]), "WithdrawExceedsLiquidity");
}

#[test]
fn no_se_retiran_participaciones_ajenas() {
    let mut env = Env::with_open_line();
    env.init_share_mint().unwrap();
    env.investor_shares();
    env.investor_action(false, 100 * USDC).unwrap();
    // El inversor intenta quemar mas participaciones de las que tiene.
    assert!(env.investor_action(true, 500 * USDC).is_err());
    // Solo el admin crea el token de participacion (y una sola vez).
    assert!(env.init_share_mint().is_err());
}
