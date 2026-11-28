use anchor_lang::prelude::*;

#[error_code]
pub enum AlicuotaError {
    #[msg("El monto debe ser mayor que cero")]
    ZeroAmount,
    #[msg("Retencion fuera de rango (1..=5000 bps)")]
    InvalidRetention,
    #[msg("Comision fuera de rango (0..=3000 bps)")]
    InvalidFee,
    #[msg("Puntaje de riesgo fuera de rango (0..=1000)")]
    InvalidRiskScore,
    #[msg("Cupo invalido: el inicial debe ser > 0 y <= al maximo")]
    InvalidCreditLimit,
    #[msg("Crecimiento del cupo fuera de rango (0..=5000 bps)")]
    InvalidGrowth,
    #[msg("El monto supera el cupo disponible")]
    ExceedsCreditLimit,
    #[msg("La linea tiene deuda pendiente")]
    OutstandingDebt,
    #[msg("El pool no tiene liquidez suficiente")]
    InsufficientLiquidity,
    #[msg("El monto es demasiado chico para recibir participaciones")]
    ZeroShares,
    #[msg("El fondo no tiene liquidez suficiente ahora: parte esta prestada a tiendas")]
    WithdrawExceedsLiquidity,
    #[msg("Desbordamiento aritmetico")]
    MathOverflow,
}
