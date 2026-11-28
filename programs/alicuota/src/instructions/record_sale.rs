use anchor_lang::prelude::*;
use anchor_spl::token_interface::{self, Mint, TokenAccount, TokenInterface, TransferChecked};

use crate::{
    constants::*,
    error::AlicuotaError,
    events::{AdvanceRepaid, SaleRecorded},
    instructions::approve_advance::{mul_div_ceil, mul_div_floor},
    state::{Advance, AdvanceStatus, Pool, SaleReceipt},
};

/// El oraculo registra un pago verificado de Mercado Pago (webhook `payment` + consulta a su API).
///
/// - Mercado Pago ya cobro la alicuota en soles via `marketplace_fee`; el operador deposita
///   el equivalente en USDC desde su propia cuenta a la boveda.
/// - El cupo de la tienda sube con cada pago verificado, hasta su maximo.
#[derive(Accounts)]
#[instruction(payment_id: u64)]
pub struct RecordSale<'info> {
    /// Solo la llave del oraculo registrada en el pool puede firmar.
    #[account(mut)]
    pub oracle: Signer<'info>,

    #[account(mut, has_one = oracle, has_one = usdc_mint, has_one = vault)]
    pub pool: Account<'info, Pool>,

    #[account(
        mut,
        seeds = [ADVANCE_SEED, pool.key().as_ref(), advance.merchant.as_ref()],
        bump = advance.bump,
        has_one = pool,
    )]
    pub advance: Account<'info, Advance>,

    // Anti-fraude: una cuenta por pago creada con `init`.
    // Si el mismo payment_id llega dos veces, la segunda transaccion falla.
    #[account(
        init,
        payer = oracle,
        space = 8 + SaleReceipt::INIT_SPACE,
        seeds = [SALE_SEED, advance.key().as_ref(), &payment_id.to_le_bytes()],
        bump
    )]
    pub sale_receipt: Account<'info, SaleReceipt>,

    pub usdc_mint: InterfaceAccount<'info, Mint>,

    #[account(mut)]
    pub vault: InterfaceAccount<'info, TokenAccount>,

    /// Cuenta USDC del operador, de donde sale el equivalente del marketplace_fee.
    #[account(
        mut,
        token::mint = usdc_mint,
        token::authority = oracle,
        token::token_program = token_program,
    )]
    pub operator_token_account: InterfaceAccount<'info, TokenAccount>,

    pub token_program: Interface<'info, TokenInterface>,
    pub system_program: Program<'info, System>,
}

pub fn handle_record_sale(ctx: Context<RecordSale>, payment_id: u64, sale_amount: u64) -> Result<()> {
    require!(sale_amount > 0, AlicuotaError::ZeroAmount);
    let advance = &ctx.accounts.advance;

    // Alicuota redondeada hacia arriba (a favor del pool), sin pasar de lo adeudado.
    let retained = mul_div_ceil(sale_amount, advance.retention_bps as u64, BPS_DENOMINATOR)?
        .min(advance.outstanding());
    // El cupo crece con cada pago verificado (redondeo hacia abajo), hasta el maximo.
    let growth = mul_div_floor(sale_amount, advance.credit_growth_bps as u64, BPS_DENOMINATOR)?;
    let new_limit = advance
        .credit_limit
        .saturating_add(growth)
        .min(advance.max_credit_limit);
    let was_owing = advance.outstanding() > 0;

    if retained > 0 {
        token_interface::transfer_checked(
            CpiContext::new(
                ctx.accounts.token_program.key(),
                TransferChecked {
                    from: ctx.accounts.operator_token_account.to_account_info(),
                    mint: ctx.accounts.usdc_mint.to_account_info(),
                    to: ctx.accounts.vault.to_account_info(),
                    authority: ctx.accounts.oracle.to_account_info(),
                },
            ),
            retained,
            ctx.accounts.usdc_mint.decimals,
        )?;
    }

    let now = Clock::get()?.unix_timestamp;
    let receipt = &mut ctx.accounts.sale_receipt;
    receipt.advance = ctx.accounts.advance.key();
    receipt.payment_id = payment_id;
    receipt.sale_amount = sale_amount;
    receipt.retained = retained;
    receipt.credit_limit_after = new_limit;
    receipt.recorded_at = now;
    receipt.bump = ctx.bumps.sale_receipt;

    let advance = &mut ctx.accounts.advance;
    advance.credit_limit = new_limit;
    advance.repaid = advance
        .repaid
        .checked_add(retained)
        .ok_or(AlicuotaError::MathOverflow)?;
    advance.sales_count = advance
        .sales_count
        .checked_add(1)
        .ok_or(AlicuotaError::MathOverflow)?;

    let pool = &mut ctx.accounts.pool;
    pool.total_collected = pool
        .total_collected
        .checked_add(retained)
        .ok_or(AlicuotaError::MathOverflow)?;

    emit!(SaleRecorded {
        advance: advance.key(),
        payment_id,
        sale_amount,
        retained,
        repaid: advance.repaid,
        outstanding: advance.outstanding(),
        credit_limit: new_limit,
    });

    if was_owing && advance.outstanding() == 0 {
        advance.status = AdvanceStatus::Repaid;
        pool.active_advances = pool.active_advances.saturating_sub(1);
        emit!(AdvanceRepaid {
            advance: advance.key(),
            merchant: advance.merchant,
            total_repaid: advance.repaid,
            sales_count: advance.sales_count,
        });
    }
    Ok(())
}
