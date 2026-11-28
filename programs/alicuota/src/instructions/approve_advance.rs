use anchor_lang::prelude::*;

use crate::{
    constants::*,
    error::AlicuotaError,
    events::CreditLineOpened,
    state::{Advance, AdvanceStatus, Pool},
};

/// El admin abre una linea de credito para una tienda.
/// El cupo inicial sale del historial de pagos de Mercado Pago (puntaje off-chain).
#[derive(Accounts)]
pub struct ApproveAdvance<'info> {
    #[account(mut)]
    pub admin: Signer<'info>,

    #[account(has_one = admin)]
    pub pool: Account<'info, Pool>,

    /// CHECK: solo se usa su llave como semilla y titular; la tienda firma al retirar.
    pub merchant: UncheckedAccount<'info>,

    // `init` (no `init_if_needed`): una linea por tienda; no se puede reinicializar.
    #[account(
        init,
        payer = admin,
        space = 8 + Advance::INIT_SPACE,
        seeds = [ADVANCE_SEED, pool.key().as_ref(), merchant.key().as_ref()],
        bump
    )]
    pub advance: Account<'info, Advance>,

    pub system_program: Program<'info, System>,
}

#[allow(clippy::too_many_arguments)]
pub fn handle_approve_advance(
    ctx: Context<ApproveAdvance>,
    credit_limit: u64,
    max_credit_limit: u64,
    credit_growth_bps: u16,
    fee_bps: u16,
    retention_bps: u16,
    risk_score: u16,
) -> Result<()> {
    require!(
        credit_limit > 0 && credit_limit <= max_credit_limit,
        AlicuotaError::InvalidCreditLimit
    );
    require!(credit_growth_bps <= MAX_GROWTH_BPS, AlicuotaError::InvalidGrowth);
    require!(
        retention_bps > 0 && retention_bps <= MAX_RETENTION_BPS,
        AlicuotaError::InvalidRetention
    );
    require!(fee_bps <= MAX_FEE_BPS, AlicuotaError::InvalidFee);
    require!(risk_score <= MAX_RISK_SCORE, AlicuotaError::InvalidRiskScore);

    let now = Clock::get()?.unix_timestamp;
    let advance = &mut ctx.accounts.advance;
    advance.pool = ctx.accounts.pool.key();
    advance.merchant = ctx.accounts.merchant.key();
    advance.credit_limit = credit_limit;
    advance.max_credit_limit = max_credit_limit;
    advance.credit_growth_bps = credit_growth_bps;
    advance.principal = 0;
    advance.fee = 0;
    advance.total_due = 0;
    advance.repaid = 0;
    advance.fee_bps = fee_bps;
    advance.retention_bps = retention_bps;
    advance.risk_score = risk_score;
    advance.sales_count = 0;
    advance.status = AdvanceStatus::Approved;
    advance.approved_at = now;
    advance.last_draw_at = 0;
    advance.bump = ctx.bumps.advance;

    emit!(CreditLineOpened {
        advance: advance.key(),
        merchant: advance.merchant,
        credit_limit,
        max_credit_limit,
        retention_bps,
        risk_score,
    });
    Ok(())
}

/// ceil(a * b / d) en u128 sin desbordes.
pub fn mul_div_ceil(a: u64, b: u64, d: u64) -> Result<u64> {
    let num = (a as u128)
        .checked_mul(b as u128)
        .ok_or(AlicuotaError::MathOverflow)?;
    let q = num.div_ceil(d as u128);
    u64::try_from(q).map_err(|_| AlicuotaError::MathOverflow.into())
}

/// floor(a * b / d) en u128 sin desbordes.
pub fn mul_div_floor(a: u64, b: u64, d: u64) -> Result<u64> {
    let num = (a as u128)
        .checked_mul(b as u128)
        .ok_or(AlicuotaError::MathOverflow)?;
    u64::try_from(num / d as u128).map_err(|_| AlicuotaError::MathOverflow.into())
}
