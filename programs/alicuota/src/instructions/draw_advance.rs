use anchor_lang::prelude::*;
use anchor_spl::token_interface::{self, Mint, TokenAccount, TokenInterface, TransferChecked};

use crate::{
    constants::*,
    error::AlicuotaError,
    events::AdvanceDrawn,
    instructions::approve_advance::mul_div_ceil,
    state::{Advance, AdvanceStatus, Pool},
};

/// La tienda retira (total o parcialmente) hasta su cupo disponible.
/// No se delega ningun permiso: la devolucion llega por el `marketplace_fee` de Mercado Pago.
#[derive(Accounts)]
pub struct DrawAdvance<'info> {
    pub merchant: Signer<'info>,

    #[account(mut, has_one = usdc_mint, has_one = vault)]
    pub pool: Account<'info, Pool>,

    #[account(
        mut,
        seeds = [ADVANCE_SEED, pool.key().as_ref(), merchant.key().as_ref()],
        bump = advance.bump,
        has_one = pool,
        has_one = merchant,
    )]
    pub advance: Account<'info, Advance>,

    pub usdc_mint: InterfaceAccount<'info, Mint>,

    #[account(mut)]
    pub vault: InterfaceAccount<'info, TokenAccount>,

    #[account(
        mut,
        token::mint = usdc_mint,
        token::authority = merchant,
        token::token_program = token_program,
    )]
    pub merchant_token_account: InterfaceAccount<'info, TokenAccount>,

    pub token_program: Interface<'info, TokenInterface>,
}

pub fn handle_draw_advance(ctx: Context<DrawAdvance>, amount: u64) -> Result<()> {
    require!(amount > 0, AlicuotaError::ZeroAmount);
    let advance = &ctx.accounts.advance;
    require!(
        amount <= advance.available(),
        AlicuotaError::ExceedsCreditLimit
    );
    require!(
        ctx.accounts.vault.amount >= amount,
        AlicuotaError::InsufficientLiquidity
    );
    let fee = mul_div_ceil(amount, advance.fee_bps as u64, BPS_DENOMINATOR)?;
    let had_debt = advance.outstanding() > 0;

    let admin = ctx.accounts.pool.admin;
    let pool_bump = [ctx.accounts.pool.bump];
    let signer_seeds: &[&[&[u8]]] = &[&[POOL_SEED, admin.as_ref(), &pool_bump]];

    // Boveda -> tienda (firma el PDA del pool).
    token_interface::transfer_checked(
        CpiContext::new_with_signer(
            ctx.accounts.token_program.key(),
            TransferChecked {
                from: ctx.accounts.vault.to_account_info(),
                mint: ctx.accounts.usdc_mint.to_account_info(),
                to: ctx.accounts.merchant_token_account.to_account_info(),
                authority: ctx.accounts.pool.to_account_info(),
            },
            signer_seeds,
        ),
        amount,
        ctx.accounts.usdc_mint.decimals,
    )?;

    let now = Clock::get()?.unix_timestamp;
    let advance = &mut ctx.accounts.advance;
    advance.principal = advance
        .principal
        .checked_add(amount)
        .ok_or(AlicuotaError::MathOverflow)?;
    advance.fee = advance
        .fee
        .checked_add(fee)
        .ok_or(AlicuotaError::MathOverflow)?;
    advance.total_due = advance
        .total_due
        .checked_add(amount)
        .and_then(|v| v.checked_add(fee))
        .ok_or(AlicuotaError::MathOverflow)?;
    advance.status = AdvanceStatus::Active;
    advance.last_draw_at = now;

    let pool = &mut ctx.accounts.pool;
    // Devengo: lo colocado incluye la comision, que el fondo ya tiene derecho a cobrar.
    pool.total_deployed = pool
        .total_deployed
        .checked_add(amount)
        .and_then(|v| v.checked_add(fee))
        .ok_or(AlicuotaError::MathOverflow)?;
    if !had_debt {
        pool.active_advances = pool
            .active_advances
            .checked_add(1)
            .ok_or(AlicuotaError::MathOverflow)?;
    }

    emit!(AdvanceDrawn {
        advance: advance.key(),
        merchant: advance.merchant,
        amount,
        fee,
        outstanding: advance.outstanding(),
    });
    Ok(())
}
