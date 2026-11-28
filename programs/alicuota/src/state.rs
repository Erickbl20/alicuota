use anchor_lang::prelude::*;

/// Fondo de inversores en USDC. Uno por administrador.
#[account]
#[derive(InitSpace)]
pub struct Pool {
    /// Quien abre lineas de credito y rota el oraculo.
    pub admin: Pubkey,
    /// Operador/backend: verifica pagos de Mercado Pago y deposita en USDC
    /// el equivalente del `marketplace_fee` cobrado en soles.
    pub oracle: Pubkey,
    pub usdc_mint: Pubkey,
    pub vault: Pubkey,
    pub total_deposited: u64,
    /// Total colocado en tiendas: capital retirado + comisiones (devengadas al retirar).
    pub total_deployed: u64,
    pub total_collected: u64,
    pub active_advances: u32,
    pub bump: u8,
}

impl Pool {
    /// Valor del fondo: liquidez en la boveda + lo que las tiendas aun deben (capital + comision).
    /// La comision se reconoce al retirar (devengo), asi que el valor sube en cuanto una tienda retira.
    pub fn nav(&self, vault_amount: u64) -> u64 {
        vault_amount.saturating_add(self.total_deployed.saturating_sub(self.total_collected))
    }
}

#[derive(AnchorSerialize, AnchorDeserialize, Clone, Copy, PartialEq, Eq, InitSpace, Debug)]
pub enum AdvanceStatus {
    /// Linea abierta, sin deuda pendiente todavia.
    Approved,
    /// Con deuda pendiente: se paga con cada venta.
    Active,
    /// Deuda saldada; la linea sigue abierta para nuevos retiros.
    Repaid,
}

/// Linea de credito de una tienda. Una por tienda.
#[account]
#[derive(InitSpace)]
pub struct Advance {
    pub pool: Pubkey,
    pub merchant: Pubkey,
    /// Cupo vigente. Sube con cada pago verificado hasta `max_credit_limit`.
    pub credit_limit: u64,
    pub max_credit_limit: u64,
    /// Cuanto sube el cupo por cada pago verificado, en bps del monto del pago.
    pub credit_growth_bps: u16,
    /// Capital retirado acumulado.
    pub principal: u64,
    /// Comisiones acumuladas.
    pub fee: u64,
    /// principal + fee
    pub total_due: u64,
    pub repaid: u64,
    pub fee_bps: u16,
    pub retention_bps: u16,
    /// Puntaje de riesgo off-chain en decimas (61.1 -> 611). Queda on-chain para auditoria.
    pub risk_score: u16,
    pub sales_count: u32,
    pub status: AdvanceStatus,
    pub approved_at: i64,
    pub last_draw_at: i64,
    pub bump: u8,
}

impl Advance {
    /// Deuda pendiente (capital + comision).
    pub fn outstanding(&self) -> u64 {
        self.total_due.saturating_sub(self.repaid)
    }

    /// Cuanto puede retirar ahora la tienda: cupo menos deuda pendiente.
    pub fn available(&self) -> u64 {
        self.credit_limit.saturating_sub(self.outstanding())
    }
}

/// Recibo de un pago verificado. Su existencia impide registrar dos veces el mismo pago.
#[account]
#[derive(InitSpace)]
pub struct SaleReceipt {
    pub advance: Pubkey,
    /// ID del pago en Mercado Pago.
    pub payment_id: u64,
    /// Monto del pago convertido a USDC (unidades base, 6 decimales).
    pub sale_amount: u64,
    pub retained: u64,
    pub credit_limit_after: u64,
    pub recorded_at: i64,
    pub bump: u8,
}
