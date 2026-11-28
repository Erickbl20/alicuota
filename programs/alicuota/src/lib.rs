//! Alicuota: una linea de credito para tiendas que cobran con Mercado Pago.
//! Crece sola con cada pago verificado y se paga sola con un porcentaje (alicuota) de cada venta.
//! La financia un fondo de inversores en USDC.
//!
//! Flujo:
//! 1. `initialize_pool`  - el admin crea el fondo y su boveda de USDC, y registra la llave del oraculo.
//! 2. `fund_pool`        - inversores depositan USDC.
//! 3. `approve_advance`  - el admin abre la linea con un cupo inicial segun el puntaje de riesgo.
//! 4. `draw_advance`     - la tienda retira (total o parcial) hasta su cupo disponible.
//! 5. `record_sale`      - el oraculo registra cada pago verificado de Mercado Pago: deposita en USDC
//!                         la alicuota cobrada via `marketplace_fee` y sube el cupo.
//!                         Un pago no puede registrarse dos veces.
//! 6. `close_advance`    - el admin cierra una linea sin deuda.
//! 7. `deposit` / `withdraw` - inversores entran y salen del fondo con tokens de participacion;
//!                         el valor de cada participacion sube con las comisiones cobradas.

pub mod constants;
pub mod error;
pub mod events;
pub mod instructions;
pub mod state;

use anchor_lang::prelude::*;

pub use constants::*;
pub use instructions::*;
pub use state::*;

declare_id!("3XRyZxWq4KxXbYySyESyv54PW833rWzfNex33aiLWKou");

#[program]
pub mod alicuota {
    use super::*;

    pub fn initialize_pool(ctx: Context<InitializePool>, oracle: Pubkey) -> Result<()> {
        instructions::initialize_pool::handle_initialize_pool(ctx, oracle)
    }

    pub fn fund_pool(ctx: Context<FundPool>, amount: u64) -> Result<()> {
        instructions::fund_pool::handle_fund_pool(ctx, amount)
    }

    #[allow(clippy::too_many_arguments)]
    pub fn approve_advance(
        ctx: Context<ApproveAdvance>,
        credit_limit: u64,
        max_credit_limit: u64,
        credit_growth_bps: u16,
        fee_bps: u16,
        retention_bps: u16,
        risk_score: u16,
    ) -> Result<()> {
        instructions::approve_advance::handle_approve_advance(
            ctx,
            credit_limit,
            max_credit_limit,
            credit_growth_bps,
            fee_bps,
            retention_bps,
            risk_score,
        )
    }

    pub fn draw_advance(ctx: Context<DrawAdvance>, amount: u64) -> Result<()> {
        instructions::draw_advance::handle_draw_advance(ctx, amount)
    }

    pub fn record_sale(ctx: Context<RecordSale>, payment_id: u64, sale_amount: u64) -> Result<()> {
        instructions::record_sale::handle_record_sale(ctx, payment_id, sale_amount)
    }

    pub fn set_oracle(ctx: Context<SetOracle>, new_oracle: Pubkey) -> Result<()> {
        instructions::admin::handle_set_oracle(ctx, new_oracle)
    }

    pub fn close_advance(ctx: Context<CloseAdvance>) -> Result<()> {
        instructions::admin::handle_close_advance(ctx)
    }

    pub fn init_share_mint(ctx: Context<InitShareMint>) -> Result<()> {
        instructions::shares::handle_init_share_mint(ctx)
    }

    pub fn deposit(ctx: Context<InvestorAction>, amount: u64) -> Result<()> {
        instructions::shares::handle_deposit(ctx, amount)
    }

    pub fn withdraw(ctx: Context<InvestorAction>, shares: u64) -> Result<()> {
        instructions::shares::handle_withdraw(ctx, shares)
    }
}
