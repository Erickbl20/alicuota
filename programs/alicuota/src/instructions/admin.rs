use anchor_lang::prelude::*;

use crate::{
    error::AlicuotaError,
    state::{Advance, Pool},
};

/// Rota la llave del oraculo (por ejemplo, si se filtra el secreto del backend).
#[derive(Accounts)]
pub struct SetOracle<'info> {
    pub admin: Signer<'info>,
    #[account(mut, has_one = admin)]
    pub pool: Account<'info, Pool>,
}

pub fn handle_set_oracle(ctx: Context<SetOracle>, new_oracle: Pubkey) -> Result<()> {
    ctx.accounts.pool.oracle = new_oracle;
    Ok(())
}

/// Cierra una linea sin deuda pendiente y devuelve la renta al admin.
/// Permite abrir una nueva linea para la misma tienda.
#[derive(Accounts)]
pub struct CloseAdvance<'info> {
    #[account(mut)]
    pub admin: Signer<'info>,
    #[account(has_one = admin)]
    pub pool: Account<'info, Pool>,
    #[account(mut, has_one = pool, close = admin)]
    pub advance: Account<'info, Advance>,
}

pub fn handle_close_advance(ctx: Context<CloseAdvance>) -> Result<()> {
    require!(
        ctx.accounts.advance.outstanding() == 0,
        AlicuotaError::OutstandingDebt
    );
    Ok(())
}
