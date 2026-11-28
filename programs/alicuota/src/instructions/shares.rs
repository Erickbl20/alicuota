//! Participaciones de los inversores en el fondo.
//!
//! Cada inversor recibe tokens de participacion (mint PDA ["shares", pool]) al depositar USDC.
//! El valor de cada participacion = valor del fondo / participaciones emitidas, donde
//! valor del fondo = liquidez en la boveda + capital prestado aun no recuperado.
//! Las comisiones que pagan las tiendas suben ese valor: al retirar, el inversor recibe
//! su parte, incluida la ganancia. El retiro esta limitado por la liquidez de la boveda.

use anchor_lang::prelude::*;
use anchor_spl::{
    associated_token::AssociatedToken,
    token_interface::{self, Burn, Mint, MintTo, TokenAccount, TokenInterface, TransferChecked},
};

use crate::{
    constants::*,
    error::AlicuotaError,
    events::{InvestorDeposited, InvestorWithdrew},
    instructions::approve_advance::mul_div_floor,
    state::Pool,
};

// ---------- init_share_mint ----------

/// El admin crea el token de participacion del fondo. El capital que ya estaba en el fondo
/// (depositado antes de existir las participaciones) se le asigna al admin, 1 participacion = 1 USDC.
#[derive(Accounts)]
pub struct InitShareMint<'info> {
    #[account(mut)]
    pub admin: Signer<'info>,

    #[account(has_one = admin, has_one = vault)]
    pub pool: Account<'info, Pool>,

    pub vault: InterfaceAccount<'info, TokenAccount>,

    #[account(
        init,
        payer = admin,
        seeds = [SHARES_SEED, pool.key().as_ref()],
        bump,
        mint::decimals = USDC_DECIMALS,
        mint::authority = pool,
        mint::token_program = token_program,
    )]
    pub share_mint: InterfaceAccount<'info, Mint>,

    #[account(
        init,
        payer = admin,
        associated_token::mint = share_mint,
        associated_token::authority = admin,
        associated_token::token_program = token_program,
    )]
    pub admin_shares: InterfaceAccount<'info, TokenAccount>,

    pub token_program: Interface<'info, TokenInterface>,
    pub associated_token_program: Program<'info, AssociatedToken>,
    pub system_program: Program<'info, System>,
}

pub fn handle_init_share_mint(ctx: Context<InitShareMint>) -> Result<()> {
    let initial = ctx.accounts.pool.nav(ctx.accounts.vault.amount);
    if initial > 0 {
        let admin = ctx.accounts.pool.admin;
        let bump = [ctx.accounts.pool.bump];
        let seeds: &[&[&[u8]]] = &[&[POOL_SEED, admin.as_ref(), &bump]];
        token_interface::mint_to(
            CpiContext::new_with_signer(
                ctx.accounts.token_program.key(),
                MintTo {
                    mint: ctx.accounts.share_mint.to_account_info(),
                    to: ctx.accounts.admin_shares.to_account_info(),
                    authority: ctx.accounts.pool.to_account_info(),
                },
                seeds,
            ),
            initial,
        )?;
    }
    Ok(())
}

// ---------- deposit / withdraw ----------

#[derive(Accounts)]
pub struct InvestorAction<'info> {
    pub investor: Signer<'info>,

    #[account(mut, has_one = usdc_mint, has_one = vault)]
    pub pool: Account<'info, Pool>,

    pub usdc_mint: InterfaceAccount<'info, Mint>,

    #[account(mut)]
    pub vault: InterfaceAccount<'info, TokenAccount>,

    #[account(
        mut,
        seeds = [SHARES_SEED, pool.key().as_ref()],
        bump,
    )]
    pub share_mint: InterfaceAccount<'info, Mint>,

    #[account(
        mut,
        token::mint = usdc_mint,
        token::authority = investor,
        token::token_program = token_program,
    )]
    pub investor_usdc: InterfaceAccount<'info, TokenAccount>,

    #[account(
        mut,
        token::mint = share_mint,
        token::authority = investor,
        token::token_program = token_program,
    )]
    pub investor_shares: InterfaceAccount<'info, TokenAccount>,

    pub token_program: Interface<'info, TokenInterface>,
}

/// Deposita USDC y recibe participaciones al valor actual (redondeo a favor del fondo).
pub fn handle_deposit(ctx: Context<InvestorAction>, amount: u64) -> Result<()> {
    require!(amount > 0, AlicuotaError::ZeroAmount);
    let nav = ctx.accounts.pool.nav(ctx.accounts.vault.amount);
    let supply = ctx.accounts.share_mint.supply;
    let shares = if supply == 0 || nav == 0 {
        amount
    } else {
        mul_div_floor(amount, supply, nav)?
    };
    require!(shares > 0, AlicuotaError::ZeroShares);

    let a = &ctx.accounts;
    token_interface::transfer_checked(
        CpiContext::new(
            a.token_program.key(),
            TransferChecked {
                from: a.investor_usdc.to_account_info(),
                mint: a.usdc_mint.to_account_info(),
                to: a.vault.to_account_info(),
                authority: a.investor.to_account_info(),
            },
        ),
        amount,
        a.usdc_mint.decimals,
    )?;

    let admin = a.pool.admin;
    let bump = [a.pool.bump];
    let seeds: &[&[&[u8]]] = &[&[POOL_SEED, admin.as_ref(), &bump]];
    token_interface::mint_to(
        CpiContext::new_with_signer(
            a.token_program.key(),
            MintTo {
                mint: a.share_mint.to_account_info(),
                to: a.investor_shares.to_account_info(),
                authority: a.pool.to_account_info(),
            },
            seeds,
        ),
        shares,
    )?;

    let pool = &mut ctx.accounts.pool;
    pool.total_deposited = pool
        .total_deposited
        .checked_add(amount)
        .ok_or(AlicuotaError::MathOverflow)?;

    emit!(InvestorDeposited {
        pool: pool.key(),
        investor: ctx.accounts.investor.key(),
        amount,
        shares,
        nav_before: nav,
    });
    Ok(())
}

/// Quema participaciones y recibe su valor en USDC (redondeo a favor del fondo).
pub fn handle_withdraw(ctx: Context<InvestorAction>, shares: u64) -> Result<()> {
    require!(shares > 0, AlicuotaError::ZeroAmount);
    let a = &ctx.accounts;
    let nav = a.pool.nav(a.vault.amount);
    let supply = a.share_mint.supply;
    require!(supply > 0, AlicuotaError::ZeroShares);
    let amount = mul_div_floor(shares, nav, supply)?;
    require!(amount > 0, AlicuotaError::ZeroAmount);
    require!(a.vault.amount >= amount, AlicuotaError::WithdrawExceedsLiquidity);

    // Quema primero (firma el inversor): si no tiene esas participaciones, falla todo.
    token_interface::burn(
        CpiContext::new(
            a.token_program.key(),
            Burn {
                mint: a.share_mint.to_account_info(),
                from: a.investor_shares.to_account_info(),
                authority: a.investor.to_account_info(),
            },
        ),
        shares,
    )?;

    let admin = a.pool.admin;
    let bump = [a.pool.bump];
    let seeds: &[&[&[u8]]] = &[&[POOL_SEED, admin.as_ref(), &bump]];
    token_interface::transfer_checked(
        CpiContext::new_with_signer(
            a.token_program.key(),
            TransferChecked {
                from: a.vault.to_account_info(),
                mint: a.usdc_mint.to_account_info(),
                to: a.investor_usdc.to_account_info(),
                authority: a.pool.to_account_info(),
            },
            seeds,
        ),
        amount,
        a.usdc_mint.decimals,
    )?;

    let pool = &mut ctx.accounts.pool;
    pool.total_deposited = pool.total_deposited.saturating_sub(amount);

    emit!(InvestorWithdrew {
        pool: pool.key(),
        investor: ctx.accounts.investor.key(),
        shares,
        amount,
        nav_before: nav,
    });
    Ok(())
}
