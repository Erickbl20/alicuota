use anchor_lang::prelude::*;
use anchor_spl::token_interface::{self, Mint, TokenAccount, TokenInterface, TransferChecked};

use crate::{error::AlicuotaError, state::Pool};

/// Cualquier inversionista puede aportar USDC al pool.
#[derive(Accounts)]
pub struct FundPool<'info> {
    pub funder: Signer<'info>,

    #[account(mut, has_one = usdc_mint, has_one = vault)]
    pub pool: Account<'info, Pool>,

    pub usdc_mint: InterfaceAccount<'info, Mint>,

    #[account(mut)]
    pub vault: InterfaceAccount<'info, TokenAccount>,

    #[account(
        mut,
        token::mint = usdc_mint,
        token::authority = funder,
        token::token_program = token_program,
    )]
    pub funder_token_account: InterfaceAccount<'info, TokenAccount>,

    pub token_program: Interface<'info, TokenInterface>,
}

pub fn handle_fund_pool(ctx: Context<FundPool>, amount: u64) -> Result<()> {
    require!(amount > 0, AlicuotaError::ZeroAmount);

    token_interface::transfer_checked(
        CpiContext::new(
            ctx.accounts.token_program.key(),
            TransferChecked {
                from: ctx.accounts.funder_token_account.to_account_info(),
                mint: ctx.accounts.usdc_mint.to_account_info(),
                to: ctx.accounts.vault.to_account_info(),
                authority: ctx.accounts.funder.to_account_info(),
            },
        ),
        amount,
        ctx.accounts.usdc_mint.decimals,
    )?;

    let pool = &mut ctx.accounts.pool;
    pool.total_deposited = pool
        .total_deposited
        .checked_add(amount)
        .ok_or(AlicuotaError::MathOverflow)?;
    Ok(())
}
